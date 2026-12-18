import type { AiAnalysisResult } from "@/types/blueprint";
import { AiAnalysisSchema } from "@/lib/analysis/schema";
import { MissingApiKeyError, type VisionAnalysisProvider } from "@/lib/analysis/provider";

const SYSTEM_PROMPT = `You are an architectural blueprint reader. Inspect the floor plan image and return ONLY a valid JSON object matching this exact structure. All coordinates (x, y) MUST be normalized to integers or floats between 0 and 1000 relative to the image width and height.
If you cannot read an item or the plan is unreadable, return null for missing fields (or set unreadable=true with a clear unreadableReason) and NEVER invent or guess values.

JSON structure:
{
  "unreadable": boolean,
  "unreadableReason": string | null,
  "overallDimensionsText": string | null,
  "rooms": [
    { "label": string, "type": string, "point": { "x": number, "y": number }, "confidence": number }
  ],
  "dimensions": [
    { "text": string, "valueMeters": number | null, "start": { "x": number, "y": number }, "end": { "x": number, "y": number }, "confidence": number }
  ],
  "openings": [
    { "type": "door" | "window", "point": { "x": number, "y": number }, "widthMeters": number | null, "confidence": number }
  ],
  "stairs": [
    { "point": { "x": number, "y": number }, "confidence": number }
  ],
  "notes": string[]
}`;

export class GeminiVisionProvider implements VisionAnalysisProvider {
  readonly name = "google-gemini";

  async analyzeBlueprint(imageBase64: string, mimeType: string): Promise<AiAnalysisResult> {
    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      throw new MissingApiKeyError();
    }

    const model = process.env.GEMINI_MODEL?.trim() || "gemini-3.8-flash";
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model
    )}:generateContent?key=${encodeURIComponent(apiKey)}`;

    let lastError: string = "Unknown Gemini response error";

    for (let attempt = 0; attempt < 2; attempt++) {
      const promptText =
        attempt === 0
          ? SYSTEM_PROMPT
          : `${SYSTEM_PROMPT}\n\nPrevious response failed JSON validation (${lastError}). Output strictly valid JSON with coordinates in 0..1000.`;

      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                { text: promptText },
                {
                  inlineData: {
                    mimeType,
                    data: imageBase64,
                  },
                },
              ],
            },
          ],
          generationConfig: {
            responseMimeType: "application/json",
            temperature: 0.1,
          },
        }),
      });

      if (!res.ok) {
        const errBody = await res.text().catch(() => "");
        throw new Error(`Gemini API returned HTTP ${res.status}: ${errBody.slice(0, 200)}`);
      }

      const payload = (await res.json()) as {
        candidates?: Array<{
          content?: { parts?: Array<{ text?: string }> };
        }>;
      };
      const rawText = payload?.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
      if (!rawText) {
        lastError = "Empty text in Gemini candidate";
        continue;
      }

      try {
        const cleaned = rawText
          .replace(/^```json\s*/i, "")
          .replace(/^```\s*/i, "")
          .replace(/```$/i, "")
          .trim();
        const json = JSON.parse(cleaned);
        const validated = AiAnalysisSchema.safeParse(json);
        if (validated.success) {
          return validated.data;
        }
        lastError = validated.error.issues.map((i) => i.message).join("; ");
      } catch (err) {
        lastError = err instanceof Error ? err.message : "Invalid JSON syntax";
      }
    }

    throw new Error(`AI JSON validation failed after retry: ${lastError}`);
  }
}
