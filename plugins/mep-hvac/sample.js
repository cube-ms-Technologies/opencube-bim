// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// HVAC's part of the sample project's fit-out (sample.contribute in src/kernel/api.js).
import { ensureMEP } from '../mep-core/public.js';
import { sampleRun } from '../mep-core/sample.js';
                                                                           
                                                                  

export function sampleHVAC({ doc, storeys }                                        ) {
  const [L1] = storeys;
  const add = (el              ) => doc.addEl(el).id;
  const run = sampleRun(doc, L1.id);
  // in the ceiling space of Level 1, under the 450 mm beams (soffit at 3150)
  doc.run('HVAC fit-out', () => {
    ensureMEP(doc);
    // supply air: AHU in the plant room, a main west above the office ceiling, three diffusers
    const SA = (w        , h        ) => ({ typeId: 'dut-rect', system: 'sys-sa', w, h });
    add({ cat: 'mechEquip', typeId: 'me-ahu', levelId: L1.id, p: [15000, 2000], rot: Math.PI / 2, offset: 0, mark: 'AHU-1' });
    run('duct', [[15000, 2700, 1400], [15000, 2700, 2950], [10500, 2700, 2950]], SA(500, 300));
    run('duct', [[10500, 2700, 2950], [7500, 2700, 2950], [7500, 5500, 2950]], SA(400, 300));
    run('duct', [[7500, 5500, 2950], [7500, 9500, 2950], [7500, 9500, 2900]], SA(300, 250));
    run('duct', [[7500, 5500, 2950], [7500, 5500, 2900]], SA(300, 250));
    run('duct', [[10500, 2700, 2950], [10500, 4500, 2950], [10500, 4500, 2900]], SA(300, 250));
    for (const p of [[10500, 4500], [7500, 5500], [7500, 9500]]) add({ cat: 'airTerminal', typeId: 'at-sd600', levelId: L1.id, p, rot: 0, offset: 2700, flow: 150 });
    // return air to a grille in the plant room
    run('duct', [[15000, 1300, 1400], [15000, 1300, 2950], [17000, 1300, 2950], [17000, 4500, 2950], [17000, 4500, 2900]], { typeId: 'dut-rect', system: 'sys-ra', w: 400, h: 300 });
    add({ cat: 'airTerminal', typeId: 'at-rg600', levelId: L1.id, p: [17000, 4500], rot: 0, offset: 2700, flow: 450 });
  });
}
