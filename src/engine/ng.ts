// Native Newgrounds.io v3 bridge (AES-128-CBC via Web Crypto, zero external scripts)

const NG_APP_ID = '63391:mGL9INuI';
const NG_AES_KEY_B64 = 'YJ3nI4BR16+BAgyoXRSt1Q==';
const NG_GATEWAY = 'https://www.newgrounds.io/gateway_v3.php';

export const NG_SCOREBOARD_HIGH_SCORE = 16531;

export const NG_MEDALS = {
  FIRST_PLANET: 95487,
  BOSS_SLAYER: 95488,
  OVERCLOCK: 95489,
  BRUTAL_SURVIVOR: 95490,
  GALACTIC_CONQUEROR: 95491,
} as const;

interface NgResponse {
  success?: boolean;
  result?: {
    data?: {
      success?: boolean;
      session?: { expired?: boolean; user?: { name?: string } | null };
      medal?: { id?: number; name?: string; unlocked?: boolean };
      medals?: Array<{ id: number; name: string; unlocked: boolean }>;
      score?: { value?: number };
    };
  };
}

class NewgroundsBridge {
  private sessionId: string | null = null;
  private username: string | null = null;
  private active = false;
  private cryptoKey: CryptoKey | null = null;
  private unlockedCache = new Set<number>();
  private lastPostedScore = 0;

  async init(): Promise<void> {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const sid = params.get('ngio_session_id');
    const host = window.location.hostname.toLowerCase();
    const ref = (document.referrer || '').toLowerCase();
    const onNg =
      !!sid ||
      host.includes('ungrounded.net') ||
      host.includes('newgrounds.com') ||
      ref.includes('newgrounds.com');
    if (!onNg) return;

    this.active = true;
    this.sessionId = sid;
    if (!this.sessionId) return;

    try {
      const sess = await this.call('App.checkSession', {});
      const data = sess?.result?.data;
      if (data?.success && data.session && !data.session.expired && data.session.user) {
        this.username = data.session.user.name || null;
        const listRes = await this.call('Medal.getList', {});
        const medals = listRes?.result?.data?.medals;
        if (Array.isArray(medals)) {
          for (const m of medals) {
            if (m.unlocked) this.unlockedCache.add(m.id);
          }
        }
      } else {
        this.sessionId = null;
      }
    } catch {
      // Guest / offline fallback
    }
  }

  isActive(): boolean {
    return this.active;
  }

  getUsername(): string | null {
    return this.username;
  }

  unlockMedal(medalId: number, onUnlocked?: (medalName: string) => void): void {
    if (!this.active || !this.sessionId) return;
    if (this.unlockedCache.has(medalId)) return;
    this.unlockedCache.add(medalId);

    void this.call('Medal.unlock', { id: medalId })
      .then((res) => {
        const data = res?.result?.data;
        if (data?.success && data.medal) {
          onUnlocked?.(data.medal.name || 'Medal Unlocked');
        } else {
          this.unlockedCache.delete(medalId);
        }
      })
      .catch(() => {
        this.unlockedCache.delete(medalId);
      });
  }

  postScore(score: number): void {
    if (!this.active || !this.sessionId) return;
    const val = Math.floor(score);
    if (val <= 0 || val <= this.lastPostedScore) return;
    this.lastPostedScore = val;

    void this.call('ScoreBoard.postScore', { id: NG_SCOREBOARD_HIGH_SCORE, value: val }).catch(() => {
      // Keep local best intact even if network call fails
    });
  }

  private async getAesKey(): Promise<CryptoKey | null> {
    if (this.cryptoKey) return this.cryptoKey;
    if (!window.crypto?.subtle) return null;
    const bin = atob(NG_AES_KEY_B64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    this.cryptoKey = await window.crypto.subtle.importKey('raw', bytes, { name: 'AES-CBC' }, false, ['encrypt']);
    return this.cryptoKey;
  }

  private async encryptExecute(component: string, parameters: Record<string, unknown>): Promise<string> {
    const key = await this.getAesKey();
    if (!key) throw new Error('WebCrypto unavailable');
    const iv = window.crypto.getRandomValues(new Uint8Array(16));
    const json = JSON.stringify({ component, parameters });
    const pt = new TextEncoder().encode(json);
    const ct = new Uint8Array(await window.crypto.subtle.encrypt({ name: 'AES-CBC', iv }, key, pt));
    const combined = new Uint8Array(iv.length + ct.length);
    combined.set(iv, 0);
    combined.set(ct, iv.length);
    let bin = '';
    for (let i = 0; i < combined.length; i++) bin += String.fromCharCode(combined[i]);
    return btoa(bin);
  }

  private async call(component: string, parameters: Record<string, unknown>): Promise<NgResponse | null> {
    const secure = await this.encryptExecute(component, parameters);
    const payload: Record<string, unknown> = {
      app_id: NG_APP_ID,
      execute: { secure },
    };
    if (this.sessionId) payload.session_id = this.sessionId;
    const body = new URLSearchParams({ input: JSON.stringify(payload) });
    const res = await fetch(NG_GATEWAY, { method: 'POST', body });
    if (!res.ok) return null;
    return (await res.json()) as NgResponse;
  }
}

export const ng = new NewgroundsBridge();
