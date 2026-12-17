import { useEffect, useRef, useState } from 'react';
import { LiveTalk } from './components/LiveTalk';
import { MyTemplatesTab } from './components/MyTemplatesTab';
import { PhrasesTab, type PhraseFilter } from './components/PhrasesTab';
import { ShowPassenger } from './components/ShowPassenger';
import { TemplateEditor } from './components/TemplateEditor';
import { Toast } from './components/Toast';
import { LANGUAGES } from './config/languages';
import { useApp } from './state/store';

type Tab = 'phrases' | 'talk' | 'mine';
const TABS: { id: Tab; label: string }[] = [
  { id: 'phrases', label: 'Phrases' },
  { id: 'talk', label: 'Live talk' },
  { id: 'mine', label: 'My templates' },
];

function useOnline() {
  const [online, setOnline] = useState(navigator.onLine);
  useEffect(() => {
    const up = () => setOnline(true);
    const down = () => setOnline(false);
    window.addEventListener('online', up);
    window.addEventListener('offline', down);
    return () => {
      window.removeEventListener('online', up);
      window.removeEventListener('offline', down);
    };
  }, []);
  return online;
}

export function App() {
  const { lang, setLang, shown, editing } = useApp();
  const [tab, setTab] = useState<Tab>('phrases');
  const [filter, setFilter] = useState<PhraseFilter>('checkin');
  const online = useOnline();
  const langsRef = useRef<HTMLDivElement>(null);
  // Keep the chosen language visible in the scrolling strip (e.g. Pashto after a reload).
  useEffect(() => {
    const el = langsRef.current?.querySelector<HTMLElement>('[aria-pressed="true"]');
    const strip = langsRef.current;
    if (el && strip) strip.scrollLeft = el.offsetLeft - strip.offsetLeft - 16;
  }, [lang]);
  const overlay = !!shown || !!editing;

  return (
    <>
      <div className="app" aria-hidden={overlay || undefined} inert={overlay || undefined}>
        <header>
          <div className="wrap">
            <h1>GateVoice</h1>
            <p className="tag">Speak to every passenger in their own language</p>
            <p className="lbl" id="langLbl">
              Passenger's language
            </p>
            <div className="langs" ref={langsRef} role="group" aria-labelledby="langLbl">
              {LANGUAGES.map((l) => (
                <button key={l.code} type="button" lang={l.code} aria-pressed={l.code === lang.code} onClick={() => setLang(l.code)}>
                  <span dir={l.rtl ? 'rtl' : 'ltr'}>{l.native}</span>{' '}
                  <small lang="en">{l.english}</small>
                </button>
              ))}
            </div>
            <nav role="tablist" aria-label="Sections">
              {TABS.map((t) => (
                <button key={t.id} type="button" role="tab" id={`tab-${t.id}`} aria-controls={`panel-${t.id}`} aria-selected={tab === t.id} onClick={() => setTab(t.id)}>
                  {t.label}
                </button>
              ))}
            </nav>
          </div>
        </header>
        {!online && (
          <p className="offline" role="status">
            Offline. Saved phrases and Show passenger work. Translation and Live talk need internet.
          </p>
        )}
        <main className="wrap">
          {/* All tabs stay mounted so the Live talk log and typed blanks survive tab switches. */}
          <div role="tabpanel" id="panel-phrases" aria-labelledby="tab-phrases" hidden={tab !== 'phrases'}>
            <PhrasesTab filter={filter} setFilter={setFilter} />
          </div>
          <div role="tabpanel" id="panel-talk" aria-labelledby="tab-talk" hidden={tab !== 'talk'}>
            <LiveTalk />
          </div>
          <div role="tabpanel" id="panel-mine" aria-labelledby="tab-mine" hidden={tab !== 'mine'}>
            <MyTemplatesTab
              onUse={() => {
                setFilter('mine');
                setTab('phrases');
                window.scrollTo(0, 0);
              }}
            />
          </div>
        </main>
      </div>
      <ShowPassenger />
      <TemplateEditor />
      <Toast />
    </>
  );
}
