"use client";

import * as THREE from "three";
import type { FloorMaterial } from "@/types/blueprint";

export function createProceduralFloorTexture(material: FloorMaterial): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d")!;

  if (material === "wood") {
    ctx.fillStyle = "#c99a6b";
    ctx.fillRect(0, 0, 256, 256);
    const plankH = 32;
    for (let y = 0; y < 256; y += plankH) {
      const shade = ((y / plankH) % 3) * 8 - 8;
      ctx.fillStyle = `rgb(${201 + shade}, ${154 + shade}, ${107 + shade})`;
      ctx.fillRect(0, y, 256, plankH - 2);
      ctx.fillStyle = "#8f653e";
      ctx.fillRect(0, y + plankH - 2, 256, 2);
      const jointX = ((y / plankH) * 96) % 256;
      ctx.fillRect(jointX, y, 2, plankH);
      // Subtle wood grain lines
      ctx.strokeStyle = "rgba(120, 75, 35, 0.14)";
      ctx.lineWidth = 1;
      for (let g = 5; g < plankH - 4; g += 7) {
        ctx.beginPath();
        ctx.moveTo(0, y + g);
        ctx.lineTo(256, y + g + 1);
        ctx.stroke();
      }
    }
  } else if (material === "tile") {
    ctx.fillStyle = "#e2e8f0";
    ctx.fillRect(0, 0, 256, 256);
    const tile = 64;
    for (let y = 0; y < 256; y += tile) {
      for (let x = 0; x < 256; x += tile) {
        const alt = ((x / tile + y / tile) % 2) * 8;
        ctx.fillStyle = `rgb(${238 - alt}, ${242 - alt}, ${246 - alt})`;
        ctx.fillRect(x + 2, y + 2, tile - 4, tile - 4);
      }
    }
  } else if (material === "carpet") {
    ctx.fillStyle = "#cbd5e1";
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 1800; i++) {
      const x = (i * 73) % 256;
      const y = (i * 137) % 256;
      ctx.fillStyle = i % 2 === 0 ? "rgba(100,116,139,0.18)" : "rgba(255,255,255,0.22)";
      ctx.fillRect(x, y, 2, 2);
    }
  } else {
    // concrete
    ctx.fillStyle = "#cbd5e1";
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 900; i++) {
      const x = (i * 59) % 256;
      const y = (i * 113) % 256;
      ctx.fillStyle = i % 2 === 0 ? "rgba(71,85,105,0.12)" : "rgba(255,255,255,0.12)";
      ctx.fillRect(x, y, 3, 3);
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(2.5, 2.5);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}
