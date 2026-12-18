# Blueprint3D AI (`blueprint3d-ai`)

AI-powered 2D floor plan to interactive 3D conversion. Transform 2D architectural floor plans and blueprints (PNG, JPG, or PDF) into dimensionally honest, interactive 3D building models directly in the browser.

## Core Architecture (Hybrid Geometry + AI Meaning)

Blueprint3D AI strictly separates **geometric extraction** from **semantic understanding**:
- **Geometry (Browser-Side CV / ML):** Walls, enclosed room polygons, areas (Shoelace formula), oriented bounding box dimensions, perimeters, and door/window openings are computed deterministically from OpenCV.js (`@techstark/opencv-js`) or our CPU-trained U-Net (`onnxruntime-web`).
- **Meaning (Opt-in Gemini Vision):** When enabled, a downscaled JPEG (longest side 1400 px, < 3 MB) is sent via `/api/analyze` to Google Gemini Vision to read room labels, dimension callouts, and opening hints—merged onto CV polygons by point-in-polygon without letting the LLM fabricate wall geometry.
- **Honest Measurements:** Every displayed number carries an explicit source tag (`calibrated by user`, `read from plan text by AI`, `estimated`, or `unknown`).

## Technologies
- **Frontend & Server:** Next.js (App Router), React 19, TypeScript, Tailwind CSS, Lucide Icons
- **3D Engine:** Three.js, `@react-three/fiber`, `@react-three/drei`, `@react-three/postprocessing` (N8AO + SMAA), `GLTFExporter`
- **Computer Vision & ML:** `@techstark/opencv-js`, `onnxruntime-web` (WASM, single-threaded), `pdfjs-dist`, PyTorch (CPU U-Net training)
- **Validation & Testing:** Zod, Vitest

## Installation & Running Locally

```powershell
npm.cmd install
npm.cmd test
npm.cmd run build
npm.cmd run start
```
Open `http://localhost:3000`.

## Configuring the Gemini API Key (Optional)
1. Obtain a key from Google AI Studio (`aistudio.google.com`).
2. Create `.env.local` in the project root (already in `.gitignore`):
   ```env
   GEMINI_API_KEY=your_api_key_here
   GEMINI_MODEL=gemini-3.8-flash
   ```
3. Without `GEMINI_API_KEY`, the application runs fully in classical OpenCV / U-Net mode and clearly labels AI analysis as unavailable.

## Workflow
1. **Input:** Drop a PNG/JPG/PDF floor plan, paste from clipboard (`Ctrl+V`), capture via camera, or pick one of 6 programmatic samples.
2. **Prepare & Segment:** Downscales longest side <= 1024 px, optionally applies 4-corner perspective rectification, and automatically scores Otsu, Adaptive, and Dark-line strategies (or switches to Eyedropper Lab color picking, Mask Brush/Eraser, or U-Net ONNX).
3. **Polygonize & Calibrate:** `RETR_CCOMP` extracts outer wall contours and inner room holes with orthogonal axis snapping. Calibrate scale via 2-point reference, total building width, or AI-read dimension confirmation.
4. **Edit & Export:** Rename rooms, override room dimensions, drag wall vertices, add walls/doors/windows, switch floor textures (`wood`, `tile`, `carpet`, `concrete`), inspect in 2D/3D/Split view with section cuts, and export `.glb`, 2D `.png`, `.csv`, `.json`, and `.md`.

## Retraining & Evaluating the U-Net (CPU)
```powershell
ml\venv\Scripts\python.exe ml\synth.py --train 1500 --val 300 --test 400
ml\venv\Scripts\python.exe ml\train.py --epochs 16 --max-minutes 20
ml\venv\Scripts\python.exe ml\export_onnx.py
ml\venv\Scripts\python.exe ml\evaluate.py
```

## Deploying to Vercel
See [DEPLOY.md](./DEPLOY.md) for Vercel CLI and GitHub integration instructions.
