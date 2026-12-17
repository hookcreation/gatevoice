import { useEffect, useRef, useState, type ReactNode } from 'react';

/**
 * A button that needs a second tap to confirm (delete, restore). The first tap
 * turns it red and changes the label; it resets after a few seconds.
 */
export function TwoTapButton({
  children,
  confirmLabel,
  onConfirm,
  className = '',
}: {
  children: ReactNode;
  confirmLabel: string;
  onConfirm: () => void;
  className?: string;
}) {
  const [armed, setArmed] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  return (
    <button
      type="button"
      className={`${className} ${armed ? 'danger' : ''}`.trim()}
      aria-live="polite"
      onClick={() => {
        if (armed) {
          clearTimeout(timer.current);
          setArmed(false);
          onConfirm();
          return;
        }
        setArmed(true);
        timer.current = setTimeout(() => setArmed(false), 3500);
      }}
    >
      {armed ? confirmLabel : children}
    </button>
  );
}
