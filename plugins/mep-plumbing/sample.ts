// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Plumbing's part of the sample project's fit-out (sample.contribute in src/kernel/api.js).
import { ensureMEP } from '../mep-core/public.js';
import { sampleRun } from '../mep-core/sample.js';
import type { Doc, ElementRecord } from '../../src/plugin-api/declared.js';
import type { ElementDraft } from '../../src/plugin-api/index.js';

export function samplePlumbing({ doc, storeys }: { doc: Doc; storeys: ElementRecord[] }) {
  const [L1] = storeys;
  const add = (el: ElementDraft) => doc.addEl(el).id;
  const run = sampleRun(doc, L1.id);
  doc.run('Plumbing fit-out', () => {
    ensureMEP(doc);
    // toilets: a water closet and a basin on each side of the wall between the two, and inside it their cold water, from
    // the outside wall and down to each
    const quarter = Math.PI / 2;
    const fixtures: [string, number, number, number][] = [['pf-wc', 14670, 10600, -quarter], ['pf-basin', 14725, 9400, quarter],
      ['pf-wc', 15330, 11000, quarter], ['pf-basin', 15275, 9400, -quarter]];
    for (const [typeId, x, y, rot] of fixtures) add({ cat: 'plumbFixture', typeId, levelId: L1.id, p: [x, y], rot, offset: 0 });
    const DCW = (d: number) => ({ typeId: 'pt-copper', system: 'sys-dcw', d });
    let from = 11950;
    for (const [y, z] of [[11000, 1000], [10600, 1000], [9480, 600], [9320, 600]]) {
      run('pipe', [[15000, from, 3000], [15000, y, 3000]], DCW(25));
      run('pipe', [[15000, y, 3000], [15000, y, z]], DCW(15));
      from = y;
    }
  });
}
