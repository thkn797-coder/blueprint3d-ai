import type { AiAnalysisResult } from "@/types/blueprint";

export interface VisionAnalysisProvider {
  readonly name: string;
  analyzeBlueprint(imageBase64: string, mimeType: string): Promise<AiAnalysisResult>;
}

export class MissingApiKeyError extends Error {
  constructor(message = "AI analysis unavailable: GEMINI_API_KEY is not configured.") {
    super(message);
    this.name = "MissingApiKeyError";
  }
}
