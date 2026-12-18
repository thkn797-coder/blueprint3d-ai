# Blueprint3D AI — Project Status

Last updated: 2026-12-18 16:30

## Summary
All phases (A, A2, B, D, E, F) and the end-to-end verification + Vercel deployment checklist (items 1–8) are complete and verified.

## Completed
- **Phase A (Core App)**:
  - Pages: `/` (with live 3D sample preview), `/app` (full workspace), `/dashboard` (evaluation telemetry), `/about` (pipeline diagram, privacy & ethics).
  - OpenCV.js CV pipeline (`src/pipeline/`): `prepareImage`, `segmentWalls` (AUTO heuristic choosing among Otsu, Adaptive, Dark-line), `polygonizeMask` (`RETR_CCOMP` + `approxPolyDP` + orthogonal axis snapping + collinear doorway-gap detection and room-enclosure bridging), `pdfLoader` (`pdfjs-dist`), `unetRunner` (`onnxruntime-web`).
  - 6 programmatic sample blueprints (`src/lib/samples.ts`) with known dimensions.
  - Interactive 3D R3F Viewer (`src/components/Viewer3D.tsx`): extruded walls with cut door/window openings, glass panes, procedural floor textures (wood/tile/carpet/concrete), ceiling toggle, section-cut slider, perspective/ortho cameras, presets, High/Low quality auto-fallback, WebGL sprite labels, GLB export.
  - Manual correction UI: room rename/material/dimension override, wall vertex drag, add/delete walls, add doors/windows, 2-pt & total-width calibration, perspective corner rectification, `localStorage` recents, CSV/JSON/MD/PNG/GLB exports.
- **Phase A2 (AI Analysis & Any-Plan Tools)**:
  - `src/app/api/analyze/route.ts` + `src/lib/analysis/geminiProvider.ts` + `schema.ts` + `merge.ts` + `client.ts`: server-side only `GEMINI_API_KEY` (audited, zero `NEXT_PUBLIC_` exposure), downscaled JPEG (1400 px), SHA-256 client cache, Zod validation with 1 retry, IP rate limit + daily cap, point-in-polygon label matching, wall-snapped opening hints, scale suggestion with >15% disagreement warning.
  - Eyedropper Lab color segmentation (multi-pick, tolerance, invert) + Mask Editor (brush, eraser, undo, reset to auto).
- **Phase B (Tests & Browser QA)**:
  - Vitest: `10/10` unit tests passing (`src/lib/__tests__/core.test.ts`).
  - Production build (`next build --webpack`): passing with `0` TypeScript errors after the final `polygonize.ts` edit.
  - Verified in headless browser (`http://localhost:3000`):
    - Blueprint image upload (`sample_upload_plan.png`, `800×600` PNG with `60–70 px` doorway gaps): detected all `3` enclosed rooms (`32` walls, `6` openings), calibrated `12 m` width (`50.7 px/m`, `84.1 m²`, `calibrated by user`), converted `m` ↔ `ft`, edited room name/floor material, `0` console errors.
    - OpenCV strategies (`auto`, `otsu`, `adaptive`, `darkline`) + 3D viewer controls (`Perspective`/`Ortho`, `top`/`front`/`iso`, `Ceiling`, `Cut` slider, `Quality: High`/`Low`).
    - `/api/analyze` fallback (`HTTP 503` clean banner without breaking UI).
- **Phase D (CPU U-Net Training & ONNX Export)**:
  - `ml/venv`, `ml/model.py`, `ml/synth.py`, `ml/train.py` (with `--resume`), `ml/export_onnx.py`, `ml/evaluate.py`.
  - Synthetic dataset (`ml/data/`): `1500` train, `300` val, `400` test pairs at `256×256`.
  - Trained `WallUNet` (`1,963,809` params) for 3 epochs (`22.66` min CPU total; best `val_iou = 0.9810`), saving `ml/checkpoints/best_unet.pt`, `ml/train_log.csv`, `ml/train_curve.png`.
  - Exported `public/models/unet_walls.onnx` (`7.49 MB`, max abs diff `0.000007` vs. PyTorch).
- **Phase E (Evaluation & Live U-Net Browser Verification)**:
  - Fixed `2×2` `MORPH_OPEN` `(+1, +1)` px coordinate-shift bug in `src/pipeline/segment.ts` and `ml/evaluate.py`.
  - Evaluated on 400 held-out synthetic images (`public/results.json`, `public/failures/`):
    - Baseline (AUTO): IoU `0.7743`, F1 `0.8654`, Precision `0.8038`, Recall `0.9580`, Room Count Acc `0.1425`, Area MAPE `19.55%`, Mean CPU `1.89 ms`.
    - U-Net (ONNX): IoU `0.9804`, F1 `0.9900`, Precision `0.9830`, Recall `0.9973`, Room Count Acc `0.2075`, Area MAPE `12.80%`, Mean CPU `94.88 ms`.
  - Live browser QA on `/dashboard` (all metrics & 10 failure images `HTTP 200`) and `/app` (`Trained U-Net (ONNX)` loaded WASM + `unet_walls.onnx`, reconstructed `7` rooms, `90.2 m²`, `0` console errors).
- **Phase F (Documentation & Vercel Production Deploy)**:
  - Completed `README.md`, `DEPLOY.md`, `REPORT.md`, `.vercelignore`.
  - Deployed to Vercel production: `https://blueprint3d-ai.vercel.app` (`READY`, `tehreem-khan/blueprint3d-ai`).
  - Verified `HTTP 200` on `/`, `/app`, `/dashboard`, `/about`, `/models/unet_walls.onnx`, and `/results.json` via `vercel curl`.

## Notes & Limitations
- PowerShell `npm.ps1` blocked; using `npm.cmd` and `npx.cmd`.
- No `GEMINI_API_KEY` configured locally or on Vercel (`GEMINI_API_KEY` is optional and server-only); `/api/analyze` cleanly reports unavailable (`HTTP 503`).
- Vercel project `tehreem-khan/blueprint3d-ai` has `vercel_authentication` Deployment Protection enabled by default on Vercel; `vercel curl` verified live routes, and public visitors would require disabling Deployment Protection in Vercel Project Settings if desired.
- Quantitative benchmark metrics in `public/results.json` are measured on synthetic floor plans (`ml/synth.py`), not real-world scanned blueprints.
