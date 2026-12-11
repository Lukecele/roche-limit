// Procedural WebAudio engine for ROCHE LIMIT:
// tension slow-motion charge hum, gravitational slingshot whoosh, kinetic shatter impacts,
// laser warning zaps, crystal absorption chimes, and roguelike card fanfare.

class AudioEngine {
  private ctx: AudioContext | null = null;
  private masterOut: AudioNode | null = null;
  private noiseBuf: AudioBuffer | null = null;
  private enabled = true;
  private forcedMute = false;
  private combo = 0;
  private lastHit = 0;
  private lastDustAt = 0;
  private lastAbsorbAt = 0;
  private lastShatterAt = 0;
  private musicTimer: number | null = null;
  private musicMaster: GainNode | null = null;
  private musicFilter: BiquadFilterNode | null = null;
  private musicStep = 0;
  private musicLevel = 1;
  private musicDanger = false;
  private musicOverdrive = false;

  setMusicState(level: number, danger: boolean, overdrive: boolean) {
    this.musicLevel = level;
    this.musicDanger = danger;
    this.musicOverdrive = overdrive;
    if (this.musicFilter && this.ctx) {
      const targetHz = overdrive ? 1320 : danger ? 1020 : 760;
      this.musicFilter.frequency.setTargetAtTime(targetHz, this.ctx.currentTime, 0.2);
    }
  }

  setForcedMute(muted: boolean) {
    this.forcedMute = muted;
    this.syncMusicGain();
  }

  isForcedMuted(): boolean {
    return this.forcedMute;
  }

  setEnabled(on: boolean) {
    this.enabled = on;
    this.syncMusicGain();
    if (this.isEnabled() && !this.musicTimer && this.ctx) {
      this.startMusic();
    }
  }

  private syncMusicGain() {
    if (this.musicMaster && this.ctx) {
      const active = this.isEnabled();
      this.musicMaster.gain.setTargetAtTime(active ? 0.032 : 0.0, this.ctx.currentTime, 0.14);
    }
  }

  isEnabled(): boolean {
    return this.enabled && !this.forcedMute;
  }

  private ensure(): AudioContext | null {
    if (!this.isEnabled()) return null;
    if (!this.ctx) {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return null;
      this.ctx = new Ctx();
      const hp = this.ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 85;
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 3200;
      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -18;
      comp.knee.value = 20;
      comp.ratio.value = 8;
      comp.attack.value = 0.005;
      comp.release.value = 0.2;
      const masterGain = this.ctx.createGain();
      masterGain.gain.value = 0.42;
      hp.connect(lp).connect(comp).connect(masterGain).connect(this.ctx.destination);
      this.masterOut = hp;

      const len = Math.floor(this.ctx.sampleRate * 1.4);
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this.noiseBuf = buf;
    }
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    return this.ctx;
  }

  private out(): AudioNode {
    return this.masterOut || this.ctx!.destination;
  }

  /** Elastic gravitational launch release. */
  launch(power01: number) {
    const ctx = this.ensure();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(140 + power01 * 80, now);
    osc.frequency.exponentialRampToValueAtTime(320 + power01 * 220, now + 0.12);
    osc.frequency.exponentialRampToValueAtTime(110, now + 0.32);

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(900 + power01 * 700, now);
    lp.frequency.exponentialRampToValueAtTime(260, now + 0.32);

    g.gain.setValueAtTime(0, now);
    g.gain.linearRampToValueAtTime(0.11, now + 0.02);
    g.gain.linearRampToValueAtTime(0, now + 0.34);

    osc.connect(lp).connect(g).connect(this.out());
    osc.start(now);
    osc.stop(now + 0.36);
  }

  /** Supersonic gravitational slingshot whip around a planet! */
  slingshot() {
    const ctx = this.ensure();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(880, now + 0.18);
    osc.frequency.exponentialRampToValueAtTime(360, now + 0.42);
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.14, now + 0.06);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.44);
    osc.connect(g).connect(this.out());
    osc.start(now);
    osc.stop(now + 0.45);
  }

  /** Smooth thump impact scaled by collision impulse (no speaker rattle). */
  shatter(intensity01: number) {
    const ctx = this.ensure();
    if (!ctx || !this.noiseBuf) return;
    const now = ctx.currentTime;
    if (now - this.lastShatterAt < 0.065) return;
    this.lastShatterAt = now;
    const k = Math.max(0.15, Math.min(1, intensity01));

    const osc = ctx.createOscillator();
    const og = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(160 - k * 35, now);
    osc.frequency.exponentialRampToValueAtTime(82, now + 0.16 + k * 0.18);
    og.gain.setValueAtTime(0, now);
    og.gain.linearRampToValueAtTime(0.08 + k * 0.06, now + 0.015);
    og.gain.linearRampToValueAtTime(0, now + 0.2 + k * 0.2);
    osc.connect(og).connect(this.out());
    osc.start(now);
    osc.stop(now + 0.44);

    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(520, now);
    bp.Q.value = 1.4;
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0, now);
    ng.gain.linearRampToValueAtTime(0.025 + k * 0.02, now + 0.012);
    ng.gain.linearRampToValueAtTime(0, now + 0.16 + k * 0.12);
    src.connect(bp).connect(ng).connect(this.out());
    src.start(now);
    src.stop(now + 0.34);
  }

  /** Ascending crystalline pitch on debris absorption combo. */
  absorb() {
    const ctx = this.ensure();
    if (!ctx) return;
    const now = ctx.currentTime;
    if (now - this.lastAbsorbAt < 0.035) return;
    this.lastAbsorbAt = now;
    if (now - this.lastHit < 1.3) this.combo = Math.min(10, this.combo + 1);
    else this.combo = 0;
    this.lastHit = now;
    const scale = [440, 493.88, 554.37, 659.25, 739.99, 880, 987.77, 1108.73, 1318.51, 1479.98, 1760];
    const f = scale[this.combo];
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(f, now);
    osc.frequency.exponentialRampToValueAtTime(f * 1.25, now + 0.12);
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.075, now + 0.01);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
    osc.connect(g).connect(this.out());
    osc.start(now);
    osc.stop(now + 0.16);
  }

  /** Soft crystalline sparkle pop when sweeping stardust motes. */
  dustPop(step: number) {
    const ctx = this.ensure();
    if (!ctx) return;
    const now = ctx.currentTime;
    if (now - this.lastDustAt < 0.045) return;
    this.lastDustAt = now;
    const scale = [587.33, 659.25, 783.99, 880, 1046.5, 1174.66];
    const f = scale[step % scale.length];
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(f, now);
    osc.frequency.exponentialRampToValueAtTime(f * 1.18, now + 0.06);
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.036, now + 0.008);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    osc.connect(g).connect(this.out());
    osc.start(now);
    osc.stop(now + 0.09);
  }

  /** Enemy turret warning/hit zap. */
  laser() {
    const ctx = this.ensure();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(1100, now);
    lp.frequency.exponentialRampToValueAtTime(320, now + 0.13);
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(560, now);
    osc.frequency.exponentialRampToValueAtTime(180, now + 0.13);
    g.gain.setValueAtTime(0, now);
    g.gain.linearRampToValueAtTime(0.055, now + 0.012);
    g.gain.linearRampToValueAtTime(0, now + 0.14);
    osc.connect(lp).connect(g).connect(this.out());
    osc.start(now);
    osc.stop(now + 0.15);
  }

  fanfare() {
    const ctx = this.ensure();
    if (!ctx) return;
    const now = ctx.currentTime;
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      const t0 = now + i * 0.06;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, t0);
      g.gain.setValueAtTime(0.001, t0);
      g.gain.linearRampToValueAtTime(0.09, t0 + 0.015);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.28);
      osc.connect(g).connect(this.out());
      osc.start(t0);
      osc.stop(t0 + 0.3);
    });
  }

  /** Low-volume adaptive cosmic synth groove (changes key/tempo by level, tension in danger, bright in overdrive). */
  startMusic() {
    const ctx = this.ensure();
    if (!ctx || this.musicTimer !== null) return;

    if (!this.musicMaster) {
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 760;
      const g = ctx.createGain();
      g.gain.value = this.enabled ? 0.032 : 0.0;
      g.connect(lp).connect(this.out());
      this.musicFilter = lp;
      this.musicMaster = g;
    }

    // Dm9 -> Bbmaj7 -> C6 -> Am7 base progression, transposed per biome/level
    const chords = [
      { bass: 73.42, notes: [220, 261.63, 329.63, 349.23] },
      { bass: 58.27, notes: [174.61, 220, 293.66, 349.23] },
      { bass: 65.41, notes: [196, 261.63, 329.63, 440] },
      { bass: 55.0, notes: [196, 220, 261.63, 329.63] },
    ];
    const biomeSemitones = [0, 3, -2, 5, -4, 2, -5, 7];

    const scheduleNext = () => {
      const lvShift = Math.min(80, (this.musicLevel - 1) * 0.9);
      const baseMs = 340 - lvShift;
      const mult = this.musicDanger ? 0.78 : this.musicOverdrive ? 0.84 : 1.0;
      const delayMs = Math.max(195, Math.round(baseMs * mult));
      this.musicTimer = window.setTimeout(playTick, delayMs);
    };

    const playTick = () => {
      if (this.enabled && this.ctx && this.musicMaster && this.ctx.state !== 'suspended') {
        const now = this.ctx.currentTime;
        const bar = Math.floor(this.musicStep / 8) % chords.length;
        const beat = this.musicStep % 8;
        const c = chords[bar];
        const semi = biomeSemitones[(this.musicLevel - 1) % biomeSemitones.length];
        const pitchMult = Math.pow(2, semi / 12);

        // Warm pad swell at start of each bar (pure sine/triangle, no harsh sawtooth)
        if (beat === 0) {
          c.notes.slice(0, 3).forEach((freq, idx) => {
            const osc = this.ctx!.createOscillator();
            const ng = this.ctx!.createGain();
            osc.type = idx === 0 ? 'triangle' : 'sine';
            osc.frequency.setValueAtTime(freq * pitchMult, now);
            osc.detune.setValueAtTime(idx % 2 === 0 ? 3 : -3, now);
            ng.gain.setValueAtTime(0, now);
            ng.gain.linearRampToValueAtTime(0.14, now + 0.35);
            ng.gain.linearRampToValueAtTime(0, now + 2.2);
            osc.connect(ng).connect(this.musicMaster!);
            osc.start(now);
            osc.stop(now + 2.25);
          });
        }

        // Clean bass pulse (>= 100 Hz to prevent phone speaker rattle)
        if (beat === 0 || beat === 4 || (this.musicDanger && beat % 2 === 0)) {
          const sub = this.ctx.createOscillator();
          const sg = this.ctx.createGain();
          const bassHz = Math.max(100, c.bass * pitchMult * (c.bass * pitchMult < 95 ? 2 : 1));
          sub.type = 'sine';
          sub.frequency.setValueAtTime(bassHz, now);
          sg.gain.setValueAtTime(0, now);
          sg.gain.linearRampToValueAtTime(0.22, now + 0.03);
          sg.gain.linearRampToValueAtTime(0, now + (this.musicDanger ? 0.25 : 0.65));
          sub.connect(sg).connect(this.musicMaster);
          sub.start(now);
          sub.stop(now + 0.7);
        }

        // Subtle crystalline arp (octave lifted in Overdrive, tense minor in Danger)
        const oct = this.musicOverdrive ? 2 : beat % 2 === 1 ? 2 : 1;
        const arpFreq = c.notes[(beat + bar) % c.notes.length] * pitchMult * oct;
        const arp = this.ctx.createOscillator();
        const ag = this.ctx.createGain();
        arp.type = this.musicDanger ? 'triangle' : 'sine';
        arp.frequency.setValueAtTime(arpFreq, now);
        ag.gain.setValueAtTime(0.001, now);
        ag.gain.linearRampToValueAtTime(this.musicOverdrive ? 0.17 : 0.13, now + 0.015);
        ag.gain.exponentialRampToValueAtTime(0.001, now + 0.32);
        arp.connect(ag).connect(this.musicMaster);
        arp.start(now);
        arp.stop(now + 0.34);

        this.musicStep++;
      }
      scheduleNext();
    };

    playTick();
  }
}

export const audio = new AudioEngine();
