// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The clinic's plant: it has no basement, so what feeds its water, sprinklers and medical gases stands in two rooms
// of its ground floor, under the mains of the corridor beside each, and its chillers are on its roof.
import { CORRIDOR, NORTH, SIDES, SOUTH } from './frame.js';
import { airHandling, riserX } from './plant.js';
import { RISER_W, tap } from './services.js';
import type { Builder, Storey, XYZ } from './frame.js';
import type { Ctx } from './services.js';

/** What stands in a plant room, whose bay begins at x0, and its pipes to the mains. */
export function plantRoom(c: Ctx, kind: 'water' | 'gas', x0: number) {
  const { b, st, side } = c;
  const put = (typeId: string, x: number, v: number, mark: string) => b.place('mechEquip', typeId, st, [x0 + x, side.y(v)], 0, 0, { mark });
  if (kind === 'gas') {
    (['o2', 'ma', 'vac'] as const).forEach((key, i) => {
      [[1750 + i * 1400, 2400], [2300 + i * 1500, 5000]].forEach(([x, v], k) => { tap(c, key, put('me-gas', x, v, `${key.toUpperCase()}-${k + 1}`)[0], 25); });
    });
    return;
  }
  put('me-tank', 4800, 5600, 'WT-1');
  tap(c, 'fp', put('me-firepump', 1400, 1500, 'FP-1')[0], 65);
  [2750, 3950].forEach((x, i) => { tap(c, 'dcw', put('me-booster', x, 1500, `BP-${i + 1}`)[0], 50); });
  [5450, 6600].forEach((x, i) => {
    const [cold, hot] = put('me-wh', x, 2400, `WH-${i + 1}`);
    tap(c, 'dcw', cold, 40);
    tap(c, 'dhw', hot, 40);
  });
}

/** An air handling unit for each side, and two chillers with their pumps, on the pipes of both shafts. */
export function clinicRoof(b: Builder, st: Storey) {
  const steel = 'pt-steel', xs = riserX(b, 'chws'), xr = riserX(b, 'chwr'), low = 400, high = 800;
  const shaft = (side: typeof NORTH) => side.y(-CORRIDOR - RISER_W);
  const flow = (pts: XYZ[], d = 100) => b.pipe(st, pts, 'sys-hws', d, steel), back = (pts: XYZ[], d = 100) => b.pipe(st, pts, 'sys-hwr', d, steel);
  flow([[xs, shaft(NORTH), low], [xs, shaft(SOUTH), low]]);
  back([[xr, shaft(NORTH), low], [xr, shaft(SOUTH), low]]);
  const y = (v: number) => NORTH.y(v);
  for (const side of SIDES) {
    const [coil] = airHandling(b, st, side, [2700]), v1 = side.y(900), v2 = side.y(700);
    flow([[xs, shaft(side), low], [xs, v1, low]]);
    flow([[xs, v1, low], [coil.supply[0], v1, low], [coil.supply[0], v1, coil.supply[2]], coil.supply], 80);
    // (the chillers' water comes back to the north side's pipe, which is in two pieces for it)
    if (side === NORTH) back([[xr, shaft(side), low], [xr, y(100), low], [xr, v2, low]]);
    else back([[xr, shaft(side), low], [xr, v2, low]]);
    back([[xr, v2, low], [coil.back[0], v2, low], [coil.back[0], v2, coil.back[2]], coil.back], 80);
  }
  let from: XYZ = [xs, y(900), low], to: XYZ = [xr, y(100), high];
  back([[xr, y(100), low], to]);
  [26500, 32000].forEach((x, i) => {
    const [out, inlet] = b.place('mechEquip', 'me-chiller-air', st, [x, y(4700)], 0, 300, { mark: `CH-${i + 1}` });
    const [top, suction] = b.place('mechEquip', 'me-pump', st, [inlet[0] - 300, y(2200)], 0, 300, { mark: `CHP-${i + 1}` });
    const joins: XYZ = [out[0], y(900), low], leaves: XYZ = [suction[0] + 343, y(100), high];
    flow([from, joins]);
    flow([joins, [joins[0], joins[1], out[2]], out]);
    back([to, leaves]);
    back([leaves, [leaves[0], suction[1], high], [leaves[0], suction[1], suction[2]], suction]);
    back([top, [top[0], top[1], 1500], [top[0], inlet[1] - 400, 1500], [top[0], inlet[1] - 400, inlet[2]], inlet]);
    from = joins; to = leaves;
  });
}
