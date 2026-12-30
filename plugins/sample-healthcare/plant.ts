// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// What joins the storeys, in the clinic and in the hospital: the risers in the shafts and the soil stacks; the air
// handling on their roofs; and the hospital's plant, in its basement (chillers, pumps, water, medical gases,
// switchboards) and on its roof (cooling towers). The clinic's is in clinic.ts.
import { BAY, CORE, CORRIDOR, CROSS, HIGH, Main, NORTH, POCKET, SIDES, SOUTH, WET } from './frame.js';
import { hasStack, isWet, middle, roomsOf } from './building.js';
import { DUCT_RISERS, RISERS, RISER_W, TOILET_STACK, TRAY_W } from './services.js';
import type { Builder, Side, Storey, XY, XYZ } from './frame.js';

type Fields = { [field: string]: unknown };
/** The pipes of the basement cross at two heights. */
const LOWER = 3300, UPPER = 3600, UNDER = 2950;
/** How far from the corridor the drain under the lowest storey is. */
const DRAIN = 440;
/** Where the clinic's two shafts' pipes join, over its ground floor. */
const LINK = 2800;
const elev = (st: Storey) => Number(st.level.elevation);
/** Where a riser stands in its shaft. */
export const riserX = (b: Builder, key: string) => b.shaft + ([...RISERS, ...DUCT_RISERS].find((r) => r.key === key)?.x ?? 0);
/** The condenser water's risers, in the north shaft behind the others. */
const cwsAt = (b: Builder): XY => [b.shaft + 4100, 14400], cwrAt = (b: Builder): XY => [b.shaft + 6750, 14000];

/** A riser at a point, through heights above the project's zero, each piece on the storey it starts in. */
function rise(b: Builder, storeys: Storey[], cat: string, [x, y]: XY, heights: number[], extra: Fields) {
  for (let i = 1; i < heights.length; i++) {
    const st = [...storeys].reverse().find((s) => elev(s) <= heights[i - 1] + 1) ?? storeys[0], z = elev(st);
    b.run(cat, st, [[x, y, heights[i - 1] - z], [x, y, heights[i] - z]], extra);
  }
}

export function risers(b: Builder, storeys: Storey[]) {
  const floors = storeys.filter((s) => s.index && s.next), [base] = storeys, roof = storeys[storeys.length - 1];
  const X0 = b.shaft, cellar = !!b.of.basement;
  const at = (depth: number) => floors.map((s) => elev(s) + s.height - depth);
  for (const side of SIDES) {
    const y = side.y(-CORRIDOR - RISER_W);
    for (const r of DUCT_RISERS) {
      const over = { sa: 1400, ra: 3400, ea: 900 }[r.key], depth = r.key === 'ea' ? HIGH : POCKET;
      rise(b, storeys, 'duct', [X0 + r.x, y], [...(r.key === 'ra' || !cellar ? [] : [elev(base) + base.height - depth]), ...at(depth), elev(roof) + over],
        { typeId: 'dut-rect', system: r.system, w: r.w, h: r.h });
    }
    for (const r of RISERS) {
      const chilled = r.key === 'chws' || r.key === 'chwr';
      rise(b, storeys, 'pipe', [X0 + r.x, y], [...(cellar ? [elev(base) + LOWER] : chilled ? [] : [elev(base) + LINK]), ...at(CROSS),
        ...(chilled ? [elev(roof) + 400] : [])], { typeId: r.typeId, system: r.system, d: r.d });
      // (the clinic's plant rooms feed one side each, and the other through here)
      if (!cellar && !chilled && side === NORTH) b.pipe(base, [[X0 + r.x, y, LINK], [X0 + r.x, SOUTH.y(-CORRIDOR - RISER_W), LINK]], r.system, r.d, r.typeId);
    }
    // the trays of the electrical and data rooms
    const x = b.of.core.N.indexOf('electrical') * BAY + 1200, ty = side.y(-CORRIDOR - TRAY_W);
    for (const [dx, typeId] of [[0, 'tt-ladder'], [600, 'tt-solid']] as const) {
      rise(b, storeys, 'cableTray', [x + dx, ty], [...(cellar ? [elev(base) + UNDER] : []), ...at(CROSS)], { typeId, w: 300, h: 100 });
    }
  }
  if (!cellar) return;
  const all = elev(roof) - elev(base);
  rise(b, storeys, 'pipe', cwsAt(b), [elev(base) + LOWER, elev(base) + all + 500], { typeId: 'pt-steel', system: 'sys-cws', d: 200 });
  rise(b, storeys, 'pipe', cwrAt(b), [elev(base) + UPPER, elev(base) + all + 1000], { typeId: 'pt-steel', system: 'sys-cwr', d: 200 });
}

/**
 * The soil stacks, each from over the roof to a drain that leaves by the west end: under the hospital's ground floor,
 * in its basement, or in the ground under the clinic.
 */
export function stacks(b: Builder, storeys: Storey[]) {
  const [base] = storeys, roof = storeys[storeys.length - 1];
  const pvc = (d: number) => ({ typeId: 'pt-pvc', system: 'sys-san', d });
  const fall = (x: number) => (b.of.basement ? 3540 : -1200) + x / 100;
  for (const side of SIDES) {
    // (the drain runs clear of the columns, further into the rooms than the stacks)
    const y = side.y(WET), yd = side.y(DRAIN), core = b.of.core[side.name];
    const xs = core.map((_, i) => i).filter((i) => hasStack(b, side, i) || core[i] === 'toilets').map(middle);
    const stack = (p: XY, wet: Storey[]) => rise(b, storeys, 'pipe', p, [elev(base) + fall(p[0]), ...wet.map((s) => elev(s) - POCKET), elev(roof) + 900],
      pvc(100));
    core.forEach((kind, bay) => {
      const x = middle(bay);
      const front = hasStack(b, side, bay), toilets = kind === 'toilets', yc = side.y(-CORRIDOR - CORE + TOILET_STACK);
      if (front) stack([x, y], storeys.filter((s) => isWet(roomsOf(b, s, side)[bay])));
      if (toilets) stack([x, yc], storeys.filter((s) => s.index && s.next));
      const line = [...(toilets ? [yc] : []), ...(front ? [y] : []), yd].map((v): XYZ => [x, v, fall(x)]);
      if (line.length > 1) b.pipe(base, line, 'sys-san', 100, 'pt-pvc');
    });
    for (let i = xs.length - 1; i >= 0; i--) {
      const to = i ? xs[i - 1] : -1500;
      b.pipe(base, [[xs[i], yd, fall(xs[i])], [to, yd, fall(to)]], 'sys-san', i > 3 ? 150 : 200, 'pt-pvc');
    }
  }
}

export function basement(b: Builder, st: Storey) {
  chilledWater(b, st);
  waterAndGas(b, st);
  power(b, st);
  air(b, st);
  lights(b, st);
}

/** The basement's lights, each under the pipes and ducts on a conduit from the slab, where that is clear of them. */
function lights(b: Builder, st: Storey) {
  type Box = [x0: number, y0: number, z0: number, x1: number, y1: number, z1: number];
  const taken: Box[] = [], LIGHT = 2650, SOFFIT = st.height - 200;
  for (const el of b.doc.elements()) {
    if (el.levelId !== st.level.id || !['pipe', 'duct', 'cableTray'].includes(el.cat)) continue;
    // (a pipe with its fittings is a fifth wider than its size; a tray's bends reach further)
    const [p, q] = [el.a, el.b] as number[][], [z0, z1] = [Number(el.offA), Number(el.offB)], round = Number(el.d) * 1.2;
    const w = Number(el.w ?? round) / 2 + (el.cat === 'cableTray' ? 340 : 40), h = Number(el.h ?? round) / 2 + 40, flat = z0 === z1 ? w : Math.max(w, h);
    taken.push([Math.min(p[0], q[0]) - flat, Math.min(p[1], q[1]) - flat, Math.min(z0, z1) - h,
      Math.max(p[0], q[0]) + flat, Math.max(p[1], q[1]) + flat, Math.max(z0, z1) + h]);
  }
  const clear = (a: Box) => taken.every((t) => [0, 1, 2].some((k) => a[k] > t[k + 3] || t[k] > a[k + 3]));
  const steps = [0, 200, -200, 400, -400, 600, -600, 800, -800, 1000, -1000];
  for (let i = 0; i < b.of.bays * 2; i++) for (const y0 of [2200, 5000, 8600, 18400, 22000, 25200]) {
    for (const [dx, dy] of steps.flatMap((u) => steps.map((v) => [u, v])).sort((p, q) => Math.hypot(p[0], p[1]) - Math.hypot(q[0], q[1]))) {
      const [x, y] = [1800 + i * 3600 + dx, y0 + dy];
      if (!clear([x - 600, y - 38, LIGHT, x + 600, y + 38, LIGHT + 60]) || !clear([x - 13, y - 13, LIGHT, x + 13, y + 13, SOFFIT])) continue;
      b.place('lightFixture', 'lf-linear', st, [x, y], 0, LIGHT);
      b.run('conduit', st, [[x, y, LIGHT + 60], [x, y, SOFFIT]], { typeId: 'cdt-wall', d: 25 });
      break;
    }
  }
}

/** Three chillers on the north side, each with a pump on its chilled and on its condenser water, between headers. */
function chilledWater(b: Builder, st: Storey) {
  const y = (v: number) => NORTH.y(v), steel = 'pt-steel', xs = [3400, 9400, 15400];
  const header = (v: number, z: number, taps: number[], to: XY, system: string) => {
    const line = [...taps].sort((p, q) => p - q);
    for (let i = 0; i < line.length; i++) b.pipe(st, [[line[i], y(v), z], [line[i + 1] ?? to[0], y(v), z]], system, 200, steel);
    b.pipe(st, [[to[0], y(v), z], [to[0], to[1], z]], system, 200, steel);
  };
  const taps = { chwr: [] as number[], cws: [] as number[], chws: [] as number[], cwr: [] as number[] };
  xs.forEach((x, i) => {
    const [out, back, cin, cout] = b.place('mechEquip', 'me-chiller', st, [x, y(4700)], 0, 0, { mark: `CH-${i + 1}` });
    const pump = (inlet: XYZ, mark: string, cold: boolean) => {
      const system = cold ? 'sys-hwr' : 'sys-cws';
      const [top, suction] = b.place('mechEquip', 'me-pump', st, [inlet[0] - 300, y(1000)], 0, 0, { mark });
      b.pipe(st, [top, [top[0], top[1], UNDER], [inlet[0], inlet[1], UNDER], inlet], system, 150, steel);
      const up: XYZ = [suction[0] + 343, suction[1], suction[2]];
      if (cold) b.pipe(st, [suction, up, [up[0], up[1], UPPER]], system, 150, steel);
      else b.pipe(st, [suction, up, [up[0], up[1], LOWER], [up[0], y(1700), LOWER]], system, 150, steel);
      taps[cold ? 'chwr' : 'cws'].push(up[0]);
    };
    pump(back, `CHP-${i + 1}`, true);
    pump(cin, `CWP-${i + 1}`, false);
    b.pipe(st, [out, [out[0], out[1], LOWER], [out[0], y(2600), LOWER]], 'sys-hws', 150, steel);
    b.pipe(st, [cout, [cout[0], cout[1], UPPER], [cout[0], y(3400), UPPER]], 'sys-cwr', 150, steel);
    taps.chws.push(out[0]); taps.cwr.push(cout[0]);
  });
  const shaft = NORTH.y(-CORRIDOR - RISER_W), chwr = riserX(b, 'chwr');
  header(1000, UPPER, taps.chwr, [chwr, shaft], 'sys-hwr');
  b.pipe(st, [[chwr, shaft, UPPER], [chwr, shaft, LOWER]], 'sys-hwr', 100, steel);
  header(1700, LOWER, taps.cws, cwsAt(b), 'sys-cws');
  header(2600, LOWER, taps.chws, [riserX(b, 'chws'), shaft], 'sys-hws');
  header(3400, UPPER, taps.cwr, cwrAt(b), 'sys-cwr');
}

/**
 * What feeds the other risers, on the south side: fire pumps, water tanks and boosters, water heaters, and the medical
 * gases' plant; and the link between each north riser and its south one.
 */
function waterAndGas(b: Builder, st: Storey) {
  const y = (v: number) => SOUTH.y(v);
  const shaft = (side: Side) => side.y(-CORRIDOR - RISER_W);
  const feed = (key: string, v: number, taps: number[], d: number) => {
    const r = RISERS.find((q) => q.key === key), x = riserX(b, key);
    if (!r) return;
    b.pipe(st, [[x, shaft(NORTH), LOWER], [x, shaft(SOUTH), LOWER]], r.system, r.d, r.typeId);
    if (!taps.length) return;
    b.pipe(st, [[x, shaft(SOUTH), LOWER], [x, y(v), LOWER]], r.system, d, r.typeId);
    let from = x;
    for (const t of [...taps].sort((p, q) => Math.abs(p - x) - Math.abs(q - x))) {
      b.pipe(st, [[from, y(v), LOWER], [t, y(v), LOWER]], r.system, d, r.typeId);
      from = t;
    }
  };
  const up = (from: XYZ, v: number, system: string, d: number, typeId: string) => {
    b.pipe(st, [from, [from[0], from[1], LOWER], [from[0], y(v), LOWER]], system, d, typeId);
    return from[0];
  };
  const plant = (typeId: string, xs: number[], v: number, mark: string) => xs.map((x, i) => b.place('mechEquip', typeId, st, [x, y(v)], 0, 0,
    { mark: `${mark}-${i + 1}` }));
  feed('fp', 800, plant('me-firepump', [2600, 5200], 3200, 'FP').map(([c]) => up(c, 800, 'sys-fp', 100, 'pt-steel')), 100);
  const cold = plant('me-booster', [9000, 11000, 13000], 2900, 'BP').map(([c]) => up(c, 1600, 'sys-dcw', 65, 'pt-copper'));
  plant('me-tank', [9700, 14100, 18500], 5400, 'WT');
  const heaters = plant('me-wh', [22600, 23600, 24600, 25600], 4200, 'WH');
  feed('dhw', 2400, heaters.map(([, hot]) => up(hot, 2400, 'sys-dhw', 40, 'pt-copper')), 65);
  for (const [inlet] of heaters) {
    b.pipe(st, [[inlet[0], y(1600), LOWER], [inlet[0], y(1600), UNDER], [inlet[0], inlet[1], UNDER], inlet], 'sys-dcw', 40);
    cold.push(inlet[0]);
  }
  feed('dcw', 1600, cold, 80);
  (['o2', 'ma', 'vac'] as const).forEach((key, i) => {
    const v = 2400 - i * 800, d = key === 'vac' ? 50 : 40;
    feed(key, v, plant('me-gas', [31000 + i * 3600, 32600 + i * 3600], 4200, key.toUpperCase()).map(([c]) => up(c, v, `sys-${key}`, 32, 'pt-copper')), d);
  });
  for (const key of ['chws', 'chwr']) feed(key, 0, [], 100);
}

/** The switchboards and the data racks on the north side, and the trays from them to the risers. */
function power(b: Builder, st: Storey) {
  const bay = b.of.core.N.indexOf('electrical') * BAY, y = (v: number) => NORTH.y(v), z = UNDER;
  const line = (x: number, v: number, count: number, step: number, typeId: string, equip: string, mark: string) => {
    for (let i = 0; i < count; i++) b.place('elecEquip', equip, st, [x + 700 + i * step, y(v)], Math.PI, 0, { mark: `${mark}-${i + 1}` });
    const extra = { typeId, w: mark === 'MSB' ? 600 : 300, h: 100 };
    // (the tray comes up out of the last of them, and goes over the others)
    const last = x + 700 + (count - 1) * step, top = Number(b.doc.type(equip)?.h);
    b.run('cableTray', st, [[last, y(v), top], [last, y(v), z], [x, y(v), z], [x, NORTH.y(-CORRIDOR - TRAY_W), z], [x, SOUTH.y(-CORRIDOR - TRAY_W), z]], extra);
  };
  line(bay + 1200, 5600, 18, 800, 'tt-ladder', 'ee-board', 'MSB');
  line(bay + 1800, 2400, 14, 800, 'tt-solid', 'ee-rack', 'CORE');
}

/** Fresh and exhaust air along the basement, over both corridors' lines. */
function air(b: Builder, st: Storey) {
  for (const side of SIDES) {
    for (const [key, u, w, system, typeId] of [['sa', 700, 600, 'sys-sa', 'at-sd600'], ['ea', 1900, 450, 'sys-ea', 'at-eg300']] as const) {
      const z = st.height - HIGH, x0 = riserX(b, key), y = side.y(-CORRIDOR - RISER_W), over = st.height - POCKET;
      const main = new Main(b, st, 'duct', () => ({ typeId: 'dut-rect', system, w, h: 250 }), side.y(-u), z, [4000, 41200]);
      // (the supply air goes over the exhaust)
      b.duct(st, key === 'sa' ? [[x0, y, over], [x0, main.y, over], main.at(x0)] : [[x0, y, z], main.at(x0)], system, 450, 250);
      for (let x = 4400; x < 41000; x += 5200) {
        const [neck] = b.place('airTerminal', typeId, st, [x, side.y(-u)], 0, 3500);
        b.duct(st, [main.at(x), neck], system, 250, 200);
      }
      main.finish();
    }
  }
}

/** The hospital's roof: two air handling units for each side, on chilled water from the shaft, and three cooling towers. */
export function roofPlant(b: Builder, st: Storey) {
  for (const side of SIDES) coils(b, st, side, airHandling(b, st, side, [-1300, 2700]));
  const steel = 'pt-steel', cws = cwsAt(b), cwr = cwrAt(b);
  let from: XYZ = [cws[0], cws[1], 500], back: XYZ = [cwr[0], cwr[1], 1000];
  [35000, 39500, 44000].forEach((x, i) => {
    const [hot, cold] = b.place('mechEquip', 'me-tower', st, [x, 18000], 0, 500, { mark: `CT-${i + 1}` });
    const s: XYZ = [cold[0], cws[1], 500], r: XYZ = [hot[0], cwr[1], 1000];
    b.pipe(st, [from, s], 'sys-cws', 200, steel);
    b.pipe(st, [s, [s[0], 15800, 500], [s[0], 15800, cold[2]], cold], 'sys-cws', 150, steel);
    b.pipe(st, [back, r], 'sys-cwr', 200, steel);
    b.pipe(st, [r, [r[0], 15800, 1000], [r[0], 15800, hot[2]], hot], 'sys-cwr', 150, steel);
    from = s; back = r;
  });
}

/** An air handling unit's chilled water connections. */
export interface Coil { supply: XYZ; back: XYZ }

/** Air handling units for a side of a building, each at its place across it, with an exhaust fan, on the ducts of the side's shaft; their coils. */
export function airHandling(b: Builder, st: Storey, side: Side, places: number[]): Coil[] {
  const y = (v: number) => side.y(v), shaft = y(-CORRIDOR - RISER_W), turned = side === SOUTH ? { rot: Math.PI, mirrored: true } : { rot: 0 };
  let sa: XYZ = [b.shaft - 1800, shaft, 1400], ra: XYZ = [riserX(b, 'ra'), shaft, 3400];
  b.duct(st, [[riserX(b, 'sa'), shaft, 1400], sa], 'sys-sa', 1000, 700);
  const [inlet] = b.place('mechEquip', 'me-fan', st, [b.shaft + 9400, shaft], Math.PI, 300, { mark: `EF-${side.name}1` });
  b.duct(st, [[riserX(b, 'ea'), shaft, 900], inlet], 'sys-ea', 600, 500);
  return places.map((v, i) => {
    const [supply, back, cin, cout] = b.place('mechEquip', 'me-ahu-12', st, [b.shaft - 7100, y(v)], turned.rot, 300,
      { mark: `AHU-${side.name}${i + 1}`, ...turned });
    const s: XYZ = [sa[0], supply[1], 1400], r: XYZ = [back[0], back[1], 3400];
    b.duct(st, [sa, s, supply], 'sys-sa', 1000, 700);
    if (!i) { const over: XYZ = [back[0], shaft, 3400]; b.duct(st, [ra, over], 'sys-ra', 1000, 700); ra = over; }
    b.duct(st, [ra, r], 'sys-ra', 1000, 700);
    b.duct(st, [r, back], 'sys-ra', 1000, 700);
    sa = s; ra = r;
    return { supply: cin, back: cout };
  });
}

/** Chilled water along the side of each of two units; the second's goes round the end of the first. */
function coils(b: Builder, st: Storey, side: Side, units: Coil[]) {
  const y = (v: number) => side.y(v), shaft = y(-CORRIDOR - RISER_W), steel = 'pt-steel';
  for (const [key, system, first, second, end] of [['chws', 'sys-hws', -3100, 900, 11100], ['chwr', 'sys-hwr', -3300, 1100, 11400]] as const) {
    const x = riserX(b, key), round = b.shaft - end;
    let from: XYZ = [x, y(first), 400];
    b.pipe(st, [[x, shaft, 400], from], system, 100, steel);
    units.forEach((unit, i) => {
      const to = key === 'chws' ? unit.supply : unit.back, v = i ? second : first, at: XYZ = [to[0], y(v), 400];
      if (i) b.pipe(st, [from, [round, from[1], 400], [round, y(v), 400], at], system, 80, steel);
      else b.pipe(st, [from, at], system, 100, steel);
      b.pipe(st, [at, [to[0], y(v), to[2]], to], system, 80, steel);
      from = at;
    });
  }
}
