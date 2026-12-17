import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import seed from '../data/seed-phrases.json';
import type { SectionId } from '../config/fields';
import type { Template } from './types';

/**
 * Everything lives on the phone in IndexedDB: templates, blank values and
 * settings. Nothing here needs the network.
 */
interface GateVoiceDB extends DBSchema {
  templates: { key: string; value: Template };
  settings: { key: string; value: unknown };
}

let dbPromise: Promise<IDBPDatabase<GateVoiceDB>> | null = null;

export function db() {
  dbPromise ??= openDB<GateVoiceDB>('gatevoice', 1, {
    upgrade(d) {
      d.createObjectStore('templates', { keyPath: 'id' });
      d.createObjectStore('settings');
    },
  });
  return dbPromise;
}

type SeedPhrase = (typeof seed.phrases)[number];
const fromSeed = (p: SeedPhrase, now: number): Template => ({
  ...p,
  section: p.section as SectionId,
  t: { ...p.t },
  review: { ...p.review },
  updatedAt: now,
});

export const seedBuiltIns = (now = Date.now()) => seed.phrases.map((p) => fromSeed(p, now));

/**
 * First run: load ready-made phrases and the example template. When a newer
 * app version ships extra ready-made phrases, only the new ones are added, so
 * a phrase the user deleted on purpose does not come back.
 */
export async function seedIfNeeded(): Promise<void> {
  const d = await db();
  const known = ((await d.get('settings', 'knownSeedIds')) as string[] | undefined) ?? null;
  const all = [...seed.phrases, ...seed.examples];
  const toAdd = known ? all.filter((p) => !known.includes(p.id)) : all;
  if (!toAdd.length) return;
  const now = Date.now();
  const tx = d.transaction(['templates', 'settings'], 'readwrite');
  for (const p of toAdd) await tx.objectStore('templates').put(fromSeed(p as SeedPhrase, now));
  await tx.objectStore('settings').put(all.map((p) => p.id), 'knownSeedIds');
  await tx.done;
}

export async function loadTemplates(): Promise<Template[]> {
  return (await db()).getAll('templates');
}

export async function saveTemplate(t: Template): Promise<void> {
  await (await db()).put('templates', t);
}

export async function saveTemplates(list: Template[]): Promise<void> {
  const tx = (await db()).transaction('templates', 'readwrite');
  for (const t of list) await tx.store.put(t);
  await tx.done;
}

export async function deleteTemplate(id: string): Promise<void> {
  await (await db()).delete('templates', id);
}

/** Put every ready-made phrase back exactly as shipped. Custom templates are kept. */
export async function restoreBuiltIns(): Promise<Template[]> {
  const d = await db();
  const tx = d.transaction('templates', 'readwrite');
  for (const t of await tx.store.getAll()) if (t.builtIn) await tx.store.delete(t.id);
  const fresh = seedBuiltIns();
  for (const t of fresh) await tx.store.put(t);
  await tx.done;
  return fresh;
}

export async function getSetting<T>(key: string, fallback: T): Promise<T> {
  const v = await (await db()).get('settings', key);
  return v === undefined ? fallback : (v as T);
}

export async function setSetting(key: string, value: unknown): Promise<void> {
  await (await db()).put('settings', value, key);
}
