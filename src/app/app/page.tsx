"use client";

import dynamic from "next/dynamic";
import React, { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  Box,
  Columns2,
  Crop,
  DoorOpen,
  Download,
  Eraser,
  Eye,
  Grid2x2,
  Layers,
  Loader2,
  MousePointer,
  Paintbrush,
  PenTool,
  Pipette,
  RotateCcw,
  Ruler,
  SlidersHorizontal,
  Undo2,
} from "lucide-react";
import type {
  BlueprintModel,
  Point2D,
  RecentProjectSummary,
  Room,
  SegmentationStrategy,
  Unit,
} from "@/types/blueprint";
import type { CameraPreset } from "@/components/Viewer3D";
import PlanCanvas2D, { type CanvasToolMode } from "@/components/PlanCanvas2D";
import WorkspaceSidebarLeft from "@/components/WorkspaceSidebarLeft";
import WorkspacePanelRight from "@/components/WorkspacePanelRight";
import {
  buildingBounds,
  orientedBoundingBox,
  polygonCentroid,
  polygonPerimeter,
  shoelaceArea,
  snapPointToNearestWall,
} from "@/lib/geometry";
import { SAMPLE_BLUEPRINTS, renderSampleToDataUrl, type SampleBlueprintSpec } from "@/lib/samples";
import {
  deleteProjectFromStorage,
  loadProjectById,
  loadRecentProjects,
  saveProjectToStorage,
} from "@/lib/storage";
import {
  downloadBlob,
  exportProjectJson,
  exportProjectMarkdown,
  exportRoomsCsv,
} from "@/lib/export";
import { computeCalibrationFromTwoPoints, toMeters } from "@/lib/units";
import { runBlueprintPipeline } from "@/pipeline/runPipeline";
import { renderPdfPageToCanvas } from "@/pipeline/pdfLoader";
import { isUnetModelAvailable, runUnetSegmentation } from "@/pipeline/unetRunner";
import { prepareImage, type PreparedPlan } from "@/pipeline/prepare";
import { rgbToLabApprox, segmentWalls } from "@/pipeline/segment";
import { polygonizeMask } from "@/pipeline/polygonize";
import { requestAiBlueprintAnalysis } from "@/lib/analysis/client";
import { mergeAiAnalysisIntoModel } from "@/lib/analysis/merge";

const Viewer3D = dynamic(() => import("@/components/Viewer3D"), {
  ssr: false,
  loading: () => (
    <div className="w-full h-full flex items-center justify-center bg-slate-100 text-slate-500 text-sm">
      Loading 3D engine…
    </div>
  ),
});

type ViewTab = "original" | "2d" | "3d" | "split";

const DEFAULT_PERSPECTIVE: [Point2D, Point2D, Point2D, Point2D] = [
  { x: 0.04, y: 0.04 },
  { x: 0.96, y: 0.04 },
  { x: 0.96, y: 0.96 },
  { x: 0.04, y: 0.96 },
];

function WorkspaceContent() {
  const searchParams = useSearchParams();
  const [model, setModel] = useState<BlueprintModel | null>(null);
  const [imageSource, setImageSource] = useState<HTMLImageElement | HTMLCanvasElement | null>(null);
  const [previewDataUrl, setPreviewDataUrl] = useState<string | null>(null);
  const [mask, setMask] = useState<Uint8Array | null>(null);
  const [activeSampleSpec, setActiveSampleSpec] = useState<SampleBlueprintSpec | null>(null);
  const [activePdfFile, setActivePdfFile] = useState<File | null>(null);
  const [pdfPageInfo, setPdfPageInfo] = useState<{ page: number; numPages: number } | null>(null);

  const [viewTab, setViewTab] = useState<ViewTab>("split");
  const [tool, setTool] = useState<CanvasToolMode>("select");
  const [selectedRoomId, setSelectedRoomId] = useState<string | null>(null);
  const [strategy, setStrategy] = useState<SegmentationStrategy>("auto");
  const [displayUnit, setDisplayUnit] = useState<Unit>("m");
  const [wallHeightM, setWallHeightM] = useState<number>(2.7);
  const [wallHeightAssumed, setWallHeightAssumed] = useState<boolean>(true);
  const [unetAvailable, setUnetAvailable] = useState<boolean>(false);

  // 3D viewer state
  const [showWalls, setShowWalls] = useState(true);
  const [showCeiling, setShowCeiling] = useState(false);
  const [showLabels, setShowLabels] = useState(true);
  const [showMeasurements, setShowMeasurements] = useState(true);
  const [sectionCutRatio, setSectionCutRatio] = useState(1.0);
  const [cameraMode, setCameraMode] = useState<"perspective" | "orthographic">("perspective");
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>("iso");
  const [presetVersion, setPresetVersion] = useState(0);
  const [quality, setQuality] = useState<"high" | "low">("high");

  // Calibration & perspective
  const [calPoints, setCalPoints] = useState<{ a?: Point2D; b?: Point2D }>({});
  const [calDist, setCalDist] = useState("4.0");
  const [calUnit, setCalUnit] = useState<Unit>("m");
  const [quickWidth, setQuickWidth] = useState("");
  const [perspectiveCorners, setPerspectiveCorners] =
    useState<[Point2D, Point2D, Point2D, Point2D]>(DEFAULT_PERSPECTIVE);
  const [applyPerspective, setApplyPerspective] = useState(false);

  // Phase A2: AI analysis, eyedropper & mask editing
  const [useAiAnalysis, setUseAiAnalysis] = useState(false);
  const [preparedPlan, setPreparedPlan] = useState<PreparedPlan | null>(null);
  const [pickedColors, setPickedColors] = useState<Array<[number, number, number]>>([]);
  const [colorTol, setColorTol] = useState(28);
  const [invertColorMask, setInvertColorMask] = useState(false);
  const [maskUndoStack, setMaskUndoStack] = useState<Uint8Array[]>([]);
  const [brushRadius, setBrushRadius] = useState(8);

  // Status & persistence
  const [busyStage, setBusyStage] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [recentProjects, setRecentProjects] = useState<RecentProjectSummary[]>([]);

  const glbExporterRef = useRef<(() => Promise<Blob>) | null>(null);
  const pngExporterRef = useRef<(() => string | null) | null>(null);
  const initializedRef = useRef(false);

  useEffect(() => {
    setRecentProjects(loadRecentProjects());
    isUnetModelAvailable().then(setUnetAvailable).catch(() => {});
  }, []);

  const executePipeline = useCallback(
    async (
      source: HTMLImageElement | HTMLCanvasElement,
      opts: {
        name: string;
        sampleSpec?: SampleBlueprintSpec | null;
        overrideStrategy?: SegmentationStrategy;
        rectify?: boolean;
        existingCalibration?: BlueprintModel["calibration"] | null;
      }
    ) => {
      setErrorMsg(null);
      setBusyStage("Running OpenCV.js geometry pipeline…");
      try {
        const strat = opts.overrideStrategy ?? strategy;
        const out = await runBlueprintPipeline(source, {
          name: opts.name,
          strategy: strat,
          perspectiveCorners: opts.rectify ? perspectiveCorners : null,
          sampleSpec: opts.sampleSpec ?? null,
          wallHeightM: wallHeightAssumed ? undefined : wallHeightM,
          existingCalibration: opts.existingCalibration ?? null,
          unetRunner: strat === "unet" ? runUnetSegmentation : undefined,
        });

        out.model.displayUnit = displayUnit;
        setModel(out.model);
        setPreparedPlan(out.prepared);
        setMask(out.mask);
        setMaskUndoStack([]);
        setSelectedRoomId(out.model.rooms[0]?.id ?? null);

        if (out.model.walls.length === 0) {
          setErrorMsg(
            "No walls were detected with the current threshold. Try switching the segmentation method or editing walls in 2D Plan view."
          );
        }

        // Save recent project & live timings
        const thumbCanvas = document.createElement("canvas");
        thumbCanvas.width = 160;
        thumbCanvas.height = 120;
        thumbCanvas.getContext("2d")?.drawImage(out.prepared.canvas, 0, 0, 160, 120);
        const thumbUrl = thumbCanvas.toDataURL("image/jpeg", 0.7);
        saveProjectToStorage(out.model, thumbUrl);
        setRecentProjects(loadRecentProjects());

        try {
          localStorage.setItem(
            "blueprint3d_latest_timings",
            JSON.stringify(out.model.timings)
          );
        } catch {
          // ignore
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Failed to process blueprint.";
        setErrorMsg(msg);
      } finally {
        setBusyStage(null);
      }
    },
    [strategy, perspectiveCorners, wallHeightAssumed, wallHeightM, displayUnit]
  );

  const loadImageUrlAndProcess = useCallback(
    async (
      dataUrl: string,
      name: string,
      sampleSpec: SampleBlueprintSpec | null = null
    ) => {
      setPreviewDataUrl(dataUrl);
      setActiveSampleSpec(sampleSpec);
      setCalPoints({});
      setApplyPerspective(false);
      setPerspectiveCorners(DEFAULT_PERSPECTIVE);

      const img = new Image();
      img.onload = async () => {
        setImageSource(img);
        await executePipeline(img, { name, sampleSpec });
      };
      img.onerror = () => {
        setBusyStage(null);
        setErrorMsg("Could not decode the selected image file.");
      };
      img.src = dataUrl;
    },
    [executePipeline]
  );

  const handleSelectSample = useCallback(
    async (spec: SampleBlueprintSpec) => {
      setActivePdfFile(null);
      setPdfPageInfo(null);
      setBusyStage(`Generating sample "${spec.title}"…`);
      const dataUrl = renderSampleToDataUrl(spec);
      await loadImageUrlAndProcess(dataUrl, spec.title, spec);
    },
    [loadImageUrlAndProcess]
  );

  const handleFileSelected = useCallback(
    async (file: File) => {
      setErrorMsg(null);
      if (file.size > 25 * 1024 * 1024) {
        setErrorMsg("File exceeds 25 MB limit. Please upload a smaller blueprint.");
        return;
      }

      const isPdf =
        file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");
      const isImg =
        file.type.startsWith("image/") ||
        /\.(png|jpg|jpeg|webp)$/i.test(file.name);

      if (!isPdf && !isImg) {
        setErrorMsg("Unsupported file format. Please upload PNG, JPG, WEBP, or PDF.");
        return;
      }

      setActiveSampleSpec(null);

      if (isPdf) {
        setBusyStage("Rendering PDF page in browser…");
        try {
          setActivePdfFile(file);
          const res = await renderPdfPageToCanvas(file, 1, 2.0);
          setPdfPageInfo({ page: res.pageNumber, numPages: res.numPages });
          const dataUrl = res.canvas.toDataURL("image/png");
          setPreviewDataUrl(dataUrl);
          setImageSource(res.canvas);
          await executePipeline(res.canvas, { name: file.name });
        } catch (err) {
          setBusyStage(null);
          setErrorMsg(
            err instanceof Error ? err.message : "Unable to read PDF blueprint."
          );
        }
        return;
      }

      setActivePdfFile(null);
      setPdfPageInfo(null);
      setBusyStage("Reading image file…");
      const reader = new FileReader();
      reader.onload = async () => {
        if (typeof reader.result === "string") {
          await loadImageUrlAndProcess(reader.result, file.name, null);
        }
      };
      reader.onerror = () => {
        setBusyStage(null);
        setErrorMsg("Failed to read uploaded file.");
      };
      reader.readAsDataURL(file);
    },
    [executePipeline, loadImageUrlAndProcess]
  );

  // Handle ?sample=... query param once
  useEffect(() => {
    if (initializedRef.current) return;
    initializedRef.current = true;
    const sampleId = searchParams.get("sample");
    if (sampleId) {
      const found =
        SAMPLE_BLUEPRINTS.find((s) => s.id === sampleId) ?? SAMPLE_BLUEPRINTS[0];
      handleSelectSample(found);
    }
  }, [searchParams, handleSelectSample]);

  // Clipboard paste support
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of items) {
        if (item.type.startsWith("image/")) {
          const f = item.getAsFile();
          if (f) {
            handleFileSelected(f);
            break;
          }
        }
      }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [handleFileSelected]);

  async function handleChangePdfPage(page: number) {
    if (!activePdfFile) return;
    setBusyStage(`Rendering PDF page ${page}…`);
    try {
      const res = await renderPdfPageToCanvas(activePdfFile, page, 2.0);
      setPdfPageInfo({ page: res.pageNumber, numPages: res.numPages });
      setPreviewDataUrl(res.canvas.toDataURL("image/png"));
      setImageSource(res.canvas);
      await executePipeline(res.canvas, { name: `${activePdfFile.name} (p.${page})` });
    } catch (err) {
      setBusyStage(null);
      setErrorMsg(err instanceof Error ? err.message : "Failed to switch PDF page.");
    }
  }

  function handleChangeStrategy(next: SegmentationStrategy) {
    setStrategy(next);
    if (imageSource && model) {
      executePipeline(imageSource, {
        name: model.name,
        sampleSpec: activeSampleSpec,
        overrideStrategy: next,
        rectify: applyPerspective,
        existingCalibration: model.calibration,
      });
    }
  }

  function handleCalibrationPoint(pt: Point2D) {
    if (!calPoints.a || (calPoints.a && calPoints.b)) {
      setCalPoints({ a: pt, b: undefined });
    } else {
      setCalPoints({ a: calPoints.a, b: pt });
    }
  }

  function applyTwoPointCalibration() {
    if (!model || !calPoints.a || !calPoints.b) return;
    const realVal = parseFloat(calDist);
    if (!Number.isFinite(realVal) || realVal <= 0) return;
    const nextCal = computeCalibrationFromTwoPoints(
      calPoints.a,
      calPoints.b,
      realVal,
      calUnit
    );
    if (!nextCal) return;
    setModel({
      ...model,
      calibration: nextCal,
      rooms: model.rooms.map((r) => ({ ...r, dimensionSource: "calibrated by user" })),
    });
    setTool("select");
  }

  function applyQuickTotalWidth() {
    if (!model) return;
    const val = parseFloat(quickWidth);
    if (!Number.isFinite(val) || val <= 0) return;
    const bounds = buildingBounds(model.walls, model.rooms);
    const meters = toMeters(val, displayUnit);
    if (bounds.widthPx < 10 || meters <= 0) return;
    setModel({
      ...model,
      calibration: {
        pixelsPerMeter: bounds.widthPx / meters,
        source: "calibrated by user",
        referenceValue: val,
        referenceUnit: displayUnit,
      },
      rooms: model.rooms.map((r) => ({ ...r, dimensionSource: "calibrated by user" })),
    });
    setQuickWidth("");
  }

  function handleUpdateRoom(
    roomId: string,
    patch: Partial<Pick<Room, "name" | "type" | "floorMaterial" | "nameSource">>
  ) {
    if (!model) return;
    setModel({
      ...model,
      rooms: model.rooms.map((r) => (r.id === roomId ? { ...r, ...patch } : r)),
    });
  }

  function handleResizeRoom(roomId: string, newWidthPx: number, newLengthPx: number) {
    if (!model) return;
    setModel({
      ...model,
      rooms: model.rooms.map((r) => {
        if (r.id !== roomId || r.widthPx < 2 || r.lengthPx < 2) return r;
        const scaleX = newWidthPx / r.widthPx;
        const scaleY = newLengthPx / r.lengthPx;
        const c = r.centroid;
        const scaledPoly = r.polygon.map((p) => ({
          x: c.x + (p.x - c.x) * scaleX,
          y: c.y + (p.y - c.y) * scaleY,
        }));
        const obb = orientedBoundingBox(scaledPoly);
        return {
          ...r,
          polygon: scaledPoly,
          areaPx: shoelaceArea(scaledPoly),
          widthPx: obb.width,
          lengthPx: obb.length,
          perimeterPx: polygonPerimeter(scaledPoly),
          centroid: polygonCentroid(scaledPoly),
          dimensionSource: "calibrated by user",
        };
      }),
    });
  }

  function handleMoveWallVertex(wallId: string, endpoint: "start" | "end", pt: Point2D) {
    if (!model) return;
    setModel({
      ...model,
      walls: model.walls.map((w) => (w.id === wallId ? { ...w, [endpoint]: pt } : w)),
    });
  }

  function handleAddWall(start: Point2D, end: Point2D) {
    if (!model) return;
    const newWall = {
      id: `wall-manual-${Date.now()}`,
      start,
      end,
      thicknessPx: 10,
      isExterior: false,
    };
    setModel({ ...model, walls: [...model.walls, newWall] });
  }

  function handleDeleteWall(wallId: string) {
    if (!model) return;
    setModel({
      ...model,
      walls: model.walls.filter((w) => w.id !== wallId),
    });
  }

  function handleAddOpening(type: "door" | "window", pt: Point2D) {
    if (!model) return;
    const snapped = snapPointToNearestWall(pt, model.walls);
    if (!snapped || snapped.distance > 40) {
      setErrorMsg("Click closer to an existing wall segment to place a door or window.");
      return;
    }
    const ppm = model.calibration.pixelsPerMeter ?? 50;
    const widthPx = (type === "door" ? 0.9 : 1.3) * ppm;
    setModel({
      ...model,
      openings: [
        ...model.openings,
        {
          id: `opening-manual-${Date.now()}`,
          type,
          wallId: snapped.wallId,
          center: snapped.point,
          widthPx,
          angleRad: snapped.angleRad,
          sillHeightM: type === "window" ? 0.9 : 0,
          heightM: type === "window" ? 1.2 : 2.1,
          source: "calibrated by user",
        },
      ],
    });
  }

  async function handleExportGlb() {
    if (!glbExporterRef.current || !model) return;
    try {
      const blob = await glbExporterRef.current();
      downloadBlob(blob, `${model.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.glb`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to export GLB.");
    }
  }

  function handleExportPng() {
    const dataUrl = pngExporterRef.current?.();
    if (!dataUrl || !model) {
      setErrorMsg("Switch to 2D Plan or Split view to export the processed 2D PNG.");
      return;
    }
    fetch(dataUrl)
      .then((r) => r.blob())
      .then((b) =>
        downloadBlob(b, `${model.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-2d.png`)
      );
  }

  function handleLoadRecent(id: string) {
    const loaded = loadProjectById(id);
    if (!loaded) return;
    setModel(loaded);
    setDisplayUnit(loaded.displayUnit);
    setWallHeightM(loaded.wallHeightM);
    setWallHeightAssumed(loaded.wallHeightAssumed);
    setImageSource(null);
    setMask(null);
    setSelectedRoomId(loaded.rooms[0]?.id ?? null);
    setErrorMsg(null);
  }

  function handleDeleteRecent(id: string) {
    deleteProjectFromStorage(id);
    setRecentProjects(loadRecentProjects());
  }

  async function handleRunAiNow() {
    if (!imageSource || !model) return;
    setBusyStage("Sending downscaled JPEG to Google Gemini Vision…");
    setErrorMsg(null);
    try {
      const resp = await requestAiBlueprintAnalysis(imageSource);
      if (!resp.analysis) {
        const reason = resp.error || "AI analysis unavailable";
        setModel({ ...model, aiStatus: reason });
        if (!resp.available) setErrorMsg(reason);
        return;
      }
      const { updatedModel } = mergeAiAnalysisIntoModel(model, resp.analysis);
      setModel({
        ...updatedModel,
        aiStatus: `${updatedModel.aiStatus}${resp.cached ? " (cached)" : ""}`,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "AI analysis failed.");
    } finally {
      setBusyStage(null);
    }
  }

  function handleApplyAiScale(pixelsPerMeter: number) {
    if (!model || pixelsPerMeter <= 0) return;
    setModel({
      ...model,
      calibration: {
        pixelsPerMeter,
        source: "read from plan text by AI",
        referenceUnit: model.displayUnit,
      },
      rooms: model.rooms.map((r) => ({
        ...r,
        dimensionSource: "read from plan text by AI",
      })),
    });
  }

  async function rePolygonizeFromMask(nextMask: Uint8Array, stratLabel: string) {
    if (!model) return;
    const poly = await polygonizeMask(
      nextMask,
      model.imageWidth,
      model.imageHeight,
      model.calibration.pixelsPerMeter
    );
    setModel({
      ...model,
      walls: poly.walls,
      wallContours: poly.wallContours,
      rooms: poly.rooms,
      openings: poly.openings,
      strategyChosen: stratLabel,
    });
    setSelectedRoomId(poly.rooms[0]?.id ?? null);
  }

  async function runEyedropperSegmentation(
    colors: Array<[number, number, number]>,
    tol: number,
    inv: boolean
  ) {
    if (!imageSource || !model || colors.length === 0) return;
    const prep = preparedPlan ?? (await prepareImage(imageSource));
    setPreparedPlan(prep);
    const seg = await segmentWalls(prep, "eyedropper", {
      pickedLabColors: colors,
      tolerance: tol,
      invert: inv,
    });
    setMask(seg.mask);
    setStrategy("eyedropper");
    await rePolygonizeFromMask(seg.mask, "eyedropper");
  }

  function handlePickColor(rgb: [number, number, number]) {
    const lab = rgbToLabApprox(rgb[0], rgb[1], rgb[2]);
    const next = [...pickedColors, lab];
    setPickedColors(next);
    runEyedropperSegmentation(next, colorTol, invertColorMask);
  }

  async function handlePaintMaskStroke(points: Point2D[], value: 0 | 255, radius: number) {
    if (!mask || !model || points.length === 0) return;
    const prevCopy = new Uint8Array(mask);
    setMaskUndoStack((s) => [...s.slice(-9), prevCopy]);
    const next = new Uint8Array(mask);
    const w = model.imageWidth;
    const h = model.imageHeight;
    const rSq = radius * radius;
    for (const p of points) {
      const cx = Math.round(p.x);
      const cy = Math.round(p.y);
      for (let dy = -radius; dy <= radius; dy++) {
        for (let dx = -radius; dx <= radius; dx++) {
          if (dx * dx + dy * dy > rSq) continue;
          const nx = cx + dx;
          const ny = cy + dy;
          if (nx >= 0 && nx < w && ny >= 0 && ny < h) {
            next[ny * w + nx] = value;
          }
        }
      }
    }
    setMask(next);
    await rePolygonizeFromMask(next, "manual mask");
  }

  async function handleUndoMask() {
    if (maskUndoStack.length === 0) return;
    const prev = maskUndoStack[maskUndoStack.length - 1];
    setMaskUndoStack((s) => s.slice(0, -1));
    setMask(prev);
    await rePolygonizeFromMask(prev, "manual mask");
  }

  return (
    <div className="flex-1 flex flex-col lg:flex-row min-h-[calc(100vh-3.5rem)] overflow-hidden">
      <WorkspaceSidebarLeft
        onFileSelected={handleFileSelected}
        onSelectSample={handleSelectSample}
        recentProjects={recentProjects}
        onLoadRecent={handleLoadRecent}
        onDeleteRecent={handleDeleteRecent}
        displayUnit={displayUnit}
        onChangeUnit={(u) => {
          setDisplayUnit(u);
          if (model) setModel({ ...model, displayUnit: u });
        }}
        wallHeightM={wallHeightM}
        wallHeightAssumed={wallHeightAssumed}
        onChangeWallHeight={(h) => {
          setWallHeightM(h);
          setWallHeightAssumed(false);
          if (model) setModel({ ...model, wallHeightM: h, wallHeightAssumed: false });
        }}
        strategy={strategy}
        onChangeStrategy={handleChangeStrategy}
        unetAvailable={unetAvailable}
        previewDataUrl={previewDataUrl}
        pdfPageInfo={pdfPageInfo}
        onChangePdfPage={handleChangePdfPage}
        useAiAnalysis={useAiAnalysis}
        onToggleAiAnalysis={setUseAiAnalysis}
        onRunAiNow={handleRunAiNow}
        hasActiveModel={Boolean(model)}
        busy={Boolean(busyStage)}
      />

      {/* Main Workspace */}
      <section className="flex-1 flex flex-col min-w-0 bg-[#f4f6f9]">
        {/* Toolbar */}
        <div className="bg-white border-b border-slate-200 px-3 py-2 flex flex-wrap items-center justify-between gap-2">
          {/* View tabs */}
          <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-lg">
            {(
              [
                ["original", "Original", Eye],
                ["2d", "2D Plan", Grid2x2],
                ["3d", "3D View", Box],
                ["split", "Split", Columns2],
              ] as const
            ).map(([id, label, Icon]) => (
              <button
                key={id}
                type="button"
                onClick={() => setViewTab(id)}
                className={`flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
                  viewTab === id
                    ? "bg-white text-[#1e3a5f] shadow-sm"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {label}
              </button>
            ))}
          </div>

          {/* 2D Edit tools */}
          <div className="flex flex-wrap items-center gap-1">
            {(
              [
                ["select", "Select / Drag", MousePointer],
                ["calibrate", "Calibrate (2-pt)", Ruler],
                ["add-wall", "Add Wall", PenTool],
                ["add-door", "Add Door", DoorOpen],
                ["add-window", "Add Window", Layers],
                ["eyedropper", "Eyedropper", Pipette],
                ["mask-brush", "Mask Brush", Paintbrush],
                ["mask-eraser", "Mask Eraser", Eraser],
                ["perspective", "Perspective", Crop],
              ] as const
            ).map(([id, label, Icon]) => (
              <button
                key={id}
                type="button"
                title={label}
                onClick={() => {
                  setTool(id);
                  if (id === "perspective") setViewTab("original");
                  else if (viewTab === "3d") setViewTab("split");
                }}
                className={`flex items-center gap-1 px-2 py-1 rounded-lg border text-xs font-medium transition-colors ${
                  tool === id
                    ? "bg-blue-600 text-white border-blue-600"
                    : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span className="hidden xl:inline">{label}</span>
              </button>
            ))}
          </div>

          {/* Exports */}
          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={!model}
              onClick={handleExportGlb}
              className="flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 disabled:opacity-40"
            >
              <Download className="h-3 w-3" /> GLB
            </button>
            <button
              type="button"
              disabled={!model}
              onClick={handleExportPng}
              className="px-2 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 disabled:opacity-40"
            >
              PNG
            </button>
            <button
              type="button"
              disabled={!model}
              onClick={() => model && exportRoomsCsv(model)}
              className="px-2 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 disabled:opacity-40"
            >
              CSV
            </button>
            <button
              type="button"
              disabled={!model}
              onClick={() => model && exportProjectJson(model)}
              className="px-2 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 disabled:opacity-40"
            >
              JSON
            </button>
            <button
              type="button"
              disabled={!model}
              onClick={() => model && exportProjectMarkdown(model)}
              className="px-2 py-1 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-slate-700 disabled:opacity-40"
            >
              MD
            </button>
          </div>
        </div>

        {/* 3D Controls Sub-bar */}
        {model && (viewTab === "3d" || viewTab === "split") && (
          <div className="bg-slate-50 border-b border-slate-200 px-3 py-1.5 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-1">
              <button
                type="button"
                onClick={() =>
                  setCameraMode((m) => (m === "perspective" ? "orthographic" : "perspective"))
                }
                className="px-2 py-0.5 rounded border border-slate-300 bg-white font-medium text-slate-700"
              >
                {cameraMode === "perspective" ? "Perspective" : "Ortho"}
              </button>
              {(["iso", "top", "front", "side"] as const).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => {
                    setCameraPreset(p);
                    setPresetVersion((v) => v + 1);
                  }}
                  className={`px-2 py-0.5 rounded border capitalize ${
                    cameraPreset === p
                      ? "bg-[#1e3a5f] text-white border-[#1e3a5f]"
                      : "bg-white text-slate-600 border-slate-200"
                  }`}
                >
                  {p}
                </button>
              ))}
              <button
                type="button"
                onClick={() => {
                  setCameraPreset("reset");
                  setPresetVersion((v) => v + 1);
                }}
                title="Reset Camera"
                className="p-1 rounded border border-slate-200 bg-white text-slate-600"
              >
                <RotateCcw className="h-3 w-3" />
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <label className="flex items-center gap-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showWalls}
                  onChange={(e) => setShowWalls(e.target.checked)}
                />
                Walls
              </label>
              <label className="flex items-center gap-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showCeiling}
                  onChange={(e) => setShowCeiling(e.target.checked)}
                />
                Ceiling
              </label>
              <label className="flex items-center gap-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showLabels}
                  onChange={(e) => setShowLabels(e.target.checked)}
                />
                Labels
              </label>
              <label className="flex items-center gap-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showMeasurements}
                  onChange={(e) => setShowMeasurements(e.target.checked)}
                />
                Dims
              </label>

              <div className="flex items-center gap-1 pl-2 border-l border-slate-300">
                <SlidersHorizontal className="h-3 w-3 text-slate-500" />
                <span className="text-[11px] text-slate-500">Cut</span>
                <input
                  type="range"
                  min={0.15}
                  max={1.0}
                  step={0.05}
                  value={sectionCutRatio}
                  onChange={(e) => setSectionCutRatio(parseFloat(e.target.value))}
                  className="w-16"
                />
              </div>

              <button
                type="button"
                onClick={() => setQuality((q) => (q === "high" ? "low" : "high"))}
                className="px-2 py-0.5 rounded border border-slate-300 bg-white text-[11px] font-medium"
              >
                Quality: {quality === "high" ? "High" : "Low"}
              </button>
            </div>
          </div>
        )}

        {/* Contextual calibration / perspective / status banners */}
        {tool === "calibrate" && (
          <div className="bg-blue-50 border-b border-blue-200 px-4 py-2 flex flex-wrap items-center gap-3 text-xs">
            <span className="font-semibold text-blue-900">
              2-Point Scale Calibration:
            </span>
            <span className="text-blue-800">
              {!calPoints.a
                ? "Click point 1 on a known wall or dimension."
                : !calPoints.b
                ? "Click point 2 to complete the reference line."
                : "Enter real distance between points:"}
            </span>
            {calPoints.a && calPoints.b && (
              <div className="flex items-center gap-1.5">
                <input
                  type="number"
                  step="0.1"
                  value={calDist}
                  onChange={(e) => setCalDist(e.target.value)}
                  className="w-20 rounded border border-blue-300 bg-white px-2 py-1 text-xs"
                />
                <select
                  value={calUnit}
                  onChange={(e) => setCalUnit(e.target.value as Unit)}
                  className="rounded border border-blue-300 bg-white px-2 py-1 text-xs"
                >
                  <option value="m">m</option>
                  <option value="cm">cm</option>
                  <option value="ft">ft</option>
                </select>
                <button
                  type="button"
                  onClick={applyTwoPointCalibration}
                  className="rounded bg-blue-600 text-white px-2.5 py-1 font-medium hover:bg-blue-700"
                >
                  Apply Scale
                </button>
              </div>
            )}
          </div>
        )}

        {tool === "eyedropper" && imageSource && (
          <div className="bg-cyan-50 border-b border-cyan-200 px-4 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-cyan-950">
            <div className="flex items-center gap-2">
              <span className="font-semibold">Eyedropper Segmentation:</span>
              <span>Click wall color(s) on the plan ({pickedColors.length} picked).</span>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <label className="flex items-center gap-1">
                Tolerance: {colorTol}
                <input
                  type="range"
                  min={8}
                  max={65}
                  value={colorTol}
                  onChange={(e) => {
                    const tol = parseInt(e.target.value, 10);
                    setColorTol(tol);
                    if (pickedColors.length > 0) {
                      runEyedropperSegmentation(pickedColors, tol, invertColorMask);
                    }
                  }}
                />
              </label>
              <label className="flex items-center gap-1 cursor-pointer">
                <input
                  type="checkbox"
                  checked={invertColorMask}
                  onChange={(e) => {
                    const inv = e.target.checked;
                    setInvertColorMask(inv);
                    if (pickedColors.length > 0) {
                      runEyedropperSegmentation(pickedColors, colorTol, inv);
                    }
                  }}
                />
                Invert
              </label>
              <button
                type="button"
                onClick={() => {
                  setPickedColors([]);
                  handleChangeStrategy("auto");
                }}
                className="rounded border border-cyan-300 bg-white px-2 py-0.5 font-medium"
              >
                Reset to Auto
              </button>
            </div>
          </div>
        )}

        {(tool === "mask-brush" || tool === "mask-eraser") && (
          <div className="bg-slate-100 border-b border-slate-200 px-4 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-medium text-slate-800">
              Mask Editor ({tool === "mask-brush" ? "Paint Walls" : "Erase Walls"}) — edits rebuild
              3D live
            </span>
            <div className="flex items-center gap-3">
              <label className="flex items-center gap-1">
                Size: {brushRadius}px
                <input
                  type="range"
                  min={2}
                  max={24}
                  value={brushRadius}
                  onChange={(e) => setBrushRadius(parseInt(e.target.value, 10))}
                />
              </label>
              <button
                type="button"
                disabled={maskUndoStack.length === 0}
                onClick={handleUndoMask}
                className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-0.5 disabled:opacity-40"
              >
                <Undo2 className="h-3 w-3" /> Undo
              </button>
              <button
                type="button"
                onClick={() => handleChangeStrategy("auto")}
                className="rounded border border-slate-300 bg-white px-2 py-0.5"
              >
                Reset to Auto
              </button>
            </div>
          </div>
        )}

        {tool === "perspective" && imageSource && (
          <div className="bg-indigo-50 border-b border-indigo-200 px-4 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-indigo-900">
              Drag the 4 corner handles onto the blueprint corners, then click Apply Rectification.
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  setApplyPerspective(true);
                  if (model) {
                    executePipeline(imageSource, {
                      name: model.name,
                      sampleSpec: activeSampleSpec,
                      rectify: true,
                      existingCalibration: model.calibration,
                    });
                  }
                  setTool("select");
                  setViewTab("split");
                }}
                className="rounded bg-indigo-600 text-white px-3 py-1 font-medium hover:bg-indigo-700"
              >
                Apply Rectification
              </button>
            </div>
          </div>
        )}

        {model && !model.calibration.pixelsPerMeter && tool !== "calibrate" && (
          <div className="bg-amber-50 border-b border-amber-200 px-4 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-900">
            <div className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" />
              <span>
                Measurements are currently <strong>uncalibrated (px)</strong>. 3D preview uses an
                approximate scale until calibrated.
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setTool("calibrate");
                  if (viewTab === "3d") setViewTab("2d");
                }}
                className="rounded bg-amber-600 text-white px-2.5 py-1 font-medium hover:bg-amber-700"
              >
                2-Point Calibrate
              </button>
              <div className="flex items-center gap-1">
                <input
                  type="number"
                  placeholder={`Total width (${displayUnit})`}
                  value={quickWidth}
                  onChange={(e) => setQuickWidth(e.target.value)}
                  className="w-32 rounded border border-amber-300 bg-white px-2 py-1 text-xs"
                />
                <button
                  type="button"
                  onClick={applyQuickTotalWidth}
                  className="rounded border border-amber-400 bg-white px-2 py-1 font-medium hover:bg-amber-100"
                >
                  Set Width
                </button>
              </div>
            </div>
          </div>
        )}

        {busyStage && (
          <div className="bg-blue-600 text-white px-4 py-2 flex items-center gap-2 text-xs font-medium">
            <Loader2 className="h-4 w-4 animate-spin" />
            {busyStage}
          </div>
        )}

        {errorMsg && (
          <div className="bg-red-50 border-b border-red-200 px-4 py-2 flex items-center justify-between gap-2 text-xs text-red-800">
            <span>{errorMsg}</span>
            <button
              type="button"
              onClick={() => setErrorMsg(null)}
              className="underline font-medium"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Main Viewport */}
        <div className="flex-1 p-3 min-h-[420px] flex flex-col">
          {!model && !imageSource ? (
            <div className="flex-1 rounded-2xl border-2 border-dashed border-slate-300 bg-white flex flex-col items-center justify-center p-8 text-center space-y-4">
              <div className="h-14 w-14 rounded-2xl bg-blue-50 text-[#1e3a5f] flex items-center justify-center">
                <Box className="h-7 w-7" />
              </div>
              <div className="space-y-1 max-w-md">
                <h2 className="text-lg font-bold text-slate-900">
                  Ready to Reconstruct a Blueprint
                </h2>
                <p className="text-sm text-slate-600">
                  Drop a PNG, JPG, or PDF floor plan in the left panel—or click{" "}
                  <strong>2-Bedroom Residential Plan</strong> to test the full OpenCV.js +
                  Three.js pipeline immediately.
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleSelectSample(SAMPLE_BLUEPRINTS[0])}
                className="rounded-xl bg-[#1e3a5f] hover:bg-[#162d4a] text-white font-semibold px-5 py-2.5 text-sm shadow-sm"
              >
                Load Sample Residential Plan
              </button>
            </div>
          ) : (
            <div
              className={`flex-1 grid gap-3 min-h-0 ${
                viewTab === "split" ? "grid-cols-1 xl:grid-cols-2" : "grid-cols-1"
              }`}
            >
              {(viewTab === "original" || viewTab === "2d" || viewTab === "split") && (
                <div className="min-h-[320px] h-full flex flex-col">
                  <div className="text-[11px] font-medium text-slate-500 mb-1 flex justify-between">
                    <span>
                      {viewTab === "original"
                        ? "Original Blueprint"
                        : "Processed 2D Plan (drag vertices, Shift+click wall to delete)"}
                    </span>
                    <span>Tool: {tool}</span>
                  </div>
                  <div className="flex-1 min-h-0">
                    <PlanCanvas2D
                      mode={viewTab === "original" ? "original" : "processed"}
                      imageSource={imageSource}
                      mask={mask}
                      model={model}
                      selectedRoomId={selectedRoomId}
                      onSelectRoom={setSelectedRoomId}
                      tool={tool}
                      calibrationPoints={calPoints}
                      onCalibrationPoint={handleCalibrationPoint}
                      perspectiveCorners={perspectiveCorners}
                      onPerspectiveCornersChange={setPerspectiveCorners}
                      onMoveWallVertex={handleMoveWallVertex}
                      onAddWall={handleAddWall}
                      onDeleteWall={handleDeleteWall}
                      onAddOpening={handleAddOpening}
                      onPickColor={handlePickColor}
                      onPaintMaskStroke={handlePaintMaskStroke}
                      brushRadius={brushRadius}
                      onRegisterPngExporter={(fn) => {
                        pngExporterRef.current = fn;
                      }}
                    />
                  </div>
                </div>
              )}

              {(viewTab === "3d" || viewTab === "split") && model && (
                <div className="min-h-[320px] h-full flex flex-col">
                  <div className="text-[11px] font-medium text-slate-500 mb-1 flex justify-between">
                    <span>Interactive 3D Building Model</span>
                    <span>
                      Wall height: {model.wallHeightM.toFixed(1)} m (
                      {model.wallHeightAssumed ? "assumed" : "user"})
                    </span>
                  </div>
                  <div className="flex-1 min-h-0 rounded-xl border border-slate-200 overflow-hidden">
                    <Viewer3D
                      model={model}
                      selectedRoomId={selectedRoomId}
                      onSelectRoom={setSelectedRoomId}
                      showWalls={showWalls}
                      showCeiling={showCeiling}
                      showLabels={showLabels}
                      showMeasurements={showMeasurements}
                      sectionCutRatio={sectionCutRatio}
                      cameraMode={cameraMode}
                      cameraPreset={cameraPreset}
                      presetVersion={presetVersion}
                      quality={quality}
                      onAutoQualityDowngrade={() => setQuality("low")}
                      onRegisterGlbExporter={(fn) => {
                        glbExporterRef.current = fn;
                      }}
                    />
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </section>

      <WorkspacePanelRight
        model={model}
        selectedRoomId={selectedRoomId}
        onSelectRoom={setSelectedRoomId}
        onUpdateRoom={handleUpdateRoom}
        onResizeRoom={handleResizeRoom}
        onApplyAiScale={handleApplyAiScale}
      />
    </div>
  );
}

export default function AppPage() {
  return (
    <Suspense
      fallback={
        <div className="flex-1 flex items-center justify-center text-sm text-slate-500">
          Loading Blueprint3D AI workspace…
        </div>
      }
    >
      <WorkspaceContent />
    </Suspense>
  );
}
