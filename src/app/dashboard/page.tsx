"use client";

import React, { useEffect, useState } from "react";
import { BarChart3, Clock, AlertCircle, CheckCircle2 } from "lucide-react";
import type { StageTiming } from "@/types/blueprint";

interface MethodMetrics {
  iou: number;
  f1: number;
  precision: number;
  recall: number;
  roomCountAccuracy: number;
  areaMapePct: number;
  meanMsCpu: number;
}

interface EvaluationResults {
  datasetNote: string;
  testSize: number;
  seeds: Record<string, number>;
  epochsTrained?: number;
  trainingMinutes?: number;
  unetStatus: string;
  baseline: MethodMetrics;
  unet?: MethodMetrics | null;
  failures?: Array<{
    method: string;
    caseIndex: number;
    iou: number;
    imagePath: string;
  }>;
}

export default function DashboardPage() {
  const [results, setResults] = useState<EvaluationResults | null>(null);
  const [latestTimings, setLatestTimings] = useState<StageTiming[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/results.json")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data) setResults(data);
      })
      .catch(() => {})
      .finally(() => setLoading(false));

    try {
      const raw = localStorage.getItem("blueprint3d_latest_timings");
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) setLatestTimings(parsed);
      }
    } catch {
      // ignore
    }
  }, []);

  return (
    <div className="max-w-6xl mx-auto w-full px-4 sm:px-6 py-8 space-y-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900">
            Model Evaluation &amp; Pipeline Telemetry
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Quantitative benchmark of OpenCV baseline vs. CPU-trained U-Net (evaluated on held-out synthetic floor plans).
          </p>
        </div>
        <div className="inline-flex items-center gap-2 rounded-full bg-amber-50 border border-amber-200 px-3 py-1 text-xs font-medium text-amber-800">
          <AlertCircle className="h-3.5 w-3.5" />
          Evaluation uses synthetic plans, not CubiCasa5k real scans
        </div>
      </div>

      {/* Live browser timing */}
      <section className="rounded-2xl bg-white border border-slate-200 p-6 shadow-sm space-y-4">
        <div className="flex items-center gap-2 text-[#1e3a5f] font-semibold">
          <Clock className="h-5 w-5" />
          <h2>Latest Browser Run Timing</h2>
        </div>

        {latestTimings.length === 0 ? (
          <p className="text-sm text-slate-500">
            No workspace run recorded in this browser yet. Open the Workspace and process a sample or uploaded blueprint to see per-stage timing here.
          </p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {latestTimings.map((t) => (
              <div
                key={t.stage}
                className="rounded-xl border border-slate-200 bg-slate-50 p-4"
              >
                <div className="text-xs font-medium text-slate-500">{t.stage}</div>
                <div className="text-2xl font-bold text-slate-900 mt-1">
                  {t.ms.toFixed(1)} ms
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Benchmark results */}
      <section className="rounded-2xl bg-white border border-slate-200 p-6 shadow-sm space-y-5">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div className="flex items-center gap-2 text-[#1e3a5f] font-semibold">
            <BarChart3 className="h-5 w-5" />
            <h2>Held-Out Synthetic Test Split Benchmark</h2>
          </div>
          {results && (
            <span className="text-xs text-slate-500">
              {results.datasetNote} • {results.unetStatus}
            </span>
          )}
        </div>

        {loading ? (
          <p className="text-sm text-slate-500">Loading evaluation metrics…</p>
        ) : !results ? (
          <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-sm text-slate-600">
            <strong>results.json not generated yet.</strong> Quantitative metrics and failure gallery
            will appear here once the U-Net training &amp; evaluation pipeline (`ml/evaluate.py`)
            runs in Phase D/E.
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              <MetricCard
                label="Baseline Wall IoU"
                value={(results.baseline.iou * 100).toFixed(1) + "%"}
                sub={`F1 ${(results.baseline.f1 * 100).toFixed(1)}%`}
              />
              <MetricCard
                label="U-Net Wall IoU"
                value={results.unet ? (results.unet.iou * 100).toFixed(1) + "%" : "N/A"}
                sub={results.unet ? `F1 ${(results.unet.f1 * 100).toFixed(1)}%` : results.unetStatus}
                highlight
              />
              <MetricCard
                label="Room Count Acc."
                value={
                  results.unet
                    ? (results.unet.roomCountAccuracy * 100).toFixed(1) + "%"
                    : (results.baseline.roomCountAccuracy * 100).toFixed(1) + "%"
                }
                sub={`Baseline ${(results.baseline.roomCountAccuracy * 100).toFixed(1)}%`}
              />
              <MetricCard
                label="Area MAPE"
                value={
                  results.unet
                    ? results.unet.areaMapePct.toFixed(1) + "%"
                    : results.baseline.areaMapePct.toFixed(1) + "%"
                }
                sub={`Baseline ${results.baseline.areaMapePct.toFixed(1)}%`}
              />
            </div>

            {/* Comparison bars */}
            <div className="space-y-3 pt-2">
              {(
                [
                  ["IoU", results.baseline.iou, results.unet?.iou],
                  ["F1 Score", results.baseline.f1, results.unet?.f1],
                  ["Precision", results.baseline.precision, results.unet?.precision],
                  ["Recall", results.baseline.recall, results.unet?.recall],
                  ["Room Accuracy", results.baseline.roomCountAccuracy, results.unet?.roomCountAccuracy],
                ] as Array<[string, number, number | undefined]>
              ).map(([name, baseVal, unetVal]) => (
                <div key={name} className="space-y-1">
                  <div className="flex justify-between text-xs font-medium text-slate-700">
                    <span>{name}</span>
                    <span>
                      Baseline: {(baseVal * 100).toFixed(1)}%
                      {unetVal !== undefined ? ` | U-Net: ${(unetVal * 100).toFixed(1)}%` : ""}
                    </span>
                  </div>
                  <div className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden flex flex-col gap-0.5">
                    <div
                      className="h-full bg-slate-500 rounded-full"
                      style={{ width: `${Math.min(100, baseVal * 100)}%` }}
                    />
                  </div>
                  {unetVal !== undefined && (
                    <div className="h-2.5 w-full rounded-full bg-blue-50 overflow-hidden">
                      <div
                        className="h-full bg-blue-600 rounded-full"
                        style={{ width: `${Math.min(100, unetVal * 100)}%` }}
                      />
                    </div>
                  )}
                </div>
              ))}
            </div>

            {results.failures && results.failures.length > 0 && (
              <div className="pt-4 space-y-3">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-800">
                  <CheckCircle2 className="h-4 w-4 text-slate-500" />
                  Worst Failure Cases (Input | Ground Truth | Baseline | U-Net)
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {results.failures.map((f, idx) => (
                    <div
                      key={idx}
                      className="rounded-xl border border-slate-200 overflow-hidden bg-slate-50"
                    >
                      <div className="px-3 py-1.5 text-xs font-medium text-slate-700 border-b border-slate-200 flex justify-between">
                        <span>
                          {f.method} worst #{f.caseIndex + 1}
                        </span>
                        <span>IoU: {(f.iou * 100).toFixed(1)}%</span>
                      </div>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={f.imagePath} alt={`Failure ${idx}`} className="w-full h-auto" />
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </section>
    </div>
  );
}

function MetricCard({
  label,
  value,
  sub,
  highlight = false,
}: {
  label: string;
  value: string;
  sub: string;
  highlight?: boolean;
}) {
  return (
    <div
      className={`rounded-xl border p-4 ${
        highlight ? "border-blue-200 bg-blue-50/50" : "border-slate-200 bg-slate-50"
      }`}
    >
      <div className="text-xs font-medium text-slate-500">{label}</div>
      <div className="text-2xl font-bold text-slate-900 mt-1">{value}</div>
      <div className="text-[11px] text-slate-500 mt-0.5">{sub}</div>
    </div>
  );
}
