// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Survey points read from text (CSV, TXT, XYZ files): X Y Z, P E N Z, P N E Z or N E Z, in metres,
// millimetres or feet.
import type { Vec3 } from '../../src/core/vec3.js';

/** The columns of a survey file: auto (X Y Z, or P E N Z with four or more), or as named (P point, E easting, N northing). */
export type SurveyOrder = 'auto' | 'XYZ' | 'PENZ' | 'PNEZ' | 'NEZ';
/** The unit of a survey file's values. */
export type SurveyUnits = 'm' | 'mm' | 'ft';

// The columns of x, y and z in each order (a point's name or number, and a description after, are not read).
const COLUMNS: Record<Exclude<SurveyOrder, 'auto'>, [x: number, y: number, z: number]> = { XYZ: [0, 1, 2], PENZ: [1, 2, 3], PNEZ: [2, 1, 3], NEZ: [1, 0, 2] };
const num = (s: string | undefined) => (s ? Number(s) : NaN);

// Parse survey text: one point per line, values separated by commas, spaces, tabs or semicolons. Each value is
// read from its column, so a named point (TP1) or a description leaves the others where they are; a line without
// a number in each column it needs (a heading, say) is left out. auto: P E N Z where the first value is a name or
// the first four are numbers, else X Y Z.
export function parsePoints(text: unknown, { order = 'auto', units = 'm' }: { order?: SurveyOrder; units?: SurveyUnits } = {}) {
  const out: Vec3[] = [];
  const k = units === 'm' ? 1000 : units === 'ft' ? 304.8 : 1;
  for (const line of String(text).split(/\r?\n/)) {
    const f = line.trim().split(/[\s,;]+/);
    const o = order !== 'auto' ? order : !Number.isFinite(num(f[0])) || (f.length >= 4 && f.slice(0, 4).every((s) => Number.isFinite(num(s)))) ? 'PENZ' : 'XYZ';
    const [x, y, z] = COLUMNS[o].map((i) => num(f[i]));
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) continue;
    out.push([x * k, y * k, z * k]);
  }
  return out;
}
