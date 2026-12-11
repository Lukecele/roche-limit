// CrazyGames HTML5 SDK v3 bridge with safe fallback for local LAN/dev testing.

export interface CgUser {
  username: string;
  profilePictureUrl: string;
}

interface CrazySdkV3 {
  init: () => Promise<void>;
  data: {
    getItem: (key: string) => string | null;
    setItem: (key: string, value: string) => void;
  };
  user: {
    isUserAccountAvailable: () => Promise<boolean> | boolean;
    getUser: () => Promise<CgUser | null>;
    showAuthPrompt: () => Promise<CgUser | null>;
    addAuthListener?: (cb: (user: CgUser | null) => void) => void;
  };
  game: {
    loadingStart: () => void;
    loadingStop: () => void;
    gameplayStart: () => void;
    gameplayStop: () => void;
    happytime: () => void;
    settings?: { muteAudio?: boolean };
    addSettingsChangeListener?: (cb: (settings: { muteAudio?: boolean }) => void) => void;
  };
}

class CrazyBridge {
  private sdk: CrazySdkV3 | null = null;
  private initialized = false;
  private user: CgUser | null = null;
  private accountAvailable = false;
  private gameplayActive = false;

  async init(onMuteChange?: (muted: boolean) => void): Promise<void> {
    // Also honor ?muteAudio=true query param for local CrazyGames QA testing
    try {
      const qMute = new URLSearchParams(window.location.search).get('muteAudio');
      if (qMute === 'true') onMuteChange?.(true);
    } catch {}

    const cg = (window as unknown as { CrazyGames?: { SDK?: CrazySdkV3 } }).CrazyGames?.SDK;
    if (!cg) return;
    try {
      await Promise.race([
        cg.init(),
        new Promise<void>((_, rej) => setTimeout(() => rej(new Error('cg timeout')), 2500)),
      ]);
      this.sdk = cg;
      this.initialized = true;
      try {
        if (cg.game?.settings && typeof cg.game.settings.muteAudio === 'boolean') {
          onMuteChange?.(cg.game.settings.muteAudio);
        }
        cg.game?.addSettingsChangeListener?.((s) => {
          if (typeof s.muteAudio === 'boolean') {
            onMuteChange?.(s.muteAudio);
          }
        });
      } catch {}
      try {
        this.accountAvailable = !!(await cg.user?.isUserAccountAvailable?.());
        if (this.accountAvailable) {
          this.user = await cg.user.getUser();
          cg.user.addAuthListener?.((u) => {
            this.user = u;
          });
        }
      } catch {
        // Guest mode fallback
      }
    } catch {
      this.sdk = null;
      this.initialized = false;
    }
  }

  getUser(): CgUser | null {
    return this.user;
  }

  canSignIn(): boolean {
    return this.initialized && this.accountAvailable && !this.user;
  }

  async promptSignIn(): Promise<CgUser | null> {
    if (!this.sdk || !this.accountAvailable) return null;
    try {
      const u = await this.sdk.user.showAuthPrompt();
      if (u) this.user = u;
      return u;
    } catch {
      return null;
    }
  }

  getData(key: string): string | null {
    if (!this.initialized || !this.sdk) return null;
    try {
      return this.sdk.data.getItem(key);
    } catch {
      return null;
    }
  }

  setData(key: string, value: string): void {
    if (!this.initialized || !this.sdk) return;
    try {
      this.sdk.data.setItem(key, value);
    } catch {
      // Ignore if dataModuleDisabled on standalone preview
    }
  }

  loadingStart(): void {
    try {
      this.sdk?.game?.loadingStart?.();
    } catch {}
  }

  loadingStop(): void {
    try {
      this.sdk?.game?.loadingStop?.();
    } catch {}
  }

  gameplayStart(): void {
    if (this.gameplayActive) return;
    this.gameplayActive = true;
    try {
      this.sdk?.game?.gameplayStart?.();
    } catch {}
  }

  gameplayStop(): void {
    if (!this.gameplayActive) return;
    this.gameplayActive = false;
    try {
      this.sdk?.game?.gameplayStop?.();
    } catch {}
  }

  happytime(): void {
    try {
      this.sdk?.game?.happytime?.();
    } catch {}
  }
}

export const crazy = new CrazyBridge();
