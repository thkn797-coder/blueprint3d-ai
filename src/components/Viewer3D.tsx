"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import {
  ContactShadows,
  OrbitControls,
  OrthographicCamera,
  PerspectiveCamera,
} from "@react-three/drei";
import { EffectComposer, N8AO, SMAA } from "@react-three/postprocessing";
import { GLTFExporter } from "three/examples/jsm/exporters/GLTFExporter.js";
import type {
  BlueprintModel,
  FloorMaterial,
  Opening,
  Point2D,
  Room,
  WallSegment,
} from "@/types/blueprint";
import { createProceduralFloorTexture } from "@/lib/textures";
import { projectPointToSegment } from "@/lib/geometry";
import { formatArea, formatLength } from "@/lib/units";

export type CameraPreset = "iso" | "top" | "front" | "side" | "reset";

export interface Viewer3DProps {
  model: BlueprintModel;
  selectedRoomId: string | null;
  onSelectRoom: (roomId: string | null) => void;
  showWalls?: boolean;
  showCeiling?: boolean;
  showLabels?: boolean;
  showMeasurements?: boolean;
  sectionCutRatio?: number; // 0.1 .. 1.0
  cameraMode?: "perspective" | "orthographic";
  cameraPreset?: CameraPreset;
  presetVersion?: number;
  quality?: "high" | "low";
  onAutoQualityDowngrade?: () => void;
  onRegisterGlbExporter?: (exporter: (() => Promise<Blob>) | null) => void;
  compact?: boolean;
}

function toWorldXZ(
  p: Point2D,
  cx: number,
  cy: number,
  scaleM: number
): [number, number] {
  return [(p.x - cx) * scaleM, (p.y - cy) * scaleM];
}

interface WallMeshData {
  id: string;
  geometry: THREE.BufferGeometry;
  position: [number, number, number];
  rotationY: number;
  isExterior: boolean;
  openings: Array<{
    id: string;
    type: "door" | "window";
    uStart: number;
    widthM: number;
    sillM: number;
    heightM: number;
  }>;
  thicknessM: number;
}

function buildWallMeshes(
  walls: WallSegment[],
  openings: Opening[],
  cx: number,
  cy: number,
  scaleM: number,
  wallHeightM: number
): WallMeshData[] {
  const result: WallMeshData[] = [];

  for (const w of walls) {
    const [sx, sz] = toWorldXZ(w.start, cx, cy, scaleM);
    const [ex, ez] = toWorldXZ(w.end, cx, cy, scaleM);
    const dx = ex - sx;
    const dz = ez - sz;
    const lengthM = Math.hypot(dx, dz);
    if (lengthM < 0.05) continue;

    const thicknessM = Math.max(0.08, Math.min(0.4, w.thicknessPx * scaleM));
    // Extend slightly on both ends by half thickness so corners overlap cleanly
    const pad = thicknessM * 0.45;
    const totalLen = lengthM + pad * 2;
    const angle = Math.atan2(dz, dx);

    const shape = new THREE.Shape();
    shape.moveTo(0, 0);
    shape.lineTo(totalLen, 0);
    shape.lineTo(totalLen, wallHeightM);
    shape.lineTo(0, wallHeightM);
    shape.closePath();

    // Find openings snapped to this wall
    const wallOpenings: WallMeshData["openings"] = [];
    for (const op of openings) {
      const proj = projectPointToSegment(op.center, w.start, w.end);
      const distM = proj.distance * scaleM;
      const matchesWall = op.wallId ? op.wallId === w.id : distM < thicknessM * 1.4;
      if (!matchesWall) continue;

      const uCenter = proj.t * lengthM + pad;
      const opW = Math.min(totalLen - 0.12, Math.max(0.45, op.widthPx * scaleM));
      const u0 = Math.max(0.06, uCenter - opW * 0.5);
      const u1 = Math.min(totalLen - 0.06, uCenter + opW * 0.5);
      if (u1 - u0 < 0.25) continue;

      const bottomY = op.type === "window" ? Math.min(wallHeightM - 0.5, op.sillHeightM) : 0;
      const topY = Math.min(wallHeightM - 0.08, bottomY + op.heightM);
      if (topY - bottomY < 0.3) continue;

      const hole = new THREE.Path();
      hole.moveTo(u0, bottomY);
      hole.lineTo(u1, bottomY);
      hole.lineTo(u1, topY);
      hole.lineTo(u0, topY);
      hole.closePath();
      shape.holes.push(hole);

      wallOpenings.push({
        id: op.id,
        type: op.type,
        uStart: u0,
        widthM: u1 - u0,
        sillM: bottomY,
        heightM: topY - bottomY,
      });
    }

    const geom = new THREE.ExtrudeGeometry(shape, {
      depth: thicknessM,
      bevelEnabled: false,
      steps: 1,
    });
    // Center extrusion thickness around local Z=0
    geom.translate(0, 0, -thicknessM * 0.5);

    const dirX = dx / lengthM;
    const dirZ = dz / lengthM;
    const startPos: [number, number, number] = [sx - dirX * pad, 0, sz - dirZ * pad];

    result.push({
      id: w.id,
      geometry: geom,
      position: startPos,
      rotationY: -angle,
      isExterior: w.isExterior,
      openings: wallOpenings,
      thicknessM,
    });
  }

  return result;
}

function buildRoomFloorGeometry(
  room: Room,
  cx: number,
  cy: number,
  scaleM: number
): THREE.BufferGeometry | null {
  if (room.polygon.length < 3) return null;
  const shape = new THREE.Shape();
  room.polygon.forEach((p, idx) => {
    const [wx, wz] = toWorldXZ(p, cx, cy, scaleM);
    // Because we rotateX(-PI/2), shape Y = -wz maps to world +wz
    if (idx === 0) shape.moveTo(wx, -wz);
    else shape.lineTo(wx, -wz);
  });
  shape.closePath();
  const geom = new THREE.ShapeGeometry(shape);
  geom.rotateX(-Math.PI / 2);

  // Normalize UVs into meters for consistent texture tiling
  const pos = geom.attributes.position;
  const uv = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i++) {
    uv[i * 2] = pos.getX(i) * 0.35;
    uv[i * 2 + 1] = pos.getZ(i) * 0.35;
  }
  geom.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  geom.computeVertexNormals();
  return geom;
}

function RoomLabelSprite({
  position,
  title,
  subtitle,
  selected,
}: {
  position: [number, number, number];
  title: string | null;
  subtitle: string | null;
  selected: boolean;
}) {
  const texture = useMemo(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 360;
    canvas.height = 104;
    const ctx = canvas.getContext("2d")!;
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Rounded pill card
    const x = 10;
    const y = 10;
    const w = 340;
    const h = 84;
    const r = 16;
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();

    ctx.fillStyle = selected ? "rgba(37, 99, 235, 0.94)" : "rgba(255, 255, 255, 0.92)";
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = selected ? "#1d4ed8" : "#cbd5e1";
    ctx.stroke();

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    if (title && subtitle) {
      ctx.font = "700 26px sans-serif";
      ctx.fillStyle = selected ? "#ffffff" : "#0f172a";
      ctx.fillText(title, 180, 38, 310);
      ctx.font = "500 20px sans-serif";
      ctx.fillStyle = selected ? "#dbeafe" : "#475569";
      ctx.fillText(subtitle, 180, 68, 310);
    } else if (title) {
      ctx.font = "700 28px sans-serif";
      ctx.fillStyle = selected ? "#ffffff" : "#0f172a";
      ctx.fillText(title, 180, 52, 310);
    } else if (subtitle) {
      ctx.font = "600 24px sans-serif";
      ctx.fillStyle = selected ? "#dbeafe" : "#334155";
      ctx.fillText(subtitle, 180, 52, 310);
    }

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }, [title, subtitle, selected]);

  useEffect(() => {
    return () => {
      texture.dispose();
    };
  }, [texture]);

  return (
    <sprite position={position} scale={[2.4, 0.7, 1]}>
      <spriteMaterial map={texture} transparent depthTest={false} />
    </sprite>
  );
}

function BuildingScene({
  model,
  selectedRoomId,
  onSelectRoom,
  showWalls = true,
  showCeiling = false,
  showLabels = true,
  showMeasurements = true,
  sectionCutRatio = 1,
  cameraMode = "perspective",
  cameraPreset = "iso",
  presetVersion = 0,
  quality = "high",
  onAutoQualityDowngrade,
  onRegisterGlbExporter,
}: Viewer3DProps) {
  const { gl, scene } = useThree();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const controlsRef = useRef<any>(null);
  const groupRef = useRef<THREE.Group>(null);
  const perspCamRef = useRef<THREE.PerspectiveCamera>(null);
  const orthoCamRef = useRef<THREE.OrthographicCamera>(null);

  const ppm = model.calibration.pixelsPerMeter;
  const scaleM = 1 / (ppm && ppm > 0 ? ppm : 50);
  const cx = model.imageWidth * 0.5;
  const cy = model.imageHeight * 0.5;
  const buildingSpan = Math.max(
    4,
    model.imageWidth * scaleM,
    model.imageHeight * scaleM
  );

  // Enable local clipping for section-cut slider
  useEffect(() => {
    gl.localClippingEnabled = true;
    gl.toneMapping = THREE.ACESFilmicToneMapping;
    gl.toneMappingExposure = 1.05;
  }, [gl]);

  const clipPlane = useMemo(() => {
    const cutY = Math.max(0.25, model.wallHeightM * sectionCutRatio + 0.05);
    return new THREE.Plane(new THREE.Vector3(0, -1, 0), cutY);
  }, [model.wallHeightM, sectionCutRatio]);

  // Procedural floor textures created & disposed cleanly
  const textures = useMemo(() => {
    const map: Record<FloorMaterial, THREE.CanvasTexture> = {
      wood: createProceduralFloorTexture("wood"),
      tile: createProceduralFloorTexture("tile"),
      carpet: createProceduralFloorTexture("carpet"),
      concrete: createProceduralFloorTexture("concrete"),
    };
    return map;
  }, []);

  useEffect(() => {
    return () => {
      Object.values(textures).forEach((t) => t.dispose());
    };
  }, [textures]);

  const wallMeshes = useMemo(
    () =>
      buildWallMeshes(
        model.walls,
        model.openings,
        cx,
        cy,
        scaleM,
        model.wallHeightM
      ),
    [model.walls, model.openings, cx, cy, scaleM, model.wallHeightM]
  );

  useEffect(() => {
    return () => {
      wallMeshes.forEach((w) => w.geometry.dispose());
    };
  }, [wallMeshes]);

  const roomGeometries = useMemo(() => {
    return model.rooms.map((r) => ({
      room: r,
      geometry: buildRoomFloorGeometry(r, cx, cy, scaleM),
    }));
  }, [model.rooms, cx, cy, scaleM]);

  useEffect(() => {
    return () => {
      roomGeometries.forEach((rg) => rg.geometry?.dispose());
    };
  }, [roomGeometries]);

  // Register GLB exporter callback
  useEffect(() => {
    if (!onRegisterGlbExporter) return;
    onRegisterGlbExporter(async () => {
      if (!groupRef.current) {
        throw new Error("3D scene is not ready for export.");
      }
      const exporter = new GLTFExporter();
      return await new Promise<Blob>((resolve, reject) => {
        exporter.parse(
          groupRef.current!,
          (res) => {
            if (res instanceof ArrayBuffer) {
              resolve(new Blob([res], { type: "model/gltf-binary" }));
            } else {
              const json = JSON.stringify(res);
              resolve(new Blob([json], { type: "model/gltf+json" }));
            }
          },
          (err) => reject(err),
          { binary: true }
        );
      });
    });
    return () => onRegisterGlbExporter(null);
  }, [onRegisterGlbExporter]);

  // Smooth camera preset / cinematic fly-in animation
  const targetCamPos = useRef(new THREE.Vector3(buildingSpan * 0.85, buildingSpan * 0.82, buildingSpan * 0.95));
  const targetLookAt = useRef(new THREE.Vector3(0, 0.4, 0));
  const animatingCam = useRef(true);

  useEffect(() => {
    const d = buildingSpan * 0.95;
    if (cameraPreset === "top") {
      targetCamPos.current.set(0, d * 1.35, 0.01);
      targetLookAt.current.set(0, 0, 0);
    } else if (cameraPreset === "front") {
      targetCamPos.current.set(0, model.wallHeightM * 0.7, d * 1.15);
      targetLookAt.current.set(0, model.wallHeightM * 0.4, 0);
    } else if (cameraPreset === "side") {
      targetCamPos.current.set(d * 1.15, model.wallHeightM * 0.7, 0);
      targetLookAt.current.set(0, model.wallHeightM * 0.4, 0);
    } else {
      targetCamPos.current.set(d * 0.78, d * 0.72, d * 0.85);
      targetLookAt.current.set(0, 0.35, 0);
    }
    animatingCam.current = true;
  }, [cameraPreset, presetVersion, buildingSpan, model.wallHeightM]);

  // FPS monitor for automatic Low quality fallback if performance drops
  const lowFpsFrames = useRef(0);
  useFrame((state, delta) => {
    if (quality === "high" && onAutoQualityDowngrade) {
      if (delta > 0.12) {
        lowFpsFrames.current++;
        if (lowFpsFrames.current > 25) {
          onAutoQualityDowngrade();
          lowFpsFrames.current = 0;
        }
      } else {
        lowFpsFrames.current = Math.max(0, lowFpsFrames.current - 1);
      }
    }

    if (animatingCam.current) {
      const cam = cameraMode === "perspective" ? perspCamRef.current : orthoCamRef.current;
      if (cam) {
        cam.position.lerp(targetCamPos.current, 0.12);
        if (controlsRef.current) {
          controlsRef.current.target.lerp(targetLookAt.current, 0.12);
          controlsRef.current.update();
        }
        if (cam.position.distanceTo(targetCamPos.current) < 0.08) {
          animatingCam.current = false;
        }
      }
    }
  });

  const wallClipping = sectionCutRatio < 0.99 ? [clipPlane] : [];

  // Keep scene background subtle gradient-like architectural tone
  useEffect(() => {
    scene.background = new THREE.Color("#eef2f7");
  }, [scene]);

  return (
    <>
      {cameraMode === "perspective" ? (
        <PerspectiveCamera
          ref={perspCamRef}
          makeDefault
          fov={42}
          near={0.1}
          far={200}
          position={[buildingSpan * 1.1, buildingSpan * 1.0, buildingSpan * 1.2]}
        />
      ) : (
        <OrthographicCamera
          ref={orthoCamRef}
          makeDefault
          zoom={Math.max(18, 360 / buildingSpan)}
          near={-100}
          far={200}
          position={[0, buildingSpan * 1.4, 0.01]}
        />
      )}

      <OrbitControls
        ref={controlsRef}
        makeDefault
        enableDamping
        dampingFactor={0.08}
        maxPolarAngle={Math.PI * 0.49}
        onStart={() => {
          animatingCam.current = false;
        }}
      />

      <hemisphereLight args={["#ffffff", "#cbd5e1", 0.9]} />
      <directionalLight
        position={[buildingSpan * 0.9, buildingSpan * 1.4, buildingSpan * 0.7]}
        intensity={1.35}
        castShadow={quality === "high"}
        shadow-mapSize={[1024, 1024]}
        shadow-camera-left={-buildingSpan}
        shadow-camera-right={buildingSpan}
        shadow-camera-top={buildingSpan}
        shadow-camera-bottom={-buildingSpan}
        shadow-bias={-0.0005}
      />
      <directionalLight
        position={[-buildingSpan * 0.7, buildingSpan * 0.6, -buildingSpan * 0.5]}
        intensity={0.35}
      />

      <group ref={groupRef}>
        {/* Ground plinth */}
        <mesh
          rotation={[-Math.PI / 2, 0, 0]}
          position={[0, -0.02, 0]}
          receiveShadow
          onClick={() => onSelectRoom(null)}
        >
          <planeGeometry args={[buildingSpan * 2.5, buildingSpan * 2.5]} />
          <meshStandardMaterial color="#e2e8f0" roughness={0.95} />
        </mesh>

        {/* Room floors & optional ceilings */}
        {roomGeometries.map(({ room, geometry }) => {
          if (!geometry) return null;
          const isSelected = room.id === selectedRoomId;
          const [lx, lz] = toWorldXZ(room.centroid, cx, cy, scaleM);
          const tex = textures[room.floorMaterial] ?? textures.wood;

          return (
            <group key={room.id}>
              <mesh
                geometry={geometry}
                receiveShadow
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectRoom(isSelected ? null : room.id);
                }}
              >
                <meshStandardMaterial
                  map={tex}
                  color={isSelected ? "#93c5fd" : "#ffffff"}
                  roughness={room.floorMaterial === "tile" ? 0.38 : 0.78}
                  metalness={0.05}
                />
              </mesh>

              {showCeiling && (
                <mesh geometry={geometry} position={[0, model.wallHeightM, 0]}>
                  <meshStandardMaterial
                    color="#f8fafc"
                    transparent
                    opacity={0.72}
                    side={THREE.DoubleSide}
                  />
                </mesh>
              )}

              {(showLabels || showMeasurements) && (
                <RoomLabelSprite
                  position={[lx, 0.55, lz]}
                  title={showLabels ? room.name : null}
                  subtitle={
                    showMeasurements
                      ? `${formatLength(room.widthPx, ppm, model.displayUnit, 1)} × ${formatLength(
                          room.lengthPx,
                          ppm,
                          model.displayUnit,
                          1
                        )} • ${formatArea(room.areaPx, ppm, model.displayUnit, 1)}`
                      : null
                  }
                  selected={isSelected}
                />
              )}
            </group>
          );
        })}

        {/* Walls, baseboards, and openings */}
        {showWalls &&
          wallMeshes.map((wm) => (
            <group key={wm.id} position={wm.position} rotation={[0, wm.rotationY, 0]}>
              <mesh geometry={wm.geometry} castShadow receiveShadow>
                <meshStandardMaterial
                  color={wm.isExterior ? "#f1f5f9" : "#f8fafc"}
                  roughness={0.82}
                  metalness={0.02}
                  clippingPlanes={wallClipping}
                />
              </mesh>

              {/* Subtle architectural baseboard */}
              {wm.openings.length === 0 && (
                <mesh position={[0, 0.04, 0]}>
                  <boxGeometry args={[0.01, 0.08, wm.thicknessM + 0.01]} />
                  <meshStandardMaterial color="#cbd5e1" roughness={0.6} />
                </mesh>
              )}

              {/* Door & Window frames + transparent glass */}
              {wm.openings.map((op) =>
                op.type === "window" ? (
                  <group
                    key={op.id}
                    position={[op.uStart + op.widthM * 0.5, op.sillM + op.heightM * 0.5, 0]}
                  >
                    {/* Transparent glass */}
                    <mesh>
                      <boxGeometry args={[op.widthM - 0.04, op.heightM - 0.04, 0.02]} />
                      <meshStandardMaterial
                        color="#7dd3fc"
                        transparent
                        opacity={0.35}
                        roughness={0.1}
                        metalness={0.2}
                        clippingPlanes={wallClipping}
                      />
                    </mesh>
                    {/* Window sill */}
                    <mesh position={[0, -op.heightM * 0.5 + 0.02, 0]}>
                      <boxGeometry args={[op.widthM, 0.04, wm.thicknessM + 0.04]} />
                      <meshStandardMaterial color="#475569" roughness={0.5} />
                    </mesh>
                  </group>
                ) : (
                  <group
                    key={op.id}
                    position={[op.uStart + op.widthM * 0.5, op.heightM * 0.5, 0]}
                  >
                    {/* Door frame header & jambs */}
                    <mesh position={[0, op.heightM * 0.5 - 0.02, 0]}>
                      <boxGeometry args={[op.widthM, 0.04, wm.thicknessM + 0.03]} />
                      <meshStandardMaterial color="#78350f" roughness={0.6} />
                    </mesh>
                    <mesh position={[-op.widthM * 0.5 + 0.02, 0, 0]}>
                      <boxGeometry args={[0.04, op.heightM, wm.thicknessM + 0.03]} />
                      <meshStandardMaterial color="#78350f" roughness={0.6} />
                    </mesh>
                    <mesh position={[op.widthM * 0.5 - 0.02, 0, 0]}>
                      <boxGeometry args={[0.04, op.heightM, wm.thicknessM + 0.03]} />
                      <meshStandardMaterial color="#78350f" roughness={0.6} />
                    </mesh>
                  </group>
                )
              )}
            </group>
          ))}
      </group>

      {quality === "high" && (
        <ContactShadows
          position={[0, 0.002, 0]}
          opacity={0.35}
          scale={buildingSpan * 2}
          blur={1.8}
          far={4}
        />
      )}

      {quality === "high" && (
        <EffectComposer multisampling={0}>
          <N8AO aoRadius={0.6} intensity={1.2} />
          <SMAA />
        </EffectComposer>
      )}
    </>
  );
}

export default function Viewer3D(props: Viewer3DProps) {
  const [internalQuality, setInternalQuality] = useState<"high" | "low">(() => {
    if (typeof window !== "undefined" && window.innerWidth < 768) return "low";
    return props.quality ?? "high";
  });

  useEffect(() => {
    if (props.quality) setInternalQuality(props.quality);
  }, [props.quality]);

  return (
    <div className={`relative w-full ${props.compact ? "h-full" : "h-full min-h-[360px]"} bg-gradient-to-b from-slate-100 to-slate-200 rounded-xl overflow-hidden`}>
      <Canvas
        shadows={internalQuality === "high"}
        dpr={internalQuality === "high" ? [1, 1.75] : [1, 1.25]}
        gl={{ antialias: internalQuality === "low", preserveDrawingBuffer: true }}
      >
        <BuildingScene
          {...props}
          quality={internalQuality}
          onAutoQualityDowngrade={() => {
            setInternalQuality("low");
            props.onAutoQualityDowngrade?.();
          }}
        />
      </Canvas>
    </div>
  );
}
