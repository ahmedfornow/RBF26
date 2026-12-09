import { COLS, WALL, isHalf, wallPlace, type Slot, type Zone } from '../lib/slot';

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
  if (s.zone === 'W' || s.zone === 'S') {
    const n = WALL.cabinets * WALL.places, i = (s.unit - 1) * WALL.places + (s.zone === 'W' ? wallPlace(s) : 1) - 1;
    return { x: X0 + (i * (X1 - X0)) / n, y: 14, w: (X1 - X0) / n, h: 24 };
  }
  const n = COLS[s.zone][s.level as 'T' | 'L'];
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
  if (slot.zone === 'S') return null;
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
  if (slot.level === 'T' || slot.zone === 'S') return null;
  if (slot.zone === 'W') return <WallView slot={slot} />;
  const cols = COLS[slot.zone][slot.level as 'L'];
  const rows = 2, w = 560 / cols, h = 44;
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
        <text x={310} y={rows * h + 32}>وأنت واقف مكان الزائر</text>
      </svg>
    </figure>
  );
}

/** The back wall as built: four cabinets, the big top shelf with each one's subject, five rows, the unused floor row. */
function WallView({ slot }: { slot: Slot }) {
  const gap = 12, cw = (560 - (WALL.cabinets - 1) * gap) / WALL.cabinets, pw = cw / WALL.places;
  const head = 34, h = 36, foot = 16;
  const x = (c: number, p = 1) => 30 + (c - 1) * (cw + gap) + (p - 1) * pw;
  const y = (r: number) => head + (r - 1) * h;
  const bottom = y(WALL.rows + 1) + foot;
  return (
    <figure className="map shelf">
      <svg viewBox={`0 0 600 ${bottom + 40}`} role="img" aria-label={`الجدار من الأمام: الخزانة ${slot.unit}، الصف ${slot.row}`}>
        {Array.from({ length: WALL.cabinets }, (_, i) => {
          const c = i + 1, mine = c === slot.unit;
          return (
            <g key={c}>
              <rect className="fixed" x={x(c)} y={3} width={cw} height={head - 7} rx={3} />
              <text className="fixed-t cab" x={x(c) + cw / 2} y={head / 2 + 4}>{c}</text>
              {Array.from({ length: WALL.rows }, (_, j) => {
                const r = j + 1, half = isHalf(r, c);
                return <rect key={r} className={mine && r === slot.row ? 'zone z-W on' : 'zone'}
                  x={half ? x(c, WALL.halfAt) : x(c)} y={y(r) + 3} width={half ? pw * WALL.half : cw} height={h - 5} />;
              })}
              <rect className="unused" x={x(c)} y={y(WALL.rows + 1) + 3} width={cw} height={foot} />
            </g>
          );
        })}
        {Array.from({ length: WALL.rows }, (_, j) => <text key={j} x={15} y={y(j + 1) + h / 2 + 8}>{j + 1}</text>)}
        <g className="pin z-W">
          <rect x={x(slot.unit, wallPlace(slot))} y={y(slot.row) + 1} width={pw} height={h - 1} rx={2} />
        </g>
        <text x={300} y={bottom + 28}>وأنت واقف أمام الجدار · فوق: الرف الكبير بلا كتب</text>
      </svg>
    </figure>
  );
}
