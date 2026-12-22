// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Properties for civil elements and their types, and their schedule fields.
import { rl } from './catalog.js';
import { topoVolumes } from './terrain.js';
                                                                                       
                                                                                  
                                            

/** What a class's type settings are made with (civilClass passes src/model/params.js's helpers). */
                                                                                                           

export const G_CON = 'Placement', G_DIM = 'Dimensions', G_ID = 'Identification', G_CIV = 'Civil';
export const len = (key        , label        , group        , extra                 = {})        => ({ key, label, group, kind: 'len', get: (e) => e[key] ?? 0, set: (v) => ({ [key]: v }), ...extra });
export const ro = (key        , label        , group        , get                                            , kind = 'ro')        => ({ key, label, group, kind, get, readonly: true });
const text = (key        , label        , group = G_ID)        => ({ key, label, group, kind: 'text', get: (e) => e[key] ?? '', set: (v) => ({ [key]: v }) });
export const level = (label = 'Storey')        => ({ key: 'levelId', label, group: G_CON, kind: 'level', get: (e) => e.levelId ?? null, set: (v) => ({ levelId: v }) });
export const rot        = { key: 'rot', label: 'Rotation', group: G_CON, kind: 'angle', get: (e) => e.rot || 0, set: (v) => ({ rot: v }) };
export const IDENT = [text('mark', 'Mark'), text('comments', 'Comments')];
export const typeOf = (e               , c          )                      => c.doc.type(e.typeId) || {};
export const geo = (e               , c          ) => c.regen.get(e.id);

const m3 = (v                           ) => (v == null ? '' : `${(v / 1e9).toFixed(1)} m³`);
const vol = (key                ) => (e               , c          ) => m3(topoVolumes(c.regen.get(e.id)                  )?.[key]);

export const CIVIL_INSTANCE                    = {
  topo: [
    level('Reference Storey'),
    ro('npts', 'Survey Points', G_CIV, (e) => e.points?.length ?? 0),
    { key: 'grading', label: 'Grade to Pads and Roads', group: G_CIV, kind: 'bool', get: (e) => !e.noGrading, set: (v) => ({ noGrading: v ? undefined : true }) },
    ro('gradedBy', 'Grading Areas', G_CIV, (e, c) => c.regen.get(e.id)?.regions?.length ?? 0),
    ro('cut', 'Cut', G_CIV, vol('cut')), ro('fill', 'Fill', G_CIV, vol('fill')),
    ro('net', 'Net (fill - cut)', G_CIV, (e, c) => { const v = topoVolumes(c.regen.get(e.id)                  ); return v ? m3(v.fill - v.cut) : ''; }),
    ro('minRL', 'Lowest Point (RL)', G_CIV, (e, c) => { const g = c.regen.get(e.id); return g ? rl(g.tin.bbox.minZ) : ''; }),
    ro('maxRL', 'Highest Point (RL)', G_CIV, (e, c) => { const g = c.regen.get(e.id); return g ? rl(g.tin.bbox.maxZ) : ''; }),
    ...IDENT,
  ],
};

export function civilTypeParams(t            , { tLen, tMat, TYPE_IDENT }                  )                             {
  const num = (key        , label        , group        )                    => ({ key, label, group, kind: 'num', get: (tt) => tt[key] ?? 0, set: (v) => ({ [key]: v }) });
  switch (t.cat) {
    case 'topo': return [tLen('thk', 'Thickness'), tLen('contour', 'Contour Interval', 'Graphics'), num('majorEvery', 'Major Contour Every', 'Graphics'), tMat('topMat', 'Surface Material'), tMat('mat', 'Body Material'), ...TYPE_IDENT];
    default: return null;
  }
}

export const CIVIL_FIELDS                              = {
};
