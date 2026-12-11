// Clean, rattle-free WebAudio synthesizer for ROCHE LIMIT:
// uses pure sine & lowpass-filtered triangle waves, persistent 3-voice ambient pad, and safe node cleanup.

class AudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private enabled = true;
  private forcedMute = false;
  private adMuted = false;
  private pageHidden = false;
  private combo = 0;
  private lastHit = 0;
  private lastDustAt = 0;
  private lastAbsorbAt = 0;
  private lastShatterAt = 0;

  // Persistent 3-voice ambient pad oscillators (no per-tick node allocation)
  private musicTimer: number | null = null;
  private musicMaster: GainNode | null = null;
  private padOscA: OscillatorNode | null = null;
  private padOscB: OscillatorNode | null = null;
  private padOscC: OscillatorNode | null = null;
  private musicStep = 0;
  private musicLevel = 1;
  private musicDanger = false;
  private musicOverdrive = false;

  setMusicState(level: number, danger: boolean, overdrive: boolean) {
    this.musicLevel = level;
    this.musicDanger = danger;
    this.musicOverdrive = overdrive;
  }

  setForcedMute(muted: boolean) {
    this.forcedMute = muted;
    this.syncMusicGain();
    if (!muted && this.isEnabled() && !this.musicTimer && this.ctx) {
      this.startMusic();
    }
  }

  isForcedMuted(): boolean {
    return this.forcedMute;
  }

  setAdMuted(muted: boolean) {
    this.adMuted = muted;
    if (this.ctx) {
      if (muted) {
        if (this.ctx.state === 'running') this.ctx.suspend().catch(() => {});
      } else if (this.isEnabled() && !this.pageHidden && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
    }
    this.syncMusicGain();
    if (!muted && this.isEnabled() && !this.pageHidden && !this.musicTimer && this.ctx) {
      this.startMusic();
    }
  }

  setPageHidden(hidden: boolean) {
    this.pageHidden = hidden;
    if (!this.ctx) return;
    if (hidden) {
      if (this.ctx.state === 'running') this.ctx.suspend().catch(() => {});
    } else if (this.isEnabled() && !this.adMuted && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    this.syncMusicGain();
  }

  setEnabled(on: boolean) {
    this.enabled = on;
    this.syncMusicGain();
    if (this.isEnabled() && !this.adMuted && !this.musicTimer && this.ctx) {
      this.startMusic();
    }
  }

  private syncMusicGain() {
    if (this.musicMaster && this.ctx) {
      const active = this.isEnabled() && !this.pageHidden && !this.adMuted;
      this.musicMaster.gain.setTargetAtTime(active ? 0.045 : 0.0, this.ctx.currentTime, 0.15);
    }
  }

  isEnabled(): boolean {
    return this.enabled && !this.forcedMute;
  }

  private ensure(): AudioContext | null {
    if (!this.isEnabled() || this.pageHidden || this.adMuted) return null;
    if (!this.ctx) {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return null;
      this.ctx = new Ctx();
      const mg = this.ctx.createGain();
      mg.gain.value = 0.45;
      mg.connect(this.ctx.destination);
      this.masterGain = mg;
    }
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    return this.ctx;
  }

  private out(): AudioNode {
    return this.masterGain || this.ctx!.destination;
  }

  launch(power01: number) {
    const ctx = this.ensure();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(160 + power01 * 70, now);
    osc.frequency.exponentialRampToValueAtTime(360 + power01 * 180, now + 0.16);
    g.gain.setValueAtTime(0, now);
    g.gain.linearRampToValueAtTime(0.08, now + 0.02);
    g.gain.linearRampToValueAtTime(0, now + 0.24);
    osc.connect(g).connect(this.out());
    osc.onended = () => {
      osc.disconnect();
      g.disconnect();
    };
    osc.start(now);
    osc.stop(now + 0.26);
  }

  slingshot() {
    const ctx = this.ensure();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(240, now);
    osc.frequency.exponentialRampToValueAtTime(720, now + 0.18);
    osc.frequency.exponentialRampToValueAtTime(380, now + 0.36);
    g.gain.setValueAtTime(0, now);
    g.gain.linearRampToValueAtTime(0.08, now + 0.04);
    g.gain.linearRampToValueAtTime(0, now + 0.38);
    osc.connect(g).connect(this.out());
    osc.onended = () => {
      osc.disconnect();
      g.disconnect();
    };
    osc.start(now);
    osc.stop(now + 0.4);
  }

  /** Filtered triangle thump impact (richer punch without speaker rattle). */
  shatter(intensity01: number) {
    const ctx = this.ensure();
    if (!ctx) return;
    const now = ctx.currentTime;
    if (now - this.lastShatterAt < 0.08) return;
    this.lastShatterAt = now;
    const k = Math.max(0.15, Math.min(1, intensity01));

    const osc = ctx.createOscillator();
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(420 + k * 240, now);
    lp.frequency.exponentialRampToValueAtTime(160, now + 0.18 + k * 0.1);
    const og = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(175 - k * 35, now);
    osc.frequency.exponentialRampToValueAtTime(92, now + 0.16 + k * 0.1);
    og.gain.setValueAtTime(0, now);
    og.gain.linearRampToValueAtTime(0.075 + k * 0.04, now + 0.015);
    og.gain.linearRampToValueAtTime(0, now + 0.18 + k * 0.12);
    osc.connect(lp).connect(og).connect(this.out());
    osc.onended = () => {
      osc.disconnect();
      lp.disconnect();
      og.disconnect();
    };
    osc.start(now);
    osc.stop(now + 0.32);
  }

  absorb() {
    const ctx = this.ensure();
    if (!ctx) return;
    const now = ctx.currentTime;
    if (now - this.lastAbsorbAt < 0.05) return;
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
    osc.frequency.exponentialRampToValueAtTime(f * 1.2, now + 0.11);
    g.gain.setValueAtTime(0, now);
    g.gain.linearRampToValueAtTime(0.06, now + 0.012);
    g.gain.linearRampToValueAtTime(0, now + 0.14);
    osc.connect(g).connect(this.out());
    osc.onended = () => {
      osc.disconnect();
      g.disconnect();
    };
    osc.start(now);
    osc.stop(now + 0.16);
  }

  dustPop(step: number) {
    const ctx = this.ensure();
    if (!ctx) return;
    const now = ctx.currentTime;
    if (now - this.lastDustAt < 0.06) return;
    this.lastDustAt = now;
    const scale = [587.33, 659.25, 783.99, 880, 1046.5, 1174.66];
    const f = scale[step % scale.length];
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(f, now);
    osc.frequency.exponentialRampToValueAtTime(f * 1.14, now + 0.06);
    g.gain.setValueAtTime(0, now);
    g.gain.linearRampToValueAtTime(0.032, now + 0.01);
    g.gain.linearRampToValueAtTime(0, now + 0.08);
    osc.connect(g).connect(this.out());
    osc.onended = () => {
      osc.disconnect();
      g.disconnect();
    };
    osc.start(now);
    osc.stop(now + 0.09);
  }

  laser() {
    const ctx = this.ensure();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(540, now);
    osc.frequency.exponentialRampToValueAtTime(220, now + 0.12);
    g.gain.setValueAtTime(0, now);
    g.gain.linearRampToValueAtTime(0.045, now + 0.012);
    g.gain.linearRampToValueAtTime(0, now + 0.13);
    osc.connect(g).connect(this.out());
    osc.onended = () => {
      osc.disconnect();
      g.disconnect();
    };
    osc.start(now);
    osc.stop(now + 0.15);
  }

  fanfare() {
    const ctx = this.ensure();
    if (!ctx) return;
    const now = ctx.currentTime;
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      const t0 = now + i * 0.065;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, t0);
      g.gain.setValueAtTime(0, t0);
      g.gain.linearRampToValueAtTime(0.065, t0 + 0.018);
      g.gain.linearRampToValueAtTime(0, t0 + 0.24);
      osc.connect(g).connect(this.out());
      osc.onended = () => {
        osc.disconnect();
        g.disconnect();
      };
      osc.start(t0);
      osc.stop(t0 + 0.26);
    });
  }

  /** Persistent 3-voice ambient synth pad + gentle harmonic arp (zero node churn). */
  startMusic() {
    const ctx = this.ensure();
    if (!ctx || this.musicTimer !== null) return;

    if (!this.musicMaster) {
      const g = ctx.createGain();
      g.gain.value = this.isEnabled() && !this.pageHidden ? 0.045 : 0.0;
      g.connect(this.out());
      this.musicMaster = g;

      const oscA = ctx.createOscillator();
      const oscB = ctx.createOscillator();
      const oscC = ctx.createOscillator();
      oscA.type = 'sine';
      oscB.type = 'sine';
      oscC.type = 'sine';
      oscA.frequency.value = 146.83;
      oscB.frequency.value = 220;
      oscC.frequency.value = 329.63;
      const gA = ctx.createGain();
      const gB = ctx.createGain();
      const gC = ctx.createGain();
      gA.gain.value = 0.52;
      gB.gain.value = 0.32;
      gC.gain.value = 0.16;
      oscA.connect(gA).connect(this.musicMaster);
      oscB.connect(gB).connect(this.musicMaster);
      oscC.connect(gC).connect(this.musicMaster);
      oscA.start();
      oscB.start();
      oscC.start();
      this.padOscA = oscA;
      this.padOscB = oscB;
      this.padOscC = oscC;
    }

    const chords = [
      [146.83, 220.0, [329.63, 440.0, 523.25]],
      [116.54, 174.61, [293.66, 349.23, 440.0]],
      [130.81, 196.0, [329.63, 392.0, 523.25]],
      [110.0, 164.81, [261.63, 329.63, 392.0]],
    ] as const;
    const biomeSemitones = [0, 3, -2, 5, -4, 2, -5, 7];

    const stepPad = () => {
      if (this.isEnabled() && !this.pageHidden && this.ctx && this.padOscA && this.padOscB && this.padOscC && this.ctx.state !== 'suspended') {
        const now = this.ctx.currentTime;
        const bar = Math.floor(this.musicStep / 3) % chords.length;
        const arpIdx = this.musicStep % 3;
        const c = chords[bar];
        const semi = biomeSemitones[(this.musicLevel - 1) % biomeSemitones.length];
        const pitchMult = Math.pow(2, semi / 12) * (this.musicOverdrive ? 1.122 : 1.0);
        this.padOscA.frequency.setTargetAtTime(c[0] * pitchMult, now, 0.3);
        this.padOscB.frequency.setTargetAtTime(c[1] * pitchMult * (this.musicDanger ? 1.06 : 1.0), now, 0.3);
        this.padOscC.frequency.setTargetAtTime(c[2][arpIdx] * pitchMult, now, 0.14);
        this.musicStep++;
      }
      this.musicTimer = window.setTimeout(stepPad, this.musicDanger ? 520 : 750);
    };

    stepPad();
  }
}

export const audio = new AudioEngine();
