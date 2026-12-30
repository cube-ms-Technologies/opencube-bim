// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The entrance hall in front of the waiting areas: two storeys high behind a curved glazed front, under a roof on steel
// trusses that rises outward over columns like trees, with a gallery to the storey above, a steel stair up to it, a
// reception desk and a draught lobby.
import { BAY, COLUMN } from './frame.js';
import { kitOf } from './building.js';
import { Steel } from './steel.js';
import type { Builder, Storey, XY } from './frame.js';

/** How far out the hall's sides reach, how far its roof reaches past its front, and the roof's slope (degrees). */
const SIDE = 6600, OVER = 2400, SLOPE = 6;
/** Half the width of the draught lobby, how far it reaches either side of the front, and its height. */
const LOBBY = 2400, REACH = 1500, HEAD = 3200;

/** The bays the hall is in front of: those whose ground floor is open to the corridor, on the south. */
export function hallBays(b: Builder): [from: number, to: number] {
  const kinds = b.of.floors[0].S, from = kinds.findIndex((k) => kitOf(k).open);
  let to = from;
  while (to < kinds.length && kitOf(kinds[to]).open) to++;
  return [from, to];
}
/** Whether a storey's south front in a bay is inside the hall. */
export const inHall = (b: Builder, st: Storey, bay: number) => { const [from, to] = hallBays(b); return st.index < 3 && bay >= from && bay < to; };

/** Where the hall is: its sides, its middle, and its front as an arc round [xc, yc]. */
export interface Hall { x0: number; x1: number; xc: number; yc: number; radius: number; front(x: number): number }
export function hallOf(b: Builder): Hall {
  const [from, to] = hallBays(b), x0 = from * BAY, x1 = to * BAY, half = (x1 - x0) / 2, rise = half * 0.28;
  const xc = x0 + half, radius = (half * half + rise * rise) / (2 * rise), yc = radius - SIDE - rise;
  return { x0, x1, xc, yc, radius, front: (x) => yc - Math.sqrt(radius * radius - (x - xc) ** 2) };
}
/** Points along an arc round the hall's middle, from one x to another. */
export function arcPoints({ xc, yc }: Hall, radius: number, xa: number, xb: number, n = 16): XY[] {
  return Array.from({ length: n + 1 }, (_, i): XY => { const x = xa + ((xb - xa) * i) / n; return [x, yc - Math.sqrt(radius * radius - (x - xc) ** 2)]; });
}

/** The roof's edge at the building (y), just outside the cladding; the glass at the hall's sides starts there too. */
const EDGE = -COLUMN - 30;

export function entranceHall(b: Builder, storeys: Storey[]) {
  const hall = hallOf(b), at = storeys.findIndex((s) => s.index === 1), st = storeys[at], upper = storeys[at + 1];
  const { x0, x1, xc, yc, radius, front } = hall, eaves = st.height + upper.height - 300;
  /** The underside of the roof, over the ground floor. */
  const under = (y: number) => eaves + Math.tan((SLOPE * Math.PI) / 180) * (EDGE - y);
  const roof = b.add({
    cat: 'roof', typeId: 'rt-zinc', levelId: st.level.id, baseOffset: eaves,
    boundary: [[x1 + 1200, EDGE], [x0 - 1200, EDGE], ...arcPoints(hall, radius + OVER, x0 - 1200, x1 + 1200)], slopes: [SLOPE],
  });
  glazing(b, st, hall, roof, eaves + 1500);
  b.add({ cat: 'floor', typeId: 'ft-terrazzo', levelId: st.level.id, offset: 0, structural: true,
    boundary: [[x1, -150], [x0, -150], ...arcPoints(hall, radius, x0, x1)] });
  lobby(b, st, hall);

  // the roof's steel: a truss to each half bay from a girder on the building to a post behind the glass, purlins over
  // them, and bracing in the end bays
  const steel = new Steel(b, st), low = eaves - 900, top = (y: number) => under(y) - 200, lines: number[] = [];
  for (let x = x0; x <= x1; x += BAY / 2) lines.push(x === x0 ? x + 350 : x === x1 ? x - 350 : x);
  steel.member([x0 + 100, -480, low - 150], [x1 - 100, -480, low - 150], 'bm-i400', 'girder');
  for (const x of lines) {
    const y = front(x) + 450;
    steel.truss(x, -480, y, low, top);
    steel.post([x, y], -1000, top(y), 'sc-tube220');
    b.add({ cat: 'footing', typeId: 'fd-1500', p: [x, y], rot: 0, levelId: st.level.id, offset: -1000 });
  }
  for (let y = -700; y > front(xc) - OVER + 300; y -= 1500) {
    const reach = Math.min(x1 - xc + 1050, Math.sqrt((radius + OVER - 150) ** 2 - (yc - y) ** 2));
    steel.member([xc - reach, y, under(y)], [xc + reach, y, under(y)], 'bm-ch200', 'purlin');
  }
  for (const [p, q] of [[lines[0], lines[1]], [lines[lines.length - 1], lines[lines.length - 2]]]) for (const [ya, yb] of [[-700, -3700], [-3700, -6200]]) {
    steel.member([p, ya, top(ya)], [q, yb, top(yb)], 'bm-tube100');
    steel.member([q, ya, top(ya)], [p, yb, top(yb)], 'bm-tube100');
  }
  // (in front of the glass, columns that branch to the roof well inside its curved edge: along the curve, and across it)
  for (let d = 4800; d < x1 - xc - 1000; d += BAY / 2) for (const s of [-1, 1]) {
    const sin = (s * d) / (radius + 1400), cos = Math.sqrt(1 - sin * sin), at = (out: number, along: number): XY => [
      xc + (radius + out) * sin + along * cos, yc - (radius + out) * cos + along * sin];
    steel.tree(at(1400, 0), 0, 4200, [at(700, -1200), at(700, 1200), at(2050, -1200), at(2050, 1200)], under);
  }

  gallery(b, st, upper, hall);
  // the reception, and seats by the glass
  b.add({ cat: 'wall', typeId: 'wt-desk', a: [x1 - 2700, -3500], b: [x1 - 1300, -5700], bulge: 0.35, baseLevel: st.level.id, baseOffset: 0, topLevel: null,
    height: 1100, loc: 'center', roomBounding: false });
  b.place('furniture', 'fu-desk', st, [x1 - 1200, -4200], Math.PI / 2, 0);
  for (const x of [x0 + 2400, x0 + 5000]) if (x + 1100 < xc - LOBBY) b.place('furniture', 'fu-lounge', st, [x, front(x) + 1700], Math.PI, 0);
}

/** The glass round the hall, up to its roof; over the draught lobby, from its top. */
function glazing(b: Builder, st: Storey, { x0, x1, xc, radius, front }: Hall, roof: string, height: number) {
  const wall = (p: XY, q: XY, base = 0, curved = true, more = {}) => {
    const chord = Math.hypot(q[0] - p[0], q[1] - p[1]), bulge = curved ? -Math.tan(Math.asin(chord / 2 / radius) / 2) : undefined;
    const id = b.add({ cat: 'wall', typeId: 'wt-hall', a: p, b: q, ...(curved ? { bulge } : {}), baseLevel: st.level.id, baseOffset: base, topLevel: null,
      height: height - base, attachTop: roof, loc: 'center', roomBounding: true, ...more });
    if (!base) b.add({ cat: 'footing', typeId: 'fd-wall600', hostId: id, offset: -450 });
  };
  const on = (x: number): XY => [x, front(x)], [e, w] = [xc + LOBBY, xc - LOBBY];
  wall([x1, EDGE], on(x1), 0, false, { noJoinA: true });
  wall(on(x1), on(e));
  wall(on(e), on(w), HEAD + 150);
  wall(on(w), on(x0));
  wall(on(x0), [x0, EDGE], 0, false, { noJoinB: true });
}

/** The draught lobby: sliding doors in and out, glass at its sides, and the building's name on its roof. */
function lobby(b: Builder, st: Storey, { xc, front }: Hall) {
  const y0 = front(xc) - REACH, y1 = front(xc) + REACH, [w, e] = [xc - LOBBY, xc + LOBBY];
  const wall = (typeId: string, p: XY, q: XY) => b.add({ cat: 'wall', typeId, a: p, b: q, baseLevel: st.level.id, baseOffset: 0, topLevel: null, height: HEAD,
    loc: 'center', roomBounding: true });
  for (const id of [wall('wt-portal', [e, y0], [w, y0]), wall('wt-portal', [w, y1], [e, y1])]) {
    for (const t of [1300, 3500]) b.add({ cat: 'door', typeId: 'dt-sl1800', hostId: id, t, sill: 0 });
  }
  wall('wt-store', [e, y1], [e, y0]);
  wall('wt-store', [w, y0], [w, y1]);
  b.add({ cat: 'floor', typeId: 'ft-rcc150', levelId: st.level.id, offset: HEAD + 150,
    boundary: [[w - 300, y0 - 600], [e + 300, y0 - 600], [e + 300, y1], [w - 300, y1]] });
  b.add({ cat: 'modeltext', typeId: 'mt-sign', text: b.of.name.replace('Sample ', '').toUpperCase(), levelId: st.level.id, p: [xc, y0 - 450],
    offset: HEAD + 150,
    rot: 0, orient: 'upright', depth: 80, align: 'center', mat: 'm-sign' });
}

/** The gallery along the building at the storey above, on brackets, with a glass railing; and the stair up to it. */
function gallery(b: Builder, st: Storey, upper: Storey, { x0, x1 }: Hall) {
  const edge = -2700, out = -4600, start = x0 + 1500, first = 12 * 280, last = 13 * 280, end = start + first + 1200 + last, y = -3700;
  const ring: XY[] = [[x0 + 150, -150], [x0 + 150, edge], [end, edge], [end, out], [end + 1700, out], [end + 1700, edge], [x1 - 150, edge], [x1 - 150, -150]];
  b.add({ cat: 'floor', typeId: 'ft-tile', levelId: upper.level.id, offset: 0, boundary: ring, structural: true });
  const steel = new Steel(b, upper);
  for (let x = x0 + BAY / 2; x < x1; x += BAY / 2) steel.member([x, -300, -200], [x, edge + 100, -200], 'bm-i300', 'joist');
  steel.member([x0 + 150, edge + 80, -200], [x1 - 150, edge + 80, -200], 'bm-ch250', 'girder');
  for (const x of [end + 100, end + 1600]) steel.member([x, edge, -200], [x, out + 60, -200], 'bm-ch250', 'joist');
  const railing = (path: XY[]) => b.add({ cat: 'railing', typeId: 'rl-glass', path, levelId: upper.level.id, offset: 0 });
  // (they meet the stair's own, 50 mm in from its sides, at its head)
  railing([[x0 + 250, edge + 60], [end + 10, edge + 60], [end + 10, y + 750]]);
  railing([[end + 10, y - 750], [end + 10, y - 840], [end + 1640, y - 840], [end + 1640, edge + 60], [x1 - 250, edge + 60]]);
  const stair = b.add({ cat: 'stair', typeId: 'st-steel', baseLevel: st.level.id, baseOffset: 0, topLevel: upper.level.id, topOffset: 0, width: 1600,
    runs: [{ a: [start, y], b: [start + first, y] }, { a: [start + first + 1200, y], b: [end, y] }] });
  for (const side of ['left', 'right']) b.add({ cat: 'railing', typeId: 'rl-glass', hostId: stair, side, levelId: st.level.id });
}
