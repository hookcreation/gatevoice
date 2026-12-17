import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { LANGUAGES, getLanguage, type Language } from '../config/languages';
import seed from '../data/seed-phrases.json';
import * as store from '../lib/db';
import type { BlankValues, Template } from '../lib/types';

export interface EditDraft {
  template: Template;
  isNew: boolean;
  /** Message shown at the top of the editor when it opens. */
  note?: string;
}

export interface ShowRequest {
  text: string;
  en: string;
  lang: Language;
}

interface AppState {
  ready: boolean;
  lang: Language;
  setLang(code: string): void;
  templates: Template[];
  values: BlankValues;
  setValue(id: string, key: string, value: string): void;
  saveTemplate(t: Template): Promise<void>;
  addTemplates(list: Template[]): Promise<void>;
  deleteTemplate(id: string): Promise<void>;
  restoreBuiltIns(): Promise<void>;
  toast: string | null;
  showToast(message: string): void;
  shown: ShowRequest | null;
  showPassenger(req: ShowRequest | null): void;
  /** Template open in the editor: a copy of a saved one, or a new unsaved one. */
  editing: EditDraft | null;
  openEditor(t: EditDraft | null): void;
}

const Ctx = createContext<AppState | null>(null);

export function useApp(): AppState {
  const v = useContext(Ctx);
  if (!v) throw new Error('useApp outside AppProvider');
  return v;
}

const byUpdated = (a: Template, b: Template) => b.updatedAt - a.updatedAt;
const seedOrder = new Map(seed.phrases.map((p, i) => [p.id, i]));
const bySeed = (a: Template, b: Template) => (seedOrder.get(a.id) ?? 999) - (seedOrder.get(b.id) ?? 999);

export function AppProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [langCode, setLangCode] = useState(LANGUAGES[0].code);
  const [templates, setTemplates] = useState<Template[]>([]);
  const [values, setValues] = useState<BlankValues>({});
  const [toast, setToast] = useState<string | null>(null);
  const [shown, showPassenger] = useState<ShowRequest | null>(null);
  const [editing, openEditor] = useState<EditDraft | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const valuesTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => {
    (async () => {
      try {
        await store.seedIfNeeded();
        const [list, code, vals] = await Promise.all([
          store.loadTemplates(),
          store.getSetting('lang', LANGUAGES[0].code),
          store.getSetting<BlankValues>('values', {}),
        ]);
        setTemplates(list);
        setLangCode(LANGUAGES.some((l) => l.code === code) ? code : LANGUAGES[0].code);
        setValues(vals);
      } catch {
        setToast('Could not open storage on this phone. Private browsing can cause this.');
      } finally {
        setReady(true);
      }
    })();
  }, []);

  const showToast = useCallback((message: string) => {
    setToast(message);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 3500);
  }, []);

  const setLang = useCallback((code: string) => {
    setLangCode(code);
    void store.setSetting('lang', code);
  }, []);

  const setValue = useCallback((id: string, key: string, value: string) => {
    setValues((prev) => {
      const next = { ...prev, [id]: { ...prev[id], [key]: value } };
      clearTimeout(valuesTimer.current);
      valuesTimer.current = setTimeout(() => void store.setSetting('values', next), 300);
      return next;
    });
  }, []);

  const saveTemplate = useCallback(async (t: Template) => {
    await store.saveTemplate(t);
    setTemplates((prev) => [t, ...prev.filter((x) => x.id !== t.id)]);
  }, []);

  const addTemplates = useCallback(async (list: Template[]) => {
    await store.saveTemplates(list);
    setTemplates((prev) => [...list, ...prev]);
  }, []);

  const deleteTemplate = useCallback(async (id: string) => {
    await store.deleteTemplate(id);
    setTemplates((prev) => prev.filter((x) => x.id !== id));
    setValues((prev) => {
      const { [id]: _gone, ...rest } = prev;
      void store.setSetting('values', rest);
      return rest;
    });
  }, []);

  const restoreBuiltIns = useCallback(async () => {
    const fresh = await store.restoreBuiltIns();
    setTemplates((prev) => [...prev.filter((t) => !t.builtIn), ...fresh]);
  }, []);

  const value = useMemo<AppState>(
    () => ({
      ready,
      lang: getLanguage(langCode),
      setLang,
      // Ready-made phrases keep the seed order; custom ones newest first.
      templates: [...templates.filter((t) => t.builtIn).sort(bySeed), ...templates.filter((t) => !t.builtIn).sort(byUpdated)],
      values,
      setValue,
      saveTemplate,
      addTemplates,
      deleteTemplate,
      restoreBuiltIns,
      toast,
      showToast,
      shown,
      showPassenger,
      editing,
      openEditor,
    }),
    [ready, langCode, setLang, templates, values, setValue, saveTemplate, addTemplates, deleteTemplate, restoreBuiltIns, toast, showToast, shown, editing],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
