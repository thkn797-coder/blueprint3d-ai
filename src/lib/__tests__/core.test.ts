import { describe, expect, it } from "vitest";
import {
  orientedBoundingBox,
  pointInPolygon,
  polygonCentroid,
  polygonPerimeter,
  shoelaceArea,
  snapPolygonAxes,
} from "@/lib/geometry";
import {
  computeCalibrationFromTwoPoints,
  fromMeters,
  pixelsToMeters,
  pxAreaToSqMeters,
  toMeters,
} from "@/lib/units";
import { AiAnalysisSchema } from "@/lib/analysis/schema";
import { mergeAiAnalysisIntoModel } from "@/lib/analysis/merge";
import type { BlueprintModel } from "@/types/blueprint";

describe("geometry utilities", () => {
  it("computes exact shoelace area and perimeter for a rectangle", () => {
    const rect = [
      { x: 10, y: 20 },
      { x: 210, y: 20 },
      { x: 210, y: 120 },
      { x: 10, y: 120 },
    ];
    expect(shoelaceArea(rect)).toBeCloseTo(20000, 6);
    expect(polygonPerimeter(rect)).toBeCloseTo(600, 6);
    const centroid = polygonCentroid(rect);
    expect(centroid.x).toBeCloseTo(110, 5);
    expect(centroid.y).toBeCloseTo(70, 5);
    const obb = orientedBoundingBox(rect);
    expect(obb.width).toBeCloseTo(100, 4);
    expect(obb.length).toBeCloseTo(200, 4);
  });

  it("snaps near-horizontal and near-vertical edges to exact orthogonal axes", () => {
    const tilted = [
      { x: 0, y: 0 },
      { x: 100, y: 2.5 }, // ~1.4 deg tilt
      { x: 98, y: 100 },
      { x: 0.5, y: 99 },
    ];
    const snapped = snapPolygonAxes(tilted, 7);
    expect(snapped[0].y).toBeCloseTo(snapped[1].y, 6);
    expect(snapped[1].x).toBeCloseTo(snapped[2].x, 6);
    expect(snapped[2].y).toBeCloseTo(snapped[3].y, 6);
    expect(snapped[3].x).toBeCloseTo(snapped[0].x, 6);
  });

  it("detects point-in-polygon accurately", () => {
    const poly = [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 100 },
      { x: 0, y: 100 },
    ];
    expect(pointInPolygon({ x: 50, y: 50 }, poly)).toBe(true);
    expect(pointInPolygon({ x: 120, y: 50 }, poly)).toBe(false);
  });
});

describe("calibration & unit conversion", () => {
  it("converts between m, cm, ft accurately", () => {
    expect(toMeters(250, "cm")).toBeCloseTo(2.5, 6);
    expect(toMeters(10, "ft")).toBeCloseTo(3.048, 6);
    expect(fromMeters(3.048, "ft")).toBeCloseTo(10, 5);
  });

  it("computes two-point calibration and metric room measures", () => {
    const cal = computeCalibrationFromTwoPoints({ x: 0, y: 0 }, { x: 250, y: 0 }, 5, "m");
    expect(cal).not.toBeNull();
    expect(cal!.pixelsPerMeter).toBeCloseTo(50, 6);
    expect(cal!.source).toBe("calibrated by user");
    expect(pixelsToMeters(200, cal!.pixelsPerMeter)).toBeCloseTo(4.0, 6);
    expect(pxAreaToSqMeters(50000, cal!.pixelsPerMeter)).toBeCloseTo(20.0, 6);
  });

  it("returns null for uncalibrated dimensions rather than fabricating values", () => {
    expect(pixelsToMeters(200, null)).toBeNull();
    expect(pxAreaToSqMeters(50000, null)).toBeNull();
    expect(computeCalibrationFromTwoPoints({ x: 0, y: 0 }, { x: 0, y: 0 }, 5, "m")).toBeNull();
  });
});

describe("AI analysis Zod validation", () => {
  it("accepts a valid complete AI JSON payload", () => {
    const valid = {
      unreadable: false,
      unreadableReason: null,
      overallDimensionsText: "12.0m x 9.0m",
      rooms: [
        { label: "Living Room", type: "living", point: { x: 250, y: 300 }, confidence: 0.92 },
      ],
      dimensions: [
        {
          text: "5.2m",
          valueMeters: 5.2,
          start: { x: 100, y: 50 },
          end: { x: 400, y: 50 },
          confidence: 0.88,
        },
      ],
      openings: [{ type: "door", point: { x: 200, y: 400 }, widthMeters: 0.9, confidence: 0.8 }],
      stairs: [],
    };
    const parsed = AiAnalysisSchema.safeParse(valid);
    expect(parsed.success).toBe(true);
  });

  it("accepts incomplete payload by filling safe defaults without inventing geometry", () => {
    const incomplete = {
      unreadable: true,
      unreadableReason: "Too blurry to read text",
    };
    const parsed = AiAnalysisSchema.safeParse(incomplete);
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.rooms).toEqual([]);
      expect(parsed.data.dimensions).toEqual([]);
    }
  });

  it("rejects invalid coordinates outside 0-1000 or invalid opening types", () => {
    const invalid = {
      unreadable: false,
      rooms: [{ label: "Kitchen", type: "kitchen", point: { x: 1500, y: -20 }, confidence: 0.9 }],
      openings: [{ type: "elevator", point: { x: 100, y: 100 } }],
    };
    const parsed = AiAnalysisSchema.safeParse(invalid);
    expect(parsed.success).toBe(false);
  });
});

describe("AI merge logic", () => {
  it("matches AI labels by point-in-polygon, snaps openings, and warns on scale disagreement > 15%", () => {
    const baseModel: BlueprintModel = {
      id: "test-model",
      name: "Test",
      createdAt: 0,
      imageWidth: 1000,
      imageHeight: 1000,
      walls: [
        { id: "w1", start: { x: 100, y: 100 }, end: { x: 500, y: 100 }, thicknessPx: 10, isExterior: true },
        { id: "w2", start: { x: 500, y: 100 }, end: { x: 500, y: 500 }, thicknessPx: 10, isExterior: true },
      ],
      wallContours: [],
      rooms: [
        {
          id: "r1",
          name: "Room 1",
          type: "room",
          polygon: [
            { x: 100, y: 100 },
            { x: 500, y: 100 },
            { x: 500, y: 500 },
            { x: 100, y: 500 },
          ],
          areaPx: 160000,
          widthPx: 400,
          lengthPx: 400,
          perimeterPx: 1600,
          centroid: { x: 300, y: 300 },
          floorMaterial: "wood",
          color: "#93c5fd",
          nameSource: "estimated",
          dimensionSource: "unknown",
        },
      ],
      openings: [],
      calibration: { pixelsPerMeter: null, source: "unknown", referenceUnit: "m" },
      displayUnit: "m",
      wallHeightM: 2.7,
      wallHeightAssumed: true,
      strategyRequested: "auto",
      strategyChosen: "auto (otsu)",
      timings: [],
      isSample: false,
    };

    const aiFixture = {
      unreadable: false,
      unreadableReason: null,
      overallDimensionsText: "8m x 8m",
      rooms: [
        { label: "Living Room", type: "living", point: { x: 300, y: 300 }, confidence: 0.9 },
        { label: "Phantom Patio", type: "outdoor", point: { x: 850, y: 850 }, confidence: 0.4 },
      ],
      dimensions: [
        { text: "4.0m", valueMeters: 4.0, start: { x: 100, y: 100 }, end: { x: 500, y: 100 }, confidence: 0.9 },
        { text: "2.0m", valueMeters: 2.0, start: { x: 500, y: 100 }, end: { x: 500, y: 500 }, confidence: 0.8 },
      ],
      openings: [
        { type: "door" as const, point: { x: 300, y: 105 }, widthMeters: 0.9, confidence: 0.85 },
      ],
      stairs: [],
    };

    const { updatedModel, report } = mergeAiAnalysisIntoModel(baseModel, aiFixture);
    expect(updatedModel.rooms[0].name).toBe("Living Room");
    expect(updatedModel.rooms[0].nameSource).toBe("read from plan text by AI");
    expect(report.unmatchedLabels).toHaveLength(1);
    expect(report.addedOpenings).toBe(1);
    expect(report.scaleDisagreementPct).toBeGreaterThan(15);
    expect(report.scaleWarning).not.toBeNull();
    // Scale must NOT be auto-applied without user confirmation
    expect(updatedModel.calibration.pixelsPerMeter).toBeNull();
  });
});
