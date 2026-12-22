// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Letter outlines for 3D Text. In the browser the browser's own fonts are traced: each
// character is drawn large on a canvas, its edge followed (marching squares, with sub-pixel
// interpolation) and simplified, so any installed or web font works with no font files. Without
// a canvas (Node tests) letters fall back to plain blocks with the same layout rules.
// Glyph outlines are in em units: x from the pen position, y up from the baseline.
                                                   
                                                    
import { entryIn } from '../../src/plugin/model.js';

/** How 3D Text is set: its font, capital height (mm), weight and slant, and how its lines align ('left', 'center', 'right'). */
                                                                                                       
/** What a letter's outline depends on: the font, its weight and slant. */
                                                                   
/** A letter: its outlines in em, and how far it moves the pen. */
                                                       
/** A letter's outline in a laid out text (mm), with the letter's span along its line. */
                                                                     

export const MODEL_TEXT_FONTS = ['Arial', 'DM Sans', 'Source Sans 3', 'Verdana', 'Georgia', 'Times New Roman', 'Courier New'].map((f)                                 => [f, f]);

const EM = 120; // canvas pixels per em when tracing
const TOL = 0.35; // px, outline simplification
const cache = new Map               (); // `${font key}|${char}` -> { adv, shapes: [{ outer, holes }] }
const tried = new Set        (); // web fonts asked for
let onLoad                      = null;

// Called when a web font that letters were waiting for has arrived (their outlines are retraced).
export function onGlyphFontLoad(fn            ) { onLoad = fn; }

const fontKey = (f           ) => `${f.font}|${f.bold ? 'b' : ''}${f.italic ? 'i' : ''}`;
const fontSpec = (f           ) => `${f.italic ? 'italic ' : ''}${f.bold ? 700 : 400} ${EM}px "${f.font}", Arial, sans-serif`;

function ctx2d(w        , h        ) {
  let c                                             = null;
  if (typeof OffscreenCanvas !== 'undefined') c = new OffscreenCanvas(w, h);
  else if (typeof document !== 'undefined' && document.createElement) { c = document.createElement('canvas'); c.width = w; c.height = h; }
  return c ? c.getContext('2d', { willReadFrequently: true }) : null;
}

// Is the font there to draw with? A web font not loaded yet is fetched; the letters are traced
// with the fallback meanwhile and again once it arrives.
function fontReady(f           ) {
  const fonts = typeof document !== 'undefined' ? document.fonts : null;
  const spec = fontSpec(f);
  if (!fonts || fonts.check(spec)) return true;
  if (!tried.has(spec)) {
    tried.add(spec);
    fonts.load(spec).then((faces) => {
      if (!faces.length) return;
      const k = `${fontKey(f)}|`;
      for (const key of [...cache.keys()]) if (key.startsWith(k)) cache.delete(key);
      onLoad?.();
    }).catch(() => {});
  }
  return false;
}

// ------------------------------------------------------------------ tracing
const area = (lp                 ) => { let a = 0; for (let i = 0; i < lp.length; i += 1) { const p = lp[i], q = lp[(i + 1) % lp.length]; a += p[0] * q[1] - q[0] * p[1]; } return a / 2; };

function inside(p      , lp                 ) {
  let c = false;
  for (let i = 0, j = lp.length - 1; i < lp.length; j = i++) {
    const a = lp[i], b = lp[j];
    if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) c = !c;
  }
  return c;
}

// Closed contours where the alpha field a(x, y) crosses 0.5, in pixel coordinates.
function contours(a                                  , W        , H        ) {
  const th = 0.5;
  const pts = new Map              (); // edge key -> point
  const segs                     = [];
  const lerp = (v0        , v1        ) => (th - v0) / (v1 - v0);
  for (let y = 0; y + 1 < H; y++) {
    for (let x = 0; x + 1 < W; x++) {
      const v0 = a(x, y), v1 = a(x + 1, y), v2 = a(x + 1, y + 1), v3 = a(x, y + 1);
      const idx = (v0 > th ? 8 : 0) | (v1 > th ? 4 : 0) | (v2 > th ? 2 : 0) | (v3 > th ? 1 : 0);
      if (idx === 0 || idx === 15) continue;
      const E                                   = {
        t: () => { const k = `h${x},${y}`; if (!pts.has(k)) pts.set(k, [x + lerp(v0, v1), y]); return k; },
        r: () => { const k = `v${x + 1},${y}`; if (!pts.has(k)) pts.set(k, [x + 1, y + lerp(v1, v2)]); return k; },
        b: () => { const k = `h${x},${y + 1}`; if (!pts.has(k)) pts.set(k, [x + lerp(v3, v2), y + 1]); return k; },
        l: () => { const k = `v${x},${y}`; if (!pts.has(k)) pts.set(k, [x, y + lerp(v0, v3)]); return k; },
      };
      const mid = (v0 + v1 + v2 + v3) / 4 > th;
      const pairs = ({
        1: ['lb'], 2: ['br'], 3: ['lr'], 4: ['tr'], 5: mid ? ['tl', 'br'] : ['tr', 'lb'], 6: ['tb'], 7: ['tl'],
        8: ['tl'], 9: ['tb'], 10: mid ? ['tr', 'lb'] : ['tl', 'br'], 11: ['tr'], 12: ['lr'], 13: ['rb'], 14: ['lb'],
      }                               )[idx];
      for (const pr of pairs) segs.push([E[pr[0]](), E[pr[1]]()]);
    }
  }
  // link the segments into loops
  const at = new Map                  ();
  segs.forEach((s, i) => { for (const k of s) { entryIn(at, k, () => []).push(i); } });
  const used = new Uint8Array(segs.length);
  const loops           = [];
  for (let i = 0; i < segs.length; i++) {
    if (used[i]) continue;
    used[i] = 1;
    const start = segs[i][0];
    const s0 = pts.get(start);
    if (!s0) continue;
    const loop         = [s0];
    let cur = segs[i][1];
    for (let guard = 0; cur !== start && guard < segs.length; guard++) {
      const q = pts.get(cur);
      if (!q) break;
      loop.push(q);
      const next = (at.get(cur) || []).find((j) => !used[j]);
      if (next == null) break;
      used[next] = 1;
      cur = segs[next][0] === cur ? segs[next][1] : segs[next][0];
    }
    if (loop.length >= 3) loops.push(loop);
  }
  return loops;
}

// Douglas-Peucker on a closed loop.
function simplify(lp        , tol        ) {
  if (lp.length < 8) return lp;
  const d2 = (p      , a      , b      ) => {
    const dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy;
    let t = L ? ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L : 0;
    t = Math.max(0, Math.min(1, t));
    const x = a[0] + t * dx - p[0], y = a[1] + t * dy - p[1];
    return x * x + y * y;
  };
  const rdp = (pts        )         => {
    if (pts.length < 3) return pts;
    let best = -1, bi = 0;
    for (let i = 1; i < pts.length - 1; i++) { const d = d2(pts[i], pts[0], pts[pts.length - 1]); if (d > best) { best = d; bi = i; } }
    if (best <= tol * tol) return [pts[0], pts[pts.length - 1]];
    return [...rdp(pts.slice(0, bi + 1)).slice(0, -1), ...rdp(pts.slice(bi))];
  };
  // split at the point farthest from the first one
  let far = 0, fd = -1;
  for (let i = 1; i < lp.length; i++) { const d = (lp[i][0] - lp[0][0]) ** 2 + (lp[i][1] - lp[0][1]) ** 2; if (d > fd) { fd = d; far = i; } }
  const a = rdp(lp.slice(0, far + 1)), b = rdp([...lp.slice(far), lp[0]]);
  return [...a.slice(0, -1), ...b.slice(0, -1)];
}

// Loops -> shapes: a loop inside an odd number of others is a hole of the smallest one around it.
function nest(loops          ) {
  const info = loops.map((lp) => ({ lp, a: Math.abs(area(lp)), depth: 0 }));
  for (const x of info) for (const y of info) if (x !== y && y.a > x.a && inside(x.lp[0], y.lp)) x.depth++;
  const shapes          = [];
  const outers = info.filter((x) => x.depth % 2 === 0).sort((p, q) => p.a - q.a);
  const byOuter = new Map                              (outers.map((o) => [o, { outer: area(o.lp) < 0 ? [...o.lp].reverse() : o.lp, holes: [] }]));
  for (const h of info.filter((x) => x.depth % 2 === 1)) {
    const o = outers.find((c) => c.depth === h.depth - 1 && c.a > h.a && inside(h.lp[0], c.lp));
    if (o) byOuter.get(o)?.holes.push(area(h.lp) > 0 ? [...h.lp].reverse() : h.lp);
  }
  for (const s of byOuter.values()) shapes.push(s);
  return shapes;
}

// A plain block for each letter where no canvas can draw (Node): capitals and digits 0.7 em
// tall, lower case 0.5, all 0.6 em wide.
function blockGlyph(ch        )        {
  if (!ch.trim()) return { adv: 0.3, shapes: [] };
  const h = /[a-z]/.test(ch) ? 0.5 : 0.7;
  return { adv: 0.6, shapes: [{ outer: [[0.05, 0], [0.55, 0], [0.55, h], [0.05, h]], holes: [] }] };
}

export function glyph(ch        , f           )        {
  const key = `${fontKey(f)}|${ch}`;
  let gl = cache.get(key);
  if (gl) return gl;
  const probe = ctx2d(4, 4);
  if (!probe) { gl = blockGlyph(ch); cache.set(key, gl); return gl; }
  const ready = fontReady(f);
  const spec = fontSpec(f);
  probe.font = spec;
  const m = probe.measureText(ch);
  const adv = m.width / EM;
  if (!ch.trim()) { gl = { adv, shapes: [] }; if (ready) cache.set(key, gl); return gl; }
  const pad = 3;
  const left = Math.ceil(m.actualBoundingBoxLeft || 0), right = Math.ceil(m.actualBoundingBoxRight ?? m.width);
  const asc = Math.ceil(m.actualBoundingBoxAscent ?? EM * 0.8), desc = Math.ceil(m.actualBoundingBoxDescent ?? 0);
  const W = Math.max(1, left + right) + pad * 2, H = Math.max(1, asc + desc) + pad * 2;
  const ctx = ctx2d(W, H);
  if (!ctx) { gl = blockGlyph(ch); cache.set(key, gl); return gl; }
  ctx.font = spec;
  ctx.fillStyle = '#000';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(ch, pad + left, pad + asc);
  const img = ctx.getImageData(0, 0, W, H).data;
  const a = (x        , y        ) => img[(y * W + x) * 4 + 3] / 255;
  // samples sit at pixel centres
  const toEm = (p      )       => [(p[0] + 0.5 - pad - left) / EM, (pad + asc - p[1] - 0.5) / EM];
  const loops = contours(a, W, H)
    .map((lp) => simplify(lp, TOL).map(toEm))
    .filter((lp) => lp.length >= 3 && Math.abs(area(lp)) > 2e-5);
  gl = { adv, shapes: nest(loops) };
  if (ready) cache.set(key, gl);
  return gl;
}

// Height of a capital (the top of H) in em: 3D Text sizes are capital heights.
export function capHeight(f           ) {
  let top = 0;
  for (const s of glyph('H', f).shapes) for (const p of s.outer) top = Math.max(top, p[1]);
  return top > 0.2 ? top : 0.7;
}

// A text's outlines in mm in its own plane: x along the text, y up, the first line's baseline at
// y = 0 and further lines below. f: { font, size (capital height, mm), bold, italic, align }.
// Each shape also has [x0, x1], its letter's span along the line.
export function layoutText(text         , f          ) {
  const k = f.size / capHeight(f);
  const lines = String(text ?? '').split('\n');
  const step = f.size * 1.6;
  const shapes                = [];
  let width = 0;
  lines.forEach((line, li) => {
    let x = 0;
    const placed                    = [];
    for (const ch of line) { const gl = glyph(ch, f); placed.push([x, gl]); x += gl.adv; }
    const w = x * k;
    width = Math.max(width, w);
    const dx = f.align === 'center' ? -w / 2 : f.align === 'right' ? -w : 0;
    const dy = -li * step;
    for (const [gx, gl] of placed) {
      const map = (p      )       => [dx + (gx + p[0]) * k, dy + p[1] * k];
      for (const s of gl.shapes) shapes.push({ outer: s.outer.map(map), holes: s.holes.map((h) => h.map(map)), x0: dx + gx * k, x1: dx + (gx + gl.adv) * k });
    }
  });
  return { shapes, width, lines: lines.length };
}
