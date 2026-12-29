// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The drawings: the rooms, the 3D views (the whole building, its structure, its entrance hall, its services, a storey's
// and its plant, and the building cut open), the services plans, two sections, and the schedules.
import { CATS, planView, scheduleView, sectionView, setOpeningView, view3d } from '../../src/plugin/model.js';
import { viewKinds } from '../../src/plugin/views.js';
import { BAY, CORE, CORRIDOR, DEPTH, SIDES } from './frame.js';
import { kitOf, middle } from './building.js';
import { CORE_NAMES } from './programme.js';
import { leaveOut } from '../families-runtime/public.js';
import { hallOf } from './hall.js';
import { SITE } from './site.js';
import type { ElementRec, ViewRec } from '../../src/plugin/model.js';
import type { Kind } from './programme.js';
import type { Builder, Side, Storey } from './frame.js';

const ARCHITECTURE = ['wall', 'window', 'door', 'floor', 'ceiling', 'roof', 'furniture', 'stair', 'railing', 'room'];
const OUTSIDE = ['modeltext', 'ramp', 'parking', 'inplace'];
const AIR = ['duct', 'airTerminal', 'mechEquip'], WATER = ['pipe', 'plumbFixture', 'sprinkler'];
const ELECTRICAL = ['cableTray', 'conduit', 'lightFixture', 'elecFixture', 'elecEquip'];
const hide = (...cats: string[]): ViewRec['vg'] => Object.fromEntries(cats.map((c) => [c, { visible: false }]));

type P3 = [x: number, y: number, z: number];
/** A camera (metres): what it looks at, from which way, and half the height it shows. */
const camera = (target: P3, from: P3, size: number) => ({ target, pos: target.map((c, i) => c + from[i] * 90), size });

/** A camera that takes in a box, given by two corners of it (millimetres), from a way. */
function around([lo, hi]: [lo: P3, hi: P3], from: P3) {
  const n = Math.hypot(...from), [fx, fy, fz] = from.map((c) => c / n), h = Math.hypot(fx, fy);
  // (what is to the right of the picture, and what is up in it)
  const right = [-fy / h, fx / h, 0], up = [(-fz * fx) / h, (-fz * fy) / h, h];
  const mid = lo.map((c, i) => (c + hi[i]) / 2000) as P3, half = lo.map((c, i) => (hi[i] - c) / 2000);
  const reach = (axis: number[]) => axis.reduce((sum, c, i) => sum + Math.abs(c) * half[i], 0);
  return camera(mid, from, Math.max(reach(up), reach(right) / 1.6) * 1.04);
}

export function drawings(b: Builder, storeys: Storey[]) {
  const { doc, length } = b;
  doc.run('Rooms', () => { for (const st of storeys) if (st.next) rooms(b, st); });
  doc.run('Views', () => {
    const roof = storeys[storeys.length - 1], shown = storeys.find((s) => s.index === b.of.shown) ?? storeys[0], cellar = b.of.basement ? storeys[0] : null;
    const elev = (st: Storey) => Number(st.level.elevation), low = elev(storeys[0]), top = elev(roof);
    const view = (name: string, extra: object) => doc.add('views', { ...view3d(doc, name), ...extra });
    /** What a view is cut to: from one height to another, from y0 to the north front. */
    const cut = (z0: number, z1: number, y0 = -2000) => ({ min: [-2000, y0, z0], max: [length + 2000, DEPTH + 2000, z1] });
    // (the cameras: at the middle of the building, metres, and as far as takes in its length)
    const mid = length / 2000, size = 1 + (length * 0.28 + (top - low) * 0.3) / 1000;
    const all = [...doc.elements()], ids = (test: (el: ElementRec) => boolean) => all.filter(test).map((el) => el.id);
    const [EAST, HIGH] = [(b.of.bays - 1.4) * BAY, top + (b.of.helipad ? 8000 : 5000)];
    // the whole building, as it stands: what is under the ground's own block (the hospital's piles) is left out
    const piles = ids((el) => el.typeId === 'sc-pile600');
    const whole = view('Building', { vg: hide('room'), hidden: piles,
      cam: around([[-SITE.past, SITE.south, low - 1500], [length + SITE.past, SITE.north, top + 2500]], [0.75, -1, 0.45]) });
    for (const v of [...doc.c.views.values()]) if (v.kind === '3d') doc.patch('views', v.id, { hidden: piles });
    // (concrete and steel alone, with the slabs to be seen through)
    const structural = (el: ElementRec) => (el.cat === 'wall' ? /^wt-rcc/.test(String(el.typeId)) : !!el.structural);
    view('Structure', {
      vg: { ...hide('window', 'door', 'ceiling', 'furniture', 'railing', 'room', ...OUTSIDE, ...AIR, ...WATER, ...ELECTRICAL),
        floor: { transparency: 70 }, roof: { visible: false } },
      hidden: ids((el) => ((el.cat === 'wall' || el.cat === 'floor') && !structural(el)) || (el.cat === 'stair' && Number(el.baseOffset) < 0)),
      cam: camera([mid, 9, (low + top) / 2000], [0.75, -0.95, 0.5], size * 1.15),
    });
    const { x0, x1, xc } = hallOf(b), ground = storeys.find((s) => s.index === 1) ?? storeys[0], g = elev(ground);
    view('Entrance Hall', { vg: hide('room'), sectionBox: { min: [x0 - 2500, -15600, g - 500], max: [x1 + 2500, 3000, g + 11500] },
      cam: camera([xc / 1000, -6, g / 1000 + 4], [-0.45, -1, 0.3], (x1 - x0) / 2000 + 1.5) });
    if (b.of.helipad) view('Helipad', { vg: hide('room'), sectionBox: cut(top - 300, HIGH, -4000),
      cam: camera([b.of.helipad * BAY / 1000, 7, top / 1000 + 3], [0.7, -0.95, 0.4], 9) });
    // (the services with the columns of the building's own frame)
    const steel = ids((el) => el.cat === 'column' && el.typeId !== 'sc-600x600');
    view('Services', {
      vg: hide(...ARCHITECTURE, ...OUTSIDE, 'beam', 'footing', 'elecFixture'), hidden: steel,
      cam: camera([mid, 13.5, (low + top) / 2000 - 0.8], [0.75, -0.95, 0.5], size),
    });
    view(`Services - ${shown.level.name.split(' - ')[0]}`, {
      vg: hide('ceiling', 'floor', 'furniture', 'beam', 'room'), sectionBox: cut(elev(shown) - 500, elev(shown) + 3900),
      cam: camera([20, 9, elev(shown) / 1000 + 4], [0.7, -0.9, 0.9], 9),
    });
    // (cut at its east end: its fronts, its frame and its services in one picture)
    view('Cutaway', { hidden: piles, sectionBox: { min: [-SITE.past - 500, SITE.south - 500, low - 1500], max: [EAST, SITE.north + 500, HIGH] },
      cam: around([[-SITE.past, SITE.south, low - 1500], [EAST, SITE.north, top + 2500]], [0.95, -0.85, 0.5]) });
    if (cellar) view('Plant - Basement', { vg: hide('floor', 'beam', 'lightFixture'), sectionBox: cut(low - 100, elev(storeys[1]) - 100),
      cam: camera([20, 14, -3], [-0.6, 0.9, 0.9], 13) });
    view('Plant - Roof', { sectionBox: cut(top - 300, top + 6000), cam: camera([mid, 14, top / 1000 + 1], [-0.8, -0.9, 0.9], 3 + length / 5500) });
    setOpeningView(doc, whole.id);
    for (const st of storeys) {
      // (a plan of services looks up to the slab above, and shows the building in grey)
      const plan = (what: string, ...others: string[]) => {
        const v = planView(doc, st.level.id, 'floor', `${st.level.name} - ${what}`);
        const grey = Object.fromEntries(['wall', 'door', 'window', 'column', 'stair', 'railing'].map((c) => [c, { halftone: true }]));
        doc.add('views', { ...v, discipline: what, range: { top: (st.height || 5000) - 200, cut: 1200, bottom: 0, depth: 0 },
          vg: { ...grey, ...hide(...others, 'furniture', 'room', 'beam') } });
      };
      plan('Mechanical', ...WATER, ...ELECTRICAL);
      plan('Plumbing', ...AIR, ...ELECTRICAL);
      if (st.next) plan('Electrical', ...AIR, ...WATER); // (the roof has none of its own)
    }
    if (viewKinds.has('section')) {
      const across = middle(b.of.bays - 2) - 1500; // (through the rooms, beside the walls between them)
      doc.add('views', sectionView(doc, [across, -3000], [across, DEPTH + 3000], 'Section 1', { depth: 9000 }));
      doc.add('views', sectionView(doc, [-3000, 18450], [length + 3000, 18450], 'Section 2', { depth: 9000 }));
    }
    // (the trees are for the 3D views: in a plan or a section they would stand in front of the building)
    leaveOut(doc, ids((el) => el.cat === 'inplace'));
    if (viewKinds.has('schedule')) {
      for (const [cat, name] of [['wall', 'Walls'], ['column', 'Columns'], ['beam', 'Beams'], ['footing', 'Foundations'],
        ['mechEquip', 'Mechanical Equipment'], ['airTerminal', 'Air Terminals'], ['duct', 'Ducts'], ['pipe', 'Pipes'],
        ['lightFixture', 'Light Fixtures'], ['elecEquip', 'Electrical Equipment']]) {
        doc.add('views', scheduleView(doc, cat, `${name} Schedule`));
      }
    }
  });
}

/** A room in each space, named for what it is and numbered by storey. */
function rooms(b: Builder, st: Storey) {
  const { doc, of, length } = b;
  let n = 0;
  const plan = [...doc.c.views.values()].find((v) => v.kind === 'plan' && v.sub === 'floor' && v.levelId === st.level.id);
  const add = (x: number, y: number, name: string) => {
    n++;
    const number = st.index ? `${st.index * 100 + n}` : `B${String(n).padStart(2, '0')}`;
    const hostId = doc.addEl({ cat: 'room', levelId: st.level.id, p: [x, y], name, number }).id;
    if (plan && CATS.tag) doc.addEl({ cat: 'tag', viewId: plan.id, hostId, off: [0, 0] });
  };
  if (!st.index) { for (const side of SIDES) add(length / 2 + 1000, side.y(3000), side.name === 'N' ? 'Plant Room' : 'Water and Gas Plant'); }
  else for (const side of SIDES) frontRooms(add, side, of.floors[st.index - 1][side.name]);
  if (st.index === 1) add(hallOf(b).x0 + 1200, -2000, 'Entrance Hall');
  for (const side of SIDES) {
    of.core[side.name].forEach((kind, bay) => {
      const y = side.y(-CORRIDOR - CORE / 2 + 300), places: { [k: string]: number[] } = { toilets: [1800, 5400], lifts: [1200, 3600, 6000], lift: [1200] };
      const at = places[kind] ?? [BAY / 2];
      for (const dx of at) add(bay * BAY + dx, y, CORE_NAMES[kind]);
      if (kind === 'lift') add(bay * BAY + 4800, y, CORE_NAMES.store);
    });
  }
}

function frontRooms(add: (x: number, y: number, name: string) => void, side: Side, kinds: Kind[]) {
  add((kinds.length * BAY) / 2, side.y(-CORRIDOR / 2), 'Corridor');
  for (let bay = 0; bay < kinds.length; bay++) {
    const kit = kitOf(kinds[bay]), x = middle(bay);
    if (kit.open) continue; // (part of the corridor's space: nothing closes it off)
    if (kit.whole) { add(x, side.y(3600), kit.name); continue; }
    for (const h of [-1, 1]) {
      add(x + h * 1800, side.y(4500), kit.name);
      if (kit.ensuite) add(x + h * 900, side.y(1300), 'Bathroom');
    }
  }
}
