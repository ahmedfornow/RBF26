import { useEffect, useRef, useState } from 'react';
import type { Book } from '../types';
import { booth, shelve } from './boothShared';

export type Step = 1 | 2 | 3;

/** The booth inside a book's page: the camera walks from the whole booth, to the shelf, to the book. */
export default function WhereLive({ book, books, go, onStep, onFail, onOpen }: {
  book: Book; books: Book[]; go: { step: Step | 0; n: number }; onStep: (s: Step) => void; onFail: () => void; onOpen: () => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const [up, setUp] = useState(false);

  useEffect(() => {
    let live = true;
    try {
      booth().attach(host.current!, true);
    } catch (e) { console.error(e); onFail(); return; }
    void shelve(books).then(() => { if (live) { setUp(true); booth().tour(book.no, onStep); } });
    return () => { live = false; booth().stopTour(); };
    // Books arrive again every two minutes; the walk must not restart for that.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [book.no]);

  useEffect(() => {
    if (!go.n) return;
    if (go.step === 0) booth().tour(book.no, onStep);
    else { booth().stopTour(); booth().level(book.no, go.step, 900); onStep(go.step); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [go]);

  return (
    <div className="live">
      <div className="live-stage" ref={host} />
      {!up && <p>نمشي لمكانه…</p>}
      <button className="live-open" onClick={onOpen} aria-label="افتح الجناح ثلاثي الأبعاد عند هذا الكتاب"><span>افتح الجناح</span></button>
    </div>
  );
}
