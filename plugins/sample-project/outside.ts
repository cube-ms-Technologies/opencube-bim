// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The office's outside, and what furnishes it: the white frame round the balcony of its upper floor with a screen of
// timber fins, the glass beside the entrance, the green roof and its solar panels, the ground and the way in; and desks.
import { CORNICE, GROUND } from './finishes.js';
import type { PluginApi } from '../../src/plugin-api/declared.js';
import type { DraftOf } from '../../src/plugin/model.js';

type SampleContext = Parameters<Parameters<PluginApi['sample']['contribute']>[0]>[0];
type XY = [x: number, y: number];
const box = (x0: number, y0: number, x1: number, y1: number): XY[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];

/** The balcony goes from the wall's face (y) out to its front. */
const FACE = -400, FRONT = -1900;

export function sampleOutside({ doc, storeys }: SampleContext) {
  const [L1] = storeys, [, L2, roof] = doc.levels();
  const add = (el: DraftOf<'elements'>): string => doc.addEl(el).id;
  const wall = (typeId: string, a: XY, b: XY, baseOffset: number, height: number) => add({ cat: 'wall', typeId, a, b, baseLevel: L2.id, baseOffset, topLevel: null, height,
    loc: 'center', roomBounding: false });
  const slab = (typeId: string, levelId: string, offset: number, boundary: XY[], more = {}) => add({ cat: 'floor', typeId, levelId, offset, boundary, ...more });

  doc.run('Balcony', () => {
    const height = Number(roof.elevation) - Number(L2.elevation), BOTTOM = -350;
    for (const x of [-275, 18275]) wall('wt-frame', [x, FACE], [x, FRONT], BOTTOM, height + CORNICE - BOTTOM);
    slab('ft-balcony', L2.id, -30, box(-150, FRONT, 18150, FACE), { structural: true });
    slab('ft-canopy', roof.id, CORNICE, box(-150, FRONT, 18150, FACE));
    add({ cat: 'railing', typeId: 'rl-glass', levelId: L2.id, offset: -30, path: [[-140, FRONT + 60], [18140, FRONT + 60]] });
    for (let x = 12300; x <= 17900; x += 400) wall('wt-batten', [x, FRONT + 150], [x, FRONT + 400], -30, height + CORNICE - 250 + 30);
  });
  doc.run('Entrance', () => {
    const south = doc.byCat('wall').find((w) => w.baseLevel === L1.id && w.typeId === 'wt-brickslip' && w.a?.[1] === 0 && w.b?.[1] === 0);
    if (south) for (const t of [7350, 10650]) add({ cat: 'window', typeId: 'wn-side1200', hostId: south.id, t, sill: 0 });
  });
  doc.run('Roof', () => {
    slab('ft-sedum', roof.id, 170, box(700, 700, 11300, 11300));
    for (let y = 1200; y < 11000; y += 2400) add({ cat: 'roof', typeId: 'rt-solar', levelId: roof.id, baseOffset: 250, boundary: box(12400, y, 17300, y + 1500), slopes: [15, null, null, null] });
  });
  doc.run('Grounds', () => {
    slab('ft-ground', L1.id, GROUND, box(-4600, -7800, 22600, 14800), { holes: [box(-240, -240, 18240, 12240)] });
    slab('ft-paving', L1.id, -20, [[-400, -240], [-400, -2300], [4800, -2300], [4800, -4400], [7500, -4400], [7500, -7800], [10500, -7800], [10500, -4400], [13200, -4400], [13200, -2300],
      [18400, -2300], [18400, -240]]);
  });
  doc.run('Furniture', () => {
    // desks upstairs, in pairs with a chair each side, and a table to meet at
    const put = (typeId: string, x: number, y: number, rot = 0) => { add({ cat: 'furniture', typeId, p: [x, y], rot, levelId: L2.id, offset: 0 }); };
    for (const x of [1800, 4200, 7800, 10200]) { put('fu-table', x, 3000); put('fu-chair', x, 2200); put('fu-chair', x, 3800, Math.PI); }
    put('fu-table', 15000, 10000);
    for (const x of [14500, 15500]) { put('fu-chair', x, 9200); put('fu-chair', x, 10800, Math.PI); }
    put('fu-sofa', 15000, 3000);
  });
}
