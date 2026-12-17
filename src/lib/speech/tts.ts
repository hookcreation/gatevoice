import type { Language } from '../../config/languages';
import { ApiError, cloudSpeak } from '../api';

/**
 * Speech out. Order of preference:
 *  1. a voice built into the phone (Web Speech API) — works offline;
 *  2. cloud text-to-speech through our backend (common for Dari and Pashto),
 *     cached on the phone so a phrase played once replays offline;
 *  3. tell staff to use Show passenger.
 */
export type SpeakResult = 'device' | 'cloud' | 'none';

const synth = typeof window !== 'undefined' ? window.speechSynthesis : undefined;
let audio: HTMLAudioElement | null = null;

function voices(): Promise<SpeechSynthesisVoice[]> {
  if (!synth) return Promise.resolve([]);
  const now = synth.getVoices();
  if (now.length) return Promise.resolve(now);
  // Chrome loads voices asynchronously.
  return new Promise((resolve) => {
    const done = () => resolve(synth.getVoices());
    synth.addEventListener('voiceschanged', done, { once: true });
    setTimeout(done, 1200);
  });
}

export async function deviceVoiceFor(lang: Language): Promise<SpeechSynthesisVoice | undefined> {
  const list = await voices();
  const want = lang.bcp47.toLowerCase();
  const norm = (v: SpeechSynthesisVoice) => v.lang.replace('_', '-').toLowerCase();
  return (
    list.find((v) => norm(v) === want) ??
    // Same language, other country (e.g. a fa-IR voice for Dari). Close enough for Dari;
    // for Pashto there is normally none at all.
    list.find((v) => norm(v).split('-')[0] === lang.code) ??
    (lang.code === 'zh' ? list.find((v) => norm(v).startsWith('cmn')) : undefined)
  );
}

export function stopSpeaking() {
  synth?.cancel();
  if (audio) {
    audio.pause();
    audio = null;
  }
}

function speakOnDevice(text: string, voice: SpeechSynthesisVoice): Promise<void> {
  return new Promise((resolve) => {
    synth!.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.voice = voice;
    u.lang = voice.lang;
    u.rate = 0.92;
    u.onend = u.onerror = () => resolve();
    synth!.speak(u);
  });
}

const CACHE = 'gv-tts-v1';
async function cacheKey(text: string, lang: string) {
  const bytes = new TextEncoder().encode(`${lang}\n${text}`);
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  const hex = [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('');
  return `/__tts-cache/${lang}/${hex}.mp3`;
}

async function cloudAudio(text: string, lang: string): Promise<Blob> {
  const key = await cacheKey(text, lang);
  const cache = 'caches' in window ? await caches.open(CACHE).catch(() => null) : null;
  const hit = await cache?.match(key);
  if (hit) return hit.blob();
  const blob = await cloudSpeak(text, lang);
  await cache?.put(key, new Response(blob, { headers: { 'Content-Type': 'audio/mpeg' } })).catch(() => {});
  return blob;
}

function play(blob: Blob): Promise<void> {
  stopSpeaking();
  const url = URL.createObjectURL(blob);
  const el = new Audio(url);
  audio = el;
  return new Promise((resolve, reject) => {
    el.onended = () => {
      URL.revokeObjectURL(url);
      resolve();
    };
    el.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('play'));
    };
    el.play().catch(reject);
  });
}

/**
 * Speak `text` in `lang`. Resolves when finished. Returns how it was spoken,
 * or 'none' with a reason so the UI can suggest Show passenger.
 */
export async function speak(text: string, lang: Language): Promise<{ via: SpeakResult; reason?: string }> {
  if (!text.trim()) return { via: 'none', reason: 'Nothing to say.' };
  const voice = await deviceVoiceFor(lang);
  if (voice) {
    await speakOnDevice(text, voice);
    return { via: 'device' };
  }
  try {
    await play(await cloudAudio(text, lang.code));
    return { via: 'cloud' };
  } catch (e) {
    const offline = e instanceof ApiError && e.code === 'offline';
    return {
      via: 'none',
      reason: offline
        ? `No ${lang.english} voice on this phone and no internet. Use Show passenger.`
        : `No ${lang.english} voice could play. Use Show passenger.`,
    };
  }
}
