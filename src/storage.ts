import { crazy } from './engine/crazy';

export type DifficultyMode = 'easy' | 'hard' | 'brutal';

export interface ActiveRunCheckpoint {
  level: number;
  score: number;
  playerLevel: number;
  xp: number;
  xpNeed: number;
  mutRanks: Record<string, number>;
  difficulty?: DifficultyMode;
}

export interface MetaUpgrades {
  hull: number;
  mass: number;
  boost: number;
  magnet: number;
  orbiter: number;
  blaze: number;
}

export interface MetaUpgradeDef {
  id: keyof MetaUpgrades;
  name: string;
  desc: string;
  maxRank: number;
  baseCost: number;
  costStep: number;
}

export const META_UPGRADES: MetaUpgradeDef[] = [
  { id: 'hull', name: 'TITAN HULL', desc: '+15 Max Hull HP per rank', maxRank: 5, baseCost: 15, costStep: 15 },
  { id: 'mass', name: 'DENSE CORE', desc: '+2.5 Starting Mass per rank', maxRank: 5, baseCost: 20, costStep: 20 },
  { id: 'boost', name: 'FUSION TANK', desc: '+12% Boost Recharge per rank', maxRank: 5, baseCost: 18, costStep: 18 },
  { id: 'magnet', name: 'VOID SIPHON', desc: '+12px Pull Radius per rank', maxRank: 5, baseCost: 22, costStep: 22 },
  { id: 'orbiter', name: 'ORBITAL MOONS', desc: '+1 orbiting moon striker', maxRank: 4, baseCost: 30, costStep: 30 },
  { id: 'blaze', name: 'PLASMA WAKE', desc: 'Boosting drops plasma mines', maxRank: 3, baseCost: 35, costStep: 35 },
];

export interface SaveStats {
  schemaVersion?: number;
  bestScore: number;
  bestMass: number;
  maxSector: number;
  planetsTotal: number;
  runs: number;
  crystals: number;
  metaRanks: MetaUpgrades;
  onboardingDone: boolean;
  selectedSkin: string;
  difficulty?: DifficultyMode;
  activeRun: ActiveRunCheckpoint | null;
  updatedAt?: number;
}

const KEY = 'roche_limit_save_v1';

const DEFAULT_META: MetaUpgrades = { hull: 0, mass: 0, boost: 0, magnet: 0, orbiter: 0, blaze: 0 };

const DEFAULT_SAVE: SaveStats = {
  bestScore: 0,
  bestMass: 18,
  maxSector: 1,
  planetsTotal: 0,
  runs: 0,
  crystals: 0,
  metaRanks: { ...DEFAULT_META },
  onboardingDone: false,
  selectedSkin: 'ice',
  difficulty: 'easy',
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
  if (!local && !cloud) return { ...DEFAULT_SAVE, metaRanks: { ...DEFAULT_META } };
  const lMeta = local?.metaRanks;
  const cMeta = cloud?.metaRanks;
  const localTs = Number(local?.updatedAt || 0);
  const cloudTs = Number(cloud?.updatedAt || 0);
  const metaWeight = (s: Partial<SaveStats> | null) => {
    if (!s) return -1;
    const m = s.metaRanks;
    const ranks = (m?.hull || 0) + (m?.mass || 0) + (m?.boost || 0) + (m?.magnet || 0) + (m?.orbiter || 0) + (m?.blaze || 0);
    return (s.crystals || 0) + ranks * 50 + (s.activeRun ? 10 : 0);
  };
  const localEmpty =
    !local ||
    ((local.runs || 0) === 0 &&
      (local.crystals || 0) === 0 &&
      (local.planetsTotal || 0) === 0 &&
      !local.activeRun &&
      metaWeight(local) <= 0);
  const cloudPopulated =
    !!cloud &&
    ((cloud.runs || 0) > 0 ||
      (cloud.crystals || 0) > 0 ||
      (cloud.planetsTotal || 0) > 0 ||
      !!cloud.activeRun ||
      metaWeight(cloud) > 0);
  const preferCloud = cloud
    ? !local || (localEmpty && cloudPopulated)
      ? true
      : localTs === 0 && cloudTs === 0
        ? metaWeight(cloud) >= metaWeight(local)
        : cloudTs >= localTs
    : false;
  const merged: SaveStats = {
    bestScore: Math.max(local?.bestScore || 0, cloud?.bestScore || 0),
    bestMass: Math.max(18, local?.bestMass || 0, cloud?.bestMass || 0),
    maxSector: Math.max(1, local?.maxSector || 1, cloud?.maxSector || 1),
    planetsTotal: Math.max(local?.planetsTotal || 0, cloud?.planetsTotal || 0),
    runs: Math.max(local?.runs || 0, cloud?.runs || 0),
    crystals: preferCloud ? (cloud?.crystals ?? local?.crystals ?? 0) : (local?.crystals ?? cloud?.crystals ?? 0),
    metaRanks: {
      hull: Math.max(lMeta?.hull || 0, cMeta?.hull || 0),
      mass: Math.max(lMeta?.mass || 0, cMeta?.mass || 0),
      boost: Math.max(lMeta?.boost || 0, cMeta?.boost || 0),
      magnet: Math.max(lMeta?.magnet || 0, cMeta?.magnet || 0),
      orbiter: Math.max(lMeta?.orbiter || 0, cMeta?.orbiter || 0),
      blaze: Math.max(lMeta?.blaze || 0, cMeta?.blaze || 0),
    },
    onboardingDone: !!(local?.onboardingDone || cloud?.onboardingDone),
    selectedSkin: (preferCloud ? cloud?.selectedSkin || local?.selectedSkin : local?.selectedSkin || cloud?.selectedSkin) || 'ice',
    difficulty: (preferCloud ? cloud?.difficulty || local?.difficulty : local?.difficulty || cloud?.difficulty) || 'easy',
    activeRun: preferCloud ? (cloud?.activeRun ?? null) : (local?.activeRun ?? null),
    updatedAt: Math.max(localTs, cloudTs),
  };
  return merged;
}

export function writeSave(next: SaveStats): void {
  next.schemaVersion = 1;
  next.updatedAt = Date.now();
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
    crystals: cur.crystals,
    metaRanks: cur.metaRanks,
    onboardingDone: cur.onboardingDone,
    selectedSkin: cur.selectedSkin,
    difficulty: cur.difficulty || 'easy',
    activeRun: activeRun !== undefined ? activeRun : cur.activeRun,
  };
  writeSave(updated);
  return updated;
}

export function addCrystals(amount: number): SaveStats {
  const cur = loadSave();
  cur.crystals = Math.max(0, cur.crystals + Math.round(amount));
  writeSave(cur);
  return cur;
}

export function buyMetaUpgrade(id: keyof MetaUpgrades): { ok: boolean; save: SaveStats } {
  const cur = loadSave();
  const def = META_UPGRADES.find((u) => u.id === id);
  if (!def) return { ok: false, save: cur };
  const rank = cur.metaRanks[id] || 0;
  if (rank >= def.maxRank) return { ok: false, save: cur };
  const cost = def.baseCost + rank * def.costStep;
  if (cur.crystals < cost) return { ok: false, save: cur };
  cur.crystals -= cost;
  cur.metaRanks[id] = rank + 1;
  writeSave(cur);
  return { ok: true, save: cur };
}

export function markOnboardingDone(): SaveStats {
  const cur = loadSave();
  if (!cur.onboardingDone) {
    cur.onboardingDone = true;
    writeSave(cur);
  }
  return cur;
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

export function setDifficulty(mode: DifficultyMode): SaveStats {
  const cur = loadSave();
  cur.difficulty = mode;
  writeSave(cur);
  return cur;
}
