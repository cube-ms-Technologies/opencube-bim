// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// A form's rows in Properties, while the custom object editor (./tools.js) has it selected or sketches
// it: its ends or angles as lengths or formulas, a sweep's profile, its working plane, material and
// whether it is solid or a void.
import { app } from '../../../src/plugin.js';
import { fmtLen, parseLen } from '../../../src/core/units.js';
import { isPlainNumber, paramNames, profileLoops, resolveValues } from '../../families-runtime/public.js';
import { formulas, hasFormulas, fieldValue } from '../formulas.js';
                                                                
                                                                                    

const toast = (m        ) => app.ui?.toast?.(m, 'err');

                                                  
/** A row of the Properties palette (src/ui/props.js) over records R: get reads a record's value, set makes the patch for a value given (null: refused), when says whether it shows. */
                             
              
                
                
               
                     
                                                                                   
                         
                       
                     
                                                           
                       
 
/** A form as Properties shows it: a saved form, or the one being sketched (its working plane by its label only). */
                                                                                                                                                                          

// ---------------------------------------------------------------- form parameters (Properties)
// (a formula shows as itself where formulas are loaded, as its value otherwise: ../formulas.js)
const showExpr = (e         , angle = false, values         = {}, names           = []) => {
  if (e == null || e === '') return angle ? '0°' : fmtLen(0);
  const n = isPlainNumber(String(e)) ? Number(e) : hasFormulas() ? NaN : fieldValue(e, values, names);
  if (Number.isFinite(n)) return angle ? `${Math.round(n * 1000) / 1000}°` : fmtLen(n);
  return hasFormulas() ? `= ${e}` : '';
};

// A typed value as a field: a length (or angle) in project units, or, where formulas are loaded, a formula of the family's parameters.
function parseExpr(v         , fam        , values        , angle = false) {
  const s = String(v ?? '').trim().replace(/^=\s*/, '');
  if (!s) return null;
  if (angle) { const a = parseFloat(s.replace('°', '')); if (/^-?[\d.]+\s*°?$/.test(s) && Number.isFinite(a)) return String(a); }
  else if (!/[A-Za-z_[]/.test(s.replace(/\b(mm|cm|m|ft|in)\b/g, ''))) { const mm = parseLen(s); if (Number.isFinite(mm)) return String(Math.round(mm * 1000) / 1000); }
  const ui = formulas.ui;
  if (!ui) { toast(`"${s}": type a number.`); return null; }
  try { ui.check(s, values, paramNames(fam)); } catch (err) { toast(`"${s}": ${(err         ).message}`); return null; }
  return s;
}

export function formParams(fam        , kind                    ) {
  const values = resolveValues(fam, fam.types?.[0]?.values || {}).values;
  const expr = (key        , label        , angle = false)                     => ({
    key, label, group: 'Placement', kind: 'text',
    get: (f) => showExpr(f[key], angle, values, paramNames(fam)),
    set: (v) => { const e = parseExpr(v, fam, values, angle); return e == null ? null : { [key]: e }; },
  });
  const out                       = [];
  if (kind === 'extrusion') out.push(expr('to', 'Extrusion End'), expr('from', 'Extrusion Start'));
  if (kind === 'blend') out.push(expr('to', 'Second End'), expr('from', 'First End'));
  if (kind === 'revolve') out.push(expr('a1', 'End Angle', true), expr('a0', 'Start Angle', true));
  if (kind === 'sweep') {
    const sp = (f           )              => f.profileSpec || { kind: 'rect', w: 100, h: 100, d: 100, just: 'bottom' };
    const put = (f           , patch             ) => { const spec = { ...sp(f), ...patch }; return { profileSpec: spec, profile: profileLoops(spec                ) }; }; // (a sweep's profile as Properties sizes it: in numbers)
    out.push(
      { key: 'profKind', label: 'Profile', group: 'Profile', kind: 'enum', options: () => [['rect', 'Rectangle'], ['circle', 'Circle']], get: (f) => sp(f).kind, set: (v        , f) => put(f, { kind: v }) },
      { key: 'profW', label: 'Profile Width', group: 'Profile', kind: 'len', get: (f) => sp(f).w, set: (v        , f) => (v > 0 ? put(f, { w: v }) : null), when: (f) => sp(f).kind !== 'circle' },
      { key: 'profH', label: 'Profile Height', group: 'Profile', kind: 'len', get: (f) => sp(f).h, set: (v        , f) => (v > 0 ? put(f, { h: v }) : null), when: (f) => sp(f).kind !== 'circle' },
      { key: 'profD', label: 'Profile Diameter', group: 'Profile', kind: 'len', get: (f) => sp(f).d, set: (v        , f) => (v > 0 ? put(f, { d: v }) : null), when: (f) => sp(f).kind === 'circle' },
      { key: 'profJust', label: 'Profile on Path', group: 'Profile', kind: 'enum', options: () => [['bottom', 'Bottom on the path'], ['center', 'Centred on the path']], get: (f) => sp(f).just || 'bottom', set: (v        , f) => put(f, { just: v }) },
    );
  }
  out.push(
    { key: 'wp', label: 'Working Plane', group: 'Placement', kind: 'ro', readonly: true, get: (f) => f.wp?.label || 'Storey' },
    { key: 'visible', label: 'Visible', group: 'Graphics', kind: 'enum', options: () => [['', 'Yes'], ['0', 'No'], ...(fam.params || []).filter((p) => p.kind === 'bool').map((p) => [p.name, `<${p.name}>`])], get: (f) => f.visible ?? '', set: (v) => ({ visible: v }) },
    {
      // the material picker with its search box; the object's material properties listed first
      key: 'mat', label: 'Material', group: 'Materials', kind: 'material',
      extra: () => (fam.params || []).filter((p) => p.kind === 'material').map((p) => [`param:${p.name}`, `<${p.name}>`]),
      get: (f) => f.mat || 'm-default', set: (v) => ({ mat: v }),
    },
    { key: 'void', label: 'Solid/Void', group: 'Identification', kind: 'enum', options: () => [['solid', 'Solid'], ['void', 'Void']], get: (f) => (f.void ? 'void' : 'solid'), set: (v) => ({ void: v === 'void' }) },
  );
  return out;
}
