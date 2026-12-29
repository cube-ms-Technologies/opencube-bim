// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Outside: the lawn, the plaza in front of the entrance hall with its steps, ramp and planters, the road with its
// parking bays, the steps at the ends of the corridors, and the sign by the road.
import { BAY, CORRIDOR, DEPTH, SIDES } from './frame.js';
import { arcPoints, hallOf } from './hall.js';
import type { Builder, Storey, XY } from './frame.js';

/** The ground is this far under the ground floor. */
const GROUND = -450;
const box = (x0: number, y0: number, x1: number, y1: number): XY[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];

export function site(b: Builder, st: Storey) {
  const LENGTH = b.length, hall = hallOf(b), { x0, x1, xc, radius } = hall, levelId = st.level.id;
  const w = x0 - 1800, e = x1 + 1800, s = -15000;
  const slab = (typeId: string, boundary: XY[], offset: number, more = {}) => b.add({ cat: 'floor', typeId, levelId, offset, boundary, ...more });
  const steps = (a: XY, to: XY, width: number) => b.add({ cat: 'stair', typeId: 'st-rcc', baseLevel: levelId, baseOffset: GROUND, topLevel: levelId,
    topOffset: 0, width, runs: [{ a, b: to }] });
  slab('ft-lawn', box(-9000, -16500, LENGTH + 9000, DEPTH + 7000), GROUND, { holes: [box(-335, -335, LENGTH + 335, DEPTH + 335), box(w, s, e, -335)] });
  // the plaza goes round the hall's floor
  slab('ft-plaza', [[w, s], [e, s], [e, -340], [x1, -340], ...arcPoints(hall, radius, x0, x1).reverse(), [x0, -340], [w, -340]], 0);
  steps([xc, s - 500], [xc, s], 7200);
  const run = 450 * 15, y = s + 1050, ramp = (a: XY, to: XY, width: number) => {
    const hostId = b.add({ cat: 'ramp', typeId: 'rp-ext15', baseLevel: levelId, baseOffset: GROUND, topLevel: levelId, topOffset: 0, width,
      runs: [{ a, b: to }] });
    for (const side of ['left', 'right']) b.add({ cat: 'railing', typeId: 'rl-1050', hostId, side, levelId });
  };
  ramp([w - run, y], [w, y], 1500);
  for (const [a, c] of [[w + 600, xc - 4400], [xc + 4400, e - 600]]) planter(b, st, a, c, s + 500, s + 1700);
  // the ways out of the corridors
  for (const side of SIDES) for (const [x, out] of [[0, -1], [LENGTH, 1]]) {
    const yc = side.y(-CORRIDOR / 2), [near, far] = [x + out * 335, x + out * 2100];
    slab('ft-plaza', box(Math.min(near, far), yc - 1100, Math.max(near, far), yc + 1100), 0);
    steps([far + out * 500, yc], [far, yc], 2200);
  }
  // where ambulances stop: a drive in from the road, and a platform at the doors
  if (b.of.ambulances) {
    const [from, to] = b.of.ambulances.map((k) => k * BAY), mid = (from + to) / 2, yp = -3100;
    slab('ft-road', box(from, -16500, to - 2600, yp), GROUND + 10);
    slab('ft-plaza', box(from + 600, yp, to - 2600, -335), 0);
    // (a stretcher needs a ramp, not steps)
    ramp([mid, yp - run], [mid, yp], 2400);
  }
  // the road, and bays to park in across it
  slab('ft-road', box(-9000, -28500, LENGTH + 9000, -16500), GROUND + 10);
  const bays = Math.floor((LENGTH + 4000) / 2500), from = LENGTH / 2 - (bays * 2500) / 2;
  for (let i = 0; i < bays; i++) {
    const x = from + i * 2500;
    b.add({ cat: 'parking', levelId, offset: GROUND + 10, corners: [[x, -23300], [x + 2500, -23300], [x + 2500, -28300], [x, -28300]], mark: String(i + 1) });
  }
  const sx = e + 2600;
  b.add({ cat: 'wall', typeId: 'wt-sign', a: [sx + 4200, -14000], b: [sx, -14000], baseLevel: levelId, baseOffset: GROUND, topLevel: null, height: 2100,
    loc: 'center',
    roomBounding: false });
  b.add({ cat: 'modeltext', typeId: 'mt-sign', text: b.of.name.replace('Sample ', '').toUpperCase(), levelId, p: [sx + 2100, -14150], offset: 500,
    rot: 0, orient: 'upright',
    depth: 40, align: 'center', mat: 'm-line' });
}

/** A planter: four low walls round earth and grass. */
function planter(b: Builder, st: Storey, x0: number, x1: number, y0: number, y1: number) {
  const ring: XY[] = [[x0, y1], [x1, y1], [x1, y0], [x0, y0]], levelId = st.level.id;
  ring.forEach((p, i) => { b.add({ cat: 'wall', typeId: 'wt-plinth', a: p, b: ring[(i + 1) % 4], baseLevel: levelId, baseOffset: 0, topLevel: null, height: 550,
    loc: 'center', roomBounding: false }); });
  b.add({ cat: 'floor', typeId: 'ft-lawn', levelId, offset: 450, boundary: box(x0 + 150, y0 + 150, x1 - 150, y1 - 150) });
}
