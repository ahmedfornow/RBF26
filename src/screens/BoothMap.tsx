import { ZONES, type Slot, type Zone } from '../lib/slot';

/** Plan of booth A60 drawn as in the atlas: wall at the top, visitors' aisle at the bottom. */
const T = 66; // table depth
const X0 = 24, X1 = 576, TOP = 50, FRONT = 520;
const AREA = {
  N: { x: X0, y: TOP, w: T, h: 400 },
  F: { x: X0 + T + 8, y: FRONT, w: X1 - X0 - 2 * T - 16, h: T },
  R: { x: X1 - T, y: 190, w: T, h: FRONT - 190 - 4 },
};
const SIGN = 74;

function cell(s: Slot) {
  const n = ZONES[s.zone].cols[s.level];
  if (s.zone === 'W') return { x: X0 + ((s.col - 1) * (X1 - X0)) / n, y: 14, w: (X1 - X0) / n, h: 24 };
  const a = AREA[s.zone];
  const d = T / 3;
  const shelf = s.level === 'L';
  if (s.zone === 'F') {
    if (shelf) return { x: a.x + ((s.col - 1) * a.w) / n, y: a.y + T, w: a.w / n, h: 14 };
    const w = (a.w - SIGN) / n;
    return { x: a.x + (s.col - 1) * w + (s.col > 11 ? SIGN : 0), y: a.y + (3 - s.row) * d, w, h: d };
  }
  const h = a.h / n;
  // N counts from the back wall forward; R counts from the front backward.
  const y = s.zone === 'N' ? a.y + (s.col - 1) * h : a.y + a.h - s.col * h;
  if (shelf) return { x: s.zone === 'N' ? a.x - 14 : a.x + T, y, w: 14, h };
  return { x: s.zone === 'N' ? a.x + (s.row - 1) * d : a.x + (3 - s.row) * d, y, w: d, h };
}

export function BoothMap({ slot }: { slot: Slot }) {
  const c = cell(slot);
  const cx = c.x + c.w / 2, cy = c.y + c.h / 2;
  const on = (z: Zone) => (slot.zone === z ? `zone z-${z} on` : 'zone');
  const mid = (a: { x: number; y: number; w: number; h: number }) => ({ x: a.x + a.w / 2, y: a.y + a.h / 2 });
  const n = mid(AREA.N), r = mid(AREA.R);
  return (
    <figure className="map">
      <svg viewBox="0 0 600 660" role="img" aria-label={`موقع الخانة ${slot.code} على مخطط الجناح`}>
        <rect className="floor" x={X0} y={14} width={X1 - X0} height={FRONT + T - 14} />
        <rect className={on('W')} x={X0} y={14} width={X1 - X0} height={24} />
        {(['N', 'F', 'R'] as const).map((z) => <rect key={z} className={on(z)} x={AREA[z].x} y={AREA[z].y} width={AREA[z].w} height={AREA[z].h} />)}
        <rect className="fixed" x={X0} y={AREA.N.y + AREA.N.h + 8} width={T} height={FRONT + T - AREA.N.y - AREA.N.h - 8} />
        <text className="fixed-t" x={X0 + T / 2} y={530}>الشاشة</text>
        <rect className="sign" x={AREA.F.x + (AREA.F.w - SIGN) / 2} y={FRONT} width={SIGN} height={T} />
        <text x={AREA.F.x + AREA.F.w / 2} y={FRONT + T / 2 + 8}>توقيع</text>
        {slot.zone !== 'W' && <text x={300} y={72}>الجدار الخلفي</text>}
        {slot.zone !== 'N' && <text transform={`translate(${n.x + 9} ${n.y}) rotate(-90)`}>اليسار</text>}
        {slot.zone !== 'R' && <text transform={`translate(${r.x + 9} ${r.y}) rotate(-90)`}>اليمين</text>}
        <text className="staff" x={300} y={290}>داخل الجناح</text>
        <text className="aisle" x={300} y={638}>الممر الرئيسي · الزوار هنا</text>
        <g className={`pin z-${slot.zone}`}>
          <circle className="halo" cx={cx} cy={cy} r={26} />
          <rect x={c.x - 2} y={c.y - 2} width={c.w + 4} height={c.h + 4} rx={3} />
        </g>
      </svg>
    </figure>
  );
}

/** Wall and lower shelves seen from the front, where the plan alone cannot show the height. */
export function ShelfView({ slot }: { slot: Slot }) {
  if (slot.level === 'T') return null;
  const cols = ZONES[slot.zone].cols[slot.level];
  const rows = slot.level === 'R' ? 9 : 2;
  const w = 560 / cols, h = slot.level === 'R' ? 36 : 44;
  // Standing outside on the left or right, the count runs the way the atlas lists it, so only the number is shown there.
  if (slot.zone === 'N' || slot.zone === 'R') return null;
  return (
    <figure className="map shelf">
      <svg viewBox={`0 0 600 ${rows * h + 44}`} role="img" aria-label="منظر الرفوف من الأمام">
        {Array.from({ length: rows }, (_, r) => (
          <g key={r}>
            <rect className={r + 1 === slot.row ? `zone z-${slot.zone} on` : 'zone'} x={30} y={r * h + 3} width={560} height={h - 5} />
            <text x={15} y={r * h + h / 2 + 8}>{r + 1}</text>
          </g>
        ))}
        <g className={`pin z-${slot.zone}`}>
          <rect x={30 + (slot.col - 1) * w} y={(slot.row - 1) * h + 1} width={w} height={h - 1} rx={2} />
        </g>
        <text x={30 + w / 2 + 4} y={rows * h + 32}>1</text>
        <text x={590 - w / 2 - 4} y={rows * h + 32}>{cols}</text>
        <text x={310} y={rows * h + 32}>{slot.zone === 'W' ? 'وأنت داخل الجناح وتشوف الجدار' : 'وأنت واقف في الممر'}</text>
      </svg>
    </figure>
  );
}
