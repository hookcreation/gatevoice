import { toSectionId } from '../config/fields';
import { normalizeBlanks } from './blanks';
import type { Template } from './types';
import { checkTemplate, describeProblems, type LangRef } from './validate';

/**
 * Share packs: a JSON file (or copied text) of templates that one staff member
 * sends to colleagues.
 *
 *   { "format": "gatevoice-pack", "version": 1, "exportedAt": "...",
 *     "languages": ["ru", ...], "templates": [ { section, title, en, t, review? } ] }
 *
 * Packs copied from the prototype ({ "gatevoice": 1, "templates": [...] }) are
 * accepted too.
 */
export const PACK_FORMAT = 'gatevoice-pack';
export const PACK_VERSION = 1;

export const LIMITS = {
  maxBytes: 2_000_000,
  maxTemplates: 500,
  maxText: 2000,
  maxTitle: 80,
};

export interface PackTemplate {
  section: string;
  title: string;
  en: string;
  t: Record<string, string>;
  review?: Record<string, string>;
}

export interface Pack {
  format: typeof PACK_FORMAT;
  version: number;
  exportedAt: string;
  languages: string[];
  templates: PackTemplate[];
}

export class PackError extends Error {}

export function exportPack(templates: Template[], langs: readonly LangRef[], now = new Date()): Pack {
  return {
    format: PACK_FORMAT,
    version: PACK_VERSION,
    exportedAt: now.toISOString(),
    languages: langs.map((l) => l.code),
    templates: templates.map((m) => ({
      section: m.section,
      title: m.title,
      en: m.en,
      t: Object.fromEntries(langs.map((l) => [l.code, m.t[l.code] ?? ''])),
      ...(m.review ? { review: m.review } : {}),
    })),
  };
}

export interface ImportResult {
  templates: Template[];
  skipped: { title: string; reasons: string[] }[];
  duplicates: number;
}

// Strip control characters (keep tab/newline) and the bidi override chars that
// can be used to disguise text.
// eslint-disable-next-line no-control-regex
const UNSAFE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F‪-‮⁦-⁩]/g;
const clean = (s: string, max: number) => s.replace(UNSAFE, '').trim().slice(0, max);
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Same English and same translations = same template. */
const fingerprint = (en: string, t: Record<string, string>, langs: readonly LangRef[]) =>
  JSON.stringify([en.trim(), ...langs.map((l) => (t[l.code] ?? '').trim())]);

/**
 * Validate and convert a pack. Throws PackError if the pack as a whole can't be
 * read. Templates that fail the save checks are skipped and reported; exact
 * duplicates of templates already on the phone are skipped silently (counted).
 */
export function importPack(
  input: string | unknown,
  langs: readonly LangRef[],
  existing: Template[],
  opts: { now?: number; makeId?: (i: number) => string } = {},
): ImportResult {
  const now = opts.now ?? Date.now();
  const makeId = opts.makeId ?? ((i: number) => `m${now.toString(36)}_${i}_${Math.random().toString(36).slice(2, 7)}`);

  let data: unknown = input;
  if (typeof input === 'string') {
    if (input.length > LIMITS.maxBytes) throw new PackError('This pack is too large.');
    const text = input.trim();
    if (!text) throw new PackError('Paste a pack or choose a file first.');
    try {
      data = JSON.parse(text);
    } catch {
      throw new PackError('This is not a GateVoice pack (the text is not valid JSON).');
    }
  }
  if (!isObj(data)) throw new PackError('This is not a GateVoice pack.');
  const isNew = data.format === PACK_FORMAT;
  const isPrototype = data.gatevoice === 1;
  if (!isNew && !isPrototype) throw new PackError('This is not a GateVoice pack.');
  if (isNew && (typeof data.version !== 'number' || data.version > PACK_VERSION))
    throw new PackError('This pack was made by a newer version of GateVoice. Update the app and try again.');
  if (!Array.isArray(data.templates)) throw new PackError('This pack has no templates.');
  if (data.templates.length === 0) throw new PackError('This pack is empty.');
  if (data.templates.length > LIMITS.maxTemplates)
    throw new PackError(`A pack can have at most ${LIMITS.maxTemplates} templates.`);

  const seen = new Set(existing.map((m) => fingerprint(m.en, m.t, langs)));
  const result: ImportResult = { templates: [], skipped: [], duplicates: 0 };

  data.templates.forEach((raw, i) => {
    const label = isObj(raw) && typeof raw.title === 'string' && raw.title.trim() ? clean(raw.title, LIMITS.maxTitle) : `Template ${i + 1}`;
    if (!isObj(raw)) {
      result.skipped.push({ title: label, reasons: ['Not a template.'] });
      return;
    }
    const reasons: string[] = [];
    if (typeof raw.en !== 'string') reasons.push('No English phrase.');
    if (!isObj(raw.t)) reasons.push('No translations.');
    for (const [k, v] of [['en', raw.en], ...Object.entries(isObj(raw.t) ? raw.t : {})] as [string, unknown][]) {
      if (typeof v === 'string' && v.length > LIMITS.maxText) reasons.push(`Text for "${k}" is too long.`);
    }
    if (reasons.length) {
      result.skipped.push({ title: label, reasons });
      return;
    }
    const en = normalizeBlanks(clean(raw.en as string, LIMITS.maxText));
    const tr = raw.t as Record<string, unknown>;
    const t: Record<string, string> = {};
    for (const l of langs) t[l.code] = typeof tr[l.code] === 'string' ? clean(tr[l.code] as string, LIMITS.maxText) : '';

    const problems = checkTemplate(en, t, langs);
    if (problems.length) {
      result.skipped.push({ title: label, reasons: describeProblems(problems, langs) });
      return;
    }
    const fp = fingerprint(en, t, langs);
    if (seen.has(fp)) {
      result.duplicates++;
      return;
    }
    seen.add(fp);

    let review: Record<string, string> | undefined;
    if (isObj(raw.review)) {
      review = {};
      for (const l of langs) {
        const r = raw.review[l.code];
        if (typeof r === 'string') review[l.code] = clean(r, 200);
      }
    }
    result.templates.push({
      id: makeId(i),
      section: toSectionId(raw.section) ?? toSectionId(raw.cat) ?? 'help',
      title: label === `Template ${i + 1}` ? en.slice(0, 40) : label,
      en,
      t,
      ...(review ? { review } : {}),
      builtIn: false,
      updatedAt: now,
    });
  });
  return result;
}
