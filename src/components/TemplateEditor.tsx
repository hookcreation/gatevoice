import { useEffect, useRef, useState } from 'react';
import { SECTIONS, type SectionId } from '../config/fields';
import { LANGUAGES, LANGUAGE_CODES, dirOf } from '../config/languages';
import { apiErrorMessage, backTranslate, translateTemplate } from '../lib/api';
import { normalizeBlanks } from '../lib/blanks';
import { checkTemplate, describeProblems } from '../lib/validate';
import { useApp, type EditDraft } from '../state/store';
import { BlankChips } from './BlankChips';

export const MACHINE_DRAFT = 'draft: machine translation, needs native-speaker check';
export const HAND_DRAFT = 'draft: edited by hand, needs native-speaker check';

/** "Dari and Pashto" from language codes. */
export function langNames(codes: readonly string[]): string {
  const names = codes.map((c) => LANGUAGES.find((l) => l.code === c)?.english ?? c);
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names.join('');
}

/** Edit any template: title, section, English and each translation by hand. */
export function TemplateEditor() {
  const { editing } = useApp();
  if (!editing) return null;
  // key: reset the form whenever a different template is opened.
  return <EditorForm key={editing.template.id} draft={editing} />;
}

function EditorForm({ draft }: { draft: EditDraft }) {
  const { openEditor, saveTemplate, showToast } = useApp();
  const src = draft.template;
  const [title, setTitle] = useState(src.title);
  const [section, setSection] = useState<SectionId>(src.section);
  const [en, setEn] = useState(src.en);
  const [t, setT] = useState<Record<string, string>>({ ...src.t });
  const [back, setBack] = useState<Record<string, string>>({ ...(src.back ?? {}) });
  const [review, setReview] = useState<Record<string, string>>({ ...(src.review ?? {}) });
  const [msg, setMsg] = useState<string[]>(draft.note ? [draft.note] : []);
  const [busy, setBusy] = useState<'translate' | 'check' | null>(null);
  const enRef = useRef<HTMLTextAreaElement>(null);
  const titleRef = useRef<HTMLInputElement>(null);
  const enChanged = normalizeBlanks(en.trim()) !== src.en && !draft.isNew;

  useEffect(() => {
    titleRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && openEditor(null);
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [openEditor]);

  async function checkMeaning(current: Record<string, string>) {
    setBusy('check');
    setMsg(['Checking what each passenger will hear…']);
    try {
      setBack(await backTranslate(current));
      setMsg(['Read "Passenger hears" under each language, then Save changes.']);
    } catch (e) {
      setMsg([apiErrorMessage(e, 'check the meaning')]);
    } finally {
      setBusy(null);
    }
  }

  async function translateAgain() {
    const english = normalizeBlanks(en.trim());
    if (!english) return setMsg(['Write the English first.']);
    setEn(english);
    setBusy('translate');
    setMsg([`Translating into ${LANGUAGES.length} languages…`]);
    try {
      const { t: fresh, skipped } = await translateTemplate(english, LANGUAGE_CODES);
      // Keep anything already typed for a language the browser can't translate.
      const merged = { ...fresh };
      for (const c of skipped) merged[c] = t[c] ?? '';
      setT(merged);
      setBack({});
      setReview((p) => Object.fromEntries(LANGUAGE_CODES.map((c) => [c, skipped.includes(c) ? (p[c] ?? HAND_DRAFT) : MACHINE_DRAFT])));
      await checkMeaning(merged); // meaning check runs automatically
      if (skipped.length) {
        setMsg((m) => [...m, `This browser can't translate ${langNames(skipped)}. Type ${skipped.length > 1 ? 'those' : 'that'} by hand.`]);
      }
    } catch (e) {
      setMsg([apiErrorMessage(e)]);
      setBusy(null);
    }
  }

  async function save() {
    const english = normalizeBlanks(en.trim());
    const problems = checkTemplate(english, t, LANGUAGES);
    if (problems.length) {
      setMsg(describeProblems(problems, LANGUAGES));
      return;
    }
    const tidy = Object.fromEntries(LANGUAGE_CODES.map((c) => [c, t[c].trim()]));
    const keptBack = Object.fromEntries(Object.entries(back).filter(([c]) => LANGUAGE_CODES.includes(c)));
    await saveTemplate({
      ...src,
      title: title.trim() || english.slice(0, 40),
      section,
      en: english,
      t: tidy,
      back: Object.keys(keptBack).length ? keptBack : undefined,
      review,
      updatedAt: Date.now(),
    });
    openEditor(null);
    showToast('Template saved');
  }

  return (
    <div id="ed" role="dialog" aria-modal="true" aria-labelledby="edH">
      <div className="edin">
        <h2 id="edH">{draft.isNew ? 'Check new template' : 'Edit template'}</h2>
        <label>
          Short name
          <input ref={titleRef} type="text" value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} />
        </label>
        <label>
          Section
          <select value={section} onChange={(e) => setSection(e.target.value as SectionId)}>
            {SECTIONS.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Phrase in English
          <textarea ref={enRef} rows={3} value={en} onChange={(e) => setEn(e.target.value)} />
        </label>
        <BlankChips target={enRef} onInsert={setEn} />
        {enChanged && <p className="note warn">You changed the English. Tap "Translate again" so the translations match.</p>}
        <p className="note">You can change any translation by hand, or tap Translate again to redo all {LANGUAGES.length} from the English.</p>
        <div className="langfields">
          {LANGUAGES.map((l) => (
            <div key={l.code}>
              <label>
                {l.english} · {l.native}
                <textarea
                  className="lt"
                  rows={2}
                  lang={l.code}
                  dir={dirOf(l)}
                  value={t[l.code] ?? ''}
                  onChange={(e) => {
                    const v = e.target.value;
                    setT((p) => ({ ...p, [l.code]: v }));
                    setBack(({ [l.code]: _old, ...rest }) => rest);
                    setReview((p) => ({ ...p, [l.code]: HAND_DRAFT }));
                  }}
                />
              </label>
              {back[l.code] && <p className="back">Passenger hears: {back[l.code]}</p>}
            </div>
          ))}
        </div>
        <div className="note msg" role="status" aria-live="polite">
          {msg.map((m, i) => (
            <p key={i}>{m}</p>
          ))}
        </div>
        <div className="row">
          <button type="button" disabled={!!busy} onClick={() => void translateAgain()}>
            {busy === 'translate' ? 'Translating…' : 'Translate again from English'}
          </button>
          <button type="button" disabled={!!busy} onClick={() => void checkMeaning(t)}>
            {busy === 'check' ? 'Checking…' : 'Check meaning'}
          </button>
        </div>
        <div className="row sticky">
          <button type="button" className="pri" disabled={!!busy} onClick={() => void save()}>
            Save changes
          </button>
          <button type="button" onClick={() => openEditor(null)}>
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
