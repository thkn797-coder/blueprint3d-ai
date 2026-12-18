import type { Point2D, WallSegment } from "@/types/blueprint";

/**
 * Compute unsigned polygon area using the Shoelace formula.
 */
export function shoelaceArea(points: Point2D[]): number {
  if (points.length < 3) return 0;
  let sum = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    sum += a.x * b.y - b.x * a.y;
  }
  return Math.abs(sum) * 0.5;
}

export function polygonPerimeter(points: Point2D[]): number {
  if (points.length < 2) return 0;
  let total = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    total += Math.hypot(b.x - a.x, b.y - a.y);
  }
  return total;
}

export function polygonCentroid(points: Point2D[]): Point2D {
  if (points.length === 0) return { x: 0, y: 0 };
  let signedArea = 0;
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < points.length; i++) {
    const p0 = points[i];
    const p1 = points[(i + 1) % points.length];
    const cross = p0.x * p1.y - p1.x * p0.y;
    signedArea += cross;
    cx += (p0.x + p1.x) * cross;
    cy += (p0.y + p1.y) * cross;
  }
  signedArea *= 0.5;
  if (Math.abs(signedArea) < 1e-5) {
    const sx = points.reduce((acc, p) => acc + p.x, 0);
    const sy = points.reduce((acc, p) => acc + p.y, 0);
    return { x: sx / points.length, y: sy / points.length };
  }
  return {
    x: cx / (6 * signedArea),
    y: cy / (6 * signedArea),
  };
}

/**
 * Compute minimum-area oriented bounding box dimensions (width <= length) via rotating calipers
 * over edge angles of the polygon.
 */
export function orientedBoundingBox(points: Point2D[]): {
  width: number;
  length: number;
  angleRad: number;
} {
  if (points.length < 3) return { width: 0, length: 0, angleRad: 0 };
  let bestArea = Infinity;
  let bestW = 0;
  let bestL = 0;
  let bestAngle = 0;

  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    const angle = Math.atan2(b.y - a.y, b.x - a.x);
    const cos = Math.cos(-angle);
    const sin = Math.sin(-angle);
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const p of points) {
      const rx = p.x * cos - p.y * sin;
      const ry = p.x * sin + p.y * cos;
      if (rx < minX) minX = rx;
      if (rx > maxX) maxX = rx;
      if (ry < minY) minY = ry;
      if (ry > maxY) maxY = ry;
    }
    const w = maxX - minX;
    const h = maxY - minY;
    const area = w * h;
    if (area < bestArea) {
      bestArea = area;
      bestW = Math.min(w, h);
      bestL = Math.max(w, h);
      bestAngle = angle;
    }
  }
  return { width: bestW, length: bestL, angleRad: bestAngle };
}

/**
 * Snap near-horizontal or near-vertical polygon edges to exact orthogonal axes.
 * Helps turn noisy pixel contours into crisp architectural walls.
 */
export function snapPolygonAxes(points: Point2D[], angleToleranceDeg = 7): Point2D[] {
  if (points.length < 3) return points;
  const out = points.map((p) => ({ ...p }));
  const tolRad = (angleToleranceDeg * Math.PI) / 180;

  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < out.length; i++) {
      const a = out[i];
      const b = out[(i + 1) % out.length];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const len = Math.hypot(dx, dy);
      if (len < 1e-3) continue;
      const angle = Math.abs(Math.atan2(dy, dx));
      const distToHorizontal = Math.min(angle, Math.abs(Math.PI - angle));
      const distToVertical = Math.abs(Math.PI / 2 - angle);

      if (distToHorizontal <= tolRad) {
        const avgY = (a.y + b.y) * 0.5;
        a.y = avgY;
        b.y = avgY;
      } else if (distToVertical <= tolRad) {
        const avgX = (a.x + b.x) * 0.5;
        a.x = avgX;
        b.x = avgX;
      }
    }
  }
  return out;
}

export function pointInPolygon(point: Point2D, polygon: Point2D[]): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const xi = polygon[i].x;
    const yi = polygon[i].y;
    const xj = polygon[j].x;
    const yj = polygon[j].y;

    const intersect =
      yi > point.y !== yj > point.y &&
      point.x < ((xj - xi) * (point.y - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function projectPointToSegment(
  p: Point2D,
  a: Point2D,
  b: Point2D
): { projected: Point2D; distance: number; t: number } {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-9) {
    return { projected: { ...a }, distance: Math.hypot(p.x - a.x, p.y - a.y), t: 0 };
  }
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq));
  const projected = { x: a.x + t * dx, y: a.y + t * dy };
  return { projected, distance: Math.hypot(p.x - projected.x, p.y - projected.y), t };
}

export function snapPointToNearestWall(
  point: Point2D,
  walls: WallSegment[]
): { wallId: string; point: Point2D; angleRad: number; distance: number } | null {
  let best: { wallId: string; point: Point2D; angleRad: number; distance: number } | null = null;
  for (const w of walls) {
    const proj = projectPointToSegment(point, w.start, w.end);
    if (!best || proj.distance < best.distance) {
      best = {
        wallId: w.id,
        point: proj.projected,
        angleRad: Math.atan2(w.end.y - w.start.y, w.end.x - w.start.x),
        distance: proj.distance,
      };
    }
  }
  return best;
}

export function buildingBounds(
  walls: WallSegment[],
  rooms: Array<{ polygon: Point2D[] }>
): { minX: number; minY: number; maxX: number; maxY: number; widthPx: number; heightPx: number } {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  const visit = (p: Point2D) => {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  };

  for (const w of walls) {
    visit(w.start);
    visit(w.end);
  }
  for (const r of rooms) {
    for (const p of r.polygon) visit(p);
  }

  if (!Number.isFinite(minX)) {
    return { minX: 0, minY: 0, maxX: 0, maxY: 0, widthPx: 0, heightPx: 0 };
  }
  return {
    minX,
    minY,
    maxX,
    maxY,
    widthPx: maxX - minX,
    heightPx: maxY - minY,
  };
}
