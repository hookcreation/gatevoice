import { useCallback } from 'react';
import type { Language } from '../config/languages';
import { useApp } from '../state/store';
import { speak } from './speech/tts';

/** Speak, and tell staff to use Show passenger if no voice could play. */
export function useSpeak() {
  const { showToast } = useApp();
  return useCallback(
    async (text: string, lang: Language) => {
      const r = await speak(text, lang);
      if (r.via === 'none' && r.reason) showToast(r.reason);
      return r;
    },
    [showToast],
  );
}
