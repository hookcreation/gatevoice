/**
 * Client for the GateVoice backend (worker/). The Claude and Azure keys live
 * only on the server; the app sends a random device id so the server can rate
 * limit per phone.
 */
const BASE = (import.meta.env.VITE_API_BASE as string | undefined)?.replace(/\/$/, '') ?? '';

export type ApiErrorCode = 'offline' | 'rate_limited' | 'not_configured' | 'unsupported' | 'server' | 'bad_response';

export class ApiError extends Error {
  constructor(public code: ApiErrorCode, message?: string) {
    super(message ?? code);
  }
}

export function deviceId(): string {
  const KEY = 'gv.deviceId';
  try {
    let id = localStorage.getItem(KEY);
    if (!id) {
      id = crypto.randomUUID();
      localStorage.setItem(KEY, id);
    }
    return id;
  } catch {
    return 'no-storage';
  }
}

async function call(path: string, init: RequestInit & { timeoutMs?: number } = {}): Promise<Response> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) throw new ApiError('offline');
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), init.timeoutMs ?? 60_000);
  let res: Response;
  try {
    res = await fetch(`${BASE}/api/${path}`, {
      ...init,
      signal: ctrl.signal,
      headers: { 'X-Device-Id': deviceId(), ...(init.headers ?? {}) },
    });
  } catch {
    throw new ApiError('offline');
  } finally {
    clearTimeout(timer);
  }
  if (res.ok) return res;
  let code: ApiErrorCode = 'server';
  try {
    const body = (await res.json()) as { error?: string };
    if (body.error === 'not_configured' || body.error === 'unsupported') code = body.error;
  } catch {
    /* not JSON */
  }
  if (res.status === 429) code = 'rate_limited';
  // A static host with no GateVoice backend (e.g. GitHub Pages without
  // VITE_API_BASE) answers 404/405: treat it as "not set up".
  if (res.status === 404 || res.status === 405 || res.status === 501) code = 'not_configured';
  throw new ApiError(code);
}

async function postJson<T>(path: string, body: unknown, timeoutMs?: number): Promise<T> {
  const res = await call(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    timeoutMs,
  });
  try {
    return (await res.json()) as T;
  } catch {
    throw new ApiError('bad_response');
  }
}

function asRecord(v: unknown, codes: readonly string[]): Record<string, string> {
  if (!v || typeof v !== 'object') throw new ApiError('bad_response');
  const out: Record<string, string> = {};
  for (const c of codes) {
    const s = (v as Record<string, unknown>)[c];
    if (typeof s !== 'string') throw new ApiError('bad_response');
    out[c] = s.trim();
  }
  return out;
}

/** Translate an English template into every passenger language. */
export async function translateTemplate(en: string, codes: readonly string[]) {
  const r = await postJson<{ translations: unknown }>('translate-template', { en, langs: codes }, 90_000);
  return asRecord(r.translations, codes);
}

/** Back-translate each translation into English ("Passenger hears: …"). */
export async function backTranslate(t: Record<string, string>) {
  const codes = Object.keys(t);
  const r = await postJson<{ back: unknown }>('back-translate', { translations: t }, 90_000);
  return asRecord(r.back, codes);
}

/** Live talk: translate one spoken sentence. `from`/`to` are language codes ("en" = staff). */
export async function translateLive(text: string, from: string, to: string): Promise<string> {
  const r = await postJson<{ text: unknown }>('translate', { text, from, to }, 30_000);
  if (typeof r.text !== 'string' || !r.text.trim()) throw new ApiError('bad_response');
  return r.text.trim();
}

/** Cloud text-to-speech fallback. Returns MP3 audio. */
export async function cloudSpeak(text: string, lang: string): Promise<Blob> {
  const res = await call('tts', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, lang }),
    timeoutMs: 20_000,
  });
  return res.blob();
}

/** Cloud speech-to-text fallback. `audio` is 16 kHz mono WAV. */
export async function cloudListen(audio: Blob, lang: string): Promise<string> {
  const res = await call(`stt?lang=${encodeURIComponent(lang)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'audio/wav' },
    body: audio,
    timeoutMs: 30_000,
  });
  const r = (await res.json()) as { text?: unknown };
  return typeof r.text === 'string' ? r.text.trim() : '';
}

export function apiErrorMessage(e: unknown, what = 'translate'): string {
  const code = e instanceof ApiError ? e.code : 'server';
  switch (code) {
    case 'offline':
      return `No internet, so GateVoice can't ${what} right now. Saved phrases still work.`;
    case 'rate_limited':
      return 'Too many requests from this phone. Wait a minute and try again.';
    case 'not_configured':
      return 'This server is not set up for that yet. Ask whoever runs GateVoice for your team.';
    case 'unsupported':
      return 'That language is not supported for this.';
    default:
      return `Could not ${what} this time. Try again.`;
  }
}
