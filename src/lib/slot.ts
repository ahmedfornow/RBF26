/** Slot addresses as printed in the A60 atlas: zone, level, column. `N-T1-01`, `F-L2-14`, `W-R3-20`. */
export type Zone = 'N' | 'F' | 'R' | 'W';
export interface Slot { code: string; zone: Zone; level: 'T' | 'L' | 'R'; row: number; col: number }

export const ZONES: Record<Zone, { name: string; from: string; cols: { T: number; L: number; R: number } }> = {
  N: { name: 'الطاولة اليسرى من جهة الممر', from: 'من الخلف', cols: { T: 26, L: 26, R: 0 } },
  F: { name: 'الطاولة الأمامية', from: 'من عمود الشاشة', cols: { T: 22, L: 28, R: 0 } },
  R: { name: 'الطاولة اليمنى من جهة الممر', from: 'من الأمام', cols: { T: 22, L: 22, R: 0 } },
  W: { name: 'الجدار الخلفي', from: 'من اليسار', cols: { T: 0, L: 0, R: 35 } },
};

const PATTERN = /^([NFR])-([TL])([1-3])-(\d\d)$|^(W)-(R)([1-9])-(\d\d)$/;

export function parseSlot(code: string | null | undefined): Slot | null {
  const m = PATTERN.exec(code ?? '');
  if (!m || !code) return null;
  const zone = (m[1] ?? m[5]) as Zone;
  const level = (m[2] ?? m[6]) as Slot['level'];
  const row = Number(m[3] ?? m[7]);
  const col = Number(m[4] ?? m[8]);
  if (col < 1 || col > ZONES[zone].cols[level] || (level === 'L' && row > 2)) return null;
  return { code, zone, level, row, col };
}

/** The same address in words a seller can follow while walking. */
export function describeSlot(s: Slot): { place: string; row: string; col: string } {
  const row = s.level === 'T' ? ['الصف الأقرب للزائر', 'الصف الأوسط', 'الصف الداخلي'][s.row - 1]
    : s.level === 'L' ? ['الرف العلوي', 'الرف السفلي'][s.row - 1]
    : `الصف ${s.row} من فوق`;
  const surface = s.level === 'L' ? 'الواجهة تحت الطاولة · ' : s.level === 'T' ? 'فوق الطاولة · ' : '';
  return { place: ZONES[s.zone].name, row: surface + row, col: `العمود ${s.col} ${ZONES[s.zone].from}` };
}

/** Positions to the left and right on the same shelf. */
export function neighbourCodes(s: Slot): string[] {
  return [s.col - 1, s.col + 1].filter((c) => c >= 1 && c <= ZONES[s.zone].cols[s.level])
    .map((c) => `${s.zone}-${s.level}${s.row}-${String(c).padStart(2, '0')}`);
}
