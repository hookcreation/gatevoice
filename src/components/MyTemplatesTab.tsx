import { useApp } from '../state/store';
import { CreateTemplate } from './CreateTemplate';
import { SavedTemplate } from './SavedTemplate';
import { SharePacks } from './SharePacks';
import { TwoTapButton } from './TwoTapButton';

export function MyTemplatesTab({ onUse }: { onUse: () => void }) {
  const { templates, restoreBuiltIns, showToast } = useApp();
  const mine = templates.filter((t) => !t.builtIn);

  return (
    <section aria-label="My templates">
      <CreateTemplate />
      <h2>Saved templates</h2>
      {mine.length ? mine.map((t) => <SavedTemplate key={t.id} t={t} onUse={onUse} />) : <p className="empty">No saved templates yet.</p>}
      <h2>Ready-made phrases</h2>
      <p className="note">Edited or deleted a ready-made phrase by mistake? This brings all of them back as they were. Your own templates are kept.</p>
      <div className="form">
        <TwoTapButton confirmLabel="Tap again to restore" onConfirm={() => void restoreBuiltIns().then(() => showToast('Ready-made phrases restored'))}>
          Restore ready-made phrases
        </TwoTapButton>
      </div>
      <SharePacks />
    </section>
  );
}
