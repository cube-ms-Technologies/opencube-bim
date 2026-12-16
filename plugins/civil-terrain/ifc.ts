// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Terrain in IFC: how the civil pass of the export writes it (civilClass in classes.js), in the site.
import { E, T, psetName } from '../../src/plugin/io.js';
import { topoVolumes } from './terrain.js';
import type { CivilIfcArgs, CivilIfcWritten } from './classes.js';
import type { TopoGeo } from './terrain.js';

// What each class writes: ({ ifc, el, g, t, pl, rep, name }) -> { ent, catName, mat }.
export function ifcTopo({ ifc, el, g, t, pl, rep }: CivilIfcArgs<TopoGeo>): CivilIfcWritten {
  const { S, pgid, oh, count, pset, m3 } = ifc;
  const ent = S.add('IFCGEOGRAPHICELEMENT', pgid(el), oh, el.mark || t.name || 'Terrain', null, t.name || null, pl, rep, el.mark || null, E('TERRAIN'));
  count('IfcGeographicElement');
  const catName = 'Terrain';
  const v = topoVolumes(g);
  pset(ent, psetName('Earthworks'), { SurveyPoints: T('IFCCOUNTMEASURE', el.points?.length || 0), CutVolume: T('IFCVOLUMEMEASURE', m3(v?.cut ?? 0)), FillVolume: T('IFCVOLUMEMEASURE', m3(v?.fill ?? 0)) });
  return { ent, catName, mat: g.topMat };
}
