import { SECTIONS } from '../config/fields';
import { useApp } from '../state/store';
import { PhraseCard } from './PhraseCard';

export type PhraseFilter = (typeof SECTIONS)[number]['id'] | 'mine';

export function PhrasesTab({ filter, setFilter }: { filter: PhraseFilter; setFilter: (f: PhraseFilter) => void }) {
  const { templates, ready } = useApp();
  const items = filter === 'mine' ? templates.filter((t) => !t.builtIn) : templates.filter((t) => t.builtIn && t.section === filter);
  const chips: { id: PhraseFilter; label: string }[] = [...SECTIONS, { id: 'mine', label: 'My templates' }];

  return (
    <section aria-label="Phrases">
      <div className="cats" role="group" aria-label="Section">
        {chips.map((c) => (
          <button key={c.id} type="button" aria-pressed={c.id === filter} onClick={() => setFilter(c.id)}>
            {c.label}
          </button>
        ))}
      </div>
      <p className="note">Ready-made translations are drafts until a native speaker checks them. Works offline.</p>
      {!ready ? (
        <p className="empty">Loading…</p>
      ) : items.length ? (
        items.map((t) => <PhraseCard key={t.id} t={t} showSection={filter === 'mine'} />)
      ) : (
        <p className="empty">{filter === 'mine' ? 'No templates here yet. Make one in My templates.' : 'No phrases here. Restore ready-made phrases in My templates.'}</p>
      )}
    </section>
  );
}
