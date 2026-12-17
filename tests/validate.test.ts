import { describe, expect, it } from 'vitest';
import { LANGUAGES } from '../src/config/languages';
import { checkTemplate, describeProblems } from '../src/lib/validate';

const langs = [
  { code: 'de', english: 'German' },
  { code: 'ps', english: 'Pashto' },
];

describe('checkTemplate (save checks)', () => {
  it('passes a complete template', () => {
    expect(checkTemplate('Flight {flight} is delayed.', { de: 'Flug {flight} hat Verspätung.', ps: 'الوتنه {flight} ځنډول شوې ده.' }, langs)).toEqual([]);
  });

  it('blocks an empty English phrase', () => {
    expect(checkTemplate('   ', { de: 'x', ps: 'y' }, langs)).toEqual([{ kind: 'empty-english' }]);
  });

  it('blocks empty or whitespace-only translations', () => {
    expect(checkTemplate('Hello', { de: 'Hallo', ps: '  ' }, langs)).toEqual([{ kind: 'empty-translation', lang: 'ps' }]);
    expect(checkTemplate('Hello', { de: 'Hallo' }, langs)).toEqual([{ kind: 'empty-translation', lang: 'ps' }]);
  });

  it('blocks a translation missing a blank from the English', () => {
    expect(checkTemplate('Bags {bags} on {flight}', { de: 'Gepäck {bags} auf Flug', ps: '{bags} {flight}' }, langs)).toEqual([
      { kind: 'missing-blank', lang: 'de', blanks: ['flight'] },
    ]);
  });

  it('catches a translated blank name', () => {
    expect(checkTemplate('Flight {flight}', { de: 'Flug {Flug}', ps: '{flight}' }, langs)).toEqual([
      { kind: 'missing-blank', lang: 'de', blanks: ['flight'] },
      { kind: 'extra-blank', lang: 'de', blanks: ['Flug'] },
    ]);
  });

  it('works for every configured language', () => {
    const t = Object.fromEntries(LANGUAGES.map((l) => [l.code, `x {gate}`]));
    expect(checkTemplate('Go to gate {gate}', t, LANGUAGES)).toEqual([]);
    delete t[LANGUAGES[LANGUAGES.length - 1].code];
    expect(checkTemplate('Go to gate {gate}', t, LANGUAGES)).toHaveLength(1);
  });
});

describe('describeProblems', () => {
  it('names languages in plain English', () => {
    const lines = describeProblems(checkTemplate('Bags {bags}', { de: '', ps: 'بکسونه' }, langs), langs);
    expect(lines).toEqual(['Missing translation: German.', 'Pashto is missing {bags}. Add it, or tap Translate again.']);
  });
});
