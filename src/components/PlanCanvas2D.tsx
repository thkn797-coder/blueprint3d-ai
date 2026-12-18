"use client";

import React, { useEffect, useRef, useState } from "react";
import type { BlueprintModel, Point2D } from "@/types/blueprint";
import { pointInPolygon, snapPointToNearestWall } from "@/lib/geometry";
import { formatArea, formatLength } from "@/lib/units";

export type CanvasToolMode =
  | "select"
  | "calibrate"
  | "add-wall"
  | "add-door"
  | "add-window"
  | "perspective"
  | "eyedropper"
  | "mask-brush"
  | "mask-eraser";

export interface PlanCanvas2DProps {
  mode: "original" | "processed";
  imageSource: HTMLImageElement | HTMLCanvasElement | null;
  mask: Uint8Array | null;
  model: BlueprintModel | null;
  selectedRoomId: string | null;
  onSelectRoom: (roomId: string | null) => void;
  tool: CanvasToolMode;
  calibrationPoints: { a?: Point2D; b?: Point2D };
  onCalibrationPoint: (pt: Point2D) => void;
  perspectiveCorners: [Point2D, Point2D, Point2D, Point2D];
  onPerspectiveCornersChange: (corners: [Point2D, Point2D, Point2D, Point2D]) => void;
  onMoveWallVertex: (wallId: string, endpoint: "start" | "end", pt: Point2D) => void;
  onAddWall: (start: Point2D, end: Point2D) => void;
  onDeleteWall: (wallId: string) => void;
  onAddOpening: (type: "door" | "window", pt: Point2D) => void;
  onPickColor?: (rgb: [number, number, number]) => void;
  onPaintMaskStroke?: (points: Point2D[], value: 0 | 255, radius: number) => void;
  brushRadius?: number;
  onRegisterPngExporter?: (fn: (() => string | null) | null) => void;
}

export default function PlanCanvas2D({
  mode,
  imageSource,
  mask,
  model,
  selectedRoomId,
  onSelectRoom,
  tool,
  calibrationPoints,
  onCalibrationPoint,
  perspectiveCorners,
  onPerspectiveCornersChange,
  onMoveWallVertex,
  onAddWall,
  onDeleteWall,
  onAddOpening,
  onPickColor,
  onPaintMaskStroke,
  brushRadius = 8,
  onRegisterPngExporter,
}: PlanCanvas2DProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [dragState, setDragState] = useState<
    | null
    | { kind: "vertex"; wallId: string; endpoint: "start" | "end" }
    | { kind: "corner"; index: number }
    | { kind: "new-wall"; start: Point2D; current: Point2D }
    | { kind: "paint"; value: 0 | 255; points: Point2D[] }
  >(null);

  const imgW = model?.imageWidth ?? (imageSource instanceof HTMLImageElement ? imageSource.naturalWidth || imageSource.width : imageSource?.width) ?? 720;
  const imgH = model?.imageHeight ?? (imageSource instanceof HTMLImageElement ? imageSource.naturalHeight || imageSource.height : imageSource?.height) ?? 520;

  useEffect(() => {
    if (!onRegisterPngExporter) return;
    onRegisterPngExporter(() => canvasRef.current?.toDataURL("image/png") ?? null);
    return () => onRegisterPngExporter(null);
  }, [onRegisterPngExporter]);

  // Redraw canvas whenever state changes
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.width = imgW;
    canvas.height = imgH;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.clearRect(0, 0, imgW, imgH);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, imgW, imgH);

    if (imageSource) {
      ctx.save();
      if (mode === "processed") ctx.globalAlpha = 0.25;
      ctx.drawImage(imageSource, 0, 0, imgW, imgH);
      ctx.restore();
    }

    if (mode === "processed" && mask && mask.length === imgW * imgH) {
      const overlay = ctx.createImageData(imgW, imgH);
      const od = overlay.data;
      for (let i = 0; i < mask.length; i++) {
        if (mask[i] > 127) {
          od[i * 4] = 30;
          od[i * 4 + 1] = 58;
          od[i * 4 + 2] = 95;
          od[i * 4 + 3] = 110;
        }
      }
      const off = document.createElement("canvas");
      off.width = imgW;
      off.height = imgH;
      off.getContext("2d")?.putImageData(overlay, 0, 0);
      ctx.drawImage(off, 0, 0);
    }

    if (mode === "processed" && model) {
      const ppm = model.calibration.pixelsPerMeter;

      // Draw room polygons
      for (const room of model.rooms) {
        if (room.polygon.length < 3) continue;
        const isSelected = room.id === selectedRoomId;
        ctx.beginPath();
        room.polygon.forEach((p, idx) => {
          if (idx === 0) ctx.moveTo(p.x, p.y);
          else ctx.lineTo(p.x, p.y);
        });
        ctx.closePath();
        ctx.fillStyle = isSelected ? "rgba(37, 99, 235, 0.28)" : "rgba(59, 130, 246, 0.10)";
        ctx.fill();
        ctx.lineWidth = isSelected ? 2.5 : 1.2;
        ctx.strokeStyle = isSelected ? "#1d4ed8" : "#64748b";
        ctx.stroke();
      }

      // Draw vector walls & vertex handles
      for (const w of model.walls) {
        ctx.beginPath();
        ctx.moveTo(w.start.x, w.start.y);
        ctx.lineTo(w.end.x, w.end.y);
        ctx.lineWidth = w.isExterior ? 4 : 2.5;
        ctx.strokeStyle = "#0f172a";
        ctx.stroke();

        if (tool === "select") {
          for (const pt of [w.start, w.end]) {
            ctx.beginPath();
            ctx.arc(pt.x, pt.y, 4, 0, Math.PI * 2);
            ctx.fillStyle = "#ffffff";
            ctx.fill();
            ctx.lineWidth = 1.5;
            ctx.strokeStyle = "#2563eb";
            ctx.stroke();
          }
        }
      }

      // Draw openings
      for (const op of model.openings) {
        ctx.save();
        ctx.translate(op.center.x, op.center.y);
        ctx.rotate(op.angleRad);
        ctx.fillStyle = op.type === "door" ? "#f59e0b" : "#0ea5e9";
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 1.5;
        ctx.fillRect(-op.widthPx * 0.5, -4, op.widthPx, 8);
        ctx.strokeRect(-op.widthPx * 0.5, -4, op.widthPx, 8);
        ctx.restore();
      }

      // Room labels + measurements
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      for (const room of model.rooms) {
        const label = room.name;
        const dimText = `${formatLength(room.widthPx, ppm, model.displayUnit, 1)} × ${formatLength(
          room.lengthPx,
          ppm,
          model.displayUnit,
          1
        )} (${formatArea(room.areaPx, ppm, model.displayUnit, 1)})`;

        ctx.font = "600 12px sans-serif";
        const tw = Math.max(ctx.measureText(label).width, ctx.measureText(dimText).width) + 14;
        ctx.fillStyle = room.id === selectedRoomId ? "#1d4ed8" : "rgba(255,255,255,0.88)";
        ctx.fillRect(room.centroid.x - tw * 0.5, room.centroid.y - 17, tw, 34);
        ctx.strokeStyle = room.id === selectedRoomId ? "#1e40af" : "#cbd5e1";
        ctx.lineWidth = 1;
        ctx.strokeRect(room.centroid.x - tw * 0.5, room.centroid.y - 17, tw, 34);

        ctx.fillStyle = room.id === selectedRoomId ? "#ffffff" : "#0f172a";
        ctx.fillText(label, room.centroid.x, room.centroid.y - 6);
        ctx.font = "10px sans-serif";
        ctx.fillStyle = room.id === selectedRoomId ? "#dbeafe" : "#475569";
        ctx.fillText(dimText, room.centroid.x, room.centroid.y + 8);
      }
    }

    // Draw calibration line if present
    if (calibrationPoints.a) {
      ctx.fillStyle = "#ef4444";
      ctx.beginPath();
      ctx.arc(calibrationPoints.a.x, calibrationPoints.a.y, 6, 0, Math.PI * 2);
      ctx.fill();
      if (calibrationPoints.b) {
        ctx.beginPath();
        ctx.arc(calibrationPoints.b.x, calibrationPoints.b.y, 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(calibrationPoints.a.x, calibrationPoints.a.y);
        ctx.lineTo(calibrationPoints.b.x, calibrationPoints.b.y);
        ctx.lineWidth = 2.5;
        ctx.strokeStyle = "#ef4444";
        ctx.setLineDash([6, 4]);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }

    // Draw perspective corners overlay
    if (tool === "perspective") {
      const pts = perspectiveCorners.map((c) => ({ x: c.x * imgW, y: c.y * imgH }));
      ctx.beginPath();
      pts.forEach((p, idx) => (idx === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
      ctx.closePath();
      ctx.lineWidth = 2;
      ctx.strokeStyle = "#2563eb";
      ctx.stroke();
      pts.forEach((p, idx) => {
        ctx.beginPath();
        ctx.arc(p.x, p.y, 9, 0, Math.PI * 2);
        ctx.fillStyle = "#2563eb";
        ctx.fill();
        ctx.fillStyle = "#ffffff";
        ctx.font = "bold 10px sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(String(idx + 1), p.x, p.y);
      });
    }

    // Draw live wall creation preview
    if (dragState?.kind === "new-wall") {
      ctx.beginPath();
      ctx.moveTo(dragState.start.x, dragState.start.y);
      ctx.lineTo(dragState.current.x, dragState.current.y);
      ctx.lineWidth = 4;
      ctx.strokeStyle = "#2563eb";
      ctx.stroke();
    }
  }, [
    mode,
    imageSource,
    mask,
    model,
    selectedRoomId,
    tool,
    calibrationPoints,
    perspectiveCorners,
    dragState,
    imgW,
    imgH,
  ]);

  function getCanvasCoords(e: React.PointerEvent<HTMLCanvasElement>): Point2D {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * canvas.width,
      y: ((e.clientY - rect.top) / rect.height) * canvas.height,
    };
  }

  function handlePointerDown(e: React.PointerEvent<HTMLCanvasElement>) {
    const pt = getCanvasCoords(e);

    if (tool === "perspective") {
      let closestIdx = -1;
      let bestDist = 24;
      perspectiveCorners.forEach((c, idx) => {
        const d = Math.hypot(c.x * imgW - pt.x, c.y * imgH - pt.y);
        if (d < bestDist) {
          bestDist = d;
          closestIdx = idx;
        }
      });
      if (closestIdx >= 0) {
        setDragState({ kind: "corner", index: closestIdx });
      }
      return;
    }

    if (tool === "eyedropper" && imageSource && onPickColor) {
      const off = document.createElement("canvas");
      off.width = imgW;
      off.height = imgH;
      const octx = off.getContext("2d");
      if (octx) {
        octx.drawImage(imageSource, 0, 0, imgW, imgH);
        const px = octx.getImageData(
          Math.max(0, Math.min(imgW - 1, Math.round(pt.x))),
          Math.max(0, Math.min(imgH - 1, Math.round(pt.y))),
          1,
          1
        ).data;
        onPickColor([px[0], px[1], px[2]]);
      }
      return;
    }

    if ((tool === "mask-brush" || tool === "mask-eraser") && onPaintMaskStroke) {
      const value: 0 | 255 = tool === "mask-brush" ? 255 : 0;
      setDragState({ kind: "paint", value, points: [pt] });
      return;
    }

    if (tool === "calibrate") {
      onCalibrationPoint(pt);
      return;
    }

    if (tool === "add-wall") {
      setDragState({ kind: "new-wall", start: pt, current: pt });
      return;
    }

    if (tool === "add-door" || tool === "add-window") {
      onAddOpening(tool === "add-door" ? "door" : "window", pt);
      return;
    }

    if (!model) return;

    // Select mode: check vertex handle first, then wall click with Shift to delete, then room polygon
    for (const w of model.walls) {
      if (Math.hypot(w.start.x - pt.x, w.start.y - pt.y) < 10) {
        setDragState({ kind: "vertex", wallId: w.id, endpoint: "start" });
        return;
      }
      if (Math.hypot(w.end.x - pt.x, w.end.y - pt.y) < 10) {
        setDragState({ kind: "vertex", wallId: w.id, endpoint: "end" });
        return;
      }
    }

    if (e.shiftKey) {
      const snapped = snapPointToNearestWall(pt, model.walls);
      if (snapped && snapped.distance < 10) {
        onDeleteWall(snapped.wallId);
        return;
      }
    }

    const hitRoom = model.rooms.find((r) => pointInPolygon(pt, r.polygon));
    onSelectRoom(hitRoom ? hitRoom.id : null);
  }

  function handlePointerMove(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!dragState) return;
    const pt = getCanvasCoords(e);

    if (dragState.kind === "corner") {
      const nx = Math.max(0.02, Math.min(0.98, pt.x / imgW));
      const ny = Math.max(0.02, Math.min(0.98, pt.y / imgH));
      const next = [...perspectiveCorners] as [Point2D, Point2D, Point2D, Point2D];
      next[dragState.index] = { x: nx, y: ny };
      onPerspectiveCornersChange(next);
    } else if (dragState.kind === "vertex") {
      onMoveWallVertex(dragState.wallId, dragState.endpoint, pt);
    } else if (dragState.kind === "new-wall") {
      setDragState({ ...dragState, current: pt });
    } else if (dragState.kind === "paint") {
      setDragState({ ...dragState, points: [...dragState.points, pt] });
    }
  }

  function handlePointerUp() {
    if (!dragState) return;
    if (dragState.kind === "new-wall") {
      const dist = Math.hypot(
        dragState.current.x - dragState.start.x,
        dragState.current.y - dragState.start.y
      );
      if (dist >= 15) {
        onAddWall(dragState.start, dragState.current);
      }
    } else if (dragState.kind === "paint" && onPaintMaskStroke) {
      onPaintMaskStroke(dragState.points, dragState.value, brushRadius);
    }
    setDragState(null);
  }

  return (
    <div className="relative w-full h-full flex items-center justify-center bg-slate-100 rounded-xl overflow-hidden border border-slate-200 p-2">
      <canvas
        ref={canvasRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={handlePointerUp}
        className="max-w-full max-h-full object-contain shadow-sm rounded bg-white touch-none cursor-crosshair"
      />
    </div>
  );
}
