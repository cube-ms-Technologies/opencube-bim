// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Import Survey Points as an action (src/kernel/actions.js); its dialog reads the file and asks how.
import * as G from '../../src/core/geom.js';
import { ensureCivil } from './catalog.js';
import { parsePoints } from './survey.js';
import { MOST_SURVEY_POINTS } from './terrain.js';
                                                   
                                                                  
                                                            

export const IMPORT_POINTS                                                                                                                                                                           = {
  title: 'Import Survey Points',
  description: 'A terrain from survey points given as text, one point per line (values separated by commas, spaces, tabs or semicolons): order says the columns (auto: X Y Z, or P E N Z with four or more), units the unit (m, mm or ft); recenter (the default) moves the survey by the project\'s survey point where it has one (what a Coordinate Label reads), so that it lands where it is beside a survey imported before; else near the project origin by whole metres, keeping elevations, and makes where it moved it from the project\'s survey point. On the storey levelId, else the first. The result: the terrain, how many points and how far it was moved (mm).',
  input: {
    type: 'object', additionalProperties: false, required: ['text'],
    properties: { text: { type: 'string' }, order: { enum: ['auto', 'XYZ', 'PENZ', 'PNEZ', 'NEZ'] }, units: { enum: ['m', 'mm', 'ft'] }, recenter: { type: 'boolean' }, levelId: { type: 'string' } },
  },
  example: () => ({ text: '1 500100 200100 10.0\n2 500140 200100 10.5\n3 500100 200130 11.2\n4 500140 200130 12.0' }),
  run: ({ text, order = 'auto', units = 'm', recenter = true, levelId }, { doc }) => {
    let pts = parsePoints(text, { order, units });
    if (pts.length < 3) throw new Error('Fewer than three points could be read.');
    const n = (x        ) => x.toLocaleString('en');
    if (pts.length > MOST_SURVEY_POINTS) throw new Error(`${n(pts.length)} points were read, more than the ${n(MOST_SURVEY_POINTS)} a terrain may have.`);
    let shift = [0, 0];
    const sv = doc.settings.survey;
    if (recenter && sv) {
      // by the project's survey point, as a Coordinate Label reads it (E, N: a point turned by its angle, plus its E and N),
      // so that each point goes where it was surveyed, beside a survey imported before
      const ang = ((sv.angle || 0) * Math.PI) / 180;
      shift = [sv.e || 0, sv.n || 0];
      pts = pts.map((p)       => { const q = G.rotate([p[0] - shift[0], p[1] - shift[1]], -ang); return [q[0], q[1], p[2]]; });
    } else if (recenter) {
      const bb = G.bbox(pts.map((p) => [p[0], p[1]]));
      shift = [Math.round(bb.minX / 1000) * 1000, Math.round(bb.minY / 1000) * 1000];
      pts = pts.map((p)       => [p[0] - shift[0], p[1] - shift[1], p[2]]);
    }
    const lv = levelId || doc.levels()[0]?.id;
    if (!doc.level(lv)) throw new Error(`There is no storey '${lv}'.`);
    let id                    ;
    doc.run('Import Survey Points', () => {
      ensureCivil(doc);
      id = doc.addEl({ cat: 'topo', typeId: doc.defaultType('topo')?.id, levelId: lv, points: pts, surveyOffset: shift }).id;
      // (moved: where from is the project's survey point, unless it has one, so that its points read their survey coordinates)
      if (recenter && !sv) doc.patch('meta', 'settings', { survey: { e: shift[0], n: shift[1] } });
    });
    return { id, points: pts.length, shift };
  },
};
