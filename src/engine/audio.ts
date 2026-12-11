// Clean, mobile-safe WebAudio synthesizer for ROCHE LIMIT:
// playback buffer hint, highpass + limiter bus, voice cap, lookahead envelopes, and smooth suspend.

class AudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sfxInput: AudioNode | null = null;
  private suspendTimer: number | null = null;
  private enabled = true;
  private forcedMute = false;
  private adMuted = false;
  private pageHidden = false;
  private combo = 0;
  private lastHit = 0;
  private lastDustAt = 0;
  private lastAbsorbAt = 0;
  private lastShatterAt = 0;
  private lastFanfareAt = 0;
  private activeVoices = 0;
  private readonly maxVoices =
    typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches ? 6 : 10;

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
    this.syncMasterGain();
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
    if (muted) {
      this.fadeAndSuspend();
    } else {
      this.resumeAndFadeIn();
      if (this.isEnabled() && !this.pageHidden && !this.musicTimer && this.ctx) {
        this.startMusic();
      }
    }
  }

  setPageHidden(hidden: boolean) {
    this.pageHidden = hidden;
    if (hidden) {
      this.fadeAndSuspend();
    } else {
      this.resumeAndFadeIn();
    }
  }

  setEnabled(on: boolean) {
    this.enabled = on;
    this.syncMasterGain();
    this.syncMusicGain();
    if (this.isEnabled() && !this.adMuted && !this.pageHidden && !this.musicTimer && this.ctx) {
      this.startMusic();
    }
  }

  private fadeAndSuspend() {
    this.syncMasterGain();
    this.syncMusicGain();
    if (!this.ctx) return;
    if (this.suspendTimer !== null) {
      window.clearTimeout(this.suspendTimer);
    }
    this.suspendTimer = window.setTimeout(() => {
      this.suspendTimer = null;
      if ((this.adMuted || this.pageHidden) && this.ctx && this.ctx.state === 'running') {
        this.ctx.suspend().catch(() => {});
      }
    }, 65);
  }

  private resumeAndFadeIn() {
    if (this.suspendTimer !== null) {
      window.clearTimeout(this.suspendTimer);
      this.suspendTimer = null;
    }
    if (this.ctx && this.isEnabled() && !this.pageHidden && !this.adMuted && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    this.syncMasterGain();
    this.syncMusicGain();
  }

  private syncMasterGain() {
    if (this.masterGain && this.ctx) {
      const active = this.isEnabled() && !this.pageHidden && !this.adMuted;
      this.masterGain.gain.setTargetAtTime(active ? 0.38 : 0.0, this.ctx.currentTime, 0.018);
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

  private ensure(allowSuspended = false): AudioContext | null {
    if (!this.isEnabled() || this.pageHidden || this.adMuted) return null;
    if (!this.ctx) {
      const Ctx =
        window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return null;
      try {
        this.ctx = new Ctx({ latencyHint: 'playback' });
      } catch {
        this.ctx = new Ctx();
      }
      const hp = this.ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 145;
      hp.Q.value = 0.7;

      const comp = this.ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.knee.value = 12;
      comp.ratio.value = 8;
      comp.attack.value = 0.005;
      comp.release.value = 0.12;

      const mg = this.ctx.createGain();
      mg.gain.value = 0.38;

      hp.connect(comp);
      comp.connect(mg);
      mg.connect(this.ctx.destination);
      this.sfxInput = hp;
      this.masterGain = mg;
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
      if (!allowSuspended) return null;
    }
    return this.ctx;
  }

  private out(): AudioNode {
    return this.sfxInput || this.masterGain || this.ctx!.destination;
  }

  private claimVoice(): boolean {
    if (this.activeVoices >= this.maxVoices) return false;
    this.activeVoices++;
    return true;
  }

  private releaseVoice() {
    this.activeVoices = Math.max(0, this.activeVoices - 1);
  }

  launch(power01: number) {
    const ctx = this.ensure();
    if (!ctx || !this.claimVoice()) return;
    const now = ctx.currentTime + 0.015;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(175 + power01 * 70, now);
    osc.frequency.exponentialRampToValueAtTime(360 + power01 * 180, now + 0.16);
    g.gain.setValueAtTime(0, now);
    g.gain.linearRampToValueAtTime(0.075, now + 0.02);
    g.gain.linearRampToValueAtTime(0, now + 0.24);
    osc.connect(g).connect(this.out());
    osc.onended = () => {
      osc.disconnect();
      g.disconnect();
      this.releaseVoice();
    };
    osc.start(now);
    osc.stop(now + 0.26);
  }

  slingshot() {
    const ctx = this.ensure();
    if (!ctx || !this.claimVoice()) return;
    const now = ctx.currentTime + 0.015;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(240, now);
    osc.frequency.exponentialRampToValueAtTime(720, now + 0.18);
    osc.frequency.exponentialRampToValueAtTime(380, now + 0.36);
    g.gain.setValueAtTime(0, now);
    g.gain.linearRampToValueAtTime(0.075, now + 0.04);
    g.gain.linearRampToValueAtTime(0, now + 0.38);
    osc.connect(g).connect(this.out());
    osc.onended = () => {
      osc.disconnect();
      g.disconnect();
      this.releaseVoice();
    };
    osc.start(now);
    osc.stop(now + 0.4);
  }

  /** Filtered triangle thump impact tuned above mobile speaker rattle frequencies. */
  shatter(intensity01: number) {
    const ctx = this.ensure();
    if (!ctx) return;
    const now = ctx.currentTime + 0.015;
    if (now - this.lastShatterAt < 0.11 || !this.claimVoice()) return;
    this.lastShatterAt = now;
    const k = Math.max(0.15, Math.min(1, intensity01));

    const osc = ctx.createOscillator();
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(460 + k * 240, now);
    lp.frequency.exponentialRampToValueAtTime(200, now + 0.18 + k * 0.09);
    const og = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(210 - k * 35, now);
    osc.frequency.exponentialRampToValueAtTime(132, now + 0.16 + k * 0.09);
    og.gain.setValueAtTime(0, now);
    og.gain.linearRampToValueAtTime(0.068 + k * 0.032, now + 0.015);
    og.gain.linearRampToValueAtTime(0, now + 0.18 + k * 0.1);
    osc.connect(lp).connect(og).connect(this.out());
    osc.onended = () => {
      osc.disconnect();
      lp.disconnect();
      og.disconnect();
      this.releaseVoice();
    };
    osc.start(now);
    osc.stop(now + 0.3);
  }

  absorb() {
    const ctx = this.ensure();
    if (!ctx) return;
    const now = ctx.currentTime + 0.015;
    if (now - this.lastAbsorbAt < 0.075 || !this.claimVoice()) return;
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
    g.gain.linearRampToValueAtTime(0.055, now + 0.012);
    g.gain.linearRampToValueAtTime(0, now + 0.14);
    osc.connect(g).connect(this.out());
    osc.onended = () => {
      osc.disconnect();
      g.disconnect();
      this.releaseVoice();
    };
    osc.start(now);
    osc.stop(now + 0.16);
  }

  dustPop(step: number) {
    const ctx = this.ensure();
    if (!ctx) return;
    const now = ctx.currentTime + 0.015;
    if (now - this.lastDustAt < 0.085 || !this.claimVoice()) return;
    this.lastDustAt = now;
    const scale = [587.33, 659.25, 783.99, 880, 1046.5, 1174.66];
    const f = scale[step % scale.length];
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(f, now);
    osc.frequency.exponentialRampToValueAtTime(f * 1.14, now + 0.06);
    g.gain.setValueAtTime(0, now);
    g.gain.linearRampToValueAtTime(0.03, now + 0.01);
    g.gain.linearRampToValueAtTime(0, now + 0.08);
    osc.connect(g).connect(this.out());
    osc.onended = () => {
      osc.disconnect();
      g.disconnect();
      this.releaseVoice();
    };
    osc.start(now);
    osc.stop(now + 0.095);
  }

  laser() {
    const ctx = this.ensure();
    if (!ctx || !this.claimVoice()) return;
    const now = ctx.currentTime + 0.015;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(540, now);
    osc.frequency.exponentialRampToValueAtTime(220, now + 0.12);
    g.gain.setValueAtTime(0, now);
    g.gain.linearRampToValueAtTime(0.042, now + 0.012);
    g.gain.linearRampToValueAtTime(0, now + 0.13);
    osc.connect(g).connect(this.out());
    osc.onended = () => {
      osc.disconnect();
      g.disconnect();
      this.releaseVoice();
    };
    osc.start(now);
    osc.stop(now + 0.15);
  }

  fanfare() {
    const ctx = this.ensure();
    if (!ctx) return;
    const now = ctx.currentTime + 0.015;
    if (now - this.lastFanfareAt < 0.18) return;
    this.lastFanfareAt = now;
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      if (!this.claimVoice()) return;
      const t0 = now + i * 0.065;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, t0);
      g.gain.setValueAtTime(0, t0);
      g.gain.linearRampToValueAtTime(0.058, t0 + 0.018);
      g.gain.linearRampToValueAtTime(0, t0 + 0.24);
      osc.connect(g).connect(this.out());
      osc.onended = () => {
        osc.disconnect();
        g.disconnect();
        this.releaseVoice();
      };
      osc.start(t0);
      osc.stop(t0 + 0.26);
    });
  }

  /** Persistent 3-voice ambient synth pad + gentle harmonic arp (zero node churn). */
  startMusic() {
    const ctx = this.ensure(true);
    if (!ctx || this.musicTimer !== null) return;

    if (!this.musicMaster) {
      const g = ctx.createGain();
      g.gain.value = this.isEnabled() && !this.pageHidden && !this.adMuted ? 0.045 : 0.0;
      g.connect(this.out());
      this.musicMaster = g;

      const oscA = ctx.createOscillator();
      const oscB = ctx.createOscillator();
      const oscC = ctx.createOscillator();
      oscA.type = 'sine';
      oscB.type = 'sine';
      oscC.type = 'sine';
      oscA.frequency.value = 164.81;
      oscB.frequency.value = 220;
      oscC.frequency.value = 329.63;
      const gA = ctx.createGain();
      const gB = ctx.createGain();
      const gC = ctx.createGain();
      gA.gain.value = 0.45;
      gB.gain.value = 0.35;
      gC.gain.value = 0.2;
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
      [164.81, 220.0, [329.63, 440.0, 523.25]],
      [174.61, 233.08, [293.66, 349.23, 440.0]],
      [164.81, 196.0, [329.63, 392.0, 523.25]],
      [164.81, 220.0, [261.63, 329.63, 392.0]],
    ] as const;
    const biomeSemitones = [0, 3, -1, 5, 1, 2, 4, 7];

    const stepPad = () => {
      if (
        this.isEnabled() &&
        !this.pageHidden &&
        !this.adMuted &&
        this.ctx &&
        this.padOscA &&
        this.padOscB &&
        this.padOscC &&
        this.ctx.state === 'running'
      ) {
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
