# Deployment Guide — Blueprint3D AI

## Local Production Run
```powershell
npm.cmd install
npm.cmd test
npm.cmd run build
npm.cmd run start
```
Open `http://localhost:3000`.

### Optional: Enable Google Gemini Vision Locally
1. Create a key in Google AI Studio (`aistudio.google.com`).
2. Add it to `.env.local` (git-ignored):
```env
GEMINI_API_KEY=your_key_here
GEMINI_MODEL=gemini-3.8-flash
```
3. Restart `npm.cmd run start`. Without `GEMINI_API_KEY`, the app runs in full classical OpenCV/U-Net mode and cleanly displays `"AI analysis unavailable"` if AI analysis is requested.

---

## Deploying to Vercel (When Ready to Publish)

### Option A: Vercel CLI
1. Ensure you are logged in:
   ```powershell
   npx.cmd vercel login
   ```
2. Deploy to production:
   ```powershell
   npx.cmd vercel --prod --yes
   ```
3. Add `GEMINI_API_KEY` (optional) as a Vercel production environment variable without echoing it to logs, then redeploy:
   ```powershell
   Get-Content .env.local | Where-Object { $_ -match '^GEMINI_API_KEY=' } | ForEach-Object { $_.Split('=',2)[1] } | npx.cmd vercel env add GEMINI_API_KEY production
   npx.cmd vercel --prod --yes
   ```

### Option B: GitHub + Vercel Dashboard
1. Push this repository to a private GitHub repository.
2. Import the repository in the Vercel Dashboard (`vercel.com/new`).
3. Keep the default Next.js build command (`npm run build` / `next build --webpack`).
4. Optionally add `GEMINI_API_KEY` and `GEMINI_MODEL` in **Project Settings -> Environment Variables**.
5. Deploy and verify HTTP `200` on `/`, `/app`, `/dashboard`, `/about`, and `/models/unet_walls.onnx`.
