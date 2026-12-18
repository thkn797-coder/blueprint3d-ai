# Blueprint3D AI — Engineering & Evaluation Report

## 1. System Overview & Core Principles

**Blueprint3D AI** converts 2D architectural floor plans and blueprints (`PNG`, `JPG`, `WEBP`, `PDF`) into interactive, dimensionally honest 3D building models entirely inside the browser.

### Strict Separation of Geometry and Semantics
- **Geometry (Deterministic CV / ML in Browser):** Wall masks, outer/inner room contours (`RETR_CCOMP`), polygon simplification (`approxPolyDP`), orthogonal axis snapping, Shoelace areas, oriented bounding box dimensions, perimeters, and gap-based openings are extracted deterministically using OpenCV.js (`@techstark/opencv-js`) or the CPU-trained U-Net (`onnxruntime-web`).
- **Semantics (Opt-In Gemini Vision):** When explicitly enabled by the user and configured with `GEMINI_API_KEY`, `/api/analyze` sends a downscaled JPEG (longest side 1400 px) to Google Gemini Vision to read room labels, printed dimension callouts, and opening hints. Results are validated with Zod (`AiAnalysisSchema`) and merged onto CV polygons via point-in-polygon—preventing the LLM from fabricating wall geometry.
- **Measurement Provenance:** Every displayed dimension and label carries an explicit source tag (`calibrated by user`, `read from plan text by AI`, `estimated`, or `unknown`). Uncalibrated plans never fabricate metric areas or lengths.

---

## 2. Pipeline Architecture

1. **Prepare (`src/pipeline/prepare.ts`, `src/pipeline/pdfLoader.ts`):**
   - Decodes images or multi-page PDFs (via `pdfjs-dist`), downscales longest side `<= 1024 px`, supports optional 4-corner perspective rectification, and computes grayscale + Gaussian-blurred buffers.
2. **Segment (`src/pipeline/segment.ts`, `src/pipeline/unetRunner.ts`):**
   - **AUTO heuristic:** Evaluates Otsu inverse thresholding, Adaptive Gaussian thresholding, and Dark-Line HSV thresholding, scoring foreground wall ratio (`3%–40%`) and enclosed room count.
   - **Interactive Lab Tools:** Multi-pick Lab Eyedropper color segmentation (with tolerance & invert) and Brush/Eraser Mask Editor (with undo/reset).
   - **Trained U-Net (ONNX):** Runs `public/models/unet_walls.onnx` in-browser via single-threaded `onnxruntime-web` WASM at `256×256`, thresholding sigmoid logits at `0.5` and resizing back to plan resolution.
3. **Polygonize & Calibrate (`src/pipeline/polygonize.ts`, `src/lib/geometry.ts`, `src/lib/units.ts`):**
   - Extracts room holes and outer wall contours with `RETR_CCOMP`, snaps near-orthogonal edges, detects door/window gaps along walls, and supports 2-point reference calibration, total building width calibration, or AI scale confirmation (warning when scale disagreement exceeds `15%`).
4. **3D Reconstruction & Export (`src/components/Viewer3D.tsx`, `src/lib/export.ts`):**
   - Extrudes walls with cut door/window openings and glass panes, renders procedural floor materials (`wood`, `tile`, `carpet`, `concrete`), WebGL sprite room labels, section-cut slider, perspective/orthographic presets, High/Low quality auto-fallback, and exports `.glb`, 2D `.png`, `.csv`, `.json`, and `.md`.

---

## 3. CPU U-Net Dataset, Training & Export

### Synthetic Dataset (`ml/synth.py`)
Because no real annotated dataset (such as CubiCasa5k) is bundled, a seeded synthetic generator created isolated splits at `256×256` (rendered at `512×512` and downscaled with `INTER_AREA`):
- **Splits & Seeds:** `1,500` train (`seed=42`), `300` validation (`seed=1042`), `400` held-out test (`seed=2042`).
- **Variations:** Light-paper floor plans and navy-blue blueprint style (`~14%`), varying wall thickness (`6–13 px` at `512`), room tints/tile hatching, door gaps with swing arcs, double-line windows, furniture boxes and room/dimension text rendered **only** in input images (never in target wall masks), plus `±3°` rotation, perspective jitter, Gaussian blur, sensor noise, and JPEG compression.

### Model & Training (`ml/model.py`, `ml/train.py`)
- **Architecture:** `WallUNet` (`16-32-64-128-256` channels, `1,963,809` parameters).
- **Loss & Optimizer:** `0.5 * BCEWithLogitsLoss + 0.5 * SoftDiceLoss`, Adam (`lr=1e-3`), CosineAnnealingLR, batch size `16`, `8` CPU threads.
- **Training Log (`ml/train_log.csv`):**
  - Epoch 1: `val_iou = 0.9416` (`7.15 min`)
  - Epoch 2: `train_loss = 0.27182`, `val_loss = 0.20969`, `val_iou = 0.97992` (`14.76 min` cumulative)
  - Epoch 3: `train_loss = 0.19034`, `val_loss = 0.17072`, `val_iou = 0.98100` (`22.66 min` cumulative)

### ONNX Export (`ml/export_onnx.py`)
- Exported `ml/checkpoints/best_unet.pt` to `public/models/unet_walls.onnx` (`7.49 MB`, single self-contained file, opset 17).
- Numerical parity verified against PyTorch with `onnxruntime`: max absolute logit difference = `0.000007`.

---

## 4. Quantitative Benchmark (`public/results.json`)

> **Disclosure:** All benchmark metrics below are measured on the **400-image held-out synthetic test split** (`seed=2042`, `256×256`), not real-world scanned blueprints.

| Metric | Classical OpenCV Baseline (AUTO) | CPU-Trained U-Net (ONNX) |
| --- | ---: | ---: |
| **Wall Pixel IoU** | `77.43%` (`0.7743`) | **`98.04%`** (`0.9804`) |
| **F1 Score** | `86.54%` (`0.8654`) | **`99.00%`** (`0.9900`) |
| **Precision** | `80.38%` (`0.8038`) | **`98.30%`** (`0.9830`) |
| **Recall** | `95.80%` (`0.9580`) | **`99.73%`** (`0.9973`) |
| **Room Count Accuracy** | `14.25%` (`0.1425`) | **`20.75%`** (`0.2075`) |
| **Room Area MAPE** | `19.55%` | **`12.80%`** |
| **Mean CPU Latency (Python)** | `1.89 ms` | `94.88 ms` |

### Key Findings & Failure Analysis
1. **Even-Kernel `MORPH_OPEN` Shift Bug Fixed:** During evaluation, an initial run scored U-Net at `0.7053` IoU and Baseline at `0.5954` IoU because `cv2.morphologyEx(..., cv2.MORPH_OPEN, (2, 2))` shifts binary masks by `(+1, +1)` px in OpenCV, misaligning thin `3–4 px` walls at `256×256`. Removing the `2×2` open from `cleanBinaryMask` / `clean_binary_mask` (`src/pipeline/segment.ts`, `ml/evaluate.py`) and using raw thresholded logits for U-Net restored true alignment (`0.9804` U-Net IoU, `0.7743` Baseline IoU).
2. **Classical Baseline Worst Failures (`public/failures/baseline_worst_1..5.png`, IoU `0.0822–0.1147`):** Driven by low-contrast tinted/hatched plans and navy blueprints where global/adaptive thresholds latch onto interior textures or fail to isolate thin light walls.
3. **U-Net Worst Failures (`public/failures/unet_worst_1..5.png`, IoU `0.8757–0.8825`):** Even the lowest-scoring U-Net cases retain `~88%` IoU, mostly showing minor boundary softening on heavily JPEG-compressed or perspective-warped thin walls.
4. **Room Count Accuracy Gap at `256×256`:** `ml/evaluate.py` estimates room counts via a fixed `19×19` `MORPH_CLOSE` to bridge door gaps; wider door openings or closely adjacent partitions can remain unclosed or merge at `256×256`, keeping automated synthetic room-count accuracy at `20.75%` even when pixel wall IoU is `98.04%`. In the full interactive web pipeline (`~1024 px` with polygonization), Sample 1 ("2-Bedroom Residential Plan") reconstructs all `7/7` rooms (`90.2 m²` under U-Net ONNX vs. `90.3 m²` under `auto (adaptive)`).

---

## 5. Verification Summary

- **Unit Tests (`npm.cmd test` / Vitest):** `10/10` tests passing (`src/lib/__tests__/core.test.ts` covering Shoelace geometry, axis snapping, point-in-polygon, unit calibration, Zod validation, and AI merge/scale disagreement checks).
- **Production Build (`npm.cmd run build` / `next build --webpack`):** Compiled with `0` TypeScript errors across `/`, `/app`, `/dashboard`, `/about`, and `/api/analyze`.
- **Live Browser QA (`http://localhost:3000`):**
  - `/dashboard`: Verified `results.json` telemetry, comparison bars, and all `10` failure-gallery images (`HTTP 200`, `0` console errors).
  - `/app` (U-Net ONNX): Verified `onnxruntime-web` WASM and `/models/unet_walls.onnx` (`HTTP 200`) execution on Sample 1 under `Trained U-Net (ONNX)`, reconstructing `7` rooms (`12.9 m × 8.8 m`, `90.2 m²`) and rendering both 2D and 3D canvases with `0` console errors.
  - `/app` (Real PNG Upload, OpenCV, Calibration, 3D Controls & AI Fallback): Uploaded a synthetic `800×600` PNG floor plan (`3` rooms with `60–70 px` doorway gaps), fixed doorway-gap bridging in `src/pipeline/polygonize.ts` (`maxGapPx` up to `80 px` and bridged room-enclosure pass when gaps enclose additional rooms), verified all `3` enclosed rooms (`84.1 m²` after `12 m` total-width calibration, `calibrated by user` provenance), unit conversion (`m`/`ft`), room rename/material edit, 3D camera/ortho/ceiling/section-cut/quality controls, and `/api/analyze` `HTTP 503` fallback (`0` console errors).
- **Production Deployment (Vercel):**
  - Deployed to `https://blueprint3d-ai.vercel.app` (project `tehreem-khan/blueprint3d-ai`, `READY`).
  - Verified `HTTP 200` on `/`, `/app`, `/dashboard`, `/about`, `/models/unet_walls.onnx`, and `/results.json` via `vercel curl` (project uses Vercel Authentication deployment protection by default).

---

## 6. Known Limitations

- **Synthetic Evaluation Only:** Benchmark figures reflect synthetic floor plans (`ml/synth.py`), not real architectural scans such as CubiCasa5k.
- **Single-Floor Extrusion & Default Ceiling Height:** Multi-story stairs and structural/permitting calculations are out of scope; default wall height (`2.7 m`) is explicitly tagged as estimated unless edited by the user.
- **Optional AI Key:** `.env.local` has no `GEMINI_API_KEY` locally, so `/api/analyze` cleanly reports `HTTP 503` while CV and U-Net modes operate fully offline in the browser.
