import type { FloorMaterial, OpeningType } from "@/types/blueprint";

export interface SampleRoomSpec {
  name: string;
  type: string;
  x: number; // interior top-left x in canvas px
  y: number; // interior top-left y in canvas px
  w: number; // interior width in px
  h: number; // interior height in px
  floorMaterial: FloorMaterial;
}

export interface SampleOpeningSpec {
  type: OpeningType;
  x: number;
  y: number;
  horizontal: boolean;
  lengthPx: number;
}

export interface SampleBlueprintSpec {
  id: string;
  title: string;
  subtitle: string;
  width: number;
  height: number;
  pixelsPerMeter: number;
  wallThickness: number;
  backgroundColor: string;
  wallColor: string;
  blueprintStyle?: boolean;
  rooms: SampleRoomSpec[];
  openings: SampleOpeningSpec[];
  isSiteMap?: boolean;
}

export const SAMPLE_BLUEPRINTS: SampleBlueprintSpec[] = [
  {
    id: "residential-2bed",
    title: "2-Bedroom Residential Plan",
    subtitle: "Living room, kitchen, 2 bedrooms, bathroom & hallway (50 px/m)",
    width: 720,
    height: 520,
    pixelsPerMeter: 50,
    wallThickness: 12,
    backgroundColor: "#ffffff",
    wallColor: "#111827",
    rooms: [
      { name: "Living Room", type: "living", x: 50, y: 50, w: 260, h: 210, floorMaterial: "wood" },
      { name: "Kitchen", type: "kitchen", x: 322, y: 50, w: 170, h: 150, floorMaterial: "tile" },
      { name: "Bedroom 1", type: "bedroom", x: 504, y: 50, w: 166, h: 210, floorMaterial: "carpet" },
      { name: "Hallway", type: "hallway", x: 50, y: 272, w: 260, h: 70, floorMaterial: "wood" },
      { name: "Bathroom", type: "bathroom", x: 322, y: 212, w: 170, h: 130, floorMaterial: "tile" },
      { name: "Bedroom 2", type: "bedroom", x: 50, y: 354, w: 260, h: 116, floorMaterial: "carpet" },
      { name: "Dining Area", type: "dining", x: 322, y: 354, w: 348, h: 116, floorMaterial: "wood" },
    ],
    openings: [
      { type: "window", x: 130, y: 44, horizontal: true, lengthPx: 80 },
      { type: "window", x: 550, y: 44, horizontal: true, lengthPx: 70 },
      { type: "window", x: 130, y: 476, horizontal: true, lengthPx: 70 },
      { type: "window", x: 460, y: 476, horizontal: true, lengthPx: 90 },
      { type: "door", x: 140, y: 266, horizontal: true, lengthPx: 44 },
      { type: "door", x: 316, y: 110, horizontal: false, lengthPx: 42 },
      { type: "door", x: 380, y: 206, horizontal: true, lengthPx: 38 },
      { type: "door", x: 498, y: 150, horizontal: false, lengthPx: 42 },
      { type: "door", x: 150, y: 348, horizontal: true, lengthPx: 42 },
      { type: "door", x: 380, y: 348, horizontal: true, lengthPx: 44 },
    ],
  },
  {
    id: "studio-apartment",
    title: "Modern Studio Apartment",
    subtitle: "Compact open studio, kitchenette & bath (50 px/m)",
    width: 600,
    height: 460,
    pixelsPerMeter: 50,
    wallThickness: 12,
    backgroundColor: "#fdfdfc",
    wallColor: "#0f172a",
    rooms: [
      { name: "Studio Living", type: "living", x: 60, y: 60, w: 310, h: 340, floorMaterial: "wood" },
      { name: "Kitchenette", type: "kitchen", x: 382, y: 60, w: 158, h: 170, floorMaterial: "tile" },
      { name: "Bathroom", type: "bathroom", x: 382, y: 242, w: 158, h: 158, floorMaterial: "tile" },
    ],
    openings: [
      { type: "window", x: 150, y: 54, horizontal: true, lengthPx: 100 },
      { type: "window", x: 150, y: 406, horizontal: true, lengthPx: 90 },
      { type: "door", x: 376, y: 130, horizontal: false, lengthPx: 42 },
      { type: "door", x: 376, y: 300, horizontal: false, lengthPx: 38 },
    ],
  },
  {
    id: "three-bedroom-home",
    title: "3-Bedroom Family Floor Plan",
    subtitle: "Spacious 3BR layout with central corridor (45 px/m)",
    width: 760,
    height: 540,
    pixelsPerMeter: 45,
    wallThickness: 12,
    backgroundColor: "#ffffff",
    wallColor: "#18181b",
    rooms: [
      { name: "Master Bedroom", type: "bedroom", x: 50, y: 50, w: 210, h: 185, floorMaterial: "carpet" },
      { name: "Living & Dining", type: "living", x: 272, y: 50, w: 250, h: 240, floorMaterial: "wood" },
      { name: "Kitchen", type: "kitchen", x: 534, y: 50, w: 176, h: 185, floorMaterial: "tile" },
      { name: "Corridor", type: "hallway", x: 50, y: 247, w: 210, h: 65, floorMaterial: "wood" },
      { name: "Bedroom 2", type: "bedroom", x: 50, y: 324, w: 180, h: 166, floorMaterial: "carpet" },
      { name: "Bathroom", type: "bathroom", x: 242, y: 302, w: 140, h: 188, floorMaterial: "tile" },
      { name: "Bedroom 3", type: "bedroom", x: 394, y: 302, w: 316, h: 188, floorMaterial: "carpet" },
    ],
    openings: [
      { type: "window", x: 110, y: 44, horizontal: true, lengthPx: 75 },
      { type: "window", x: 360, y: 44, horizontal: true, lengthPx: 95 },
      { type: "window", x: 580, y: 44, horizontal: true, lengthPx: 70 },
      { type: "window", x: 500, y: 496, horizontal: true, lengthPx: 90 },
      { type: "door", x: 130, y: 241, horizontal: true, lengthPx: 40 },
      { type: "door", x: 266, y: 260, horizontal: false, lengthPx: 40 },
      { type: "door", x: 528, y: 120, horizontal: false, lengthPx: 42 },
      { type: "door", x: 110, y: 318, horizontal: true, lengthPx: 40 },
      { type: "door", x: 290, y: 296, horizontal: true, lengthPx: 36 },
      { type: "door", x: 470, y: 296, horizontal: true, lengthPx: 42 },
    ],
  },
  {
    id: "hallway-suite",
    title: "Office & Hallway Suite",
    subtitle: "Central corridor serving 4 symmetrical rooms (50 px/m)",
    width: 700,
    height: 480,
    pixelsPerMeter: 50,
    wallThickness: 12,
    backgroundColor: "#ffffff",
    wallColor: "#1e293b",
    rooms: [
      { name: "Conference Room", type: "office", x: 50, y: 50, w: 290, h: 160, floorMaterial: "carpet" },
      { name: "Executive Office", type: "office", x: 352, y: 50, w: 298, h: 160, floorMaterial: "wood" },
      { name: "Central Hallway", type: "hallway", x: 50, y: 222, w: 600, h: 66, floorMaterial: "tile" },
      { name: "Workstation Bay", type: "office", x: 50, y: 300, w: 340, h: 130, floorMaterial: "carpet" },
      { name: "Break Room", type: "kitchen", x: 402, y: 300, w: 248, h: 130, floorMaterial: "tile" },
    ],
    openings: [
      { type: "window", x: 150, y: 44, horizontal: true, lengthPx: 90 },
      { type: "window", x: 460, y: 44, horizontal: true, lengthPx: 80 },
      { type: "window", x: 160, y: 436, horizontal: true, lengthPx: 100 },
      { type: "door", x: 170, y: 216, horizontal: true, lengthPx: 44 },
      { type: "door", x: 470, y: 216, horizontal: true, lengthPx: 44 },
      { type: "door", x: 190, y: 294, horizontal: true, lengthPx: 44 },
      { type: "door", x: 500, y: 294, horizontal: true, lengthPx: 42 },
    ],
  },
  {
    id: "colored-architectural",
    title: "Colored Architectural Plan",
    subtitle: "Warm shaded rooms with blueprint annotations (50 px/m)",
    width: 680,
    height: 480,
    pixelsPerMeter: 50,
    wallThickness: 12,
    backgroundColor: "#f8fafc",
    wallColor: "#1e3a5f",
    rooms: [
      { name: "Lounge", type: "living", x: 50, y: 50, w: 280, h: 220, floorMaterial: "wood" },
      { name: "Kitchen", type: "kitchen", x: 342, y: 50, w: 288, h: 150, floorMaterial: "tile" },
      { name: "Bedroom", type: "bedroom", x: 342, y: 212, w: 288, h: 218, floorMaterial: "carpet" },
      { name: "Entry Bath", type: "bathroom", x: 50, y: 282, w: 280, h: 148, floorMaterial: "tile" },
    ],
    openings: [
      { type: "window", x: 140, y: 44, horizontal: true, lengthPx: 80 },
      { type: "window", x: 450, y: 44, horizontal: true, lengthPx: 70 },
      { type: "door", x: 336, y: 110, horizontal: false, lengthPx: 42 },
      { type: "door", x: 336, y: 310, horizontal: false, lengthPx: 42 },
      { type: "door", x: 170, y: 276, horizontal: true, lengthPx: 40 },
    ],
  },
  {
    id: "simple-site-map",
    title: "Colored Campus Site Map",
    subtitle: "Buildings, road corridor, park & pond (10 px/m)",
    width: 680,
    height: 480,
    pixelsPerMeter: 10,
    wallThickness: 10,
    backgroundColor: "#eef6ee",
    wallColor: "#263238",
    isSiteMap: true,
    rooms: [
      { name: "North Wing", type: "office", x: 60, y: 60, w: 210, h: 130, floorMaterial: "concrete" },
      { name: "Science Block", type: "office", x: 390, y: 60, w: 230, h: 150, floorMaterial: "concrete" },
      { name: "Library Hall", type: "office", x: 80, y: 290, w: 220, h: 130, floorMaterial: "concrete" },
    ],
    openings: [
      { type: "door", x: 145, y: 195, horizontal: true, lengthPx: 32 },
      { type: "door", x: 485, y: 215, horizontal: true, lengthPx: 32 },
      { type: "door", x: 170, y: 285, horizontal: true, lengthPx: 32 },
    ],
  },
];

const ROOM_FILL_TINTS: Record<string, string> = {
  living: "#fef3c7",
  kitchen: "#e0f2fe",
  bedroom: "#ede9fe",
  bathroom: "#cffafe",
  hallway: "#f1f5f9",
  dining: "#ffedd5",
  office: "#e2e8f0",
};

/**
 * Renders a sample blueprint onto an offscreen canvas and returns a PNG data URL.
 * Draws solid outer/partition walls plus thin threshold/glass lines for openings so
 * RETR_CCOMP reliably encloses every room while preserving clear visual architectural symbols.
 */
export function renderSampleToDataUrl(spec: SampleBlueprintSpec): string {
  const canvas = document.createElement("canvas");
  canvas.width = spec.width;
  canvas.height = spec.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";

  ctx.fillStyle = spec.backgroundColor;
  ctx.fillRect(0, 0, spec.width, spec.height);

  if (spec.isSiteMap) {
    // Draw park, road, and pond accents for the site map sample
    ctx.fillStyle = "#bbf7d0";
    ctx.fillRect(360, 260, 270, 170);
    ctx.fillStyle = "#bae6fd";
    ctx.beginPath();
    ctx.ellipse(510, 355, 65, 40, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#cbd5e1";
    ctx.fillRect(0, 218, spec.width, 44);
  }

  // Colored fill for colored architectural plan
  if (spec.id === "colored-architectural") {
    for (const r of spec.rooms) {
      ctx.fillStyle = ROOM_FILL_TINTS[r.type] || "#f1f5f9";
      ctx.fillRect(r.x, r.y, r.w, r.h);
    }
  } else if (spec.isSiteMap) {
    for (const r of spec.rooms) {
      ctx.fillStyle = "#f8fafc";
      ctx.fillRect(r.x, r.y, r.w, r.h);
    }
  }

  const t = spec.wallThickness;
  ctx.fillStyle = spec.wallColor;

  // Draw walls around each room interior rectangle
  for (const r of spec.rooms) {
    // Top wall
    ctx.fillRect(r.x - t, r.y - t, r.w + 2 * t, t);
    // Bottom wall
    ctx.fillRect(r.x - t, r.y + r.h, r.w + 2 * t, t);
    // Left wall
    ctx.fillRect(r.x - t, r.y - t, t, r.h + 2 * t);
    // Right wall
    ctx.fillRect(r.x + r.w, r.y - t, t, r.h + 2 * t);
  }

  // Draw subtle architectural labels (light enough or small enough that morphological filter keeps clean walls)
  ctx.fillStyle = "#64748b";
  ctx.font = "600 13px sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (const r of spec.rooms) {
    const cx = r.x + r.w / 2;
    const cy = r.y + r.h / 2;
    ctx.fillText(r.name, cx, cy - 8);
    const wM = (r.w / spec.pixelsPerMeter).toFixed(1);
    const hM = (r.h / spec.pixelsPerMeter).toFixed(1);
    ctx.font = "11px sans-serif";
    ctx.fillStyle = "#94a3b8";
    ctx.fillText(`${wM}m x ${hM}m`, cx, cy + 9);
    ctx.font = "600 13px sans-serif";
    ctx.fillStyle = "#64748b";
  }

  // Draw doors and windows with thin threshold lines so room loops stay enclosed for CV
  for (const op of spec.openings) {
    if (op.type === "window") {
      ctx.fillStyle = spec.backgroundColor;
      if (op.horizontal) {
        ctx.fillRect(op.x, op.y, op.lengthPx, t);
        ctx.strokeStyle = spec.wallColor;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(op.x, op.y + 3);
        ctx.lineTo(op.x + op.lengthPx, op.y + 3);
        ctx.moveTo(op.x, op.y + t - 3);
        ctx.lineTo(op.x + op.lengthPx, op.y + t - 3);
        ctx.stroke();
      } else {
        ctx.fillRect(op.x, op.y, t, op.lengthPx);
        ctx.strokeStyle = spec.wallColor;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(op.x + 3, op.y);
        ctx.lineTo(op.x + 3, op.y + op.lengthPx);
        ctx.moveTo(op.x + t - 3, op.y);
        ctx.lineTo(op.x + t - 3, op.y + op.lengthPx);
        ctx.stroke();
      }
    } else {
      // Door: thin threshold line + subtle swing arc
      ctx.fillStyle = spec.backgroundColor;
      if (op.horizontal) {
        ctx.fillRect(op.x, op.y + 2, op.lengthPx, t - 4);
        ctx.strokeStyle = "#475569";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(op.x, op.y + t / 2);
        ctx.lineTo(op.x + op.lengthPx, op.y + t / 2);
        ctx.stroke();
      } else {
        ctx.fillRect(op.x + 2, op.y, t - 4, op.lengthPx);
        ctx.strokeStyle = "#475569";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(op.x + t / 2, op.y);
        ctx.lineTo(op.x + t / 2, op.y + op.lengthPx);
        ctx.stroke();
      }
    }
  }

  return canvas.toDataURL("image/png");
}
