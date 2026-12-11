export interface MutationCard {
  id: string;
  name: string;
  desc: string;
  color: string;
  icon: string;
  maxRank: number;
}

export const CARDS: MutationCard[] = [
  {
    id: 'thruster',
    name: 'ION THRUSTER',
    desc: '+10% cruise & boost speed, +35% faster boost recharge',
    color: '#22d3ee',
    icon: '>>',
    maxRank: 5,
  },
  {
    id: 'magnet',
    name: 'GRAV-SIPHON',
    desc: 'While moving, pulls smaller asteroids & shards farther',
    color: '#a855f7',
    icon: '@',
    maxRank: 5,
  },
  {
    id: 'orbiter',
    name: 'ORBITAL MOONS',
    desc: '+1 orbital moonlet that chips edible bodies & planets',
    color: '#f59e0b',
    icon: 'o',
    maxRank: 4,
  },
  {
    id: 'splinter',
    name: 'KINETIC BURST',
    desc: 'Absorbed asteroids & hunters drop 1 high-XP bonus shard',
    color: '#fb7185',
    icon: '*',
    maxRank: 4,
  },
  {
    id: 'armor',
    name: 'IRON CRUST',
    desc: '+35 max hull HP, instant +35 heal & less collision damage',
    color: '#38bdf8',
    icon: '#',
    maxRank: 5,
  },
  {
    id: 'blaze',
    name: 'PLASMA WAKE',
    desc: 'Boosting drops plasma mines behind your core',
    color: '#f97316',
    icon: '+',
    maxRank: 4,
  },
];

export interface CoreSkin {
  id: string;
  name: string;
  tint: number;
  trail: number;
  hex: string;
  unlockPlanets?: number;
  unlockLevel?: number;
  unlockText: string;
}

export const SKINS: CoreSkin[] = [
  { id: 'ice', name: 'ICE CORE', tint: 0x7dd3fc, trail: 0x38bdf8, hex: '#38bdf8', unlockText: 'Unlocked' },
  { id: 'solar', name: 'SOLAR FLARE', tint: 0xfde047, trail: 0xf59e0b, hex: '#f59e0b', unlockPlanets: 2, unlockText: 'Crack 2 Planets' },
  { id: 'venom', name: 'TOXIC NEBULA', tint: 0x86efac, trail: 0x22c55e, hex: '#22c55e', unlockLevel: 3, unlockText: 'Reach LV 3' },
  { id: 'crimson', name: 'CRIMSON NOVA', tint: 0xfda4af, trail: 0xf43f5e, hex: '#f43f5e', unlockPlanets: 6, unlockText: 'Crack 6 Planets' },
  { id: 'void', name: 'VOID AMETHYST', tint: 0xe9d5ff, trail: 0xc084fc, hex: '#c084fc', unlockLevel: 10, unlockText: 'Reach LV 10' },
  { id: 'prism', name: 'OMEGA PRISM', tint: 0xfbcfe8, trail: 0xf472b6, hex: '#f472b6', unlockLevel: 25, unlockText: 'Reach LV 25' },
];

export interface PlanetSpec {
  id: string;
  name: string;
  x: number;
  y: number;
  radius: number;
  hp: number;
  massReq: number;
  tint: number;
  wellColor: [number, number, number];
  rocheMult: number;
  isBoss?: boolean;
}

export interface BiomeStyle {
  name: string;
  bgColor: number;
  nebulaTint: number;
  nebulaAlpha: number;
  nebulaScale: number;
  gridColor: number;
  borderColor: number;
  starColorA: number;
  starColorB: number;
}

export interface LevelConfig {
  level: number;
  startMass: number;
  foodCount: number;
  hunterCount: number;
  hunterSpeedMult: number;
  planetCount: number;
  biome: BiomeStyle;
  planets: PlanetSpec[];
}

export const ARENA_RADIUS = 1650;
export const MAX_GALAXY_LEVEL = 100;

const BIOMES: BiomeStyle[] = [
  {
    name: 'BOREAL NEBULA',
    bgColor: 0x050814,
    nebulaTint: 0x93c5fd,
    nebulaAlpha: 0.54,
    nebulaScale: 1.0,
    gridColor: 0x1e293b,
    borderColor: 0x38bdf8,
    starColorA: 0xe0f2fe,
    starColorB: 0x38bdf8,
  },
  {
    name: 'SOLAR FURNACE',
    bgColor: 0x130805,
    nebulaTint: 0xfdba74,
    nebulaAlpha: 0.56,
    nebulaScale: 1.15,
    gridColor: 0x3b1c10,
    borderColor: 0xf97316,
    starColorA: 0xfef3c7,
    starColorB: 0xfb923c,
  },
  {
    name: 'EMERALD ABYSS',
    bgColor: 0x03110d,
    nebulaTint: 0x6ee7b7,
    nebulaAlpha: 0.52,
    nebulaScale: 1.08,
    gridColor: 0x103329,
    borderColor: 0x34d399,
    starColorA: 0xd1fae5,
    starColorB: 0x2dd4bf,
  },
  {
    name: 'AMETHYST VORTEX',
    bgColor: 0x0b0518,
    nebulaTint: 0xd8b4fe,
    nebulaAlpha: 0.58,
    nebulaScale: 1.22,
    gridColor: 0x2a1647,
    borderColor: 0xc084fc,
    starColorA: 0xf3e8ff,
    starColorB: 0xe879f9,
  },
  {
    name: 'CRIMSON STORM',
    bgColor: 0x15040a,
    nebulaTint: 0xfda4af,
    nebulaAlpha: 0.54,
    nebulaScale: 1.12,
    gridColor: 0x3f1221,
    borderColor: 0xf43f5e,
    starColorA: 0xffe4e6,
    starColorB: 0xfb7185,
  },
  {
    name: 'SIDEREAL ICE',
    bgColor: 0x04111a,
    nebulaTint: 0xa5f3fc,
    nebulaAlpha: 0.55,
    nebulaScale: 0.94,
    gridColor: 0x133346,
    borderColor: 0x22d3ee,
    starColorA: 0xffffff,
    starColorB: 0x67e8f9,
  },
  {
    name: 'GOLDEN EYE',
    bgColor: 0x120e03,
    nebulaTint: 0xfef08a,
    nebulaAlpha: 0.5,
    nebulaScale: 1.28,
    gridColor: 0x362d0d,
    borderColor: 0xfacc15,
    starColorA: 0xfef9c3,
    starColorB: 0xfbbf24,
  },
  {
    name: 'EVENT HORIZON',
    bgColor: 0x0d0414,
    nebulaTint: 0xf0abfc,
    nebulaAlpha: 0.56,
    nebulaScale: 1.18,
    gridColor: 0x331442,
    borderColor: 0xe879f9,
    starColorA: 0xfaf5ff,
    starColorB: 0x38bdf8,
  },
];

const PLANET_PALETTES: { name: string; tint: number; well: [number, number, number] }[] = [
  { name: 'VESTA', tint: 0xdbeafe, well: [0.16, 0.72, 1.0] },
  { name: 'PYROX', tint: 0xfed7aa, well: [1.0, 0.48, 0.14] },
  { name: 'CRYOS', tint: 0xa5f3fc, well: [0.14, 0.92, 0.88] },
  { name: 'MAGMA', tint: 0xfecdd3, well: [0.98, 0.24, 0.45] },
  { name: 'HYPERION', tint: 0xe9d5ff, well: [0.72, 0.36, 1.0] },
  { name: 'AURELIA', tint: 0xfef08a, well: [0.98, 0.82, 0.22] },
  { name: 'KRONOS', tint: 0xbae6fd, well: [0.24, 0.65, 1.0] },
  { name: 'TARTARUS', tint: 0xfda4af, well: [0.96, 0.28, 0.38] },
  { name: 'SOLARIS', tint: 0xd9f99d, well: [0.45, 0.95, 0.35] },
  { name: 'OMEGA', tint: 0xf5d0fe, well: [0.92, 0.35, 0.96] },
];

export function buildLevelConfig(level: number): LevelConfig {
  const lv = Math.max(1, Math.min(MAX_GALAXY_LEVEL, level));
  // Smooth start mass progression (keeps you feeling stronger each level without instant chaos)
  const startMass = Math.round(18 + (lv - 1) * 0.65);

  // Planets gradually ramp from 2 (Lv 1-3) -> 3 (Lv 4-14) -> 4 (Lv 15-40) -> 5 (Lv 41-100)
  const planetCount = lv <= 3 ? 2 : lv <= 14 ? 3 : lv <= 40 ? 4 : 5;

  // Balanced, readable entity counts (no screen spam!)
  const foodCount = Math.round(28 + Math.min(12, lv * 0.14));
  const hunterCount = Math.round(3 + Math.min(4, Math.floor(lv / 20)));
  const hunterSpeedMult = 0.86 + Math.min(0.44, (lv - 1) * 0.0046);

  const hpScale = 1 + (lv - 1) * 0.042;
  const reqScale = 1 + (lv - 1) * 0.022;

  const planets: PlanetSpec[] = [];
  for (let i = 0; i < planetCount; i++) {
    const isBoss = lv % 10 === 0 && i === planetCount - 1;
    const angle = (i / planetCount) * Math.PI * 2 + lv * 0.65;
    const dist = Math.min(ARENA_RADIUS - 280, 440 + i * 210);
    const pal = PLANET_PALETTES[(lv + i * 2) % PLANET_PALETTES.length];
    const radius = Math.min(108, (isBoss ? 58 : 42) + i * 10 + Math.floor(lv * 0.12));
    const req = Math.round(((28 + i * 20) * reqScale + startMass * 0.35) * (isBoss ? 1.18 : 1));
    const hp = Math.round((80 + i * 55) * hpScale * (isBoss ? 1.45 : 1));

    planets.push({
      id: `lv${lv}_p${i + 1}`,
      name: isBoss ? `TITAN ${pal.name}-${lv}` : `${pal.name}-${lv}`,
      x: Math.round(Math.cos(angle) * dist),
      y: Math.round(Math.sin(angle) * dist),
      radius,
      hp,
      massReq: req,
      tint: pal.tint,
      wellColor: pal.well,
      rocheMult: 1.85 + i * 0.05,
      isBoss,
    });
  }

  return {
    level: lv,
    startMass,
    foodCount,
    hunterCount,
    hunterSpeedMult,
    planetCount,
    biome: BIOMES[(lv - 1) % BIOMES.length],
    planets,
  };
}

export interface DifficultyConfig {
  id: 'easy' | 'hard' | 'brutal';
  label: string;
  badge: string;
  desc: string;
  color: string;
  hunterSpeedScale: number;
  hunterCountBonus: number;
  lasers: boolean;
  laserInterval: number;
  timedMutations: boolean;
  mutationDuration: number;
  noMutations: boolean;
  allPlanetPulses: boolean;
  crystalMult: number;
  scoreMult: number;
}

export const DIFFICULTIES: Record<'easy' | 'hard' | 'brutal', DifficultyConfig> = {
  easy: {
    id: 'easy',
    label: 'CLASSIC',
    badge: '1x 💎',
    desc: 'Original balanced progression & permanent run mutations',
    color: '#38bdf8',
    hunterSpeedScale: 1,
    hunterCountBonus: 0,
    lasers: false,
    laserInterval: 999,
    timedMutations: false,
    mutationDuration: 0,
    noMutations: false,
    allPlanetPulses: false,
    crystalMult: 1,
    scoreMult: 1,
  },
  hard: {
    id: 'hard',
    label: 'OVERCLOCK',
    badge: '1.5x 💎',
    desc: 'Faster hunters, telegraphed lasers & 45s timed mutations',
    color: '#f59e0b',
    hunterSpeedScale: 1.24,
    hunterCountBonus: 2,
    lasers: true,
    laserInterval: 3.1,
    timedMutations: true,
    mutationDuration: 45,
    noMutations: false,
    allPlanetPulses: false,
    crystalMult: 1.5,
    scoreMult: 1.5,
  },
  brutal: {
    id: 'brutal',
    label: 'BRUTAL',
    badge: '2x 💎',
    desc: 'No in-game cards (Hangar only!), lasers & planet shockwaves',
    color: '#f43f5e',
    hunterSpeedScale: 1.38,
    hunterCountBonus: 3,
    lasers: true,
    laserInterval: 2.1,
    timedMutations: false,
    mutationDuration: 0,
    noMutations: true,
    allPlanetPulses: true,
    crystalMult: 2,
    scoreMult: 2,
  },
};
