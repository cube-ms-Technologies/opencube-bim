// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The services of a storey above ground: the mains over each corridor, and what joins them to the rooms on one
// side of it and to the core on the other.
import { BAY, CEILING, CORE, CORRIDOR, CROSS, DUCT_FACE, HIGH, LOW, MID, Main, POCKET, SIDES, WET } from './frame.js';
import { TOILETS, kitOf, middle, roomsOf, sideFace } from './building.js';
import { plantRoom } from './clinic.js';
import type { Builder, Side, Storey, XY, XYZ } from './frame.js';
import type { Kit } from './programme.js';

/** The pipes that rise in each shaft: their system, how far over the corridor their main is, where in the shaft they rise, their size (DN) and their main's. */
export const RISERS = [
  { key: 'fp', system: 'sys-fp', u: 350, x: 4400, d: 100, main: 65, typeId: 'pt-steel' },
  { key: 'dcw', system: 'sys-dcw', u: 2080, x: 4600, d: 80, main: 50, typeId: 'pt-copper' },
  { key: 'dhw', system: 'sys-dhw', u: 2220, x: 5300, d: 65, main: 40, typeId: 'pt-copper' },
  { key: 'chws', system: 'sys-hws', u: 1750, x: 5800, d: 100, main: 65, typeId: 'pt-steel' },
  { key: 'chwr', system: 'sys-hwr', u: 1900, x: 5550, d: 100, main: 65, typeId: 'pt-steel' },
  { key: 'o2', system: 'sys-o2', u: 520, x: 6050, d: 40, main: 25, typeId: 'pt-copper' },
  { key: 'ma', system: 'sys-ma', u: 600, x: 6250, d: 40, main: 25, typeId: 'pt-copper' },
  { key: 'vac', system: 'sys-vac', u: 690, x: 6450, d: 50, main: 32, typeId: 'pt-copper' },
] as const;
export type RiserKey = (typeof RISERS)[number]['key'];
/** The ducts that rise in each shaft: where, and their size. */
export const DUCT_RISERS = [
  { key: 'sa', system: 'sys-sa', u: 670, x: 1750, w: 1000, h: 700 },
  { key: 'ra', system: 'sys-ra', u: 1385, x: 2900, w: 1000, h: 700 },
  { key: 'ea', system: 'sys-ea', u: 1975, x: 3900, w: 600, h: 500 },
] as const;
/** How far into the core the shafts' pipes and ducts stand. */
export const RISER_W = 1600;
/** How far from the middle wall the toilets' stack is. */
export const TOILET_STACK = 560;
export const TRAY_W = 113, TRAYS = { power: 950, data: 1400 };

/** The mains over a corridor. */
export interface Mains { sa: Main; ra: Main; ea: Main; power: Main; data: Main; pipe: { [K in RiserKey]: Main } }
/** What the services of a side of a storey are put in with. */
export interface Ctx { b: Builder; st: Storey; side: Side; H: number; m: Mains }

export function services(b: Builder, st: Storey) {
  for (const side of SIDES) {
    const H = st.height;
    const ends: XY = [125, b.length - 125], near = (x: number) => Math.abs(x - b.shaft - BAY / 2);
    // the ducts step down away from the shaft
    const step = (sizes: [w: number, h: number][], system: string) => (x: number) => {
      const [w, h] = sizes[near(x) < 9000 ? 0 : near(x) < 19000 ? 1 : 2];
      return { typeId: 'dut-rect', system, w, h };
    };
    const main = (cat: string, u: number, z: number, extra: (x: number) => { [f: string]: unknown }) => new Main(b, st, cat, extra, side.y(-u), H - z, ends);
    const pipes = Object.fromEntries(RISERS.map((r) => [r.key,
      main('pipe', r.u, LOW, () => ({ typeId: r.typeId, system: r.system, d: r.main }))])) as Mains['pipe'];
    const m: Mains = {
      sa: main('duct', 670, HIGH, step([[700, 250], [550, 250], [400, 250]], 'sys-sa')),
      ra: main('duct', 1385, HIGH, step([[650, 250], [500, 250], [400, 250]], 'sys-ra')),
      ea: main('duct', 1975, HIGH, step([[450, 250], [350, 250], [300, 250]], 'sys-ea')),
      power: main('cableTray', TRAYS.power, LOW, () => ({ typeId: 'tt-ladder', w: 300, h: 100 })),
      data: main('cableTray', TRAYS.data, LOW, () => ({ typeId: 'tt-solid', w: 300, h: 100 })),
      pipe: pipes,
    };
    const c: Ctx = { b, st, side, H, m };
    fromShaft(c);
    roomsOf(b, st, side).forEach((kind, bay) => {
      const kit = kitOf(kind);
      for (const h of [-1, 1]) room(c, kit, bay, h);
      if (kit.plant) plantRoom(c, kit.plant, bay * BAY);
    });
    corridor(c);
    b.of.core[side.name].forEach((kind, bay) => {
      if (kind === 'toilets') toilets(c, bay);
      else if (['nurse', 'utility', 'store', 'electrical', 'data'].includes(kind)) coreRoom(c, bay, kind === 'nurse' ? 2 : 1);
      if (kind === 'electrical' || kind === 'data') fromElectrical(c, bay, kind === 'data');
    });
    for (const x of [m.sa, m.ra, m.ea, m.power, m.data, ...Object.values(m.pipe)]) x.finish();
  }
}

/** The mains' feeds from the risers in the shaft. */
function fromShaft({ b, st, side, H, m }: Ctx) {
  const x0 = b.shaft, y = side.y(-CORRIDOR - RISER_W);
  const pocket = (key: 'sa' | 'ra', x: number, u: number, w: number, system: string) => b.duct(st,
    [[x, y, H - POCKET], [x, side.y(-u), H - POCKET], m[key].at(x)], system, w, 280);
  for (const r of DUCT_RISERS) {
    if (r.key === 'ea') b.duct(st, [[x0 + r.x, y, H - HIGH], m.ea.at(x0 + r.x)], r.system, 400, 250);
    else pocket(r.key, x0 + r.x, r.u, 700, r.system);
  }
  for (const r of RISERS) {
    const x = x0 + r.x;
    b.pipe(st, [[x, y, H - CROSS], [x, side.y(-r.u), H - CROSS], m.pipe[r.key].at(x)], r.system, r.main, r.typeId);
  }
}

/** The trays' feeds from the tray that rises in the electrical (or data) room, and its boards. */
function fromElectrical({ b, st, side, H, m }: Ctx, bay: number, data: boolean) {
  const x = bay * BAY + 1200, y = side.y(-CORRIDOR - TRAY_W);
  for (const main of [m.power, m.data]) {
    const at = main === m.power ? x : x + 600;
    b.run('cableTray', st, [[at, y, H - CROSS], [at, main.y, H - CROSS], main.at(at)], { typeId: main === m.power ? 'tt-ladder' : 'tt-solid', w: 300, h: 100 });
  }
  for (let i = 0; i < 5; i++) b.place('elecEquip', data ? 'ee-rack' : 'ee-board', st, [bay * BAY + 2600 + i * 800, side.y(-CORRIDOR - 2900)], side.back, 0,
    { mark: `${data ? 'RK' : 'DB'}-${st.index}${side.name}${i + 1}` });
}

/** A duct from a main to a terminal's neck: under the other mains (or, for supply air, at the height of its own main). */
function toTerminal({ b, st, H }: Ctx, main: Main, neck: XYZ, system: string, w: number, h: number, under: boolean) {
  const p = main.at(neck[0]), z = H - MID;
  b.duct(st, under ? [p, [p[0], p[1], z], [neck[0], neck[1], z], neck] : [p, [neck[0], neck[1], p[2]], neck], system, w, h);
}

/** Half a bay's services: h is -1 for the west half of the bay, 1 for the east. */
function room(c: Ctx, kit: Kit, bay: number, h: number) {
  const { b, st, side, H, m } = c, xc = middle(bay), C = H - CEILING;
  const at = (s: number, v: number): XY => [xc + h * s, side.y(v)];
  // supply air: a branch over the diffusers
  const necks = kit.supply.map((v) => b.place('airTerminal', 'at-sd600', st, at(2750, v), 0, C, { flow: kit.air / kit.supply.length })[0]);
  let from: XYZ = m.sa.at(necks[0][0]);
  for (const neck of necks) {
    const over: XYZ = [neck[0], neck[1], H - HIGH];
    b.duct(st, [from, over], 'sys-sa', 250, 200);
    b.duct(st, [over, neck], 'sys-sa', 250, 200);
    from = over;
  }
  toTerminal(c, m.ra, b.place('airTerminal', 'at-rg600', st, at(2300, 1300), 0, C, { flow: Math.round(kit.air * 0.9) })[0], 'sys-ra', 250, 180, true);
  // sprinklers on a branch along the room
  let sp: XYZ = m.pipe.fp.at(xc + h * 1550);
  for (const v of kit.sprinklers) {
    const [head] = b.place('sprinkler', 'sp-pendent', st, at(1550, v), 0, C);
    const over: XYZ = [head[0], head[1], H - LOW];
    b.pipe(st, [sp, over], 'sys-fp', 32, 'pt-steel');
    b.pipe(st, [over, head], 'sys-fp', 25, 'pt-steel');
    sp = over;
  }
  if (kit.ensuite || kit.basin) wetRoom(c, kit, bay, h);
  gases(c, kit, xc, h, sideFace(b, st, side, bay, h).s);
  electrics(c, kit, bay, h);
}

/** A pipe from a main to a connector under it: down, across under the other mains, and down to it. */
export function tap({ b, st, H, m }: Ctx, key: RiserKey, to: XYZ, d: number) {
  const p = m.pipe[key].at(to[0]), r = RISERS.find((q) => q.key === key);
  if (r) b.pipe(st, [p, [p[0], p[1], H - CROSS], [to[0], to[1], H - CROSS], to], r.system, d, r.typeId);
}

/** Half a bay's water closet and basin, against the corridor, draining to the stack between the two halves. */
function wetRoom(c: Ctx, kit: Kit, bay: number, h: number) {
  const { b, st, side, m } = c, xc = middle(bay), C = c.H - CEILING;
  // (each against the duct's panel, a water closet's back being its other side)
  const basin = b.place('plumbFixture', 'pf-basin-duct', st, [xc + h * 1300, side.y(DUCT_FACE + 225)], side.back, 0);
  const wc = kit.ensuite ? b.place('plumbFixture', 'pf-wc-duct', st, [xc + h * 500, side.y(DUCT_FACE + 280)], side.back + Math.PI, 0) : null;
  tap(c, 'dcw', basin[0], 15);
  tap(c, 'dhw', basin[1], 15);
  // (the drain falls 1 in 100 to the stack, between the beams of the storey below)
  const drain = (x: number, z: number): XYZ => [x, side.y(WET), z - POCKET + Math.abs(x - xc) / 100];
  const stack = drain(xc, 0);
  if (wc) {
    tap(c, 'dcw', wc[0], 15);
    b.pipe(st, [basin[2], drain(basin[2][0], 0), drain(wc[1][0], 0)], 'sys-san', 50, 'pt-pvc');
    b.pipe(st, [wc[1], drain(wc[1][0], 0), stack], 'sys-san', 100, 'pt-pvc');
    toTerminal(c, m.ea, b.place('airTerminal', 'at-eg300', st, [xc + h * 950, side.y(1300)], 0, C)[0], 'sys-ea', 200, 150, true);
    for (const s of [500, 1400]) b.place('lightFixture', 'lf-down', st, [xc + h * s, side.y(1700)], 0, C);
  } else b.pipe(st, [basin[2], drain(basin[2][0], 0), stack], 'sys-san', 50, 'pt-pvc');
}

/** Medical gases to the outlets by the beds, on the wall beside the next bay. */
function gases({ b, st, side, H, m }: Ctx, kit: Kit, xc: number, h: number, face: number) {
  if (!kit.gas) return;
  (['o2', 'ma', 'vac'] as const).forEach((key, i) => {
    const x = xc + h * (3260 - i * 70), z = H - CROSS + 40 - i * 40, p = m.pipe[key].at(x), system = `sys-${key}`;
    let from: XYZ = [x, p[1], z];
    b.pipe(st, [p, from], system, 15);
    for (const v of kit.gas ?? []) {
      const [inlet] = b.place('plumbFixture', 'pf-gas', st, [xc + h * (face - 25), side.y(v + i * 180 + h * 20)], (h * Math.PI) / 2, 1500);
      const turn: XYZ = [x, inlet[1], z];
      b.pipe(st, [from, turn], system, 15);
      b.pipe(st, [turn, [inlet[0], inlet[1], z], inlet], system, 15);
      from = turn;
    }
  });
}

/**
 * Lights, outlets, and a conduit for power and one for data from the trays to them: over the trays and the pipes, under
 * the ducts, and down inside the wall; or, where a room is open to the next, down the column between the two.
 */
function electrics({ b, st, side, H, m }: Ctx, kit: Kit, bay: number, h: number) {
  const xc = middle(bay), { s: face, column } = sideFace(b, st, side, bay, h), turn = (h * Math.PI) / 2, z = H - LOW + 63;
  for (const [s, v] of kit.lights) b.place('lightFixture', 'lf-troffer', st, [xc + h * s, side.y(v)], 0, H - CEILING);
  const at = (s: number, v: number): XY => [xc + h * s, side.y(v)];
  const kinds = [{ typeId: 'ef-socket', vs: column ? [130] : kit.sockets, main: m.power }, { typeId: 'ef-data', vs: column ? [-130] : kit.data, main: m.data }];
  const far = (k: { vs: number[] }) => Math.max(...k.vs);
  for (const { typeId, vs, main } of kinds) {
    // (the one that goes further is the one further from the wall, so that the two do not cross)
    // (in the middle of a partition, beside the one of the room behind it)
    const last = far({ vs }), drop = column ? at(face - 13, last) : at(face + 50, last + h * 20);
    const [x] = at(last === Math.max(...kinds.map(far)) ? 2960 : 3050, 0);
    for (const v of vs) b.place('elecFixture', typeId, st, at(face - 20, v), turn, 900);
    b.run('conduit', st, [[x, main.y, z], [x, drop[1], z], [...drop, z], [...drop, column ? 986 : 943]], { typeId: 'cdt-wall', d: 25 });
  }
  if (!column) b.place('elecFixture', 'ef-switch', st, at(face - 20, 700), turn, 1200);
}

/** The corridor's own lights and sprinklers. */
function corridor({ b, st, side, H, m }: Ctx) {
  const C = H - CEILING;
  for (let i = 0; i < b.of.bays * 2; i++) {
    const x = 1800 + i * 3600;
    b.place('lightFixture', 'lf-linear', st, [x + 900, side.y(-CORRIDOR / 2)], 0, C);
    const [head] = b.place('sprinkler', 'sp-pendent', st, [x - 700, side.y(-350)], 0, C);
    b.pipe(st, [m.pipe.fp.at(x - 700), head], 'sys-fp', 25, 'pt-steel');
  }
}

/** A room of the core: fan coil units over it, on the chilled water of the corridor. */
function coreRoom({ b, st, side, H, m }: Ctx, bay: number, units: number) {
  const C = H - CEILING, w = (d: number) => side.y(-CORRIDOR - d);
  for (let i = 0; i < units; i++) {
    const x = bay * BAY + (units > 1 ? 1900 : 4600) + i * 3500;
    // (turned so that its pipes are toward the corridor)
    const rot = side.back, face = side.sign;
    const [sa, ra, cws, cwr] = b.place('mechEquip', 'me-fcu', st, [x, w(1700)], rot, C + 200, { mark: `FCU-${st.index}${side.name}${bay}${i + 1}` });
    const [sn] = b.place('airTerminal', 'at-sd600', st, [x + face * 1200, w(1700)], 0, C, { flow: 300 });
    b.duct(st, [sa, [sn[0], sn[1], sa[2]], sn], 'sys-sa', 250, 200);
    const [rn] = b.place('airTerminal', 'at-rg600', st, [x - face * 1200, w(1700)], 0, C, { flow: 300 });
    b.duct(st, [ra, [rn[0], rn[1], ra[2]], rn], 'sys-ra', 300, 200);
    for (const [key, to, system] of [['chws', cws, 'sys-hws'], ['chwr', cwr, 'sys-hwr']] as const) {
      const p = m.pipe[key].at(to[0]), y = to[1] + face * 250;
      b.pipe(st, [p, [to[0], p[1], H - CROSS], [to[0], y, H - CROSS], [to[0], y, to[2]], to], system, 20, 'pt-steel');
    }
  }
  for (let i = 0; i < 4; i++) b.place('lightFixture', 'lf-troffer', st, [bay * BAY + 1200 + i * 1600, w(2800)], 0, C);
  for (const dx of [700, 5900]) {
    const x = bay * BAY + dx, [head] = b.place('sprinkler', 'sp-pendent', st, [x, w(700)], 0, C);
    b.pipe(st, [m.pipe.fp.at(x), [x, m.pipe.fp.y, H - CROSS], [x, head[1], H - CROSS], head], 'sys-fp', 25, 'pt-steel');
  }
}

/** Two rooms of water closets and basins, back to back with the other side's, on a stack by the middle wall. */
function toilets(c: Ctx, bay: number) {
  const { b, st, side, H, m } = c, C = H - CEILING, x0 = bay * BAY, back = side.back;
  const y = (d: number) => side.y(-CORRIDOR - CORE + d); // (from the middle wall)
  const xs = TOILETS.map((d) => x0 + d), xc = x0 + BAY / 2;
  const drain = (x: number): XYZ => [x, y(WET), -POCKET + Math.abs(x - xc) / 100];
  const wet = m.pipe.dcw.at(xc + 250), feed: XYZ = [wet[0], y(WET), H - CROSS];
  b.pipe(st, [wet, [wet[0], wet[1], H - CROSS], feed], 'sys-dcw', 32);
  b.pipe(st, [drain(xc), [xc, y(TOILET_STACK), drain(xc)[2]]], 'sys-san', 100, 'pt-pvc');
  for (const half of [xs.slice(0, 3).reverse(), xs.slice(3)]) {
    let from = feed, low = drain(xc);
    for (const x of half) {
      const [cold, san] = b.place('plumbFixture', 'pf-wc-duct', st, [x, y(DUCT_FACE + 280)], back + Math.PI, 0);
      const over: XYZ = [x, cold[1], H - CROSS];
      b.pipe(st, [from, over], 'sys-dcw', 25);
      b.pipe(st, [over, cold], 'sys-dcw', 15);
      b.pipe(st, [low, drain(x)], 'sys-san', 100, 'pt-pvc');
      b.pipe(st, [drain(x), san], 'sys-san', 100, 'pt-pvc');
      from = over; low = drain(x);
    }
    const mid = half[1];
    const [neck] = b.place('airTerminal', 'at-eg300', st, [mid, y(1800)], 0, C, { flow: 90 });
    b.duct(st, [m.ea.at(mid), [mid, neck[1], H - HIGH], neck], 'sys-ea', 200, 150);
    for (const x of half) b.place('lightFixture', 'lf-down', st, [x, y(1300)], 0, C);
  }
}
