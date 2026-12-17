import type { Language } from '../../config/languages';
import { ApiError, cloudListen } from '../api';
import { downsample, encodeWav } from './wav';

/**
 * Speech in, one sentence at a time. Listening stops on its own after
 * `silenceMs` (2 s) of silence, then `onDone` gets the text.
 *
 * Engines:
 *  - 'device': Web Speech API (Chrome / Android). Shows words as they're heard.
 *  - 'cloud': records audio on the phone and sends it to our backend for
 *    speech-to-text. Used on iPhone/iPad Safari, and when the browser doesn't
 *    support the language (often Dari / Pashto).
 */
export type ListenState = 'idle' | 'starting' | 'listening' | 'processing';

export interface ListenHandlers {
  onPartial?: (text: string) => void;
  onState?: (state: ListenState) => void;
  onLevel?: (level: number) => void;
  onDone: (text: string) => void;
  onError: (message: string) => void;
}

export interface Listener {
  /** Stop now and use what was heard so far. */
  finish(): void;
  /** Stop and throw away what was heard. */
  cancel(): void;
}

const SILENCE_MS = 2000;
const NO_SPEECH_MS = 8000;
const MAX_MS = 30000;

/** Minimal typing for the Web Speech recognition object (not in all TS DOM libs). */
interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  start(): void;
  stop(): void;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
}
type RecognitionCtor = new () => Recognition;

function recognitionClass(): RecognitionCtor | undefined {
  if (typeof window === 'undefined') return undefined;
  const w = window as unknown as Record<string, unknown>;
  return (w.SpeechRecognition ?? w.webkitSpeechRecognition) as RecognitionCtor | undefined;
}

export const isAppleMobile = () =>
  typeof navigator !== 'undefined' &&
  (/iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));

/** Languages the device engine rejected this session, so we go straight to cloud next time. */
const deviceUnsupported = new Set<string>();

export function preferredEngine(lang: Language): 'device' | 'cloud' {
  if (!recognitionClass() || isAppleMobile() || deviceUnsupported.has(lang.bcp47)) return 'cloud';
  return 'device';
}

export function listen(lang: Language, h: ListenHandlers): Listener {
  return preferredEngine(lang) === 'device' ? listenOnDevice(lang, h) : listenInCloud(lang, h);
}

function listenOnDevice(lang: Language, h: ListenHandlers): Listener {
  const Rec = recognitionClass()!;
  const rec = new Rec();
  rec.lang = lang.bcp47;
  rec.continuous = true;
  rec.interimResults = true;
  rec.maxAlternatives = 1;

  let finals = '';
  let interim = '';
  let finished = false;
  let cancelled = false;
  let switched: Listener | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const arm = (ms: number) => {
    clearTimeout(timer);
    timer = setTimeout(() => finish(), ms);
  };
  const text = () => `${finals} ${interim}`.replace(/\s+/g, ' ').trim();

  function finish() {
    if (finished) return;
    finished = true;
    clearTimeout(timer);
    try {
      rec.stop();
    } catch {
      /* already stopped */
    }
    h.onState?.('idle');
    if (!cancelled) h.onDone(text());
  }

  rec.onstart = () => {
    h.onState?.('listening');
    arm(NO_SPEECH_MS);
  };
  rec.onresult = (e) => {
    interim = '';
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const r = e.results[i];
      if (r.isFinal) finals += ` ${r[0].transcript}`;
      else interim += ` ${r[0].transcript}`;
    }
    h.onPartial?.(text());
    arm(SILENCE_MS);
  };
  rec.onerror = (e) => {
    if (finished) return;
    if (e.error === 'language-not-supported' || e.error === 'network' || e.error === 'service-not-allowed') {
      // Fall back to cloud for this language.
      deviceUnsupported.add(lang.bcp47);
      finished = true;
      clearTimeout(timer);
      switched = listenInCloud(lang, h);
      return;
    }
    if (e.error === 'no-speech' || e.error === 'aborted') return finish();
    finished = true;
    clearTimeout(timer);
    h.onState?.('idle');
    h.onError(e.error === 'not-allowed' ? 'Microphone not allowed. Allow it in the browser settings, or type instead.' : 'Could not listen. Try again or type instead.');
  };
  // Android sometimes ends the session by itself; treat it as the end of the sentence.
  rec.onend = () => {
    if (!finished) finish();
  };

  h.onState?.('starting');
  try {
    rec.start();
  } catch {
    finished = true;
    h.onState?.('idle');
    h.onError('Could not start listening. Type instead.');
  }

  return {
    finish: () => (switched ? switched.finish() : finish()),
    cancel: () => {
      if (switched) return switched.cancel();
      cancelled = true;
      finish();
    },
  };
}

function listenInCloud(lang: Language, h: ListenHandlers): Listener {
  let stream: MediaStream | null = null;
  let ctx: AudioContext | null = null;
  let node: ScriptProcessorNode | null = null;
  const chunks: Float32Array[] = [];
  let state: 'starting' | 'listening' | 'done' = 'starting';
  let cancelled = false;
  const started = performance.now();
  let heardAt = 0;
  let noiseFloor = 0;
  let noiseSamples = 0;

  const cleanup = () => {
    node?.disconnect();
    stream?.getTracks().forEach((t) => t.stop());
    ctx?.close().catch(() => {});
    node = null;
    stream = null;
    ctx = null;
  };

  async function finish() {
    if (state === 'done') return;
    const rate = ctx?.sampleRate ?? 48000;
    state = 'done';
    cleanup();
    if (cancelled || !heardAt) {
      h.onState?.('idle');
      if (!cancelled) h.onDone('');
      return;
    }
    h.onState?.('processing');
    const total = chunks.reduce((n, c) => n + c.length, 0);
    const all = new Float32Array(total);
    let o = 0;
    for (const c of chunks) {
      all.set(c, o);
      o += c.length;
    }
    try {
      const text = await cloudListen(encodeWav(downsample(all, rate, 16000), 16000), lang.code);
      h.onState?.('idle');
      h.onDone(text);
    } catch (e) {
      h.onState?.('idle');
      h.onError(
        e instanceof ApiError && e.code === 'offline'
          ? 'Voice input needs internet on this phone. Type instead.'
          : e instanceof ApiError && e.code === 'rate_limited'
            ? 'Too many requests. Wait a minute and try again.'
            : 'Could not understand the recording. Try again or type instead.',
      );
    }
  }

  (async () => {
    h.onState?.('starting');
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 },
      });
    } catch {
      state = 'done';
      h.onState?.('idle');
      h.onError('Microphone not allowed. Allow it in the browser settings, or type instead.');
      return;
    }
    if (cancelled) return cleanup();
    ctx = new AudioContext();
    const src = ctx.createMediaStreamSource(stream);
    node = ctx.createScriptProcessor(4096, 1, 1);
    node.onaudioprocess = (ev) => {
      if (state !== 'listening') return;
      const data = new Float32Array(ev.inputBuffer.getChannelData(0));
      chunks.push(data);
      let sum = 0;
      for (let i = 0; i < data.length; i++) sum += data[i] * data[i];
      const rms = Math.sqrt(sum / data.length);
      const now = performance.now();
      // Learn the background noise level during the first ~0.4 s.
      if (now - started < 400) {
        noiseFloor = (noiseFloor * noiseSamples + rms) / ++noiseSamples;
        return;
      }
      const threshold = Math.max(0.012, noiseFloor * 2.5);
      h.onLevel?.(Math.min(1, rms / (threshold * 4)));
      if (rms > threshold) heardAt = now;
      if (heardAt && now - heardAt > SILENCE_MS) void finish();
      else if (!heardAt && now - started > NO_SPEECH_MS) void finish();
      else if (now - started > MAX_MS) void finish();
    };
    src.connect(node);
    node.connect(ctx.destination);
    state = 'listening';
    h.onState?.('listening');
  })();

  return {
    finish: () => void finish(),
    cancel: () => {
      cancelled = true;
      void finish();
    },
  };
}
