import { LOGO } from '../lib/logo';

export const Logo = ({ kind = 'full', className }: { kind?: keyof typeof LOGO; className?: string }) => (
  <svg className={className} viewBox={LOGO[kind].box.join(' ')} role="img" aria-label="تشكيل" focusable="false">
    <path d={LOGO[kind].d} fill="currentColor" fillRule="evenodd" />
  </svg>
);
