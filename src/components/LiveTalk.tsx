import { useEffect, useRef, useState } from 'react';
import { STAFF, dirOf, type Language } from '../config/languages';
import { apiErrorMessage, translateLive } from '../lib/api';
import { listen, preferredEngine, type ListenState, type Listener } from '../lib/speech/listen';
import { stopSpeaking } from '../lib/speech/tts';
import { useSpeak } from '../lib/useSpeak';
import { useApp } from '../state/store';
import { MicIcon } from './icons';

type Direction = 'out' | 'in';

interface Turn {
  id: number;
  dir: Direction;
  src: string;
  out: string;
  outLang: Language;
  status: 'translating' | 'done' | 'error';
}

const HINT: Record<Direction, string> = {
  out: 'Tap, speak one sentence, then pause. After 2 seconds of silence it translates and speaks.',
  in: 'Hand the phone to the passenger. They tap and speak; you hear it in English.',
};

export function LiveTalk() {
  const { lang, showToast } = useApp();
  const speakText = useSpeak();
  const [dir, setDir] = useState<Direction>('out');
  const [state, setState] = useState<ListenState>('idle');
  const [live, setLive] = useState('');
  const [status, setStatus] = useState(HINT.out);
  const [typed, setTyped] = useState('');
  const [log, setLog] = useState<Turn[]>([]);
  const [level, setLevel] = useState(0);
  const listener = useRef<Listener | null>(null);
  const nextId = useRef(1);

  useEffect(() => () => listener.current?.cancel(), []);
  // Changing language or direction mid-sentence would mix languages: stop.
  useEffect(() => {
    listener.current?.cancel();
    listener.current = null;
    setLive('');
    setStatus(HINT[dir]);
  }, [lang, dir]);

  async function handle(src: string, d: Direction) {
    const outLang = d === 'out' ? lang : STAFF;
    const id = nextId.current++;
    const turn: Turn = { id, dir: d, src, out: 'Translating…', outLang, status: 'translating' };
    setLog((l) => [turn, ...l].slice(0, 50));
    const update = (patch: Partial<Turn>) => setLog((l) => l.map((t) => (t.id === id ? { ...t, ...patch } : t)));
    try {
      const out = await translateLive(src, d === 'out' ? STAFF.code : lang.code, outLang.code);
      update({ out, status: 'done' });
      await speakText(out, outLang);
    } catch (e) {
      update({ out: apiErrorMessage(e), status: 'error' });
    }
  }

  function toggleMic() {
    if (listener.current) {
      listener.current.finish();
      return;
    }
    stopSpeaking();
    const inLang = dir === 'out' ? STAFF : lang;
    const d = dir;
    setLive('');
    listener.current = listen(inLang, {
      onPartial: setLive,
      onLevel: setLevel,
      onState: (s) => {
        setState(s);
        if (s === 'listening')
          setStatus(
            preferredEngine(inLang) === 'cloud'
              ? 'Listening… pause for 2 seconds when you finish. (Cloud voice input: words appear after.)'
              : 'Listening… pause for 2 seconds when you finish.',
          );
        if (s === 'processing') setStatus('Working out what was said…');
      },
      onDone: (text) => {
        listener.current = null;
        setLive('');
        setLevel(0);
        setStatus(HINT[d]);
        if (text) void handle(text, d);
        else setStatus('Nothing heard. Tap and try again.');
      },
      onError: (m) => {
        listener.current = null;
        setLevel(0);
        setStatus(HINT[d]);
        showToast(m);
      },
    });
  }

  const on = state === 'listening' || state === 'starting';
  return (
    <section aria-label="Live talk">
      <div className="dir" role="group" aria-label="Who is speaking">
        <button type="button" aria-pressed={dir === 'out'} onClick={() => setDir('out')}>
          I speak English
        </button>
        <button type="button" aria-pressed={dir === 'in'} onClick={() => setDir('in')}>
          Passenger speaks <span lang={lang.code}>{lang.native}</span>
        </button>
      </div>
      <div className="mic">
        <button
          id="mic"
          type="button"
          className={on ? 'on' : ''}
          aria-label={on ? 'Listening. Tap to finish' : 'Tap and speak'}
          disabled={state === 'processing'}
          onClick={toggleMic}
          style={on ? { boxShadow: `0 0 0 ${Math.round(level * 22)}px rgba(255,90,60,.35)` } : undefined}
        >
          <MicIcon />
        </button>
        <div id="live" lang={dir === 'out' ? 'en' : lang.code} dir={dir === 'out' ? 'ltr' : dirOf(lang)}>
          {live}
        </div>
        <div id="status" role="status" aria-live="polite">
          {status}
        </div>
      </div>
      <form
        className="typed"
        onSubmit={(e) => {
          e.preventDefault();
          const v = typed.trim();
          if (!v) return;
          setTyped('');
          void handle(v, dir);
        }}
      >
        <textarea
          rows={2}
          value={typed}
          aria-label={dir === 'out' ? 'Type what you want to say' : 'Passenger types here'}
          placeholder={dir === 'out' ? 'Or type what you want to say' : 'Or let the passenger type'}
          lang={dir === 'out' ? 'en' : lang.code}
          dir={dir === 'out' ? 'ltr' : dirOf(lang)}
          onChange={(e) => setTyped(e.target.value)}
        />
        <button type="submit" className="pri">
          Translate
        </button>
      </form>
      {log.length > 0 && (
        <div className="loghead">
          <h2>This session</h2>
          <button type="button" onClick={() => setLog([])}>
            Clear
          </button>
        </div>
      )}
      <div id="log">
        {log.map((t) => (
          <div className="turn" key={t.id}>
            <p className="src">
              {t.dir === 'out' ? 'You' : 'Passenger'}: {t.src}
            </p>
            <p className={`out ${t.status === 'error' ? 'err' : ''}`} lang={t.status === 'done' ? t.outLang.code : 'en'} dir={t.status === 'done' ? dirOf(t.outLang) : 'ltr'}>
              {t.out}
            </p>
            {t.status === 'done' && (
              <button type="button" onClick={() => void speakText(t.out, t.outLang)}>
                Play again
              </button>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}
