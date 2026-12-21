// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Trimmed circles and ellipses whose trims are angles far past a turn, made the same angles within a
// turn before web-ifc works out any geometry. web-ifc takes time that grows with such an angle (1e9 radians
// takes seconds, 1e12 never ends), and an angle a whole number of turns on is the same angle. The angle is
// the trim in the file's plane angle unit: a unit of 1e300 radians makes a trim of 9000 such an angle too.
// The curve is read and written as web-ifc's raw line data, which reads any line: its typed objects cannot
// read a trim list that holds a point written in place, which web-ifc's geometry still reads.
// No imports but types and the file beside it: the worker that reads a file in the background (./probe-worker.ts) uses it too.
import type { WebIfc, WebIfcApi } from './ifcImport.js';
// (what else is made ready in the open model before web-ifc works out any geometry: ./sharedShells.ts)
export { shareShells } from './sharedShells.js';

/** Trims further than this from zero, in radians once the file's angle unit is applied, are brought within a turn. */
export const FAR_TRIM = 1e4;
const TURN = Math.PI * 2;

// What a raw line's argument is (web-ifc): a reference to another line, or a value labelled with its type.
const REF = 5, LABELLED = 2, REAL = 4;
interface RawArg { type: number; typecode?: number; value?: unknown; label?: string; valueType?: number; internalValue?: unknown }

// SI prefixes, as a plane angle unit in radians may have one
const PREFIX: { [prefix: string]: number } = {
  EXA: 1e18, PETA: 1e15, TERA: 1e12, GIGA: 1e9, MEGA: 1e6, KILO: 1e3, HECTO: 1e2, DECA: 1e1,
  DECI: 1e-1, CENTI: 1e-2, MILLI: 1e-3, MICRO: 1e-6, NANO: 1e-9, PICO: 1e-12, FEMTO: 1e-15, ATTO: 1e-18,
};
// What is read of a unit of the file's unit assignment.
interface Unit { type?: number; UnitType?: { value?: string }; Prefix?: { value?: string }; ConversionFactor?: { ValueComponent?: { value?: unknown } } }

// Radians in the file's plane angle unit: 1 for radians (IFC's own unit), π/180 for degrees, and whatever a
// conversion-based or prefixed unit says (NaN where that is no finite, positive number).
function radiansPerUnit(api: WebIfcApi, W: WebIfc, model: number) {
  try {
    const ua = api.GetLineIDsWithType(model, W.IFCUNITASSIGNMENT);
    for (let i = 0; i < ua.size(); i++) {
      for (const u of (api.GetLine(model, ua.get(i), true)?.Units || []) as Unit[]) {
        if (u?.UnitType?.value !== 'PLANEANGLEUNIT') continue;
        const f = u.type === W.IFCCONVERSIONBASEDUNIT ? Number(u.ConversionFactor?.ValueComponent?.value)
          : u.type === W.IFCSIUNIT ? (u.Prefix?.value ? PREFIX[u.Prefix.value] ?? NaN : 1) : NaN;
        return f > 0 && Number.isFinite(f) ? f : NaN;
      }
    }
  } catch { /* no units: radians */ }
  return 1;
}

// A parameter value in the form web-ifc writes as IFCPARAMETERVALUE(v): labelled with its type, its number
// given as a number. (Its reader gives a labelled value in another form, which its writer does not take,
// so every parameter of a curve that is written goes in this one.)
const parameter = (v: number): RawArg => ({ type: LABELLED, label: 'IFCPARAMETERVALUE', valueType: REAL, internalValue: v });

/**
 * Rewrites, in the open model, each IfcTrimmedCurve on an IfcCircle or IfcEllipse whose trims web-ifc
 * would turn round for long: a parameter beyond FAR_TRIM radians becomes the same angle within a turn (0
 * for one that is not a finite number, or where the file's angle unit is not one), and what is neither a
 * parameter nor a point by reference (a point written in the list itself) is left out. Returns how many
 * curves it rewrote.
 */
export function tameTrims(api: WebIfcApi, W: WebIfc, model: number) {
  let ids: ReturnType<WebIfcApi['GetLineIDsWithType']>;
  try { ids = api.GetLineIDsWithType(model, W.IFCTRIMMEDCURVE); } catch { return 0; }
  let f: number | null = null, changed = 0;
  for (let i = 0; i < ids.size(); i++) {
    let raw: ReturnType<WebIfcApi['GetRawLineData']>;
    try { raw = api.GetRawLineData(model, ids.get(i)); } catch { continue; }
    const args = raw?.arguments;
    if (!Array.isArray(args)) continue;
    // (a line's parameter is a length, kept as it is)
    const basis = args[0] as RawArg | undefined;
    let kind: number | undefined;
    try { kind = basis?.type === REF ? api.GetLineType(model, Number(basis.value)) : undefined; } catch { /* not a line */ }
    if (kind !== W.IFCCIRCLE && kind !== W.IFCELLIPSE) continue;
    f ??= radiansPerUnit(api, W, model);
    const unit = f;
    let touched = false;
    for (const k of [1, 2]) {
      const list: RawArg[] = Array.isArray(args[k]) ? args[k] : [];
      const kept = list.filter((t) => t?.type === REF || (t?.type === LABELLED && t.typecode === W.IFCPARAMETERVALUE)).map((t) => {
        if (t.type === REF) return t;
        const v = Number(t.value), rad = v * unit;
        if (Math.abs(rad) <= FAR_TRIM) return parameter(v);
        touched = true;
        const within = (rad % TURN) / unit;
        return parameter(Number.isFinite(within) ? within : 0);
      });
      if (kept.length !== list.length) touched = true;
      args[k] = kept.length ? kept : [parameter(0)];
    }
    if (!touched) continue;
    api.WriteRawLineData(model, raw);
    changed++;
  }
  return changed;
}
