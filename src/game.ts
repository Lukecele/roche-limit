import {
  Application,
  Assets,
  Container,
  Filter,
  Graphics,
  Mesh,
  Sprite,
  Text,
  Texture,
  TilingSprite,
} from 'pixi.js';
import RAPIER from '@dimforge/rapier2d-compat';
import gsap from 'gsap';
import { createGravityWellMesh, createShockwaveFilter } from './engine/shaders';
import { ParticlePool } from './engine/particles';
import { audio } from './engine/audio';
import {
  ARENA_RADIUS,
  buildLevelConfig,
  CARDS,
  CoreSkin,
  DIFFICULTIES,
  DifficultyConfig,
  LevelConfig,
  MAX_GALAXY_LEVEL,
  PlanetSpec,
  SKINS,
} from './cards';
import { crazy } from './engine/crazy';
import { ng, NG_MEDALS } from './engine/ng';
import {
  addCrystals,
  buyMetaUpgrade,
  clearActiveCheckpoint,
  DifficultyMode,
  incrementRuns,
  loadSave,
  markOnboardingDone,
  META_UPGRADES,
  recordRunProgress,
  SaveStats,
  setDifficulty,
  setSelectedSkin,
} from './storage';

interface EntityBase {
  id: number;
  kind: 'asteroid' | 'hunter' | 'shard' | 'planet' | 'mine' | 'heal' | 'crystal' | 'nova';
  variant?: 'normal' | 'comet' | 'volatile';
  sprite: Sprite | Container;
  body: RAPIER.RigidBody;
  radius: number;
  massScore: number;
  hp: number;
  maxHp: number;
  ring?: Graphics;
  ringColor?: number;
  vxAi?: number;
  vyAi?: number;
  aiCooldown?: number;
  ttl?: number;
  armedAt?: number;
}

interface FloatTextItem {
  text: Text;
  vy: number;
  life: number;
  maxLife: number;
}

interface PlanetEntity extends EntityBase {
  kind: 'planet';
  spec: PlanetSpec;
  well: { mesh: Mesh<any, any>; update: (t: number) => void; destroy: () => void };
  label: Text;
  crackRing: Graphics;
  ringGold?: Graphics;
  lastHpLabel?: number;
  lastCanCrack?: boolean;
  slingshotCooldownUntil?: number;
}

interface HunterEntity extends EntityBase {
  kind: 'hunter';
  label: Text;
}

export class RocheGame {
  private app!: Application;
  private world!: RAPIER.World;
  private eventQueue!: RAPIER.EventQueue;
  private textures: Record<string, Texture> = {};

  private bgLayer = new Container();
  private worldLayer = new Container();
  private wellLayer = new Container();
  private entityLayer = new Container();
  private vfxLayer = new Container();
  private uiWorldLayer = new Container();
  private radarLayer = new Container();

  private nebula!: TilingSprite;
  private starfieldGfx = new Graphics();
  private dustGfx = new Graphics();
  private trailGfx = new Graphics();
  private borderGfx = new Graphics();
  private radarGfx = new Graphics();
  private particles = new ParticlePool();
  private shockFilter!: Filter;

  private entities = new Map<number, EntityBase>();
  private handleToId = new Map<number, number>();
  private planets: PlanetEntity[] = [];
  private moonlets: { sprite: Sprite; angle: number }[] = [];

  private playerBody!: RAPIER.RigidBody;
  private playerCollider!: RAPIER.Collider;
  private playerContainer = new Container();
  private playerSprite!: Sprite;
  private playerAura = new Graphics();
  private playerMass = 18;
  private playerRadius = 17;
  private playerHp = 100;
  private playerMaxHp = 100;
  private boostFuel = 100;
  private boosting = false;
  private pointerDown = false;
  private spaceDown = false;
  private keysDown = new Set<string>();
  private pointerScreen = { x: 0, y: 0 };
  private pointerActive = false;
  private steerPointerId: number | null = null;
  private boostPointerId: number | null = null;
  private hitstopTimer = 0;
  private slingshotBoostTimer = 0;
  private betweenLevels = false;
  private moonVfxCooldown = 0;
  private planetContactCooldown = new Map<number, number>();
  private minePlanetCooldown = new Map<number, number>();
  private lastToastAt = new Map<string, number>();

  private xp = 0;
  private xpNeed = 38;
  private level = 1;
  private sector = 1;
  private levelCfg: LevelConfig = buildLevelConfig(1);
  private modalLockUntil = 0;
  private score = 0;
  private devouredCount = 0;
  private planetsCracked = 0;
  private combo = 0;
  private comboTimer = 0;
  private overdriveTimer = 0;
  private dustStreak = 0;
  private dustMotes: { x: number; y: number; color: number }[] = [];
  private specialSpawnTimer = 0;
  private invulnTimer = 0;
  private mineTimer = 0;
  private spawnTimer = 0;
  private bossPulseTimer = 0;
  private onboardStep = 3;
  private onboardTimer = 0;
  private onboardMoved = 0;
  private onboardBoosted = 0;
  private ringUpdateAccum = 0;
  private saveStats: SaveStats = loadSave();

  private mutRanks: Record<string, number> = {};
  private mutTimers: Record<string, number> = {};
  private difficulty: DifficultyMode = 'easy';
  private skillBarAccum = 0;
  private laserGfx = new Graphics();
  private lasers: Array<{ x1: number; y1: number; x2: number; y2: number; timer: number; maxCharge: number; fired: boolean; dmg: number }> = [];
  private laserSpawnTimer = 0;
  private trailPoints: { x: number; y: number }[] = [];
  private floatTexts: FloatTextItem[] = [];

  private camX = 0;
  private camY = 0;
  private camZoom = 1.05;
  private shakeAmp = 0;
  private shockTime = 10;
  private shockStrength = 0;
  private timeSec = 0;
  private paused = false;
  private userPaused = false;
  private inIntro = true;
  private dead = false;
  private nextId = 1;
  private adInFlight = false;
  private lastMidgameAt = 0;
  private pendingCrystals = 0;
  private pendingPlanets = 0;
  private hudSyncAccum = 0;
  private minimapAccum = 0;
  private lastAutoSaveAt = 0;
  private hangarCooldownTimer: number | null = null;

  // Cached HUD refs
  private hudSector!: HTMLElement;
  private hudMass!: HTMLElement;
  private hudScale!: HTMLElement;
  private hudPlanets!: HTMLElement;
  private hudScore!: HTMLElement;
  private hudCrystals!: HTMLElement;
  private hudHpFill!: HTMLElement;
  private hudHpVal!: HTMLElement;
  private hudBoostFill!: HTMLElement;
  private hudBoostVal!: HTMLElement;
  private hudHint!: HTMLElement;
  private skillBar!: HTMLElement;
  private comboBadge!: HTMLElement;
  private minimapCtx!: CanvasRenderingContext2D;
  private onboardPill!: HTMLElement;
  private toastBox!: HTMLElement;
  private modalBox!: HTMLElement;
  private dangerVignette!: HTMLElement;

  constructor(private root: HTMLElement) {}

  async start(): Promise<void> {
    this.mountDom();
    try {
      const wrap = document.getElementById('canvas-wrap')!;
      this.app = new Application();
      const fontsReady = document.fonts
        ? Promise.race([
            Promise.all([
              document.fonts.load('700 12px "Space Grotesk"'),
              document.fonts.load('700 10px "JetBrains Mono"'),
              document.fonts.ready,
            ]).catch(() => {}),
            new Promise<void>((r) => setTimeout(r, 600)),
          ])
        : Promise.resolve();

      await Promise.all([
        crazy.init(
          (sdkMuted) => {
            audio.setForcedMute(sdkMuted);
            const btn = document.getElementById('btn-audio') as HTMLButtonElement | null;
            if (btn) {
              btn.textContent = sdkMuted ? 'MUTED (CG)' : audio.isEnabled() ? 'AUDIO ON' : 'AUDIO OFF';
            }
          },
          () => {
            this.saveStats = loadSave();
            if (this.hudSector && this.playerBody) this.syncHud();
            if (this.inIntro && document.getElementById('btn-start-game')) {
              this.showIntroOverlay();
            }
          },
        ),
        RAPIER.init(),
        this.app.init({
          resizeTo: wrap,
          backgroundColor: 0x050814,
          antialias: true,
          resolution: Math.min(window.devicePixelRatio || 1, window.matchMedia?.('(pointer: coarse)').matches ? 1.5 : 2),
          autoDensity: true,
        }),
        this.loadTextures(),
        fontsReady,
        Promise.race([ng.init().catch(() => {}), new Promise<void>((r) => setTimeout(r, 2500))]),
      ]);

      this.saveStats = loadSave();
      wrap.appendChild(this.app.canvas);

      this.nebula = new TilingSprite({
        texture: this.textures.nebula,
        width: this.app.screen.width,
        height: this.app.screen.height,
      });
      this.nebula.alpha = 0.52;
      this.bgLayer.addChild(this.nebula, this.starfieldGfx);

      this.shockFilter = createShockwaveFilter();
      this.worldLayer.filters = null;

      this.particles.init(this.app.renderer);
      this.worldLayer.addChild(
        this.borderGfx,
        this.wellLayer,
        this.dustGfx,
        this.trailGfx,
        this.entityLayer,
        this.vfxLayer,
        this.uiWorldLayer,
      );
      this.vfxLayer.addChild(this.particles.container, this.laserGfx);
      this.radarLayer.addChild(this.radarGfx);

      this.app.stage.addChild(this.bgLayer, this.worldLayer, this.radarLayer);

      this.cacheHudDom();
      this.bindInputs();

      const syncViewportSize = () => {
        const w = Math.max(240, wrap.clientWidth || window.innerWidth);
        const h = Math.max(200, wrap.clientHeight || window.innerHeight);
        this.app.renderer.resize(w, h);
        if (this.nebula) {
          this.nebula.width = w;
          this.nebula.height = h;
        }
      };
      const onRotateOrResize = () => {
        syncViewportSize();
        setTimeout(syncViewportSize, 120);
        setTimeout(syncViewportSize, 320);
      };
      window.addEventListener('resize', onRotateOrResize);
      window.addEventListener('orientationchange', onRotateOrResize);
      window.visualViewport?.addEventListener('resize', onRotateOrResize);

      this.startNewRun(true);
      this.app.ticker.add((t) => this.tick(Math.min(t.deltaMS / 1000, 0.05)));
    } finally {
      crazy.loadingStop();
    }
  }

  private mountDom(): void {
    this.root.innerHTML = `
      <div id="canvas-wrap"></div>
      <div id="danger-vignette"></div>
      <div id="hud">
        <div class="hud-top">
          <div class="hud-pill">
            <span class="tag-sec" id="hud-sector">LV 1/100</span>
            <span class="tag-sec" id="hud-mass">18 MASS</span>
            <span id="hud-scale">R 17</span>
            <span id="hud-planets">PLANETS 0/2</span>
            <span class="vel" id="hud-score">SCORE 0</span>
            <span class="vel" id="hud-crystals" style="color:#fde047;pointer-events:auto;cursor:pointer;" title="Open Star Hangar">💎 0</span>
          </div>
          <div class="hud-center">
            <div class="bar-row">
              <span>HULL</span>
              <div class="bar"><i id="hud-hp-fill" style="width:100%;background:linear-gradient(90deg,#f43f5e,#22c55e)"></i></div>
              <b id="hud-hp-val">100</b>
            </div>
            <div class="bar-row">
              <span>BOOST</span>
              <div class="bar"><i id="hud-boost-fill" style="width:100%;background:linear-gradient(90deg,#0284c7,#22d3ee)"></i></div>
              <b id="hud-boost-val">100%</b>
            </div>
          </div>
          <div class="hud-actions">
            <button id="btn-hud-hangar" style="border-color:rgba(250,204,21,0.5);color:#fde047;" title="Open Star Hangar">⚙ HANGAR</button>
            <button id="btn-pause" title="Pause (P)">⏸ PAUSE (P)</button>
            <button id="btn-audio" title="Toggle music &amp; SFX">AUDIO ON</button>
            <button id="btn-restart" title="Restart run (R)">RESET</button>
          </div>
        </div>
        <div class="hud-bottom">
          <div style="display:flex;flex-direction:column;gap:8px;align-items:flex-start;">
            <div class="combo-badge" id="combo-badge">COMBO x2</div>
            <div class="skill-bar" id="skill-bar"></div>
          </div>
          <div class="hud-hint" id="hud-hint">STEER: MOUSE/WASD • BOOST: CLICK/SPACE • PAUSE: P</div>
          <div style="display:flex;align-items:flex-end;gap:10px;">
            <button id="btn-touch-boost" class="btn-touch-boost">HOLD<br/>BOOST</button>
            <canvas id="minimap" width="128" height="128"></canvas>
          </div>
        </div>
      </div>
      <div id="onboard-pill"></div>
      <div id="toast-box"></div>
      <div id="modal-box"></div>
    `;
  }

  private async loadTextures(): Promise<void> {
    const paths: Record<string, string> = {
      nebula: './assets/nebula.jpg',
      planet: './assets/planet.png',
      asteroid: './assets/asteroid.png',
      core: './assets/station_core.png',
      wing: './assets/station_wing.png',
      turret: './assets/turret.png',
      shard0: './assets/shard_0.png',
      shard1: './assets/shard_1.png',
      shard2: './assets/shard_2.png',
      shard3: './assets/shard_3.png',
      shard4: './assets/shard_4.png',
      shard5: './assets/shard_5.png',
    };
    const entries = await Promise.all(
      Object.entries(paths).map(async ([k, url]) => [k, await Assets.load<Texture>(url)] as const),
    );
    for (const [k, tex] of entries) this.textures[k] = tex;
  }

  private cacheHudDom(): void {
    this.hudSector = document.getElementById('hud-sector')!;
    this.hudMass = document.getElementById('hud-mass')!;
    this.hudScale = document.getElementById('hud-scale')!;
    this.hudPlanets = document.getElementById('hud-planets')!;
    this.hudScore = document.getElementById('hud-score')!;
    this.hudCrystals = document.getElementById('hud-crystals')!;
    this.hudCrystals.addEventListener('click', () => {
      if (this.inIntro || this.dead || this.paused) return;
      this.clearActiveInputs();
      this.userPaused = true;
      this.paused = true;
      crazy.gameplayStop();
      this.showHangarOverlay('game');
    });
    this.hudHpFill = document.getElementById('hud-hp-fill')!;
    this.hudHpVal = document.getElementById('hud-hp-val')!;
    this.hudBoostFill = document.getElementById('hud-boost-fill')!;
    this.hudBoostVal = document.getElementById('hud-boost-val')!;
    this.hudHint = document.getElementById('hud-hint')!;
    this.skillBar = document.getElementById('skill-bar')!;
    this.comboBadge = document.getElementById('combo-badge')!;
    this.minimapCtx = (document.getElementById('minimap') as HTMLCanvasElement).getContext('2d')!;
    this.onboardPill = document.getElementById('onboard-pill')!;
    this.toastBox = document.getElementById('toast-box')!;
    this.modalBox = document.getElementById('modal-box')!;
    this.dangerVignette = document.getElementById('danger-vignette')!;

    document.getElementById('btn-hud-hangar')!.addEventListener('click', (e) => {
      (e.currentTarget as HTMLElement)?.blur?.();
      if (this.inIntro || this.dead || this.paused) return;
      this.clearActiveInputs();
      this.userPaused = true;
      this.paused = true;
      crazy.gameplayStop();
      this.showHangarOverlay('game');
    });
    document.getElementById('btn-pause')!.addEventListener('click', (e) => {
      (e.currentTarget as HTMLElement)?.blur?.();
      this.toggleUserPause();
    });
    const audioBtn = document.getElementById('btn-audio') as HTMLButtonElement;
    if (audio.isForcedMuted()) audioBtn.textContent = 'MUTED (CG)';
    audioBtn.addEventListener('click', (e) => {
      (e.currentTarget as HTMLElement)?.blur?.();
      if (audio.isForcedMuted()) {
        this.toast('AUDIO MUTED BY CRAZYGAMES SETTINGS', '#f59e0b');
        return;
      }
      const next = !audio.isEnabled();
      audio.setEnabled(next);
      audioBtn.textContent = next ? 'AUDIO ON' : 'AUDIO OFF';
    });
    document.getElementById('btn-restart')!.addEventListener('click', (e) => {
      (e.currentTarget as HTMLElement)?.blur?.();
      this.requestRestart();
    });
    const touchBoost = document.getElementById('btn-touch-boost')!;
    touchBoost.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      this.boostPointerId = e.pointerId;
      touchBoost.setPointerCapture?.(e.pointerId);
      this.spaceDown = true;
      touchBoost.classList.add('active');
    });
    const releaseTouchBoost = (e: PointerEvent) => {
      if (e.type !== 'pointercancel' && this.boostPointerId !== null && e.pointerId !== this.boostPointerId) return;
      this.boostPointerId = null;
      this.spaceDown = false;
      touchBoost.classList.remove('active');
    };
    touchBoost.addEventListener('pointerup', releaseTouchBoost);
    touchBoost.addEventListener('pointercancel', releaseTouchBoost);
    touchBoost.addEventListener('pointerleave', releaseTouchBoost);
  }

  private bindInputs(): void {
    const canvas = this.app.canvas;
    this.pointerScreen = { x: this.app.screen.width * 0.65, y: this.app.screen.height * 0.5 };

    canvas.addEventListener('pointermove', (e) => {
      if (e.pointerId === this.boostPointerId) return;
      if (e.pointerType === 'touch' && this.steerPointerId !== null && e.pointerId !== this.steerPointerId) return;
      const rect = canvas.getBoundingClientRect();
      this.pointerScreen.x = e.clientX - rect.left;
      this.pointerScreen.y = e.clientY - rect.top;
      this.pointerActive = true;
    });

    canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    canvas.addEventListener('pointerdown', (e) => {
      if (e.pointerType !== 'touch' && e.button !== 0) return;
      if (document.visibilityState === 'visible') audio.setPageHidden(false);
      audio.startMusic();
      if (e.pointerType === 'touch') {
        if (this.steerPointerId === null) this.steerPointerId = e.pointerId;
      } else {
        this.pointerDown = true;
      }
      const rect = canvas.getBoundingClientRect();
      this.pointerScreen.x = e.clientX - rect.left;
      this.pointerScreen.y = e.clientY - rect.top;
      this.pointerActive = true;
    });

    const releasePointer = (e: PointerEvent) => {
      if (e.pointerType === 'touch') {
        if (this.steerPointerId === e.pointerId) this.steerPointerId = null;
      } else {
        this.pointerDown = false;
      }
    };
    window.addEventListener('pointerup', releasePointer);
    window.addEventListener('pointercancel', releasePointer);

    window.addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) {
        return;
      }
      if (document.visibilityState === 'visible') audio.setPageHidden(false);
      if (this.inIntro && (e.code === 'Enter' || e.code === 'Space')) {
        if (!document.getElementById('btn-start-game') || document.activeElement?.tagName === 'BUTTON') return;
        e.preventDefault();
        (document.getElementById('btn-start-game') as HTMLButtonElement | null)?.click();
        return;
      }
      if (
        e.code === 'Space' ||
        e.code === 'ArrowUp' ||
        e.code === 'ArrowDown' ||
        e.code === 'ArrowLeft' ||
        e.code === 'ArrowRight'
      ) {
        if (document.activeElement?.tagName !== 'INPUT') e.preventDefault();
      }
      if (e.code === 'KeyP' && !this.inIntro && !this.dead) {
        if (!this.paused || this.userPaused) {
          this.toggleUserPause();
        }
        return;
      }
      if (this.inIntro || this.paused || this.dead) return;
      this.keysDown.add(e.code);
      audio.startMusic();
      if (e.code === 'Space' || e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
        this.spaceDown = true;
      }
      if (e.code === 'KeyR') {
        this.requestRestart();
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keysDown.delete(e.code);
      if (e.code === 'Space' || e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
        this.spaceDown = false;
      }
    });

    const autoSave = () => {
      this.saveProgress(false);
    };
    window.addEventListener('pagehide', autoSave);
    window.addEventListener('beforeunload', autoSave);
    const handleWindowHidden = (isVisibilityHidden: boolean) => {
      if (isVisibilityHidden || !this.adInFlight) {
        audio.setPageHidden(true);
      }
      this.clearActiveInputs();
      autoSave();
      if (!this.inIntro && !this.dead && !this.paused && !this.adInFlight) {
        this.toggleUserPause();
      }
    };
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') handleWindowHidden(true);
      else audio.setPageHidden(false);
    });
    window.addEventListener('blur', () => handleWindowHidden(false));
    window.addEventListener('focus', () => {
      if (document.visibilityState === 'visible') audio.setPageHidden(false);
    });
  }

  private clearHangarCooldownTimer(): void {
    if (this.hangarCooldownTimer !== null) {
      window.clearTimeout(this.hangarCooldownTimer);
      this.hangarCooldownTimer = null;
    }
  }

  private startNewRun(showIntro = false): void {
    this.clearHangarCooldownTimer();
    this.flushPendingRewards(true, true);
    this.modalBox.innerHTML = '';
    this.modalBox.style.display = 'none';
    this.paused = false;
    this.userPaused = false;
    this.dead = false;
    this.inIntro = showIntro;
    if (!showIntro) {
      this.saveStats = clearActiveCheckpoint();
      this.saveStats = incrementRuns();
      crazy.gameplayStart();
    } else {
      crazy.gameplayStop();
    }
    for (const pe of this.planets) {
      this.wellLayer.removeChild(pe.well.mesh);
      pe.well.destroy();
    }
    this.entities.clear();
    this.handleToId.clear();
    this.planets = [];
    this.moonlets = [];
    this.trailPoints = [];
    this.floatTexts = [];
    this.difficulty = this.saveStats.difficulty || 'easy';
    this.mutRanks = {};
    this.mutTimers = {};
    this.skillBarAccum = 0;
    this.lasers = [];
    this.laserSpawnTimer = 0;
    this.laserGfx.clear();
    this.planetContactCooldown.clear();
    this.minePlanetCooldown.clear();
    this.hitstopTimer = 0;
    this.slingshotBoostTimer = 0;
    this.betweenLevels = false;
    this.moonVfxCooldown = 0;
    const destroyLayerChildren = (c: Container) => {
      for (const ch of c.removeChildren()) ch.destroy({ children: true });
    };
    destroyLayerChildren(this.wellLayer);
    destroyLayerChildren(this.entityLayer);
    destroyLayerChildren(this.uiWorldLayer);
    this.particles.update(99);

    this.sector = 1;
    this.levelCfg = buildLevelConfig(this.sector);
    const meta = this.saveStats.metaRanks;
    this.playerMass = this.levelCfg.startMass + Math.round((meta.mass || 0) * 2.5);
    this.playerRadius = this.radiusFromMass(this.playerMass);
    this.playerMaxHp = 100 + (meta.hull || 0) * 15;
    this.playerHp = this.playerMaxHp;
    this.boostFuel = 100;
    this.xp = 0;
    this.xpNeed = 48;
    this.level = 1;
    this.score = 0;
    this.devouredCount = 0;
    this.planetsCracked = 0;
    this.combo = 0;
    this.comboTimer = 0;
    this.overdriveTimer = 0;
    this.dustStreak = 0;
    this.dustMotes = [];
    this.specialSpawnTimer = 0;
    this.invulnTimer = 1.5;
    this.mineTimer = 0;
    this.spawnTimer = 0;
    this.lasers = [];
    this.laserSpawnTimer = 0;
    this.laserGfx.clear();
    this.bossPulseTimer = 0;
    this.onboardMoved = 0;
    this.onboardBoosted = 0;
    this.onboardTimer = 0;
    this.onboardStep = !showIntro && !this.saveStats.onboardingDone ? 0 : 3;
    if (this.onboardPill) this.onboardPill.style.display = 'none';
    this.camX = 0;
    this.camY = 0;
    this.camZoom = 1.05;

    this.eventQueue?.free();
    this.world?.free();
    this.world = new RAPIER.World({ x: 0, y: 0 });
    this.eventQueue = new RAPIER.EventQueue(true);

    this.drawArenaBorder();
    this.applyLevelLandscape();
    this.spawnPlayer();
    this.spawnInitialPlanets();
    this.refillFood(this.levelCfg.foodCount);
    this.refillHunters(this.levelCfg.hunterCount + this.diffCfg.hunterCountBonus);
    this.refillDust(42);
    this.syncSkillBar();
    this.syncHud();
    if (showIntro) {
      this.showIntroOverlay();
    } else if (!this.saveStats.onboardingDone) {
      this.renderOnboarding();
    } else {
      this.toast(`LEVEL 1/100 • CRACK ALL ${this.levelCfg.planetCount} PLANETS`, '#22d3ee');
    }
  }

  private get diffCfg(): DifficultyConfig {
    return DIFFICULTIES[this.difficulty];
  }

  private addScaledCrystals(base: number): number {
    const gained = Math.max(1, Math.round(base * this.diffCfg.crystalMult));
    this.pendingCrystals += gained;
    return gained;
  }

  private buildCheckpointPayload() {
    return {
      level: this.sector,
      score: Math.floor(this.score),
      playerLevel: this.level,
      xp: this.xp,
      xpNeed: this.xpNeed,
      mutRanks: { ...this.mutRanks },
      difficulty: this.difficulty,
    };
  }

  private showIntroOverlay(): void {
    this.saveStats = loadSave();
    const cgUser = crazy.getUser();
    const accountHtml = cgUser
      ? `<div class="cg-user-bar"><img id="cg-avatar" alt="" /><span>CLOUD ACCOUNT: <b id="cg-uname"></b></span></div>`
      : crazy.canSignIn()
        ? `<div class="cg-user-bar"><span>GUEST SAVE • SIGN IN FOR CLOUD SYNC</span><button id="btn-cg-signin">SIGN IN</button></div>`
        : '';

    const recHtml =
      this.saveStats.bestScore > 0
        ? `<div class="intro-records">
            <span>BEST SCORE: <b>${this.saveStats.bestScore.toLocaleString()}</b></span>
            <span>BEST MASS: <b>${this.saveStats.bestMass}</b></span>
            <span>MAX LEVEL: <b>${this.saveStats.maxSector}/${MAX_GALAXY_LEVEL}</b></span>
          </div>`
        : '';
    const card = document.createElement('div');
    card.className = 'intro-card';
    const hasSavedRun = !!this.saveStats.activeRun;
    const savedDiff: DifficultyMode = this.saveStats.activeRun?.difficulty || 'easy';
    const rawLv = Number(this.saveStats.activeRun?.level || (this.saveStats.maxSector > 1 ? this.saveStats.maxSector : 0));
    const resumeLv = Number.isFinite(rawLv) && rawLv >= 1 ? Math.min(MAX_GALAXY_LEVEL, Math.floor(rawLv)) : 0;
    const contBtn =
      resumeLv >= 1 && (hasSavedRun || resumeLv > 1)
        ? `<button class="btn-restart" id="btn-continue-max" style="padding:14px 24px;">CONTINUE LV ${resumeLv}${hasSavedRun ? ` • ${DIFFICULTIES[savedDiff].label}` : ''}</button>`
        : '';
    const isSkinUnlocked = (s: CoreSkin) =>
      (!s.unlockPlanets || this.saveStats.planetsTotal >= s.unlockPlanets) &&
      (!s.unlockLevel || this.saveStats.maxSector >= s.unlockLevel);

    const skinsHtml = SKINS.map((s) => {
      const unlocked = isSkinUnlocked(s);
      const active = this.saveStats.selectedSkin === s.id;
      const cls = `skin-pill${active ? ' active' : ''}${unlocked ? '' : ' locked'}`;
      return `<button class="${cls}" data-skin="${s.id}" style="--s:${s.hex}" title="${unlocked ? s.name : 'Unlock: ' + s.unlockText}"><i></i>${unlocked ? s.name : s.unlockText}</button>`;
    }).join('');

    const curDiff: DifficultyMode = this.saveStats.difficulty || 'easy';
    const diffHtml = (['easy', 'hard', 'brutal'] as DifficultyMode[])
      .map((id) => {
        const d = DIFFICULTIES[id];
        return `<button type="button" class="diff-pill${curDiff === id ? ' active' : ''}" data-diff="${id}" style="--d:${d.color}" title="${d.desc}">
          <b>${d.label}</b><span>${d.badge}</span>
        </button>`;
      })
      .join('');

    card.innerHTML = `
      <div class="intro-badge">GALACTIC CAMPAIGN • ${MAX_GALAXY_LEVEL} LEVELS</div>
      <h1 class="intro-title">ROCHE LIMIT</h1>
      <p class="intro-sub">
        Absorb smaller bodies, dodge larger threats &amp; shatter every planet.
      </p>
      <div class="crystal-pill">💎 ${this.saveStats.crystals.toLocaleString()} VOID CRYSTALS</div>
      ${accountHtml}
      ${recHtml}
      <div class="skin-row">${skinsHtml}</div>
      <div class="diff-row">${diffHtml}</div>
      <div style="display:flex;gap:12px;justify-content:center;flex-wrap:wrap;margin-top:8px;">
        <button class="btn-launch" id="btn-start-game">PLAY LEVEL 1</button>
        ${contBtn}
        <button class="btn-hangar" id="btn-open-hangar">⚙ HANGAR</button>
      </div>
      <div style="margin-top:14px;display:flex;gap:14px;justify-content:center;align-items:center;flex-wrap:wrap;">
        ${!crazy.isSdkReady() && !ng.isActive() && !location.hostname.includes('itch') && !location.hostname.includes('hwcdn') ? '<a href="https://luca-celebrano.itch.io/roche-limit" target="_blank" rel="noopener noreferrer" id="btn-support-itch" style="color:#fde047;font-size:12px;font-weight:800;text-decoration:none;border:1px solid rgba(250,204,21,0.4);border-radius:999px;padding:5px 12px;background:rgba(250,204,21,0.1);">💛 Support on itch.io</a>' : ''}
        <button type="button" id="btn-privacy-policy" style="background:none;border:none;color:#94a3b8;font-size:12px;text-decoration:underline;cursor:pointer;padding:4px 8px;">Privacy Policy</button>
      </div>
      <div style="margin-top:8px;font-size:10px;color:#64748b;text-align:center;">Music: "Drift in Space" (sn1per666) &amp; "Velocity" (baryiscool) • CC BY 3.0</div>
    `;
    if (cgUser) {
      const av = card.querySelector<HTMLImageElement>('#cg-avatar');
      const un = card.querySelector('#cg-uname');
      if (av && cgUser.profilePictureUrl) av.src = cgUser.profilePictureUrl;
      if (un) un.textContent = cgUser.username;
    }
    card.querySelectorAll<HTMLButtonElement>('.diff-pill').forEach((btn) => {
      btn.addEventListener('click', () => {
        const mode = btn.dataset.diff as DifficultyMode;
        this.saveStats = setDifficulty(mode);
        this.difficulty = mode;
        card.querySelectorAll('.diff-pill').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
      });
    });
    card.querySelectorAll<HTMLButtonElement>('.skin-pill:not(.locked)').forEach((btn) => {
      btn.addEventListener('click', () => {
        const sid = btn.dataset.skin!;
        this.saveStats = setSelectedSkin(sid);
        this.redrawPlayerVisuals();
        card.querySelectorAll('.skin-pill').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
      });
    });
    card.querySelector('#btn-cg-signin')?.addEventListener('click', async () => {
      await crazy.promptSignIn();
      this.showIntroOverlay();
    });
    card.querySelector('#btn-start-game')!.addEventListener('click', () => {
      if (this.saveStats.activeRun) {
        this.openConfirmModal('START NEW RUN AT LV 1?', `Overwrite saved checkpoint (LV ${resumeLv} • ${DIFFICULTIES[savedDiff].label})?`, () => {
          this.beginFromIntro(1, false);
        });
        return;
      }
      this.beginFromIntro(1, false);
    });
    card.querySelector('#btn-continue-max')?.addEventListener('click', () => this.beginFromIntro(resumeLv, true));
    card.querySelector('#btn-open-hangar')!.addEventListener('click', () => this.showHangarOverlay());
    card.querySelector('#btn-privacy-policy')?.addEventListener('click', () => {
      const wrap = document.createElement('div');
      wrap.className = 'card-draft';
      wrap.innerHTML = `
        <div class="draft-kicker">LEGAL NOTICE</div>
        <h2 style="margin:0 0 10px;">PRIVACY POLICY</h2>
        <p style="margin:0 0 12px;color:#cbd5e1;font-size:13px;line-height:1.5;">
          Roche Limit stores local game progress and preferences (such as unlocked skins, high scores, and settings) in browser storage and interacts with the CrazyGames SDK for platform features, save sync, and ads where applicable.
        </p>
        <p style="margin:0 0 18px;color:#94a3b8;font-size:12px;line-height:1.5;">
          Data processing on the platform is also subject to CrazyGames's Privacy Policy and Terms of Use.
        </p>
        <div style="display:flex;justify-content:center;">
          <button class="btn-launch" id="btn-close-privacy">CLOSE</button>
        </div>
      `;
      wrap.querySelector('#btn-close-privacy')!.addEventListener('click', () => this.showIntroOverlay());
      this.modalBox.innerHTML = '';
      this.modalBox.style.display = 'flex';
      this.modalBox.appendChild(wrap);
    });
    this.modalBox.innerHTML = '';
    this.modalBox.style.display = 'flex';
    this.modalBox.appendChild(card);
  }

  private showHangarOverlay(returnMode: 'intro' | 'pause' | 'sector' | 'game' = 'intro', nextCfgForSector?: LevelConfig): void {
    this.clearHangarCooldownTimer();
    this.flushPendingRewards(true, true);
    this.saveStats = loadSave();
    const card = document.createElement('div');
    card.className = 'intro-card';
    const itemsHtml = META_UPGRADES.map((u) => {
      const rank = this.saveStats.metaRanks[u.id] || 0;
      const maxed = rank >= u.maxRank;
      const cost = u.baseCost + rank * u.costStep;
      const canBuy = !maxed && this.saveStats.crystals >= cost;
      return `
        <div class="hangar-card">
          <div class="hangar-head"><b>${u.name}</b><span>RANK ${rank}/${u.maxRank}</span></div>
          <p>${u.desc}</p>
          <button class="hangar-buy" data-meta="${u.id}" ${canBuy ? '' : 'disabled'}>
            ${maxed ? 'MAXED ✓' : `UPGRADE • 💎 ${cost}`}
          </button>
        </div>`;
    }).join('');

    const backLabel =
      returnMode === 'pause'
        ? 'BACK TO PAUSE'
        : returnMode === 'game'
          ? 'RESUME GAME'
          : returnMode === 'sector'
            ? `START LEVEL ${nextCfgForSector?.level || this.sector + 1}`
            : 'BACK TO LAUNCH';

    card.innerHTML = `
      <div class="intro-badge">PERMANENT CORE LAB</div>
      <h2 style="margin:0 0 8px;font-size:24px;">STAR HANGAR</h2>
      <div class="crystal-pill">💎 ${(this.saveStats.crystals + this.pendingCrystals).toLocaleString()} VOID CRYSTALS</div>
      <div class="hangar-grid">${itemsHtml}</div>
      <div class="hangar-footer">
        <button class="btn-launch" id="btn-hangar-back">${backLabel}</button>
      </div>
    `;
    card.querySelectorAll<HTMLButtonElement>('.hangar-buy').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (this.adInFlight) return;
        this.flushPendingRewards(true);
        const id = btn.dataset.meta as keyof typeof this.saveStats.metaRanks;
        const res = buyMetaUpgrade(id);
        this.saveStats = res.save;
        if (res.ok) {
          audio.fanfare();
          if (returnMode !== 'intro') {
            if (id === 'hull') {
              this.playerMaxHp += 15;
              this.playerHp = Math.min(this.playerMaxHp, this.playerHp + 15);
            } else if (id === 'mass') {
              this.playerMass += 2.5;
            }
          } else {
            this.playerMaxHp = 100 + (this.saveStats.metaRanks.hull || 0) * 15 + (this.mutRanks.armor || 0) * 35;
            this.playerHp = this.playerMaxHp;
            this.playerMass = this.levelCfg.startMass + Math.round((this.saveStats.metaRanks.mass || 0) * 2.5);
          }
          this.resizePlayerCollider();
          this.syncHud();
          this.showHangarOverlay(returnMode, nextCfgForSector);
        }
      });
    });
    const backBtn = card.querySelector<HTMLButtonElement>('#btn-hangar-back')!;
    backBtn.addEventListener('click', () => {
      if (this.adInFlight) return;
      this.clearHangarCooldownTimer();
      if (returnMode === 'pause') {
        this.userPaused = false;
        this.paused = false;
        this.toggleUserPause();
      } else if (returnMode === 'game') {
        this.userPaused = false;
        this.paused = false;
        this.modalBox.innerHTML = '';
        this.modalBox.style.display = 'none';
        crazy.gameplayStart();
      } else if (returnMode === 'sector' && nextCfgForSector) {
        backBtn.disabled = true;
        if (crazy.isSdkReady()) backBtn.textContent = 'LOADING...';
        this.runMidgameAd(() => this.beginNextLevel(nextCfgForSector, '+5 💎 CLEAR BONUS', '#fde047'));
      } else {
        this.showIntroOverlay();
      }
    });
    this.modalBox.innerHTML = '';
    this.modalBox.style.display = 'flex';
    this.modalBox.appendChild(card);
  }

  private renderOnboarding(): void {
    if (!this.onboardPill) return;
    if (this.onboardStep >= 3 || this.inIntro || this.paused || this.dead) {
      this.onboardPill.style.display = 'none';
      return;
    }
    const isCoarse = window.matchMedia('(hover: none), (pointer: coarse)').matches;
    let html = '';
    if (this.onboardStep === 0) {
      html = isCoarse
        ? `<span class="ob-step"><span class="ob-key">DRAG</span> Move your asteroid</span>`
        : `<span class="ob-step"><span class="ob-key">MOUSE / WASD</span> Steer your core</span>`;
    } else if (this.onboardStep === 1) {
      html = isCoarse
        ? `<span class="ob-step"><span class="ob-key">HOLD BOOST</span> Burst forward</span>`
        : `<span class="ob-step"><span class="ob-key">HOLD CLICK / SPACE</span> Boost speed</span>`;
    } else if (this.onboardStep === 2) {
      html = `<span class="ob-step"><span class="ob-key" style="border-color:#22c55e;color:#4ade80;">GREEN RING</span> Eat smaller • Avoid Red</span>`;
    }
    this.onboardPill.innerHTML = `${html}<button class="ob-skip" id="btn-ob-skip">SKIP</button>`;
    this.onboardPill.style.display = 'flex';
    this.onboardPill.querySelector('#btn-ob-skip')?.addEventListener('click', () => {
      this.onboardStep = 3;
      this.saveStats = markOnboardingDone();
      this.onboardPill.style.display = 'none';
    });
  }

  private updateOnboarding(dt: number): void {
    if (this.onboardStep >= 3) return;
    this.onboardTimer += dt;
    if (this.onboardStep === 0) {
      const v = this.playerBody.linvel();
      this.onboardMoved += Math.hypot(v.x, v.y) * dt;
      if (this.onboardMoved >= 130 || this.onboardTimer > 5.5) {
        this.onboardStep = 1;
        this.onboardTimer = 0;
        this.renderOnboarding();
      }
    } else if (this.onboardStep === 1) {
      if (this.boosting) this.onboardBoosted += dt;
      if (this.onboardBoosted >= 0.35 || this.onboardTimer > 6.5) {
        this.onboardStep = 2;
        this.onboardTimer = 0;
        this.renderOnboarding();
      }
    } else if (this.onboardStep === 2) {
      if (this.devouredCount >= 1 || this.onboardTimer > 7.0) {
        this.onboardStep = 3;
        this.saveStats = markOnboardingDone();
        this.onboardPill.style.display = 'none';
      }
    }
  }

  private beginFromIntro(startLevel = 1, useSavedRun = false): void {
    if (!this.inIntro) return;
    this.inIntro = false;
    this.paused = false;
    this.userPaused = false;
    audio.startMusic();
    if (startLevel === 1 && !useSavedRun && (this.sector !== 1 || this.playerHp <= 0)) {
      this.startNewRun(false);
      return;
    }
    this.saveStats = incrementRuns();
    if (startLevel > 1 || (useSavedRun && !!this.saveStats.activeRun)) {
      const savedRun = this.saveStats.activeRun;
      if (savedRun && savedRun.level === startLevel) {
        this.difficulty = savedRun.difficulty || 'easy';
        this.mutRanks = this.diffCfg.noMutations ? {} : { ...savedRun.mutRanks };
        this.mutTimers = {};
        if (this.diffCfg.timedMutations) {
          for (const k of Object.keys(this.mutRanks)) {
            if (this.mutRanks[k] > 0) this.mutTimers[k] = this.diffCfg.mutationDuration;
          }
        }
        this.level = savedRun.playerLevel;
        this.xp = savedRun.xp;
        this.xpNeed = savedRun.xpNeed;
        this.score = savedRun.score;
        this.playerMaxHp = 100 + (this.saveStats.metaRanks.hull || 0) * 15 + (this.mutRanks.armor || 0) * 35;
      } else {
        this.difficulty = this.saveStats.difficulty || 'easy';
        this.mutRanks = {};
        this.mutTimers = {};
        if (!this.diffCfg.noMutations) {
          const bonusPicks = Math.min(18, startLevel - 1);
          for (let i = 0; i < bonusPicks; i++) {
            const c = CARDS[i % CARDS.length];
            this.mutRanks[c.id] = (this.mutRanks[c.id] || 0) + 1;
            if (this.diffCfg.timedMutations) this.mutTimers[c.id] = this.diffCfg.mutationDuration;
            if (c.id === 'armor') this.playerMaxHp += 35;
          }
          this.level = 1 + bonusPicks;
        }
      }
      const cfg = buildLevelConfig(startLevel);
      this.beginNextLevel(cfg, `CHECKPOINT LV ${startLevel}`, '#facc15');
      return;
    }
    this.saveStats = clearActiveCheckpoint();
    this.difficulty = this.saveStats.difficulty || 'easy';
    this.refillHunters(this.levelCfg.hunterCount + this.diffCfg.hunterCountBonus);
    this.syncSkillBar();
    this.invulnTimer = 2.0;
    this.modalBox.innerHTML = '';
    this.modalBox.style.display = 'none';
    audio.launch(0.8);
    crazy.gameplayStart();
    if (!this.saveStats.onboardingDone) {
      this.onboardStep = 0;
      this.onboardTimer = 0;
      this.onboardMoved = 0;
      this.onboardBoosted = 0;
      this.renderOnboarding();
    } else {
      this.toast(`LEVEL 1/100 • CRACK ALL ${this.levelCfg.planetCount} PLANETS`, '#22d3ee');
    }
  }

  private radiusFromMass(mass: number): number {
    return Math.max(10, Math.min(138, 7.2 + Math.pow(mass, 0.49) * 2.45));
  }

  private drawArenaBorder(): void {
    const biome = this.levelCfg.biome;
    this.borderGfx.clear();
    this.borderGfx.circle(0, 0, ARENA_RADIUS);
    this.borderGfx.stroke({ width: 6, color: biome.borderColor, alpha: 0.58 });
    this.borderGfx.circle(0, 0, ARENA_RADIUS - 14);
    this.borderGfx.stroke({ width: 2, color: 0xf43f5e, alpha: 0.35 });

    // Subtle cosmic reference grid clipped inside arena circle
    for (let x = -1500; x <= 1500; x += 300) {
      const span = Math.sqrt(Math.max(0, ARENA_RADIUS * ARENA_RADIUS - x * x));
      this.borderGfx.moveTo(x, -span);
      this.borderGfx.lineTo(x, span);
      this.borderGfx.stroke({ width: 1, color: biome.gridColor, alpha: 0.42 });
    }
    for (let y = -1500; y <= 1500; y += 300) {
      const span = Math.sqrt(Math.max(0, ARENA_RADIUS * ARENA_RADIUS - y * y));
      this.borderGfx.moveTo(-span, y);
      this.borderGfx.lineTo(span, y);
      this.borderGfx.stroke({ width: 1, color: biome.gridColor, alpha: 0.42 });
    }
  }

  private applyLevelLandscape(): void {
    const biome = this.levelCfg.biome;
    this.app.renderer.background.color = biome.bgColor;
    this.nebula.tint = biome.nebulaTint;
    this.nebula.alpha = biome.nebulaAlpha;
    this.nebula.tileScale.set(biome.nebulaScale);

    // Seeded procedural starfield & distant nebula clusters unique per level
    this.starfieldGfx.clear();
    const w = 2400;
    const h = 1800;
    let seed = this.sector * 9301 + 49297;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    for (let i = 0; i < 6; i++) {
      this.starfieldGfx.circle(rand() * w, rand() * h, 70 + rand() * 110);
      this.starfieldGfx.fill({ color: i % 2 === 0 ? biome.starColorB : biome.borderColor, alpha: 0.05 });
    }
    for (let i = 0; i < 95; i++) {
      const x = rand() * w;
      const y = rand() * h;
      const r = 0.8 + rand() * 2.1;
      const col = rand() < 0.68 ? biome.starColorA : biome.starColorB;
      this.starfieldGfx.circle(x, y, r);
      this.starfieldGfx.fill({ color: col, alpha: 0.35 + rand() * 0.55 });
    }
  }

  private spawnPlayer(): void {
    this.playerContainer = new Container();
    this.playerAura = new Graphics();
    this.playerSprite = new Sprite(this.textures.asteroid);
    this.playerSprite.anchor.set(0.5);
    this.playerSprite.tint = 0x7dd3fc;

    this.playerContainer.addChild(this.playerAura, this.playerSprite);
    this.entityLayer.addChild(this.playerContainer);
    this.redrawPlayerVisuals();

    const bd = RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(0, 0)
      .setLinearDamping(1.8)
      .setAngularDamping(2.0);
    this.playerBody = this.world.createRigidBody(bd);
    const cd = RAPIER.ColliderDesc.ball(this.playerRadius)
      .setRestitution(0.45)
      .setDensity(1.4)
      .setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS);
    this.playerCollider = this.world.createCollider(cd, this.playerBody);
    this.handleToId.set(this.playerCollider.handle, -1);
  }

  private resizePlayerCollider(): void {
    this.playerRadius = this.radiusFromMass(this.playerMass);
    if (this.playerCollider) {
      this.handleToId.delete(this.playerCollider.handle);
      this.world.removeCollider(this.playerCollider, true);
    }
    const cd = RAPIER.ColliderDesc.ball(this.playerRadius)
      .setRestitution(0.45)
      .setDensity(1.4 + this.playerMass * 0.01)
      .setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS);
    this.playerCollider = this.world.createCollider(cd, this.playerBody);
    this.handleToId.set(this.playerCollider.handle, -1);
    this.redrawPlayerVisuals();
  }

  private activeSkin(): CoreSkin {
    return SKINS.find((s) => s.id === this.saveStats.selectedSkin) || SKINS[0];
  }

  private redrawPlayerVisuals(): void {
    const r = this.playerRadius;
    const skin = this.activeSkin();
    const glowColor = this.overdriveTimer > 0 ? 0xfacc15 : skin.trail;
    this.playerSprite.tint = this.overdriveTimer > 0 ? 0xfef08a : skin.tint;
    this.playerSprite.width = r * 2.15;
    this.playerSprite.height = r * 2.15;
    this.playerAura.clear();
    this.playerAura.circle(0, 0, r + 4);
    this.playerAura.fill({ color: glowColor, alpha: this.overdriveTimer > 0 ? 0.24 : 0.14 });
    this.playerAura.circle(0, 0, r + 6);
    this.playerAura.stroke({ width: this.overdriveTimer > 0 ? 3.8 : 2.8, color: glowColor, alpha: 0.9 });
    // Distinct bright inner core + directional nose chevron so player stands out from food asteroids
    this.playerAura.circle(0, 0, Math.max(4, r * 0.28));
    this.playerAura.fill({ color: 0xffffff, alpha: 0.55 });
    const tip = r + 11;
    this.playerAura.poly([tip, 0, r + 3, -5, r + 3, 5]);
    this.playerAura.fill({ color: glowColor, alpha: 0.95 });
  }

  private spawnInitialPlanets(): void {
    for (const spec of this.levelCfg.planets) {
      const sprite = new Sprite(this.textures.planet);
      sprite.anchor.set(0.5);
      sprite.width = spec.radius * 2.1;
      sprite.height = spec.radius * 2.1;
      sprite.tint = spec.tint;
      sprite.position.set(spec.x, spec.y);
      this.entityLayer.addChild(sprite);

      const well = createGravityWellMesh(spec.radius * 2.8, spec.wellColor, spec.rocheMult / 2.8);
      well.mesh.position.set(spec.x, spec.y);
      this.wellLayer.addChild(well.mesh);

      const crackRing = new Graphics();
      crackRing.position.set(spec.x, spec.y);
      this.uiWorldLayer.addChild(crackRing);

      const label = new Text({
        text: `${spec.name}\nREQ MASS ${spec.massReq}`,
        style: {
          fontFamily: 'Space Grotesk, sans-serif',
          fontSize: 12,
          fontWeight: '700',
          fill: 0xe2e8f0,
          align: 'center',
        },
      });
      label.anchor.set(0.5);
      label.position.set(spec.x, spec.y + spec.radius + 22);
      this.uiWorldLayer.addChild(label);

      const bd = RAPIER.RigidBodyDesc.fixed().setTranslation(spec.x, spec.y);
      const body = this.world.createRigidBody(bd);
      const cd = RAPIER.ColliderDesc.ball(spec.radius)
        .setRestitution(0.75)
        .setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS);
      const collider = this.world.createCollider(cd, body);

      const id = this.nextId++;
      this.handleToId.set(collider.handle, id);
      let ringGold: Graphics | undefined;
      if (spec.isBoss) {
        ringGold = new Graphics();
        ringGold.circle(0, 0, spec.radius + 18).stroke({ width: 3.5, color: 0xfacc15, alpha: 0.72 });
        ringGold.position.set(spec.x, spec.y);
        this.wellLayer.addChild(ringGold);
      }
      const pe: PlanetEntity = {
        id,
        kind: 'planet',
        sprite,
        body,
        radius: spec.radius,
        massScore: spec.massReq,
        hp: spec.hp,
        maxHp: spec.hp,
        spec,
        well,
        label,
        crackRing,
        ringGold,
      };
      this.entities.set(id, pe);
      this.planets.push(pe);
    }
  }

  private spawnSpecialPickup(kind: 'heal' | 'crystal' | 'nova'): void {
    const pos = this.safeRandomPos(320);
    const cont = new Container();
    const g = new Graphics();
    const color = kind === 'heal' ? 0x22c55e : kind === 'nova' ? 0xc084fc : 0xfacc15;
    g.circle(0, 0, kind === 'nova' ? 16 : 14).fill({ color, alpha: 0.28 });
    g.circle(0, 0, kind === 'nova' ? 16 : 14).stroke({ width: 2.5, color, alpha: 0.95 });
    const sp = new Sprite(this.textures[kind === 'heal' ? 'shard0' : kind === 'nova' ? 'shard3' : 'shard4']);
    sp.anchor.set(0.5);
    sp.width = 19;
    sp.height = 19;
    sp.tint = color;
    cont.addChild(g, sp);
    cont.position.set(pos.x, pos.y);
    this.entityLayer.addChild(cont);

    const bd = RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(pos.x, pos.y)
      .setLinearDamping(0.6)
      .setAngvel(kind === 'crystal' ? 2.4 : -1.5);
    const body = this.world.createRigidBody(bd);
    const cd = RAPIER.ColliderDesc.ball(13)
      .setSensor(true)
      .setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS);
    const collider = this.world.createCollider(cd, body);

    const id = this.nextId++;
    this.handleToId.set(collider.handle, id);
    this.entities.set(id, {
      id,
      kind,
      sprite: cont,
      body,
      radius: 13,
      massScore: kind === 'crystal' ? 5 : 0,
      hp: 1,
      maxHp: 1,
      ttl: 24,
    });
  }

  private safeRandomPos(minDistFromPlayer = 260): { x: number; y: number } {
    const pPos = this.playerBody ? this.playerBody.translation() : { x: 0, y: 0 };
    for (let tries = 0; tries < 20; tries++) {
      const ang = Math.random() * Math.PI * 2;
      const dist = Math.sqrt(Math.random()) * (ARENA_RADIUS - 140);
      const x = Math.cos(ang) * dist;
      const y = Math.sin(ang) * dist;
      if (Math.hypot(x - pPos.x, y - pPos.y) < minDistFromPlayer) continue;
      let overlapsPlanet = false;
      for (const pl of this.planets) {
        if (Math.hypot(x - pl.spec.x, y - pl.spec.y) < pl.radius + 75) {
          overlapsPlanet = true;
          break;
        }
      }
      if (!overlapsPlanet) return { x, y };
    }
    return { x: (Math.random() - 0.5) * 1400, y: (Math.random() - 0.5) * 1400 };
  }

  private refillFood(target: number): void {
    let count = 0;
    for (const e of this.entities.values()) if (e.kind === 'asteroid') count++;
    while (count < target) {
      // Scale some asteroids with player mass so you always have medium targets too
      const roll = Math.random();
      let massScore: number;
      if (roll < 0.55) massScore = 3 + Math.random() * 6;
      else if (roll < 0.85) massScore = Math.max(8, this.playerMass * (0.42 + Math.random() * 0.35));
      else massScore = Math.max(16, this.playerMass * (1.08 + Math.random() * 0.45));
      const vRoll = Math.random();
      const variant =
        this.sector >= 2 && vRoll < 0.12
          ? 'comet'
          : this.sector >= 3 && vRoll < 0.22
            ? 'volatile'
            : 'normal';
      this.spawnAsteroid(massScore, variant);
      count++;
    }
  }

  private refillHunters(target: number): void {
    let count = 0;
    for (const e of this.entities.values()) if (e.kind === 'hunter') count++;
    while (count < target) {
      // Mixed hunter ecosystem across all 100 levels: 40% edible prey, 60% dangerous predators
      const isEdiblePrey = Math.random() < 0.4;
      const ratio = isEdiblePrey ? 0.65 + Math.random() * 0.27 : 1.08 + Math.random() * 0.47;
      this.spawnHunter(Math.max(14, this.playerMass * ratio));
      count++;
    }
  }

  private spawnAsteroid(massScore: number, variant: 'normal' | 'comet' | 'volatile' = 'normal'): void {
    const pos = this.safeRandomPos(220);
    const radius = this.radiusFromMass(massScore);
    const cont = new Container();
    const sprite = new Sprite(this.textures.asteroid);
    sprite.anchor.set(0.5);
    sprite.width = radius * 2.1;
    sprite.height = radius * 2.1;
    const palette = [0x94a3b8, 0xfbbf24, 0x38bdf8, 0xc084fc, 0xfb7185];
    sprite.tint =
      variant === 'comet'
        ? 0xfef08a
        : variant === 'volatile'
          ? 0xf97316
          : palette[Math.floor(Math.random() * palette.length)];

    const ring = new Graphics();
    cont.addChild(ring, sprite);
    cont.position.set(pos.x, pos.y);
    this.entityLayer.addChild(cont);

    const bd = RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(pos.x, pos.y)
      .setLinearDamping(variant === 'comet' ? 0.1 : 0.35)
      .setAngvel((Math.random() - 0.5) * (variant === 'comet' ? 3.5 : 1.4));
    const body = this.world.createRigidBody(bd);
    const spd = variant === 'comet' ? 165 : 45;
    body.setLinvel({ x: (Math.random() - 0.5) * spd, y: (Math.random() - 0.5) * spd }, true);
    const cd = RAPIER.ColliderDesc.ball(radius)
      .setRestitution(0.6)
      .setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS);
    const collider = this.world.createCollider(cd, body);

    const id = this.nextId++;
    this.handleToId.set(collider.handle, id);
    this.entities.set(id, {
      id,
      kind: 'asteroid',
      variant,
      sprite: cont,
      ring,
      body,
      radius,
      massScore,
      hp: Math.max(8, massScore * 0.7),
      maxHp: Math.max(8, massScore * 0.7),
    });
  }

  private spawnHunter(massScore: number): void {
    const pos = this.safeRandomPos(420);
    const radius = this.radiusFromMass(massScore);
    const cont = new Container();

    const wingL = new Sprite(this.textures.wing);
    wingL.anchor.set(0.5);
    wingL.width = radius * 1.7;
    wingL.height = radius * 1.7;
    wingL.position.set(-radius * 0.55, 0);
    wingL.tint = 0xf43f5e;

    const wingR = new Sprite(this.textures.wing);
    wingR.anchor.set(0.5);
    wingR.width = radius * 1.7;
    wingR.height = radius * 1.7;
    wingR.scale.x *= -1;
    wingR.position.set(radius * 0.55, 0);
    wingR.tint = 0xf43f5e;

    const core = new Sprite(this.textures.core);
    core.anchor.set(0.5);
    core.width = radius * 2.15;
    core.height = radius * 2.15;
    core.tint = 0xfda4af;

    const ring = new Graphics();
    const label = new Text({
      text: `M ${Math.round(massScore)}`,
      style: { fontFamily: 'JetBrains Mono, monospace', fontSize: 10, fill: 0xf8fafc, fontWeight: '700' },
    });
    label.anchor.set(0.5);
    label.position.set(0, -radius - 13);

    cont.addChild(ring, wingL, wingR, core, label);
    cont.position.set(pos.x, pos.y);
    this.entityLayer.addChild(cont);

    const bd = RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(pos.x, pos.y)
      .setLinearDamping(1.3);
    const body = this.world.createRigidBody(bd);
    const cd = RAPIER.ColliderDesc.ball(radius)
      .setRestitution(0.5)
      .setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS);
    const collider = this.world.createCollider(cd, body);

    const id = this.nextId++;
    this.handleToId.set(collider.handle, id);
    const hunter: HunterEntity = {
      id,
      kind: 'hunter',
      sprite: cont,
      ring,
      body,
      radius,
      massScore,
      hp: massScore,
      maxHp: massScore,
      label,
      aiCooldown: 0,
    };
    this.entities.set(id, hunter);
  }

  private spawnShard(x: number, y: number, vx: number, vy: number, color = 0x22d3ee, value = 2.5): void {
    const tex = this.textures[`shard${Math.floor(Math.random() * 6)}`];
    const sprite = new Sprite(tex);
    sprite.anchor.set(0.5);
    sprite.width = 16;
    sprite.height = 16;
    sprite.tint = color;
    sprite.position.set(x, y);
    this.entityLayer.addChild(sprite);

    const bd = RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(x, y)
      .setLinearDamping(0.45)
      .setAngvel((Math.random() - 0.5) * 6);
    const body = this.world.createRigidBody(bd);
    body.setLinvel({ x: vx, y: vy }, true);
    const cd = RAPIER.ColliderDesc.ball(7)
      .setSensor(true)
      .setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS);
    const collider = this.world.createCollider(cd, body);

    const id = this.nextId++;
    this.handleToId.set(collider.handle, id);
    this.entities.set(id, {
      id,
      kind: 'shard',
      sprite,
      body,
      radius: 7,
      massScore: value,
      hp: 1,
      maxHp: 1,
      ttl: 8,
    });
  }

  private spawnPlasmaMine(x: number, y: number): void {
    const g = new Container();
    const sprite = new Sprite(this.textures.turret);
    sprite.anchor.set(0.5);
    sprite.width = 22;
    sprite.height = 22;
    sprite.tint = 0xf97316;
    g.addChild(sprite);
    g.position.set(x, y);
    this.entityLayer.addChild(g);

    const bd = RAPIER.RigidBodyDesc.fixed().setTranslation(x, y);
    const body = this.world.createRigidBody(bd);
    const cd = RAPIER.ColliderDesc.ball(13)
      .setSensor(true)
      .setActiveCollisionTypes(RAPIER.ActiveCollisionTypes.ALL)
      .setActiveEvents(RAPIER.ActiveEvents.COLLISION_EVENTS);
    const collider = this.world.createCollider(cd, body);

    const id = this.nextId++;
    this.handleToId.set(collider.handle, id);
    this.entities.set(id, {
      id,
      kind: 'mine',
      sprite: g,
      body,
      radius: 13,
      massScore: 0,
      hp: 1,
      maxHp: 1,
      ttl: 5,
      armedAt: this.timeSec + 0.22,
    });
  }

  private requestRestart(): void {
    if (this.adInFlight) return;
    if (this.sector > 1 || this.score > 150) {
      this.openConfirmModal('RESTART FROM LV 1?', 'Your current run progress will be reset.', () => {
        if (!this.inIntro && !this.dead) crazy.gameplayStop();
        this.startNewRun(false);
      });
      return;
    }
    if (!this.inIntro && !this.dead) crazy.gameplayStop();
    this.startNewRun(false);
  }

  private tick(dt: number): void {
    if (this.paused || this.dead) return;
    if (this.hitstopTimer > 0) {
      this.hitstopTimer -= dt;
      return;
    }
    this.timeSec += dt;

    if (this.inIntro) {
      // Keep the cosmos alive and spinning smoothly behind the intro presentation
      this.world.timestep = Math.max(1 / 240, Math.min(dt, 0.05));
      this.world.step(this.eventQueue);
      this.eventQueue.drainCollisionEvents(() => {});
      this.syncSprites(dt, true);
      this.camX = Math.cos(this.timeSec * 0.12) * 180;
      this.camY = Math.sin(this.timeSec * 0.09) * 120;
      this.updateCamera(dt);
      this.particles.update(dt);
      this.updateShockwave(dt);
      return;
    }

    if (this.invulnTimer > 0) this.invulnTimer -= dt;
    if (this.slingshotBoostTimer > 0) this.slingshotBoostTimer = Math.max(0, this.slingshotBoostTimer - dt);
    if (this.moonVfxCooldown > 0) this.moonVfxCooldown = Math.max(0, this.moonVfxCooldown - dt);
    if (this.overdriveTimer > 0) {
      this.overdriveTimer = Math.max(0, this.overdriveTimer - dt);
      if (this.overdriveTimer === 0) this.redrawPlayerVisuals();
    }
    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) this.combo = 0;
    }

    this.steerPlayer(dt);
    this.updateOnboarding(dt);
    this.updateDustMotes(dt);
    this.updateRocheWells(dt);
    this.updateAiAndMagnet(dt);
    this.updateMoonlets(dt);
    if (this.paused || this.dead) return;

    this.world.timestep = Math.max(1 / 240, Math.min(dt, 0.05));
    this.world.step(this.eventQueue);
    this.enforceAllArenaBounds();
    this.handleCollisions();
    if (this.paused || this.dead) return;
    this.updatePlanetContacts();
    if (this.paused || this.dead) return;

    this.spawnTimer += dt;
    if (this.spawnTimer > 1.3) {
      this.spawnTimer = 0;
      this.refillFood(this.levelCfg.foodCount);
      this.refillHunters(this.levelCfg.hunterCount + this.diffCfg.hunterCountBonus);
      if (this.isPlayerMoving()) {
        this.refillDust(36);
      }
    }

    this.specialSpawnTimer += dt;
    if (this.specialSpawnTimer > 7.5) {
      this.specialSpawnTimer = 0;
      const roll = Math.random();
      const kind =
        this.playerHp < this.playerMaxHp * 0.8 && roll < 0.5
          ? 'heal'
          : roll < 0.24
            ? 'nova'
            : 'crystal';
      this.spawnSpecialPickup(kind);
    }

    this.ringUpdateAccum += dt;
    const refreshRings = this.ringUpdateAccum > 0.14;
    if (refreshRings) this.ringUpdateAccum = 0;

    this.syncSprites(dt, refreshRings);
    this.updateBossPulses(dt);
    this.updateLasers(dt);
    this.updateTimedMutations(dt);
    this.updateCamera(dt);
    this.drawTrail();
    this.drawEdgeRadar();
    this.minimapAccum += dt;
    if (this.minimapAccum >= 0.085) {
      this.minimapAccum = 0;
      this.drawMinimap();
    }
    this.particles.update(dt);
    this.updateFloatTexts(dt);
    this.updateShockwave(dt);
    this.hudSyncAccum += dt;
    if (this.hudSyncAccum >= 0.085) {
      this.hudSyncAccum = 0;
      this.syncHud();
    }
    if (this.xp >= this.xpNeed && !this.paused && !this.dead) {
      this.levelUp();
    }
  }

  private updateRocheWells(dt: number): void {
    if (!this.playerBody || this.paused || this.dead) return;
    const pPos = this.playerBody.translation();

    for (const pe of this.planets) {
      if (!this.entities.has(pe.id) || this.paused || this.dead) continue;
      const curVel = this.playerBody.linvel();
      const pSpd = Math.hypot(curVel.x, curVel.y);
      const bPos = pe.body.translation();
      const wellR = pe.radius * 2.8;
      const dx = bPos.x - pPos.x;
      const dy = bPos.y - pPos.y;
      const dist = Math.hypot(dx, dy);

      if (dist > pe.radius + 4 && dist < wellR) {
        const pull = (1 - dist / wellR) * 260;
        this.playerBody.setLinvel(
          { x: curVel.x + (dx / dist) * pull * dt, y: curVel.y + (dy / dist) * pull * dt },
          true,
        );

        // Roche Limit orbital slingshot band
        const rocheR = pe.radius * pe.spec.rocheMult;
        if (Math.abs(dist - rocheR) < 28 && pSpd > 210 && this.timeSec >= (pe.slingshotCooldownUntil || 0)) {
          const rx = dx / dist;
          const ry = dy / dist;
          const tangSpeed = Math.abs(curVel.x * -ry + curVel.y * rx);
          if (tangSpeed > 175) {
            pe.slingshotCooldownUntil = this.timeSec + 2.5;
            this.slingshotBoostTimer = 0.85;
            this.playerBody.setLinvel({ x: curVel.x * 1.35, y: curVel.y * 1.35 }, true);
            this.boostFuel = Math.min(100, this.boostFuel + 25);
            this.spawnFloatText(pPos.x, pPos.y - 24, 'ROCHE SLINGSHOT!', 0x38bdf8);
            audio.slingshot();
          }
        }
      }
    }

    // Gentle gravity pull & tidal shatter on asteroids near planets
    for (const ent of Array.from(this.entities.values())) {
      if (!this.entities.has(ent.id) || this.paused || this.dead) continue;
      if (ent.kind !== 'asteroid' && ent.kind !== 'shard') continue;
      const ePos = ent.body.translation();
      for (const pe of this.planets) {
        if (!this.entities.has(pe.id)) continue;
        const bPos = pe.body.translation();
        const dx = bPos.x - ePos.x;
        const dy = bPos.y - ePos.y;
        const dist = Math.hypot(dx, dy);
        const wellR = pe.radius * 2.8;
        if (dist > 1 && dist < wellR) {
          const ev = ent.body.linvel();
          const pull = (1 - dist / wellR) * 80;
          ent.body.setLinvel({ x: ev.x + (dx / dist) * pull * dt, y: ev.y + (dy / dist) * pull * dt }, true);
          if (ent.kind === 'asteroid' && dist < pe.radius + ent.radius + 14) {
            this.particles.burst(ePos.x, ePos.y, 10, 140, 0x38bdf8, 0.7);
            this.destroyEntity(ent.id);
            for (let i = 0; i < 2; i++) {
              const ang = Math.random() * Math.PI * 2;
              this.spawnShard(ePos.x, ePos.y, Math.cos(ang) * 180, Math.sin(ang) * 180, 0x38bdf8, 2.2);
            }
            break;
          }
        }
      }
    }
  }

  private updatePlanetContacts(): void {
    const pPos = this.playerBody.translation();
    for (const pe of this.planets) {
      if (this.paused || this.dead) break;
      if (this.playerMass < pe.spec.massReq) continue;
      const bPos = pe.body.translation();
      const dist = Math.hypot(pPos.x - bPos.x, pPos.y - bPos.y);
      if (dist <= this.playerRadius + pe.radius + 4) {
        const nextAllowed = this.planetContactCooldown.get(pe.id) || 0;
        if (this.timeSec >= nextAllowed) {
          this.planetContactCooldown.set(pe.id, this.timeSec + 0.22);
          const vel = this.playerBody.linvel();
          const impact = 24 + Math.hypot(vel.x, vel.y) * 0.1 + this.playerMass * 0.22;
          this.damagePlanet(pe, impact, (pPos.x + bPos.x) * 0.5, (pPos.y + bPos.y) * 0.5);
          if (this.planets.length === 0) break;
        }
      }
    }
  }

  private refillDust(target: number): void {
    const biome = this.levelCfg.biome;
    while (this.dustMotes.length < target) {
      // Spawn crisp 6-mote glowing stardust arcs (easy & satisfying to sweep in a line)
      const cx = (Math.random() - 0.5) * (ARENA_RADIUS * 1.4);
      const cy = (Math.random() - 0.5) * (ARENA_RADIUS * 1.4);
      const baseAng = Math.random() * Math.PI * 2;
      const arcR = 110 + Math.random() * 120;
      const count = Math.min(6, target - this.dustMotes.length);
      for (let i = 0; i < count; i++) {
        const a = baseAng + (i - 2.5) * 0.24;
        const x = cx + Math.cos(a) * arcR;
        const y = cy + Math.sin(a) * arcR;
        if (Math.hypot(x, y) < ARENA_RADIUS - 70) {
          this.dustMotes.push({ x, y, color: i % 2 === 0 ? biome.starColorB : biome.borderColor });
        }
      }
    }
  }

  private updateTimedMutations(dt: number): void {
    if (!this.diffCfg.timedMutations) return;
    let changed = false;
    for (const c of CARDS) {
      const rank = this.mutRanks[c.id] || 0;
      if (rank <= 0) continue;
      this.mutTimers[c.id] = (this.mutTimers[c.id] ?? this.diffCfg.mutationDuration) - dt;
      if (this.mutTimers[c.id] <= 0) {
        this.mutRanks[c.id] = rank - 1;
        if (c.id === 'armor') {
          this.playerMaxHp = Math.max(100, this.playerMaxHp - 35);
          this.playerHp = Math.min(this.playerHp, this.playerMaxHp);
        }
        if (this.mutRanks[c.id] > 0) {
          this.mutTimers[c.id] = this.diffCfg.mutationDuration;
        } else {
          delete this.mutTimers[c.id];
        }
        this.toast(`${c.name} EXPIRED!`, '#f59e0b');
        changed = true;
      }
    }
    this.skillBarAccum += dt;
    if (changed || this.skillBarAccum >= 0.5) {
      this.skillBarAccum = 0;
      this.syncSkillBar();
    }
  }

  private updateLasers(dt: number): void {
    this.laserGfx.clear();
    if (!this.diffCfg.lasers || !this.playerBody) return;

    this.laserSpawnTimer += dt;
    const pPos = this.playerBody.translation();
    if (this.laserSpawnTimer >= this.diffCfg.laserInterval && this.lasers.length < 2) {
      this.laserSpawnTimer = 0;
      let shooterPos: { x: number; y: number } | null = null;
      let bestDist = 960;
      for (const ent of this.entities.values()) {
        if (ent.kind !== 'hunter' && ent.kind !== 'planet') continue;
        if (ent.kind === 'hunter' && ent.massScore <= this.playerMass * 1.02) continue;
        const pos = ent.body.translation();
        const d = Math.hypot(pPos.x - pos.x, pPos.y - pos.y);
        if (d > 110 && d < bestDist) {
          bestDist = d;
          shooterPos = { x: pos.x, y: pos.y };
        }
      }
      if (shooterPos) {
        const dx = pPos.x - shooterPos.x;
        const dy = pPos.y - shooterPos.y;
        const len = Math.hypot(dx, dy) || 1;
        const reach = Math.min(1100, len + 260);
        this.lasers.push({
          x1: shooterPos.x,
          y1: shooterPos.y,
          x2: shooterPos.x + (dx / len) * reach,
          y2: shooterPos.y + (dy / len) * reach,
          timer: 0,
          maxCharge: 0.78,
          fired: false,
          dmg: Math.round((14 + this.sector * 0.22) * (this.difficulty === 'brutal' ? 1.2 : 1)),
        });
      }
    }

    for (let i = this.lasers.length - 1; i >= 0; i--) {
      const l = this.lasers[i];
      l.timer += dt;
      if (l.timer < l.maxCharge) {
        const pulse = 0.35 + 0.45 * Math.abs(Math.sin(l.timer * 14));
        this.laserGfx.moveTo(l.x1, l.y1);
        this.laserGfx.lineTo(l.x2, l.y2);
        this.laserGfx.stroke({ width: 2, color: 0xf43f5e, alpha: pulse });
      } else if (l.timer < l.maxCharge + 0.18) {
        if (!l.fired) {
          l.fired = true;
          audio.shatter(0.45);
          const vx = l.x2 - l.x1;
          const vy = l.y2 - l.y1;
          const lenSq = vx * vx + vy * vy || 1;
          const t = Math.max(0, Math.min(1, ((pPos.x - l.x1) * vx + (pPos.y - l.y1) * vy) / lenSq));
          const cx = l.x1 + t * vx;
          const cy = l.y1 + t * vy;
          if (Math.hypot(pPos.x - cx, pPos.y - cy) < this.playerRadius + 6) {
            this.takeDamage(l.dmg);
            this.toast('LASER HIT! DODGE RED AIM LINES', '#f43f5e');
          }
        }
        this.laserGfx.moveTo(l.x1, l.y1);
        this.laserGfx.lineTo(l.x2, l.y2);
        this.laserGfx.stroke({ width: 9, color: 0xf43f5e, alpha: 0.75 });
        this.laserGfx.moveTo(l.x1, l.y1);
        this.laserGfx.lineTo(l.x2, l.y2);
        this.laserGfx.stroke({ width: 3, color: 0xffffff, alpha: 0.95 });
      } else {
        this.lasers.splice(i, 1);
      }
    }
  }

  private updateBossPulses(dt: number): void {
    let boss = this.planets.find((p) => p.spec.isBoss);
    if (!boss && this.diffCfg.allPlanetPulses && this.playerBody) {
      const pPos = this.playerBody.translation();
      let bestDist = 640;
      for (const pe of this.planets) {
        const bPos = pe.body.translation();
        const d = Math.hypot(bPos.x - pPos.x, bPos.y - pPos.y);
        if (d < bestDist) {
          bestDist = d;
          boss = pe;
        }
      }
    }
    if (!boss) return;
    this.bossPulseTimer += dt;
    const cycle = 4.6;
    const warnStart = 3.4;
    if (this.bossPulseTimer >= warnStart && this.bossPulseTimer < cycle) {
      const t01 = (this.bossPulseTimer - warnStart) / (cycle - warnStart);
      boss.crackRing.circle(0, 0, boss.radius + 25 + t01 * 155);
      boss.crackRing.stroke({ width: 3, color: 0xf43f5e, alpha: 0.75 * (1 - t01 * 0.3) });
    }
    if (this.bossPulseTimer >= cycle) {
      this.lasers = [];
    this.laserSpawnTimer = 0;
    this.laserGfx.clear();
    this.bossPulseTimer = 0;
      const bPos = boss.body.translation();
      const pPos = this.playerBody.translation();
      const dx = pPos.x - bPos.x;
      const dy = pPos.y - bPos.y;
      const d = Math.hypot(dx, dy) || 1;
      const blastR = boss.radius + 175;
      this.particles.burst(bPos.x, bPos.y, 22, 300, 0xf43f5e, 1.1);
      if (d < blastR) {
        this.playerBody.setLinvel({ x: (dx / d) * 340, y: (dy / d) * 340 }, true);
        this.takeDamage(Math.round(12 + this.sector * 0.16));
        audio.shatter(0.6);
        this.toast('BOSS PULSE WAVE! DODGE THE RED RING', '#f43f5e');
      }
    }
  }

  private isPlayerMoving(): boolean {
    if (!this.playerBody) return false;
    const v = this.playerBody.linvel();
    return Math.hypot(v.x, v.y) > 35;
  }

  private updateDustMotes(dt: number): void {
    const pPos = this.playerBody.translation();
    const moving = this.isPlayerMoving();
    const magRank = Math.min(5, this.mutRanks.magnet || 0);
    const metaMag = (this.saveStats.metaRanks.magnet || 0) * 12;
    const pullR = moving
      ? (this.playerRadius + 46 + metaMag + magRank * 26) * (this.overdriveTimer > 0 ? 1.45 : 1)
      : this.playerRadius + 8;
    const eatR = this.playerRadius + 10;

    this.dustGfx.clear();
    for (let i = this.dustMotes.length - 1; i >= 0; i--) {
      const m = this.dustMotes[i];
      const dx = pPos.x - m.x;
      const dy = pPos.y - m.y;
      const d = Math.hypot(dx, dy);

      if (moving && d < pullR && d > 1) {
        const pullSpd = 320 * dt;
        m.x += (dx / d) * pullSpd;
        m.y += (dy / d) * pullSpd;
      }

      if (d < eatR) {
        this.dustMotes.splice(i, 1);
        this.playerMass += 0.22;
        this.xp += this.overdriveTimer > 0 ? 2 : 1;
        this.score += this.overdriveTimer > 0 ? 10 : 5;
        audio.dustPop(this.dustStreak++);
        const newR = this.radiusFromMass(this.playerMass);
        if (Math.abs(newR - this.playerRadius) >= 1.2) this.resizePlayerCollider();
        continue;
      }

      this.dustGfx.circle(m.x, m.y, 4.2);
      this.dustGfx.fill({ color: m.color, alpha: 0.72 });
      this.dustGfx.circle(m.x, m.y, 2);
      this.dustGfx.fill({ color: 0xffffff, alpha: 0.95 });
    }
  }

  private steerPlayer(dt: number): void {
    const pos = this.playerBody.translation();
    const speedRank = Math.min(5, this.mutRanks.thruster || 0);
    const odSpeed = this.overdriveTimer > 0 ? 1.18 : 1.0;
    const maxCruise = (330 + speedRank * 32) * odSpeed * Math.max(0.75, 1 - (this.playerRadius - 17) * 0.002);

    const wantBoost = (this.pointerDown || this.spaceDown) && this.boostFuel > 4;
    this.boosting = wantBoost;
    if (this.boosting) {
      this.boostFuel = Math.max(0, this.boostFuel - 32 * dt);
      const totalBlaze = (this.mutRanks.blaze || 0) + (this.saveStats.metaRanks.blaze || 0);
      if (totalBlaze > 0) {
        this.mineTimer += dt;
        const mineInterval = Math.max(0.18, 0.36 - totalBlaze * 0.05);
        if (this.mineTimer > mineInterval) {
          this.mineTimer = 0;
          this.spawnPlasmaMine(pos.x, pos.y);
        }
      }
      this.particles.emit(
        pos.x + (Math.random() - 0.5) * 10,
        pos.y + (Math.random() - 0.5) * 10,
        (Math.random() - 0.5) * 60,
        (Math.random() - 0.5) * 60,
        0x22d3ee,
        0.35,
        0.75,
        0.1,
      );
    } else {
      const metaBoost = 1 + (this.saveStats.metaRanks.boost || 0) * 0.12;
      this.boostFuel = Math.min(100, this.boostFuel + (20 + speedRank * 7) * metaBoost * dt);
    }

    const targetSpeed = (this.boosting ? maxCruise * 1.85 : maxCruise) * (this.slingshotBoostTimer > 0 ? 1.35 : 1.0);

    // Optional keyboard steering (WASD / Arrow keys) coexists seamlessly with mouse steering
    let kx = 0;
    let ky = 0;
    if (this.keysDown.has('KeyA') || this.keysDown.has('ArrowLeft')) kx -= 1;
    if (this.keysDown.has('KeyD') || this.keysDown.has('ArrowRight')) kx += 1;
    if (this.keysDown.has('KeyW') || this.keysDown.has('ArrowUp')) ky -= 1;
    if (this.keysDown.has('KeyS') || this.keysDown.has('ArrowDown')) ky += 1;

    let desiredVx = 0;
    let desiredVy = 0;
    if (kx !== 0 || ky !== 0) {
      this.pointerActive = false;
      const kLen = Math.hypot(kx, ky);
      desiredVx = (kx / kLen) * targetSpeed;
      desiredVy = (ky / kLen) * targetSpeed;
    } else {
      // Convert cursor screen coordinates -> world coordinates relative to camera
      const cx = this.app.screen.width * 0.5;
      const cy = this.app.screen.height * 0.5;
      const worldMouseX = this.camX + (this.pointerScreen.x - cx) / this.camZoom;
      const worldMouseY = this.camY + (this.pointerScreen.y - cy) / this.camZoom;

      const dx = this.pointerActive ? worldMouseX - pos.x : 120;
      const dy = this.pointerActive ? worldMouseY - pos.y : 0;
      const dist = Math.hypot(dx, dy);

      if (dist > 8) {
        const factor = Math.min(1, dist / 65);
        desiredVx = (dx / dist) * targetSpeed * factor;
        desiredVy = (dy / dist) * targetSpeed * factor;
      }
    }

    const cur = this.playerBody.linvel();
    const blend = Math.min(1, dt * 11);
    let nvx = cur.x + (desiredVx - cur.x) * blend;
    let nvy = cur.y + (desiredVy - cur.y) * blend;

    // Gentle inward steering nudge near perimeter + hard physical wall clamp below
    const rDist = Math.hypot(pos.x, pos.y);
    if (rDist > ARENA_RADIUS - this.playerRadius - 24) {
      const nx = -pos.x / (rDist || 1);
      const ny = -pos.y / (rDist || 1);
      nvx += nx * 180 * dt * 8;
      nvy += ny * 180 * dt * 8;
    }

    this.playerBody.setLinvel({ x: nvx, y: nvy }, true);
    this.enforceArenaBounds(this.playerBody, this.playerRadius, 0.3);
    const clampedPos = this.playerBody.translation();

    if (Math.hypot(nvx, nvy) > 15) {
      const targetAngle = Math.atan2(nvy, nvx);
      this.playerSprite.rotation = targetAngle;
      this.playerAura.rotation = targetAngle;
    }

    this.playerContainer.position.set(clampedPos.x, clampedPos.y);
    this.playerContainer.alpha = this.invulnTimer > 0 ? (Math.sin(this.timeSec * 24) > 0 ? 1 : 0.45) : 1;

    this.trailPoints.push({ x: clampedPos.x, y: clampedPos.y });
    if (this.trailPoints.length > 26) this.trailPoints.shift();
  }

  private updateAiAndMagnet(dt: number): void {
    const pPos = this.playerBody.translation();
    const moving = this.isPlayerMoving();
    const magRank = Math.min(5, this.mutRanks.magnet || 0);
    const metaMag = (this.saveStats.metaRanks.magnet || 0) * 12;
    // Magnet only pulls while the player is actively steering (prevents AFK XP farming)
    const magnetPullDist = moving
      ? (this.playerRadius + 70 + metaMag + magRank * 32) * (this.overdriveTimer > 0 ? 1.45 : 1)
      : 0;
    const toRemove: number[] = [];

    for (const ent of this.entities.values()) {
      if (ent.ttl !== undefined) {
        ent.ttl -= dt;
        if (ent.ttl <= 0) {
          toRemove.push(ent.id);
          continue;
        }
      }

      const pos = ent.body.translation();

      // Grav-siphon magnet pulls shards, pickups and smaller edible asteroids while moving
      if (
        moving &&
        (ent.kind === 'shard' ||
          ent.kind === 'heal' ||
          ent.kind === 'crystal' ||
          ent.kind === 'nova' ||
          (ent.kind === 'asteroid' && ent.massScore <= this.playerMass * 0.92))
      ) {
        const dx = pPos.x - pos.x;
        const dy = pPos.y - pos.y;
        const d = Math.hypot(dx, dy);
        if (d > 1 && d < magnetPullDist) {
          const pull =
            ent.kind === 'shard' || ent.kind === 'heal' || ent.kind === 'crystal' || ent.kind === 'nova'
              ? 300
              : 120 + magRank * 38;
          const cur = ent.body.linvel();
          ent.body.setLinvel(
            { x: cur.x + (dx / d) * pull * dt * 4, y: cur.y + (dy / d) * pull * dt * 4 },
            true,
          );
        }
      }

      // Rival AI Hunters: chase smaller targets, flee bigger player (faster in higher sectors)
      if (ent.kind === 'hunter') {
        const dx = pPos.x - pos.x;
        const dy = pPos.y - pos.y;
        const d = Math.hypot(dx, dy);
        let dirX = 0;
        let dirY = 0;
        if (d < Math.min(820, 480 + (this.sector - 1) * 8)) {
          if (ent.massScore > this.playerMass * 1.1) {
            dirX = dx / (d || 1);
            dirY = dy / (d || 1);
          } else if (ent.massScore < this.playerMass * 0.92) {
            dirX = -dx / (d || 1);
            dirY = -dy / (d || 1);
          }
        }
        if (dirX === 0 && dirY === 0) {
          ent.aiCooldown = (ent.aiCooldown || 0) - dt;
          if ((ent.aiCooldown || 0) <= 0) {
            const ang = Math.random() * Math.PI * 2;
            ent.vxAi = Math.cos(ang);
            ent.vyAi = Math.sin(ang);
            ent.aiCooldown = 1.5 + Math.random() * 2;
          }
          dirX = ent.vxAi || 1;
          dirY = ent.vyAi || 0;
        }
        const arenaDist = Math.hypot(pos.x, pos.y);
        if (arenaDist > ARENA_RADIUS - ent.radius - 80) {
          dirX = -pos.x / (arenaDist || 1);
          dirY = -pos.y / (arenaDist || 1);
        }
        const aiSpeed = (145 + Math.min(65, ent.massScore * 0.25)) * this.levelCfg.hunterSpeedMult * this.diffCfg.hunterSpeedScale;
        const cur = ent.body.linvel();
        ent.body.setLinvel(
          {
            x: cur.x + (dirX * aiSpeed - cur.x) * Math.min(1, dt * 4),
            y: cur.y + (dirY * aiSpeed - cur.y) * Math.min(1, dt * 4),
          },
          true,
        );
      }

      // Keep asteroids inside arena bounds
      if (ent.kind === 'asteroid') {
        const dist = Math.hypot(pos.x, pos.y);
        if (dist > ARENA_RADIUS - ent.radius - 10) {
          const cur = ent.body.linvel();
          ent.body.setLinvel({ x: cur.x - (pos.x / dist) * 90 * dt * 6, y: cur.y - (pos.y / dist) * 90 * dt * 6 }, true);
        }
      }
    }

    for (const id of toRemove) this.destroyEntity(id);
  }

  private enforceArenaBounds(body: RAPIER.RigidBody, radius: number, bounce = 0.45): void {
    const pos = body.translation();
    const maxR = ARENA_RADIUS - radius - 4;
    const dist = Math.hypot(pos.x, pos.y);
    if (dist <= maxR || dist === 0) return;

    const nx = pos.x / dist;
    const ny = pos.y / dist;
    body.setTranslation({ x: nx * maxR, y: ny * maxR }, true);

    const vel = body.linvel();
    const radialOut = vel.x * nx + vel.y * ny;
    if (radialOut > 0) {
      body.setLinvel(
        {
          x: vel.x - (1 + bounce) * radialOut * nx,
          y: vel.y - (1 + bounce) * radialOut * ny,
        },
        true,
      );
    }
  }

  private enforceAllArenaBounds(): void {
    this.enforceArenaBounds(this.playerBody, this.playerRadius, 0.3);
    for (const ent of this.entities.values()) {
      if (ent.kind === 'planet' || ent.kind === 'mine') continue;
      this.enforceArenaBounds(ent.body, ent.radius, 0.55);
    }
  }

  private updateMoonlets(dt: number): void {
    const totalOrb = (this.mutRanks.orbiter || 0) + (this.saveStats.metaRanks.orbiter || 0);
    const desired = Math.min(5, totalOrb);
    const extraOrb = Math.max(0, totalOrb - 5);
    const orbScale = 1 + extraOrb * 0.2;
    while (this.moonlets.length < desired) {
      const s = new Sprite(this.textures.shard2);
      s.anchor.set(0.5);
      s.width = 22;
      s.height = 22;
      s.tint = 0xfbbf24;
      this.entityLayer.addChild(s);
      this.moonlets.push({ sprite: s, angle: (this.moonlets.length / Math.max(1, desired)) * Math.PI * 2 });
    }
    const pPos = this.playerBody.translation();
    const orbitR = this.playerRadius + 30;
    const moving = this.isPlayerMoving();
    for (let i = 0; i < this.moonlets.length; i++) {
      const m = this.moonlets[i];
      m.angle += dt * 3.1;
      const mx = pPos.x + Math.cos(m.angle) * orbitR;
      const my = pPos.y + Math.sin(m.angle) * orbitR;
      m.sprite.position.set(mx, my);
      m.sprite.rotation += dt * 4;

      if (!moving) continue;

      // Moonlets chip unlocked planets and smaller asteroids/hunters while moving
      for (const ent of Array.from(this.entities.values())) {
        if (!this.entities.has(ent.id) || this.paused || this.dead) continue;
        if (ent.kind !== 'planet' && ent.kind !== 'hunter' && ent.kind !== 'asteroid') continue;
        const ePos = ent.body.translation();
        if (Math.hypot(mx - ePos.x, my - ePos.y) < ent.radius + 13) {
          if (ent.kind === 'planet') {
            const pe = ent as PlanetEntity;
            if (this.playerMass >= pe.spec.massReq) {
              const quiet = this.moonVfxCooldown > 0;
              if (!quiet) this.moonVfxCooldown = 0.25;
              this.damagePlanet(pe, (28 + this.sector * 0.12) * orbScale * dt, mx, my, quiet);
            }
          } else if (this.playerMass >= ent.massScore * 0.96) {
            ent.hp -= 16 * orbScale * dt * 10;
            if (ent.hp <= 0) this.absorbEntity(ent);
          }
        }
      }
    }
  }

  private handleCollisions(): void {
    const queue = new Set<number>();
    const minePairs: Array<[number, number]> = [];
    this.eventQueue.drainCollisionEvents((h1, h2, started) => {
      if (!started) return;
      const id1 = this.handleToId.get(h1);
      const id2 = this.handleToId.get(h2);
      if (id1 === undefined || id2 === undefined) return;

      // Player involved
      if (id1 === -1 || id2 === -1) {
        const otherId = id1 === -1 ? id2 : id1;
        queue.add(otherId);
        return;
      }

      // Queue mine collisions so world/collider mutations never happen mid-drain
      minePairs.push([id1, id2]);
    });

    const totalBlaze = (this.mutRanks.blaze || 0) + (this.saveStats.metaRanks.blaze || 0);
    const mineDmg = 18 + Math.min(7, totalBlaze) * 3;
    const handleMineHit = (mine: EntityBase, target: EntityBase) => {
      if (!this.entities.has(mine.id) || !this.entities.has(target.id)) return;
      if (mine.armedAt !== undefined && this.timeSec < mine.armedAt) return;
      if (target.kind === 'planet') {
        const pe = target as PlanetEntity;
        if (this.playerMass < pe.spec.massReq) return;
        const nextAllowed = this.minePlanetCooldown.get(pe.id) || 0;
        if (this.timeSec < nextAllowed) return;
        this.minePlanetCooldown.set(pe.id, this.timeSec + 0.32);
        this.destroyEntity(mine.id);
        const tPos = target.body.translation();
        this.damagePlanet(pe, mineDmg, tPos.x, tPos.y);
      } else if (this.playerMass >= target.massScore * 0.96) {
        this.destroyEntity(mine.id);
        target.hp -= mineDmg + 10;
        if (target.hp <= 0) this.absorbEntity(target);
      }
    };
    const isMineTarget = (e: EntityBase) => e.kind === 'planet' || e.kind === 'asteroid' || e.kind === 'hunter';
    for (const [id1, id2] of minePairs) {
      if (this.paused || this.dead) break;
      const e1 = this.entities.get(id1);
      const e2 = this.entities.get(id2);
      if (!e1 || !e2) continue;
      if (e1.kind === 'mine' && isMineTarget(e2)) {
        handleMineHit(e1, e2);
      } else if (e2.kind === 'mine' && isMineTarget(e1)) {
        handleMineHit(e2, e1);
      }
    }

    for (const id of queue) {
      if (this.paused || this.dead) break;
      const ent = this.entities.get(id);
      if (!ent) continue;

      if (ent.kind === 'shard') {
        this.absorbEntity(ent);
        continue;
      }

      if (ent.kind === 'heal') {
        const pPos = ent.body.translation();
        const healAmt = Math.min(this.playerMaxHp - this.playerHp, 28);
        this.playerHp = Math.min(this.playerMaxHp, this.playerHp + 28);
        this.particles.burst(pPos.x, pPos.y, 14, 150, 0x22c55e, 0.9);
        this.spawnFloatText(pPos.x, pPos.y, `+${Math.max(5, Math.round(healAmt))} HP`, 0x4ade80);
        audio.absorb();
        this.destroyEntity(ent.id);
        continue;
      }

      if (ent.kind === 'crystal') {
        const pPos = ent.body.translation();
        this.playerMass += 5;
        this.xp += 18;
        this.score += 180;
        const gained = this.addScaledCrystals(3);
        this.particles.burst(pPos.x, pPos.y, 16, 180, 0xfacc15, 0.95);
        this.spawnFloatText(pPos.x, pPos.y, `+${gained} 💎 • +18 XP • +5 MASS`, 0xfacc15);
        audio.fanfare();
        this.destroyEntity(ent.id);
        this.resizePlayerCollider();
        continue;
      }

      if (ent.kind === 'nova') {
        const pPos = ent.body.translation();
        this.destroyEntity(ent.id);
        this.triggerSmartNova(pPos.x, pPos.y);
        continue;
      }

      if (ent.kind === 'mine') continue;

      if (ent.kind === 'planet') {
        const pe = ent as PlanetEntity;
        const pPos = this.playerBody.translation();
        const ePos = pe.body.translation();
        if (this.playerMass >= pe.spec.massReq) {
          this.planetContactCooldown.set(pe.id, this.timeSec + 0.22);
          const vel = this.playerBody.linvel();
          const impact = 26 + Math.hypot(vel.x, vel.y) * 0.12 + this.playerMass * 0.24;
          this.damagePlanet(pe, impact, (pPos.x + ePos.x) * 0.5, (pPos.y + ePos.y) * 0.5);
        } else {
          // Planet shield repels undersized asteroid
          const dx = pPos.x - ePos.x;
          const dy = pPos.y - ePos.y;
          const d = Math.hypot(dx, dy) || 1;
          this.playerBody.setLinvel({ x: (dx / d) * 320, y: (dy / d) * 320 }, true);
          this.takeDamage(10);
          this.toast(`NEED ${pe.spec.massReq} MASS TO CRACK ${pe.spec.name}`, '#f59e0b');
        }
        continue;
      }

      // Asteroid or Rival Hunter size rule: Eat if >= 0.96x; else get hurt / bounce
      if (this.playerMass >= ent.massScore * 0.96) {
        this.absorbEntity(ent);
      } else {
        const pPos = this.playerBody.translation();
        const ePos = ent.body.translation();
        const dx = pPos.x - ePos.x;
        const dy = pPos.y - ePos.y;
        const d = Math.hypot(dx, dy) || 1;
        this.playerBody.setLinvel({ x: (dx / d) * 280, y: (dy / d) * 280 }, true);
        const dmg = ent.kind === 'hunter' ? Math.round(16 + (this.sector - 1) * 0.24) : Math.round(11 + (this.sector - 1) * 0.2);
        this.takeDamage(dmg);
        audio.shatter(0.5);
        this.toast('TOO BIG! EAT SMALLER GREEN-RING BODIES FIRST', '#fb7185');
      }
    }
  }

  private absorbEntity(ent: EntityBase): void {
    const pos = ent.body.translation();
    if (ent.kind !== 'shard') {
      this.combo = Math.min(5, this.combo + 1);
      this.comboTimer = 2.7;
      if (this.combo === 5 && this.overdriveTimer <= 0.2) {
        this.overdriveTimer = 5.0;
        this.redrawPlayerVisuals();
        audio.slingshot();
        this.toast('⚡ OVERDRIVE x2 ACTIVE! (5s MAGNET + SPEED)', '#facc15');
      }
    }
    const odMult = this.overdriveTimer > 0 ? 1.5 : 1;
    const comboMult = (ent.kind !== 'shard' && this.combo >= 2 ? 1 + (this.combo - 1) * 0.15 : 1) * odMult;
    const rawGainMass = ent.kind === 'shard' ? ent.massScore : Math.max(2, ent.massScore * 0.34);
    const maxPlanetReq = this.planets.reduce((m, p) => Math.max(m, p.spec.massReq), 50);
    const excessScale =
      this.playerMass > maxPlanetReq
        ? 1 / (1 + (this.playerMass - maxPlanetReq) / maxPlanetReq)
        : 1;
    const gainMass = rawGainMass * excessScale;
    const cometMult = ent.variant === 'comet' ? 2 : 1;
    const gainXp = Math.round((ent.kind === 'shard' ? 3 : Math.min(28, Math.max(4, ent.massScore * 0.4))) * comboMult * cometMult);
    const gainScore = Math.round((ent.kind === 'shard' ? 15 : ent.massScore * 12) * comboMult * cometMult);

    this.playerMass += gainMass;
    this.xp += gainXp;
    this.score += gainScore;
    if (ent.variant === 'comet' || ent.variant === 'volatile') {
      const cGain = this.addScaledCrystals(ent.variant === 'comet' ? 3 : 2);
      this.spawnFloatText(pos.x, pos.y - 22, `+${cGain} 💎`, 0xfde047);
    }
    if (ent.kind !== 'shard') {
      this.devouredCount++;
      const label =
        this.combo >= 2
          ? `+${gainMass.toFixed(1)} MASS • x${this.combo}`
          : `+${gainMass.toFixed(1)} MASS`;
      this.spawnFloatText(pos.x, pos.y - 8, label, this.combo >= 3 ? 0xfacc15 : 0x4ade80);
    }

    this.particles.burst(pos.x, pos.y, ent.kind === 'shard' ? 6 : 14, 160, ent.kind === 'hunter' ? 0xfb7185 : 0x22d3ee, 0.8);
    audio.absorb();

    const splinterRank = this.mutRanks.splinter || 0;
    if (ent.kind !== 'shard' && splinterRank > 0 && this.isPlayerMoving()) {
      const shardCount = splinterRank >= 3 ? 2 : 1;
      for (let i = 0; i < shardCount; i++) {
        const ang = (i / shardCount) * Math.PI * 2 + Math.random() * 0.7;
        this.spawnShard(pos.x, pos.y, Math.cos(ang) * 240, Math.sin(ang) * 240, 0xfb7185, 2.5);
      }
    }

    const isVolatile = ent.variant === 'volatile';
    this.destroyEntity(ent.id);

    if (isVolatile) {
      this.particles.burst(pos.x, pos.y, 26, 240, 0xf97316, 1.15);
      this.shakeAmp = Math.max(this.shakeAmp, 8);
      audio.shatter(0.65);
      for (const other of Array.from(this.entities.values())) {
        if (!this.entities.has(other.id) || this.paused || this.dead) continue;
        const oPos = other.body.translation();
        if (Math.hypot(oPos.x - pos.x, oPos.y - pos.y) > 220) continue;
        if (other.kind === 'planet') {
          const pe = other as PlanetEntity;
          if (this.playerMass >= pe.spec.massReq) this.damagePlanet(pe, 35, oPos.x, oPos.y);
        } else if (other.kind === 'asteroid' && other.massScore <= this.playerMass * 0.96) {
          this.absorbEntity(other);
        }
      }
    }

    const newR = this.radiusFromMass(this.playerMass);
    if (Math.abs(newR - this.playerRadius) >= 1.2) {
      this.resizePlayerCollider();
    }
  }

  private damagePlanet(pe: PlanetEntity, dmg: number, hitX: number, hitY: number, quiet = false): void {
    pe.hp -= dmg;
    if (!quiet) {
      this.shakeAmp = Math.max(this.shakeAmp, 9);
      this.particles.burst(hitX, hitY, 16, 220, 0xfbbf24, 0.9);
      audio.shatter(0.75);
    }

    if (pe.hp <= 0) {
      const pos = pe.body.translation();
      this.planetsCracked++;
      const bonusMass = Math.round(pe.spec.massReq * 0.35);
      this.playerMass += bonusMass;
      this.xp += 45;
      this.score += Math.round(pe.spec.massReq * 45 * this.diffCfg.scoreMult);
      const crystalDrop = pe.spec.isBoss ? 15 : 2;
      this.addScaledCrystals(crystalDrop);
      this.pendingPlanets++;
      ng.unlockMedal(NG_MEDALS.FIRST_PLANET, (name) => this.toast(`🏅 MEDAL: ${name}`, '#fde047'));
      if (pe.spec.isBoss) {
        this.flushPendingRewards(true);
        this.saveStats = recordRunProgress(this.score, this.playerMass, this.sector, this.consumePendingPlanets(), this.buildCheckpointPayload());
        crazy.happytime();
        ng.unlockMedal(NG_MEDALS.BOSS_SLAYER, (name) => this.toast(`🏅 MEDAL: ${name}`, '#fde047'));
      }
      this.resizePlayerCollider();

      // Shockwave + limited crisp shards (anti-chaos)
      this.triggerShockwave(pos.x, pos.y, 1.0);
      this.shakeAmp = 16;
      this.hitstopTimer = 0.045;
      this.particles.burst(pos.x, pos.y, 32, 290, 0xfbbf24, 1.25);
      audio.fanfare();
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        this.spawnShard(pos.x, pos.y, Math.cos(a) * 220, Math.sin(a) * 220, 0xfbbf24, 4);
      }

      this.wellLayer.removeChild(pe.well.mesh);
      pe.well.destroy();
      if (pe.ringGold) {
        this.wellLayer.removeChild(pe.ringGold);
        pe.ringGold.destroy({ children: true });
      }
      this.uiWorldLayer.removeChild(pe.crackRing);
      pe.crackRing.destroy({ children: true });
      this.uiWorldLayer.removeChild(pe.label);
      pe.label.destroy({ children: true });
      this.planets = this.planets.filter((p) => p.id !== pe.id);
      this.destroyEntity(pe.id);
      this.spawnFloatText(pos.x, pos.y, `PLANET SHATTERED! +${bonusMass} MASS`, 0xfacc15);
      this.toast(`${pe.spec.name} SHATTERED! +${bonusMass} MASS`, '#f59e0b');
      this.syncHud();

      if (this.planets.length === 0) {
        this.advanceToNextLevel();
      }
    }
  }

  private triggerSmartNova(wx: number, wy: number): void {
    this.triggerShockwave(wx, wy, 1.0);
    this.shakeAmp = 14;
    this.particles.burst(wx, wy, 36, 360, 0xc084fc, 1.25);
    audio.fanfare();
    let cleared = 0;
    for (const ent of Array.from(this.entities.values())) {
      if (ent.kind !== 'asteroid' && ent.kind !== 'hunter') continue;
      if (ent.massScore > this.playerMass * 1.25) continue;
      const ePos = ent.body.translation();
      if (Math.hypot(ePos.x - wx, ePos.y - wy) < 520) {
        cleared++;
        this.devouredCount++;
        this.playerMass += Math.max(1.2, ent.massScore * 0.18);
        this.xp += 5;
        this.score += 70;
        this.particles.burst(ePos.x, ePos.y, 10, 140, 0xc084fc, 0.75);
        this.destroyEntity(ent.id);
      }
    }
    this.resizePlayerCollider();
    this.spawnFloatText(wx, wy - 12, `GRAV COLLAPSE! (${cleared})`, 0xe879f9);
    this.toast(`GRAVITY COLLAPSE: ${cleared} BODIES ABSORBED!`, '#c084fc');
  }

  private takeDamage(amount: number): void {
    if (this.invulnTimer > 0) return;
    const armorMult = 1 - Math.min(0.45, (this.mutRanks.armor || 0) * 0.14);
    const taken = Math.round(amount * armorMult);
    this.playerHp = Math.max(0, this.playerHp - taken);
    const pPos = this.playerBody.translation();
    this.spawnFloatText(pPos.x, pPos.y - this.playerRadius - 10, `-${taken} HP`, 0xf43f5e);
    this.invulnTimer = 0.55;
    this.shakeAmp = 12;
    if (this.playerHp <= 0) {
      this.triggerGameOver();
    } else {
      this.syncHud();
    }
  }

  private clearActiveInputs(): void {
    this.pointerDown = false;
    this.spaceDown = false;
    this.boosting = false;
    this.steerPointerId = null;
    this.boostPointerId = null;
    document.getElementById('btn-touch-boost')?.classList.remove('active');
    this.keysDown.clear();
    if (this.playerBody) this.playerBody.setLinvel({ x: 0, y: 0 }, true);
  }

  private availableCards() {
    return CARDS.filter((c) => (this.mutRanks[c.id] || 0) < c.maxRank);
  }

  private buildMutationDraftGrid(
    onPicked: (cardId: string, rank: number, color: string) => void,
  ): HTMLElement {
    const pool = [...this.availableCards()].sort(() => Math.random() - 0.5).slice(0, 3);
    const grid = document.createElement('div');
    grid.className = 'draft-grid';
    for (const c of pool) {
      const rank = (this.mutRanks[c.id] || 0) + 1;
      const btn = document.createElement('button');
      btn.className = 'mut-card';
      btn.style.setProperty('--c', c.color);
      btn.innerHTML = `
        <div class="mut-icon">${c.icon}</div>
        <div style="min-width:0;">
          <div class="mut-title">${c.name}</div>
          <div class="mut-desc">${c.desc}</div>
        </div>
        <div class="mut-rank">RANK ${rank}/${c.maxRank}</div>
      `;
      btn.addEventListener('click', () => {
        if (performance.now() < this.modalLockUntil) return;
        this.mutRanks[c.id] = rank;
        if (this.diffCfg.timedMutations) {
          this.mutTimers[c.id] = this.diffCfg.mutationDuration;
        }
        if (c.id === 'armor') {
          this.playerMaxHp += 35;
          this.playerHp = Math.min(this.playerMaxHp, this.playerHp + 35);
        }
        this.syncSkillBar();
        onPicked(c.id, rank, c.color);
      });
      grid.appendChild(btn);
    }
    return grid;
  }

  private levelUp(): void {
    this.xp -= this.xpNeed;
    this.level++;
    this.xpNeed = Math.round(50 + this.level * 28 + Math.pow(this.level, 1.32) * 6);
    // Cap leftover XP so a big pickup never triggers cascading level-up popups
    this.xp = Math.min(this.xp, Math.floor(this.xpNeed * 0.45));

    if (this.diffCfg.noMutations) {
      this.playerHp = Math.min(this.playerMaxHp, this.playerHp + 8);
      this.score += Math.round(250 * this.diffCfg.scoreMult);
      this.toast('BRUTAL SURGE! +8 HP • +500 SCORE', '#f43f5e');
      return;
    }

    if (this.availableCards().length === 0) {
      this.playerHp = Math.min(this.playerMaxHp, this.playerHp + 20);
      this.score += 300;
      this.toast(`MAX SKILL TREE! +20 HP • +300 SCORE`, '#22c55e');
      return;
    }

    this.paused = true;
    this.clearActiveInputs();
    this.modalLockUntil = performance.now() + 420;
    crazy.gameplayStop();
    audio.fanfare();

    const wrap = document.createElement('div');
    wrap.className = 'card-draft';
    wrap.innerHTML = `
      <div class="draft-kicker">EVOLUTION • LEVEL ${this.level}</div>
      <h2>CHOOSE A MUTATION</h2>
    `;
    const grid = this.buildMutationDraftGrid((cardId, rank, color) => {
      const card = CARDS.find((c) => c.id === cardId)!;
      this.flushPendingRewards(true);
      this.saveStats = recordRunProgress(this.score, this.playerMass, this.sector, this.consumePendingPlanets(), this.buildCheckpointPayload());
      this.modalBox.innerHTML = '';
      this.modalBox.style.display = 'none';
      this.paused = false;
      crazy.gameplayStart();
      this.toast(`${card.name} RANK ${rank}`, color);
    });
    wrap.appendChild(grid);
    this.modalBox.innerHTML = '';
    this.modalBox.style.display = 'flex';
    this.modalBox.appendChild(wrap);
  }

  private advanceToNextLevel(): void {
    this.paused = true;
    this.betweenLevels = true;
    this.clearActiveInputs();
    this.modalLockUntil = performance.now() + 450;
    crazy.gameplayStop();
    audio.fanfare();
    ng.postScore(this.score);
    if (this.difficulty === 'hard') {
      ng.unlockMedal(NG_MEDALS.OVERCLOCK, (name) => this.toast(`🏅 MEDAL: ${name}`, '#fde047'));
    } else if (this.difficulty === 'brutal') {
      ng.unlockMedal(NG_MEDALS.BRUTAL_SURVIVOR, (name) => this.toast(`🏅 MEDAL: ${name}`, '#fde047'));
    }

    if (this.sector >= MAX_GALAXY_LEVEL) {
      crazy.happytime();
      ng.unlockMedal(NG_MEDALS.GALACTIC_CONQUEROR, (name) => this.toast(`🏅 MEDAL: ${name}`, '#fde047'));
      this.flushPendingRewards(true);
      this.saveStats = recordRunProgress(this.score, this.playerMass, MAX_GALAXY_LEVEL, this.consumePendingPlanets(), null);
      this.dead = true;
      const win = document.createElement('div');
      win.className = 'sector-box';
      win.innerHTML = `
        <div class="draft-kicker">CAMPAIGN COMPLETE!</div>
        <h2>YOU CONQUERED ALL ${MAX_GALAXY_LEVEL} LEVELS!</h2>
        <p style="margin: 12px 0 20px; color: #cbd5e1">
          Final Score: <b>${this.score.toLocaleString()}</b> • Bodies Absorbed: <b>${this.devouredCount}</b>
        </p>
        <button class="btn-restart" id="btn-win-restart">PLAY NEW CAMPAIGN</button>
      `;
      win.querySelector('#btn-win-restart')!.addEventListener('click', () => this.startNewRun(false));
      this.modalBox.innerHTML = '';
      this.modalBox.style.display = 'flex';
      this.modalBox.appendChild(win);
      return;
    }

    const nextLv = this.sector + 1;
    const nextCfg = buildLevelConfig(nextLv);
    const clearBonus = this.addScaledCrystals(5);
    this.flushPendingRewards(true);
    this.saveStats = recordRunProgress(this.score, this.playerMass, nextLv, this.consumePendingPlanets(), {
      ...this.buildCheckpointPayload(),
      level: nextLv,
    });

    const wrap = document.createElement('div');
    wrap.className = 'sector-box';
    wrap.innerHTML = `
      <div class="draft-kicker">LEVEL ${this.sector}/${MAX_GALAXY_LEVEL} CLEARED!</div>
      <h2>READY FOR LEVEL ${nextLv}?</h2>
      <div class="sector-stats">
        <span><b>Bonus:</b> +${clearBonus} 💎</span>
        <span><b>Start Mass:</b> ${nextCfg.startMass + Math.round((this.saveStats.metaRanks.mass || 0) * 2.5)}</span>
        <span><b>Target:</b> ${nextCfg.planetCount} Planets</span>
        <span><b>Hull:</b> 100%</span>
      </div>
      <div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap;margin-top:10px;">
        <button class="btn-hangar" id="btn-sector-hangar">⚙ HANGAR (💎 ${this.saveStats.crystals + this.pendingCrystals})</button>
      </div>
    `;

    const launchBtn = document.createElement('button');
    launchBtn.className = 'btn-next-level';
    launchBtn.textContent = `START LEVEL ${nextLv}`;
    launchBtn.addEventListener('click', () => {
      if (performance.now() < this.modalLockUntil) return;
      launchBtn.disabled = true;
      if (crazy.isSdkReady()) launchBtn.textContent = 'LOADING...';
      this.runMidgameAd(() => this.beginNextLevel(nextCfg, '+5 💎 CLEAR BONUS', '#fde047'));
    });
    wrap.querySelector('#btn-sector-hangar')!.addEventListener('click', () => {
      if (this.adInFlight || performance.now() < this.modalLockUntil) return;
      this.showHangarOverlay('sector', nextCfg);
    });

    wrap.appendChild(launchBtn);
    this.modalBox.innerHTML = '';
    this.modalBox.style.display = 'flex';
    this.modalBox.appendChild(wrap);
  }

  private beginNextLevel(cfg: LevelConfig, bonusMsg: string, color: string): void {
    this.clearHangarCooldownTimer();
    this.modalBox.innerHTML = '';
    this.modalBox.style.display = 'none';
    this.paused = false;
    this.userPaused = false;
    this.betweenLevels = false;
    this.sector = cfg.level;
    this.levelCfg = cfg;
    this.planetsCracked = 0;

    // Clean full reset of arena debris/caos while preserving player skill tree, level, score & max HP
    for (const pe of this.planets) {
      this.wellLayer.removeChild(pe.well.mesh);
      pe.well.destroy();
    }
    for (const id of Array.from(this.entities.keys())) this.destroyEntity(id);
    this.handleToId.clear();
    this.planets = [];
    this.moonlets = [];
    this.trailPoints = [];
    this.floatTexts = [];
    this.planetContactCooldown.clear();
    this.minePlanetCooldown.clear();
    this.lasers = [];
    this.laserSpawnTimer = 0;
    this.laserGfx.clear();
    this.bossPulseTimer = 0;
    this.hitstopTimer = 0;
    this.slingshotBoostTimer = 0;
    for (const ch of this.wellLayer.removeChildren()) ch.destroy({ children: true });
    for (const ch of this.entityLayer.removeChildren()) ch.destroy({ children: true });
    for (const ch of this.uiWorldLayer.removeChildren()) ch.destroy({ children: true });
    this.particles.update(99);

    this.playerMass = cfg.startMass + Math.round((this.saveStats.metaRanks.mass || 0) * 2.5);
    this.playerRadius = this.radiusFromMass(this.playerMass);
    this.playerMaxHp = 100 + (this.saveStats.metaRanks.hull || 0) * 15 + (this.mutRanks.armor || 0) * 35;
    this.playerHp = this.playerMaxHp;
    this.boostFuel = 100;
    this.invulnTimer = 2.2;
    this.combo = 0;
    this.comboTimer = 0;
    this.overdriveTimer = 0;
    this.dustMotes = [];
    this.camX = 0;
    this.camY = 0;

    this.eventQueue?.free();
    this.world?.free();
    this.world = new RAPIER.World({ x: 0, y: 0 });
    this.eventQueue = new RAPIER.EventQueue(true);

    this.drawArenaBorder();
    this.applyLevelLandscape();
    this.spawnPlayer();
    this.spawnInitialPlanets();
    this.refillFood(cfg.foodCount);
    this.refillHunters(cfg.hunterCount + this.diffCfg.hunterCountBonus);
    this.refillDust(42);
    this.syncSkillBar();
    this.syncHud();
    crazy.gameplayStart();
    this.toast(`LV ${cfg.level}/${MAX_GALAXY_LEVEL} • ${cfg.biome.name} • ${bonusMsg}`, color);
  }

  private flushPendingRewards(writeIfOnlyCrystals = true, flushPlanets = false): void {
    if (this.pendingCrystals > 0 && writeIfOnlyCrystals) {
      this.saveStats = addCrystals(this.pendingCrystals);
      this.pendingCrystals = 0;
    }
    if (flushPlanets && this.pendingPlanets > 0) {
      this.saveStats = recordRunProgress(
        this.score,
        this.playerMass,
        this.sector,
        this.consumePendingPlanets(),
        this.inIntro || this.dead || this.betweenLevels ? undefined : this.buildCheckpointPayload(),
      );
    }
  }

  private consumePendingPlanets(): number {
    const n = this.pendingPlanets;
    this.pendingPlanets = 0;
    return n;
  }

  private saveProgress(showToast = true): void {
    if (this.inIntro || this.dead || this.betweenLevels) return;
    const now = Date.now();
    if (!showToast && now - this.lastAutoSaveAt < 400) return;
    this.lastAutoSaveAt = now;
    this.flushPendingRewards(true);
    this.saveStats = recordRunProgress(
      this.score,
      this.playerMass,
      this.sector,
      this.consumePendingPlanets(),
      this.buildCheckpointPayload(),
    );
    if (showToast) {
      this.toast('PROGRESS SAVED', '#22c55e');
    }
  }

  private toggleUserPause(): void {
    if (this.inIntro || this.dead || this.adInFlight) return;
    if (this.userPaused) {
      this.userPaused = false;
      this.paused = false;
      this.modalBox.innerHTML = '';
      this.modalBox.style.display = 'none';
      crazy.gameplayStart();
      return;
    }
    this.clearActiveInputs();
    this.flushPendingRewards(true, true);
    this.userPaused = true;
    this.paused = true;
    crazy.gameplayStop();

    const wrap = document.createElement('div');
    wrap.className = 'intro-card';
    wrap.innerHTML = `
      <div class="intro-badge">PAUSED • LEVEL ${this.sector}/${MAX_GALAXY_LEVEL}</div>
      <h2 style="margin:0 0 14px;font-size:26px;">GAME PAUSED</h2>
      <div class="intro-controls" style="margin-bottom:14px;">
        <div class="ctrl-item"><b>STEER</b><span>Mouse / WASD or Drag</span></div>
        <div class="ctrl-item"><b>BOOST</b><span>Hold Click / Space / BOOST btn</span></div>
        <div class="ctrl-item"><b>RESUME</b><span>Press P or tap Resume</span></div>
      </div>
      <div class="pause-actions">
        <button class="btn-launch" id="btn-resume">RESUME (P)</button>
        <button class="btn-hangar" id="btn-pause-hangar" style="padding:8px 12px;font-size:11px;">⚙ HANGAR (💎 ${this.saveStats.crystals + this.pendingCrystals})</button>
        <button class="btn-restart" id="btn-pause-audio">${audio.isForcedMuted() ? 'MUTED (CG)' : audio.isEnabled() ? 'AUDIO ON' : 'AUDIO OFF'}</button>
        <button class="btn-restart" id="btn-save-now">SAVE</button>
        <button class="btn-restart" id="btn-save-exit">SAVE &amp; EXIT</button>
        <button class="btn-restart" id="btn-pause-restart">RESTART RUN</button>
      </div>
    `;
    wrap.querySelector('#btn-resume')!.addEventListener('click', () => this.toggleUserPause());
    wrap.querySelector('#btn-pause-hangar')!.addEventListener('click', () => this.showHangarOverlay('pause'));
    const pauseAudioBtn = wrap.querySelector<HTMLButtonElement>('#btn-pause-audio')!;
    pauseAudioBtn.addEventListener('click', () => {
      if (audio.isForcedMuted()) {
        this.toast('AUDIO MUTED BY CRAZYGAMES SETTINGS', '#f59e0b');
        return;
      }
      const next = !audio.isEnabled();
      audio.setEnabled(next);
      pauseAudioBtn.textContent = next ? 'AUDIO ON' : 'AUDIO OFF';
      const hudAudioBtn = document.getElementById('btn-audio') as HTMLButtonElement | null;
      if (hudAudioBtn) hudAudioBtn.textContent = next ? 'AUDIO ON' : 'AUDIO OFF';
    });
    const saveBtn = wrap.querySelector<HTMLButtonElement>('#btn-save-now')!;
    saveBtn.addEventListener('click', () => {
      this.saveProgress(true);
      saveBtn.textContent = 'SAVED ✓';
      setTimeout(() => {
        saveBtn.textContent = 'SAVE';
      }, 1500);
    });
    wrap.querySelector('#btn-save-exit')!.addEventListener('click', () => {
      this.saveProgress(false);
      this.startNewRun(true);
    });
    wrap.querySelector('#btn-pause-restart')!.addEventListener('click', () => {
      if (this.sector > 1 || this.score > 150) {
        this.openConfirmModal('RESTART FROM LV 1?', 'Current level & checkpoint will be reset.', () => {
          this.startNewRun(false);
        });
        return;
      }
      this.startNewRun(false);
    });
    this.modalBox.innerHTML = '';
    this.modalBox.style.display = 'flex';
    this.modalBox.appendChild(wrap);
  }

  private triggerGameOver(): void {
    this.dead = true;
    this.clearActiveInputs();
    this.modalLockUntil = performance.now() + 450;
    crazy.gameplayStop();
    ng.postScore(this.score);
    this.flushPendingRewards(true);
    this.saveStats = recordRunProgress(this.score, this.playerMass, this.sector, this.consumePendingPlanets(), this.buildCheckpointPayload());
    const wrap = document.createElement('div');
    wrap.className = 'card-draft';
    const lowerMode: DifficultyMode | null =
      this.difficulty === 'brutal' ? 'hard' : this.difficulty === 'hard' ? 'easy' : null;
    const lowerBtnHtml = lowerMode
      ? `<button class="btn-restart" id="btn-retry-lower" style="border-color:${DIFFICULTIES[lowerMode].color};color:${DIFFICULTIES[lowerMode].color};">⬇ ${DIFFICULTIES[lowerMode].label} (RETRY LV ${this.sector})</button>`
      : '';
    wrap.innerHTML = `
      <div class="draft-kicker">CORE SHATTERED • ${this.diffCfg.label} • LEVEL ${this.sector}/${MAX_GALAXY_LEVEL}</div>
      <h2>DESTROYED AT MASS ${Math.round(this.playerMass)}</h2>
      <p style="margin: 10px 0 18px; color: #94a3b8">
        Absorbed: <b>${this.devouredCount}</b> • Score: <b>${this.score.toLocaleString()}</b> • Best: <b>${this.saveStats.bestScore.toLocaleString()}</b>
      </p>
      <div style="display:flex;gap:12px;justify-content:center;flex-wrap:wrap;">
        <button class="btn-launch" id="btn-retry-lv">RETRY LEVEL ${this.sector}</button>
        ${lowerBtnHtml}
        <button class="btn-hangar" id="btn-gameover-hangar">⚙ HANGAR (💎 ${this.saveStats.crystals + this.pendingCrystals})</button>
        <button class="btn-restart" id="btn-restart-one">RESTART FROM LV 1</button>
      </div>
      ${!crazy.isSdkReady() && !ng.isActive() && !location.hostname.includes('itch') && !location.hostname.includes('hwcdn') ? '<div style="margin-top:14px;text-align:center;"><a href="https://luca-celebrano.itch.io/roche-limit" target="_blank" rel="noopener noreferrer" style="color:#fde047;font-size:12px;font-weight:800;text-decoration:none;border:1px solid rgba(250,204,21,0.35);border-radius:999px;padding:5px 12px;background:rgba(250,204,21,0.08);">💛 Enjoying the game? Support on itch.io</a></div>' : ''}
    `;
    const retryBtn = wrap.querySelector<HTMLButtonElement>('#btn-retry-lv')!;
    retryBtn.addEventListener('click', () => {
      if (performance.now() < this.modalLockUntil) return;
      retryBtn.disabled = true;
      if (crazy.isSdkReady()) retryBtn.textContent = 'LOADING...';
      this.runMidgameAd(() => {
        this.dead = false;
        this.score = Math.round(this.score * 0.75);
        const cfg = buildLevelConfig(this.sector);
        this.beginNextLevel(cfg, 'LEVEL RETRY', '#38bdf8');
      });
    });
    const lowerBtn = wrap.querySelector<HTMLButtonElement>('#btn-retry-lower');
    if (lowerBtn && lowerMode) {
      lowerBtn.addEventListener('click', () => {
        if (performance.now() < this.modalLockUntil) return;
        lowerBtn.disabled = true;
        if (crazy.isSdkReady()) lowerBtn.textContent = 'LOADING...';
        this.difficulty = lowerMode;
        this.saveStats = setDifficulty(lowerMode);
        if (lowerMode === 'easy') this.mutTimers = {};
        this.saveStats = recordRunProgress(this.score, this.playerMass, this.sector, 0, this.buildCheckpointPayload());
        this.runMidgameAd(() => {
          this.dead = false;
          this.score = Math.round(this.score * 0.75);
          const cfg = buildLevelConfig(this.sector);
          this.beginNextLevel(cfg, `SWITCHED TO ${DIFFICULTIES[lowerMode].label}`, DIFFICULTIES[lowerMode].color);
        });
      });
    }
    wrap.querySelector('#btn-gameover-hangar')!.addEventListener('click', () => {
      if (this.adInFlight || performance.now() < this.modalLockUntil) return;
      this.startNewRun(true);
      this.showHangarOverlay();
    });
    wrap.querySelector('#btn-restart-one')!.addEventListener('click', () => {
      if (this.adInFlight || performance.now() < this.modalLockUntil) return;
      this.startNewRun(false);
    });
    this.modalBox.innerHTML = '';
    this.modalBox.style.display = 'flex';
    this.modalBox.appendChild(wrap);
  }

  private destroyEntity(id: number): void {
    const ent = this.entities.get(id);
    if (!ent) return;
    const nCols = ent.body.numColliders();
    for (let i = 0; i < nCols; i++) {
      this.handleToId.delete(ent.body.collider(i).handle);
    }
    this.world.removeRigidBody(ent.body);
    this.entityLayer.removeChild(ent.sprite);
    ent.sprite.destroy({ children: true });
    this.entities.delete(id);
  }

  private syncSprites(dt: number, refreshRings: boolean): void {
    for (const ent of this.entities.values()) {
      const pos = ent.body.translation();
      ent.sprite.position.set(pos.x, pos.y);
      if (ent.kind === 'asteroid' || ent.kind === 'shard') {
        ent.sprite.rotation += dt * 1.1;
      }

      if (ent.ring && refreshRings) {
        const edible = this.playerMass >= ent.massScore * 0.96;
        const targetColor = edible ? 0x22c55e : 0xf43f5e;
        if (ent.ringColor !== targetColor) {
          ent.ringColor = targetColor;
          ent.ring.clear();
          ent.ring.circle(0, 0, ent.radius + 5);
          ent.ring.stroke({ width: edible ? 2.2 : 3.2, color: targetColor, alpha: edible ? 0.78 : 0.92 });
        }
      }
    }

    for (const pe of this.planets) {
      pe.well.update(this.timeSec);
      pe.sprite.rotation += dt * 0.14;
      pe.crackRing.clear();
      const canCrack = this.playerMass >= pe.spec.massReq;
      const ratio = Math.max(0, pe.hp / pe.maxHp);
      pe.crackRing.circle(0, 0, pe.radius + 9);
      pe.crackRing.stroke({
        width: canCrack ? 4 : 2.5,
        color: canCrack ? 0x22c55e : 0xf43f5e,
        alpha: canCrack ? 0.9 : 0.45,
      });
      if (ratio < 0.99) {
        pe.crackRing.arc(0, 0, pe.radius + 14, -Math.PI * 0.5, -Math.PI * 0.5 + Math.PI * 2 * ratio);
        pe.crackRing.stroke({ width: 4, color: 0xfbbf24, alpha: 0.95 });
      }
      const hpCeil = Math.ceil(pe.hp);
      if (pe.lastHpLabel !== hpCeil || pe.lastCanCrack !== canCrack) {
        pe.lastHpLabel = hpCeil;
        pe.lastCanCrack = canCrack;
        pe.label.text = canCrack
          ? `${pe.spec.name} • CRACKABLE (${hpCeil} HP)`
          : `${pe.spec.name} • REQ MASS ${pe.spec.massReq}`;
        pe.label.style.fill = canCrack ? 0x4ade80 : 0xfda4af;
      }
    }
  }

  private updateCamera(dt: number): void {
    if (!this.inIntro) {
      const p = this.playerBody.translation();
      this.camX += (p.x - this.camX) * Math.min(1, dt * 11);
      this.camY += (p.y - this.camY) * Math.min(1, dt * 11);
    }

    // Adapt field-of-view zoom dynamically to screen size (mobile portrait, landscape, tablet, desktop)
    const screenMin = Math.min(this.app.screen.width, this.app.screen.height);
    const screenAdapt = Math.max(0.58, Math.min(1.08, screenMin / 700));
    const baseZoom = Math.max(0.46, Math.min(1.12, 1.18 - (this.playerRadius - 14) * 0.0068));
    const targetZoom = baseZoom * screenAdapt;
    this.camZoom += (targetZoom - this.camZoom) * Math.min(1, dt * 4);

    if (this.shakeAmp > 0.1) this.shakeAmp *= Math.pow(0.05, dt);
    else this.shakeAmp = 0;

    const sx = (Math.random() - 0.5) * this.shakeAmp;
    const sy = (Math.random() - 0.5) * this.shakeAmp;

    const cx = this.app.screen.width * 0.5;
    const cy = this.app.screen.height * 0.5;

    this.worldLayer.scale.set(this.camZoom);
    this.worldLayer.position.set(cx - this.camX * this.camZoom + sx, cy - this.camY * this.camZoom + sy);

    this.nebula.width = this.app.screen.width;
    this.nebula.height = this.app.screen.height;
    this.nebula.tilePosition.set(-this.camX * 0.18, -this.camY * 0.18);
    this.starfieldGfx.position.set(
      this.app.screen.width * 0.5 - 1200 - this.camX * 0.08,
      this.app.screen.height * 0.5 - 900 - this.camY * 0.08,
    );
  }

  private drawTrail(): void {
    this.trailGfx.clear();
    if (this.trailPoints.length < 2) return;
    const col = this.overdriveTimer > 0 ? 0xfacc15 : this.activeSkin().trail;
    for (let i = 1; i < this.trailPoints.length; i++) {
      const t = i / this.trailPoints.length;
      const a = this.trailPoints[i - 1];
      const b = this.trailPoints[i];
      this.trailGfx.moveTo(a.x, a.y);
      this.trailGfx.lineTo(b.x, b.y);
      this.trailGfx.stroke({
        width: this.playerRadius * (this.overdriveTimer > 0 ? 0.92 : 0.72) * t,
        color: col,
        alpha: t * (this.boosting || this.overdriveTimer > 0 ? 0.56 : 0.25),
      });
    }
  }

  private drawEdgeRadar(): void {
    this.radarGfx.clear();
    const w = this.app.screen.width;
    const h = this.app.screen.height;
    const cx = w * 0.5;
    const cy = h * 0.5;
    const margin = 42;
    const topMargin = h <= 540 ? 52 : w < 720 ? 105 : 68;

    for (const pe of this.planets) {
      const sx = cx + (pe.spec.x - this.camX) * this.camZoom;
      const sy = cy + (pe.spec.y - this.camY) * this.camZoom;
      if (sx >= 24 && sx <= w - 24 && sy >= topMargin && sy <= h - 24) continue;

      const dx = sx - cx;
      const dy = sy - cy;
      const ang = Math.atan2(dy, dx);
      const scaleX = (cx - margin) / Math.max(0.001, Math.abs(Math.cos(ang)));
      const scaleY = (cy - (dy < 0 ? topMargin : margin)) / Math.max(0.001, Math.abs(Math.sin(ang)));
      const d = Math.min(scaleX, scaleY);
      const ix = cx + Math.cos(ang) * d;
      const iy = cy + Math.sin(ang) * d;

      const ready = this.playerMass >= pe.spec.massReq;
      const color = ready ? 0x4ade80 : 0xf59e0b;
      const tipX = ix + Math.cos(ang) * 9;
      const tipY = iy + Math.sin(ang) * 9;
      const leftX = ix + Math.cos(ang + 2.4) * 8;
      const leftY = iy + Math.sin(ang + 2.4) * 8;
      const rightX = ix + Math.cos(ang - 2.4) * 8;
      const rightY = iy + Math.sin(ang - 2.4) * 8;

      this.radarGfx.poly([tipX, tipY, leftX, leftY, rightX, rightY]);
      this.radarGfx.fill({ color, alpha: 0.92 });
    }
  }

  private triggerShockwave(wx: number, wy: number, strength = 1): void {
    const cx = this.app.screen.width * 0.5;
    const cy = this.app.screen.height * 0.5;
    const sx = cx + (wx - this.camX) * this.camZoom;
    const sy = cy + (wy - this.camY) * this.camZoom;
    const u = (this.shockFilter.resources.shockUniforms as any).uniforms;
    u.uCenter[0] = sx / this.app.screen.width;
    u.uCenter[1] = sy / this.app.screen.height;
    this.shockTime = 0;
    this.shockStrength = strength;
    this.worldLayer.filters = [this.shockFilter];
  }

  private updateShockwave(dt: number): void {
    const u = (this.shockFilter.resources.shockUniforms as any).uniforms;
    if (this.shockStrength > 0.01) {
      this.shockTime += dt;
      this.shockStrength *= Math.pow(0.06, dt);
      if (!this.worldLayer.filters) this.worldLayer.filters = [this.shockFilter];
    } else {
      this.shockStrength = 0;
      if (this.worldLayer.filters) this.worldLayer.filters = null;
    }
    u.uTime = this.shockTime;
    u.uStrength = this.shockStrength;
  }

  private spawnFloatText(x: number, y: number, label: string, color: number): void {
    const t = new Text({
      text: label,
      style: {
        fontFamily: 'Inter, Segoe UI, sans-serif',
        fontSize: 13,
        fontWeight: '800',
        fill: color,
        stroke: { color: 0x050814, width: 3 },
      },
    });
    t.anchor.set(0.5);
    t.position.set(x, y);
    this.uiWorldLayer.addChild(t);
    this.floatTexts.push({ text: t, vy: -38, life: 0.95, maxLife: 0.95 });
  }

  private updateFloatTexts(dt: number): void {
    for (let i = this.floatTexts.length - 1; i >= 0; i--) {
      const f = this.floatTexts[i];
      f.life -= dt;
      f.text.y += f.vy * dt;
      f.text.alpha = Math.max(0, f.life / f.maxLife);
      if (f.life <= 0) {
        this.uiWorldLayer.removeChild(f.text);
        f.text.destroy();
        this.floatTexts.splice(i, 1);
      }
    }
  }

  private syncSkillBar(): void {
    const chips: string[] = [];
    if (this.diffCfg.noMutations) {
      chips.push(`<span class="skill-chip" style="--c:#f43f5e"><b>💀</b> BRUTAL • HANGAR ONLY</span>`);
    } else if (this.difficulty === 'hard') {
      chips.push(`<span class="skill-chip" style="--c:#f59e0b"><b>⚡</b> OVERCLOCK 1.5x</span>`);
    }
    for (const c of CARDS) {
      const r = this.mutRanks[c.id] || 0;
      if (r > 0) {
        const timerTxt = this.diffCfg.timedMutations && this.mutTimers[c.id] !== undefined ? ` • ${Math.ceil(this.mutTimers[c.id])}s` : '';
        chips.push(`<span class="skill-chip" style="--c:${c.color}"><b>${c.icon}</b> ${c.name} <b>R${r}${timerTxt}</b></span>`);
      }
    }
    this.skillBar.innerHTML = chips.join('');
  }

  private drawMinimap(): void {
    const ctx = this.minimapCtx;
    const size = 128;
    const half = size * 0.5;
    const scale = (half - 8) / ARENA_RADIUS;
    ctx.clearRect(0, 0, size, size);

    ctx.beginPath();
    ctx.arc(half, half, half - 4, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    for (const ent of this.entities.values()) {
      if (ent.kind !== 'hunter' && ent.kind !== 'heal' && ent.kind !== 'crystal' && ent.kind !== 'nova') continue;
      const pos = ent.body.translation();
      ctx.fillStyle =
        ent.kind === 'hunter' ? '#f43f5e' : ent.kind === 'heal' ? '#22c55e' : ent.kind === 'nova' ? '#c084fc' : '#facc15';
      ctx.beginPath();
      ctx.arc(half + pos.x * scale, half + pos.y * scale, ent.kind === 'hunter' ? 2.4 : 2, 0, Math.PI * 2);
      ctx.fill();
    }

    for (const pe of this.planets) {
      const ready = this.playerMass >= pe.spec.massReq;
      ctx.fillStyle = ready ? '#4ade80' : '#f59e0b';
      ctx.beginPath();
      ctx.arc(half + pe.spec.x * scale, half + pe.spec.y * scale, 4.2, 0, Math.PI * 2);
      ctx.fill();
    }

    const pPos = this.playerBody.translation();
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    ctx.arc(half + pPos.x * scale, half + pPos.y * scale, 3.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.2;
    ctx.stroke();
  }

  private syncHud(): void {
    this.hudSector.textContent = `LV ${this.sector}/${MAX_GALAXY_LEVEL}`;
    this.hudMass.textContent = `${Math.round(this.playerMass)} MASS`;
    this.hudScale.textContent = `R ${Math.round(this.playerRadius)}`;
    this.hudPlanets.textContent = `PLANETS ${this.planetsCracked}/${this.levelCfg.planetCount}`;
    this.hudScore.textContent = `SCORE ${this.score.toLocaleString()}`;
    this.hudCrystals.textContent = `💎 ${this.saveStats.crystals + this.pendingCrystals}`;
    this.hudHpFill.style.width = `${(this.playerHp / this.playerMaxHp) * 100}%`;
    this.hudHpVal.textContent = `${Math.ceil(this.playerHp)}`;
    this.hudBoostFill.style.width = `${this.boostFuel}%`;
    this.hudBoostVal.textContent = `${Math.round(this.boostFuel)}%`;

    if (this.overdriveTimer > 0) {
      this.comboBadge.style.display = 'inline-block';
      this.comboBadge.classList.add('overdrive');
      this.comboBadge.textContent = `⚡ OVERDRIVE x2 (${this.overdriveTimer.toFixed(1)}s)`;
    } else if (this.combo >= 2 && this.comboTimer > 0) {
      this.comboBadge.style.display = 'inline-block';
      this.comboBadge.classList.remove('overdrive');
      this.comboBadge.textContent = `COMBO x${this.combo}`;
    } else {
      this.comboBadge.style.display = 'none';
      this.comboBadge.classList.remove('overdrive');
    }

    const lowHp = this.playerHp <= this.playerMaxHp * 0.35;
    let bigThreatNear = false;
    const pPos = this.playerBody.translation();
    for (const ent of this.entities.values()) {
      if (ent.kind !== 'hunter' || ent.massScore <= this.playerMass * 1.05) continue;
      const ep = ent.body.translation();
      if (Math.hypot(ep.x - pPos.x, ep.y - pPos.y) < 260 + ent.radius + this.playerRadius) {
        bigThreatNear = true;
        break;
      }
    }
    const inDanger = !this.inIntro && !this.dead && (lowHp || bigThreatNear);
    this.dangerVignette.classList.toggle('on', inDanger);
    audio.setMusicState(this.sector, inDanger, this.overdriveTimer > 0);

    const nextPlanet = this.planets[0];
    if (nextPlanet) {
      this.hudHint.textContent =
        this.playerMass >= nextPlanet.spec.massReq
          ? `TARGET READY: RAM ${nextPlanet.spec.name}! (HOLD CLICK/SPACE TO BOOST • P TO PAUSE)`
          : `HOLD CLICK/SPACE: BOOST • P: PAUSE • NEXT PLANET: ${nextPlanet.spec.massReq} MASS`;
    }
  }

  private runMidgameAd(after: () => void): void {
    if (this.adInFlight) return;
    if (!crazy.isSdkReady() || (this.lastMidgameAt > 0 && Date.now() - this.lastMidgameAt < 90000)) {
      after();
      return;
    }
    this.adInFlight = true;
    let done = false;
    let started = false;
    let safetyTimer = 0;
    const finish = () => {
      if (done) return;
      done = true;
      window.clearTimeout(timer);
      window.clearTimeout(safetyTimer);
      this.adInFlight = false;
      audio.setAdMuted(false);
      if (document.visibilityState === 'visible') audio.setPageHidden(false);
      after();
    };
    const timer = window.setTimeout(() => {
      if (!started) finish();
    }, 4000);
    crazy.requestAd('midgame', {
      adStarted: () => {
        if (done) return;
        started = true;
        this.lastMidgameAt = Date.now();
        window.clearTimeout(timer);
        this.paused = true;
        audio.setAdMuted(true);
        safetyTimer = window.setTimeout(finish, 90000);
      },
      adFinished: finish,
      adError: finish,
    });
  }

  private openConfirmModal(title: string, msg: string, onConfirm: () => void): void {
    const prevPaused = this.paused;
    if (!this.inIntro) {
      this.paused = true;
      if (!this.dead) crazy.gameplayStop();
    }
    this.clearActiveInputs();
    const wrap = document.createElement('div');
    wrap.className = 'card-draft';
    wrap.innerHTML = `
      <div class="draft-kicker">CONFIRM ACTION</div>
      <h2 style="margin:0 0 8px;">${title}</h2>
      <p style="margin:0 0 18px;color:#94a3b8;font-size:13px;">${msg}</p>
      <div style="display:flex;gap:12px;justify-content:center;flex-wrap:wrap;">
        <button class="btn-launch" id="btn-confirm-yes">CONFIRM</button>
        <button class="btn-restart" id="btn-confirm-no">CANCEL</button>
      </div>
    `;
    wrap.querySelector('#btn-confirm-yes')!.addEventListener('click', () => onConfirm());
    wrap.querySelector('#btn-confirm-no')!.addEventListener('click', () => {
      this.paused = prevPaused;
      if (this.inIntro) {
        this.showIntroOverlay();
      } else if (this.userPaused) {
        this.userPaused = false;
        this.paused = false;
        this.toggleUserPause();
      } else {
        this.modalBox.innerHTML = '';
        this.modalBox.style.display = 'none';
        if (!prevPaused && !this.dead) {
          crazy.gameplayStart();
        }
      }
    });
    this.modalBox.innerHTML = '';
    this.modalBox.style.display = 'flex';
    this.modalBox.appendChild(wrap);
  }

  private toast(msg: string, color = '#e2e8f0'): void {
    const now = performance.now();
    const prev = this.lastToastAt.get(msg) || 0;
    if (now - prev < 1200) return;
    this.lastToastAt.set(msg, now);
    while (this.toastBox.children.length >= 3) {
      this.toastBox.firstElementChild?.remove();
    }
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = msg;
    el.style.borderColor = color;
    this.toastBox.appendChild(el);
    gsap.fromTo(el, { y: 12, opacity: 0 }, { y: 0, opacity: 1, duration: 0.25 });
    setTimeout(() => {
      gsap.to(el, { y: -10, opacity: 0, duration: 0.25, onComplete: () => el.remove() });
    }, 2600);
  }
}
