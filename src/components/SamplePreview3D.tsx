"use client";

import dynamic from "next/dynamic";
import React, { useMemo, useState } from "react";
import type { BlueprintModel, Point2D, Room, WallSegment } from "@/types/blueprint";
import { SAMPLE_BLUEPRINTS } from "@/lib/samples";
import { orientedBoundingBox, polygonCentroid, polygonPerimeter, shoelaceArea } from "@/lib/geometry";

const Viewer3D = dynamic(() => import("@/components/Viewer3D"), {
  ssr: false,
  loading: () => (
    <div className="w-full h-full flex items-center justify-center bg-slate-100 text-slate-500 text-sm">
      Initializing 3D preview…
    </div>
  ),
});

/**
 * Builds a deterministic 3D model directly from the residential sample spec
 * for instant landing-page preview (clearly labeled as sample preview).
 */
function buildPreviewModel(): BlueprintModel {
  const spec = SAMPLE_BLUEPRINTS[0];
  const rooms: Room[] = [];
  const walls: WallSegment[] = [];
  const t = spec.wallThickness;

  spec.rooms.forEach((sr, idx) => {
    const poly: Point2D[] = [
      { x: sr.x, y: sr.y },
      { x: sr.x + sr.w, y: sr.y },
      { x: sr.x + sr.w, y: sr.y + sr.h },
      { x: sr.x, y: sr.y + sr.h },
    ];
    const obb = orientedBoundingBox(poly);
    rooms.push({
      id: `preview-room-${idx + 1}`,
      name: sr.name,
      type: sr.type,
      polygon: poly,
      areaPx: shoelaceArea(poly),
      widthPx: obb.width,
      lengthPx: obb.length,
      perimeterPx: polygonPerimeter(poly),
      centroid: polygonCentroid(poly),
      floorMaterial: sr.floorMaterial,
      color: "#93c5fd",
      nameSource: "estimated",
      dimensionSource: "estimated",
    });

    const corners = [
      { x: sr.x - t * 0.5, y: sr.y - t * 0.5 },
      { x: sr.x + sr.w + t * 0.5, y: sr.y - t * 0.5 },
      { x: sr.x + sr.w + t * 0.5, y: sr.y + sr.h + t * 0.5 },
      { x: sr.x - t * 0.5, y: sr.y + sr.h + t * 0.5 },
    ];
    for (let k = 0; k < 4; k++) {
      walls.push({
        id: `pw-${idx}-${k}`,
        start: corners[k],
        end: corners[(k + 1) % 4],
        thicknessPx: t,
        isExterior: idx === 0,
      });
    }
  });

  const openings = spec.openings.map((op, i) => ({
    id: `pop-${i}`,
    type: op.type,
    center: {
      x: op.horizontal ? op.x + op.lengthPx / 2 : op.x + t / 2,
      y: op.horizontal ? op.y + t / 2 : op.y + op.lengthPx / 2,
    },
    widthPx: op.lengthPx,
    angleRad: op.horizontal ? 0 : Math.PI / 2,
    sillHeightM: op.type === "window" ? 0.9 : 0,
    heightM: op.type === "window" ? 1.2 : 2.1,
    source: "estimated" as const,
  }));

  return {
    id: "landing-preview",
    name: spec.title,
    createdAt: 0,
    imageWidth: spec.width,
    imageHeight: spec.height,
    walls,
    wallContours: [],
    rooms,
    openings,
    calibration: {
      pixelsPerMeter: spec.pixelsPerMeter,
      source: "estimated",
      referenceUnit: "m",
    },
    displayUnit: "m",
    wallHeightM: 2.7,
    wallHeightAssumed: true,
    strategyRequested: "auto",
    strategyChosen: "sample preview",
    timings: [],
    isSample: true,
    sampleLabel: "Sample preview (2-Bedroom Residential Plan)",
  };
}

export default function SamplePreview3D() {
  const model = useMemo(() => buildPreviewModel(), []);
  const [selectedRoomId, setSelectedRoomId] = useState<string | null>(null);

  return (
    <div className="relative h-[380px] sm:h-[440px] w-full rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
      <Viewer3D
        model={model}
        selectedRoomId={selectedRoomId}
        onSelectRoom={setSelectedRoomId}
        showLabels
        showMeasurements={false}
        quality="low"
        compact
      />
      <div className="absolute top-3 left-3 bg-white/90 backdrop-blur-sm border border-slate-200 rounded-lg px-2.5 py-1 text-[11px] font-medium text-slate-700 shadow-sm">
        Interactive Sample Preview • Click a room or drag to orbit
      </div>
    </div>
  );
}
