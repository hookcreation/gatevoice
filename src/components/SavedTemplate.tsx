import { useState } from 'react';
import { sectionLabel } from '../config/fields';
import { LANGUAGES, dirOf } from '../config/languages';
import { apiErrorMessage, backTranslate } from '../lib/api';
import type { Template } from '../lib/types';
import { useApp } from '../state/store';
import { TwoTapButton } from './TwoTapButton';

/** A custom template in My templates, with every translation and "Passenger hears". */
export function SavedTemplate({ t, onUse }: { t: Template; onUse: () => void }) {
  const { openEditor, deleteTemplate, saveTemplate, showToast } = useApp();
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  async function check() {
    setBusy(true);
    setMsg('Checking what each passenger will hear…');
    try {
      const present = Object.fromEntries(LANGUAGES.filter((l) => t.t[l.code]).map((l) => [l.code, t.t[l.code]]));
      await saveTemplate({ ...t, back: await backTranslate(present), updatedAt: t.updatedAt });
      setMsg('');
    } catch (e) {
      setMsg(apiErrorMessage(e, 'check the meaning'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="card mine">
      <h3>
        {t.title} · {sectionLabel(t.section)}
      </h3>
      <p className="en">{t.en}</p>
      {LANGUAGES.map((l) => (
        <div key={l.code}>
          <p className="tr" lang={l.code} dir={dirOf(l)}>
            <span lang="en" dir="ltr" className="trlabel">
              {l.english}:
            </span>{' '}
            {t.t[l.code] || <em>not translated yet</em>}
          </p>
          {t.back?.[l.code] && <p className="back">Passenger hears: {t.back[l.code]}</p>}
        </div>
      ))}
      <p className="note" role="status" aria-live="polite">
        {msg}
      </p>
      <div className="row tools">
        <button type="button" onClick={onUse}>
          Use
        </button>
        <button type="button" onClick={() => openEditor({ template: structuredClone(t), isNew: false })}>
          Edit
        </button>
        <button type="button" disabled={busy} onClick={() => void check()}>
          Check meaning
        </button>
        <TwoTapButton confirmLabel="Tap again to delete" onConfirm={() => void deleteTemplate(t.id).then(() => showToast('Template deleted'))}>
          Delete
        </TwoTapButton>
      </div>
    </div>
  );
}
