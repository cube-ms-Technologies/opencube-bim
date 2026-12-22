// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Electrical's part of the sample project's fit-out (sample.contribute in src/kernel/api.js).
import { ensureMEP } from '../mep-core/public.js';
import { sampleRun } from '../mep-core/sample.js';
                                                                           
                                                                  

export function sampleElectrical({ doc, storeys }                                        ) {
  const [L1] = storeys;
  const add = (el              ) => doc.addEl(el).id;
  const run = sampleRun(doc, L1.id);
  doc.run('Electrical fit-out', () => {
    ensureMEP(doc);
    // electrical: a ladder tray, troffers in the office, downlights in the lobby, sockets, a board
    run('cableTray', [[3500, 11200, 3050], [11500, 11200, 3050], [11500, 7000, 3050]], { typeId: 'tt-ladder', w: 300, h: 100 });
    for (const p of [[9000, 3000], [9000, 6500], [9000, 9500]]) add({ cat: 'lightFixture', typeId: 'lf-troffer', levelId: L1.id, p, rot: 0, offset: 2700 });
    for (const p of [[1500, 1500], [4500, 1500], [1500, 4500], [4500, 4500]]) add({ cat: 'lightFixture', typeId: 'lf-down', levelId: L1.id, p, rot: 0, offset: 2700 });
    for (const [t, x] of [['ef-socket', 7500], ['ef-data', 9000], ['ef-socket', 10500]]                      ) add({ cat: 'elecFixture', typeId: t, levelId: L1.id, p: [x, 135], rot: 0, offset: 300 });
    add({ cat: 'elecEquip', typeId: 'ee-panel', levelId: L1.id, p: [11855, 9000], rot: Math.PI / 2, offset: 1200, mark: 'DB-1' });
  });
}
