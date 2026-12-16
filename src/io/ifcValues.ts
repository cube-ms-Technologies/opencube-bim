// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Values IFC export passes hand the writer (ifc.export.register and ifc.export.element in
// src/kernel/api.js), STEP real formatting and deterministic GlobalIds. Kept in core rather than
// in plugins/io-ifc-export so a class's plugin can write its pass without depending on it.

// ------------------------------------------------------------------ property sets
// Every property set the app writes uses this prefix (psetName('MEP') is 'openCUBE_MEP'); see
// docs/IFC-PROJECT-FILE.md.
export const PSET_PREFIX = 'openCUBE_';
export const psetName = (name: string) => PSET_PREFIX + name;

// ------------------------------------------------------------------ GUIDs
const GUID_CHARS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz_$';

function cyrb128(str: string): [number, number, number, number] {
  let h1 = 1779033703, h2 = 3144134277, h3 = 1013904242, h4 = 2773480762;
  for (let i = 0; i < str.length; i++) {
    const k = str.charCodeAt(i);
    h1 = h2 ^ Math.imul(h1 ^ k, 597399067);
    h2 = h3 ^ Math.imul(h2 ^ k, 2869860233);
    h3 = h4 ^ Math.imul(h3 ^ k, 951274213);
    h4 = h1 ^ Math.imul(h4 ^ k, 2716044179);
  }
  h1 = Math.imul(h3 ^ (h1 >>> 18), 597399067);
  h2 = Math.imul(h4 ^ (h2 >>> 22), 2869860233);
  h3 = Math.imul(h1 ^ (h3 >>> 17), 951274213);
  h4 = Math.imul(h2 ^ (h4 >>> 19), 2716044179);
  h1 ^= h2 ^ h3 ^ h4; h2 ^= h1; h3 ^= h1; h4 ^= h1;
  return [h1 >>> 0, h2 >>> 0, h3 >>> 0, h4 >>> 0];
}

// 22-character IFC GlobalId (compressed 128-bit UUID) from any seed string.
export function ifcGuid(seed: string): string {
  const bytes: number[] = [];
  for (const v of cyrb128(seed)) bytes.push((v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255);
  bytes[6] = (bytes[6] & 0x0f) | 0x40; // UUID version 4
  bytes[8] = (bytes[8] & 0x3f) | 0x80; // RFC 4122 variant
  const b64 = (v: number, l: number) => {
    let s = '';
    for (let i = 0; i < l; i++) { s = GUID_CHARS[v % 64] + s; v = Math.floor(v / 64); }
    return s;
  };
  let out = b64(bytes[0], 2);
  for (let i = 1; i < 16; i += 3) out += b64(bytes[i] * 65536 + bytes[i + 1] * 256 + bytes[i + 2], 4);
  return out;
}

// ------------------------------------------------------------------ values
export const E = (v: string): IfcEnum => ({ enumv: v });
export const I = (v: number): IfcInt => ({ int: v });
export const T = <V>(type: string, v: V): IfcTyped<V> => ({ typed: type, v });
export const bool = (b: unknown) => T('IFCBOOLEAN', !!b);
export const label = (s: unknown) => T('IFCLABEL', String(s ?? ''));
export const ident = (s: unknown) => T('IFCIDENTIFIER', String(s ?? ''));

export function real(v: number): string {
  if (!Number.isFinite(v)) v = 0;
  const r = Math.round(v * 1e5) / 1e5;
  if (r === 0) return '0.';
  let s = String(r);
  if (/e/i.test(s)) {
    s = r.toExponential().toUpperCase().replace('E+', 'E');
    if (!/\.\d*E/.test(s)) s = s.replace('E', '.E');
  } else if (!s.includes('.')) s += '.';
  return s;
}

/** An enumeration value, written .VALUE. (E). */
export interface IfcEnum { enumv: string }
/** An INTEGER, written as a whole number (I). */
export interface IfcInt { int: number }
/** A value of a named defined type, written TYPE(value), as IFCLABEL('Wall') (T). */
export interface IfcTyped<V = unknown> { typed: string; v: V }
