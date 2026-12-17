import config from '../../shared/languages.json';

export interface Language {
  code: string;
  native: string;
  english: string;
  bcp47: string;
  rtl: boolean;
  yes: string;
  no: string;
  azureVoice: string;
  azureLocale: string;
}

/** Languages passengers speak. Driven entirely by shared/languages.json. */
export const LANGUAGES: readonly Language[] = config.passenger;
/** The staff language (English). */
export const STAFF: Language = config.staff;

export const LANGUAGE_CODES = LANGUAGES.map((l) => l.code);

export function getLanguage(code: string): Language {
  return LANGUAGES.find((l) => l.code === code) ?? (code === STAFF.code ? STAFF : LANGUAGES[0]);
}

export const dirOf = (l: Language) => (l.rtl ? 'rtl' : 'ltr');
