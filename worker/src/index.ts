import languages from '../../shared/languages.json';
import { backTranslate, translateLive, translateTemplate, UpstreamError } from './claude';
import type { Env } from './env';
import { allowRequest } from './ratelimit';
import { azureStt, azureTts } from './speech';

/**
 * GateVoice backend. Serves the built app and these endpoints:
 *
 *   GET  /api/health              which features this server has keys for
 *   POST /api/translate-template  { en, langs: ["ru", ...] }        -> { translations: { ru: "...", ... } }
 *   POST /api/back-translate      { translations: { ru: "...", ... } } -> { back: { ru: "...", ... } }
 *   POST /api/translate           { text, from: "en", to: "ru" }    -> { text }
 *   POST /api/tts                 { text, lang: "ps" }               -> audio/mpeg
 *   POST /api/stt?lang=ps         body: 16 kHz mono WAV              -> { text }
 *
 * API keys only ever live here, never in the app.
 */

type Lang = (typeof languages.passenger)[number];
const ALL: Lang[] = [languages.staff, ...languages.passenger];
const byCode = (code: unknown) => (typeof code === 'string' ? ALL.find((l) => l.code === code) : undefined);

const MAX_TEXT = 1000;
const MAX_AUDIO = 1_200_000; // ~37 s of 16 kHz 16-bit mono

class HttpError extends Error {
  constructor(public status: number, public code: string) {
    super(code);
  }
}

function cors(req: Request, env: Env): Record<string, string> {
  const origin = req.headers.get('Origin');
  const allowed = (env.ALLOWED_ORIGINS ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  if (!origin || !allowed.includes(origin)) return {};
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, X-Device-Id',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
}

const json = (data: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers } });

async function readJson(req: Request): Promise<Record<string, unknown>> {
  const len = Number(req.headers.get('Content-Length') ?? 0);
  if (len > 64_000) throw new HttpError(413, 'too_large');
  try {
    const body = await req.json();
    if (body && typeof body === 'object' && !Array.isArray(body)) return body as Record<string, unknown>;
  } catch {
    /* fall through */
  }
  throw new HttpError(400, 'bad_json');
}

function text(v: unknown, max = MAX_TEXT): string {
  if (typeof v !== 'string' || !v.trim()) throw new HttpError(400, 'missing_text');
  if (v.length > max) throw new HttpError(413, 'text_too_long');
  return v.trim();
}

function needClaude(env: Env) {
  if (!env.ANTHROPIC_API_KEY) throw new HttpError(503, 'not_configured');
}
function needAzure(env: Env) {
  if (!env.AZURE_SPEECH_KEY || !env.AZURE_SPEECH_REGION) throw new HttpError(503, 'not_configured');
}

async function sha256(s: string) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function route(req: Request, env: Env, ctx: ExecutionContext, path: string): Promise<Response> {
  if (path === 'health' && req.method === 'GET') {
    return json({ ok: true, translate: !!env.ANTHROPIC_API_KEY, speech: !!(env.AZURE_SPEECH_KEY && env.AZURE_SPEECH_REGION) });
  }
  if (req.method !== 'POST') throw new HttpError(405, 'method_not_allowed');
  if (!(await allowRequest(req, env))) throw new HttpError(429, 'rate_limited');

  switch (path) {
    case 'translate-template': {
      needClaude(env);
      const body = await readJson(req);
      const en = text(body.en);
      const codes = Array.isArray(body.langs) ? body.langs : [];
      const langs = codes.map(byCode).filter((l): l is Lang => !!l && l.code !== 'en');
      if (!langs.length || langs.length !== codes.length) throw new HttpError(400, 'unsupported');
      return json({ translations: await translateTemplate(env, en, langs) });
    }
    case 'back-translate': {
      needClaude(env);
      const body = await readJson(req);
      const tr = body.translations;
      if (!tr || typeof tr !== 'object') throw new HttpError(400, 'bad_json');
      const items = Object.entries(tr as Record<string, unknown>).map(([code, v]) => {
        const lang = byCode(code);
        if (!lang || lang.code === 'en') throw new HttpError(400, 'unsupported');
        return { lang, text: text(v, 2000) };
      });
      if (!items.length) throw new HttpError(400, 'missing_text');
      return json({ back: await backTranslate(env, items) });
    }
    case 'translate': {
      needClaude(env);
      const body = await readJson(req);
      const from = byCode(body.from);
      const to = byCode(body.to);
      if (!from || !to || from.code === to.code) throw new HttpError(400, 'unsupported');
      return json({ text: await translateLive(env, text(body.text), from, to) });
    }
    case 'tts': {
      needAzure(env);
      const body = await readJson(req);
      const lang = byCode(body.lang);
      if (!lang) throw new HttpError(400, 'unsupported');
      const say = text(body.text);
      // Same phrase + language = same audio: cache it at the edge to save quota.
      const cacheKey = new Request(`https://tts-cache.gatevoice/${lang.code}/${await sha256(`${lang.azureVoice}\n${say}`)}`);
      const cache = (caches as unknown as { default: Cache }).default;
      const hit = await cache.match(cacheKey);
      if (hit) return hit;
      const audio = await azureTts(env, say, lang.azureVoice, lang.azureLocale);
      const res = new Response(audio, { headers: { 'Content-Type': 'audio/mpeg', 'Cache-Control': 'public, max-age=2592000' } });
      ctx.waitUntil(cache.put(cacheKey, res.clone()));
      return res;
    }
    case 'stt': {
      needAzure(env);
      const lang = byCode(new URL(req.url).searchParams.get('lang'));
      if (!lang) throw new HttpError(400, 'unsupported');
      const len = Number(req.headers.get('Content-Length') ?? 0);
      if (len > MAX_AUDIO) throw new HttpError(413, 'too_large');
      const wav = await req.arrayBuffer();
      if (wav.byteLength > MAX_AUDIO) throw new HttpError(413, 'too_large');
      if (wav.byteLength < 44) throw new HttpError(400, 'bad_audio');
      return json({ text: await azureStt(env, wav, lang.azureLocale) });
    }
    default:
      throw new HttpError(404, 'not_found');
  }
}

export default {
  async fetch(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(req.url);
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(req);

    const corsHeaders = cors(req, env);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders });

    let res: Response;
    try {
      res = await route(req, env, ctx, url.pathname.slice('/api/'.length));
    } catch (e) {
      if (e instanceof HttpError) res = json({ error: e.code }, e.status);
      else if (e instanceof UpstreamError) {
        console.error('upstream', e.message);
        res = json({ error: e.status === 503 ? 'busy' : 'upstream' }, e.status);
      } else {
        console.error(e);
        res = json({ error: 'server' }, 500);
      }
    }
    if (!Object.keys(corsHeaders).length) return res;
    const out = new Response(res.body, res);
    for (const [k, v] of Object.entries(corsHeaders)) out.headers.set(k, v);
    return out;
  },
} satisfies ExportedHandler<Env>;
