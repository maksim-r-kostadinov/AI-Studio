import type { AvatarMeasurements } from '../../types/body';
import {
  BODY_PARAMETERS_JSON_SCHEMA,
  BODY_SCHEMA_VERSION,
  parseBodyParameters,
  type BodyParameters,
} from './bodyParameters';

export type AIProviderErrorCode =
  | 'network'
  | 'timeout'
  | 'cancelled'
  | 'http'
  | 'invalid-response'
  | 'unsupported';

export class AIProviderError extends Error {
  code: AIProviderErrorCode;
  status?: number;
  details?: string;

  constructor(code: AIProviderErrorCode, message: string, options?: { status?: number; details?: string }) {
    super(message);
    this.name = 'AIProviderError';
    this.code = code;
    this.status = options?.status;
    this.details = options?.details;
  }
}

export interface AIModelInfo {
  name: string;
  sizeBytes?: number;
  parameterSize?: string;
  family?: string;
  capabilities: string[];
  supportsVision: boolean;
}

export interface ProviderHealth {
  version: string;
  models: AIModelInfo[];
  latencyMs: number;
}

export interface BodyEstimate {
  parameters: BodyParameters;
  raw: string;
  model: string;
  durationMs: number;
}

export interface AnalyzePhotoInput {
  imageBase64: string;
  mimeType: string;
  signal?: AbortSignal;
}

export interface StructuredTestInput {
  measurements: AvatarMeasurements;
  signal?: AbortSignal;
}

export interface AIProvider {
  readonly kind: string;
  readonly baseUrl: string;
  readonly model: string;
  checkHealth(signal?: AbortSignal): Promise<ProviderHealth>;
  analyzePhoto(input: AnalyzePhotoInput): Promise<BodyEstimate>;
  testStructuredOutput(input: StructuredTestInput): Promise<BodyEstimate>;
}

/** Minimal shape of llama.cpp's OpenAI-compatible /v1/models response. */
interface LlamaCppModel {
  id?: string;
  owned_by?: string;
  meta?: {
    n_ctx?: number;
    n_params?: number;
    size?: number;
    ftype?: string;
    architecture?: {
      input_modalities?: string[];
    };
  };
}

interface LlamaCppModelsResponse {
  data?: LlamaCppModel[];
}

interface LlamaCppPropsResponse {
  build_info?: string;
  model_alias?: string;
  model_path?: string;
  modalities?: Record<string, unknown>;
}

interface LlamaCppChatResponse {
  choices?: Array<{
    message?: {
      content?: string | null;
    };
  }>;
  error?: string | { message?: string };
}

type ChatMessage = {
  role: 'system' | 'user' | 'assistant';
  content:
    | string
    | Array<
        | { type: 'text'; text: string }
        | { type: 'image_url'; image_url: { url: string } }
      >;
};

const DEFAULT_HEALTH_TIMEOUT = 7_000;
const DEFAULT_ANALYSIS_TIMEOUT = 180_000;

/**
 * llama.cpp's server exposes the OpenAI-compatible API under /v1. Accept a
 * pasted ".../v1" URL as well, so operators do not have to trim it manually.
 */
export function normalizeBaseUrl(value: string): string {
  const trimmed = value.trim().replace(/\/+$/, '');
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new AIProviderError('unsupported', 'Invalid provider URL.');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new AIProviderError('unsupported', 'Provider must use http or https.');
  }
  const normalized = parsed.toString().replace(/\/+$/, '');
  return normalized.endsWith('/v1') ? normalized.slice(0, -3) : normalized;
}

class TimeoutGuard {
  controller = new AbortController();
  timedOut = false;
  private readonly timer: number;
  private readonly external?: AbortSignal;

  constructor(timeoutMs: number, external?: AbortSignal) {
    this.timer = window.setTimeout(() => {
      this.timedOut = true;
      this.controller.abort();
    }, timeoutMs);

    if (external) {
      if (external.aborted) this.controller.abort();
      else external.addEventListener('abort', this.handleExternalAbort, { once: true });
    }
    this.external = external;
  }

  private handleExternalAbort = () => this.controller.abort();

  dispose() {
    window.clearTimeout(this.timer);
    this.external?.removeEventListener('abort', this.handleExternalAbort);
  }
}

function describeNetworkError(baseUrl: string) {
  const origin = typeof window !== 'undefined' ? window.location.origin : 'the application';
  return `Cannot connect to ${baseUrl}. Verify llama.cpp is running (llama-server) and allows ${origin} via CORS.`;
}

function errorDetail(error: string | { message?: string } | undefined): string | undefined {
  if (!error) return undefined;
  return typeof error === 'string' ? error : error.message;
}

function formatParameterCount(count?: number): string | undefined {
  if (!count || !Number.isFinite(count)) return undefined;
  if (count >= 1_000_000_000) return `${(count / 1_000_000_000).toFixed(1)}B`;
  if (count >= 1_000_000) return `${Math.round(count / 1_000_000)}M`;
  return String(Math.round(count));
}

const PHOTO_SYSTEM_PROMPT = `You are the body-measurement estimation component of a virtual try-on application.
Analyse the provided image only to estimate approximate adult body measurements.
The image may show a person or a neutral mannequin. Estimate height in centimetres, weight in kilograms, and chest, waist and hip circumference in centimetres.
Use anatomically plausible values. Do not identify the person, do not infer health, and do not give medical advice.
If the full body is not clearly visible, use a confidence below 0.45.
Follow the JSON schema exactly. Return JSON only, with schemaVersion 1. Never return code, markdown or prose.`;

const PHOTO_USER_PROMPT = `Estimate the body measurements from this image. Return only the JSON object required by the schema. Use schemaVersion 1. Chest, waist and hip are circumference measurements in centimetres.`;

export class LlamaCppProvider implements AIProvider {
  readonly kind = 'llama-cpp';
  readonly baseUrl: string;
  readonly model: string;
  private readonly healthTimeoutMs: number;
  private readonly analysisTimeoutMs: number;

  constructor(options: {
    baseUrl: string;
    model?: string;
    healthTimeoutMs?: number;
    analysisTimeoutMs?: number;
  }) {
    this.baseUrl = normalizeBaseUrl(options.baseUrl);
    this.model = options.model?.trim() ?? '';
    this.healthTimeoutMs = options.healthTimeoutMs ?? DEFAULT_HEALTH_TIMEOUT;
    this.analysisTimeoutMs = options.analysisTimeoutMs ?? DEFAULT_ANALYSIS_TIMEOUT;
  }

  private async request(
    path: string,
    init: RequestInit,
    timeoutMs: number,
    externalSignal?: AbortSignal
  ) {
    const guard = new TimeoutGuard(timeoutMs, externalSignal);
    try {
      const response = await fetch(`${this.baseUrl}${path}`, {
        ...init,
        signal: guard.controller.signal,
      });
      if (!response.ok) {
        const body = await response.text().catch(() => '');
        throw new AIProviderError('http', `llama.cpp returned HTTP ${response.status}.`, {
          status: response.status,
          details: body.slice(0, 500),
        });
      }
      return response;
    } catch (error) {
      if (error instanceof AIProviderError) throw error;
      if (guard.timedOut) {
        throw new AIProviderError(
          'timeout',
          'The llama.cpp request timed out. The model may be loading; try again.'
        );
      }
      if (externalSignal?.aborted) {
        throw new AIProviderError('cancelled', 'The request was cancelled.');
      }
      throw new AIProviderError('network', describeNetworkError(this.baseUrl), {
        details: error instanceof Error ? error.message : String(error),
      });
    } finally {
      guard.dispose();
    }
  }

  private async readModels(signal?: AbortSignal): Promise<LlamaCppModel[]> {
    const response = await this.request('/v1/models', { method: 'GET' }, this.healthTimeoutMs, signal);
    const data = (await response.json()) as LlamaCppModelsResponse;
    return Array.isArray(data.data) ? data.data : [];
  }

  private async readProps(signal?: AbortSignal): Promise<LlamaCppPropsResponse> {
    try {
      const response = await this.request('/props', { method: 'GET' }, this.healthTimeoutMs, signal);
      return (await response.json()) as LlamaCppPropsResponse;
    } catch {
      // /props is optional; /health and /v1/models are the required endpoints.
      return {};
    }
  }

  async checkHealth(signal?: AbortSignal): Promise<ProviderHealth> {
    const started = performance.now();
    // Fails fast with a clear error when llama-server is not running.
    await this.request('/health', { method: 'GET' }, this.healthTimeoutMs, signal);

    const [props, rawModels] = await Promise.all([this.readProps(signal), this.readModels(signal)]);

    const propsVision = props.modalities?.vision === true;
    const propsAlias = props.model_alias ?? '';

    const models = rawModels
      .filter((entry): entry is LlamaCppModel & { id: string } => typeof entry.id === 'string')
      .map((entry) => {
        const modalities = entry.meta?.architecture?.input_modalities ?? [];
        const supportsVision =
          modalities.some((modality) => modality === 'image' || modality === 'vision') ||
          (propsVision && entry.id === propsAlias);
        const capabilities = ['completion', ...(supportsVision ? ['vision'] : [])];
        return {
          name: entry.id,
          sizeBytes: entry.meta?.size,
          parameterSize: formatParameterCount(entry.meta?.n_params),
          family: entry.meta?.ftype,
          capabilities,
          supportsVision,
        } satisfies AIModelInfo;
      });

    return {
      version: props.build_info?.trim() || 'llama.cpp',
      models,
      latencyMs: Math.round(performance.now() - started),
    };
  }

  private async chat(
    body: Record<string, unknown>,
    timeoutMs: number,
    signal?: AbortSignal
  ): Promise<{ raw: string; durationMs: number }> {
    const started = performance.now();
    const response = await this.request(
      '/v1/chat/completions',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      },
      timeoutMs,
      signal
    );
    const data = (await response.json()) as LlamaCppChatResponse;
    const detail = errorDetail(data.error);
    if (detail) {
      throw new AIProviderError('http', `llama.cpp: ${detail}`);
    }
    const raw = data.choices?.[0]?.message?.content;
    if (typeof raw !== 'string' || raw.trim() === '') {
      throw new AIProviderError('invalid-response', 'llama.cpp returned an empty response.');
    }
    return { raw, durationMs: Math.round(performance.now() - started) };
  }

  private parseEstimate(raw: string, durationMs: number): BodyEstimate {
    const validation = parseBodyParameters(raw);
    if (!validation.ok) {
      throw new AIProviderError(
        'invalid-response',
        `Response does not match body measurement schema: ${validation.errors.join(' ')}`,
        { details: raw.slice(0, 800) }
      );
    }
    return {
      parameters: validation.value,
      raw,
      model: this.model,
      durationMs,
    };
  }

  private assertModel() {
    if (!this.model) {
      throw new AIProviderError('unsupported', 'Select a model before sending a request.');
    }
  }

  private structuredRequest(schema: object) {
    return {
      type: 'json_schema',
      json_schema: {
        name: 'body_parameters',
        schema,
      },
    };
  }

  async analyzePhoto({ imageBase64, mimeType, signal }: AnalyzePhotoInput): Promise<BodyEstimate> {
    this.assertModel();
    const base64 = imageBase64.replace(/^data:[^;]+;base64,/, '');
    const messages: ChatMessage[] = [
      { role: 'system', content: PHOTO_SYSTEM_PROMPT },
      {
        role: 'user',
        content: [
          { type: 'text', text: `${PHOTO_USER_PROMPT}\nImage MIME type: ${mimeType}.` },
          { type: 'image_url', image_url: { url: `data:${mimeType};base64,${base64}` } },
        ],
      },
    ];
    const { raw, durationMs } = await this.chat(
      {
        model: this.model,
        stream: false,
        max_tokens: 400,
        temperature: 0.1,
        response_format: this.structuredRequest(BODY_PARAMETERS_JSON_SCHEMA),
        messages,
      },
      this.analysisTimeoutMs,
      signal
    );
    return this.parseEstimate(raw, durationMs);
  }

  async testStructuredOutput({ measurements, signal }: StructuredTestInput): Promise<BodyEstimate> {
    this.assertModel();
    const expected = {
      schemaVersion: BODY_SCHEMA_VERSION,
      height: measurements.height,
      weight: measurements.weight,
      chest: measurements.chest,
      waist: measurements.waist,
      hip: measurements.hip,
      confidence: 1,
      notes: 'schema test',
    };
    const messages: ChatMessage[] = [
      {
        role: 'system',
        content:
          'You are a JSON schema test. Echo the provided measurements exactly. Return JSON only, with no prose or code fences.',
      },
      {
        role: 'user',
        content: `Return this object using the schema: ${JSON.stringify(expected)}`,
      },
    ];
    const { raw, durationMs } = await this.chat(
      {
        model: this.model,
        stream: false,
        max_tokens: 220,
        temperature: 0,
        response_format: this.structuredRequest(BODY_PARAMETERS_JSON_SCHEMA),
        messages,
      },
      this.healthTimeoutMs * 4,
      signal
    );
    return this.parseEstimate(raw, durationMs);
  }
}
