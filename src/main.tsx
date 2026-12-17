import '@fontsource/atkinson-hyperlegible/400.css';
import '@fontsource/atkinson-hyperlegible/700.css';
import './styles.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import { App } from './App';
import { AppProvider } from './state/store';

registerSW({ immediate: true });

// Ask the browser not to clear saved templates when the phone runs low on space.
// Chrome grants this silently for installed apps or often-used sites; Firefox may
// ask the user. Safari ignores it, so installing to the Home Screen is the fix there.
void navigator.storage?.persisted?.().then((already) => {
  if (!already) return navigator.storage.persist?.();
}).catch(() => {});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppProvider>
      <App />
    </AppProvider>
  </StrictMode>,
);
