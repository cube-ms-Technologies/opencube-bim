// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Ramp properties for Properties, Type Settings and schedules.
import { slopeText } from './geom.js';
                                                    
                                                                           
                                                                                  
                                         

const g = (e               , c          ) => c.regen.get(e.id)                  ;
const level = (key        , label        , none         )        => ({ key, label, group: 'Placement', kind: 'level', none, get: (e) => e[key] ?? null, set: (v) => ({ [key]: v || null }) });
const len = (key        , label        , group = 'Placement')        => ({ key, label, group, kind: 'len', get: (e) => e[key] ?? 0, set: (v) => ({ [key]: v }) });
const ro = (key        , label        , get                                            , kind = 'ro')        => ({ key, label, group: 'Dimensions', kind, get, readonly: true });
const text = (key        , label        , def        )        => ({ key, label, group: 'Graphics', kind: 'text', get: (e) => e[key] ?? def, set: (v) => ({ [key]: v }) });

export const slopeLabel = (gg                            ) => {
  const s = gg?.slope ?? 0;
  return s > 0 ? `${slopeText(s)} (${(s * 100).toFixed(1)}%)` : '';
};
const rise = (e               , c          ) => { const gg = g(e, c); return gg ? gg.z1 - gg.z0 : 0; };

export const RAMP_INSTANCE                    = {
  ramp: [
    level('baseLevel', 'Base Storey'), len('baseOffset', 'Base Offset'),
    level('topLevel', 'Top Storey', 'None'), len('topOffset', 'Top Offset'),
    {
      key: 'height', label: 'Height', group: 'Placement', kind: 'len',
      get: (e, c) => (e.topLevel ? g(e, c)?.H ?? 0 : e.height ?? 600),
      set: (v, e) => (e.topLevel || !(v > 0) ? null : { height: v }),
      readonlyIf: (e               ) => !!e.topLevel,
    },
    text('textUp', 'Text (Up)', 'UP'), text('textDown', 'Text (Down)', 'DN'),
    { ...len('width', 'Width', 'Dimensions'), get: (e, c) => e.width || c.doc.type(e.typeId)?.width || 1200, set: (v) => (v >= 100 ? { width: v } : null) },
    ro('rise', 'Rise', rise, 'len'),
    ro('length', 'Sloped Length', (e, c) => g(e, c)?.total ?? 0, 'len'),
    ro('slope', 'Slope', (e, c) => slopeLabel(g(e, c))),
    ro('maxSlope', 'Maximum Slope', (e, c) => `1 : ${c.doc.type(e.typeId)?.maxSlope || 12}`),
    ro('need', 'Length Needed at Max Slope', (e, c) => g(e, c)?.need ?? 0, 'len'),
    ro('runs', 'Runs / Landings', (e, c) => { const gg = g(e, c); return gg ? `${gg.runs.length} / ${gg.landings.length}` : ''; }),
    { key: 'mark', label: 'Mark', group: 'Identification', kind: 'text', get: (e) => e.mark ?? '', set: (v) => ({ mark: v }) },
    { key: 'comments', label: 'Comments', group: 'Identification', kind: 'text', get: (e) => e.comments ?? '', set: (v) => ({ comments: v }) },
  ],
};

export function rampTypeParams(_t            , { tLen, tMat, TYPE_IDENT }                                                )                      {
  const pos = (p                   )                    => ({ ...p, set: (v) => (v > 0 ? { [p.key]: v } : null) });
  return [
    { key: 'shape', label: 'Shape', group: 'Construction', kind: 'enum', options: () => [['thick', 'Thick'], ['solid', 'Solid']], get: (tt) => tt.shape || 'thick', set: (v) => ({ shape: v }) },
    pos(tLen('thickness', 'Thickness', 'Construction')),
    { key: 'function', label: 'Function', group: 'Construction', kind: 'enum', options: () => { return [['Interior', 'Interior'], ['Exterior', 'Exterior']]; }, get: (tt) => tt.function || 'Interior', set: (v) => ({ function: v }) },
    { key: 'railings', label: 'Railings on Both Sides', group: 'Construction', kind: 'bool', get: (tt) => tt.railings !== false, set: (v) => ({ railings: v }) },
    tMat('mat', 'Ramp Material'),
    pos(tLen('maxRun', 'Maximum Run Length', 'Limits')),
    { key: 'maxSlope', label: 'Maximum Slope (1 : x)', group: 'Limits', kind: 'num', get: (tt) => tt.maxSlope || 12, set: (v) => (v >= 1 ? { maxSlope: v } : null) },
    pos(tLen('width', 'Default Width', 'Limits')),
    ...TYPE_IDENT,
  ];
}

// Schedule fields (Length, Width, Area and Volume come from the generic ones).
export const RAMP_FIELDS                              = {
  rampSlope: { label: 'Slope', get: (e, c) => slopeLabel(g(e, c)) },
  rampRise: { label: 'Rise', kind: 'len', get: rise },
};
