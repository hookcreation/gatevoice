/**
 * Client for the GateVoice backend (worker/). The Claude and Azure keys live
 * only on the server; the app sends a random device id so the server can rate
 * limit per phone.
 */
import { DownloadNeedsTap, DownloadStuck, NoDeviceTranslator, hasDeviceTranslator, translateOnDevice } from './onDevice';

const BASE = (import.meta.env.VITE_API_BASE as string | undefined)?.replace(/\/$/, '') ?? '';

export type ApiErrorCode =
  | 'offline'
  | 'rate_limited'
  | 'not_configured'
  | 'unsupported'
  | 'server'
  | 'bad_response'
  | 'no_device'
  | 'needs_tap'
  | 'download_stuck';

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

export type TranslatedVia = 'server' | 'device';

/** Is this an error the free on-device translator can step in for? */
function serverUnavailable(e: unknown): boolean {
  return e instanceof ApiError && (e.code === 'not_configured' || e.code === 'offline');
}

function deviceError(e: unknown, fallback: unknown): unknown {
  if (e instanceof DownloadNeedsTap) return new ApiError('needs_tap');
  if (e instanceof DownloadStuck) return new ApiError('download_stuck');
  if (e instanceof NoDeviceTranslator) return fallback instanceof ApiError && fallback.code === 'offline' ? fallback : new ApiError('no_device');
  return e;
}

/**
 * Translate an English template into every passenger language. Uses the
 * GateVoice server when it is set up; otherwise the browser's free built-in
 * translator. `skipped` lists languages that came back empty (the browser has
 * no translator for them), for staff to type by hand.
 */
export async function translateTemplate(en: string, codes: readonly string[]) {
  try {
    const r = await postJson<{ translations: unknown }>('translate-template', { en, langs: codes }, 90_000);
    return { t: asRecord(r.translations, codes), via: 'server' as TranslatedVia, skipped: [] as string[] };
  } catch (e) {
    if (!serverUnavailable(e) || !hasDeviceTranslator()) throw e;
    // All at once: a first-time download needs the tap that started this, and
    // the browser only honours a tap for a few seconds.
    const results = await Promise.allSettled(codes.map((c) => translateOnDevice(en, 'en', c)));
    const t: Record<string, string> = {};
    const skipped: string[] = [];
    results.forEach((r, i) => {
      const c = codes[i];
      if (r.status === 'fulfilled') t[c] = r.value;
      else if (r.reason instanceof NoDeviceTranslator) {
        t[c] = '';
        skipped.push(c);
      } else throw deviceError(r.reason, e);
    });
    if (skipped.length === codes.length) throw deviceError(new NoDeviceTranslator('en', '*'), e);
    return { t, via: 'device' as TranslatedVia, skipped };
  }
}

/** Back-translate each translation into English ("Passenger hears: …"). */
export async function backTranslate(t: Record<string, string>) {
  const codes = Object.keys(t);
  try {
    const r = await postJson<{ back: unknown }>('back-translate', { translations: t }, 90_000);
    return asRecord(r.back, codes);
  } catch (e) {
    if (!serverUnavailable(e) || !hasDeviceTranslator()) throw e;
    const todo = codes.filter((c) => t[c]?.trim());
    const results = await Promise.allSettled(todo.map((c) => translateOnDevice(t[c], c, 'en')));
    const back: Record<string, string> = {};
    results.forEach((r, i) => {
      if (r.status === 'fulfilled') back[todo[i]] = r.value;
      else if (!(r.reason instanceof NoDeviceTranslator)) throw deviceError(r.reason, e);
    });
    if (!Object.keys(back).length) throw deviceError(new NoDeviceTranslator('*', 'en'), e);
    return back;
  }
}

/** Live talk: translate one spoken sentence. `from`/`to` are language codes ("en" = staff). */
export async function translateLive(text: string, from: string, to: string): Promise<string> {
  try {
    const r = await postJson<{ text: unknown }>('translate', { text, from, to }, 30_000);
    if (typeof r.text !== 'string' || !r.text.trim()) throw new ApiError('bad_response');
    return r.text.trim();
  } catch (e) {
    if (!serverUnavailable(e) || !hasDeviceTranslator()) throw e;
    try {
      const out = await translateOnDevice(text, from, to);
      if (!out) throw new ApiError('bad_response');
      return out;
    } catch (d) {
      throw deviceError(d, e);
    }
  }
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
    case 'no_device':
      return 'This browser has no free translator for that language. Use a ready-made phrase or Show passenger, or set up the GateVoice server.';
    case 'needs_tap':
      return 'The free translator needs a one-time download for this language. Tap Translate to start it.';
    case 'download_stuck':
      return 'The free translator is still downloading this language (first time only, it can take a few minutes). Try again in a minute.';
    case 'unsupported':
      return 'That language is not supported for this.';
    default:
      return `Could not ${what} this time. Try again.`;
  }
}
