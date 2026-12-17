import { blankKeys } from './blanks';

export interface LangRef {
  code: string;
  english: string;
}

export type SaveProblem =
  | { kind: 'empty-english' }
  | { kind: 'empty-translation'; lang: string }
  | { kind: 'missing-blank'; lang: string; blanks: string[] }
  | { kind: 'extra-blank'; lang: string; blanks: string[] };

/**
 * Save checks. A template can only be saved when:
 *  - the English is not empty,
 *  - every language has a non-empty translation,
 *  - every translation contains every {blank} used in the English,
 *  - no translation has a {blank} that the English doesn't have
 *    (it would show up as "___" because staff can never fill it).
 */
export function checkTemplate(
  en: string,
  t: Record<string, string | undefined>,
  langs: readonly LangRef[],
): SaveProblem[] {
  const problems: SaveProblem[] = [];
  if (!en.trim()) return [{ kind: 'empty-english' }];
  const keys = blankKeys(en);
  for (const l of langs) {
    const text = (t[l.code] ?? '').trim();
    if (!text) {
      problems.push({ kind: 'empty-translation', lang: l.code });
      continue;
    }
    const have = blankKeys(text);
    const missing = keys.filter((k) => !have.includes(k));
    if (missing.length) problems.push({ kind: 'missing-blank', lang: l.code, blanks: missing });
    const extra = have.filter((k) => !keys.includes(k));
    if (extra.length) problems.push({ kind: 'extra-blank', lang: l.code, blanks: extra });
  }
  return problems;
}

/** Plain-English messages for staff, one line per kind of problem. */
export function describeProblems(problems: SaveProblem[], langs: readonly LangRef[]): string[] {
  const name = (code: string) => langs.find((l) => l.code === code)?.english ?? code;
  const lines: string[] = [];
  if (problems.some((p) => p.kind === 'empty-english')) lines.push('The English phrase cannot be empty.');
  const empty = problems.filter((p) => p.kind === 'empty-translation');
  if (empty.length) lines.push(`Missing translation: ${empty.map((p) => name(p.lang)).join(', ')}.`);
  for (const p of problems) {
    if (p.kind === 'missing-blank')
      lines.push(`${name(p.lang)} is missing ${p.blanks.map((b) => `{${b}}`).join(', ')}. Add it, or tap Translate again.`);
    if (p.kind === 'extra-blank')
      lines.push(`${name(p.lang)} has ${p.blanks.map((b) => `{${b}}`).join(', ')}, which is not in the English. Remove it or add it to the English.`);
  }
  return lines;
}
