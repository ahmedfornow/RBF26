/** Slot addresses in booth A60.
 *  Counters, as printed in the atlas: zone, level, column. `N-T1-01`, `F-L2-14`.
 *  Back wall, as built: cabinet from the left, row under the big top shelf, book from the cabinet's left. `W2-R3-05`.
 *  Stock: box and line on the box's list. Off the shelves but still for sale. `S3-07`. */
export type Zone = 'N' | 'F' | 'R' | 'W' | 'S';
type Counter = 'N' | 'F' | 'R';
/** `unit` is the wall cabinet or the stock box; 0 on the counters. */
export interface Slot { code: string; zone: Zone; level: 'T' | 'L' | 'R' | 'B'; row: number; col: number; unit: number }

export const ZONES: Record<Zone, { name: string; from: string }> = {
  N: { name: 'الطاولة اليسرى من جهة الممر', from: 'من الخلف' },
  F: { name: 'الطاولة الأمامية', from: 'من عمود الشاشة' },
  R: { name: 'الطاولة اليمنى من جهة الممر', from: 'من الأمام' },
  W: { name: 'الجدار الخلفي', from: 'من يسار الخزانة' },
  S: { name: 'صناديق المخزون', from: '' },
};

/** Columns on each counter: on its top (T, three rows) and on the shelves below it (L, two rows). */
export const COLS: Record<Counter, { T: number; L: number }> = { N: { T: 26, L: 40 }, F: { T: 22, L: 28 }, R: { T: 22, L: 34 } };

/** The back wall as built: four cabinets, nine books a shelf, five rows under a big top shelf that holds no books.
 *  The fifth row is a half row of five books. The floor row is not used. */
export const WALL = {
  cabinets: 4, places: 9, rows: 5, half: 5,
  /** Where each cabinet's half row starts, in places from its left: the left counter stands in front of cabinet 1's left. */
  halfAt: [5, 3, 3, 3],
  /** Each cabinet's subject, left to right, as signed on the big top shelf. Stock box N holds cabinet N's subject. */
  names: ['روايات وقصص', 'شعر ونصوص · سير ورحلات', 'فكر وثقافة', 'تطوير الذات · إدارة · تعليم'],
};
export const placesIn = (row: number) => (row === WALL.rows ? WALL.half : WALL.places);
/** The physical place on the shelf, 1-9, counting the empty places before a half row. */
export const wallPlace = (s: Slot) => (s.row === WALL.rows ? WALL.halfAt[s.unit - 1] + s.col - 1 : s.col);

const COUNTER = /^([NFR])-([TL])([1-3])-(\d\d)$/;
const WALL_CODE = /^W([1-4])-R([1-5])-(\d\d)$/;
const STOCK = /^S([1-4])-(\d\d)$/;

export function parseSlot(code: string | null | undefined): Slot | null {
  if (!code) return null;
  let m = COUNTER.exec(code);
  if (m) {
    const zone = m[1] as Counter, level = m[2] as 'T' | 'L', row = Number(m[3]), col = Number(m[4]);
    if (col < 1 || col > COLS[zone][level] || (level === 'L' && row > 2)) return null;
    return { code, zone, level, row, col, unit: 0 };
  }
  m = WALL_CODE.exec(code);
  if (m) {
    const unit = Number(m[1]), row = Number(m[2]), col = Number(m[3]);
    return col < 1 || col > placesIn(row) ? null : { code, zone: 'W', level: 'R', row, col, unit };
  }
  m = STOCK.exec(code);
  if (m) {
    const col = Number(m[2]);
    return col < 1 ? null : { code, zone: 'S', level: 'B', row: 0, col, unit: Number(m[1]) };
  }
  return null;
}

/** Stock boxes have no place on the shelves or in the 3D booth. */
export const onShelf = (s: Slot | null): s is Slot => !!s && s.zone !== 'S';

const NTH = ['الأول', 'الثاني', 'الثالث', 'الرابع', 'الخامس'];

/** The same address in words a seller can follow while walking. */
export function describeSlot(s: Slot): { place: string; row: string; col: string } {
  if (s.zone === 'S') return { place: 'ليس على الرفوف · صناديق المخزون', row: `الصندوق ${s.unit} · ${WALL.names[s.unit - 1]}`, col: `السطر ${s.col} في قائمة الصندوق` };
  if (s.zone === 'W') return {
    place: `الجدار الخلفي · الخزانة ${s.unit} من اليسار`,
    row: `الصف ${NTH[s.row - 1]} تحت الرف الكبير` + (s.row === WALL.rows ? ' · نصف صف' : ''),
    col: s.row === WALL.rows ? `الكتاب ${s.col} من اليسار في نصف الصف` : `الكتاب ${s.col} من يسار الخزانة`,
  };
  const row = s.level === 'T' ? ['الصف الأقرب للزائر', 'الصف الأوسط', 'الصف الداخلي'][s.row - 1] : ['الرف العلوي', 'الرف السفلي'][s.row - 1];
  const surface = s.level === 'L' ? 'الواجهة تحت الطاولة · ' : 'فوق الطاولة · ';
  return { place: ZONES[s.zone].name, row: surface + row, col: `العمود ${s.col} ${ZONES[s.zone].from}` };
}

const two = (n: number) => String(n).padStart(2, '0');

/** Positions to the left and right on the same shelf. A wall cabinet ends at its own side boards. */
export function neighbourCodes(s: Slot): string[] {
  if (s.zone === 'S') return [];
  const last = s.zone === 'W' ? placesIn(s.row) : COLS[s.zone][s.level as 'T' | 'L'];
  return [s.col - 1, s.col + 1].filter((c) => c >= 1 && c <= last)
    .map((c) => (s.zone === 'W' ? `W${s.unit}-R${s.row}-${two(c)}` : `${s.zone}-${s.level}${s.row}-${two(c)}`));
}
