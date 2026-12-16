// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// An object's properties: their kinds and groups, how values show and are typed, and renaming a
// property everywhere its name is used (formulas, geometry fields, material links). Shared by the
// Object Editor, its Object Types dialog and the Custom Object dialogs.
import { app } from '../../../src/plugin.js';
import { fmtLen, parseLen } from '../../../src/core/units.js';
import { h, round3 } from './util.js';
import type { Family, FamilyParam, ParamValue } from '../editor.js';
import type { ToastKind } from '../../../src/plugin-api/index.js';

export const GROUPS = ['Dimensions', 'Construction', 'Materials', 'Identification', 'Graphics', 'Other'];
export const KINDS = [['len', 'Length'], ['num', 'Number'], ['angle', 'Angle'], ['bool', 'Yes/No'], ['material', 'Material'], ['text', 'Text']];
const toast = (m: string, k?: ToastKind) => app.ui?.toast?.(m, k);

export function showValue(p: FamilyParam, v: ParamValue | undefined): string {
  if (p.kind === 'len') return fmtLen(Number(v) || 0);
  if (p.kind === 'bool') return v ? 'Yes' : 'No';
  if (p.kind === 'material') return app.doc?.mat?.(v as string | undefined)?.name || (v as string | undefined) || '';
  if (p.kind === 'angle') return `${round3(Number(v) || 0)}°`;
  return v == null ? '' : String(v);
}

export function coerceValue(kind: string, v: ParamValue | undefined): ParamValue {
  if (kind === 'bool') return !!v && v !== '0' && v !== 'false';
  if (kind === 'text' || kind === 'material') return v == null ? '' : String(v);
  const f = Number(v);
  return Number.isFinite(f) ? f : 0;
}

export function valueInput(p: FamilyParam, v: ParamValue | undefined, onChange: (value: ParamValue) => void): HTMLElement {
  if (p.kind === 'bool') return h('input', { type: 'checkbox', checked: !!v, onchange: (e: Event) => onChange((e.target as HTMLInputElement).checked) });
  if (p.kind === 'material') {
    // the material picker with its search box (src/ui/dialogs.js), or a plain list without it
    if (app.dialogs?.materialPicker) return app.dialogs.materialPicker((v || 'm-default') as string, onChange);
    const s = h('select', { onchange: () => onChange(s.value) });
    for (const m of [...(app.doc?.c.materials.values() || [])].sort((a, b) => a.name.localeCompare(b.name))) s.append(h('option', { value: m.id, text: m.name }));
    s.value = (v || 'm-default') as string;
    return s;
  }
  const inp = h('input', { type: 'text', value: p.kind === 'len' ? fmtLen(Number(v) || 0) : p.kind === 'angle' ? String(round3(Number(v) || 0)) : (v ?? '') });
  inp.onchange = () => {
    if (p.kind === 'text') { onChange(inp.value); return; }
    const n = p.kind === 'len' ? parseLen(inp.value) : parseFloat(inp.value);
    if (!Number.isFinite(n)) { inp.classList.add('err'); toast(`"${inp.value}" is not a valid ${p.kind === 'len' ? 'length' : 'number'}.`, 'err'); return; }
    inp.classList.remove('err');
    onChange(n);
  };
  inp.onkeydown = (e) => { if (e.key === 'Enter') inp.blur(); };
  return inp;
}

const escRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export function refRegex(name: string) {
  return new RegExp(`\\[${escRe(name)}\\]|(?<![A-Za-z0-9_\\[])${escRe(name)}(?![A-Za-z0-9_\\]])`, 'g');
}

// Every expression string in an object, visited through fn(str) -> str: geometry fields (including
// a sketched form's points and a sweep's profile sizes), symbolic items and property formulas.
export function mapExprs(fam: Family, fn: (expr: string) => string) {
  const mapVal = (v: unknown): unknown => (typeof v === 'string' ? fn(v) : Array.isArray(v) ? v.map(mapVal) : v);
  const SKIP = new Set(['kind', 'name', 'plane', 'showInPlan', 'mat', 'wp', 'void', 'closed', 'profileSpec']);
  for (const s of fam.solids || []) {
    for (const k of Object.keys(s)) {
      if (SKIP.has(k)) continue;
      if (k === 'axis' && typeof s.axis === 'string') continue; // a cylinder's 'x' / 'y' / 'z'
      s[k] = mapVal(s[k]);
    }
    if (s.profileSpec) for (const k of ['w', 'h', 'd'] as const) if (typeof s.profileSpec[k] === 'string') s.profileSpec[k] = fn(s.profileSpec[k]);
  }
  for (const it of fam.symbolic || []) for (const k of Object.keys(it)) if (!['t', 'w', 'dash', 'closed'].includes(k)) it[k] = mapVal(it[k]);
  for (const p of fam.params || []) if (p.formula) p.formula = fn(p.formula);
}

export function renameParam(fam: Family, oldN: string, newN: string) {
  const re = refRegex(oldN);
  const repl = /^[A-Za-z_][A-Za-z0-9_]*$/.test(newN) ? newN : `[${newN}]`;
  mapExprs(fam, (s) => s.replace(re, repl));
  for (const s of fam.solids || []) if (s.mat === `param:${oldN}`) s.mat = `param:${newN}`;
  for (const t of fam.types || []) if (t.values && oldN in t.values) { t.values[newN] = t.values[oldN]; delete t.values[oldN]; }
  const p = (fam.params || []).find((q) => q.name === oldN);
  if (p) p.name = newN;
}

export function countRefs(fam: Family, name: string) {
  let n = 0;
  const re = refRegex(name);
  mapExprs(structuredClone(fam), (s) => { n += (s.match(re) || []).length; return s; });
  n += (fam.solids || []).filter((s) => s.mat === `param:${name}`).length;
  return n;
}

/** A property name that can be used: an error message, or '' when it is fine. */
export function checkParamName(fam: Family, name: string, except: FamilyParam | null = null) {
  const n = String(name || '').trim();
  if (!n) return 'Type a name.';
  if (/[[\]"]/.test(n)) return 'Property names cannot contain [ ] or ".';
  if ((fam.params || []).some((q) => q !== except && q.name.toLowerCase() === n.toLowerCase())) return 'A property with that name already exists.';
  return '';
}
