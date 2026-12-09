import { COLS, WALL, wallPlace, type Slot } from './slot';

/** Booth A60 to scale, in metres. x: left to right seen from the aisle. y: up. z: towards the aisle. The centre of the floor is 0,0,0.
 *  Sizes come from the atlas (slots, shelves, 14.8 x 21.5 cm books) and the contractor's drawing (walls, counters). */
export type V3 = [number, number, number];
export interface Placement { centre: V3; right: V3; up: V3; normal: V3; thick: number }

export const BOOK = { w: 0.148, h: 0.215 };
export const TABLE = { top: 0.7, depth: 0.7 };
export const PITCH = 0.16;
export const SHELF_Y = { L: [0.345, 0.07] };

/** The back wall as built (photo of 9 December): four cabinets between thick end posts, a double board between two
 *  cabinets, shelf boards every 37 cm. From the floor: the unused floor row, R5 (half) up to R1, then the big top shelf. */
export const WALL3D = { x0: -3, x1: 3, post: 0.09, joint: 0.06, front: -2.62, back: -3, boards: [0.08, 0.41, 0.78, 1.16, 1.53, 1.9, 2.27], top: 2.82 };
/** Inner width of one cabinet: 1.41 m, nine books of 14.8 cm with a little air. */
export const CABINET = (WALL3D.x1 - WALL3D.x0 - 2 * WALL3D.post - (WALL.cabinets - 1) * WALL3D.joint) / WALL.cabinets;
/** The inner left edge of a cabinet. */
export const cabinetX = (c: number) => WALL3D.x0 + WALL3D.post + (c - 1) * (CABINET + WALL3D.joint);
/** The board a wall row stands on. */
export const wallShelf = (row: number) => WALL3D.boards[WALL.rows + 1 - row];

/** The model is deeper than the contractor's drawing: the tables as counted at the booth (9 December) hold 33 piles
 *  a row on N and 29 on R, which only fit side by side on longer tables. Everything at the front moves out by this much. */
export const GROW = 1.25;

/** Each table as its visitor sees it: where column 01 starts at the edge, which way columns run, which way is inside. */
export const SIDES = {
  N: { edge: [-3, 0, -2.6] as V3, right: [0, 0, 1] as V3, inward: [1, 0, 0] as V3, length: 4.2 + GROW },
  F: { edge: [-2.3, 0, 3 + GROW] as V3, right: [1, 0, 0] as V3, inward: [0, 0, -1] as V3, length: 4.6 },
  R: { edge: [3, 0, 2.28 + GROW] as V3, right: [0, 0, -1] as V3, inward: [-1, 0, 0] as V3, length: 3.6 + GROW },
};

export const add = (...v: V3[]): V3 => v.reduce((a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], [0, 0, 0] as V3);
export const mul = (v: V3, k: number): V3 => [v[0] * k, v[1] * k, v[2] * k];
const Y: V3 = [0, 1, 0];

/** A book standing on a shelf and leaning back a little. `foot` is the middle of its front lower edge. */
function standing(foot: V3, right: V3, out: V3, thick: number, lean: number): Placement {
  const up = add(mul(Y, Math.cos(lean)), mul(out, -Math.sin(lean)));
  const normal = add(mul(out, Math.cos(lean)), mul(Y, Math.sin(lean)));
  return { centre: add(foot, mul(up, BOOK.h / 2)), right, up, normal, thick };
}

export function place(s: Slot): Placement {
  if (s.zone === 'S') throw new Error(`${s.code} is a stock box, not a shelf`);
  if (s.zone === 'W') {
    const x = cabinetX(s.unit) + (wallPlace(s) - 0.5) * (CABINET / WALL.places);
    return standing([x, wallShelf(s.row), -2.7], [1, 0, 0], [0, 0, 1], 0.04, 0.12);
  }
  const side = SIDES[s.zone];
  if (s.level === 'L') {
    // Every other book a few millimetres further out, as on the photos of 9 December, so the row reads as two.
    const n = COLS[s.zone].L;
    const along = (s.col - 0.5) * (side.length / n);
    const foot = add(side.edge, mul(side.right, along), mul(side.inward, s.col % 2 ? 0.03 : 0.024), mul(Y, SHELF_Y.L[s.row - 1]));
    return standing(foot, side.right, mul(side.inward, -1), 0.03, 0.16);
  }
  // Table top: five copies in one pile, cover up, its foot towards the visitor. F leaves 80 cm clear for signing.
  const thick = 0.08;
  const along = s.zone === 'F' ? 0.07 + (s.col - 0.5) * PITCH + (s.col > 11 ? 0.94 : 0) : 0.02 + (s.col - 0.5) * PITCH;
  const depth = 0.0175 + BOOK.h / 2 + (s.row - 1) * (BOOK.h + 0.01);
  return {
    centre: add(side.edge, mul(side.right, along), mul(side.inward, depth), mul(Y, TABLE.top + thick)),
    right: side.right, up: side.inward, normal: Y, thick,
  };
}
