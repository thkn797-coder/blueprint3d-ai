"use client";

import type { Point2D } from "@/types/blueprint";
import { getOpenCv } from "@/pipeline/opencvLoader";

export interface PreparedPlan {
  width: number;
  height: number;
  canvas: HTMLCanvasElement;
  rgbaData: ImageData;
  grayData: Uint8ClampedArray;
  elapsedMs: number;
}

/**
 * Stage 1: Prepare image — resize longest side <= 1024px, optional 4-point
 * perspective rectification, grayscale conversion, and light Gaussian blur.
 */
export async function prepareImage(
  source: HTMLImageElement | HTMLCanvasElement,
  perspectiveCorners?: [Point2D, Point2D, Point2D, Point2D] | null
): Promise<PreparedPlan> {
  const t0 = performance.now();
  const srcW = source instanceof HTMLImageElement ? source.naturalWidth || source.width : source.width;
  const srcH = source instanceof HTMLImageElement ? source.naturalHeight || source.height : source.height;

  if (!srcW || !srcH) {
    throw new Error("Input image has zero dimensions or could not be decoded.");
  }

  const maxSide = 1024;
  const scale = Math.min(1, maxSide / Math.max(srcW, srcH));
  const width = Math.max(16, Math.round(srcW * scale));
  const height = Math.max(16, Math.round(srcH * scale));

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) {
    throw new Error("Failed to acquire 2D canvas context.");
  }
  ctx.drawImage(source, 0, 0, width, height);

  const cv = await getOpenCv();
  let srcMat = cv.imread(canvas);

  // Optional 4-corner perspective rectification (TL, TR, BR, BL in normalized 0..1 coords)
  if (perspectiveCorners && perspectiveCorners.length === 4) {
    const [tl, tr, br, bl] = perspectiveCorners.map((p) => ({
      x: p.x * width,
      y: p.y * height,
    }));
    const topW = Math.hypot(tr.x - tl.x, tr.y - tl.y);
    const botW = Math.hypot(br.x - bl.x, br.y - bl.y);
    const leftH = Math.hypot(bl.x - tl.x, bl.y - tl.y);
    const rightH = Math.hypot(br.x - tr.x, br.y - tr.y);
    const outW = Math.max(64, Math.min(width, Math.round(Math.max(topW, botW))));
    const outH = Math.max(64, Math.min(height, Math.round(Math.max(leftH, rightH))));

    const srcPts = cv.matFromArray(4, 1, cv.CV_32FC2, [
      tl.x, tl.y,
      tr.x, tr.y,
      br.x, br.y,
      bl.x, bl.y,
    ]);
    const dstPts = cv.matFromArray(4, 1, cv.CV_32FC2, [
      0, 0,
      outW - 1, 0,
      outW - 1, outH - 1,
      0, outH - 1,
    ]);
    const M = cv.getPerspectiveTransform(srcPts, dstPts);
    const warped = new cv.Mat();
    cv.warpPerspective(srcMat, warped, M, new cv.Size(outW, outH));

    srcPts.delete();
    dstPts.delete();
    M.delete();
    srcMat.delete();
    srcMat = warped;

    canvas.width = outW;
    canvas.height = outH;
    cv.imshow(canvas, srcMat);
  }

  const finalW = srcMat.cols;
  const finalH = srcMat.rows;
  const rgbaData = ctx.getImageData(0, 0, finalW, finalH);

  const gray = new cv.Mat();
  const blurred = new cv.Mat();
  cv.cvtColor(srcMat, gray, cv.COLOR_RGBA2GRAY);
  cv.GaussianBlur(gray, blurred, new cv.Size(3, 3), 0);

  const grayData = new Uint8ClampedArray(blurred.data);

  srcMat.delete();
  gray.delete();
  blurred.delete();

  return {
    width: finalW,
    height: finalH,
    canvas,
    rgbaData,
    grayData,
    elapsedMs: performance.now() - t0,
  };
}
