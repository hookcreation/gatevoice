import type { RefObject } from 'react';
import { FIELDS } from '../config/fields';

/** Buttons that insert {flight}, {time}, … at the cursor. */
export function BlankChips({
  target,
  onInsert,
}: {
  target: RefObject<HTMLTextAreaElement | null>;
  onInsert: (next: string) => void;
}) {
  return (
    <div className="chips" aria-label="Insert a blank">
      {Object.keys(FIELDS).map((k) => (
        <button
          key={k}
          type="button"
          onClick={() => {
            const ta = target.current;
            if (!ta) return;
            const start = ta.selectionStart ?? ta.value.length;
            const end = ta.selectionEnd ?? start;
            const token = `{${k}}`;
            onInsert(ta.value.slice(0, start) + token + ta.value.slice(end));
            requestAnimationFrame(() => {
              ta.focus();
              ta.setSelectionRange(start + token.length, start + token.length);
            });
          }}
        >
          {`{${k}}`}
        </button>
      ))}
    </div>
  );
}
