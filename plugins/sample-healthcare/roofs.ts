// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// What stands on the roofs beside the plant: a louvre screen on steel posts; and the hospital's helipad, a deck on a steel
// frame with its bracing, safety net and stair. And the canopy where its ambulances stop.
import { BAY, CORE, CORRIDOR, DEPTH, NORTH } from './frame.js';
import { Steel } from './steel.js';
import type { Builder, Storey, XY } from './frame.js';

/** The plant's screen, along the west and the north of a roof, clear of the stair's head. */
export function plantScreen(b: Builder, st: Storey) {
  const W = 900, N = DEPTH - 900, HIGH = 3000, stair = NORTH.y(-CORRIDOR - CORE) - 700, steel = new Steel(b, st);
  const louvre = (p: XY, q: XY) => {
    b.add({ cat: 'wall', typeId: 'wt-louvre', a: p, b: q, baseLevel: st.level.id, baseOffset: 300, topLevel: null, height: HIGH - 300, loc: 'center',
      roomBounding: false });
    const n = Math.round(Math.hypot(q[0] - p[0], q[1] - p[1]) / (BAY / 2));
    // (the posts stand inside the screen)
    const [dx, dy] = p[0] === q[0] ? [175, 0] : [0, -175];
    for (let i = 0; i <= n; i++) steel.post([p[0] + ((q[0] - p[0]) * i) / n + dx, p[1] + ((q[1] - p[1]) * i) / n + dy], 0, HIGH, 'sc-h200');
  };
  louvre([W, W], [W, stair]);
  louvre([W, N], [b.length - W, N]);
}

/** The points of a regular shape of eight sides, flat to north, south, east and west, r from its middle to a side. */
const octagon = ([x, y]: XY, r: number): XY[] => {
  const s = r * Math.tan(Math.PI / 8);
  return [[r, -s], [r, s], [s, r], [-s, r], [-r, s], [-r, -s], [-s, -r], [s, -r]].map(([dx, dy]): XY => [x + dx, y + dy]);
};
/** Half the width of an octagon (r from its middle to a side), d from its middle. */
const halfAt = (r: number, d: number) => Math.min(r, r * Math.SQRT2 - Math.abs(d));

/** The helipad over the middle of the south of the roof: `bay` is the grid line its middle is on. */
export function helipad(b: Builder, st: Storey, bay: number) {
  const mid: XY = [bay * BAY, 6750], R = 9000, DECK = 5400, steel = new Steel(b, st), under = DECK - 180, [cx, cy] = mid;
  b.add({ cat: 'floor', typeId: 'ft-deck', levelId: st.level.id, offset: DECK, boundary: octagon(mid, R), structural: true });
  b.add({ cat: 'floor', typeId: 'ft-net', levelId: st.level.id, offset: DECK - 150, boundary: octagon(mid, R + 1500), holes: [octagon(mid, R)] });
  const circle = (r: number): XY[] => Array.from({ length: 40 }, (_, i): XY => [cx + r * Math.cos((i * Math.PI) / 20), cy + r * Math.sin((i * Math.PI) / 20)]);
  b.add({ cat: 'floor', typeId: 'ft-paint', levelId: st.level.id, offset: DECK + 12, boundary: circle(6400), holes: [circle(6000)] });
  b.add({ cat: 'modeltext', typeId: 'mt-deck', text: 'H', levelId: st.level.id, p: [cx, cy - 2000], offset: DECK, rot: 0, orient: 'flat', depth: 14,
    align: 'center',
    mat: 'm-line' });
  // girders on the columns' lines, joists between, and brackets out to the net
  for (const y of [0, 7200, 13500]) steel.member([cx - halfAt(R, y - cy), y, under], [cx + halfAt(R, y - cy), y, under], 'bm-i600', 'girder');
  for (const x of [-7200, 0, 7200]) steel.member([cx + x, cy - halfAt(R, x), under], [cx + x, cy + halfAt(R, x), under], 'bm-i600', 'girder');
  for (let d = -5400; d <= 5400; d += 1800) if (d) steel.member([cx + d, cy - halfAt(R, d), under], [cx + d, cy + halfAt(R, d), under], 'bm-i300', 'joist');
  const ring = octagon(mid, R), outer = octagon(mid, R + 1400);
  ring.forEach((p, i) => {
    const q = ring[(i + 1) % 8], m = (s: XY, t: XY, k: number): XY => [s[0] + (t[0] - s[0]) * k, s[1] + (t[1] - s[1]) * k];
    steel.member([...p, under], [...q, under], 'bm-ch250', 'girder');
    for (const k of [0, 0.5]) steel.member([...m(p, q, k), under], [...m(outer[i], outer[(i + 1) % 8], k), under], 'bm-i200', 'joist');
  });
  // columns over the building's own, struts from those past the deck's corners, and bracing both ways
  for (const p of [[cx, 0], [cx, 7200], [cx, 13500], [cx - 7200, 7200], [cx + 7200, 7200]] as XY[]) steel.post(p, 0, under - 600, 'sc-tube400');
  for (const [dx, y, to] of [[-7200, 0, 3600], [7200, 0, 3600], [-7200, 13500, 13200], [7200, 13500, 13200]]) {
    steel.member([cx + dx, y, 160], [cx + dx * 0.75, to, under - 290], 'bm-shs150'); // (to a joist)
  }
  steel.cross([cx, 150], [cx, 7050], 400, under - 700, 'bm-shs150');
  steel.cross([cx, 7350], [cx, 13350], 400, under - 700, 'bm-shs150');
  steel.cross([cx + 150, 7200], [cx + 7050, 7200], 400, under - 700, 'bm-shs150');
  access(b, st, [cx + R, cy], DECK);
}

/** The stair up to a deck's east side, and the landing at its head. */
function access(b: Builder, st: Storey, [x, y]: XY, height: number) {
  const n = Math.ceil(height / 180), first = Math.ceil(n / 2), going = 280, top = y - 1200, turn = top + (n - first - 1) * going, at = x + 2300;
  const stair = b.add({ cat: 'stair', typeId: 'st-steel', baseLevel: st.level.id, baseOffset: 0, topLevel: null, height, width: 1200,
    runs: [{ a: [at, turn + 1200 + (first - 1) * going], b: [at, turn + 1200] }, { a: [at, turn], b: [at, top] }] });
  for (const side of ['left', 'right']) b.add({ cat: 'railing', typeId: 'rl-1050', hostId: stair, side, levelId: st.level.id });
  const [x1, y0] = [at + 600, top - 1500], rail = 550; // (the landing is as wide as the stair, and its railings go on from the stair's)
  b.add({ cat: 'floor', typeId: 'ft-deck', levelId: st.level.id, offset: height, boundary: [[x, y0], [x1, y0], [x1, top], [x, top]], structural: true });
  b.add({ cat: 'railing', typeId: 'rl-1050', levelId: st.level.id, offset: height, path: [[x + 100, y0 + 50], [at + rail, y0 + 50], [at + rail, top]] });
  b.add({ cat: 'railing', typeId: 'rl-1050', levelId: st.level.id, offset: height, path: [[at - rail, top - 10], [x + 100, top - 10]] });
  const steel = new Steel(b, st);
  for (const p of [[x1 - 200, y0 + 200], [x1 - 200, top - 200]] as XY[]) steel.post(p, 0, height - 180, 'sc-h200');
}

/** The canopy over the emergency entrance: a flat roof on steel, in front of bays of the ground floor. */
export function ambulanceCanopy(b: Builder, st: Storey, [from, to]: XY) {
  const x0 = from * BAY + 1200, x1 = to * BAY - 1200, [near, far] = [-1500, -7200], TOP = 4300, steel = new Steel(b, st);
  b.add({ cat: 'roof', typeId: 'rt-zinc', levelId: st.level.id, baseOffset: TOP, slopes: [null, null, null, null],
    boundary: [[x0 - 900, far - 900], [x1 + 900, far - 900], [x1 + 900, -400], [x0 - 900, -400]] });
  const n = Math.round((x1 - x0) / BAY);
  for (let i = 0; i <= n; i++) {
    const x = x0 + ((x1 - x0) * i) / n;
    for (const y of [near, far]) {
      steel.post([x, y], -1000, TOP - 600, 'sc-tube320');
      b.add({ cat: 'footing', typeId: 'fd-1500', p: [x, y], rot: 0, levelId: st.level.id, offset: -1000 });
    }
    steel.member([x, -450, TOP - 200], [x, far - 800, TOP - 200], 'bm-i400', 'girder');
  }
  for (let y = far - 700; y < -400; y += 1250) steel.member([x0 - 850, y, TOP], [x1 + 850, y, TOP], 'bm-ch200', 'purlin');
  b.add({ cat: 'modeltext', typeId: 'mt-sign', text: 'EMERGENCY', levelId: st.level.id, p: [(x0 + x1) / 2, far - 800], offset: TOP + 200, rot: 0,
    orient: 'upright',
    depth: 80, align: 'center', mat: 'm-alert' });
}
