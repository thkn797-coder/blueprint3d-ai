import type { CalibrationState, Unit } from "@/types/blueprint";

const METERS_PER_UNIT: Record<Unit, number> = {
  m: 1,
  cm: 0.01,
  ft: 0.3048,
};

export function toMeters(value: number, unit: Unit): number {
  return value * METERS_PER_UNIT[unit];
}

export function fromMeters(meters: number, unit: Unit): number {
  return meters / METERS_PER_UNIT[unit];
}

export function pixelsToMeters(pixels: number, pixelsPerMeter: number | null): number | null {
  if (!pixelsPerMeter || pixelsPerMeter <= 0) return null;
  return pixels / pixelsPerMeter;
}

export function pxAreaToSqMeters(areaPx: number, pixelsPerMeter: number | null): number | null {
  if (!pixelsPerMeter || pixelsPerMeter <= 0) return null;
  return areaPx / (pixelsPerMeter * pixelsPerMeter);
}

export function formatLength(
  pixels: number,
  pixelsPerMeter: number | null,
  unit: Unit,
  decimals = 2
): string {
  const meters = pixelsToMeters(pixels, pixelsPerMeter);
  if (meters === null) {
    return `${Math.round(pixels)} px`;
  }
  const converted = fromMeters(meters, unit);
  if (unit === "cm") {
    return `${converted.toFixed(0)} cm`;
  }
  return `${converted.toFixed(decimals)} ${unit}`;
}

export function formatArea(
  areaPx: number,
  pixelsPerMeter: number | null,
  unit: Unit,
  decimals = 1
): string {
  const sqMeters = pxAreaToSqMeters(areaPx, pixelsPerMeter);
  if (sqMeters === null) {
    return `${Math.round(areaPx)} px²`;
  }
  if (unit === "ft") {
    const sqFt = sqMeters / (0.3048 * 0.3048);
    return `${sqFt.toFixed(decimals)} ft²`;
  }
  if (unit === "cm") {
    return `${sqMeters.toFixed(2)} m²`;
  }
  return `${sqMeters.toFixed(decimals)} m²`;
}

export function computeCalibrationFromTwoPoints(
  a: { x: number; y: number },
  b: { x: number; y: number },
  realValue: number,
  unit: Unit
): CalibrationState | null {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const pixelDist = Math.hypot(dx, dy);
  const meters = toMeters(realValue, unit);
  if (pixelDist < 2 || meters <= 0) return null;
  return {
    pixelsPerMeter: pixelDist / meters,
    source: "calibrated by user",
    pointA: a,
    pointB: b,
    referenceValue: realValue,
    referenceUnit: unit,
  };
}
