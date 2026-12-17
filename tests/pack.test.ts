import { describe, expect, it } from 'vitest';
import { LANGUAGES } from '../src/config/languages';
import seed from '../src/data/seed-phrases.json';
import { exportPack, importPack, LIMITS, PackError } from '../src/lib/pack';
import type { Template } from '../src/lib/types';

const opts = { now: 1_700_000_000_000, makeId: (i: number) => `id${i}` };
const all = (text: string) => Object.fromEntries(LANGUAGES.map((l) => [l.code, text]));

const good = {
  section: 'baggage',
  title: 'Bags on next plane',
  en: 'Your {bags} bags arrive on {flight}.',
  t: all('X {bags} Y {flight}'),
};
const pack = (templates: unknown[]) => JSON.stringify({ format: 'gatevoice-pack', version: 1, exportedAt: '', languages: [], templates });

describe('importPack', () => {
  it('imports valid templates as custom templates with new ids', () => {
    const r = importPack(pack([good]), LANGUAGES, [], opts);
    expect(r.skipped).toEqual([]);
    expect(r.templates).toEqual([
      { id: 'id0', section: 'baggage', title: 'Bags on next plane', en: good.en, t: good.t, builtIn: false, updatedAt: opts.now },
    ]);
  });

  it('round-trips an exported pack', () => {
    const t: Template = { id: 'a', builtIn: false, updatedAt: 1, ...good, section: 'baggage', review: all('draft: needs native-speaker check') };
    const r = importPack(JSON.stringify(exportPack([t], LANGUAGES)), LANGUAGES, [], opts);
    expect(r.templates[0]).toMatchObject({ en: t.en, t: t.t, section: 'baggage', review: t.review });
  });

  it('accepts packs copied from the prototype (cat labels)', () => {
    const r = importPack(JSON.stringify({ gatevoice: 1, templates: [{ cat: 'Gate', title: 'Hi', en: 'Hi', t: all('Hi') }] }), LANGUAGES, [], opts);
    expect(r.templates[0].section).toBe('gate');
  });

  it('accepts every seed phrase', () => {
    const r = importPack(JSON.stringify({ gatevoice: 1, templates: seed.phrases }), LANGUAGES, [], opts);
    expect(r.skipped).toEqual([]);
    expect(r.templates).toHaveLength(seed.phrases.length);
  });

  it('skips templates that fail the save checks, with reasons', () => {
    const missingBlank = { ...good, title: 'No blank', t: { ...good.t, de: 'Ihr Gepäck kommt.' } };
    const missingLang = { ...good, title: 'No Pashto', t: { ...good.t, ps: undefined } };
    const r = importPack(pack([good, missingBlank, missingLang, 'junk', { title: 'No en', t: {} }]), LANGUAGES, [], opts);
    expect(r.templates).toHaveLength(1);
    expect(r.skipped.map((s) => s.title)).toEqual(['No blank', 'No Pashto', 'Template 4', 'No en']);
    expect(r.skipped[0].reasons.join(' ')).toMatch(/German is missing \{bags\}, \{flight\}/);
    expect(r.skipped[1].reasons.join(' ')).toMatch(/Missing translation: Pashto/);
  });

  it('skips exact duplicates of templates already on the phone, and within the pack', () => {
    const existing: Template = { id: 'x', builtIn: false, updatedAt: 0, ...good, section: 'baggage' };
    const r = importPack(pack([good, good]), LANGUAGES, [existing], opts);
    expect(r.templates).toHaveLength(0);
    expect(r.duplicates).toBe(2);
    const r2 = importPack(pack([good, good]), LANGUAGES, [], opts);
    expect(r2.templates).toHaveLength(1);
    expect(r2.duplicates).toBe(1);
  });

  it('defaults an unknown section to Help and an empty title to the English', () => {
    const r = importPack(pack([{ ...good, section: 'lounge', title: ' ' }]), LANGUAGES, [], opts);
    expect(r.templates[0].section).toBe('help');
    expect(r.templates[0].title).toBe(good.en.slice(0, 40));
  });

  it('normalises [blank] style in the English and strips control / bidi override characters', () => {
    const r = importPack(pack([{ ...good, en: 'Your [bags] bags arrive on {flight}.‮', title: 'A\u0000B' }]), LANGUAGES, [], opts);
    expect(r.templates[0].en).toBe(good.en);
    expect(r.templates[0].title).toBe('AB');
  });

  it('ignores extra languages and unknown fields', () => {
    const r = importPack(pack([{ ...good, t: { ...good.t, xx: 'extra' }, evil: '<script>' }]), LANGUAGES, [], opts);
    expect(Object.keys(r.templates[0].t).sort()).toEqual(LANGUAGES.map((l) => l.code).sort());
    expect(r.templates[0]).not.toHaveProperty('evil');
  });

  it.each([
    ['', /Paste a pack/],
    ['not json', /not valid JSON/],
    ['[]', /not a GateVoice pack/],
    ['{"templates": []}', /not a GateVoice pack/],
    [pack([]), /empty/],
    [JSON.stringify({ format: 'gatevoice-pack', version: 99, templates: [good] }), /newer version/],
    [JSON.stringify({ format: 'gatevoice-pack', version: 1, templates: 'nope' }), /no templates/],
  ])('rejects bad input %#', (input, message) => {
    expect(() => importPack(input, LANGUAGES, [], opts)).toThrow(PackError);
    expect(() => importPack(input, LANGUAGES, [], opts)).toThrow(message);
  });

  it('enforces size limits', () => {
    expect(() => importPack(pack(Array(LIMITS.maxTemplates + 1).fill(good)), LANGUAGES, [], opts)).toThrow(/at most/);
    expect(() => importPack('x'.repeat(LIMITS.maxBytes + 1), LANGUAGES, [], opts)).toThrow(/too large/);
    const r = importPack(pack([{ ...good, en: 'a'.repeat(LIMITS.maxText + 1) }]), LANGUAGES, [], opts);
    expect(r.skipped[0].reasons[0]).toMatch(/too long/);
  });
});
