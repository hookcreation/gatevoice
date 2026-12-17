import { useApp } from '../state/store';

export function Toast() {
  const { toast } = useApp();
  return (
    <div id="toast" role="status" aria-live="polite" className={toast ? 'on' : ''}>
      {toast}
    </div>
  );
}
