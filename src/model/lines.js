// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Dash patterns, line weights (pens) and line styles (File > Settings).
//
// Patterns are dash / space / dot segments in paper millimetres, drawn at the view scale. Built-in
// patterns are fixed; the project's own are kept in the meta record 'linePatterns':
//   { id: 'linePatterns', patterns: [{ id, name, segs: [['dash', 3], ['space', 1.5], ['dot'], ['space', 1]] }] }
// Line styles give a line its weight (pens 1 to 16, each a printed width), colour and pattern.
// The built-in styles can be re-weighted, re-coloured and given another pattern (not renamed or deleted);
// the project's own styles are added, renamed and deleted. Meta record 'lineStyles':
//   { id: 'lineStyles', styles: [{ id, name, pen, color, pattern }], edits: { [builtinId]: { pen, color, pattern } } }
// Detail lines and model lines carry `lineStyle` (a style id). Legacy lines carry `weight` ('fine'
// ... 'cut'), `dash` ('', hidden, dash, center) and `color` instead, and draw from those (mapped by
// LEGACY_PEN and LEGACY_DASH) until a line style is chosen.
                                                               
                                    

/** A part of a dash pattern: a dash or a space with its length in paper millimetres, or a dot. */
                                                                       
/** A dash pattern: its id, its name and its parts. Built-in ones say so (builtin) where they are listed. */
                                                                                                
/** How a line looks: its pen (1 to 16), its colour and its dash pattern (a pattern id). */
                                                                         
/** A line style: a look with an id and a name. Built-in ones say so (builtin) where they are listed. */
                                                                                           
/** What the project changes of a built-in line style. */
                                              
/** A DXF linetype: its name, what it says of itself, and its parts in paper millimetres (a space negative, a dot 0). */
                                                                          
// the meta records the project's own patterns and styles are kept in
                                                                             
                                                                                                            

// Printed width of each pen in mm (ISO pen series, the usual metric line weights at 1:100).
export const PEN_MM = [0.1, 0.18, 0.25, 0.35, 0.5, 0.7, 1.0, 1.4, 2.0, 2.8, 3.5, 4.0, 5.0, 6.0, 7.0, 8.0];
export const clampPen = (p         ) => Math.min(16, Math.max(1, Math.round(Number(p) || 1)));
// The painter's width unit: four per printed mm (prints are drawn at four device pixels per unit
// per mm, so a pen prints at its width; on screen 0.25 mm is a 1 px line).
export const penWidth = (pen         ) => Math.max(0.5, PEN_MM[clampPen(pen) - 1] * 4);

export const SOLID = 'solid';
const SOLID_PATTERN              = { id: 'solid', name: 'Solid', segs: [] };
export const BUILTIN_PATTERNS                = [
  SOLID_PATTERN,
  { id: 'dash', name: 'Dash', segs: [['dash', 3], ['space', 1.5]] },
  { id: 'hidden', name: 'Hidden', segs: [['dash', 1.5], ['space', 1]] },
  { id: 'center', name: 'Center', segs: [['dash', 8], ['space', 1.5], ['dash', 1.5], ['space', 1.5]] },
  { id: 'dot', name: 'Dot', segs: [['dot'], ['space', 1]] },
  { id: 'dashdot', name: 'Dash Dot', segs: [['dash', 4], ['space', 1], ['dot'], ['space', 1]] },
  { id: 'dashdotdot', name: 'Dash Dot Dot', segs: [['dash', 4], ['space', 1], ['dot'], ['space', 1], ['dot'], ['space', 1]] },
  { id: 'longdash', name: 'Long Dash', segs: [['dash', 8], ['space', 2]] },
  { id: 'doubledash', name: 'Double Dash', segs: [['dash', 3], ['space', 1], ['dash', 3], ['space', 3]] },
  { id: 'tripledash', name: 'Triple Dash', segs: [['dash', 3], ['space', 1], ['dash', 3], ['space', 1], ['dash', 3], ['space', 3]] },
  { id: 'overhead', name: 'Overhead', segs: [['dash', 2], ['space', 1]] },
  { id: 'demolished', name: 'Demolished', segs: [['dash', 1], ['space', 1.5]] },
  { id: 'gridline', name: 'Grid Line', segs: [['dash', 12], ['space', 2], ['dash', 2], ['space', 2]] },
];
const BUILTIN_PAT = new Map(BUILTIN_PATTERNS.map((p) => [p.id, p]));

const THIN_STYLE            = { id: 'ls-thin', name: 'Thin Lines', pen: 1, color: '#000000', pattern: 'solid' };
export const BUILTIN_STYLES              = [
  THIN_STYLE,
  { id: 'ls-medium', name: 'Medium Lines', pen: 3, color: '#000000', pattern: 'solid' },
  { id: 'ls-wide', name: 'Wide Lines', pen: 5, color: '#000000', pattern: 'solid' },
  { id: 'ls-lines', name: 'Lines', pen: 1, color: '#000000', pattern: 'solid' },
  { id: 'ls-hidden', name: 'Hidden Lines', pen: 2, color: '#000000', pattern: 'hidden' },
  { id: 'ls-center', name: 'Center Lines', pen: 1, color: '#000000', pattern: 'center' },
  { id: 'ls-overhead', name: 'Overhead', pen: 1, color: '#000000', pattern: 'overhead' },
  { id: 'ls-beyond', name: 'Beyond', pen: 1, color: '#000000', pattern: 'solid' },
  { id: 'ls-demolished', name: 'Demolished', pen: 1, color: '#000000', pattern: 'demolished' },
];
// New detail and model lines: the same look as a legacy line with no weight.
export const DEFAULT_LINE_STYLE = 'ls-medium';

// Lines from older projects: their weight as a pen, their dash as a pattern.
export const LEGACY_PEN                         = { fine: 1, thin: 2, proj: 3, medium: 4, heavy: 5, cut: 6 };
export const LEGACY_DASH                         = { hidden: 'hidden', dash: 'dash', center: 'center', dot: 'dot' };

// ---------------------------------------------------------------- patterns
export function userPatterns(doc             )                { return (doc?.c.meta.get('linePatterns')                                  )?.patterns || []; }
export function linePatterns(doc             )                {
  return [...BUILTIN_PATTERNS.map((p) => ({ ...p, builtin: true })), ...userPatterns(doc)];
}
export function linePattern(doc                        , id                           )              {
  if (!id || id === SOLID) return SOLID_PATTERN;
  return BUILTIN_PAT.get(id) || userPatterns(doc).find((p) => p.id === id) || SOLID_PATTERN;
}

// A pattern's segments as alternating on / off lengths in paper mm (a dot is an on-length of 0).
export function patternOnOff(segs                                          )           {
  const out           = [];
  for (const [k, v] of segs || []) {
    const len = k === 'dot' ? 0 : Math.max(0, Number(v) || 0);
    const on = k !== 'space';
    if (out.length % 2 === (on ? 0 : 1)) out.push(len);
    else if (out.length) out[out.length - 1] += len; // two dashes or two spaces in a row merge
  }
  if (out.length % 2) out.push(0);
  return out;
}

// Dash lengths in model mm for a view at 1:scale (paper mm x scale), or null for a solid line.
export function patternMM(doc                        , id                           , scale = 100)                  {
  const p = linePattern(doc, id);
  if (!p.segs?.length) return null;
  const oo = patternOnOff(p.segs);
  if (!oo.length || oo.every((v) => v <= 0)) return null;
  return oo.map((v) => v * scale);
}

// Pattern rules: start with a dash or a dot, alternate with spaces, end with a space,
// lengths over zero (a dot has none).
export function validatePattern(segs                                          )                {
  if (!segs?.length) return 'Add at least a dash or dot and a space.';
  for (let i = 0; i < segs.length; i++) {
    const [k, v] = segs[i];
    const draw = k === 'dash' || k === 'dot';
    if (!['dash', 'dot', 'space'].includes(k)) return `Row ${i + 1}: choose Dash, Dot or Space.`;
    if (i % 2 === 0 && !draw) return `Row ${i + 1}: a pattern alternates dashes or dots with spaces, starting with a dash or dot.`;
    if (i % 2 === 1 && k !== 'space') return `Row ${i + 1}: a space must follow each dash or dot.`;
    if (k !== 'dot' && !(Number(v) > 0)) return `Row ${i + 1}: enter a length greater than zero.`;
    if (k !== 'dot' && Number(v) > 1000) return `Row ${i + 1}: lengths are in paper millimetres (up to 1000).`;
  }
  if (segs.length % 2) return 'End the pattern with a space.';
  return null;
}

// A DXF linetype for a pattern: name and element lengths in paper mm (negative = space, 0 = dot).
export function dxfLinetype(doc                        , id                           )                     {
  const p = linePattern(doc, id);
  if (!p.segs?.length) return null;
  const base = String(p.name).toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_|_$/g, '') || 'PATTERN';
  const name = BUILTIN_PAT.has(p.id) ? `CUBE_${base}` : `CUBE_${base}_${String(p.id).slice(-4).toUpperCase()}`;
  return { name, desc: p.name, els: p.segs.map(([k, v]) => (k === 'space' ? -Math.abs(Number(v) || 0) : k === 'dot' ? 0 : Math.abs(Number(v) || 0))) };
}

// ---------------------------------------------------------------- styles
export function lineStyles(doc             )              {
  const rec = doc?.c.meta.get('lineStyles')                                ;
  const edits = rec?.edits || {};
  return [...BUILTIN_STYLES.map((s) => ({ ...s, ...(edits[s.id] || {}), builtin: true })), ...(rec?.styles || [])];
}
export function lineStyle(doc                        , id        )            {
  const all = lineStyles(doc);
  return all.find((s) => s.id === id) || all.find((s) => s.id === 'ls-thin') || THIN_STYLE;
}
export const isLineStyle = (doc                        , id        ) => lineStyles(doc).some((s) => s.id === id);

// The look of a line from an older project (no lineStyle).
export function legacyLook(el               )           {
  return { pen: LEGACY_PEN[el.weight || 'proj'] || 3, color: el.color || '#000000', pattern: LEGACY_DASH[el.dash ?? ''] || SOLID };
}

// The style shown for a line: its own, or for an older line the built-in nearest its pattern and weight.
export function lineStyleOf(doc                        , el               )         {
  if (el.lineStyle && isLineStyle(doc, el.lineStyle)) return el.lineStyle;
  if (el.lineStyle) return 'ls-thin';
  const L = legacyLook(el);
  const all = lineStyles(doc).filter((s) => s.builtin);
  const same = all.filter((s) => s.pattern === L.pattern);
  const pool = same.length ? same : all.filter((s) => s.pattern === SOLID);
  return pool.reduce((b, s) => (Math.abs(s.pen - L.pen) < Math.abs(b.pen - L.pen) ? s : b), pool[0]).id;
}

// Display-list fields for a detail or model line in a view at 1:scale.
export function lineGraphics(doc                        , el               , scale = 100) {
  const s = el.lineStyle ? lineStyle(doc, el.lineStyle) : legacyLook(el);
  return { stroke: s.color || '#000000', w: penWidth(s.pen), dash: null, dashMM: patternMM(doc, s.pattern, scale), lt: dxfLinetype(doc, s.pattern), xc: true };
}

export function lineStyleOptions(doc             )                               {
  return lineStyles(doc).slice().sort((a, b) => a.name.localeCompare(b.name)).map((s) => [s.id, s.name]);
}
export function linePatternOptions(doc             )                               {
  return [[SOLID, 'Solid'], ...linePatterns(doc).filter((p) => p.id !== SOLID).sort((a, b) => a.name.localeCompare(b.name)).map((p)                   => [p.id, p.name])];
}

// ---------------------------------------------------------------- edits (inside doc.run)
function putMeta(doc     , id        , patch                         ) {
  if (doc.c.meta.has(id)) doc.patch('meta', id, patch);
  else doc.add('meta', { id, ...patch });
}

export function saveLinePatterns(doc     , patterns               ) {
  putMeta(doc, 'linePatterns', { patterns: structuredClone(patterns) });
  // styles on a pattern that is gone draw solid
  const ids = new Set([...BUILTIN_PATTERNS.map((p) => p.id), ...patterns.map((p) => p.id)]);
  const rec = doc.c.meta.get('lineStyles')                                ;
  if (!rec) return;
  const fix =                          (s   )    => (s.pattern && !ids.has(s.pattern) ? { ...s, pattern: SOLID } : s);
  const styles = (rec.styles || []).map(fix);
  const edits = Object.fromEntries(Object.entries(rec.edits || {}).map(([k, v]) => [k, fix(v)]));
  if (JSON.stringify(styles) !== JSON.stringify(rec.styles || []) || JSON.stringify(edits) !== JSON.stringify(rec.edits || {})) putMeta(doc, 'lineStyles', { styles, edits });
}

// styles: the project's own; edits: changes to built-ins; moved: { deletedStyleId: replacementId }.
export function saveLineStyles(doc     , styles             , edits                                = {}, moved                         = {}) {
  putMeta(doc, 'lineStyles', { styles: structuredClone(styles), edits: structuredClone(edits) });
  const keep = new Set([...BUILTIN_STYLES.map((s) => s.id), ...styles.map((s) => s.id)]);
  for (const el of [...doc.elements()]) {
    if (!el.lineStyle || keep.has(el.lineStyle)) continue;
    let to = moved[el.lineStyle];
    while (to && moved[to] && !keep.has(to)) to = moved[to];
    doc.setEl(el.id, { lineStyle: keep.has(to) ? to : 'ls-thin' });
  }
}

// How many elements use each style (Line Styles' delete asks where they go).
export function styleUsage(doc     )                      {
  const n = new Map                ();
  for (const el of doc.elements()) if (el.lineStyle) n.set(el.lineStyle, (n.get(el.lineStyle) || 0) + 1);
  return n;
}
