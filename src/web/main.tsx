import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import { defaultClient } from './api';
import App from './App.tsx';
import { startAppearance } from './appearance/applyAppearance';
import { ApiProvider } from './hooks';

// Only built apps have the service worker. See src/web/offline/sw.ts.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register('/sw.js').catch((error: unknown) =>
    console.warn('Couldn’t register the service worker.', error)
  );
}

startAppearance();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ApiProvider value={defaultClient}>
      <App />
    </ApiProvider>
  </StrictMode>,
);
