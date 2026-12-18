import type {
  AiAnalysisResult,
  AiMergeReport,
  BlueprintModel,
  Opening,
  Point2D,
} from "@/types/blueprint";
import { pointInPolygon, snapPointToNearestWall } from "@/lib/geometry";

function denormalizePoint(p: Point2D, width: number, height: number): Point2D {
  return {
    x: (p.x / 1000) * width,
    y: (p.y / 1000) * height,
  };
}

/**
 * Merges semantic AI annotations onto CV-extracted geometry without letting the AI
 * override wall coordinates or fabricate unconfirmed scales.
 */
export function mergeAiAnalysisIntoModel(
  model: BlueprintModel,
  ai: AiAnalysisResult
): { updatedModel: BlueprintModel; report: AiMergeReport } {
  const { imageWidth, imageHeight } = model;
  const matchedRooms: AiMergeReport["matchedRooms"] = [];
  const unmatchedLabels: AiMergeReport["unmatchedLabels"] = [];
  const ignoredItems: string[] = [];

  if (ai.unreadable) {
    ignoredItems.push(`Plan flagged unreadable by AI: ${ai.unreadableReason ?? "unspecified"}`);
  }

  let updatedRooms = model.rooms.map((r) => ({ ...r }));

  // 1. Match AI room labels to CV rooms by point-in-polygon
  for (const aiRoom of ai.rooms) {
    const pxPt = denormalizePoint(aiRoom.point, imageWidth, imageHeight);
    const matchIdx = updatedRooms.findIndex((r) => pointInPolygon(pxPt, r.polygon));
    if (matchIdx >= 0) {
      updatedRooms[matchIdx] = {
        ...updatedRooms[matchIdx],
        name: aiRoom.label,
        type: aiRoom.type || updatedRooms[matchIdx].type,
        nameSource: "read from plan text by AI",
        aiConfidence: aiRoom.confidence,
      };
      matchedRooms.push({
        roomId: updatedRooms[matchIdx].id,
        aiLabel: aiRoom.label,
        roomType: aiRoom.type,
        confidence: aiRoom.confidence,
      });
    } else {
      unmatchedLabels.push({ label: aiRoom.label, confidence: aiRoom.confidence });
      ignoredItems.push(`Room label "${aiRoom.label}" did not fall inside any CV room polygon.`);
    }
  }

  // 2. Snap AI opening hints onto nearest CV wall segment
  const updatedOpenings: Opening[] = [...model.openings];
  let addedOpenings = 0;

  for (const aiOp of ai.openings) {
    const pxPt = denormalizePoint(aiOp.point, imageWidth, imageHeight);
    const snap = snapPointToNearestWall(pxPt, model.walls);
    if (!snap || snap.distance > 35) {
      ignoredItems.push(
        `AI ${aiOp.type} hint at (${Math.round(pxPt.x)}, ${Math.round(pxPt.y)}) too far from CV wall.`
      );
      continue;
    }
    // Avoid duplicating an opening already near that spot
    const duplicate = updatedOpenings.some(
      (o) => Math.hypot(o.center.x - snap.point.x, o.center.y - snap.point.y) < 28
    );
    if (duplicate) continue;

    const ppm = model.calibration.pixelsPerMeter ?? 50;
    const widthM = aiOp.widthMeters ?? (aiOp.type === "door" ? 0.9 : 1.2);
    updatedOpenings.push({
      id: `opening-ai-${Date.now()}-${addedOpenings}`,
      type: aiOp.type,
      wallId: snap.wallId,
      center: snap.point,
      widthPx: widthM * ppm,
      angleRad: snap.angleRad,
      sillHeightM: aiOp.type === "window" ? 0.9 : 0,
      heightM: aiOp.type === "window" ? 1.2 : 2.1,
      source: "read from plan text by AI",
    });
    addedOpenings++;
  }

  // 3. Derive suggested scale from AI dimension annotations (never auto-applied)
  const scaleEstimates: number[] = [];
  for (const dim of ai.dimensions) {
    if (!dim.valueMeters || dim.valueMeters <= 0) continue;
    const a = denormalizePoint(dim.start, imageWidth, imageHeight);
    const b = denormalizePoint(dim.end, imageWidth, imageHeight);
    const pxDist = Math.hypot(b.x - a.x, b.y - a.y);
    if (pxDist < 12) {
      ignoredItems.push(`Dimension "${dim.text}" span too short (${Math.round(pxDist)} px).`);
      continue;
    }
    scaleEstimates.push(pxDist / dim.valueMeters);
  }

  let suggestedPixelsPerMeter: number | null = null;
  let scaleDisagreementPct: number | null = null;
  let scaleWarning: string | null = null;

  if (scaleEstimates.length > 0) {
    const sorted = [...scaleEstimates].sort((a, b) => a - b);
    const median = sorted[Math.floor(sorted.length / 2)];
    suggestedPixelsPerMeter = median;

    if (sorted.length > 1) {
      const minVal = sorted[0];
      const maxVal = sorted[sorted.length - 1];
      const spreadPct = ((maxVal - minVal) / median) * 100;
      scaleDisagreementPct = spreadPct;
      if (spreadPct > 15) {
        scaleWarning = `AI dimension annotations disagree by ${spreadPct.toFixed(
          0
        )}% (${minVal.toFixed(1)}–${maxVal.toFixed(1)} px/m). Verify manually before applying.`;
      }
    }
  }

  const report: AiMergeReport = {
    matchedRooms,
    unmatchedLabels,
    suggestedPixelsPerMeter,
    scaleDisagreementPct,
    scaleWarning,
    addedOpenings,
    ignoredItems,
  };

  return {
    updatedModel: {
      ...model,
      rooms: updatedRooms,
      openings: updatedOpenings,
      aiAnalysis: ai,
      aiMergeReport: report,
      aiStatus: ai.unreadable
        ? `AI flagged plan unreadable: ${ai.unreadableReason ?? "low clarity"}`
        : `AI analysis complete (${matchedRooms.length} room labels matched)`,
    },
    report,
  };
}
