// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// All lengths are stored in millimetres. Display and typed input follow the project units.

/** A unit lengths are shown and typed in: a metric one by its factor (millimetres in one) and decimals, or an imperial one. */
export interface LengthUnit {
  /** What the Units dialog calls it. */
  label: string;
  /** Millimetres in one of it (metric units). */
  factor?: number;
  /** The decimals it is shown with (metric units). */
  decimals?: number;
  suffix?: string;
  /** Feet and inches. */
  imperial?: boolean;
}

/** The project's units as lengths and areas are shown in: the length unit's id, its decimals (null: the unit's own) and 'm2' or 'ft2'. */
export interface Units { length: string; decimals: number | null; areaUnit: string }

export const LENGTH_UNITS: { [id: string]: LengthUnit } = {
  mm: { label: 'Millimeters', factor: 1, decimals: 0, suffix: '' },
  cm: { label: 'Centimeters', factor: 10, decimals: 1, suffix: '' },
  m: { label: 'Meters', factor: 1000, decimals: 3, suffix: '' },
  ftin: { label: 'Feet and fractional inches', imperial: true },
  in: { label: 'Fractional inches', imperial: true },
};

const settings: Units = { length: 'mm', decimals: null, areaUnit: 'm2' };

export function setUnits(u: { length?: string; decimals?: number | null; area?: string } = {}) {
  if (u.length && LENGTH_UNITS[u.length]) settings.length = u.length;
  settings.decimals = u.decimals ?? null;
  settings.areaUnit = u.area || (LENGTH_UNITS[settings.length].imperial ? 'ft2' : 'm2');
}
export function getUnits(): Units { return { ...settings }; }
export const isImperial = () => !!LENGTH_UNITS[settings.length].imperial;

// the unit asked for, else the project's: one that is not a unit counts as not asked for (as in setUnits)
const unitOf = (unit: string | undefined): string => (unit && Object.hasOwn(LENGTH_UNITS, unit) ? unit : settings.length);

function trimZeros(s: string) { return s.includes('.') ? s.replace(/\.?0+$/, '') : s; }

function fraction(inches: number, denom = 16) {
  const neg = inches < 0;
  const x = Math.abs(inches);
  let whole = Math.floor(x + 1e-9);
  let num = Math.round((x - whole) * denom);
  if (num === denom) { whole += 1; num = 0; }
  let d = denom;
  while (num && num % 2 === 0 && d > 1) { num /= 2; d /= 2; }
  return { neg, whole, num, den: d };
}

// Format a length (mm) in project units. opts.suffix adds the unit symbol for metric.
export function fmtLen(mm: number | null | undefined, opts: { unit?: string; decimals?: number | null; trim?: boolean; suffix?: boolean } = {}) {
  if (mm == null || Number.isNaN(mm)) return '';
  const unit = unitOf(opts.unit);
  const def = LENGTH_UNITS[unit];
  if (unit === 'ftin') {
    const totalIn = mm / 25.4;
    const f = fraction(totalIn);
    const feet = Math.floor(f.whole / 12);
    const inch = f.whole - 12 * feet;
    const frac = f.num ? ` ${f.num}/${f.den}` : '';
    return `${f.neg ? '-' : ''}${feet}' - ${inch}${frac}"`;
  }
  if (unit === 'in') {
    const f = fraction(mm / 25.4);
    return `${f.neg ? '-' : ''}${f.whole}${f.num ? ` ${f.num}/${f.den}` : ''}"`;
  }
  const dec = opts.decimals ?? settings.decimals ?? def.decimals;
  // (a unit that is not imperial has a factor)
  const v = mm / (def.factor ?? 1);
  let s = v.toFixed(dec);
  if (opts.trim) s = trimZeros(s);
  if (s === '-0') s = '0';
  return opts.suffix ? `${s} ${unit}` : s;
}

export function fmtArea(mm2: number) {
  if (settings.areaUnit === 'ft2') return `${(mm2 / 92903.04).toFixed(0)} SF`;
  return `${(mm2 / 1e6).toFixed(2)} m²`;
}
export function fmtVolume(mm3: number) {
  if (settings.areaUnit === 'ft2') return `${(mm3 / 28316846.6).toFixed(2)} CF`;
  return `${(mm3 / 1e9).toFixed(2)} m³`;
}
export function fmtAngle(rad: number, decimals = 2) {
  const deg = (rad * 180) / Math.PI;
  return `${trimZeros(deg.toFixed(decimals))}°`;
}
export function fmtElev(mm: number) {
  if (isImperial()) return fmtLen(mm);
  const m = mm / 1000;
  return `${m >= 0 ? '+' : ''}${m.toFixed(3)}`;
}

// Tiny arithmetic evaluator for "=1200+2*300" style input (numbers only, no identifiers).
function evalExpr(src: string) {
  let i = 0;
  const peek = () => src[i];
  const skip = () => { while (src[i] === ' ') i++; };
  function num(): number {
    skip();
    if (peek() === '(') { i++; const v = add(); skip(); if (src[i] !== ')') throw new Error('paren'); i++; return v; }
    if (peek() === '-') { i++; return -num(); }
    const m = /^\d*\.?\d+(e[-+]?\d+)?/i.exec(src.slice(i));
    if (!m) throw new Error('number');
    i += m[0].length;
    return parseFloat(m[0]);
  }
  function mul(): number {
    let v = num();
    for (;;) {
      skip();
      if (peek() === '*') { i++; v *= num(); } else if (peek() === '/') { i++; v /= num(); } else return v;
    }
  }
  function add(): number {
    let v = mul();
    for (;;) {
      skip();
      if (peek() === '+') { i++; v += mul(); } else if (peek() === '-') { i++; v -= mul(); } else return v;
    }
  }
  const v = add();
  skip();
  if (i !== src.length) throw new Error('trailing');
  return v;
}

const SUFFIX: { [unit: string]: number } = { mm: 1, cm: 10, m: 1000, km: 1e6, in: 25.4, ft: 304.8, '"': 25.4, "'": 304.8 };

function parseInches(s: string) {
  // "6", "6.5", "6 1/2", "1/2"
  s = s.trim().replace(/"$/, '').trim();
  if (!s) return 0;
  const m = /^(\d+(?:\.\d+)?)?\s*(?:(\d+)\/(\d+))?$/.exec(s);
  if (!m || (!m[1] && !m[2])) return NaN;
  return (m[1] ? parseFloat(m[1]) : 0) + (m[2] ? parseFloat(m[2]) / parseFloat(m[3]) : 0);
}

// A number whose commas each have three digits after them ("1,500", "12,345"), on its own or in a sum
// ("1,500+200"): it could be a thousand and five hundred or one and a half, so it is not read as either.
// One that starts with 0 ("0,500") can only be a decimal, and is read.
const THOUSANDS = /(?<![\d.])[1-9]\d{0,2}(?:,\d{3})+(?![\d,.])/;
// such a number alone, with or without a unit ("1,500 mm")
const THOUSANDS_ALONE = /^(-?)\s*([1-9]\d{0,2}(?:,\d{3})+)\s*(mm|cm|km|m|in|ft|'|")?$/;

/**
 * Why a typed length is not read, where the reason is not plain: a number written with a comma before three
 * digits, which could be either of two numbers ("1,500": 1500 or 1.5). null for anything else.
 */
export function lengthProblem(input: unknown): string | null {
  const typed = String(input ?? '').trim();
  if (!THOUSANDS.test(typed)) return null;
  const m = THOUSANDS_ALONE.exec(typed.toLowerCase());
  if (!m) return `"${typed}" has a number with a comma before three digits, which could mean thousands or a decimal: type it without the comma.`;
  const [, sign, digits, unit = ''] = m;
  const say = (n: string) => `${sign}${n}${unit && !/^['"]/.test(unit) ? ` ${unit}` : unit}`;
  const whole = say(digits.replace(/,/g, ''));
  if (digits.indexOf(',') !== digits.lastIndexOf(',')) return `"${typed}" is not read as a length: type ${whole}, without the commas.`;
  const point = say(String(Number(digits.replace(',', '.'))));
  return `"${typed}" could mean ${whole} or ${point}: type the one you mean, without the comma.`;
}

// Parse a typed length into mm. Returns NaN when it cannot be read. A decimal comma is read as a point
// where it is the only separator and is not followed by exactly three digits (2,5 is 2.5; 1,500 could be
// 1500 or 1.5 and is not read, lengthProblem says why; 1,250.5 and 1,2,5 are not read).
export function parseLen(input: unknown, opts: { unit?: string } = {}) {
  if (input == null) return NaN;
  let s = String(input).trim().toLowerCase();
  if (!s) return NaN;
  if (THOUSANDS.test(s)) return NaN;
  const unit = unitOf(opts.unit);
  const def = LENGTH_UNITS[unit];
  // (a unit that is not imperial has a factor)
  const baseFactor = unit === 'ftin' ? 304.8 : unit === 'in' ? 25.4 : (def.factor ?? 1);
  if (s.startsWith('=')) {
    try { return evalExpr(s.slice(1)) * baseFactor; } catch { return NaN; }
  }
  // a decimal comma, as many languages write one ("2,5 m"): one comma, and no point that would make it a
  // thousands separator ("1,250.5" is not read)
  if (/^[^,.]*,[^,.]*$/.test(s) && /\d,\d/.test(s)) s = s.replace(',', '.');
  let neg = false;
  if (s.startsWith('-')) { neg = true; s = s.slice(1).trim(); }
  let mm: number;
  if (s.includes("'")) {
    const [ft, rest] = s.split("'");
    const feet = parseFloat(ft);
    const inches = parseInches(rest.replace(/^\s*-\s*/, ''));
    mm = (Number.isNaN(feet) ? 0 : feet) * 304.8 + (Number.isNaN(inches) ? NaN : inches * 25.4);
  } else if (s.endsWith('"')) {
    mm = parseInches(s) * 25.4;
  } else {
    const m = /^(\d*\.?\d+(?:e[-+]?\d+)?)\s*(mm|cm|km|m|in|ft)?$/.exec(s);
    if (!m) {
      if (/^[\d.+\-*/() ]+$/.test(s)) { try { mm = evalExpr(s) * baseFactor; } catch { return NaN; } }
      else return NaN;
    } else {
      mm = parseFloat(m[1]) * (m[2] ? SUFFIX[m[2]] : baseFactor);
    }
  }
  if (Number.isNaN(mm)) return NaN;
  return neg ? -mm : mm;
}

export function parseAngle(input: string | number) {
  const s = String(input).trim().replace('°', '');
  const v = parseFloat(s);
  return Number.isNaN(v) ? NaN : (v * Math.PI) / 180;
}
