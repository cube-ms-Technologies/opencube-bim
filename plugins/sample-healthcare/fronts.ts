// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The fronts: clad walls with a wide window to each half bay under fins and sunshades, glazing where a waiting area is,
// glazed stair towers in the ends, balconies to some wards, the doors to the entrance hall, the basement's retaining
// walls, and the parapet.
import { BAY, COLUMN, CORE, CORRIDOR, DEPTH, NORTH, ROOM, SIDES, SOUTH } from './frame.js';
import { kitOf, roomsOf } from './building.js';
import { hallBays, inHall } from './hall.js';
import type { Builder, Side, Storey, XY } from './frame.js';

/** How far the cladding's face is from the grid line, and how far the fins and the sunshades reach. */
const FACE = 340, FIN = 950, SHADE = 850;
/** A balcony's depth. */
const BALCONY = 1950;
type Wall = (typeId: string, p: XY, q: XY, extra?: object) => string;

/** Whether the rooms of a bay have a balcony. */
const hasBalcony = (b: Builder, st: Storey, side: Side, bay: number) => side === SOUTH
  && !!b.of.balconies?.some((x) => x.storey === st.index && x.bays.includes(bay));
/** What a bay is clad in. */
const skin = (b: Builder, st: Storey, side: Side, bay: number) => {
  const [from, to] = hallBays(b);
  return st.index === 1 ? 'wt-stone' : side === SOUTH && bay >= from && bay < to ? 'wt-panel' : 'wt-terracotta';
};

export function envelope(b: Builder, storeys: Storey[]) {
  const LENGTH = b.length, corners: XY[] = [[0, DEPTH], [LENGTH, DEPTH], [LENGTH, 0], [0, 0]]; // (clockwise: the outside is outside)
  for (const st of storeys) {
    const wall: Wall = (typeId, p, q, extra = {}) => b.add({
      cat: 'wall', typeId, a: p, b: q, baseLevel: st.level.id, baseOffset: 0, topLevel: st.next?.id ?? null,
      ...(st.next ? { topOffset: 0 } : { height: 1100 }), loc: 'coreCenter', roomBounding: true, ...extra,
    });
    if (!st.next || !st.index) {
      for (let i = 0; i < 4; i++) wall(st.index ? 'wt-panel' : 'wt-rcc300', corners[i], corners[(i + 1) % 4]);
      // (the parapet's coping)
      const ring = (d: number): XY[] => [[-d, -d], [LENGTH + d, -d], [LENGTH + d, DEPTH + d], [-d, DEPTH + d]];
      if (st.index) b.add({ cat: 'floor', typeId: 'ft-coping', levelId: st.level.id, offset: 1140, boundary: ring(FACE + 15), holes: [ring(-130)] });
      continue;
    }
    if (st.index === 1) plinth(b, wall);
    ends(b, st, wall);
    for (const side of SIDES) {
      front(b, st, side, wall);
      balconies(b, st, side, wall);
    }
  }
  for (const side of SIDES) fins(b, storeys, side);
  soffits(b, storeys);
}

/** The underside of the cladding, where there is glass under it (which stands back on the grid line), closed with a panel. */
function soffits(b: Builder, storeys: Storey[]) {
  const [OUT, IN] = [335, 150], bays = [...Array(b.of.bays).keys()];
  const panel = (st: Storey, x0: number, y0: number, x1: number, y1: number) => b.add({ cat: 'floor', typeId: 'ft-soffit', levelId: st.level.id, offset: 0,
    boundary: [[Math.min(x0, x1), Math.min(y0, y1)], [Math.max(x0, x1), Math.min(y0, y1)],
      [Math.max(x0, x1), Math.max(y0, y1)], [Math.min(x0, x1), Math.max(y0, y1)]] });
  storeys.forEach((st, i) => {
    if (st.index < 2) return;
    const below = storeys[i - 1];
    for (const side of SIDES) for (const bay of bays) {
      const glass = (s: Storey) => !!s.next && (!!kitOf(roomsOf(b, s, side)[bay]).open || (side === SOUTH && inHall(b, s, bay)));
      if (glass(below) && !glass(st)) panel(st, bay * BAY, side.y(ROOM + OUT), (bay + 1) * BAY, side.y(ROOM + IN));
    }
    if (!st.next) for (const [x, side, out] of [[b.length, SOUTH, 1], [0, NORTH, -1]] as const) {
      panel(st, x + out * OUT, side.y(-CORRIDOR), x + out * IN, side.y(-CORRIDOR - CORE));
    }
  });
}

/** The plinth under the cladding of the ground floor, down into the ground; but for the front the entrance hall is on. */
function plinth(b: Builder, wall: Wall) {
  const D = 240, [w, e, s, n] = [-D, b.length + D, -D, DEPTH + D], [from, to] = hallBays(b);
  const course = (p: XY, q: XY) => wall('wt-base', p, q, { baseOffset: -650, topLevel: null, topOffset: 0, height: 650, loc: 'center', roomBounding: false });
  for (const [p, q] of [[[to * BAY, s], [e, s]], [[e, s], [e, n]], [[e, n], [w, n]], [[w, n], [w, s]], [[w, s], [from * BAY, s]]] as [XY, XY][]) course(q, p);
}

/** The ends: glass to the stair beside each, and a window to each corridor, or on the ground floor a way in. */
function ends(b: Builder, st: Storey, wall: Wall) {
  const LENGTH = b.length, [inner, outer] = [CORRIDOR, CORRIDOR + CORE];
  for (const [x, side] of [[LENGTH, SOUTH], [0, NORTH]] as const) {
    // (each goes clockwise, so the north side's stair is on the way up and the south side's on the way down)
    const ys = [side === SOUTH ? DEPTH : 0, side.y(-outer), side.y(-inner), side === SOUTH ? 0 : DEPTH], dir = Math.sign(ys[3] - ys[0]);
    for (let i = 0; i < 3; i++) {
      // (the glass stops at the face of the column in the middle)
      const at = (y: number) => (i === 1 && Math.abs(y - DEPTH / 2) < 1 ? y + side.sign * COLUMN : y);
      const id = wall(i === 1 ? 'wt-tower' : st.index === 1 ? 'wt-stone' : 'wt-panel', [x, at(ys[i])], [x, at(ys[i + 1])], i === 1 ? { loc: 'center' } : {});
      if (i === 1) continue;
      const t = ((i ? side : side === SOUTH ? NORTH : SOUTH).y(-CORRIDOR / 2) - ys[i]) * dir;
      b.add(st.index === 1 ? { cat: 'door', typeId: 'dt-df1200', hostId: id, t, sill: 0 } : { cat: 'window', typeId: 'wn-sl1800', hostId: id, t, sill: 750 });
    }
  }
}

/** A front of a storey, in stretches of one kind. */
function front(b: Builder, st: Storey, side: Side, wall: Wall) {
  const y = side.y(ROOM), rooms = roomsOf(b, st, side), bays = b.of.bays;
  const kind = (i: number) => (side === SOUTH && inHall(b, st,
    i) ? 'hall' : kitOf(rooms[i]).open ? 'wt-hall' : `${skin(b, st, side, i)}${hasBalcony(b, st, side, i) ? '+' : ''}`);
  const line = (from: number, to: number): [XY, XY] => (side.sign > 0 ? [[from, y], [to, y]] : [[to, y], [from, y]]);
  for (let i = 0, j = 0; i < bays; i = j) {
    while (j < bays && kind(j) === kind(i)) j++;
    if (kind(i) === 'hall') { for (let k = i; k < j; k++) hallDoors(b, k * BAY, line, wall); continue; }
    // (glazing goes from column to column)
    if (kitOf(rooms[i]).open) { for (let k = i; k < j; k++) wall('wt-hall', ...line(k * BAY + COLUMN, (k + 1) * BAY - COLUMN), { loc: 'center' }); continue; }
    const id = wall(kind(i).replace('+', ''), ...line(i * BAY, j * BAY));
    for (let k = 0; k < (j - i) * 2; k++) {
      const t = 1800 + k * 3600, bay = Math.floor((side.sign > 0 ? i * 2 + k : j * 2 - 1 - k) / 2);
      const way = kind(i).endsWith('+') || (side === SOUTH && st.index === 1 && !!b.of.ambulances && bay === b.of.ambulances[0] + 1);
      b.add(way ? { cat: 'door', typeId: 'dt-sl2400', hostId: id, t, sill: 0 } : { cat: 'window', typeId: 'wn-pair2400', hostId: id, t, sill: 600 });
    }
    if (hasBalcony(b, st, side, i)) continue;
    // (the sunshade over this stretch's windows)
    const [y0, y1] = [side.y(ROOM + FACE), side.y(ROOM + SHADE)];
    b.add({ cat: 'floor', typeId: 'ft-shade', levelId: st.level.id, offset: 2540, boundary: [[i * BAY, y0], [j * BAY, y0], [j * BAY, y1], [i * BAY, y1]] });
  }
}

/** Between the entrance hall and the waiting area of a bay: glass, and a sliding door in a portal in the middle. */
function hallDoors(b: Builder, x: number, line: (from: number, to: number) => [XY, XY], wall: Wall) {
  const [w, e] = [x + 2100, x + BAY - 2100], center = { loc: 'center' };
  wall('wt-store', ...line(x + COLUMN, w), center);
  b.add({ cat: 'door', typeId: 'dt-sl2400', hostId: wall('wt-portal', ...line(w, e), center), t: (e - w) / 2, sill: 0 });
  wall('wt-store', ...line(e, x + BAY - COLUMN), center);
}

/** The balconies of a storey: a slab on brackets from the columns, a glass railing, and a screen between two. */
function balconies(b: Builder, st: Storey, side: Side, wall: Wall) {
  const bays = [...Array(b.of.bays).keys()].filter((i) => hasBalcony(b, st, side, i));
  if (!bays.length) return;
  const x0 = bays[0] * BAY, x1 = (bays[bays.length - 1] + 1) * BAY, at = (d: number) => side.y(ROOM + d);
  b.add({ cat: 'floor', typeId: 'ft-tile', levelId: st.level.id, offset: 0, structural: true,
    boundary: [[x0, at(150)], [x1, at(150)], [x1, at(BALCONY)], [x0, at(BALCONY)]] });
  b.add({ cat: 'railing', typeId: 'rl-glass', levelId: st.level.id, offset: 0,
    path: [[x0 + 60, at(FACE)], [x0 + 60, at(BALCONY - 60)], [x1 - 60, at(BALCONY - 60)], [x1 - 60, at(FACE)]] });
  for (let x = x0; x <= x1; x += BAY) {
    b.add({ cat: 'beam', typeId: 'bm-300x450', a: [x, at(0)], b: [x, at(BALCONY - 100)], levelId: st.level.id, offA: -200, offB: -200, usage: 'girder' });
    if (x > x0 && x < x1) wall('wt-fin', [x, at(FACE)], [x, at(BALCONY - 150)], { loc: 'center', roomBounding: false, topOffset: -200 });
  }
}

/** Fins between the windows, from over the ground floor, or over the entrance hall, to the parapet. */
function fins(b: Builder, storeys: Storey[], side: Side) {
  const roof = storeys[storeys.length - 1], over = storeys.filter((s) => s.index > 1 && s.next);
  for (let k = 0; k <= b.of.bays * 2; k++) {
    // (a fin stands beside two half bays, and starts over whatever is in front of either)
    const beside = [k - 1, k].filter((h) => h >= 0 && h < b.of.bays * 2).map((h) => Math.floor(h / 2));
    const from = over.findIndex((_, i) => over.slice(i).every((st) => beside.every((bay) => !(side === SOUTH && inHall(b, st, bay))
      && !hasBalcony(b, st, side, bay) && !kitOf(roomsOf(b, st, side)[bay]).open)));
    if (from < 0) continue;
    const x = Math.min(Math.max((k * BAY) / 2, 40), b.length - 40);
    b.add({ cat: 'wall', typeId: 'wt-fin', a: [x, side.y(ROOM + FACE)], b: [x, side.y(ROOM + FIN)], baseLevel: over[from].level.id, baseOffset: 0,
      topLevel: roof.level.id, topOffset: 1100, loc: 'center', roomBounding: false });
  }
}
