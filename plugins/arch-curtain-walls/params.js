// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// A facade in Properties and Type Settings: the rows a curtain wall adds to a wall's properties,
// and a curtain wall type's settings.
import { GRID_LAYOUTS, V_JUSTIFY, H_JUSTIFY, PANEL_KINDS, BORDER_SIDES } from './facade.js';
import { isFacade } from './facadeEdit.js';
                                                                           
                                                                                  
                                                                      

const geo = (e               , c                      ) => c?.regen?.get(e.id);
const facOf = (e               , c                      )                      => geo(e, c)?.facade || null;
const isF = (e               , c                      ) => !!c?.doc && isFacade(c.doc, e);
const typeBorderOn = (e               , c                      ) => c?.doc?.type(e.typeId)?.curtain?.border !== false;
const withEdge = (e               , side        , value                    ) => {
  const fac              = structuredClone(e.facade || {});
  const edges = { ...(fac.edges || {}) };
  if (value) edges[side] = value; else delete edges[side];
  fac.edges = Object.keys(edges).length ? edges : undefined;
  if (!fac.edges) delete fac.edges;
  return Object.keys(fac).length ? fac : undefined;
};

// The columns a schedule can show of a facade (listed after Grid Location: params.forAll's fieldsAfter).
export const FACADE_FIELDS                              = {
  barLength: { label: 'Profile Bar Length', kind: 'len', get: (e, c) => c.regen.get(e.id)?.facade?.barLength || 0 },
  glassPanels: { label: 'Glass Panels', kind: 'qty', get: (e, c) => c.regen.get(e.id)?.facade?.counts.glass || 0 },
  solidPanels: { label: 'Solid Panels', kind: 'qty', get: (e, c) => c.regen.get(e.id)?.facade?.counts.solid || 0 },
  glassArea: { label: 'Glass Area', kind: 'area', get: (e, c) => c.regen.get(e.id)?.facade?.glassArea || 0 },
};

// What a curtain wall adds to a wall's properties: its grid, its panels and bars, its border.
export const FACADE_INSTANCE          = [
  {
    key: 'facadeGrid', label: 'Grid', group: 'Facade Grid', kind: 'ro', readonly: true, when: isF,
    get: (e, c) => {
      const F = facOf(e, c);
      if (!F) return '';
      const own = (d         ) => (Array.isArray(e.facade?.[d]) ? 'own' : 'type');
      return `${F.lines.v.length} vertical (${own('v')}), ${F.lines.h.length} horizontal (${own('h')})`;
    },
  },
  { key: 'facadePanels', label: 'Facade Panels', group: 'Facade Grid', kind: 'ro', readonly: true, when: isF, get: (e, c) => { const n = facOf(e, c)?.counts; return n ? `${n.glass} glass, ${n.solid} solid, ${n.empty} empty` : ''; } },
  { key: 'barLength', label: 'Profile Bar Length', group: 'Facade Grid', kind: 'len', readonly: true, when: isF, get: (e, c) => facOf(e, c)?.barLength || 0 },
  { key: 'glassArea', label: 'Glass Area', group: 'Facade Grid', kind: 'area', readonly: true, when: isF, get: (e, c) => facOf(e, c)?.glassArea || 0 },
  { key: 'editGrid', label: 'Lines, Segments, Panels', group: 'Facade Grid', kind: 'button', button: 'Edit Grid...', action: 'cmd:facadeGrid', when: isF },
  { key: 'resetGrid', label: 'Type Layout', group: 'Facade Grid', kind: 'button', button: 'Reset Grid', action: 'cmd:facadeReset', when: isF },
  ...BORDER_SIDES.map(([side, label])        => ({
    key: `border_${side}`, label: `${label} Profile Bar`, group: 'Facade Border', kind: 'bool', when: isF,
    get: (e, c) => { const v = e.facade?.edges?.[side]; return v === 'none' ? false : v ? true : typeBorderOn(e, c); },
    set: (v, e, c) => ({ facade: withEdge(e, side, v ? (typeBorderOn(e, c) ? undefined : 'on') : 'none') }),
  })),
];

// A curtain wall type's settings: the grid in each direction, the profile bars, the panels.
export function facadeTypeParams(_t            , { TYPE_IDENT }                                     )                      {
  const cur = (tt            )                                              => tt.curtain || {};
  const put = (tt            , k        , v         ) => ({ curtain: { ...cur(tt), [k]: v } });
  const len = (k        , label        , group        , def = 0)                    => ({ key: k, label, group, kind: 'len', get: (tt) => cur(tt)[k] ?? def, set: (v, tt) => (v >= 0 ? put(tt, k, v) : null) });
  const num = (k        , label        , group        , def = 0)                    => ({ key: k, label, group, kind: 'num', get: (tt) => cur(tt)[k] ?? def, set: (v, tt) => (v >= 0 ? put(tt, k, Math.round(+v)) : null) });
  const pick = (k        , label        , group        , options                    , def        )                    => ({ key: k, label, group, kind: 'enum', options: () => options, get: (tt) => cur(tt)[k] || def, set: (v, tt) => put(tt, k, v) });
  const mat = (k        , label        , def        )                    => ({ key: k, label, group: 'Materials', kind: 'material', get: (tt) => cur(tt)[k] || def, set: (v, tt) => put(tt, k, v) });
  const bar = (k        , off        , label        , onLabel        )                      => [
    { key: off, label: onLabel, group: 'Profile Bars', kind: 'bool', get: (tt) => !cur(tt)[off] && cur(tt)[k] !== 'none', set: (v, tt) => ({ curtain: { ...cur(tt), [off]: v ? undefined : true, [k]: cur(tt)[k] === 'none' ? undefined : cur(tt)[k] } }) },
    { key: k, label, group: 'Profile Bars', kind: 'profile', usage: 'bar', none: 'Rectangle (Width x Depth)', get: (tt) => (cur(tt)[k] && cur(tt)[k] !== 'none' ? cur(tt)[k] : ''), set: (v, tt) => put(tt, k, v || undefined) },
  ];
  return [
    pick('vLayout', 'Layout', 'Vertical Grid', GRID_LAYOUTS, 'spacing'),
    len('vSpacing', 'Spacing', 'Vertical Grid'),
    num('vCount', 'Number of Lines', 'Vertical Grid', 3),
    pick('vJust', 'Measured From', 'Vertical Grid', V_JUSTIFY, 'start'),
    pick('hLayout', 'Layout', 'Horizontal Grid', GRID_LAYOUTS, 'spacing'),
    len('hSpacing', 'Spacing', 'Horizontal Grid'),
    num('hCount', 'Number of Lines', 'Horizontal Grid', 3),
    pick('hJust', 'Measured From', 'Horizontal Grid', H_JUSTIFY, 'start'),
    ...bar('vBar', 'vBarOff', 'Vertical Profile Bar', 'Bars on Vertical Lines'),
    ...bar('hBar', 'hBarOff', 'Horizontal Profile Bar', 'Bars on Horizontal Lines'),
    { key: 'border', label: 'Bars Round the Border', group: 'Profile Bars', kind: 'bool', get: (tt) => cur(tt).border !== false, set: (v, tt) => put(tt, 'border', v ? undefined : false) },
    { key: 'edgeBar', label: 'Border Profile Bar', group: 'Profile Bars', kind: 'profile', usage: 'bar', none: 'Rectangle (Width x Depth)', get: (tt) => cur(tt).edgeBar || '', set: (v, tt) => put(tt, 'edgeBar', v || undefined) },
    pick('barsThrough', 'Continuous Bars', 'Profile Bars', [['v', 'Vertical'], ['h', 'Horizontal']], 'v'),
    len('mullionW', 'Rectangle Width', 'Profile Bars', 50),
    len('mullionD', 'Rectangle Depth', 'Profile Bars', 150),
    pick('panelKind', 'Default Panel', 'Facade Panels', PANEL_KINDS, 'glass'),
    len('panelThk', 'Glass Thickness', 'Facade Panels', 24),
    len('solidThk', 'Solid Panel Thickness', 'Facade Panels', 40),
    mat('panelMat', 'Glass Material', 'm-glass'),
    mat('solidMat', 'Solid Panel Material', 'm-alum'),
    mat('mullionMat', 'Profile Bar Material', 'm-alum'),
    ...TYPE_IDENT,
  ];
}
