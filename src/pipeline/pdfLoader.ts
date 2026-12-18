"use client";

export interface PdfRenderResult {
  canvas: HTMLCanvasElement;
  pageNumber: number;
  numPages: number;
}

/**
 * Renders a PDF file page onto a canvas entirely in the browser using pdfjs-dist.
 * Uses local /pdf.worker.min.mjs copied into public/ during setup.
 */
export async function renderPdfPageToCanvas(
  file: File,
  pageNumber = 1,
  scale = 2.0
): Promise<PdfRenderResult> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL(
    "pdfjs-dist/build/pdf.worker.min.mjs",
    import.meta.url
  ).toString();

  const buffer = await file.arrayBuffer();
  const loadingTask = pdfjs.getDocument({ data: new Uint8Array(buffer) });
  const pdf = await loadingTask.promise;

  const clampedPage = Math.max(1, Math.min(pageNumber, pdf.numPages));
  const page = await pdf.getPage(clampedPage);
  const viewport = page.getViewport({ scale });

  const canvas = document.createElement("canvas");
  canvas.width = Math.round(viewport.width);
  canvas.height = Math.round(viewport.height);

  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Could not acquire 2D canvas context for PDF rendering.");
  }

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // pdfjs-dist v5 accepts canvas or canvasContext depending on build
  await page.render({
    canvas,
    canvasContext: ctx,
    viewport,
  } as Parameters<typeof page.render>[0]).promise;

  return {
    canvas,
    pageNumber: clampedPage,
    numPages: pdf.numPages,
  };
}
