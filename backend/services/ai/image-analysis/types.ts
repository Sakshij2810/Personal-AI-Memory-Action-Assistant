// Shared contracts for image-analysis providers.

export type ProviderName = "gemini";

export type ImageAnalysisInput = {
  imageBuffer: Buffer;
  mimeType: string;
};

export type ImageLabel = {
  name: string;
  confidence?: number;
};

export type ImageAnalysisResult = {
  description: string;
  labels: ImageLabel[];
};

export type ImageAnalysisProvider = {
  analyzeImage(input: ImageAnalysisInput): Promise<ImageAnalysisResult>;
};
