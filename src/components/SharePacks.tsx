import { useState } from 'react';
import { LANGUAGES } from '../config/languages';
import { exportPack, importPack, LIMITS, PackError, type ImportResult } from '../lib/pack';
import { useApp } from '../state/store';

export function SharePacks() {
  const { templates, addTemplates, showToast } = useApp();
  const [includeBuiltIn, setIncludeBuiltIn] = useState(false);
  const [text, setText] = useState('');
  const [report, setReport] = useState<ImportResult | null>(null);
  const [error, setError] = useState('');

  const chosen = templates.filter((t) => includeBuiltIn || !t.builtIn);
  const packText = () => JSON.stringify(exportPack(chosen, LANGUAGES), null, 1);

  function download() {
    if (!chosen.length) return showToast('No templates to share yet.');
    const blob = new Blob([packText()], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `gatevoice-pack-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  async function copy() {
    if (!chosen.length) return showToast('No templates to share yet.');
    const s = packText();
    try {
      await navigator.clipboard.writeText(s);
      showToast('Pack copied. Paste it into a message to your team.');
    } catch {
      setText(s);
      showToast('Copy the text from the box below.');
    }
  }

  async function doImport(source: string) {
    setError('');
    setReport(null);
    try {
      const r = importPack(source, LANGUAGES, templates);
      if (r.templates.length) await addTemplates(r.templates);
      setReport(r);
      if (r.templates.length) setText('');
      showToast(`${r.templates.length} template(s) imported`);
    } catch (e) {
      setError(e instanceof PackError ? e.message : 'That pack could not be read.');
    }
  }

  async function fromFile(file: File | undefined) {
    if (!file) return;
    if (file.size > LIMITS.maxBytes) return setError('This pack is too large.');
    await doImport(await file.text());
  }

  return (
    <>
      <h2>Share with your team</h2>
      <p className="note">Send your templates to colleagues as a file or as text. They import it below. Imported translations are checked before saving.</p>
      <div className="form">
        <label className="check">
          <input type="checkbox" checked={includeBuiltIn} onChange={(e) => setIncludeBuiltIn(e.target.checked)} />
          Include ready-made phrases (with your edits)
        </label>
        <div className="row">
          <button type="button" onClick={download}>
            Download pack file
          </button>
          <button type="button" onClick={() => void copy()}>
            Copy as text
          </button>
        </div>
        <label htmlFor="packFile">Import a pack file</label>
        <input id="packFile" type="file" accept=".json,application/json,text/plain" onChange={(e) => void fromFile(e.target.files?.[0]).finally(() => (e.target.value = ''))} />
        <label htmlFor="pack">Or paste a pack</label>
        <textarea id="pack" rows={3} value={text} placeholder="Paste a template pack here" onChange={(e) => setText(e.target.value)} />
        <button type="button" onClick={() => void doImport(text)}>
          Import pack
        </button>
        <div role="status" aria-live="polite">
          {error && <p className="note warn">{error}</p>}
          {report && (
            <div className="note">
              <p>
                Imported {report.templates.length}.
                {report.duplicates ? ` ${report.duplicates} already on this phone.` : ''}
                {report.skipped.length ? ` Skipped ${report.skipped.length}:` : ''}
              </p>
              {report.skipped.length > 0 && (
                <ul>
                  {report.skipped.map((s, i) => (
                    <li key={i}>
                      <strong>{s.title}</strong>: {s.reasons.join(' ')}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      </div>
    </>
  );
}
