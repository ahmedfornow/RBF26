import '@fontsource/ibm-plex-sans-arabic/arabic-400.css';
import '@fontsource/ibm-plex-sans-arabic/arabic-600.css';
import '@fontsource/ibm-plex-sans-arabic/arabic-700.css';
import '@fontsource/ibm-plex-sans-arabic/latin-400.css';
import '@fontsource/ibm-plex-sans-arabic/latin-600.css';
import '@fontsource/ibm-plex-sans-arabic/latin-700.css';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { Broken, Guard } from './screens/Guard';
import './style.css';

// After an update, a phone still showing the old page asks for files that are gone: take the new page, once.
addEventListener('vite:preloadError', (e) => {
  if (!navigator.onLine || sessionStorage.getItem('rbf-fresh')) return;
  e.preventDefault();
  sessionStorage.setItem('rbf-fresh', '1');
  location.reload();
});

createRoot(document.getElementById('root')!).render(<Guard fallback={<Broken />}><App /></Guard>);

if (import.meta.env.PROD && 'serviceWorker' in navigator) void navigator.serviceWorker.register('./sw.js').catch(() => {});
