import '@fontsource-variable/readex-pro/wght.css';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { followPhone } from './lib/theme';
import { Broken, Guard } from './screens/Guard';
import './style.css';

// After an update, a phone still showing the old page asks for files that are gone: take the new page, once.
addEventListener('vite:preloadError', (e) => {
  if (!navigator.onLine || sessionStorage.getItem('rbf-fresh')) return;
  e.preventDefault();
  sessionStorage.setItem('rbf-fresh', '1');
  location.reload();
});

followPhone();
createRoot(document.getElementById('root')!).render(<Guard fallback={<Broken />}><App /></Guard>);

if (import.meta.env.PROD && 'serviceWorker' in navigator) void navigator.serviceWorker.register('./sw.js').catch(() => {});
