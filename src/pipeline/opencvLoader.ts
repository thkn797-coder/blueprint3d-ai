"use client";

/* eslint-disable @typescript-eslint/no-explicit-any */
let cvInstance: any = null;
let cvPromise: Promise<any> | null = null;

export async function getOpenCv(): Promise<any> {
  if (typeof window === "undefined") {
    throw new Error("OpenCV.js can only run in the browser.");
  }
  if (cvInstance && typeof cvInstance.Mat === "function") {
    return cvInstance;
  }
  if (cvPromise) {
    return cvPromise;
  }

  cvPromise = (async () => {
    const mod: any = await import("@techstark/opencv-js");
    const candidate = mod?.default ?? mod;

    // Case 1: module exports a Promise (common in newer opencv-js builds)
    if (candidate && typeof candidate.then === "function") {
      const resolved = await candidate;
      cvInstance = resolved;
      return resolved;
    }

    // Case 2: already initialized
    if (candidate && typeof candidate.Mat === "function") {
      cvInstance = candidate;
      return candidate;
    }

    // Case 3: wait for onRuntimeInitialized
    return await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        reject(new Error("Timed out loading OpenCV.js WebAssembly runtime."));
      }, 25000);

      if (!candidate) {
        clearTimeout(timeout);
        reject(new Error("OpenCV.js module failed to load."));
        return;
      }

      const prevCallback = candidate.onRuntimeInitialized;
      candidate.onRuntimeInitialized = () => {
        clearTimeout(timeout);
        if (typeof prevCallback === "function") prevCallback();
        cvInstance = candidate;
        resolve(candidate);
      };

      // Poll briefly in case initialization finished synchronously
      const poll = setInterval(() => {
        if (typeof candidate.Mat === "function") {
          clearInterval(poll);
          clearTimeout(timeout);
          cvInstance = candidate;
          resolve(candidate);
        }
      }, 50);
    });
  })();

  try {
    return await cvPromise;
  } catch (err) {
    cvPromise = null;
    throw err;
  }
}
