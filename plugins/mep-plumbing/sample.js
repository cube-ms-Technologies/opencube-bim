// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Plumbing's part of the sample project's fit-out (sample.contribute in src/kernel/api.js).
import { ensureMEP } from '../mep-core/public.js';
import { sampleRun } from '../mep-core/sample.js';
                                                                           
                                                                  

export function samplePlumbing({ doc, storeys }                                        ) {
  const [L1] = storeys;
  const add = (el              ) => doc.addEl(el).id;
  const run = sampleRun(doc, L1.id);
  doc.run('Plumbing fit-out', () => {
    ensureMEP(doc);
    // toilets: water closets and basins on the north wall, cold water dropping from the ceiling
    const fixtures                             = [['pf-wc', 13500, 11620], ['pf-basin', 14400, 11675], ['pf-wc', 16500, 11620], ['pf-basin', 17400, 11675]];
    for (const [t, x, y] of fixtures) add({ cat: 'plumbFixture', typeId: t, levelId: L1.id, p: [x, y], rot: 0, offset: 0 });
    const DCW = (d        ) => ({ typeId: 'pt-copper', system: 'sys-dcw', d });
    const taps = [[13500, 11390, 1000], [14320, 11495, 600], [16500, 11390, 1000], [17320, 11495, 600]];
    const xs = [12300, ...taps.map((t) => t[0])];
    for (let i = 1; i < xs.length; i++) run('pipe', [[xs[i - 1], 11000, 3000], [xs[i], 11000, 3000]], DCW(25));
    for (const [x, y, z] of taps) run('pipe', [[x, 11000, 3000], [x, y, 3000], [x, y, z]], DCW(15));
  });
}
