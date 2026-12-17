/**
 * Machine translators may translate the words inside {blanks} ("{bags}" →
 * "{сумки}"). Before translating, each blank becomes a numbered marker that
 * translators leave alone, and it is put back afterwards. If a marker is lost,
 * the save checks catch the missing blank.
 */
export function protectBlanks(text: string): { text: string; keys: string[] } {
  const keys: string[] = [];
  const out = text.replace(/\{([a-z]+)\}/g, (_m, k: string) => {
    keys.push(k);
    return `{${keys.length}}`;
  });
  return { text: out, keys };
}

export function restoreBlanks(text: string, keys: string[]): string {
  // Translators sometimes add spaces inside the brackets or use full-width ones.
  return text.replace(/[{｛]\s*(\d+)\s*[}｝]/g, (m, n: string) => {
    const k = keys[Number(n) - 1];
    return k ? `{${k}}` : m;
  });
}
