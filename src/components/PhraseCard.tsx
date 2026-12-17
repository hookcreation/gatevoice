import { FIELDS, fieldLabel, sectionLabel } from '../config/fields';
import { dirOf } from '../config/languages';
import { fillBlanks, missingBlanks, splitBlanks } from '../lib/blanks';
import type { Template } from '../lib/types';
import { useSpeak } from '../lib/useSpeak';
import { useApp } from '../state/store';
import { PhoneIcon, SpeakIcon } from './icons';
import { TwoTapButton } from './TwoTapButton';

export function PhraseCard({ t, showSection }: { t: Template; showSection?: boolean }) {
  const { lang, values, setValue, showToast, showPassenger, openEditor, deleteTemplate } = useApp();
  const speakText = useSpeak();
  const vals = values[t.id];
  const translation = t.t[lang.code];
  const isDraft = t.review?.[lang.code]?.startsWith('draft');

  const ready = (): string | null => {
    if (!translation) {
      showToast(`Not translated into ${lang.english} yet. Tap Edit, then Translate again.`);
      return null;
    }
    const miss = missingBlanks(t.en, vals);
    if (miss.length) {
      showToast(`Fill in: ${miss.map(fieldLabel).join(', ')}`);
      return null;
    }
    return fillBlanks(translation, vals, '');
  };

  return (
    <article className="card">
      <h3>
        {t.title}
        {showSection ? ` · ${sectionLabel(t.section)}` : ''}
        {isDraft && <span className="badge" title="This translation still needs a native-speaker check">draft</span>}
      </h3>
      <p className="en">
        {splitBlanks(t.en).map((part, i) =>
          'text' in part ? (
            <span key={i}>{part.text}</span>
          ) : (
            <input
              key={i}
              className="blank"
              value={vals?.[part.blank] ?? ''}
              placeholder={fieldLabel(part.blank)}
              aria-label={fieldLabel(part.blank)}
              inputMode={FIELDS[part.blank]?.numeric ? 'numeric' : 'text'}
              autoComplete="off"
              onChange={(e) => setValue(t.id, part.blank, e.target.value)}
            />
          ),
        )}
      </p>
      {translation ? (
        <p className="tx" lang={lang.code} dir={dirOf(lang)}>
          {fillBlanks(translation, vals)}
        </p>
      ) : (
        <p className="tx missing">Not translated into {lang.english} yet. Tap Edit, then Translate again.</p>
      )}
      <div className="row">
        <button
          type="button"
          className="pri"
          onClick={() => {
            const text = ready();
            if (text != null) void speakText(text, lang);
          }}
        >
          <SpeakIcon />
          Speak
        </button>
        <button
          type="button"
          onClick={() => {
            const text = ready();
            if (text == null) return;
            showPassenger({ text, en: fillBlanks(t.en, vals, ''), lang });
            void speakText(text, lang);
          }}
        >
          <PhoneIcon />
          Show passenger
        </button>
      </div>
      <div className="row tools">
        <button type="button" onClick={() => openEditor({ template: structuredClone(t), isNew: false })}>
          Edit
        </button>
        <TwoTapButton
          confirmLabel="Tap again to delete"
          onConfirm={() => {
            void deleteTemplate(t.id).then(() => showToast('Template deleted'));
          }}
        >
          Delete
        </TwoTapButton>
      </div>
    </article>
  );
}
