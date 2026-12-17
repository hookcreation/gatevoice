/** Matches a blank such as {flight}. */
const BLANK = /\{(\w+)\}/g;

/** Unique blank names in the order they first appear. */
export function blankKeys(text: string): string[] {
  return [...new Set([...text.matchAll(BLANK)].map((m) => m[1]))];
}

/**
 * Replace each {blank} with its value. Blanks with no value (or only spaces)
 * get `placeholder`, so staff can see what is still missing.
 */
export function fillBlanks(
  text: string,
  values: Record<string, string> | undefined,
  placeholder = '___',
): string {
  return text.replace(BLANK, (_m, key: string) => {
    const v = values?.[key]?.trim();
    return v ? v : placeholder;
  });
}

/** Blank names in `text` that have no value yet. */
export function missingBlanks(text: string, values: Record<string, string> | undefined): string[] {
  return blankKeys(text).filter((k) => !values?.[k]?.trim());
}

/**
 * Tidy blanks typed by staff: "[Flight]", "{ Flight }" and "{flight no}" all
 * become "{flight}" / "{flightno}". Lower-case, no spaces.
 */
export function normalizeBlanks(text: string): string {
  const norm = (k: string) => k.trim().toLowerCase().replace(/\s+/g, '');
  return text
    .replace(/\[\s*(\w[\w ]*?)\s*\]/g, (_m, k: string) => `{${norm(k)}}`)
    .replace(/\{\s*(\w[\w ]*?)\s*\}/g, (_m, k: string) => `{${norm(k)}}`);
}

/** Split text into literal parts and blanks, for rendering inline inputs. */
export function splitBlanks(text: string): ({ text: string } | { blank: string })[] {
  const out: ({ text: string } | { blank: string })[] = [];
  let last = 0;
  for (const m of text.matchAll(BLANK)) {
    if (m.index! > last) out.push({ text: text.slice(last, m.index) });
    out.push({ blank: m[1] });
    last = m.index! + m[0].length;
  }
  if (last < text.length) out.push({ text: text.slice(last) });
  return out;
}
