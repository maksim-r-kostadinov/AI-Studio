import type { FormEvent } from 'react';
import {
  DEFAULT_MEASUREMENTS,
  MEASUREMENT_FIELDS,
  areMeasurementsValid,
  type AvatarMeasurements,
  type MeasurementKey,
} from '../../types/body';

export interface MeasurementPanelProps {
  draft: AvatarMeasurements;
  applied: AvatarMeasurements;
  onDraftChange: (key: MeasurementKey, rawValue: string) => void;
  onApply: () => void;
  onReset: () => void;
}

const GIRTH_FIELDS: Array<{ key: MeasurementKey; label: string }> = [
  { key: 'chest', label: 'Гърди' },
  { key: 'waist', label: 'Талия' },
  { key: 'hip', label: 'Ханш' },
];

const formatDelta = (value: number) => {
  const rounded = Math.round(value);
  return `${rounded > 0 ? '+' : ''}${rounded}%`;
};

export function MeasurementPanel({
  draft,
  applied,
  onDraftChange,
  onApply,
  onReset,
}: MeasurementPanelProps) {
  const dirty = MEASUREMENT_FIELDS.some(
    (field) => draft[field.key] !== applied[field.key]
  );
  const valid = areMeasurementsValid(draft);

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (valid) onApply();
  };

  return (
    <section
      id="ai-measurements"
      className="ai-measurements"
      aria-labelledby="ai-measurements-title"
    >
      <div className="ai-measurements__intro">
        <p className="ai-section-eyebrow">Тяло и пропорции</p>
        <h2 id="ai-measurements-title" className="ai-section-title">
          Моите размери
        </h2>
        <p className="ai-section-copy">
          Тези стойности оформят директно процедурния 3D манекен: височината управлява
          мащаба, а обиколките променят раменете, талията и ханша. Промените се прилагат
          след натискане на „Приложи към манекена“ и се пазят само в тази сесия.
        </p>
        <div className="ai-measurements__applied" aria-live="polite">
          <span className="ai-measurements__applied-label">Активни размери</span>
          <span>{applied.height} см</span>
          <span>{applied.weight} кг</span>
          <span>гърди {applied.chest}</span>
          <span>талия {applied.waist}</span>
          <span>ханш {applied.hip}</span>
        </div>
      </div>

      <form className="ai-measurements__form" onSubmit={submit} noValidate>
        <div className="ai-measurements__fields">
          {MEASUREMENT_FIELDS.map((field) => {
            const value = draft[field.key];
            const invalid = !Number.isFinite(value) || value < field.min || value > field.max;
            return (
              <label key={field.key} className="ai-measure-field">
                <span className="ai-measure-field__label">{field.label}</span>
                <span className="ai-measure-field__control">
                  <input
                    className={`ai-measure-field__input${invalid ? ' is-invalid' : ''}`}
                    type="number"
                    inputMode="numeric"
                    required
                    min={field.min}
                    max={field.max}
                    step={1}
                    value={Number.isFinite(value) ? value : ''}
                    onChange={(event) => onDraftChange(field.key, event.target.value)}
                    aria-invalid={invalid}
                    aria-describedby={`ai-range-${field.key}`}
                  />
                  <span className="ai-measure-field__unit">{field.unit}</span>
                </span>
                <span id={`ai-range-${field.key}`} className="ai-measure-field__range">
                  {field.min}–{field.max} {field.unit}
                </span>
              </label>
            );
          })}
        </div>

        <div className="ai-measurements__relationship">
          <div>
            <p className="ai-measurements__relationship-title">Влияние върху силуета</p>
            <p className="ai-measurements__relationship-copy">
              Процентите са спрямо стандартния манекен 170 см / 92–74–98.
            </p>
          </div>
          <div className="ai-impact-list">
            {GIRTH_FIELDS.map((field) => {
              const baseline =
                field.key === 'chest'
                  ? DEFAULT_MEASUREMENTS.chest
                  : field.key === 'waist'
                    ? DEFAULT_MEASUREMENTS.waist
                    : DEFAULT_MEASUREMENTS.hip;
              const delta = (draft[field.key] / baseline - 1) * 100;
              const barWidth = Math.min(100, Math.max(10, 50 + delta * 2.2));
              return (
                <div key={field.key} className="ai-impact">
                  <span className="ai-impact__label">{field.label}</span>
                  <span className="ai-impact__track" aria-hidden="true">
                    <span
                      className="ai-impact__bar"
                      style={{ width: `${barWidth}%` }}
                    />
                  </span>
                  <span className="ai-impact__value">{formatDelta(delta)}</span>
                </div>
              );
            })}
          </div>
        </div>

        {!valid && (
          <p className="ai-measurements__error" role="alert">
            Въведете стойности в допустимите диапазони, за да приложите размерите.
          </p>
        )}

        <div className="ai-measurements__actions">
          <span className={`ai-measurements__state${dirty ? ' is-dirty' : ''}`}>
            {dirty ? 'Има неприложени промени' : 'Манекенът е синхронизиран'}
          </span>
          <div className="ai-measurements__buttons">
            <button type="button" className="ai-btn ai-btn--secondary" onClick={onReset}>
              Нулирай
            </button>
            <button type="submit" className="ai-btn ai-btn--primary" disabled={!valid || !dirty}>
              Приложи към манекена
            </button>
          </div>
        </div>
      </form>
    </section>
  );
}
