"use client";

import type { SegmentationStrategy, StrategyCandidate } from "@/types/blueprint";
import { getOpenCv } from "@/pipeline/opencvLoader";
import type { PreparedPlan } from "@/pipeline/prepare";

export interface EyedropperConfig {
  pickedLabColors: Array<[number, number, number]>;
  tolerance: number;
  invert: boolean;
}

export interface SegmentationResult {
  width: number;
  height: number;
  /** Binary wall mask: 255 = wall, 0 = background */
  mask: Uint8Array;
  strategyChosen: string;
  candidates: StrategyCandidate[];
  elapsedMs: number;
}

/* eslint-disable @typescript-eslint/no-explicit-any */
function cleanBinaryMask(cv: any, srcMask: any): any {
  const cleaned = new cv.Mat();
  const kClose = cv.getStructuringElement(cv.MORPH_RECT, new cv.Size(3, 3));
  // Avoid even-sized (e.g. 2x2) MORPH_OPEN here because OpenCV shifts the mask by (+1, +1) px.
  cv.morphologyEx(srcMask, cleaned, cv.MORPH_CLOSE, kClose);
  kClose.delete();
  return cleaned;
}

function evaluateMaskQuality(
  cv: any,
  maskMat: any,
  strategy: "otsu" | "adaptive" | "darkline"
): StrategyCandidate {
  const totalPixels = maskMat.rows * maskMat.cols;
  const nonZero = cv.countNonZero(maskMat);
  const foregroundRatio = totalPixels > 0 ? nonZero / totalPixels : 0;

  const contours = new cv.MatVector();
  const hierarchy = new cv.Mat();
  const clone = maskMat.clone();
  cv.findContours(clone, contours, hierarchy, cv.RETR_CCOMP, cv.CHAIN_APPROX_SIMPLE);

  const minRoomArea = Math.max(900, totalPixels * 0.006);
  let roomCount = 0;
  // hierarchy is 1xN 4-channel int32: [next, prev, first_child, parent]
  const hData = hierarchy.data32S;
  for (let i = 0; i < contours.size(); i++) {
    const parentIdx = hData[i * 4 + 3];
    if (parentIdx >= 0) {
      const cnt = contours.get(i);
      const area = cv.contourArea(cnt);
      cnt.delete();
      if (area >= minRoomArea && area < totalPixels * 0.9) {
        roomCount++;
      }
    }
  }

  clone.delete();
  contours.delete();
  hierarchy.delete();

  // Heuristic score: reward foreground in [3%, 40%] and >= 1 enclosed room
  let score = 0;
  if (foregroundRatio >= 0.03 && foregroundRatio <= 0.40) {
    score += 50 - Math.abs(foregroundRatio - 0.14) * 80;
  } else {
    score -= 40;
  }
  if (roomCount >= 1) {
    score += 40 + Math.min(roomCount, 12) * 5;
  } else {
    score -= 50;
  }

  return {
    strategy,
    foregroundRatio,
    roomCount,
    score,
  };
}

function buildOtsuMask(cv: any, grayMat: any): any {
  const bin = new cv.Mat();
  // Detect whether plan is dark-on-light (most plans) or light-on-dark (blue blueprints)
  const meanScalar = cv.mean(grayMat);
  const meanVal = meanScalar[0];
  const threshFlag = meanVal < 110 ? cv.THRESH_BINARY | cv.THRESH_OTSU : cv.THRESH_BINARY_INV | cv.THRESH_OTSU;
  cv.threshold(grayMat, bin, 0, 255, threshFlag);
  const cleaned = cleanBinaryMask(cv, bin);
  bin.delete();
  return cleaned;
}

function buildAdaptiveMask(cv: any, grayMat: any): any {
  const bin = new cv.Mat();
  const meanVal = cv.mean(grayMat)[0];
  const threshType = meanVal < 110 ? cv.THRESH_BINARY : cv.THRESH_BINARY_INV;
  cv.adaptiveThreshold(
    grayMat,
    bin,
    255,
    cv.ADAPTIVE_THRESH_GAUSSIAN_C,
    threshType,
    21,
    7
  );
  const cleaned = cleanBinaryMask(cv, bin);
  bin.delete();
  return cleaned;
}

function buildDarkLineMask(cv: any, rgbaMat: any): any {
  const bgr = new cv.Mat();
  const hsv = new cv.Mat();
  cv.cvtColor(rgbaMat, bgr, cv.COLOR_RGBA2BGR);
  cv.cvtColor(bgr, hsv, cv.COLOR_BGR2HSV);

  // Dark lines: low Value (V <= 115), or very bright lines on dark blue blueprint
  const meanBgr = cv.mean(bgr);
  const avgLum = (meanBgr[0] + meanBgr[1] + meanBgr[2]) / 3;
  const mask = new cv.Mat();

  if (avgLum < 110) {
    const low = new cv.Mat(hsv.rows, hsv.cols, hsv.type(), [0, 0, 175, 0]);
    const high = new cv.Mat(hsv.rows, hsv.cols, hsv.type(), [180, 90, 255, 0]);
    cv.inRange(hsv, low, high, mask);
    low.delete();
    high.delete();
  } else {
    const low = new cv.Mat(hsv.rows, hsv.cols, hsv.type(), [0, 0, 0, 0]);
    const high = new cv.Mat(hsv.rows, hsv.cols, hsv.type(), [180, 255, 115, 0]);
    cv.inRange(hsv, low, high, mask);
    low.delete();
    high.delete();
  }

  const cleaned = cleanBinaryMask(cv, mask);
  bgr.delete();
  hsv.delete();
  mask.delete();
  return cleaned;
}

export function rgbToLabApprox(r: number, g: number, b: number): [number, number, number] {
  // Fast sRGB -> CIE Lab conversion for eyedropper color matching
  let sr = r / 255;
  let sg = g / 255;
  let sb = b / 255;
  sr = sr > 0.04045 ? Math.pow((sr + 0.055) / 1.055, 2.4) : sr / 12.92;
  sg = sg > 0.04045 ? Math.pow((sg + 0.055) / 1.055, 2.4) : sg / 12.92;
  sb = sb > 0.04045 ? Math.pow((sb + 0.055) / 1.055, 2.4) : sb / 12.92;

  const x = (sr * 0.4124 + sg * 0.3576 + sb * 0.1805) / 0.95047;
  const y = (sr * 0.2126 + sg * 0.7152 + sb * 0.0722) / 1.0;
  const z = (sr * 0.0193 + sg * 0.1192 + sb * 0.9505) / 1.08883;

  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const fx = f(x);
  const fy = f(y);
  const fz = f(z);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

function buildEyedropperMask(
  cv: any,
  rgbaData: ImageData,
  config: EyedropperConfig
): any {
  const { width, height, data } = rgbaData;
  const raw = new Uint8Array(width * height);
  const tolSq = config.tolerance * config.tolerance;

  for (let i = 0; i < width * height; i++) {
    const r = data[i * 4];
    const g = data[i * 4 + 1];
    const b = data[i * 4 + 2];
    const [L, A, B] = rgbToLabApprox(r, g, b);
    let matched = false;
    for (const [tL, tA, tB] of config.pickedLabColors) {
      const dL = L - tL;
      const dA = A - tA;
      const dB = B - tB;
      if (dL * dL + dA * dA + dB * dB <= tolSq) {
        matched = true;
        break;
      }
    }
    const isWall = config.invert ? !matched : matched;
    raw[i] = isWall ? 255 : 0;
  }

  const mat = cv.matFromArray(height, width, cv.CV_8UC1, raw);
  const cleaned = cleanBinaryMask(cv, mat);
  mat.delete();
  return cleaned;
}

/**
 * Stage 2: Swappable wall segmentation stage.
 * Supports AUTO strategy selection, Otsu, Adaptive, Dark-line, Eyedropper, or U-Net.
 */
export async function segmentWalls(
  prepared: PreparedPlan,
  strategy: SegmentationStrategy = "auto",
  eyedropper?: EyedropperConfig,
  unetRunner?: (prepared: PreparedPlan) => Promise<Uint8Array>
): Promise<SegmentationResult> {
  const t0 = performance.now();
  const cv = await getOpenCv();

  if (strategy === "unet" && unetRunner) {
    const rawMask = await unetRunner(prepared);
    return {
      width: prepared.width,
      height: prepared.height,
      mask: rawMask,
      strategyChosen: "unet",
      candidates: [],
      elapsedMs: performance.now() - t0,
    };
  }

  if (strategy === "eyedropper" && eyedropper && eyedropper.pickedLabColors.length > 0) {
    const eyeMat = buildEyedropperMask(cv, prepared.rgbaData, eyedropper);
    const out = new Uint8Array(eyeMat.data);
    eyeMat.delete();
    return {
      width: prepared.width,
      height: prepared.height,
      mask: out,
      strategyChosen: "eyedropper",
      candidates: [],
      elapsedMs: performance.now() - t0,
    };
  }

  const grayMat = cv.matFromArray(prepared.height, prepared.width, cv.CV_8UC1, prepared.grayData);
  const rgbaMat = cv.matFromArray(prepared.height, prepared.width, cv.CV_8UC4, prepared.rgbaData.data);

  try {
    if (strategy === "otsu") {
      const m = buildOtsuMask(cv, grayMat);
      const out = new Uint8Array(m.data);
      const cand = evaluateMaskQuality(cv, m, "otsu");
      m.delete();
      return {
        width: prepared.width,
        height: prepared.height,
        mask: out,
        strategyChosen: "otsu",
        candidates: [cand],
        elapsedMs: performance.now() - t0,
      };
    }

    if (strategy === "adaptive") {
      const m = buildAdaptiveMask(cv, grayMat);
      const out = new Uint8Array(m.data);
      const cand = evaluateMaskQuality(cv, m, "adaptive");
      m.delete();
      return {
        width: prepared.width,
        height: prepared.height,
        mask: out,
        strategyChosen: "adaptive",
        candidates: [cand],
        elapsedMs: performance.now() - t0,
      };
    }

    if (strategy === "darkline") {
      const m = buildDarkLineMask(cv, rgbaMat);
      const out = new Uint8Array(m.data);
      const cand = evaluateMaskQuality(cv, m, "darkline");
      m.delete();
      return {
        width: prepared.width,
        height: prepared.height,
        mask: out,
        strategyChosen: "darkline",
        candidates: [cand],
        elapsedMs: performance.now() - t0,
      };
    }

    // AUTO: run all 3 baseline strategies and pick the highest-scoring mask
    const mOtsu = buildOtsuMask(cv, grayMat);
    const mAdap = buildAdaptiveMask(cv, grayMat);
    const mDark = buildDarkLineMask(cv, rgbaMat);

    const cOtsu = evaluateMaskQuality(cv, mOtsu, "otsu");
    const cAdap = evaluateMaskQuality(cv, mAdap, "adaptive");
    const cDark = evaluateMaskQuality(cv, mDark, "darkline");

    const candidates = [cOtsu, cAdap, cDark];
    const mats = { otsu: mOtsu, adaptive: mAdap, darkline: mDark };

    let best = cDark;
    for (const c of candidates) {
      if (c.score > best.score) best = c;
    }

    const bestMat = mats[best.strategy];
    const out = new Uint8Array(bestMat.data);

    mOtsu.delete();
    mAdap.delete();
    mDark.delete();

    return {
      width: prepared.width,
      height: prepared.height,
      mask: out,
      strategyChosen: `auto (${best.strategy})`,
      candidates,
      elapsedMs: performance.now() - t0,
    };
  } finally {
    grayMat.delete();
    rgbaMat.delete();
  }
}
