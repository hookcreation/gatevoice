import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, backTranslate, translateLive, translateTemplate } from '../src/lib/api';
import { STALL_MS, resetDeviceTranslators } from '../src/lib/onDevice';
import { protectBlanks, restoreBlanks } from '../src/lib/protect';

describe('protectBlanks / restoreBlanks', () => {
  it('swaps blanks for numbered markers and back', () => {
    const p = protectBlanks('Your {bags} bags are on flight {flight}.');
    expect(p.text).toBe('Your {1} bags are on flight {2}.');
    expect(restoreBlanks('Ваши {1} сумки на рейсе {2}.', p.keys)).toBe('Ваши {bags} сумки на рейсе {flight}.');
  });

  it('handles reordering, spaces and full-width brackets', () => {
    const p = protectBlanks('{flight} at {time}');
    expect(restoreBlanks('{ 2 }に｛1｝', p.keys)).toBe('{time}に{flight}');
  });

  it('leaves unknown markers alone so the save checks can catch them', () => {
    expect(restoreBlanks('{3}', ['a'])).toBe('{3}');
  });
});

/** A fake built-in translator: knows every language except Dari and Pashto. */
function fakeTranslator(opts: { needsTap?: boolean } = {}) {
  const NO = new Set(['fa', 'ps']);
  return {
    availability: vi.fn(async ({ sourceLanguage: s, targetLanguage: t }) =>
      NO.has(s) || NO.has(t) ? 'unavailable' : 'available',
    ),
    create: vi.fn(async ({ sourceLanguage: s, targetLanguage: t }) => {
      if (opts.needsTap) throw Object.assign(new Error('needs activation'), { name: 'NotAllowedError' });
      return { translate: async (text: string) => `[${s}>${t}] ${text}` };
    }),
  };
}

function serverAnswers(status: number, body: unknown = {}) {
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(body), { status })));
}

const CODES = ['ru', 'zh', 'de', 'fa', 'ps'];

describe('translation fallback to the browser', () => {
  beforeEach(() => resetDeviceTranslators());
  afterEach(() => vi.unstubAllGlobals());

  it('uses the server when it is set up', async () => {
    serverAnswers(200, { translations: Object.fromEntries(CODES.map((c) => [c, `${c} text`])) });
    vi.stubGlobal('Translator', fakeTranslator());
    const r = await translateTemplate('Hello', CODES);
    expect(r.via).toBe('server');
    expect(r.t.fa).toBe('fa text');
  });

  it('falls back to the browser when there is no server, skipping Dari and Pashto', async () => {
    serverAnswers(405); // GitHub Pages: no backend
    vi.stubGlobal('Translator', fakeTranslator());
    const r = await translateTemplate('Bags: {bags}', CODES);
    expect(r.via).toBe('device');
    expect(r.skipped).toEqual(['fa', 'ps']);
    expect(r.t.ru).toBe('[en>ru] Bags: {bags}');
    expect(r.t.fa).toBe('');
  });

  it('keeps the "not set up" error when the browser has no translator', async () => {
    serverAnswers(405);
    await expect(translateTemplate('Hello', CODES)).rejects.toMatchObject({ code: 'not_configured' });
  });

  it('does not hide real server errors', async () => {
    serverAnswers(500);
    vi.stubGlobal('Translator', fakeTranslator());
    await expect(translateTemplate('Hello', CODES)).rejects.toMatchObject({ code: 'server' });
  });

  it('back-translates the languages it can', async () => {
    serverAnswers(404);
    vi.stubGlobal('Translator', fakeTranslator());
    const back = await backTranslate({ ru: 'Привет', fa: 'سلام', de: '' });
    expect(back).toEqual({ ru: '[ru>en] Привет' });
  });

  it('live talk: translates, or explains when the language has no free translator', async () => {
    serverAnswers(405);
    vi.stubGlobal('Translator', fakeTranslator());
    await expect(translateLive('Hello', 'en', 'de')).resolves.toBe('[en>de] Hello');
    const err = await translateLive('Hello', 'en', 'ps').catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err.code).toBe('no_device');
  });

  it('asks for a tap when the language still has to be downloaded', async () => {
    serverAnswers(405);
    vi.stubGlobal('Translator', fakeTranslator({ needsTap: true }));
    await expect(translateLive('Hello', 'en', 'de')).rejects.toMatchObject({ code: 'needs_tap' });
  });
});

describe('stuck downloads', () => {
  beforeEach(() => resetDeviceTranslators());
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('gives up with a clear error when the download never moves', async () => {
    vi.useFakeTimers();
    serverAnswers(405);
    vi.stubGlobal('Translator', {
      availability: async () => 'downloadable',
      create: () => new Promise(() => {}), // Chrome accepted it but never downloads
    });
    const p = translateLive('Hello', 'en', 'de').catch((e) => e);
    await vi.advanceTimersByTimeAsync(STALL_MS + 1);
    expect(await p).toMatchObject({ code: 'download_stuck' });
  });
});
