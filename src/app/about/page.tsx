import { Cpu, Eye, Layers, Lock, AlertTriangle, ArrowRight } from "lucide-react";

const STAGES = [
  {
    step: "1. Prepare",
    detail: "Resize longest side <= 1024 px, optional 4-corner perspective warp, grayscale + Gaussian blur.",
  },
  {
    step: "2. Segment Walls",
    detail: "AUTO chooses best of Otsu, Adaptive, or Dark-line threshold (or Eyedropper / ONNX U-Net).",
  },
  {
    step: "3. Polygonize",
    detail: "RETR_CCOMP hierarchy extracts outer walls & inner room holes, approxPolyDP + orthogonal axis snapping.",
  },
  {
    step: "4. Optional AI Meaning",
    detail: "Opt-in Gemini Vision reads room labels, dimension text, & openings, merged by point-in-polygon.",
  },
  {
    step: "5. Calibrate & 3D",
    detail: "Two-point scale calibration + Shape/ExtrudeGeometry walls with door/window cutouts & floor textures.",
  },
];

export default function AboutPage() {
  return (
    <div className="max-w-5xl mx-auto w-full px-4 sm:px-6 py-10 space-y-8">
      <div className="space-y-2">
        <h1 className="text-2xl sm:text-3xl font-bold text-slate-900">
          Architecture, Pipeline &amp; Ethics
        </h1>
        <p className="text-slate-600 text-sm sm:text-base">
          How Blueprint3D AI separates geometric measurement from semantic understanding.
        </p>
      </div>

      {/* Pipeline diagram */}
      <section className="rounded-2xl bg-white border border-slate-200 p-6 shadow-sm space-y-4">
        <div className="flex items-center gap-2 text-[#1e3a5f] font-semibold">
          <Layers className="h-5 w-5" />
          <h2>Hybrid Reconstruction Pipeline</h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
          {STAGES.map((st, idx) => (
            <div
              key={st.step}
              className="relative rounded-xl border border-slate-200 bg-slate-50 p-4 flex flex-col gap-1.5"
            >
              <div className="text-xs font-bold text-blue-600 uppercase tracking-wide">
                {st.step}
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">{st.detail}</p>
              {idx < STAGES.length - 1 && (
                <ArrowRight className="hidden md:block absolute -right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400 bg-white rounded-full" />
              )}
            </div>
          ))}
        </div>
      </section>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <section className="rounded-2xl bg-white border border-slate-200 p-6 shadow-sm space-y-3">
          <div className="flex items-center gap-2 text-[#1e3a5f] font-semibold">
            <Cpu className="h-5 w-5" />
            <h2>Strict Separation of Responsibilities</h2>
          </div>
          <p className="text-sm text-slate-600 leading-relaxed">
            Large language models are never allowed to invent wall coordinates or room areas.
            All geometry comes deterministically from OpenCV.js contours or the trained U-Net
            segmentation mask, while Gemini Vision (when enabled) supplies semantic labels and
            annotation text.
          </p>
          <p className="text-sm text-slate-600 leading-relaxed">
            Every displayed number carries a source tag:{" "}
            <span className="font-medium text-slate-800">calibrated by user</span>,{" "}
            <span className="font-medium text-slate-800">read from plan text by AI</span>,{" "}
            <span className="font-medium text-slate-800">estimated</span>, or{" "}
            <span className="font-medium text-slate-800">unknown</span>.
          </p>
        </section>

        <section className="rounded-2xl bg-white border border-slate-200 p-6 shadow-sm space-y-3">
          <div className="flex items-center gap-2 text-emerald-700 font-semibold">
            <Lock className="h-5 w-5" />
            <h2>Privacy &amp; Data Handling</h2>
          </div>
          <p className="text-sm text-slate-600 leading-relaxed">
            Blueprints and PDFs are decoded and processed locally inside your browser using
            WebAssembly (OpenCV.js, PDF.js, and ONNX Runtime Web). Recent projects are saved
            only in your browser&apos;s <code className="text-xs bg-slate-100 px-1 py-0.5 rounded">localStorage</code>.
          </p>
          <p className="text-sm text-slate-600 leading-relaxed">
            Only when you explicitly toggle <strong>Use AI analysis</strong> is a downscaled
            JPEG (longest side 1400 px, under 3 MB) sent through the server route to Google
            Gemini.
          </p>
        </section>

        <section className="rounded-2xl bg-white border border-slate-200 p-6 shadow-sm space-y-3 md:col-span-2">
          <div className="flex items-center gap-2 text-amber-600 font-semibold">
            <AlertTriangle className="h-5 w-5" />
            <h2>Known Limitations</h2>
          </div>
          <ul className="list-disc pl-5 text-sm text-slate-600 space-y-1.5">
            <li>
              Works best on clean, high-contrast 2D architectural floor plans. Heavy clutter,
              hand sketches, or low-resolution scans may require manual mask cleanup or wall editing.
            </li>
            <li>
              Absolute metric dimensions depend on user calibration or legible dimension callouts;
              default ceiling height (2.7 m) is explicitly tagged as an assumption.
            </li>
            <li>
              Single-floor extrusion only; multi-story stairs and structural load calculations are
              not supported. Do not use outputs for legal permitting or structural engineering.
            </li>
          </ul>
          <div className="flex items-center gap-2 pt-1 text-xs text-slate-500">
            <Eye className="h-3.5 w-3.5" />
            Synthetic U-Net benchmark metrics are clearly marked as synthetic on the Evaluation page.
          </div>
        </section>
      </div>
    </div>
  );
}
