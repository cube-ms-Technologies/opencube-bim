// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Electrical's part of the sample project's fit-out (sample.contribute in src/kernel/api.js).
import { ensureMEP } from '../mep-core/public.js';
import { sampleRun } from '../mep-core/sample.js';
import type { Doc, ElementRecord } from '../../src/plugin-api/declared.js';
import type { ElementDraft } from '../../src/plugin-api/index.js';

export function sampleElectrical({ doc, storeys }: { doc: Doc; storeys: ElementRecord[] }) {
  const [L1] = storeys;
  const add = (el: ElementDraft) => doc.addEl(el).id;
  const run = sampleRun(doc, L1.id);
  doc.run('Electrical fit-out', () => {
    ensureMEP(doc);
    // electrical: a ladder tray over the lobby's ceiling to its board, and from the tray's end a conduit down inside the wall behind it;
    // troffers in the lobby, downlights in the office, outlets on the lobby's walls
    run('cableTray', [[6000, 11200, 3050], [11500, 11200, 3050], [11500, 9000, 3050]], { typeId: 'tt-ladder', w: 300, h: 100 });
    run('conduit', [[11500, 9000, 3113], [12000, 9000, 3113], [12000, 9000, 1850]], { typeId: 'cdt-emt', d: 32 });
    for (const p of [[9000, 3000], [9000, 6500], [9000, 9500]]) add({ cat: 'lightFixture', typeId: 'lf-troffer', levelId: L1.id, p, rot: 0, offset: 2700 });
    for (const p of [[1500, 1500], [4500, 1500], [1500, 4500], [4500, 4500]]) add({ cat: 'lightFixture', typeId: 'lf-down', levelId: L1.id, p, rot: 0, offset: 2700 });
    const outlets: [string, number, number, number][] = [['ef-socket', 6090, 8400, -1], ['ef-data', 6090, 8700, -1], ['ef-socket', 11911, 4500, 1]];
    for (const [typeId, x, y, turn] of outlets) add({ cat: 'elecFixture', typeId, levelId: L1.id, p: [x, y], rot: (turn * Math.PI) / 2, offset: 300 });
    add({ cat: 'elecEquip', typeId: 'ee-panel', levelId: L1.id, p: [11855, 9000], rot: Math.PI / 2, offset: 1200, mark: 'DB-1' });
  });
}
