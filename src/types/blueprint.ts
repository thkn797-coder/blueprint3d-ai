export type Point2D = {
  x: number;
  y: number;
};

export type Unit = "m" | "cm" | "ft";

export type SourceTag =
  | "calibrated by user"
  | "read from plan text by AI"
  | "estimated"
  | "unknown";

export type FloorMaterial = "wood" | "tile" | "carpet" | "concrete";

export type OpeningType = "door" | "window";

export interface Opening {
  id: string;
  type: OpeningType;
  wallId?: string;
  center: Point2D;
  widthPx: number;
  angleRad: number;
  sillHeightM: number;
  heightM: number;
  source: SourceTag;
}

export interface WallSegment {
  id: string;
  start: Point2D;
  end: Point2D;
  thicknessPx: number;
  isExterior: boolean;
  /** Optional closed polygon contour in image px coordinates */
  polygon?: Point2D[];
}

export interface Room {
  id: string;
  name: string;
  type: string;
  polygon: Point2D[];
  /** Polygon area in square pixels */
  areaPx: number;
  /** Oriented bounding box width (shorter side) in pixels */
  widthPx: number;
  /** Oriented bounding box length (longer side) in pixels */
  lengthPx: number;
  /** Perimeter in pixels */
  perimeterPx: number;
  centroid: Point2D;
  floorMaterial: FloorMaterial;
  color: string;
  nameSource: SourceTag;
  dimensionSource: SourceTag;
  aiConfidence?: number;
}

export type SegmentationStrategy =
  | "auto"
  | "otsu"
  | "adaptive"
  | "darkline"
  | "eyedropper"
  | "unet"
  | "manual";

export interface StrategyCandidate {
  strategy: "otsu" | "adaptive" | "darkline";
  foregroundRatio: number;
  roomCount: number;
  score: number;
}

export interface StageTiming {
  stage: string;
  ms: number;
}

export interface CalibrationState {
  pixelsPerMeter: number | null;
  source: SourceTag;
  pointA?: Point2D;
  pointB?: Point2D;
  referenceValue?: number;
  referenceUnit: Unit;
}

export interface AiDimensionSuggestion {
  label: string;
  valueMeters: number;
  point: Point2D;
  confidence: number;
  estimatedPixelsPerMeter?: number;
  consistent?: boolean;
}

export interface AiAnalysisResult {
  unreadable: boolean;
  unreadableReason: string | null;
  overallDimensionsText: string | null;
  rooms: Array<{
    label: string;
    type: string;
    point: Point2D; // normalized 0-1000
    confidence: number;
  }>;
  dimensions: Array<{
    text: string;
    valueMeters: number | null;
    start: Point2D; // normalized 0-1000
    end: Point2D; // normalized 0-1000
    confidence: number;
  }>;
  openings: Array<{
    type: OpeningType;
    point: Point2D; // normalized 0-1000
    widthMeters: number | null;
    confidence: number;
  }>;
  stairs: Array<{
    point: Point2D;
    confidence: number;
  }>;
  notes?: string[];
}

export interface AiMergeReport {
  matchedRooms: Array<{ roomId: string; aiLabel: string; roomType: string; confidence: number }>;
  unmatchedLabels: Array<{ label: string; confidence: number }>;
  suggestedPixelsPerMeter: number | null;
  scaleDisagreementPct: number | null;
  scaleWarning: string | null;
  addedOpenings: number;
  ignoredItems: string[];
}

export interface BlueprintModel {
  id: string;
  name: string;
  createdAt: number;
  imageWidth: number;
  imageHeight: number;
  walls: WallSegment[];
  /** Raw outer/inner wall polygons extracted from mask contours (for high-fidelity 3D extrusion) */
  wallContours: Array<{ outer: Point2D[]; holes: Point2D[][] }>;
  rooms: Room[];
  openings: Opening[];
  calibration: CalibrationState;
  displayUnit: Unit;
  wallHeightM: number;
  wallHeightAssumed: boolean;
  strategyRequested: SegmentationStrategy;
  strategyChosen: string;
  strategyCandidates?: StrategyCandidate[];
  timings: StageTiming[];
  isSample: boolean;
  sampleLabel?: string;
  aiAnalysis?: AiAnalysisResult | null;
  aiMergeReport?: AiMergeReport | null;
  aiStatus?: string;
}

export interface RecentProjectSummary {
  id: string;
  name: string;
  updatedAt: number;
  thumbnailDataUrl: string;
  roomCount: number;
  totalAreaM2: number | null;
  isSample: boolean;
}
