"use client";

import type {
  FloorMaterial,
  Opening,
  Point2D,
  Room,
  WallSegment,
} from "@/types/blueprint";
import { getOpenCv } from "@/pipeline/opencvLoader";
import {
  orientedBoundingBox,
  polygonCentroid,
  polygonPerimeter,
  shoelaceArea,
  snapPolygonAxes,
} from "@/lib/geometry";

export interface PolygonizeResult {
  rooms: Room[];
  walls: WallSegment[];
  wallContours: Array<{ outer: Point2D[]; holes: Point2D[][] }>;
  openings: Opening[];
  elapsedMs: number;
}

const ROOM_COLORS = [
  "#93c5fd",
  "#fde68a",
  "#a7f3d0",
  "#ddd6fe",
  "#fbcfe8",
  "#fed7aa",
  "#bae6fd",
  "#bbf7d0",
];

/* eslint-disable @typescript-eslint/no-explicit-any */
function matContourToPoints(cnt: any): Point2D[] {
  const pts: Point2D[] = [];
  const data = cnt.data32S;
  for (let i = 0; i < data.length; i += 2) {
    pts.push({ x: data[i], y: data[i + 1] });
  }
  return pts;
}

function dedupeCloseVertices(pts: Point2D[], minDist = 3): Point2D[] {
  if (pts.length <= 3) return pts;
  const out: Point2D[] = [];
  for (const p of pts) {
    const prev = out[out.length - 1];
    if (!prev || Math.hypot(p.x - prev.x, p.y - prev.y) >= minDist) {
      out.push(p);
    }
  }
  if (out.length > 2) {
    const first = out[0];
    const last = out[out.length - 1];
    if (Math.hypot(first.x - last.x, first.y - last.y) < minDist) {
      out.pop();
    }
  }
  return out;
}

function inferDefaultFloor(index: number): FloorMaterial {
  const mats: FloorMaterial[] = ["wood", "tile", "carpet", "wood"];
  return mats[index % mats.length];
}

function extractTopologyFromMat(
  cv: any,
  mat: any,
  width: number,
  height: number,
  pixelsPerMeter: number | null
): {
  rooms: Room[];
  walls: WallSegment[];
  wallContours: Array<{ outer: Point2D[]; holes: Point2D[][] }>;
} {
  const contours = new cv.MatVector();
  const hierarchy = new cv.Mat();

  cv.findContours(mat, contours, hierarchy, cv.RETR_CCOMP, cv.CHAIN_APPROX_SIMPLE);

  const totalArea = width * height;
  const minRoomArea = Math.max(900, totalArea * 0.0055);
  const minOuterArea = Math.max(300, totalArea * 0.001);

  const hData = hierarchy.data32S;
  const count = contours.size();

  const approxPolys = new Map<number, Point2D[]>();
  const rawAreas = new Map<number, number>();

  for (let i = 0; i < count; i++) {
    const cnt = contours.get(i);
    const area = cv.contourArea(cnt);
    rawAreas.set(i, area);

    const peri = cv.arcLength(cnt, true);
    const approx = new cv.Mat();
    const epsilon = Math.max(2.0, Math.min(6.0, 0.006 * peri));
    cv.approxPolyDP(cnt, approx, epsilon, true);
    const rawPts = matContourToPoints(approx);
    const snapped = dedupeCloseVertices(snapPolygonAxes(rawPts, 7), 3);
    approxPolys.set(i, snapped);

    approx.delete();
    cnt.delete();
  }

  const wallContours: Array<{ outer: Point2D[]; holes: Point2D[][] }> = [];
  const rooms: Room[] = [];
  const walls: WallSegment[] = [];
  const seenWallKeys = new Set<string>();

  let roomIdx = 0;
  let wallIdx = 0;

  for (let i = 0; i < count; i++) {
    const parent = hData[i * 4 + 3];
    if (parent !== -1) continue;

    const outerArea = rawAreas.get(i) ?? 0;
    const outerPts = approxPolys.get(i) ?? [];
    if (outerArea < minOuterArea || outerPts.length < 3) continue;

    const holes: Point2D[][] = [];
    let child = hData[i * 4 + 2];
    while (child !== -1) {
      const childArea = rawAreas.get(child) ?? 0;
      const childPts = approxPolys.get(child) ?? [];
      if (childPts.length >= 3 && childArea >= minRoomArea && childArea < totalArea * 0.88) {
        holes.push(childPts);
        const areaPx = shoelaceArea(childPts);
        const obb = orientedBoundingBox(childPts);
        const periPx = polygonPerimeter(childPts);
        const centroid = polygonCentroid(childPts);

        rooms.push({
          id: `room-${roomIdx + 1}`,
          name: `Room ${roomIdx + 1}`,
          type: "room",
          polygon: childPts,
          areaPx,
          widthPx: obb.width,
          lengthPx: obb.length,
          perimeterPx: periPx,
          centroid,
          floorMaterial: inferDefaultFloor(roomIdx),
          color: ROOM_COLORS[roomIdx % ROOM_COLORS.length],
          nameSource: "estimated",
          dimensionSource: pixelsPerMeter ? "calibrated by user" : "unknown",
        });
        roomIdx++;
      }
      child = hData[child * 4 + 0];
    }

    wallContours.push({ outer: outerPts, holes });

    const addEdges = (poly: Point2D[], isExterior: boolean) => {
      for (let k = 0; k < poly.length; k++) {
        const a = poly[k];
        const b = poly[(k + 1) % poly.length];
        const len = Math.hypot(b.x - a.x, b.y - a.y);
        if (len < 12) continue;
        const key = `${Math.round(a.x / 4)},${Math.round(a.y / 4)}-${Math.round(b.x / 4)},${Math.round(b.y / 4)}`;
        if (seenWallKeys.has(key)) continue;
        seenWallKeys.add(key);
        walls.push({
          id: `wall-${++wallIdx}`,
          start: a,
          end: b,
          thicknessPx: 10,
          isExterior,
        });
      }
    };

    addEdges(outerPts, true);
    for (const h of holes) {
      addEdges(h, false);
    }
  }

  contours.delete();
  hierarchy.delete();
  return { rooms, walls, wallContours };
}

/**
 * Stage 3: Polygonize wall mask using RETR_CCOMP hierarchy.
 * Outer contours become wall shapes; inner holes above minimum area become rooms.
 */
export async function polygonizeMask(
  mask: Uint8Array,
  width: number,
  height: number,
  pixelsPerMeter: number | null = null
): Promise<PolygonizeResult> {
  const t0 = performance.now();
  const cv = await getOpenCv();

  const maskMat = cv.matFromArray(height, width, cv.CV_8UC1, mask);
  let { rooms, walls, wallContours } = extractTopologyFromMat(
    cv,
    maskMat,
    width,
    height,
    pixelsPerMeter
  );

  // Gap detection: look for nearly collinear wall endpoints separated by ~0.65..1.5m (or 24..80 px)
  const openings: Opening[] = [];
  const minGapPx = pixelsPerMeter ? pixelsPerMeter * 0.65 : 24;
  const maxGapPx = pixelsPerMeter ? pixelsPerMeter * 1.5 : 80;
  const endpoints: Array<{ p: Point2D; dirX: number; dirY: number; wallId: string }> = [];

  for (const w of walls) {
    const dx = w.end.x - w.start.x;
    const dy = w.end.y - w.start.y;
    const len = Math.hypot(dx, dy);
    if (len < 16) continue;
    endpoints.push({ p: w.start, dirX: -dx / len, dirY: -dy / len, wallId: w.id });
    endpoints.push({ p: w.end, dirX: dx / len, dirY: dy / len, wallId: w.id });
  }

  const usedEndpoint = new Set<number>();
  let opIdx = 0;
  for (let i = 0; i < endpoints.length; i++) {
    if (usedEndpoint.has(i)) continue;
    for (let j = i + 1; j < endpoints.length; j++) {
      if (usedEndpoint.has(j)) continue;
      if (endpoints[i].wallId === endpoints[j].wallId) continue;
      const dx = endpoints[j].p.x - endpoints[i].p.x;
      const dy = endpoints[j].p.y - endpoints[i].p.y;
      const dist = Math.hypot(dx, dy);
      if (dist < minGapPx || dist > maxGapPx) continue;
      const ux = dx / dist;
      const uy = dy / dist;
      const dot1 = ux * endpoints[i].dirX + uy * endpoints[i].dirY;
      const dot2 = -ux * endpoints[j].dirX - uy * endpoints[j].dirY;
      if (dot1 > 0.92 && dot2 > 0.92) {
        usedEndpoint.add(i);
        usedEndpoint.add(j);
        openings.push({
          id: `opening-gap-${++opIdx}`,
          type: "door",
          center: {
            x: (endpoints[i].p.x + endpoints[j].p.x) * 0.5,
            y: (endpoints[i].p.y + endpoints[j].p.y) * 0.5,
          },
          widthPx: dist,
          angleRad: Math.atan2(dy, dx),
          sillHeightM: 0,
          heightM: 2.1,
          source: "estimated",
        });
        break;
      }
    }
  }

  // Bridge detected door gaps on a cloned mask when doing so encloses additional rooms
  if (openings.length > 0) {
    const bridgedMat = maskMat.clone();
    const bridgeColor = new cv.Scalar(255);
    for (const op of openings) {
      const half = op.widthPx * 0.5 + 8;
      const cos = Math.cos(op.angleRad);
      const sin = Math.sin(op.angleRad);
      const p1 = new cv.Point(Math.round(op.center.x - cos * half), Math.round(op.center.y - sin * half));
      const p2 = new cv.Point(Math.round(op.center.x + cos * half), Math.round(op.center.y + sin * half));
      cv.line(bridgedMat, p1, p2, bridgeColor, 14, cv.LINE_8, 0);
    }
    const bridged = extractTopologyFromMat(cv, bridgedMat, width, height, pixelsPerMeter);
    bridgedMat.delete();
    if (bridged.rooms.length > rooms.length) {
      rooms = bridged.rooms;
      walls = bridged.walls;
      wallContours = bridged.wallContours;
    }
  }

  maskMat.delete();

  return {
    rooms,
    walls,
    wallContours,
    openings,
    elapsedMs: performance.now() - t0,
  };
}
