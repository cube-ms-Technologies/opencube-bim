// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The drawings: the rooms, the 3D views (the services alone, a storey's, the building cut open, the
// plant), the services plans, two sections, and the schedules.
import { CATS, planView, scheduleView, sectionView, setOpeningView, view3d } from '../../src/plugin/model.js';
import { viewKinds } from '../../src/plugin/views.js';
import { BAY, CORE, CORRIDOR, DEPTH, SIDES } from './frame.js';
import { kitOf, middle } from './building.js';
import { CORE_NAMES } from './programme.js';
import type { ViewRec } from '../../src/plugin/model.js';
import type { Kind } from './programme.js';
import type { Builder, Side, Storey } from './frame.js';

const ARCHITECTURE = ['wall', 'window', 'door', 'floor', 'ceiling', 'roof', 'furniture', 'stair', 'railing', 'room'];
const AIR = ['duct', 'airTerminal', 'mechEquip'], WATER = ['pipe', 'plumbFixture', 'sprinkler'];
const ELECTRICAL = ['cableTray', 'conduit', 'lightFixture', 'elecFixture', 'elecEquip'];
const hide = (...cats: string[]): ViewRec['vg'] => Object.fromEntries(cats.map((c) => [c, { visible: false }]));

type P3 = [x: number, y: number, z: number];
/** A camera (metres): what it looks at, from which way, and half the height it shows. */
const camera = (target: P3, from: P3, size: number) => ({ target, pos: target.map((c, i) => c + from[i] * 90), size });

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
    const services = view('Services', {
      vg: hide(...ARCHITECTURE, 'beam', 'footing', 'elecFixture'), cam: camera([mid, 13.5, (low + top) / 2000 - 0.8], [0.75, -0.95, 0.5], size),
    });
    view(`Services - ${shown.level.name.split(' - ')[0]}`, {
      vg: hide('ceiling', 'floor', 'furniture', 'beam', 'room'), sectionBox: cut(elev(shown) - 500, elev(shown) + 3900),
      cam: camera([20, 9, elev(shown) / 1000 + 4], [0.7, -0.9, 0.9], 9),
    });
    view('Cutaway', { sectionBox: cut(low - 1000, top + 5000, 5000), cam: camera([mid, 13, (low + top) / 2000 + 1], [0.45, -1, 0.35], size * 0.8) });
    if (cellar) view('Plant - Basement', { vg: hide('floor', 'beam', 'lightFixture'), sectionBox: cut(low - 100, elev(storeys[1]) - 100),
      cam: camera([20, 14, -3], [-0.6, 0.9, 0.9], 13) });
    view('Plant - Roof', { sectionBox: cut(top - 300, top + 6000), cam: camera([mid, 14, top / 1000 + 1], [-0.8, -0.9, 0.9], 3 + length / 5500) });
    setOpeningView(doc, services.id);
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
    if (viewKinds.has('schedule')) {
      for (const [cat, name] of [['mechEquip', 'Mechanical Equipment'], ['airTerminal', 'Air Terminals'], ['duct', 'Ducts'], ['pipe', 'Pipes'],
        ['lightFixture', 'Light Fixtures'], ['elecEquip', 'Electrical Equipment']]) {
        doc.add('views', scheduleView(doc, cat, `${name} Schedule`));
      }
    }
  });
}

/** A room in each space, named for what it is and numbered by storey. */
function rooms({ doc, of, length }: Builder, st: Storey) {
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
