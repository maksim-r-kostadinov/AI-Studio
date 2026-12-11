import type { AvatarMeasurements } from '../../types/body';
import { MEASUREMENT_FIELDS } from '../../types/body';

export const BODY_SCHEMA_VERSION = 1 as const;

export interface BodyParameters extends AvatarMeasurements {
  schemaVersion: typeof BODY_SCHEMA_VERSION;
  confidence: number;
  notes?: string;
}

export type BodyValidationResult =
  | { ok: true; value: BodyParameters }
  | { ok: false; errors: string[] };

const boundsFor = (key: keyof AvatarMeasurements) => {
  const field = MEASUREMENT_FIELDS.find((entry) => entry.key === key);
  if (!field) throw new Error(`Unknown measurement field: ${key}`);
  return field;
};

/**
 * JSON Schema passed to Ollama's structured-output `format` parameter. The
 * same bounds are enforced again in the browser; model output is never
 * trusted and is never executed.
 */
export const BODY_PARAMETERS_JSON_SCHEMA = {
  type: 'object',
  properties: {
    schemaVersion: { type: 'integer', enum: [BODY_SCHEMA_VERSION] },
    height: { type: 'number', minimum: boundsFor('height').min, maximum: boundsFor('height').max },
    weight: { type: 'number', minimum: boundsFor('weight').min, maximum: boundsFor('weight').max },
    chest: { type: 'number', minimum: boundsFor('chest').min, maximum: boundsFor('chest').max },
    waist: { type: 'number', minimum: boundsFor('waist').min, maximum: boundsFor('waist').max },
    hip: { type: 'number', minimum: boundsFor('hip').min, maximum: boundsFor('hip').max },
    confidence: { type: 'number', minimum: 0, maximum: 1 },
    notes: { type: 'string' },
  },
  required: [
    'schemaVersion',
    'height',
    'weight',
    'chest',
    'waist',
    'hip',
    'confidence',
  ],
  additionalProperties: false,
} as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function validateBodyParameters(value: unknown): BodyValidationResult {
  const errors: string[] = [];

  if (!isRecord(value)) {
    return { ok: false, errors: ['Отговорът не е JSON обект.'] };
  }

  if (value.schemaVersion !== BODY_SCHEMA_VERSION) {
    errors.push(`Липсва поддържана версия на схемата (${BODY_SCHEMA_VERSION}).`);
  }

  for (const field of MEASUREMENT_FIELDS) {
    const raw = value[field.key];
    if (typeof raw !== 'number' || !Number.isFinite(raw)) {
      errors.push(`${field.label}: очаква се число.`);
    } else if (raw < field.min || raw > field.max) {
      errors.push(
        `${field.label}: ${raw} е извън допустимия диапазон ${field.min}–${field.max} ${field.unit}.`
      );
    }
  }

  if (
    typeof value.confidence !== 'number' ||
    !Number.isFinite(value.confidence) ||
    value.confidence < 0 ||
    value.confidence > 1
  ) {
    errors.push('Увереността трябва да е число между 0 и 1.');
  }

  if (value.notes !== undefined && typeof value.notes !== 'string') {
    errors.push('Бележката трябва да е текст.');
  }

  if (errors.length > 0) return { ok: false, errors };

  return {
    ok: true,
    value: {
      schemaVersion: BODY_SCHEMA_VERSION,
      height: value.height as number,
      weight: value.weight as number,
      chest: value.chest as number,
      waist: value.waist as number,
      hip: value.hip as number,
      confidence: value.confidence as number,
      notes: typeof value.notes === 'string' ? value.notes : undefined,
    },
  };
}

/** Extract the first JSON object from a model response, tolerating fences. */
export function parseBodyParameters(content: string): BodyValidationResult {
  const trimmed = content.trim();
  const withoutFence = trimmed
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  const start = withoutFence.indexOf('{');
  const end = withoutFence.lastIndexOf('}');
  const candidate = start >= 0 && end > start ? withoutFence.slice(start, end + 1) : withoutFence;

  let parsed: unknown;
  try {
    parsed = JSON.parse(candidate);
  } catch {
    return { ok: false, errors: ['Отговорът не може да бъде прочетен като JSON.'] };
  }

  return validateBodyParameters(parsed);
}

export const bodyParametersToMeasurements = (
  parameters: BodyParameters
): AvatarMeasurements => ({
  height: parameters.height,
  weight: parameters.weight,
  chest: parameters.chest,
  waist: parameters.waist,
  hip: parameters.hip,
});
