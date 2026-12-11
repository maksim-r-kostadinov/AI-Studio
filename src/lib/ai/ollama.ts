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

interface OllamaModelResponse {
  name?: string;
  size?: number;
  details?: {
    parameter_size?: string;
    family?: string;
  };
}

interface OllamaTagsResponse {
  models?: OllamaModelResponse[];
}

interface OllamaShowResponse {
  capabilities?: string[];
}

interface OllamaChatResponse {
  message?: { content?: string };
  error?: string;
}

const DEFAULT_HEALTH_TIMEOUT = 7_000;
const DEFAULT_ANALYSIS_TIMEOUT = 180_000;

export function normalizeBaseUrl(value: string): string {
  const trimmed = value.trim().replace(/\/+$/, '');
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new AIProviderError('unsupported', 'Адресът на доставчика не е валиден URL.');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new AIProviderError('unsupported', 'Доставчикът трябва да използва http или https.');
  }
  return parsed.toString().replace(/\/+$/, '');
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
  const origin = typeof window !== 'undefined' ? window.location.origin : 'приложението';
  return `Не може да се свърже с ${baseUrl}. Проверете дали Ollama работи и дали OLLAMA_ORIGINS позволява ${origin}.`;
}

const PHOTO_SYSTEM_PROMPT = `You are the body-measurement estimation component of a virtual try-on application.
Analyse the provided image only to estimate approximate adult body measurements.
The image may show a person or a neutral mannequin. Estimate height in centimetres, weight in kilograms, and chest, waist and hip circumference in centimetres.
Use anatomically plausible values. Do not identify the person, do not infer health, and do not give medical advice.
If the full body is not clearly visible, use a confidence below 0.45.
Follow the JSON schema exactly. Return JSON only, with schemaVersion 1. Never return code, markdown or prose.`;

const PHOTO_USER_PROMPT = `Estimate the body measurements from this image. Return only the JSON object required by the schema. Use schemaVersion 1. Chest, waist and hip are circumference measurements in centimetres.`;

export class OllamaProvider implements AIProvider {
  readonly kind = 'ollama';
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
        throw new AIProviderError('http', `Ollama върна HTTP ${response.status}.`, {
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
          'Заявката към Ollama изтече. Моделът може да се зарежда; опитайте отново.'
        );
      }
      if (externalSignal?.aborted) {
        throw new AIProviderError('cancelled', 'Заявката е прекъсната.');
      }
      throw new AIProviderError('network', describeNetworkError(this.baseUrl), {
        details: error instanceof Error ? error.message : String(error),
      });
    } finally {
      guard.dispose();
    }
  }

  private async inspectModel(name: string, signal?: AbortSignal): Promise<string[]> {
    try {
      const response = await this.request(
        '/api/show',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ model: name }),
        },
        this.healthTimeoutMs,
        signal
      );
      const data = (await response.json()) as OllamaShowResponse;
      return Array.isArray(data.capabilities)
        ? data.capabilities.filter((entry): entry is string => typeof entry === 'string')
        : [];
    } catch {
      // Capabilities are optional metadata; unknown is treated as no vision.
      return [];
    }
  }

  async checkHealth(signal?: AbortSignal): Promise<ProviderHealth> {
    const started = performance.now();
    const versionResponse = await this.request('/api/version', { method: 'GET' }, this.healthTimeoutMs, signal);
    const versionData = (await versionResponse.json()) as { version?: unknown };
    const version = typeof versionData.version === 'string' ? versionData.version : 'неизвестна';

    const tagsResponse = await this.request('/api/tags', { method: 'GET' }, this.healthTimeoutMs, signal);
    const tagsData = (await tagsResponse.json()) as OllamaTagsResponse;
    const rawModels = Array.isArray(tagsData.models) ? tagsData.models : [];

    const models = await Promise.all(
      rawModels
        .filter((entry): entry is OllamaModelResponse & { name: string } => typeof entry.name === 'string')
        .map(async (entry) => {
          const capabilities = await this.inspectModel(entry.name, signal);
          return {
            name: entry.name,
            sizeBytes: typeof entry.size === 'number' ? entry.size : undefined,
            parameterSize: entry.details?.parameter_size,
            family: entry.details?.family,
            capabilities,
            supportsVision: capabilities.includes('vision'),
          } satisfies AIModelInfo;
        })
    );

    return {
      version,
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
      '/api/chat',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      },
      timeoutMs,
      signal
    );
    const data = (await response.json()) as OllamaChatResponse;
    if (data.error) {
      throw new AIProviderError('http', `Ollama: ${data.error}`);
    }
    const raw = data.message?.content;
    if (typeof raw !== 'string' || raw.trim() === '') {
      throw new AIProviderError('invalid-response', 'Ollama върна празен отговор.');
    }
    return { raw, durationMs: Math.round(performance.now() - started) };
  }

  private parseEstimate(raw: string, durationMs: number): BodyEstimate {
    const validation = parseBodyParameters(raw);
    if (!validation.ok) {
      throw new AIProviderError(
        'invalid-response',
        `Отговорът не спазва схемата за размери: ${validation.errors.join(' ')}`,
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
      throw new AIProviderError('unsupported', 'Изберете модел, преди да изпратите заявка.');
    }
  }

  async analyzePhoto({ imageBase64, mimeType, signal }: AnalyzePhotoInput): Promise<BodyEstimate> {
    this.assertModel();
    const { raw, durationMs } = await this.chat(
      {
        model: this.model,
        stream: false,
        think: false,
        keep_alive: '5m',
        format: BODY_PARAMETERS_JSON_SCHEMA,
        messages: [
          { role: 'system', content: PHOTO_SYSTEM_PROMPT },
          {
            role: 'user',
            content: `${PHOTO_USER_PROMPT}\nImage MIME type: ${mimeType}.`,
            images: [imageBase64],
          },
        ],
        options: { temperature: 0.1, num_predict: 400 },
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
    const { raw, durationMs } = await this.chat(
      {
        model: this.model,
        stream: false,
        think: false,
        keep_alive: '5m',
        format: BODY_PARAMETERS_JSON_SCHEMA,
        messages: [
          {
            role: 'system',
            content:
              'You are a JSON schema test. Echo the provided measurements exactly. Return JSON only, with no prose or code fences.',
          },
          {
            role: 'user',
            content: `Return this object using the schema: ${JSON.stringify(expected)}`,
          },
        ],
        options: { temperature: 0, num_predict: 220 },
      },
      this.healthTimeoutMs * 4,
      signal
    );
    return this.parseEstimate(raw, durationMs);
  }
}
