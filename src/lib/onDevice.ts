/**
 * Free, on-device translation with the browser's built-in Translator API
 * (Chrome 138+ on desktop, Chrome 161+ on supported Android phones). Nothing
 * is sent to a server, and once a language is downloaded it works offline.
 *
 * Chrome's translator covers Russian, Chinese, German, Italian and Korean, but
 * not Dari or Pashto; Safari and Firefox don't have it. Callers fall back to
 * typing those translations by hand.
 */
import { protectBlanks, restoreBlanks } from './protect';

type Availability = 'unavailable' | 'downloadable' | 'downloading' | 'available';

interface BrowserTranslator {
  translate(text: string): Promise<string>;
}
interface DownloadMonitor {
  addEventListener(type: 'downloadprogress', cb: (e: { loaded: number }) => void): void;
}
interface TranslatorStatic {
  availability(o: { sourceLanguage: string; targetLanguage: string }): Promise<Availability>;
  create(o: {
    sourceLanguage: string;
    targetLanguage: string;
    monitor?: (m: DownloadMonitor) => void;
  }): Promise<BrowserTranslator>;
}

/** This browser has no free translator for the language pair. */
export class NoDeviceTranslator extends Error {
  constructor(public from: string, public to: string) {
    super(`no on-device translator for ${from}→${to}`);
  }
}

/** The language must be downloaded first, and the browser wants a tap to start it. */
export class DownloadNeedsTap extends Error {}

/**
 * The download hasn't moved for a while. Chrome can wait a minute or two before
 * it starts, and keeps going in the background, so a later try usually works.
 */
export class DownloadStuck extends Error {}

/** Give up if a language download shows no progress for this long. */
export const STALL_MS = 45_000;

function api(): TranslatorStatic | undefined {
  return (globalThis as { Translator?: TranslatorStatic }).Translator;
}

export function hasDeviceTranslator(): boolean {
  return typeof api()?.create === 'function';
}

const cache = new Map<string, Promise<BrowserTranslator>>();

async function translatorFor(from: string, to: string): Promise<BrowserTranslator> {
  const T = api();
  if (!T) throw new NoDeviceTranslator(from, to);
  const key = `${from}>${to}`;
  let p = cache.get(key);
  if (!p) {
    p = (async () => {
      const opts = { sourceLanguage: from, targetLanguage: to };
      if ((await T.availability(opts)) === 'unavailable') throw new NoDeviceTranslator(from, to);
      try {
        return await createWithWatchdog(T, opts);
      } catch (e) {
        const name = (e as { name?: string })?.name;
        if (name === 'NotAllowedError') throw new DownloadNeedsTap();
        if (name === 'NotSupportedError') throw new NoDeviceTranslator(from, to);
        throw e;
      }
    })();
    cache.set(key, p);
    p.catch(() => cache.delete(key)); // let a later tap try again
  }
  return p;
}

/**
 * Chrome may wait a minute or two before a first download starts. Stop waiting
 * if nothing has moved for STALL_MS so staff aren't stuck on "Translating…";
 * the download carries on in the background for the next try.
 */
function createWithWatchdog(T: TranslatorStatic, opts: { sourceLanguage: string; targetLanguage: string }) {
  return new Promise<BrowserTranslator>((resolve, reject) => {
    let timer = setTimeout(stalled, STALL_MS);
    function stalled() {
      reject(new DownloadStuck());
    }
    T.create({
      ...opts,
      monitor(m) {
        m.addEventListener('downloadprogress', () => {
          clearTimeout(timer);
          timer = setTimeout(stalled, STALL_MS);
        });
      },
    }).then(
      (t) => {
        clearTimeout(timer);
        resolve(t);
      },
      (e) => {
        clearTimeout(timer);
        reject(e);
      },
    );
  });
}

/** Translate on this device. {blanks} are kept exactly. */
export async function translateOnDevice(text: string, from: string, to: string): Promise<string> {
  const tr = await translatorFor(from, to);
  const { text: safe, keys } = protectBlanks(text);
  return restoreBlanks((await tr.translate(safe)).trim(), keys);
}

/** For tests. */
export function resetDeviceTranslators() {
  cache.clear();
}
