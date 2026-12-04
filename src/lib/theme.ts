/** Light or dark. `index.html` sets it before the first paint; until somebody presses the button it follows the phone. */
const KEY = 'rbf-theme';
export const THEME_EVENT = 'rbf-theme';
export const isDark = () => document.documentElement.dataset.theme === 'dark';

function apply(dark: boolean) {
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', dark ? '#0c3f3b' : '#0b5f57');
  dispatchEvent(new Event(THEME_EVENT));
}
export function toggleTheme() {
  const dark = !isDark();
  try { localStorage.setItem(KEY, dark ? 'dark' : 'light'); } catch { /* storage blocked: it lasts for this visit */ }
  apply(dark);
}
export function followPhone() {
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', (e) => {
    let chosen: string | null = null;
    try { chosen = localStorage.getItem(KEY); } catch { /* same */ }
    if (!chosen) apply(e.matches);
  });
}
export const onTheme = (f: () => void) => { addEventListener(THEME_EVENT, f); return () => removeEventListener(THEME_EVENT, f); };
