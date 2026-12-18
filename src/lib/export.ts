import type { BlueprintModel } from "@/types/blueprint";
import { buildingBounds } from "@/lib/geometry";
import { formatArea, formatLength, pxAreaToSqMeters, pixelsToMeters } from "@/lib/units";

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exportRoomsCsv(model: BlueprintModel): void {
  const ppm = model.calibration.pixelsPerMeter;
  const headers = [
    "Room Name",
    "Type",
    "Width (m)",
    "Length (m)",
    "Area (m2)",
    "Perimeter (m)",
    "Width (px)",
    "Length (px)",
    "Area (px2)",
    "Name Source",
    "Dimension Source",
  ];
  const rows = model.rooms.map((r) => {
    const wM = pixelsToMeters(r.widthPx, ppm);
    const lM = pixelsToMeters(r.lengthPx, ppm);
    const aM2 = pxAreaToSqMeters(r.areaPx, ppm);
    const pM = pixelsToMeters(r.perimeterPx, ppm);
    return [
      `"${r.name.replace(/"/g, '""')}"`,
      `"${r.type}"`,
      wM !== null ? wM.toFixed(2) : "unknown",
      lM !== null ? lM.toFixed(2) : "unknown",
      aM2 !== null ? aM2.toFixed(2) : "unknown",
      pM !== null ? pM.toFixed(2) : "unknown",
      r.widthPx.toFixed(1),
      r.lengthPx.toFixed(1),
      r.areaPx.toFixed(1),
      `"${r.nameSource}"`,
      `"${r.dimensionSource}"`,
    ].join(",");
  });
  const csv = [headers.join(","), ...rows].join("\n");
  downloadBlob(new Blob([csv], { type: "text/csv;charset=utf-8" }), `${slug(model.name)}-rooms.csv`);
}

export function exportProjectJson(model: BlueprintModel): void {
  const ppm = model.calibration.pixelsPerMeter;
  const bounds = buildingBounds(model.walls, model.rooms);
  const payload = {
    name: model.name,
    exportedAt: new Date().toISOString(),
    isSample: model.isSample,
    sampleLabel: model.sampleLabel ?? null,
    segmentationStrategy: model.strategyChosen,
    calibration: model.calibration,
    assumptions: {
      wallHeightM: model.wallHeightM,
      wallHeightSource: model.wallHeightAssumed ? "estimated (default assumption)" : "calibrated by user",
    },
    overallDimensions: {
      widthM: pixelsToMeters(bounds.widthPx, ppm),
      depthM: pixelsToMeters(bounds.heightPx, ppm),
      totalFloorAreaM2:
        ppm && ppm > 0
          ? model.rooms.reduce((s, r) => s + r.areaPx / (ppm * ppm), 0)
          : null,
    },
    rooms: model.rooms.map((r) => ({
      id: r.id,
      name: r.name,
      type: r.type,
      widthM: pixelsToMeters(r.widthPx, ppm),
      lengthM: pixelsToMeters(r.lengthPx, ppm),
      areaM2: pxAreaToSqMeters(r.areaPx, ppm),
      perimeterM: pixelsToMeters(r.perimeterPx, ppm),
      nameSource: r.nameSource,
      dimensionSource: r.dimensionSource,
      floorMaterial: r.floorMaterial,
    })),
    openingsCount: model.openings.length,
    timingsMs: model.timings,
  };
  downloadBlob(
    new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" }),
    `${slug(model.name)}-summary.json`
  );
}

export function exportProjectMarkdown(model: BlueprintModel): void {
  const ppm = model.calibration.pixelsPerMeter;
  const bounds = buildingBounds(model.walls, model.rooms);
  const totalAreaPx = model.rooms.reduce((s, r) => s + r.areaPx, 0);

  const lines: string[] = [
    `# ${model.name} — Blueprint3D AI Summary`,
    ``,
    `- **Generated:** ${new Date().toISOString()}`,
    `- **Data origin:** ${model.isSample ? `Sample blueprint (${model.sampleLabel ?? "programmatic"})` : "User-uploaded plan"}`,
    `- **Segmentation strategy:** ${model.strategyChosen}`,
    `- **Scale calibration:** ${ppm ? `${ppm.toFixed(2)} px/m (${model.calibration.source})` : "Uncalibrated (pixel units only)"}`,
    `- **Wall height:** ${model.wallHeightM.toFixed(2)} m (${model.wallHeightAssumed ? "estimated default" : "user-set"})`,
    `- **Overall footprint:** ${formatLength(bounds.widthPx, ppm, model.displayUnit)} × ${formatLength(bounds.heightPx, ppm, model.displayUnit)}`,
    `- **Total enclosed floor area:** ${formatArea(totalAreaPx, ppm, model.displayUnit)}`,
    ``,
    `## Detected Rooms (${model.rooms.length})`,
    ``,
    `| Room | Type | Width | Length | Area | Perimeter | Name Source | Dimension Source |`,
    `| --- | --- | --- | --- | --- | --- | --- | --- |`,
  ];

  for (const r of model.rooms) {
    lines.push(
      `| ${r.name} | ${r.type} | ${formatLength(r.widthPx, ppm, model.displayUnit)} | ${formatLength(r.lengthPx, ppm, model.displayUnit)} | ${formatArea(r.areaPx, ppm, model.displayUnit)} | ${formatLength(r.perimeterPx, ppm, model.displayUnit)} | ${r.nameSource} | ${r.dimensionSource} |`
    );
  }

  lines.push(
    ``,
    `## Pipeline Timings`,
    ``,
    ...model.timings.map((t) => `- **${t.stage}:** ${t.ms.toFixed(1)} ms`),
    ``
  );

  downloadBlob(
    new Blob([lines.join("\n")], { type: "text/markdown;charset=utf-8" }),
    `${slug(model.name)}-summary.md`
  );
}

function slug(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "") || "blueprint";
}
