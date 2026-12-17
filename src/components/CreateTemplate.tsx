import { useRef, useState } from 'react';
import { SECTIONS, type SectionId } from '../config/fields';
import { LANGUAGES, LANGUAGE_CODES } from '../config/languages';
import { apiErrorMessage, backTranslate, translateTemplate } from '../lib/api';
import { normalizeBlanks } from '../lib/blanks';
import type { Template } from '../lib/types';
import { checkTemplate, describeProblems } from '../lib/validate';
import { useApp } from '../state/store';
import { BlankChips } from './BlankChips';
import { MACHINE_DRAFT, langNames } from './TemplateEditor';

export function CreateTemplate() {
  const { saveTemplate, openEditor } = useApp();
  const [title, setTitle] = useState('');
  const [section, setSection] = useState<SectionId>('checkin');
  const [en, setEn] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const enRef = useRef<HTMLTextAreaElement>(null);

  async function create() {
    const english = normalizeBlanks(en.trim());
    if (!english) return setMsg('Write the phrase first.');
    setBusy(true);
    setMsg(`Translating into ${LANGUAGES.length} languages…`);
    try {
      const { t, skipped } = await translateTemplate(english, LANGUAGE_CODES);
      setMsg('Checking what each passenger will hear…');
      let back: Record<string, string> | undefined;
      try {
        back = await backTranslate(t);
      } catch {
        /* the meaning check can be run again later */
      }
      const template: Template = {
        id: `m${Date.now().toString(36)}`,
        section,
        title: title.trim() || english.slice(0, 40),
        en: english,
        t,
        back,
        review: Object.fromEntries(LANGUAGE_CODES.map((c) => [c, MACHINE_DRAFT])),
        builtIn: false,
        updatedAt: Date.now(),
      };
      const problems = checkTemplate(english, t, LANGUAGES);
      if (problems.length) {
        // Don't lose the work: open it in the editor so staff can fix it.
        // Languages the browser couldn't translate get their own plain note.
        const others = problems.filter((p) => !(p.kind === 'empty-translation' && skipped.includes(p.lang)));
        const note = [
          ...(skipped.length
            ? [`Translated free on this phone. Its browser can't translate ${langNames(skipped)}: type ${skipped.length > 1 ? 'those' : 'that'} by hand.`]
            : []),
          ...(others.length ? ['Fix these before saving:', ...describeProblems(others, LANGUAGES)] : []),
        ].join(' ');
        openEditor({ template, isNew: true, note });
        setMsg('Some translations need fixing. They are open in the editor.');
      } else {
        await saveTemplate(template);
        setEn('');
        setTitle('');
        setMsg(
          back
            ? 'Saved. Read "Passenger hears" below to check the meaning. Find it under Phrases → My templates.'
            : 'Saved, but the meaning check failed. Tap "Check meaning" on it below.',
        );
      }
    } catch (e) {
      setMsg(apiErrorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <h2>Create a template</h2>
      <p className="note">
        Write it once in English. Put changing details in curly brackets, like {'{flight}'} or {'{bags}'}. It is translated into all {LANGUAGES.length}{' '}
        languages and saved on this phone.
      </p>
      <div className="form">
        <label htmlFor="mTitle">Short name</label>
        <input id="mTitle" type="text" value={title} maxLength={80} placeholder="Bags on next seaplane" onChange={(e) => setTitle(e.target.value)} />
        <label htmlFor="mCat">Section</label>
        <select id="mCat" value={section} onChange={(e) => setSection(e.target.value as SectionId)}>
          {SECTIONS.map((s) => (
            <option key={s.id} value={s.id}>
              {s.label}
            </option>
          ))}
        </select>
        <label htmlFor="mText">Phrase in English</label>
        <textarea
          id="mText"
          ref={enRef}
          rows={3}
          value={en}
          placeholder="Your {bags} bags will arrive on flight {flight} at {time}."
          onChange={(e) => setEn(e.target.value)}
        />
        <BlankChips target={enRef} onInsert={setEn} />
        <button type="button" className="pri" disabled={busy} onClick={() => void create()}>
          {busy ? 'Working…' : 'Translate and save'}
        </button>
        <p className="note" role="status" aria-live="polite">
          {msg}
        </p>
      </div>
    </>
  );
}
