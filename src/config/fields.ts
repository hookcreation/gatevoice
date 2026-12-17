/** Known blanks with friendly labels. Any other {word} still works as a blank. */
export const FIELDS: Record<string, { label: string; numeric?: boolean }> = {
  flight: { label: 'Flight no.' },
  time: { label: 'Time' },
  bags: { label: 'No. of bags', numeric: true },
  kg: { label: 'Extra kg', numeric: true },
  city: { label: 'Island / resort' },
  gate: { label: 'Gate' },
};

export const fieldLabel = (key: string) => FIELDS[key]?.label ?? key;

export type SectionId = 'checkin' | 'baggage' | 'gate' | 'help';

export const SECTIONS: { id: SectionId; label: string }[] = [
  { id: 'checkin', label: 'Check-in' },
  { id: 'baggage', label: 'Baggage' },
  { id: 'gate', label: 'Gate' },
  { id: 'help', label: 'Help' },
];

export const sectionLabel = (id: string) => SECTIONS.find((s) => s.id === id)?.label ?? id;

/** Accepts an id ("gate") or a label ("Gate", as used in prototype packs). */
export function toSectionId(value: unknown): SectionId | null {
  if (typeof value !== 'string') return null;
  const v = value.trim().toLowerCase();
  const hit = SECTIONS.find((s) => s.id === v || s.label.toLowerCase() === v);
  return hit ? hit.id : null;
}
