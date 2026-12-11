import { crazy } from './engine/crazy';

export interface ActiveRunCheckpoint {
  level: number;
  score: number;
  playerLevel: number;
  xp: number;
  xpNeed: number;
  mutRanks: Record<string, number>;
}

export interface SaveStats {
  bestScore: number;
  bestMass: number;
  maxSector: number;
  planetsTotal: number;
  runs: number;
  selectedSkin: string;
  activeRun: ActiveRunCheckpoint | null;
}

const KEY = 'roche_limit_save_v1';

const DEFAULT_SAVE: SaveStats = {
  bestScore: 0,
  bestMass: 18,
  maxSector: 1,
  planetsTotal: 0,
  runs: 0,
  selectedSkin: 'ice',
  activeRun: null,
};

function parseRaw(raw: string | null): Partial<SaveStats> | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as Partial<SaveStats>;
  } catch {
    return null;
  }
}

export function loadSave(): SaveStats {
  let local: Partial<SaveStats> | null = null;
  try {
    local = parseRaw(window.localStorage.getItem(KEY));
  } catch {
    local = null;
  }
  const cloud = parseRaw(crazy.getData(KEY));

  // Merge cloud + local keeping highest unlocked progress
  if (!local && !cloud) return { ...DEFAULT_SAVE };
  const merged: SaveStats = {
    bestScore: Math.max(local?.bestScore || 0, cloud?.bestScore || 0),
    bestMass: Math.max(18, local?.bestMass || 0, cloud?.bestMass || 0),
    maxSector: Math.max(1, local?.maxSector || 1, cloud?.maxSector || 1),
    planetsTotal: Math.max(local?.planetsTotal || 0, cloud?.planetsTotal || 0),
    runs: Math.max(local?.runs || 0, cloud?.runs || 0),
    selectedSkin: cloud?.selectedSkin || local?.selectedSkin || 'ice',
    activeRun: cloud?.activeRun || local?.activeRun || null,
  };
  return merged;
}

export function writeSave(next: SaveStats): void {
  const payload = JSON.stringify(next);
  try {
    window.localStorage.setItem(KEY, payload);
  } catch {
    // Ignore storage quota or private iframe errors
  }
  crazy.setData(KEY, payload);
}

export function recordRunProgress(
  score: number,
  mass: number,
  sector: number,
  planetsAdded = 0,
  activeRun?: ActiveRunCheckpoint | null,
): SaveStats {
  const cur = loadSave();
  const updated: SaveStats = {
    bestScore: Math.max(cur.bestScore, Math.floor(score)),
    bestMass: Math.max(cur.bestMass, Math.round(mass)),
    maxSector: Math.max(cur.maxSector, sector),
    planetsTotal: cur.planetsTotal + planetsAdded,
    runs: cur.runs,
    selectedSkin: cur.selectedSkin,
    activeRun: activeRun !== undefined ? activeRun : cur.activeRun,
  };
  writeSave(updated);
  return updated;
}

export function clearActiveCheckpoint(): SaveStats {
  const cur = loadSave();
  cur.activeRun = null;
  writeSave(cur);
  return cur;
}

export function incrementRuns(): SaveStats {
  const cur = loadSave();
  cur.runs += 1;
  writeSave(cur);
  return cur;
}

export function setSelectedSkin(skinId: string): SaveStats {
  const cur = loadSave();
  cur.selectedSkin = skinId;
  writeSave(cur);
  return cur;
}
