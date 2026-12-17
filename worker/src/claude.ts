import Anthropic from '@anthropic-ai/sdk';
import type { Env } from './env';
import { BACK_TRANSLATION_RULES, TRANSLATION_RULES } from './prompts';

export const DEFAULT_MODEL = 'claude-opus-5-5';

export class UpstreamError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

interface Lang {
  code: string;
  english: string;
}

function client(env: Env) {
  return new Anthropic({ apiKey: env.ANTHROPIC_API_KEY, maxRetries: 2 });
}

const escapeTags = (s: string) => s.replace(/</g, '‹').replace(/>/g, '›');

function stringRecordSchema(codes: string[]) {
  return {
    type: 'object',
    properties: Object.fromEntries(codes.map((c) => [c, { type: 'string' }])),
    required: codes,
    additionalProperties: false,
  };
}

async function ask(
  env: Env,
  opts: { system: string; user: string; effort: 'low' | 'medium'; schema?: Record<string, unknown>; maxTokens: number },
): Promise<string> {
  try {
    const res = await client(env).beta.messages.create({
      model: env.CLAUDE_MODEL || DEFAULT_MODEL,
      max_tokens: opts.maxTokens,
      system: opts.system,
      messages: [{ role: 'user', content: opts.user }],
      output_config: {
        effort: opts.effort,
        ...(opts.schema ? { format: { type: 'json_schema', schema: opts.schema } } : {}),
      },
      // If a safety classifier wrongly declines an ordinary airport message,
      // the API retries on a fallback model in the same call.
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
    });
    if (res.stop_reason === 'refusal') throw new UpstreamError(502, 'refused');
    if (res.stop_reason === 'max_tokens') throw new UpstreamError(502, 'truncated');
    const text = res.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join('').trim();
    if (!text) throw new UpstreamError(502, 'empty');
    return text;
  } catch (e) {
    if (e instanceof UpstreamError) throw e;
    if (e instanceof Anthropic.RateLimitError) throw new UpstreamError(503, 'upstream_busy');
    if (e instanceof Anthropic.AuthenticationError) throw new UpstreamError(500, 'bad_api_key');
    if (e instanceof Anthropic.APIError) throw new UpstreamError(502, `upstream_${e.status ?? 'error'}`);
    throw new UpstreamError(502, 'upstream_unreachable');
  }
}

function parseRecord(text: string, codes: string[]): Record<string, string> {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new UpstreamError(502, 'bad_json');
  }
  const out: Record<string, string> = {};
  for (const c of codes) {
    const v = (data as Record<string, unknown>)?.[c];
    if (typeof v !== 'string') throw new UpstreamError(502, 'bad_json');
    out[c] = v.trim();
  }
  return out;
}

/** English template -> every requested language, in one call. */
export async function translateTemplate(env: Env, en: string, langs: Lang[]) {
  const codes = langs.map((l) => l.code);
  const list = langs.map((l) => `- ${l.code}: ${l.english}`).join('\n');
  const text = await ask(env, {
    system: TRANSLATION_RULES,
    user: `Translate the staff message into each of these languages:\n${list}\n\nReturn a JSON object with exactly these keys (${codes.join(', ')}), each the translation as a string.\n\n<message>${escapeTags(en)}</message>`,
    effort: 'medium',
    schema: stringRecordSchema(codes),
    maxTokens: 16000,
  });
  return parseRecord(text, codes);
}

/** Each translation -> literal English, for "Passenger hears: …". */
export async function backTranslate(env: Env, items: { lang: Lang; text: string }[]) {
  const codes = items.map((i) => i.lang.code);
  const body = items.map((i) => `<translation lang="${i.lang.code}" name="${i.lang.english}">${escapeTags(i.text)}</translation>`).join('\n');
  const text = await ask(env, {
    system: BACK_TRANSLATION_RULES,
    user: `${body}\n\nReturn a JSON object with exactly these keys (${codes.join(', ')}), each the literal English back-translation as a string.`,
    effort: 'low',
    schema: stringRecordSchema(codes),
    maxTokens: 16000,
  });
  return parseRecord(text, codes);
}

/** Live talk: one sentence, staff <-> passenger. */
export async function translateLive(env: Env, text: string, from: Lang, to: Lang) {
  const who = from.code === 'en' ? 'The staff member said this in English' : `The passenger said this, probably in ${from.english} (it may be another language)`;
  return ask(env, {
    system: TRANSLATION_RULES,
    user: `${who}. It was transcribed from speech, so fix obvious speech-recognition errors from context. Translate it into ${to.english}.\n\n<message>${escapeTags(text)}</message>`,
    effort: 'low',
    maxTokens: 4000,
  });
}
