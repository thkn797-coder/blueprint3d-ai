"use client";

import type {
  BlueprintModel,
  CalibrationState,
  Point2D,
  SegmentationStrategy,
} from "@/types/blueprint";
import { pointInPolygon } from "@/lib/geometry";
import type { SampleBlueprintSpec } from "@/lib/samples";
import { prepareImage, type PreparedPlan } from "@/pipeline/prepare";
import { polygonizeMask } from "@/pipeline/polygonize";
import { segmentWalls, type EyedropperConfig } from "@/pipeline/segment";

export interface PipelineRunOutput {
  model: BlueprintModel;
  prepared: PreparedPlan;
  mask: Uint8Array;
}

export interface RunPipelineOptions {
  name: string;
  strategy?: SegmentationStrategy;
  perspectiveCorners?: [Point2D, Point2D, Point2D, Point2D] | null;
  eyedropper?: EyedropperConfig;
  unetRunner?: (prepared: PreparedPlan) => Promise<Uint8Array>;
  sampleSpec?: SampleBlueprintSpec | null;
  wallHeightM?: number;
  existingCalibration?: CalibrationState | null;
}

export async function runBlueprintPipeline(
  source: HTMLImageElement | HTMLCanvasElement,
  options: RunPipelineOptions
): Promise<PipelineRunOutput> {
  const prepared = await prepareImage(source, options.perspectiveCorners);

  const seg = await segmentWalls(
    prepared,
    options.strategy ?? "auto",
    options.eyedropper,
    options.unetRunner
  );

  // Determine calibration: sample pre-calibration, existing calibration, or uncalibrated
  let calibration: CalibrationState = options.existingCalibration ?? {
    pixelsPerMeter: null,
    source: "unknown",
    referenceUnit: "m",
  };

  const sampleSpec = options.sampleSpec;
  if (sampleSpec) {
    // Adjust px/m if prepared scaled down from original sample dimensions
    const scaleRatio = prepared.width / sampleSpec.width;
    calibration = {
      pixelsPerMeter: sampleSpec.pixelsPerMeter * scaleRatio,
      source: "estimated",
      referenceUnit: "m",
    };
  }

  const poly = await polygonizeMask(
    seg.mask,
    seg.width,
    seg.height,
    calibration.pixelsPerMeter
  );

  let rooms = poly.rooms;
  let openings = poly.openings;

  // If this is a known sample, map its known room labels & openings by centroid/coordinates
  // and mark clearly as sample data (never claiming AI origin).
  if (sampleSpec) {
    const scaleRatio = prepared.width / sampleSpec.width;
    rooms = rooms.map((r) => {
      const matched = sampleSpec.rooms.find((sr) => {
        const cx = (sr.x + sr.w / 2) * scaleRatio;
        const cy = (sr.y + sr.h / 2) * scaleRatio;
        return pointInPolygon({ x: cx, y: cy }, r.polygon);
      });
      if (!matched) return r;
      return {
        ...r,
        name: matched.name,
        type: matched.type,
        floorMaterial: matched.floorMaterial,
        nameSource: "estimated",
        dimensionSource: "estimated",
      };
    });

    if (openings.length === 0 && sampleSpec.openings.length > 0) {
      openings = sampleSpec.openings.map((op, i) => ({
        id: `sample-opening-${i + 1}`,
        type: op.type,
        center: {
          x: (op.horizontal ? op.x + op.lengthPx / 2 : op.x + sampleSpec.wallThickness / 2) * scaleRatio,
          y: (op.horizontal ? op.y + sampleSpec.wallThickness / 2 : op.y + op.lengthPx / 2) * scaleRatio,
        },
        widthPx: op.lengthPx * scaleRatio,
        angleRad: op.horizontal ? 0 : Math.PI / 2,
        sillHeightM: op.type === "window" ? 0.9 : 0,
        heightM: op.type === "window" ? 1.2 : 2.1,
        source: "estimated",
      }));
    }
  }

  const wallContours = poly.wallContours;
  const walls = poly.walls;

  const model: BlueprintModel = {
    id: `bp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    name: options.name,
    createdAt: Date.now(),
    imageWidth: prepared.width,
    imageHeight: prepared.height,
    walls,
    wallContours,
    rooms,
    openings,
    calibration,
    displayUnit: "m",
    wallHeightM: options.wallHeightM ?? 2.7,
    wallHeightAssumed: options.wallHeightM === undefined,
    strategyRequested: options.strategy ?? "auto",
    strategyChosen: seg.strategyChosen,
    strategyCandidates: seg.candidates,
    timings: [
      { stage: "Prepare & Rectify", ms: prepared.elapsedMs },
      { stage: "Wall Segmentation", ms: seg.elapsedMs },
      { stage: "Polygonize & Topology", ms: poly.elapsedMs },
    ],
    isSample: Boolean(sampleSpec),
    sampleLabel: sampleSpec ? `Sample: ${sampleSpec.title}` : undefined,
    aiAnalysis: null,
    aiMergeReport: null,
    aiStatus: "AI analysis not run",
  };

  return { model, prepared, mask: seg.mask };
}
