import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { GeminiVisionProvider } from "@/lib/analysis/geminiProvider";
import { MissingApiKeyError } from "@/lib/analysis/provider";

export const maxDuration = 60; // Vercel Hobby plan maximum

const RequestSchema = z.object({
  imageBase64: z.string().min(32).max(4_500_000), // <= ~3 MB binary base64
  mimeType: z.enum(["image/jpeg", "image/png", "image/webp"]),
});

// Simple best-effort in-memory rate limiting & daily cap
const ipHits = new Map<string, { count: number; resetAt: number }>();
let dailyCount = 0;
let dailyResetAt = Date.now() + 86_400_000;

function checkRateLimit(ip: string): string | null {
  const now = Date.now();
  if (now > dailyResetAt) {
    dailyCount = 0;
    dailyResetAt = now + 86_400_000;
  }
  const dailyCap = Number(process.env.AI_DAILY_CAP || 200);
  if (dailyCount >= dailyCap) {
    return "Daily AI analysis cap reached on this server.";
  }

  const entry = ipHits.get(ip);
  if (!entry || now > entry.resetAt) {
    ipHits.set(ip, { count: 1, resetAt: now + 60_000 });
  } else {
    entry.count += 1;
    if (entry.count > 12) {
      return "Rate limit exceeded (max 12 requests/minute per IP).";
    }
  }
  dailyCount += 1;
  return null;
}

export async function POST(req: NextRequest) {
  const ip =
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    req.headers.get("x-real-ip") ||
    "unknown";

  const limitErr = checkRateLimit(ip);
  if (limitErr) {
    return NextResponse.json({ available: true, error: limitErr }, { status: 429 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json(
      { available: true, error: "Invalid JSON request body." },
      { status: 400 }
    );
  }

  const parsed = RequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      {
        available: true,
        error: "Invalid payload: expected downscaled JPEG/PNG/WEBP under 3 MB.",
      },
      { status: 400 }
    );
  }

  const provider = new GeminiVisionProvider();
  try {
    const result = await provider.analyzeBlueprint(
      parsed.data.imageBase64,
      parsed.data.mimeType
    );
    return NextResponse.json({
      available: true,
      provider: provider.name,
      analysis: result,
    });
  } catch (err) {
    if (err instanceof MissingApiKeyError) {
      return NextResponse.json(
        {
          available: false,
          error: "AI analysis unavailable (no GEMINI_API_KEY configured on server).",
        },
        { status: 503 }
      );
    }
    const msg = err instanceof Error ? err.message : "AI analysis request failed.";
    return NextResponse.json({ available: true, error: msg }, { status: 502 });
  }
}
