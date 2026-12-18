"use client";

import React, { useRef } from "react";
import {
  Camera,
  FileImage,
  History,
  Settings2,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";
import type {
  RecentProjectSummary,
  SegmentationStrategy,
  Unit,
} from "@/types/blueprint";
import { SAMPLE_BLUEPRINTS, type SampleBlueprintSpec } from "@/lib/samples";

interface WorkspaceSidebarLeftProps {
  onFileSelected: (file: File) => void;
  onSelectSample: (spec: SampleBlueprintSpec) => void;
  recentProjects: RecentProjectSummary[];
  onLoadRecent: (id: string) => void;
  onDeleteRecent: (id: string) => void;
  displayUnit: Unit;
  onChangeUnit: (u: Unit) => void;
  wallHeightM: number;
  wallHeightAssumed: boolean;
  onChangeWallHeight: (h: number) => void;
  strategy: SegmentationStrategy;
  onChangeStrategy: (s: SegmentationStrategy) => void;
  unetAvailable: boolean;
  previewDataUrl: string | null;
  pdfPageInfo: { page: number; numPages: number } | null;
  onChangePdfPage: (page: number) => void;
  useAiAnalysis: boolean;
  onToggleAiAnalysis: (enabled: boolean) => void;
  onRunAiNow: () => void;
  hasActiveModel: boolean;
  busy: boolean;
}

export default function WorkspaceSidebarLeft({
  onFileSelected,
  onSelectSample,
  recentProjects,
  onLoadRecent,
  onDeleteRecent,
  displayUnit,
  onChangeUnit,
  wallHeightM,
  wallHeightAssumed,
  onChangeWallHeight,
  strategy,
  onChangeStrategy,
  unetAvailable,
  previewDataUrl,
  pdfPageInfo,
  onChangePdfPage,
  useAiAnalysis,
  onToggleAiAnalysis,
  onRunAiNow,
  hasActiveModel,
  busy,
}: WorkspaceSidebarLeftProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);

  function handleDrop(e: React.DragEvent) {
    e.preventDefault();
    const f = e.dataTransfer.files?.[0];
    if (f) onFileSelected(f);
  }

  return (
    <aside className="w-full lg:w-72 shrink-0 bg-white border-b lg:border-b-0 lg:border-r border-slate-200 flex flex-col overflow-y-auto">
      {/* Upload section */}
      <div className="p-4 border-b border-slate-200 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
            <Upload className="h-3.5 w-3.5" />
            Blueprint Input
          </h2>
          <span className="text-[10px] text-slate-400">PNG, JPG, PDF</span>
        </div>

        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={handleDrop}
          onClick={() => fileInputRef.current?.click()}
          className="cursor-pointer rounded-xl border-2 border-dashed border-slate-300 hover:border-blue-500 hover:bg-blue-50/40 transition-colors p-4 text-center space-y-1.5"
        >
          <FileImage className="h-6 w-6 mx-auto text-[#1e3a5f]" />
          <div className="text-xs font-semibold text-slate-800">
            Drop blueprint or click to browse
          </div>
          <div className="text-[11px] text-slate-500">
            Or paste an image with Ctrl+V
          </div>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp,application/pdf"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) onFileSelected(f);
            e.target.value = "";
          }}
        />
        <input
          ref={cameraInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) onFileSelected(f);
            e.target.value = "";
          }}
        />

        <button
          type="button"
          onClick={() => cameraInputRef.current?.click()}
          className="w-full flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 py-1.5 text-xs font-medium text-slate-700"
        >
          <Camera className="h-3.5 w-3.5" />
          Capture with Camera
        </button>

        {pdfPageInfo && pdfPageInfo.numPages > 1 && (
          <div className="rounded-lg bg-blue-50 border border-blue-200 p-2 flex items-center justify-between text-xs">
            <span className="font-medium text-blue-900">
              PDF Page {pdfPageInfo.page} / {pdfPageInfo.numPages}
            </span>
            <div className="flex gap-1">
              <button
                type="button"
                disabled={busy || pdfPageInfo.page <= 1}
                onClick={() => onChangePdfPage(pdfPageInfo.page - 1)}
                className="px-2 py-0.5 rounded bg-white border border-blue-200 disabled:opacity-40"
              >
                Prev
              </button>
              <button
                type="button"
                disabled={busy || pdfPageInfo.page >= pdfPageInfo.numPages}
                onClick={() => onChangePdfPage(pdfPageInfo.page + 1)}
                className="px-2 py-0.5 rounded bg-white border border-blue-200 disabled:opacity-40"
              >
                Next
              </button>
            </div>
          </div>
        )}

        {previewDataUrl && (
          <div className="rounded-lg border border-slate-200 overflow-hidden bg-slate-50">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={previewDataUrl}
              alt="Uploaded blueprint thumbnail"
              className="w-full h-24 object-contain"
            />
          </div>
        )}

        {/* Samples */}
        <div className="space-y-1.5 pt-1">
          <label className="text-[11px] font-semibold text-slate-600 block">
            Sample Blueprints (Programmatic)
          </label>
          <div className="grid grid-cols-1 gap-1">
            {SAMPLE_BLUEPRINTS.map((spec) => (
              <button
                key={spec.id}
                type="button"
                disabled={busy}
                onClick={() => onSelectSample(spec)}
                className="text-left rounded-lg border border-slate-200 hover:border-blue-400 hover:bg-blue-50/40 px-2.5 py-1.5 transition-colors disabled:opacity-50"
              >
                <div className="text-xs font-medium text-slate-800 truncate">
                  {spec.title}
                </div>
                <div className="text-[10px] text-slate-500 truncate">
                  {spec.subtitle}
                </div>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Settings */}
      <div className="p-4 border-b border-slate-200 space-y-3">
        <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
          <Settings2 className="h-3.5 w-3.5" />
          Reconstruction Settings
        </h2>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="text-[11px] font-medium text-slate-600 block mb-1">
              Units
            </label>
            <select
              value={displayUnit}
              onChange={(e) => onChangeUnit(e.target.value as Unit)}
              className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs"
            >
              <option value="m">Meters (m)</option>
              <option value="cm">Centimeters (cm)</option>
              <option value="ft">Feet (ft)</option>
            </select>
          </div>

          <div>
            <label className="text-[11px] font-medium text-slate-600 block mb-1">
              Wall Height (m)
            </label>
            <input
              type="number"
              min={1.8}
              max={6.0}
              step={0.1}
              value={wallHeightM}
              onChange={(e) => {
                const v = parseFloat(e.target.value);
                if (Number.isFinite(v) && v >= 1.5 && v <= 8) onChangeWallHeight(v);
              }}
              className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs"
            />
          </div>
        </div>
        <div className="text-[10px] text-slate-500">
          Wall height source:{" "}
          <span className="font-medium text-slate-700">
            {wallHeightAssumed ? "estimated (default 2.7 m)" : "calibrated by user"}
          </span>
        </div>

        <div>
          <label className="text-[11px] font-medium text-slate-600 block mb-1">
            Segmentation Method
          </label>
          <select
            value={strategy}
            disabled={busy}
            onChange={(e) => onChangeStrategy(e.target.value as SegmentationStrategy)}
            className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs"
          >
            <option value="auto">Auto (Best Heuristic Score)</option>
            <option value="otsu">Otsu Inverse Threshold</option>
            <option value="adaptive">Adaptive Gaussian Threshold</option>
            <option value="darkline">Dark-Line Color Threshold</option>
            <option value="eyedropper">Eyedropper Color Mask</option>
            {unetAvailable && <option value="unet">Trained U-Net (ONNX)</option>}
          </select>
        </div>

        {/* Opt-in Gemini AI analysis */}
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-2.5 space-y-2">
          <label className="flex items-start gap-2 cursor-pointer text-xs">
            <input
              type="checkbox"
              checked={useAiAnalysis}
              onChange={(e) => onToggleAiAnalysis(e.target.checked)}
              className="mt-0.5"
            />
            <div>
              <div className="font-semibold text-slate-800 flex items-center gap-1">
                <Sparkles className="h-3 w-3 text-blue-600" />
                Use AI analysis
              </div>
              <div className="text-[10px] text-slate-500 leading-snug">
                Sends a downscaled JPEG (max 1400 px) to Google Gemini for room labels &amp;
                dimension text.
              </div>
            </div>
          </label>
          {useAiAnalysis && hasActiveModel && (
            <button
              type="button"
              disabled={busy}
              onClick={onRunAiNow}
              className="w-full rounded-lg bg-[#1e3a5f] hover:bg-[#162d4a] text-white py-1.5 text-xs font-medium disabled:opacity-50"
            >
              Run Gemini Vision on Current Plan
            </button>
          )}
        </div>
      </div>

      {/* Recent projects */}
      <div className="p-4 space-y-2.5">
        <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
          <History className="h-3.5 w-3.5" />
          Recent Models
        </h2>
        {recentProjects.length === 0 ? (
          <p className="text-xs text-slate-400">No saved models in browser yet.</p>
        ) : (
          <div className="space-y-1.5">
            {recentProjects.map((item) => (
              <div
                key={item.id}
                className="flex items-center gap-2 rounded-lg border border-slate-200 p-1.5 hover:bg-slate-50"
              >
                <button
                  type="button"
                  onClick={() => onLoadRecent(item.id)}
                  className="flex-1 flex items-center gap-2 text-left min-w-0"
                >
                  {item.thumbnailDataUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={item.thumbnailDataUrl}
                      alt={item.name}
                      className="h-8 w-8 rounded object-cover border border-slate-200 shrink-0"
                    />
                  ) : (
                    <div className="h-8 w-8 rounded bg-slate-100 shrink-0" />
                  )}
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-slate-800 truncate">
                      {item.name}
                    </div>
                    <div className="text-[10px] text-slate-500">
                      {item.roomCount} rooms
                      {item.totalAreaM2 !== null ? ` • ${item.totalAreaM2.toFixed(1)} m²` : ""}
                    </div>
                  </div>
                </button>
                <button
                  type="button"
                  title="Delete saved model"
                  onClick={() => onDeleteRecent(item.id)}
                  className="p-1 text-slate-400 hover:text-red-600"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </aside>
  );
}
