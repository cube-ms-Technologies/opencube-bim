// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Makes the sample clinic (two storeys, 36 m by 27 m) and the sample hospital (seven levels, 57.6 m by 27 m) on a
// grid of 7.2 m bays, with their site, fronts, structure, rooms, air, water, drainage, chilled water, sprinklers, medical gases,
// power and data.
import { newProject } from '../../src/plugin/model.js';
import { ensureMEP } from '../mep-core/public.js';
import { Builder } from './frame.js';
import { CLINIC, HOSPITAL } from './programme.js';
import { EQUIPMENT, SYSTEMS, SYSTEM_MATERIALS } from './equipment.js';
import { interiors, structure, vertical } from './building.js';
import { envelope } from './fronts.js';
import { FINISHES, TYPES } from './finishes.js';
import { addFurniture } from './furniture.js';
import { entranceHall } from './hall.js';
import { ambulanceCanopy, helipad, plantScreen } from './roofs.js';
import { site } from './site.js';
import { services } from './services.js';
import { basement, risers, roofPlant, stacks } from './plant.js';
import { clinicRoof } from './clinic.js';
import { stands } from './stands.js';
import { drawings } from './drawings.js';
import type { Doc, Identity } from '../../src/plugin/model.js';
import type { Storey } from './frame.js';
import type { Building } from './programme.js';

export const buildClinic = (identity?: Identity): Doc => build(CLINIC, identity);
export const buildHospital = (identity?: Identity): Doc => build(HOSPITAL, identity);

function build(of: Building, identity?: Identity): Doc {
  const plan = [...(of.basement ? [of.basement] : []), ...of.floors], first = of.basement ? 0 : 1;
  let z = of.basement ? -of.basement.height : 0;
  const levels: [string, number][] = plan.map(({ name, height }) => { const at = z; z += height; return [name, at]; });
  levels.push(['Roof - Plant', z]);
  const doc = newProject(identity, { name: of.name, levels });
  const recs = doc.levels();
  const storeys: Storey[] = recs.map((level, i) => ({ level, next: recs[i + 1] ?? null, height: plan[i]?.height ?? 0, index: first + i }));
  const b = new Builder(doc, of);
  doc.run(of.name, () => {
    doc.patch('meta', 'info', {
      number: of.number, client: 'Sample Client', address: 'Sample Site', status: 'Design Development', organization: 'Sample Architects',
      orgAddress: 'Architecture and engineering', architect: 'Sample Architects', structuralEngineer: 'Sample Structural Engineers',
      mepEngineer: 'Sample Building Services',
    });
    ensureMEP(doc);
    for (const m of [...SYSTEM_MATERIALS, ...FINISHES]) doc.add('materials', { ...m });
    for (const t of [...EQUIPMENT, ...SYSTEMS, ...TYPES]) doc.add('types', structuredClone(t));
    addFurniture(doc);
    structure(b, storeys);
    envelope(b, storeys);
    for (const st of storeys) interiors(b, st);
    vertical(b, storeys);
    const ground = storeys.find((s) => s.index === 1) ?? storeys[0], roof = storeys[storeys.length - 1];
    entranceHall(b, storeys);
    site(b, ground);
    plantScreen(b, roof);
    if (of.helipad) helipad(b, roof, of.helipad);
    if (of.ambulances) ambulanceCanopy(b, ground, of.ambulances);
    for (const st of storeys) if (st.index && st.next) services(b, st);
    risers(b, storeys);
    stacks(b, storeys);
    if (of.basement) { basement(b, storeys[0]); roofPlant(b, roof); } else clinicRoof(b, roof);
    stands(b, roof);
  });
  drawings(b, storeys);
  doc.undoStack = [];
  doc.redoStack = [];
  doc.markSaved();
  return doc;
}
