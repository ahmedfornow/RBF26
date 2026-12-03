import type { Book } from '../types';
import { parseSlot } from './slot';

/** Folds the spelling differences people type without thinking: أ/ا، ة/ه، ى/ي، ؤ/و، ٣/3. */
export function norm(value: string): string {
  return value
    .normalize('NFKD')
    .replace(/[\p{M}ـ]/gu, '')
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660))
    .replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/ؤ/g, 'و').replace(/ئ/g, 'ي').replace(/ء/g, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

const bare = (w: string) => (w.length > 4 && w.startsWith('ال') ? w.slice(2) : w);

/** One wrong, missing, extra or swapped letter. */
function near(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  if (a.slice(i + 1) === b.slice(i + 1) || a.slice(i) === b.slice(i + 1) || a.slice(i + 1) === b.slice(i)) return true;
  return a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2);
}

interface Entry { book: Book; title: string; words: string[]; author: string[]; rest: string; code: string }

export type Index = Entry[];

export const buildIndex = (books: Book[]): Index => books.map((book) => ({
  book,
  title: norm(book.title),
  words: norm(book.title).split(' ').map(bare),
  author: norm(book.author ?? '').split(' ').map(bare),
  rest: norm(`${book.genre ?? ''} ${book.kind ?? ''} ${book.publisher ?? ''}`),
  code: norm(`${book.slot ?? ''}`).replace(/ /g, ''),
}));

export function search(index: Index, query: string, limit = 60): Book[] {
  const q = norm(query);
  if (!q) return [];
  const compact = q.replace(/ /g, '');
  if (/^\d+$/.test(compact)) {
    const n = Number(compact);
    const exact = index.filter((e) => e.book.no === n || (compact.length >= 10 && e.book.isbn === compact));
    const others = index.filter((e) => !exact.includes(e) &&
      (String(e.book.no).startsWith(compact) || e.words.includes(compact)));
    return [...exact, ...others].slice(0, limit).map((e) => e.book);
  }
  const tokens = q.split(' ').map(bare);
  const scored: { book: Book; score: number }[] = [];
  for (const e of index) {
    let score = 0;
    if (e.title === q) score = 1000;
    else if (e.title.startsWith(q)) score = 500;
    else if (e.title.includes(q)) score = 300;
    else if ((e.code && e.code === compact) || e.book.tk?.toLowerCase() === compact) score = 900;
    let all = true;
    for (const t of tokens) {
      const fuzzy = t.length >= 4;
      const s = e.words.includes(t) ? 40
        : e.words.some((w) => w.startsWith(t)) ? 30
        : e.author.includes(t) ? 26
        : e.author.some((w) => w.startsWith(t)) ? 20
        : t.length >= 3 && e.title.includes(t) ? 14
        : t.length >= 3 && e.rest.includes(t) ? 10
        : fuzzy && e.words.some((w) => near(w, t)) ? 8
        : fuzzy && e.author.some((w) => near(w, t)) ? 6 : 0;
      if (!s) { all = false; break; }
      score += s;
    }
    if (all || score >= 300) scored.push({ book: e.book, score });
  }
  return scored.sort((a, b) => b.score - a.score || a.book.title.length - b.book.title.length || a.book.no - b.book.no)
    .slice(0, limit).map((s) => s.book);
}

const COMMON = new Set(['الذي', 'التي', 'هذا', 'هذه', 'كتاب', 'روايه', 'الكتاب', 'الروايه', 'ذلك', 'تلك', 'الي', 'علي', 'حين', 'كما', 'بين',
  'حتي', 'لكن', 'عند', 'بعد', 'قبل', 'كان', 'كانت', 'الكاتب', 'الكاتبه', 'خلال', 'فيه', 'فيها', 'منها', 'وهو', 'وهي', 'انه', 'انها', 'كيف', 'لها', 'كل']);
const keywords = (b: Book) =>
  new Set(norm(`${b.title} ${b.description ?? ''}`).split(' ').filter((w) => w.length > 3 && !COMMON.has(w)).map(bare));

/** Same author first, then same kind of book with the closest wording. Only books that can be sold now. */
export function similar(book: Book, books: Book[], count = 6): Book[] {
  const mine = keywords(book);
  const author = norm(book.author ?? '');
  const zone = parseSlot(book.slot)?.zone;
  return books
    .filter((b) => b.no !== book.no && b.available)
    .map((b) => {
      let score = 0;
      if (author && norm(b.author ?? '') === author) score += 50;
      if (book.genre && b.genre === book.genre) score += 10;
      if (book.kind && b.kind === book.kind) score += 8;
      let shared = 0;
      if (score) for (const w of keywords(b)) if (mine.has(w)) shared++;
      score += Math.min(shared, 8) * 2;
      if (score && zone && parseSlot(b.slot)?.zone === zone) score += 1;
      return { b, score };
    })
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score || b.b.no - a.b.no)
    .slice(0, count)
    .map((s) => s.b);
}
