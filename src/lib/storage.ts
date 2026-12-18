import type { BlueprintModel, RecentProjectSummary } from "@/types/blueprint";

const RECENT_KEY = "blueprint3d_recent_v1";
const PROJECT_PREFIX = "blueprint3d_project_";
const MAX_RECENT = 8;

export function saveProjectToStorage(model: BlueprintModel, thumbnailDataUrl: string): void {
  if (typeof window === "undefined") return;
  try {
    const ppm = model.calibration.pixelsPerMeter;
    const totalAreaM2 =
      ppm && ppm > 0
        ? model.rooms.reduce((sum, r) => sum + r.areaPx / (ppm * ppm), 0)
        : null;

    const summary: RecentProjectSummary = {
      id: model.id,
      name: model.name,
      updatedAt: Date.now(),
      thumbnailDataUrl,
      roomCount: model.rooms.length,
      totalAreaM2,
      isSample: model.isSample,
    };

    const existing = loadRecentProjects().filter((item) => item.id !== model.id);
    const updated = [summary, ...existing].slice(0, MAX_RECENT);
    localStorage.setItem(RECENT_KEY, JSON.stringify(updated));
    localStorage.setItem(PROJECT_PREFIX + model.id, JSON.stringify(model));
  } catch {
    // Ignore localStorage quota failures gracefully
  }
}

export function loadRecentProjects(): RecentProjectSummary[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(RECENT_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function loadProjectById(id: string): BlueprintModel | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(PROJECT_PREFIX + id);
    if (!raw) return null;
    return JSON.parse(raw) as BlueprintModel;
  } catch {
    return null;
  }
}

export function deleteProjectFromStorage(id: string): void {
  if (typeof window === "undefined") return;
  try {
    const updated = loadRecentProjects().filter((item) => item.id !== id);
    localStorage.setItem(RECENT_KEY, JSON.stringify(updated));
    localStorage.removeItem(PROJECT_PREFIX + id);
  } catch {
    // Ignore
  }
}
