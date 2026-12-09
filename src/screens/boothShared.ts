import type { Book } from '../types';
import { BoothScene } from './boothScene';

/** One booth for the whole visit. The 3D tab and every book's page borrow the same one, so nothing is built twice. */
let scene: BoothScene | null = null;
let built = '';
let ready: Promise<void> = Promise.resolve();

export const booth = (): BoothScene => (scene ??= new BoothScene());

/** Rebuilds the shelves only when something visible there changed, not on every refresh of the data. */
export function shelve(books: Book[]): Promise<void> {
  const now = books.map((b) => `${b.no}${b.slot}${b.available}${b.finished}${b.cover_url}${b.title}`).join('|');
  if (now === built) return ready;
  built = now;
  // Titles and numbers are drawn on canvases, which do not wait for the font by themselves.
  const draw = () => { if (built === now) booth().setBooks(books); };
  ready = Promise.all([
    document.fonts.load("700 20px 'Readex Pro Variable'", 'نفد 1'),
    document.fonts.load("600 20px 'Readex Pro Variable'", 'كتاب 1'),
  ]).then(draw, draw);
  return ready;
}
