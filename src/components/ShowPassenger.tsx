import { useEffect, useRef } from 'react';
import { dirOf } from '../config/languages';
import { stopSpeaking } from '../lib/speech/tts';
import { useSpeak } from '../lib/useSpeak';
import { useApp } from '../state/store';

/**
 * Full-screen card to turn towards the passenger: big text in their language,
 * English underneath for staff, and big Yes / No buttons in their language.
 * Works fully offline.
 */
export function ShowPassenger() {
  const { shown, showPassenger, showToast } = useApp();
  const speakText = useSpeak();
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!shown) return;
    const before = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    // Keep the screen on while the passenger reads.
    let lock: { release(): Promise<void> } | null = null;
    const nav = navigator as Navigator & { wakeLock?: { request(type: 'screen'): Promise<{ release(): Promise<void> }> } };
    nav.wakeLock?.request('screen').then((l) => (lock = l)).catch(() => {});
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      void lock?.release().catch(() => {});
      before?.focus?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown]);

  if (!shown) return null;
  const { text, en, lang } = shown;
  function close() {
    stopSpeaking();
    showPassenger(null);
  }

  return (
    <div id="show" role="dialog" aria-modal="true" aria-label="Message for passenger">
      <p className="big" lang={lang.code} dir={dirOf(lang)}>
        {text}
      </p>
      <p className="small" lang="en">
        {en}
      </p>
      <div className="yn">
        <button type="button" lang={lang.code} onClick={() => showToast('Passenger answered: YES')}>
          {lang.yes}
        </button>
        <button type="button" lang={lang.code} onClick={() => showToast('Passenger answered: NO')}>
          {lang.no}
        </button>
      </div>
      <div className="row">
        <button type="button" onClick={() => void speakText(text, lang)}>
          Speak again
        </button>
        <button type="button" ref={closeRef} onClick={close}>
          Close
        </button>
      </div>
    </div>
  );
}
