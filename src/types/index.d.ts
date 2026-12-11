// Core types for AI Studio application

export interface UploadedImage {
  file: File;
  previewUrl: string;
  name: string;
  size: number;
}

export interface AvatarMeasurements {
  bust: number;
  waist: number;
  hips: number;
  height: number;
  shoulderWidth: number;
  chestDepth: number;
}

export interface TryOnResult {
  imageUrl: string;
  confidenceScore: number;
  modelVersion: string;
  processingTimeMs: number;
}
