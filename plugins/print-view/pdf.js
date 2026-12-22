// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Vector PDF output. PdfWriter assembles a PDF 1.4 file (pages, Helvetica text, JPEG images,
// colour hatch patterns, transparency, bookmarks); PdfCanvas is a drawing context with the part
// of the Canvas 2D API the painters use, so sheets are written by the same code that draws them
// on screen (src/views/painter.js, and a sheet's view), as lines, fills and text rather than pixels.
//
// A page is a virtual canvas of W x H "pixels" in which y grows downwards, as on screen; the page
// content starts with a matrix that maps it onto the page in points.

import { APP_NAME } from '../../src/plugin/ui.js';
                                                              

/** A CSS colour as PDF takes it: red, green and blue from 0 to 1, and its opacity. */
                                                      
/** A fill style that a PdfCanvas draws as a vector hatch (vectorPattern). */
                                                                               
/** No vector hatch: a gradient or a pattern of the canvas API, drawn black. */
                                                     
/** What fillStyle and strokeStyle take: a CSS colour, a vector hatch, or a gradient or pattern of the canvas API. */
                                                                                                             
/** What a hatch tile is drawn with, in paper mm (y down within the tile). */
                   
                                                             
                                  
                              
                                                                  
                                             
 
/** A hatch's tile: its size in paper mm, and how it is drawn. */
                                                                      
/** An object of the file: its text, a stream (its dictionary, left open for /Length, and its bytes), or one allocated and not yet set. */
                                                                                   
/** The document's information. */
                                                                                                                                
/** A resource the pages share: its name in them and its object. */
                                                   
/** A page: its size in points, what is drawn on it, its object and its bookmark's title. */
                                                                                                  
/** What the file takes as a picture: a canvas (anything else is left out). */
                                                                                                                    
/** The drawing state, which save() keeps and restore() brings back. */
                       
                                                                                                                      
                                                                                                                                      
                                                
              
 
/** Node's Buffer, where there is no window (the tests): the part of it read here. */
                                                                                                           

const enc = new TextEncoder();
const num = (v        ) => {
  if (!Number.isFinite(v)) return '0';
  const r = Math.round(v * 1000) / 1000;
  return Object.is(r, -0) ? '0' : String(r);
};

// ---------------------------------------------------------------- colours
const NAMED                               = { black: [0, 0, 0], white: [1, 1, 1], red: [1, 0, 0], green: [0, 0.5, 0], blue: [0, 0, 1], gray: [0.5, 0.5, 0.5], grey: [0.5, 0.5, 0.5] };

function hsl2rgb(h        , s        , l        ) {
  h = ((h % 360) + 360) % 360 / 360;
  const f = (n        ) => {
    const k = (n + h * 12) % 12;
    const a = s * Math.min(l, 1 - l);
    return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
  };
  return [f(0), f(8), f(4)];
}

/** A CSS colour as { rgb: [0..1 x3], a: 0..1 }, or null for none/transparent. */
export function parseColor(c         )                  {
  if (c == null) return null;
  const s = String(c).trim().toLowerCase();
  if (!s || s === 'none' || s === 'transparent') return null;
  if (s[0] === '#') {
    let h = s.slice(1);
    if (h.length === 3 || h.length === 4) h = h.split('').map((x) => x + x).join('');
    const v = (i        ) => parseInt(h.slice(i, i + 2), 16) / 255;
    if (h.length !== 6 && h.length !== 8) return { rgb: [0, 0, 0], a: 1 };
    return { rgb: [v(0), v(2), v(4)], a: h.length === 8 ? v(6) : 1 };
  }
  let m = /^rgba?\(([^)]+)\)$/.exec(s);
  if (m) {
    const raw = m[1].split(/[\s,/]+/).filter(Boolean);
    const ch = (x        ) => Math.min(1, Math.max(0, (x.endsWith('%') ? parseFloat(x) / 100 : parseFloat(x) / 255) || 0));
    const al = raw[3] == null ? 1 : raw[3].endsWith('%') ? parseFloat(raw[3]) / 100 : parseFloat(raw[3]);
    return { rgb: [ch(raw[0] || '0'), ch(raw[1] || '0'), ch(raw[2] || '0')], a: Math.min(1, Math.max(0, Number.isFinite(al) ? al : 1)) };
  }
  m = /^hsla?\(([^)]+)\)$/.exec(s);
  if (m) {
    const p = m[1].split(/[\s,/]+/).filter(Boolean);
    const h = parseFloat(p[0]), sat = parseFloat(p[1]) / 100, l = parseFloat(p[2]) / 100;
    let a = 1;
    if (p[3] != null) a = p[3].endsWith('%') ? parseFloat(p[3]) / 100 : parseFloat(p[3]);
    return { rgb: hsl2rgb(h || 0, sat || 0, l || 0), a };
  }
  if (NAMED[s]) return { rgb: NAMED[s], a: 1 };
  return { rgb: [0, 0, 0], a: 1 };
}

// ---------------------------------------------------------------- text
// WinAnsi (the standard fonts' encoding) for the characters outside Latin-1 that drawings use.
const WIN                                  = { 8364: 0x80, 8218: 0x82, 402: 0x83, 8222: 0x84, 8230: 0x85, 8224: 0x86, 8225: 0x87, 710: 0x88, 8240: 0x89, 352: 0x8a, 8249: 0x8b, 338: 0x8c, 381: 0x8e, 8216: 0x91, 8217: 0x92, 8220: 0x93, 8221: 0x94, 8226: 0x95, 8211: 0x96, 8212: 0x97, 732: 0x98, 8482: 0x99, 353: 0x9a, 8250: 0x9b, 339: 0x9c, 382: 0x9e, 376: 0x9f };
const SUBST                           = { '−': '-', '≤': '<=', '≥': '>=', '→': '->', '←': '<-', '∅': 'O', 'φ': 'phi', ' ': ' ', ' ': ' ', ' ': ' ' };

export function winAnsi(str         ) {
  const out           = [];
  for (const ch of String(str)) {
    if (SUBST[ch]) { for (const c of SUBST[ch]) out.push(c.charCodeAt(0)); continue; }
    const cp = ch.codePointAt(0) ?? 0;
    if ((cp >= 0x20 && cp <= 0x7e) || (cp >= 0xa0 && cp <= 0xff)) out.push(cp);
    else if (WIN[cp]) out.push(WIN[cp]);
    else if (cp === 9) out.push(0x20);
    else out.push(0x3f);
  }
  return out;
}

const hex2 = (b        ) => b.toString(16).padStart(2, '0');
const hexString = (bytes          ) => `<${bytes.map(hex2).join('')}>`;
// A text string for the document information or bookmarks (UTF-16BE when it is not plain ASCII).
function pdfText(s        ) {
  s = String(s ?? '');
  if (/^[\x20-\x7e]*$/.test(s)) return `(${s.replace(/[\\()]/g, (c) => `\\${c}`)})`;
  const u = [0xfe, 0xff];
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); u.push(c >> 8, c & 255); }
  return hexString(u);
}

// Helvetica's advance widths (per 1000 em) for when there is no browser to measure text.
const HELV = [278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584];
function helvWidth(codes          , bold         ) {
  let w = 0;
  for (const c of codes) w += (c >= 32 && c <= 126 ? HELV[c - 32] : 556) * (bold ? 1.04 : 1);
  return w / 1000;
}

let measureCtx                                          = null;
function measurer() {
  if (measureCtx !== null) return measureCtx;
  try {
    const c = typeof document !== 'undefined' ? document.createElement('canvas') : null;
    measureCtx = c ? c.getContext('2d') : false;
  } catch { measureCtx = false; }
  return measureCtx;
}

// Where the alphabetic baseline sits below the y given for each canvas textBaseline, per em.
let baseOffsets                                        = null;
function baselineOffsets() {
  if (baseOffsets) return baseOffsets;
  baseOffsets = { top: 0.81, hanging: 0.72, middle: 0.31, alphabetic: 0, ideographic: -0.19, bottom: -0.19 };
  const m = measurer();
  if (!m) return baseOffsets;
  try {
    m.font = '100px Arial, Helvetica, sans-serif';
    m.textBaseline = 'alphabetic';
    const ref = m.measureText('H').actualBoundingBoxAscent;
    for (const b of ['top', 'hanging', 'middle', 'ideographic', 'bottom']         ) {
      m.textBaseline = b;
      const a = m.measureText('H').actualBoundingBoxAscent;
      if (Number.isFinite(a) && Number.isFinite(ref)) baseOffsets[b] = (ref - a) / 100;
    }
    m.textBaseline = 'alphabetic';
  } catch { /* keep the defaults */ }
  return baseOffsets;
}

function parseFont(font         ) {
  const s = String(font || '10px sans-serif');
  const m = /([\d.]+)px/.exec(s);
  const size = m ? parseFloat(m[1]) : 10;
  const w = /(?:^|\s)(bold|bolder|[6-9]00)(?:\s|$)/.exec(s);
  return { size, bold: !!w, italic: /(?:^|\s)(italic|oblique)(?:\s|$)/.test(s), css: s };
}

// ---------------------------------------------------------------- hatch patterns (paper mm)
// The tiles src/views/painter.js draws, in paper millimetres (y down within the tile).
export const PATTERN_TILES                                     = {
  diag: { s: 2, draw: (o, s) => { o.line(0, s, s, 0); o.line(-s / 2, s / 2, s / 2, -s / 2); o.line(s / 2, s + s / 2, s + s / 2, s / 2); } },
  cross: { s: 2, draw: (o, s) => { o.line(0, s, s, 0); o.line(0, 0, s, s); } },
  concrete: {
    s: 7,
    draw: (o, s) => {
      for (const [x, y] of [[3, 4], [17, 6], [9, 14], [22, 19], [5, 23], [14, 25], [25, 11]]) o.dot((x * s) / 28, (y * s) / 28, 0.175);
      const tri = (x        , y        , r        ) => o.poly([[x, y - r], [x + r, y + 0.8 * r], [x - r, y + r * 0.8]]);
      tri((11 * s) / 28, (6 * s) / 28, 0.45); tri((21 * s) / 28, (24 * s) / 28, 0.4);
    },
  },
  sand: { s: 3.5, draw: (o, s) => { for (const [x, y] of [[2, 3], [9, 5], [5, 10], [12, 12]]) o.dot((x * s) / 14, (y * s) / 14, 0.14); } },
  insul: { s: 2, draw: (o, s) => o.polyline([[0, s * 0.2], [s / 2, s * 0.8], [s, s * 0.2]]) },
  wood: {
    s: 4,
    draw: (o, s) => {
      o.curve([0, s * 0.3], [s * 0.3, s * 0.1], [s * 0.6, s * 0.5], [s, s * 0.3]);
      o.curve([0, s * 0.8], [s * 0.4, s * 0.6], [s * 0.7, 0.95 * s], [s, s * 0.8]);
    },
  },
  earth: { s: 4, draw: (o, s) => { o.line(0, s, s, 0); o.line(0, s * 0.5, s * 0.5, 0); o.dot(s * 0.75, s * 0.75, 0.175); } },
};

/** A fill style that a PdfCanvas draws as a vector hatch (see painter.js). */
export const vectorPattern = (pat        , color        )                => ({ pdfPattern: true, pat, color });

// ---------------------------------------------------------------- the file
export class PdfWriter {
  /** The objects of the standard fonts, by their name in the pages (F1 to F4). */
                                               
  /** Transparency, by fill and stroke opacity. */
                                            
  /** Pictures, by what they were drawn from. */
                                                   
                        
  /** The file's objects; object n is objs[n - 1]. */
                            
  /** The bookmarks: one per page with a title. */
                                                      
                           
                           
  /** Hatches, by pattern and colour. */
                                             
                         
  constructor(meta          = {}) {
    this.meta = meta;
    this.objs = [];
    this.pages = [];
    this.fontRefs = {};
    this.images = new Map(); // source -> { name, ref }
    this.gstates = new Map(); // key -> { name, ref }
    this.patterns = new Map(); // key -> { name, ref }
    this.pagesRef = this.alloc();
    this.resRef = this.alloc();
    this.outline = [];
  }

  alloc() { this.objs.push(null); return this.objs.length; }
  set(n        , obj           ) { this.objs[n - 1] = obj; return n; }
  add(obj           ) { return this.set(this.alloc(), obj); }

  font(bold         , italic = false) {
    // italic (schedule Table Style) is Helvetica's oblique cut: F3, and F4 when also bold
    const key = italic ? (bold ? 'F4' : 'F3') : bold ? 'F2' : 'F1';
    const base = italic ? (bold ? 'Helvetica-BoldOblique' : 'Helvetica-Oblique') : bold ? 'Helvetica-Bold' : 'Helvetica';
    if (!this.fontRefs[key]) this.fontRefs[key] = this.add(`<< /Type /Font /Subtype /Type1 /BaseFont /${base} /Encoding /WinAnsiEncoding >>`);
    return key;
  }

  gstate(fillA        , strokeA        ) {
    const key = `${num(fillA)}|${num(strokeA)}`;
    let g = this.gstates.get(key);
    if (!g) {
      g = { name: `G${this.gstates.size + 1}`, ref: this.add(`<< /Type /ExtGState /ca ${num(fillA)} /CA ${num(strokeA)} >>`) };
      this.gstates.set(key, g);
    }
    return g.name;
  }

  // A colour tiling pattern for a hatch, sized in paper mm and anchored at the page origin.
  pattern(pat        , color         ) {
    const tile = PATTERN_TILES[pat];
    if (!tile) return null;
    const c = parseColor(color) || { rgb: [0.3, 0.3, 0.3], a: 1 };
    const key = `${pat}|${c.rgb.map(num).join(',')}`;
    let p = this.patterns.get(key);
    if (p) return p.name;
    const k = 72 / 25.4;
    const s = tile.s * k;
    const ops = [`${c.rgb.map(num).join(' ')} RG ${c.rgb.map(num).join(' ')} rg 0.425 w 1 J 1 j`, `1 0 0 -1 0 ${num(s)} cm`];
    const P = (x        , y        ) => `${num(x * k)} ${num(y * k)}`;
    tile.draw({
      line: (x0, y0, x1, y1) => ops.push(`${P(x0, y0)} m ${P(x1, y1)} l S`),
      polyline: (pts) => ops.push(`${pts.map((q, i) => `${P(q[0], q[1])} ${i ? 'l' : 'm'}`).join(' ')} S`),
      poly: (pts) => ops.push(`${pts.map((q, i) => `${P(q[0], q[1])} ${i ? 'l' : 'm'}`).join(' ')} h S`),
      curve: (a, b, cc, d) => ops.push(`${P(a[0], a[1])} m ${P(b[0], b[1])} ${P(cc[0], cc[1])} ${P(d[0], d[1])} c S`),
      dot: (x, y, r) => ops.push(`${circlePath(x * k, y * k, r * k)} f`),
    }, tile.s);
    const data = enc.encode(ops.join('\n'));
    const ref = this.add({ dict: `<< /Type /Pattern /PatternType 1 /PaintType 1 /TilingType 1 /BBox [0 0 ${num(s)} ${num(s)}] /XStep ${num(s)} /YStep ${num(s)} /Resources << >>`, data });
    p = { name: `P${this.patterns.size + 1}`, ref };
    this.patterns.set(key, p);
    return p.name;
  }

  // A canvas (or image) as a JPEG image XObject; the same source is stored once.
  image(src                ) {
    let im = this.images.get(src);
    if (im) return im;
    let bytes                    = null;
    const w = src.width, h = src.height;
    try {
      const url = src.toDataURL('image/jpeg', 0.92);
      const b64 = url.slice(url.indexOf(',') + 1);
      const bin = typeof atob === 'function' ? atob(b64) : Buffer.from(b64, 'base64').toString('binary');
      bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    } catch { return null; }
    if (!bytes || !w || !h) return null;
    const ref = this.add({ dict: `<< /Type /XObject /Subtype /Image /Width ${w} /Height ${h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode`, data: bytes, raw: true });
    im = { name: `Im${this.images.size + 1}`, ref };
    this.images.set(src, im);
    return im;
  }

  /** A new page wMM x hMM; returns a PdfCanvas of (wMM*ppm) x (hMM*ppm) virtual pixels. A page with a title (not null or empty) has a bookmark. */
  page(wMM        , hMM        , ppm        , title                ) {
    const k = 72 / 25.4;
    const wpt = wMM * k, hpt = hMM * k;
    const ctx = new PdfCanvas(this, wMM * ppm, hMM * ppm, k / ppm, hpt);
    const pg          = { wpt, hpt, ctx, ref: this.alloc(), title };
    this.pages.push(pg);
    if (title) this.outline.push({ title, page: pg });
    return ctx;
  }

  async toBytes()                      {
    const deflate = await deflater();
    for (const pg of this.pages) {
      const raw = enc.encode(pg.ctx.content());
      const z = deflate ? await deflate(raw) : null;
      const contRef = this.add({ dict: z ? '<< /Filter /FlateDecode' : '<<', data: z || raw });
      this.set(pg.ref, `<< /Type /Page /Parent ${this.pagesRef} 0 R /MediaBox [0 0 ${num(pg.wpt)} ${num(pg.hpt)}] /Resources ${this.resRef} 0 R /Contents ${contRef} 0 R >>`);
    }
    this.set(this.pagesRef, `<< /Type /Pages /Kids [${this.pages.map((p) => `${p.ref} 0 R`).join(' ')}] /Count ${this.pages.length} >>`);
    const dictOf = (m                           ) => [...m.values()].map((x) => `/${x.name} ${x.ref} 0 R`).join(' ');
    this.font(false); this.font(true);
    this.set(this.resRef, `<< /ProcSet [/PDF /Text /ImageC] /Font << ${Object.entries(this.fontRefs).map(([k, r]) => `/${k} ${r} 0 R`).join(' ')} >> /XObject << ${dictOf(this.images)} >> /ExtGState << ${dictOf(this.gstates)} >> /Pattern << ${dictOf(this.patterns)} >> >>`);
    // bookmarks: one per page that has a title
    let outlinesRef                = null;
    if (this.outline.length) {
      outlinesRef = this.alloc();
      const refs = this.outline.map(() => this.alloc());
      this.outline.forEach((o, i) => {
        this.set(refs[i], `<< /Title ${pdfText(o.title)} /Parent ${outlinesRef} 0 R${i ? ` /Prev ${refs[i - 1]} 0 R` : ''}${i < refs.length - 1 ? ` /Next ${refs[i + 1]} 0 R` : ''} /Dest [${o.page.ref} 0 R /Fit] >>`);
      });
      this.set(outlinesRef, `<< /Type /Outlines /First ${refs[0]} 0 R /Last ${refs[refs.length - 1]} 0 R /Count ${refs.length} >>`);
    }
    const catalog = this.add(`<< /Type /Catalog /Pages ${this.pagesRef} 0 R${outlinesRef ? ` /Outlines ${outlinesRef} 0 R /PageMode /UseOutlines` : ''} >>`);
    const d = this.meta.date || new Date();
    const pd = (x        ) => String(x).padStart(2, '0');
    const when = `D:${d.getFullYear()}${pd(d.getMonth() + 1)}${pd(d.getDate())}${pd(d.getHours())}${pd(d.getMinutes())}${pd(d.getSeconds())}`;
    const info = this.add(`<< /Title ${pdfText(this.meta.title || '')} /Author ${pdfText(this.meta.author || '')} /Subject ${pdfText(this.meta.subject || '')} /Keywords ${pdfText(this.meta.keywords || '')} /Creator ${pdfText(this.meta.creator || APP_NAME)} /Producer ${pdfText(APP_NAME)} /CreationDate (${when}) /ModDate (${when}) >>`);

    const parts               = [];
    let len = 0;
    const push = (u8            ) => { parts.push(u8); len += u8.length; };
    push(enc.encode('%PDF-1.4\n'));
    push(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));
    const offsets           = [];
    this.objs.forEach((o, i) => {
      offsets[i] = len;
      if (o == null) { push(enc.encode(`${i + 1} 0 obj\nnull\nendobj\n`)); return; }
      if (typeof o === 'string') { push(enc.encode(`${i + 1} 0 obj\n${o}\nendobj\n`)); return; }
      push(enc.encode(`${i + 1} 0 obj\n${o.dict} /Length ${o.data.length} >>\nstream\n`));
      push(o.data);
      push(enc.encode('\nendstream\nendobj\n'));
    });
    const xref = len;
    let x = `xref\n0 ${this.objs.length + 1}\n0000000000 65535 f \n`;
    for (const off of offsets) x += `${String(off).padStart(10, '0')} 00000 n \n`;
    const idHex = [...enc.encode(`${this.meta.title || ''}${when}${len}`)].slice(0, 16).map(hex2).join('').padEnd(32, '0');
    x += `trailer\n<< /Size ${this.objs.length + 1} /Root ${catalog} 0 R /Info ${info} 0 R /ID [<${idHex}> <${idHex}>] >>\nstartxref\n${xref}\n%%EOF\n`;
    push(enc.encode(x));
    const out = new Uint8Array(len);
    let p = 0;
    for (const u of parts) { out.set(u, p); p += u.length; }
    return out;
  }
}

// zlib (FlateDecode) through the platform's CompressionStream, when there is one.
async function deflater() {
  if (typeof CompressionStream === 'undefined') return null;
  return async (u8                         ) => {
    try {
      const cs = new CompressionStream('deflate');
      const out = new Response(new Blob([u8]).stream().pipeThrough(cs));
      return new Uint8Array(await out.arrayBuffer());
    } catch { return null; }
  };
}

function circlePath(cx        , cy        , r        ) {
  const k = 0.5522847498 * r;
  return `${num(cx + r)} ${num(cy)} m ${num(cx + r)} ${num(cy + k)} ${num(cx + k)} ${num(cy + r)} ${num(cx)} ${num(cy + r)} c `
    + `${num(cx - k)} ${num(cy + r)} ${num(cx - r)} ${num(cy + k)} ${num(cx - r)} ${num(cy)} c `
    + `${num(cx - r)} ${num(cy - k)} ${num(cx - k)} ${num(cy - r)} ${num(cx)} ${num(cy - r)} c `
    + `${num(cx + k)} ${num(cy - r)} ${num(cx + r)} ${num(cy - k)} ${num(cx + r)} ${num(cy)} c h`;
}

// ---------------------------------------------------------------- the drawing context
const DEFAULTS = ()              => ({
  fillStyle: '#000', strokeStyle: '#000', lineWidth: 1, dash: [], dashOffset: 0, font: '10px sans-serif',
  textAlign: 'start', textBaseline: 'alphabetic', globalAlpha: 1, lineCap: 'butt', lineJoin: 'miter',
  m: [1, 0, 0, 1, 0, 0],
});

export class PdfCanvas                         {
  /** The size of the page in virtual pixels, as a canvas's context gives its canvas. */
                                                    
  /** The current point, or null. */
                              
                         
  /** Always true: painters draw for print where they ask (no raster patterns, no see-through white). */
                            
  /** The page's content stream, one operator line each. */
                        
  /** The path being made, as operators. */
                         
  /** Where the current subpath starts, or null. */
                              
                          
                               
                        
                            
  constructor(writer           , width        , height        , ptPerPx        , pageHeightPt        ) {
    this.writer = writer;
    this.isVector = true;
    this.width = width;
    this.height = height;
    this.canvas = { width, height };
    this.ops = [`q ${num(ptPerPx)} 0 0 ${num(-ptPerPx)} 0 ${num(pageHeightPt)} cm`];
    this.st = DEFAULTS();
    this.stack = [];
    this.path = [];
    this.cp = null; // current point
    this.sp = null; // subpath start
  }

  content() { return `${this.ops.join('\n')}\nQ\n`; }

  // ---- state
  get fillStyle() { return this.st.fillStyle; } set fillStyle(v) { this.st.fillStyle = v; }
  get strokeStyle() { return this.st.strokeStyle; } set strokeStyle(v) { this.st.strokeStyle = v; }
  get lineWidth() { return this.st.lineWidth; } set lineWidth(v) { if (Number.isFinite(v) && v > 0) this.st.lineWidth = v; }
  get font() { return this.st.font; } set font(v) { this.st.font = v; }
  get textAlign() { return this.st.textAlign; } set textAlign(v) { this.st.textAlign = v; }
  get textBaseline() { return this.st.textBaseline; } set textBaseline(v) { this.st.textBaseline = v; }
  get globalAlpha() { return this.st.globalAlpha; } set globalAlpha(v) { if (Number.isFinite(v)) this.st.globalAlpha = Math.min(1, Math.max(0, v)); }
  get lineCap() { return this.st.lineCap; } set lineCap(v) { this.st.lineCap = v; }
  get lineJoin() { return this.st.lineJoin; } set lineJoin(v) { this.st.lineJoin = v; }
  get lineDashOffset() { return this.st.dashOffset; } set lineDashOffset(v) { this.st.dashOffset = v || 0; }
  setLineDash(d                             ) { this.st.dash = (d || []).filter((x) => Number.isFinite(x) && x >= 0); }
  getLineDash() { return [...this.st.dash]; }
  // the vector painters ask for this instead of a raster pattern
  vectorPattern(pat        , color        ) { return vectorPattern(pat, color); }

  save() { this.stack.push({ ...this.st, dash: [...this.st.dash], m: [...this.st.m] }); this.ops.push('q'); }
  restore() { const st = this.stack.pop(); if (!st) return; this.st = st; this.ops.push('Q'); }

  // ---- transforms (applied by PDF; m is kept for measuring only)
  transform(a        , b        , c        , d        , e        , f        ) {
    this.ops.push(`${num(a)} ${num(b)} ${num(c)} ${num(d)} ${num(e)} ${num(f)} cm`);
    const m = this.st.m;
    this.st.m = [m[0] * a + m[2] * b, m[1] * a + m[3] * b, m[0] * c + m[2] * d, m[1] * c + m[3] * d, m[0] * e + m[2] * f + m[4], m[1] * e + m[3] * f + m[5]];
  }
  translate(x        , y        ) { this.transform(1, 0, 0, 1, x, y); }
  rotate(a        ) { const c = Math.cos(a), s = Math.sin(a); this.transform(c, s, -s, c, 0, 0); }
  scale(x        , y        ) { this.transform(x, 0, 0, y, 0, 0); }
  setTransform() { /* sheets never reset the transform; ignored */ }
  resetTransform() {}

  // ---- paths
  beginPath() { this.path = []; this.cp = null; this.sp = null; }
  moveTo(x        , y        ) { this.path.push(`${num(x)} ${num(y)} m`); this.cp = [x, y]; this.sp = [x, y]; }
  lineTo(x        , y        ) { if (!this.cp) { this.moveTo(x, y); return; } this.path.push(`${num(x)} ${num(y)} l`); this.cp = [x, y]; }
  closePath() { if (this.cp) { this.path.push('h'); this.cp = this.sp; } }
  bezierCurveTo(x1        , y1        , x2        , y2        , x        , y        ) {
    if (!this.cp) this.moveTo(x1, y1);
    this.path.push(`${num(x1)} ${num(y1)} ${num(x2)} ${num(y2)} ${num(x)} ${num(y)} c`);
    this.cp = [x, y];
  }
  quadraticCurveTo(qx        , qy        , x        , y        ) {
    if (!this.cp) this.moveTo(qx, qy);
    const [x0, y0] = this.cp ?? [qx, qy];
    this.bezierCurveTo(x0 + (2 / 3) * (qx - x0), y0 + (2 / 3) * (qy - y0), x + (2 / 3) * (qx - x), y + (2 / 3) * (qy - y), x, y);
  }
  rect(x        , y        , w        , h        ) { this.path.push(`${num(x)} ${num(y)} ${num(w)} ${num(h)} re`); this.cp = [x, y]; this.sp = [x, y]; }
  arc(cx        , cy        , r        , a0        , a1        , ccw = false) {
    if (!(r >= 0)) return;
    const TAU = Math.PI * 2;
    let sweep        ;
    if (!ccw) {
      if (a1 - a0 >= TAU) sweep = TAU;
      else { sweep = (a1 - a0) % TAU; if (sweep < 0) sweep += TAU; }
    } else if (a0 - a1 >= TAU) sweep = -TAU;
    else { sweep = -((a0 - a1) % TAU); if (sweep > 0) sweep -= TAU; }
    const sx = cx + r * Math.cos(a0), sy = cy + r * Math.sin(a0);
    if (this.cp) this.lineTo(sx, sy); else this.moveTo(sx, sy);
    const n = Math.max(1, Math.ceil(Math.abs(sweep) / (Math.PI / 2) - 1e-9));
    const da = sweep / n;
    const k = (4 / 3) * Math.tan(da / 4);
    let a = a0;
    for (let i = 0; i < n; i++) {
      const b = a + da;
      const c0 = Math.cos(a), s0 = Math.sin(a), c1 = Math.cos(b), s1 = Math.sin(b);
      this.bezierCurveTo(cx + r * (c0 - k * s0), cy + r * (s0 + k * c0), cx + r * (c1 + k * s1), cy + r * (s1 - k * c1), cx + r * c1, cy + r * s1);
      a = b;
    }
  }
  ellipse(cx        , cy        , rx        , ry        , rot = 0, a0 = 0, a1 = Math.PI * 2, ccw = false) {
    // an arc of the unit circle, its points scaled, turned and moved here
    const c = Math.cos(rot), s = Math.sin(rot);
    const T = (x        , y        )                   => [cx + (x * rx) * c - (y * ry) * s, cy + (x * rx) * s + (y * ry) * c];
    const sub = new PdfCanvas(this.writer, 1, 1, 1, 0);
    sub.arc(0, 0, 1, a0, a1, ccw);
    for (const op of sub.path) {
      const t = op.split(' ');
      const k = t.pop();
      const v = t.map(Number);
      const pts                     = [];
      for (let i = 0; i < v.length; i += 2) pts.push(T(v[i], v[i + 1]));
      if (k === 'm') { if (this.cp) this.lineTo(...pts[0]); else this.moveTo(...pts[0]); }
      else if (k === 'l') this.lineTo(...pts[0]);
      else if (k === 'c') this.bezierCurveTo(...pts[0], ...pts[1], ...pts[2]);
    }
  }

  // ---- painting
  color(style            , stroke         ) {
    if (style && typeof style === 'object' && style.pdfPattern) {
      const name = this.writer.pattern(style.pat, style.color);
      if (!name) return null;
      return { op: stroke ? `/Pattern CS /${name} SCN` : `/Pattern cs /${name} scn`, a: 1 };
    }
    const c = parseColor(typeof style === 'string' ? style : '#000');
    if (!c) return null;
    return { op: `${c.rgb.map(num).join(' ')} ${stroke ? 'RG' : 'rg'}`, a: c.a };
  }

  alphaOp(fillA        , strokeA        ) {
    if (fillA >= 0.999 && strokeA >= 0.999) return '';
    return `/${this.writer.gstate(fillA, strokeA)} gs`;
  }

  fill(rule                 ) {
    if (!this.path.length) return;
    const c = this.color(this.st.fillStyle, false);
    if (!c) return;
    const a = c.a * this.st.globalAlpha;
    if (a <= 0.001) return;
    const g = this.alphaOp(a, 1);
    this.ops.push(`${g ? 'q ' : ''}${g} ${c.op}\n${this.path.join(' ')} ${rule === 'evenodd' ? 'f*' : 'f'}${g ? ' Q' : ''}`);
  }

  stroke() {
    if (!this.path.length) return;
    const c = this.color(this.st.strokeStyle, true);
    if (!c) return;
    const a = c.a * this.st.globalAlpha;
    if (a <= 0.001) return;
    const g = this.alphaOp(1, a);
    const cap = { butt: 0, round: 1, square: 2 }[this.st.lineCap] ?? 0;
    const join = { miter: 0, round: 1, bevel: 2 }[this.st.lineJoin] ?? 0;
    const dash = this.st.dash.length && this.st.dash.some((x) => x > 0) ? `[${(this.st.dash.length % 2 ? [...this.st.dash, ...this.st.dash] : this.st.dash).map(num).join(' ')}] ${num(this.st.dashOffset)} d` : '[] 0 d';
    this.ops.push(`q ${g} ${c.op} ${num(this.st.lineWidth)} w ${cap} J ${join} j ${dash}\n${this.path.join(' ')} S Q`);
  }

  clip(rule                 ) {
    if (!this.path.length) return;
    this.ops.push(`${this.path.join(' ')} ${rule === 'evenodd' ? 'W*' : 'W'} n`);
  }

  fillRect(x        , y        , w        , h        ) { const keep                                               = [this.path, this.cp, this.sp]; this.beginPath(); this.rect(x, y, w, h); this.fill(); [this.path, this.cp, this.sp] = keep; }
  strokeRect(x        , y        , w        , h        ) { const keep                                               = [this.path, this.cp, this.sp]; this.beginPath(); this.rect(x, y, w, h); this.stroke(); [this.path, this.cp, this.sp] = keep; }
  clearRect() { /* pages start blank */ }

  drawImage(img                , ...a          ) {
    let dx        , dy        , dw        , dh        ;
    if (a.length >= 8) [, , , , dx, dy, dw, dh] = a;
    else if (a.length >= 4) [dx, dy, dw, dh] = a;
    else { [dx, dy] = a; dw = img.width; dh = img.height; }
    const im = this.writer.image(img);
    if (!im) return;
    const g = this.alphaOp(this.st.globalAlpha, this.st.globalAlpha);
    this.ops.push(`q ${g} ${num(dw)} 0 0 ${num(-dh)} ${num(dx)} ${num(dy + dh)} cm /${im.name} Do Q`);
  }

  measureText(str         ) {
    const f = parseFont(this.st.font);
    const m = measurer();
    if (m) {
      m.font = f.css;
      const r = m.measureText(String(str));
      return { width: r.width, actualBoundingBoxAscent: r.actualBoundingBoxAscent, actualBoundingBoxDescent: r.actualBoundingBoxDescent };
    }
    return { width: helvWidth(winAnsi(str), f.bold) * f.size, actualBoundingBoxAscent: f.size * 0.72, actualBoundingBoxDescent: 0.21 * f.size };
  }

  fillText(str         , x        , y        ) {
    const s = String(str ?? '');
    if (!s.trim()) return;
    const c = this.color(this.st.fillStyle, false);
    if (!c) return;
    const f = parseFont(this.st.font);
    const fontKey = this.writer.font(f.bold, f.italic);
    const codes = winAnsi(s);
    const w = this.measureText(s).width;
    const al = this.st.textAlign;
    if (al === 'center') x -= w / 2;
    else if (al === 'right' || al === 'end') x -= w;
    y += (baselineOffsets()[this.st.textBaseline] ?? 0) * f.size;
    const a = c.a * this.st.globalAlpha;
    const g = this.alphaOp(a, 1);
    // the page is y-down: the text matrix flips the glyphs back upright
    this.ops.push(`q ${g} ${c.op} BT /${fontKey} ${num(f.size)} Tf 1 0 0 -1 ${num(x)} ${num(y)} Tm ${hexString(codes)} Tj ET Q`);
  }
  strokeText(str         , x        , y        ) { const k = this.st.fillStyle; this.st.fillStyle = this.st.strokeStyle; this.fillText(str, x, y); this.st.fillStyle = k; }

  createPattern() { return null; }
  createLinearGradient()                 { return { addColorStop() {} }; }
  getImageData() { return null; }
  putImageData() {}
}
