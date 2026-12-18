"use client";

import { getOpenCv } from "@/pipeline/opencvLoader";
import type { PreparedPlan } from "@/pipeline/prepare";

let modelCheckPromise: Promise<boolean> | null = null;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let cachedSession: any = null;

export async function isUnetModelAvailable(): Promise<boolean> {
  if (typeof window === "undefined") return false;
  if (!modelCheckPromise) {
    modelCheckPromise = fetch("/models/unet_walls.onnx", { method: "HEAD" })
      .then((res) => res.ok)
      .catch(() => false);
  }
  return modelCheckPromise;
}

export function resetUnetAvailabilityCache(): void {
  modelCheckPromise = null;
}

/**
 * Runs the trained U-Net ONNX model in the browser via onnxruntime-web (WASM, single-threaded).
 * Contract:
 *  - input "input": [1, 1, 256, 256] float32 grayscale / 255 resized with INTER_AREA
 *  - output "logits": [1, 1, 256, 256] raw logits -> sigmoid > 0.5 -> resize back to plan dims
 */
export async function runUnetSegmentation(prepared: PreparedPlan): Promise<Uint8Array> {
  const ort = await import("onnxruntime-web");
  ort.env.wasm.numThreads = 1;

  if (!cachedSession) {
    cachedSession = await ort.InferenceSession.create("/models/unet_walls.onnx", {
      executionProviders: ["wasm"],
    });
  }

  const cv = await getOpenCv();
  const srcGray = cv.matFromArray(
    prepared.height,
    prepared.width,
    cv.CV_8UC1,
    prepared.grayData
  );
  const resized256 = new cv.Mat();
  cv.resize(srcGray, resized256, new cv.Size(256, 256), 0, 0, cv.INTER_AREA);

  const floatData = new Float32Array(256 * 256);
  const rData = resized256.data;
  for (let i = 0; i < 256 * 256; i++) {
    floatData[i] = rData[i] / 255.0;
  }

  srcGray.delete();
  resized256.delete();

  const inputTensor = new ort.Tensor("float32", floatData, [1, 1, 256, 256]);
  const feeds: Record<string, unknown> = {};
  const inputName = cachedSession.inputNames?.[0] ?? "input";
  feeds[inputName] = inputTensor;

  const results = await cachedSession.run(feeds);
  const outputName = cachedSession.outputNames?.[0] ?? "logits";
  const outputTensor = results[outputName];
  const logits = outputTensor.data as Float32Array;

  const mask256 = new Uint8Array(256 * 256);
  for (let i = 0; i < 256 * 256; i++) {
    const prob = 1 / (1 + Math.exp(-logits[i]));
    mask256[i] = prob >= 0.5 ? 255 : 0;
  }

  const mat256 = cv.matFromArray(256, 256, cv.CV_8UC1, mask256);
  const outMat = new cv.Mat();
  cv.resize(
    mat256,
    outMat,
    new cv.Size(prepared.width, prepared.height),
    0,
    0,
    cv.INTER_NEAREST
  );

  const finalMask = new Uint8Array(outMat.data);
  mat256.delete();
  outMat.delete();

  return finalMask;
}
