"use client";

import React, { useEffect, useState } from "react";
import { Building2, CheckCircle2, Info, Sparkles } from "lucide-react";
import type {
  BlueprintModel,
  FloorMaterial,
  Room,
  SourceTag,
} from "@/types/blueprint";
import { buildingBounds } from "@/lib/geometry";
import { formatArea, formatLength, fromMeters, toMeters } from "@/lib/units";

interface WorkspacePanelRightProps {
  model: BlueprintModel | null;
  selectedRoomId: string | null;
  onSelectRoom: (id: string | null) => void;
  onUpdateRoom: (
    roomId: string,
    patch: Partial<Pick<Room, "name" | "type" | "floorMaterial" | "nameSource">>
  ) => void;
  onResizeRoom: (roomId: string, newWidthVal: number, newLengthVal: number) => void;
  onApplyAiScale?: (pixelsPerMeter: number) => void;
}

const SOURCE_BADGE: Record<SourceTag, string> = {
  "calibrated by user": "bg-emerald-50 text-emerald-700 border-emerald-200",
  "read from plan text by AI": "bg-blue-50 text-blue-700 border-blue-200",
  estimated: "bg-amber-50 text-amber-700 border-amber-200",
  unknown: "bg-slate-100 text-slate-600 border-slate-200",
};

function SourceBadge({ tag }: { tag: SourceTag }) {
  return (
    <span
      className={`inline-block rounded-full border px-1.5 py-0.5 text-[10px] font-medium leading-none ${
        SOURCE_BADGE[tag]
      }`}
    >
      {tag}
    </span>
  );
}

export default function WorkspacePanelRight({
  model,
  selectedRoomId,
  onSelectRoom,
  onUpdateRoom,
  onResizeRoom,
  onApplyAiScale,
}: WorkspacePanelRightProps) {
  const selectedRoom = model?.rooms.find((r) => r.id === selectedRoomId) ?? null;

  const [editW, setEditW] = useState("");
  const [editL, setEditL] = useState("");

  useEffect(() => {
    if (!model || !selectedRoom) {
      setEditW("");
      setEditL("");
      return;
    }
    const ppm = model.calibration.pixelsPerMeter;
    if (ppm && ppm > 0) {
      setEditW(fromMeters(selectedRoom.widthPx / ppm, model.displayUnit).toFixed(2));
      setEditL(fromMeters(selectedRoom.lengthPx / ppm, model.displayUnit).toFixed(2));
    } else {
      setEditW(selectedRoom.widthPx.toFixed(0));
      setEditL(selectedRoom.lengthPx.toFixed(0));
    }
  }, [model, selectedRoom]);

  if (!model) {
    return (
      <aside className="w-full lg:w-80 shrink-0 bg-white border-t lg:border-t-0 lg:border-l border-slate-200 p-5 flex items-center justify-center text-center">
        <div className="space-y-2 max-w-[220px]">
          <Building2 className="h-8 w-8 text-slate-300 mx-auto" />
          <div className="text-sm font-semibold text-slate-700">No Active Model</div>
          <p className="text-xs text-slate-500">
            Upload a floor plan or choose one of the 6 programmatic samples on the left to inspect
            rooms and measurements.
          </p>
        </div>
      </aside>
    );
  }

  const ppm = model.calibration.pixelsPerMeter;
  const bounds = buildingBounds(model.walls, model.rooms);
  const totalAreaPx = model.rooms.reduce((acc, r) => acc + r.areaPx, 0);

  return (
    <aside className="w-full lg:w-80 shrink-0 bg-white border-t lg:border-t-0 lg:border-l border-slate-200 flex flex-col overflow-y-auto">
      {/* Building overview */}
      <div className="p-4 border-b border-slate-200 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
            <Building2 className="h-3.5 w-3.5" />
            Building Info
          </h2>
          {model.isSample && (
            <span className="rounded-full bg-indigo-50 border border-indigo-200 px-2 py-0.5 text-[10px] font-semibold text-indigo-700">
              Sample Data
            </span>
          )}
        </div>

        <div className="grid grid-cols-2 gap-2 text-xs">
          <div className="rounded-lg bg-slate-50 border border-slate-200 p-2">
            <div className="text-[10px] text-slate-500">Footprint</div>
            <div className="font-semibold text-slate-900 mt-0.5">
              {formatLength(bounds.widthPx, ppm, model.displayUnit, 1)} ×{" "}
              {formatLength(bounds.heightPx, ppm, model.displayUnit, 1)}
            </div>
            <div className="mt-1">
              <SourceBadge tag={model.calibration.source} />
            </div>
          </div>

          <div className="rounded-lg bg-slate-50 border border-slate-200 p-2">
            <div className="text-[10px] text-slate-500">Total Floor Area</div>
            <div className="font-semibold text-slate-900 mt-0.5">
              {formatArea(totalAreaPx, ppm, model.displayUnit, 1)}
            </div>
            <div className="mt-1">
              <SourceBadge tag={model.calibration.source} />
            </div>
          </div>
        </div>

        <div className="text-[11px] text-slate-600 space-y-1 pt-0.5">
          <div className="flex justify-between">
            <span>Strategy chosen:</span>
            <span className="font-medium text-slate-800">{model.strategyChosen}</span>
          </div>
          <div className="flex justify-between">
            <span>Scale:</span>
            <span className="font-medium text-slate-800">
              {ppm ? `${ppm.toFixed(1)} px/m` : "uncalibrated (px)"}
            </span>
          </div>
          <div className="flex justify-between">
            <span>Walls / Openings:</span>
            <span className="font-medium text-slate-800">
              {model.walls.length} walls • {model.openings.length} openings
            </span>
          </div>
        </div>

        {model.timings.length > 0 && (
          <div className="rounded-lg bg-slate-50 border border-slate-200 p-2 text-[10px] text-slate-600 space-y-0.5">
            {model.timings.map((t) => (
              <div key={t.stage} className="flex justify-between">
                <span>{t.stage}</span>
                <span className="font-mono font-medium">{t.ms.toFixed(0)} ms</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* AI Analysis Summary (if run or attempted) */}
      {(model.aiStatus || model.aiMergeReport) && (
        <div className="p-4 border-b border-slate-200 space-y-2 bg-slate-50/70">
          <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#1e3a5f]">
            <Sparkles className="h-3.5 w-3.5" />
            AI Analysis
          </div>
          <p className="text-xs text-slate-600">{model.aiStatus}</p>

          {model.aiMergeReport && (
            <div className="space-y-1.5 text-[11px] text-slate-700">
              <div>
                Matched rooms: <strong>{model.aiMergeReport.matchedRooms.length}</strong> • Added
                openings: <strong>{model.aiMergeReport.addedOpenings}</strong>
              </div>
              {model.aiMergeReport.suggestedPixelsPerMeter && onApplyAiScale && (
                <div className="rounded-lg bg-blue-50 border border-blue-200 p-2 space-y-1.5">
                  <div className="font-medium text-blue-900">
                    Suggested AI scale: {model.aiMergeReport.suggestedPixelsPerMeter.toFixed(1)} px/m
                  </div>
                  {model.aiMergeReport.scaleWarning && (
                    <div className="text-amber-700 text-[10px]">
                      Warning: {model.aiMergeReport.scaleWarning}
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      onApplyAiScale(model.aiMergeReport!.suggestedPixelsPerMeter!)
                    }
                    className="inline-flex items-center gap-1 rounded bg-blue-600 hover:bg-blue-700 text-white px-2 py-1 text-[11px] font-medium"
                  >
                    <CheckCircle2 className="h-3 w-3" />
                    Confirm &amp; Apply AI Scale
                  </button>
                </div>
              )}
              {model.aiMergeReport.ignoredItems.length > 0 && (
                <div className="text-[10px] text-slate-500">
                  Ignored: {model.aiMergeReport.ignoredItems.join("; ")}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Selected Room Editor */}
      {selectedRoom && (
        <div className="p-4 border-b border-slate-200 bg-blue-50/40 space-y-2.5">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold uppercase tracking-wider text-blue-800">
              Selected Room
            </h3>
            <button
              type="button"
              onClick={() => onSelectRoom(null)}
              className="text-[11px] text-blue-700 hover:underline"
            >
              Clear
            </button>
          </div>

          <div>
            <label className="text-[11px] font-medium text-slate-600 block mb-1">
              Room Name
            </label>
            <input
              type="text"
              value={selectedRoom.name}
              onChange={(e) =>
                onUpdateRoom(selectedRoom.id, {
                  name: e.target.value,
                  nameSource: "calibrated by user",
                })
              }
              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[11px] font-medium text-slate-600 block mb-1">
                Floor Material
              </label>
              <select
                value={selectedRoom.floorMaterial}
                onChange={(e) =>
                  onUpdateRoom(selectedRoom.id, {
                    floorMaterial: e.target.value as FloorMaterial,
                  })
                }
                className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs"
              >
                <option value="wood">Wood</option>
                <option value="tile">Tile</option>
                <option value="carpet">Carpet</option>
                <option value="concrete">Concrete</option>
              </select>
            </div>
            <div>
              <label className="text-[11px] font-medium text-slate-600 block mb-1">
                Room Type
              </label>
              <input
                type="text"
                value={selectedRoom.type}
                onChange={(e) => onUpdateRoom(selectedRoom.id, { type: e.target.value })}
                className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs"
              />
            </div>
          </div>

          {ppm && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                const w = parseFloat(editW);
                const l = parseFloat(editL);
                if (Number.isFinite(w) && Number.isFinite(l) && w > 0.2 && l > 0.2) {
                  onResizeRoom(
                    selectedRoom.id,
                    toMeters(w, model.displayUnit) * ppm,
                    toMeters(l, model.displayUnit) * ppm
                  );
                }
              }}
              className="space-y-1.5 pt-1"
            >
              <div className="text-[11px] font-medium text-slate-600">
                Override Width × Length ({model.displayUnit})
              </div>
              <div className="flex items-center gap-1.5">
                <input
                  type="number"
                  step="0.05"
                  value={editW}
                  onChange={(e) => setEditW(e.target.value)}
                  className="w-20 rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                />
                <span className="text-xs text-slate-400">×</span>
                <input
                  type="number"
                  step="0.05"
                  value={editL}
                  onChange={(e) => setEditL(e.target.value)}
                  className="w-20 rounded border border-slate-300 bg-white px-2 py-1 text-xs"
                />
                <button
                  type="submit"
                  className="rounded bg-[#1e3a5f] text-white px-2.5 py-1 text-xs font-medium hover:bg-[#162d4a]"
                >
                  Apply
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      {/* Room list */}
      <div className="p-4 space-y-2.5 flex-1">
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">
            Detected Rooms ({model.rooms.length})
          </h2>
          <span className="text-[10px] text-slate-400 flex items-center gap-1">
            <Info className="h-3 w-3" /> Click to select
          </span>
        </div>

        {model.rooms.length === 0 ? (
          <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-lg p-3">
            No enclosed rooms detected. Try switching the segmentation method or drawing missing
            walls in 2D Plan view.
          </p>
        ) : (
          <div className="space-y-2">
            {model.rooms.map((room) => {
              const active = room.id === selectedRoomId;
              return (
                <button
                  key={room.id}
                  type="button"
                  onClick={() => onSelectRoom(active ? null : room.id)}
                  className={`w-full text-left rounded-xl border p-3 transition-colors space-y-1.5 ${
                    active
                      ? "border-blue-500 bg-blue-50/70 shadow-sm"
                      : "border-slate-200 hover:bg-slate-50"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-900 truncate">
                      {room.name}
                    </span>
                    <span className="text-[10px] uppercase tracking-wide text-slate-500">
                      {room.type}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-x-2 gap-y-0.5 text-[11px] text-slate-600">
                    <span>
                      Size: <strong>{formatLength(room.widthPx, ppm, model.displayUnit, 1)}</strong>{" "}
                      × <strong>{formatLength(room.lengthPx, ppm, model.displayUnit, 1)}</strong>
                    </span>
                    <span>
                      Area: <strong>{formatArea(room.areaPx, ppm, model.displayUnit, 1)}</strong>
                    </span>
                    <span>
                      Perim: {formatLength(room.perimeterPx, ppm, model.displayUnit, 1)}
                    </span>
                    <span>Floor: {room.floorMaterial}</span>
                  </div>

                  <div className="flex flex-wrap gap-1 pt-0.5">
                    <SourceBadge tag={room.nameSource} />
                    <SourceBadge tag={room.dimensionSource} />
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </aside>
  );
}
