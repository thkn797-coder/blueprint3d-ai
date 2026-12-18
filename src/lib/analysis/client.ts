"use client";

import type { AiAnalysisResult } from "@/types/blueprint";

const AI_CACHE_PREFIX = "blueprint3d_ai_cache_";
const memoryCache = new Map<string, AiAnalysisResult>();

async function sha256Hex(text: string): Promise<string> {
  if (typeof crypto !== "undefined" && crypto.subtle) {
    const data = new TextEncoder().encode(text);
    const hash = await crypto.subtle.digest("SHA-256", data);
    return Array.from(new Uint8Array(hash))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  }
  return `${text.length}-${text.slice(0, 32)}`;
}

export function downscaleToJpegBase64(
  source: HTMLImageElement | HTMLCanvasElement,
  maxSide = 1400,
  quality = 0.85
): { base64: string; mimeType: "image/jpeg" } {
  const srcW =
    source instanceof HTMLImageElement ? source.naturalWidth || source.width : source.width;
  const srcH =
    source instanceof HTMLImageElement ? source.naturalHeight || source.height : source.height;
  const scale = Math.min(1, maxSide / Math.max(srcW, srcH));
  const w = Math.max(16, Math.round(srcW * scale));
  const h = Math.max(16, Math.round(srcH * scale));

  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Failed to create 2D canvas for JPEG export.");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(source, 0, 0, w, h);

  const dataUrl = canvas.toDataURL("image/jpeg", quality);
  const base64 = dataUrl.split(",")[1] ?? "";
  return { base64, mimeType: "image/jpeg" };
}

export async function requestAiBlueprintAnalysis(
  source: HTMLImageElement | HTMLCanvasElement
): Promise<{
  available: boolean;
  analysis?: AiAnalysisResult;
  error?: string;
  cached?: boolean;
}> {
  const { base64, mimeType } = downscaleToJpegBase64(source, 1400, 0.85);
  const hash = await sha256Hex(base64);

  const memHit = memoryCache.get(hash);
  if (memHit) {
    return { available: true, analysis: memHit, cached: true };
  }

  try {
    const lsRaw = localStorage.getItem(AI_CACHE_PREFIX + hash);
    if (lsRaw) {
      const parsed = JSON.parse(lsRaw) as AiAnalysisResult;
      memoryCache.set(hash, parsed);
      return { available: true, analysis: parsed, cached: true };
    }
  } catch {
    // ignore cache error
  }

  const res = await fetch("/api/analyze", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ imageBase64: base64, mimeType }),
  });

  const data = (await res.json()) as {
    available?: boolean;
    analysis?: AiAnalysisResult;
    error?: string;
  };

  if (!res.ok || !data.analysis) {
    return {
      available: data.available ?? false,
      error: data.error ?? `AI request failed (${res.status})`,
    };
  }

  memoryCache.set(hash, data.analysis);
  try {
    localStorage.setItem(AI_CACHE_PREFIX + hash, JSON.stringify(data.analysis));
  } catch {
    // ignore quota
  }

  return { available: true, analysis: data.analysis, cached: false };
}
