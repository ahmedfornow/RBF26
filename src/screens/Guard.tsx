import { Component, type ReactNode } from 'react';

/** A part that fails must not take the search down with it. */
export class Guard extends Component<{ children: ReactNode; fallback: ReactNode }, { broken: boolean }> {
  state = { broken: false };
  static getDerivedStateFromError() { return { broken: true }; }
  componentDidCatch(e: unknown) { console.error(e); }
  render() { return this.state.broken ? this.props.fallback : this.props.children; }
}

export const Broken = () => (
  <section className="empty">
    <h2>صار خلل في هذه الصفحة</h2>
    <p>حدّث الصفحة وكمّل من مكانك. بياناتك محفوظة.</p>
    <button className="primary" onClick={() => location.reload()}>تحديث الصفحة</button>
  </section>
);
