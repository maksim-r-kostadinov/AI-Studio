export interface AvatarMeasurements {
  height: number;
  weight: number;
  chest: number;
  waist: number;
  hip: number;
}

export type MeasurementKey = keyof AvatarMeasurements;

export const DEFAULT_MEASUREMENTS: AvatarMeasurements = {
  height: 170,
  weight: 65,
  chest: 92,
  waist: 74,
  hip: 98,
};

export interface MeasurementField {
  key: MeasurementKey;
  label: string;
  unit: string;
  min: number;
  max: number;
}

export const MEASUREMENT_FIELDS: MeasurementField[] = [
  { key: 'height', label: 'Височина', unit: 'см', min: 120, max: 220 },
  { key: 'weight', label: 'Тегло', unit: 'кг', min: 35, max: 180 },
  { key: 'chest', label: 'Гърди', unit: 'см', min: 60, max: 160 },
  { key: 'waist', label: 'Талия', unit: 'см', min: 50, max: 150 },
  { key: 'hip', label: 'Ханш', unit: 'см', min: 65, max: 170 },
];

export const isMeasurementKey = (value: string): value is MeasurementKey =>
  MEASUREMENT_FIELDS.some((field) => field.key === value);

/** True when every value is finite and inside its anatomical range. */
export const areMeasurementsValid = (value: AvatarMeasurements): boolean =>
  MEASUREMENT_FIELDS.every((field) => {
    const measurement = value[field.key];
    return Number.isFinite(measurement) && measurement >= field.min && measurement <= field.max;
  });
