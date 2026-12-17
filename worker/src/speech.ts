import type { Env } from './env';
import { UpstreamError } from './claude';

/**
 * Cloud speech through Azure AI Speech (free tier F0: 0.5M characters of
 * text-to-speech and 5 audio hours of speech-to-text per month). Chosen because
 * it has Pashto (ps-AF) voices and recognition, which phones usually lack.
 */

const xml = (s: string) => s.replace(/[<>&'"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' })[c]!);

export async function azureTts(env: Env, text: string, voice: string, locale: string): Promise<ArrayBuffer> {
  const ssml = `<speak version="1.0" xml:lang="${locale}"><voice name="${voice}"><prosody rate="-8%">${xml(text)}</prosody></voice></speak>`;
  const res = await fetch(`https://${env.AZURE_SPEECH_REGION}.tts.speech.microsoft.com/cognitiveservices/v1`, {
    method: 'POST',
    headers: {
      'Ocp-Apim-Subscription-Key': env.AZURE_SPEECH_KEY!,
      'Content-Type': 'application/ssml+xml',
      'X-Microsoft-OutputFormat': 'audio-24khz-48kbitrate-mono-mp3',
      'User-Agent': 'gatevoice',
    },
    body: ssml,
  });
  if (!res.ok) throw new UpstreamError(502, `tts_${res.status}`);
  return res.arrayBuffer();
}

export async function azureStt(env: Env, wav: ArrayBuffer, locale: string): Promise<string> {
  const url = `https://${env.AZURE_SPEECH_REGION}.stt.speech.microsoft.com/speech/recognition/conversation/cognitiveservices/v1?language=${encodeURIComponent(locale)}&format=simple`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Ocp-Apim-Subscription-Key': env.AZURE_SPEECH_KEY!,
      'Content-Type': 'audio/wav; codecs=audio/pcm; samplerate=16000',
      Accept: 'application/json',
    },
    body: wav,
  });
  if (!res.ok) throw new UpstreamError(502, `stt_${res.status}`);
  const data = (await res.json()) as { RecognitionStatus?: string; DisplayText?: string };
  if (data.RecognitionStatus === 'Success') return data.DisplayText ?? '';
  if (data.RecognitionStatus === 'NoMatch' || data.RecognitionStatus === 'InitialSilenceTimeout') return '';
  throw new UpstreamError(502, `stt_${data.RecognitionStatus ?? 'error'}`);
}
