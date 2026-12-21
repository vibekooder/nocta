const KEY = 'nocta:ref';
const WINDOW_MS = 30 * 24 * 3600 * 1000;
export const REF_CODE = /^[a-z0-9]{4,20}$/;

/** Remembers the referral code from a /r/<code> link for 30 days. */
export function rememberReferral(code: string) {
  try { localStorage.setItem(KEY, JSON.stringify({ code, at: Date.now() })); } catch { /* storage blocked */ }
}

export function storedReferral(): string | undefined {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null') as { code?: string; at?: number } | null;
    if (v?.code && REF_CODE.test(v.code) && typeof v.at === 'number' && Date.now() - v.at < WINDOW_MS) return v.code;
  } catch { /* ignore */ }
  return undefined;
}

export function clearReferral() {
  try { localStorage.removeItem(KEY); } catch { /* ignore */ }
}
