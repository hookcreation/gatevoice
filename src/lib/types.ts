import type { SectionId } from '../config/fields';

export interface Template {
  id: string;
  section: SectionId;
  title: string;
  /** English with {blanks}. */
  en: string;
  /** Translation per language code, with the same {blanks}. */
  t: Record<string, string>;
  /** Back-translation into English per language ("Passenger hears: …"). */
  back?: Record<string, string>;
  /** Per-language review status, e.g. "draft: needs native-speaker check". */
  review?: Record<string, string>;
  /** True for ready-made phrases shipped with the app. */
  builtIn: boolean;
  updatedAt: number;
}

/** Values typed into blanks, per template id. */
export type BlankValues = Record<string, Record<string, string>>;
