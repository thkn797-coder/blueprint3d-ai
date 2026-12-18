import Link from "next/link";
import {
  ArrowRight,
  Cpu,
  Ruler,
  ShieldCheck,
  Sparkles,
  Upload,
  Play,
} from "lucide-react";
import SamplePreview3D from "@/components/SamplePreview3D";

export default function HomePage() {
  return (
    <div className="flex-1 bg-[#f4f6f9]">
      {/* Hero section */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 pt-10 pb-12 lg:pt-14 lg:pb-16">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
          <div className="lg:col-span-6 space-y-6">
            <div className="inline-flex items-center gap-2 rounded-full bg-blue-50 border border-blue-200 px-3 py-1 text-xs font-semibold text-[#1e3a5f]">
              <Cpu className="h-3.5 w-3.5 text-blue-600" />
              OpenCV.js Geometry + Optional Gemini Vision &amp; ONNX U-Net
            </div>

            <h1 className="text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight text-slate-900 leading-[1.12]">
              Transform 2D Blueprints into Interactive 3D Spaces.
            </h1>

            <p className="text-base sm:text-lg text-slate-600 leading-relaxed max-w-xl">
              Upload any PNG, JPG, or PDF floor plan to extract vector walls, enclosed rooms,
              doors, and windows right in your browser. Every measurement is grounded in real
              geometry and tagged with its exact source.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Link
                href="/app?action=upload"
                className="inline-flex items-center gap-2 rounded-xl bg-[#1e3a5f] hover:bg-[#162d4a] text-white font-semibold px-5 py-3 text-sm shadow-sm transition-colors"
              >
                <Upload className="h-4 w-4" />
                Upload Blueprint
              </Link>

              <Link
                href="/app?sample=residential-2bed"
                className="inline-flex items-center gap-2 rounded-xl bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 font-semibold px-5 py-3 text-sm shadow-sm transition-colors"
              >
                <Play className="h-4 w-4 text-blue-600" />
                Try Sample Blueprint
              </Link>

              <Link
                href="/dashboard"
                className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-[#1e3a5f] px-2 py-2"
              >
                View Evaluation
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </div>

          <div className="lg:col-span-6">
            <SamplePreview3D />
          </div>
        </div>
      </section>

      {/* Feature highlights */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 pb-16">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          <div className="rounded-2xl bg-white border border-slate-200 p-6 shadow-sm space-y-2.5">
            <div className="h-10 w-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center">
              <Ruler className="h-5 w-5" />
            </div>
            <h2 className="font-semibold text-slate-900">Honest Geometry &amp; Scale</h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              Walls and rooms come from computer vision contours (Shoelace area, oriented
              bounding boxes). Every number shows its source tag—never fabricated by an LLM.
            </p>
          </div>

          <div className="rounded-2xl bg-white border border-slate-200 p-6 shadow-sm space-y-2.5">
            <div className="h-10 w-10 rounded-xl bg-slate-100 text-[#1e3a5f] flex items-center justify-center">
              <Sparkles className="h-5 w-5" />
            </div>
            <h2 className="font-semibold text-slate-900">Hybrid AI Semantics</h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              Opt-in Gemini Vision reads room names, dimension text, and openings, merged onto
              CV polygons. Works seamlessly offline in classical mode without a key.
            </p>
          </div>

          <div className="rounded-2xl bg-white border border-slate-200 p-6 shadow-sm space-y-2.5">
            <div className="h-10 w-10 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <h2 className="font-semibold text-slate-900">Local-First &amp; Export Ready</h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              Images stay on your device unless you enable AI analysis. Edit walls or room sizes
              live and export GLB 3D models, processed PNGs, CSV tables, and reports.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
