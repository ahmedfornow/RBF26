import { useSyncExternalStore } from 'react';
import { isDark, onTheme, toggleTheme } from '../lib/theme';

const PATHS = {
  search: 'M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13ZM15.3 15.3 20 20',
  booth: 'M12 3 4 7.2v9.6L12 21l8-4.2V7.2L12 3ZM4 7.2l8 4.3 8-4.3M12 11.5V21',
  today: 'M6 4h12v16H6zM9 9h6M9 13h6M9 17h3',
  update: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 4.8v4.4M9 14.8v4.4',
  reload: 'M20 12a8 8 0 1 1-2.34-5.66M20 4v5h-5',
  moon: 'M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5Z',
  sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8ZM12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M18.7 5.3l-1.4 1.4M6.7 17.3l-1.4 1.4',
};
export const Icon = ({ name }: { name: keyof typeof PATHS }) => (
  <svg className="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d={PATHS[name]} /></svg>
);

export function ThemeButton() {
  const dark = useSyncExternalStore(onTheme, isDark);
  const label = dark ? 'الوضع الفاتح' : 'الوضع الداكن';
  return <button type="button" className="theme" aria-label={label} title={label} onClick={toggleTheme}><Icon name={dark ? 'sun' : 'moon'} /></button>;
}
