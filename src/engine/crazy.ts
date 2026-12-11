// CrazyGames HTML5 SDK v3 bridge with safe fallback for local LAN/dev testing.

export interface CgUser {
  username: string;
  profilePictureUrl: string;
}

interface CrazySdkV3 {
  environment?: 'local' | 'crazygames' | 'disabled';
  init: () => Promise<void>;
  data: {
    getItem: (key: string) => string | null;
    setItem: (key: string, value: string) => void;
  };
  user: {
    isUserAccountAvailable?: (() => Promise<boolean> | boolean) | boolean;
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
  ad?: {
    requestAd: (
      type: 'midgame' | 'rewarded',
      callbacks: {
        adStarted?: () => void;
        adFinished?: () => void;
        adError?: (err: unknown) => void;
      },
    ) => void;
  };
}

class CrazyBridge {
  private sdk: CrazySdkV3 | null = null;
  private initialized = false;
  private cloudReady = false;
  private user: CgUser | null = null;
  private accountAvailable = false;
  private gameplayActive = false;
  private loadingActive = false;
  private bootStopped = false;
  private onCloudSync: (() => void) | null = null;

  async init(onMuteChange?: (muted: boolean) => void, onCloudSync?: () => void): Promise<void> {
    this.onCloudSync = onCloudSync || null;
    // Also honor ?muteAudio=true query param for local CrazyGames QA testing
    try {
      const qMute = new URLSearchParams(window.location.search).get('muteAudio');
      if (qMute === 'true') onMuteChange?.(true);
    } catch {}

    const cg = (window as unknown as { CrazyGames?: { SDK?: CrazySdkV3 } }).CrazyGames?.SDK;
    if (!cg) return;
    this.sdk = cg;

    const finishSetup = async () => {
      if (cg.environment === 'disabled') {
        this.sdk = null;
        this.initialized = false;
        return;
      }
      this.initialized = true;
      if (!this.bootStopped) this.loadingStart();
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
        const rawAvail = cg.user?.isUserAccountAvailable;
        this.accountAvailable =
          typeof rawAvail === 'function' ? !!(await rawAvail.call(cg.user)) : Boolean(rawAvail);
        if (this.accountAvailable) {
          this.user = await cg.user.getUser();
          cg.user.addAuthListener?.((u) => {
            this.user = u;
            this.cloudReady = true;
            this.onCloudSync?.();
          });
        }
      } catch {
        // Guest mode fallback
      }
      this.cloudReady = true;
      this.onCloudSync?.();
    };

    try {
      const initPromise = cg.init().then(async () => {
        await finishSetup();
      }).catch(() => {});
      await Promise.race([
        initPromise,
        new Promise<void>((resolve) => setTimeout(resolve, 2500)),
      ]);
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
    if (!this.initialized || !this.sdk || !this.cloudReady) return;
    try {
      this.sdk.data.setItem(key, value);
    } catch {
      // Ignore if dataModuleDisabled on standalone preview
    }
  }

  isSdkReady(): boolean {
    return this.initialized && !!this.sdk;
  }

  requestAd(
    type: 'midgame' | 'rewarded',
    callbacks: {
      adStarted?: () => void;
      adFinished?: () => void;
      adError?: (err: unknown) => void;
    },
  ): void {
    if (!this.initialized || !this.sdk?.ad?.requestAd) {
      callbacks.adError?.({ code: 'adsDisabled' });
      return;
    }
    try {
      this.sdk.ad.requestAd(type, callbacks);
    } catch (err) {
      callbacks.adError?.(err);
    }
  }

  loadingStart(): void {
    if (this.loadingActive || !this.initialized || !this.sdk) return;
    this.loadingActive = true;
    try {
      this.sdk?.game?.loadingStart?.();
    } catch {}
  }

  loadingStop(): void {
    this.bootStopped = true;
    if (!this.loadingActive) return;
    this.loadingActive = false;
    try {
      this.sdk?.game?.loadingStop?.();
    } catch {}
  }

  gameplayStart(): void {
    if (!this.initialized || !this.sdk || this.gameplayActive) return;
    this.gameplayActive = true;
    try {
      this.sdk.game?.gameplayStart?.();
    } catch {}
  }

  gameplayStop(): void {
    if (!this.initialized || !this.sdk || !this.gameplayActive) return;
    this.gameplayActive = false;
    try {
      this.sdk.game?.gameplayStop?.();
    } catch {}
  }

  happytime(): void {
    if (!this.initialized || !this.sdk) return;
    try {
      this.sdk.game?.happytime?.();
    } catch {}
  }
}

export const crazy = new CrazyBridge();
