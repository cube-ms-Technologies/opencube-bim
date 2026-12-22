// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// PDF pages as pictures, and drawing them. Each page used in the project is read once: a quick
// small picture first, then a sharper one, then its lines (vectors.js). Views that zoom in further
// than the sharp picture holds get a patch of just what they show, drawn at screen resolution a
// moment after the zoom settles. Pictures come in variants: white shown see-through, grey, and
// inverted for the dark canvas.
import { app } from '../../src/plugin.js';
import { openFile, loadPdfjs } from './pdfjs.js';
import { extractSegments } from './vectors.js';
import { apply, invert } from './geom.js';
                                                        
                                                          
                                                 
                                            
import { ctx2d } from '../../src/plugin/ui.js';

/** What arrived of a page: its picture, or its lines. */
                                       
/**
 * A page of a project file as it is read: its size (points), its pictures (small, then sharp), its
 * lines, how far reading got, a version that changes as pictures arrive, and its variants.
 */
                            
                                            
              
                                                             
                           
                                                
                                                           
                                           
                         
                                             
                      
 
/** A picture's variant: white see-through, grey, inverted for the dark canvas. */
                                                                           
/** What the painter draws on: a canvas's context, or one that writes vectors (a PDF page: isVector). */
                                                                             
/** Where a view wants a sharper patch of a page: its key, its size (device px), and how to draw again. */
                                                                             
/** The painter's options for an item: dark canvas, hover or selection colours, halftone, pixel ratio, and where to sharpen. */
                                                                                                                                                
/** A sharper patch of a page: for which picture (k), the part of the page (points from its top left), its scale, and the picture. */
                                                                                      

const ENTRIES = new Map                   (); // 'fileId|page' -> entry
const listeners = new Set                            ();
/** fn(kind) when a page's picture ('bitmap') or lines ('vectors') arrive. */
export function onPdfUpdate(fn                            ) { listeners.add(fn); return () => listeners.delete(fn); }
function notify(kind            ) { for (const fn of listeners) { try { fn(kind); } catch (e) { console.warn(e); } } }

const hasDOM = () => typeof document !== 'undefined' && typeof document.createElement === 'function';
const coarse = () => typeof window !== 'undefined' && !!window.matchMedia?.('(pointer: coarse)').matches;
const LO = 1024;
const HI = () => (coarse() ? 2048 : 3072);
const MAX_PATCH_PX = 12e6;
const MAX_PATCH_SCALE = 12; // px per point (864 dpi)

// pdf.js renders one picture at a time
let queue                   = Promise.resolve();
const enqueue =    (job                      )             => { const p = queue.then(job, job); queue = p.catch(() => {}); return p; };

/**
 * A page of a project file: { w, h (points), lo, hi (canvases), vec ({ segs, n, capped }), state, ver }.
 * Starts reading it the first time it is asked for.
 */
export function pageEntry(fileId        , page        , doc                      = app.doc)            {
  const key = `${fileId}|${page}`;
  let e = ENTRIES.get(key);
  if (!e) { e = { key, fileId, page, ver: 0, lo: null, hi: null, vec: null, state: 'new', variants: new Map() }; ENTRIES.set(key, e); }
  if (e.state === 'new' && doc) { e.state = 'loading'; load(e, doc); }
  return e;
}

/** Drop what is kept for pages of files the project no longer has. */
export function forgetPages(keepFileIds             ) {
  for (const [k, e] of ENTRIES) if (!keepFileIds.has(e.fileId)) ENTRIES.delete(k);
}

const fit = (w        , h        , px        ) => Math.min(px / Math.max(w, h), Math.sqrt((px * px * 0.75) / (w * h)));

async function load(e           , doc              ) {
  try {
    const pdf = await openFile(doc, e.fileId);
    if (!pdf || e.page < 1 || e.page > pdf.numPages) { e.state = 'failed'; notify('bitmap'); return; }
    const page = await pdf.getPage(e.page);
    e.pageObj = page;
    const vp = page.getViewport({ scale: 1 });
    const w = vp.width, h = vp.height;
    e.w = w; e.h = h;
    if (hasDOM()) {
      e.lo = await enqueue(() => { return renderPage(page, fit(w, h, LO)); });
      e.ver++; e.variants.clear(); notify('bitmap');
      e.hi = await enqueue(() => renderPage(page, fit(w, h, HI())));
      e.ver++; e.variants.clear(); notify('bitmap');
    }
    e.vec = await extractSegments(await loadPdfjs(), page);
    e.state = 'ready';
    notify('vectors');
  } catch (err) {
    console.warn('PDF page could not be drawn', err);
    e.state = 'failed';
    notify('bitmap');
  }
}

// The page (or the part of it in region [x0, y0, x1, y1], points from its top left) at scale px per point.
async function renderPage(page           , scale        , region                  = null) {
  const full = page.getViewport({ scale: 1 });
  const r = region || [0, 0, full.width, full.height];
  const cw = Math.max(1, Math.ceil((r[2] - r[0]) * scale)), ch = Math.max(1, Math.ceil((r[3] - r[1]) * scale));
  const vp = page.getViewport({ scale, offsetX: -r[0] * scale, offsetY: -r[1] * scale });
  const canvas = document.createElement('canvas');
  canvas.width = cw; canvas.height = ch;
  const ctx = ctx2d(canvas);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, cw, ch);
  await page.render({ canvas, viewport: vp }).promise;
  return canvas;
}

// ---------------------------------------------------------------- variants
const vKey = (v         ) => `${v.knock ? 'k' : ''}${v.grey ? 'g' : ''}${v.invert ? 'i' : ''}`;

/** The picture with white made see-through (knock), in grey, or inverted for a dark canvas (invert). */
export function processCanvas(src                   , v         ) {
  if (!v.knock && !v.grey && !v.invert) return src;
  const c = document.createElement('canvas');
  c.width = src.width; c.height = src.height;
  const ctx = ctx2d(c, { willReadFrequently: true });
  ctx.drawImage(src, 0, 0);
  const img = ctx.getImageData(0, 0, c.width, c.height);
  processPixels(img.data, v);
  ctx.putImageData(img, 0, 0);
  return c;
}

/** RGBA pixels in place: grey, white to see-through (colour to alpha), lightness inverted keeping hue. */
export function processPixels(d                   , v         ) {
  for (let i = 0; i < d.length; i += 4) {
    let r = d[i], g = d[i + 1], b = d[i + 2], a = d[i + 3];
    if (v.grey) { const l = 0.299 * r + 0.587 * g + 0.114 * b; r = l; g = l; b = l; }
    if (v.knock) {
      const k = 255 - Math.min(r, g, b);
      if (k <= 2) { d[i + 3] = 0; continue; }
      const f = 255 / k;
      r = 255 - (255 - r) * f; g = 255 - (255 - g) * f; b = 255 - (255 - b) * f;
      a = (a * k) / 255;
    }
    if (v.invert) { const s = 255 - (Math.max(r, g, b) + Math.min(r, g, b)); r += s; g += s; b += s; }
    d[i] = r; d[i + 1] = g; d[i + 2] = b; d[i + 3] = a;
  }
  return d;
}

/**
 * The best picture there is of a page, in a variant (null until the first one is drawn). With
 * pxPerPt (how many device pixels a point takes on screen), the small picture when it is enough:
 * a big one shrunk a long way draws thin lines broken.
 */
export function picture(e           , v         , pxPerPt = Infinity) {
  const small = e.lo && e.w && pxPerPt <= (e.lo.width / e.w) * 1.15;
  const level = small ? 'lo' : e.hi ? 'hi' : e.lo ? 'lo' : null;
  if (!level) return null;
  const base = e[level];
  if (!base) return null;
  const k = `${level}|${vKey(v)}`;
  if (!vKey(v)) return base;
  let c = e.variants.get(k);
  if (!c) { c = processCanvas(base, v); e.variants.set(k, c); }
  return c;
}

// ---------------------------------------------------------------- drawing
// it: { t: 'img', file, page, w, h, m (page points -> view), alpha, knock, grey, ht, fa }
// o (painter options): { dark, color, fillColor, halftoneAll, detail: { key, redraw, w, h } }
export function drawPdfItem(ctx              , it         , xf                             , o              ) {
  const w = it.w, h = it.h;
  const O = xf(apply(it.m, [-w / 2, h / 2])), X = xf(apply(it.m, [w / 2, h / 2])), Y = xf(apply(it.m, [-w / 2, -h * 0.5]));
  const C4              = [O, X, [X[0] + Y[0] - O[0], X[1] + Y[1] - O[1]], Y];
  if (o.color) { outline(ctx, C4, o.color, o.fillColor, o.dpr || 1); return; } // hover and selection
  const e = pageEntry(it.file, it.page);
  const vector = !!ctx.isVector;
  const alpha = Math.max(0, Math.min(1, (it.alpha ?? 1) * (it.fa ?? 1) * (it.ht || o.halftoneAll ? 0.5 : 1)));
  if (alpha <= 0.002) return;
  const v = { knock: !!it.knock && !vector, grey: !!it.grey, invert: !!o.dark && !vector };
  const ps0 = Math.hypot(X[0] - O[0], X[1] - O[1]) / w;
  const img = picture(e, v, vector ? Infinity : ps0); // print and PDF export take the sharp one
  if (!img) { placeholder(ctx, C4, e.state === 'failed', o); return; }
  const a0 = ctx.globalAlpha;
  ctx.save();
  ctx.globalAlpha = a0 * alpha;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.transform((X[0] - O[0]) / img.width, (X[1] - O[1]) / img.width, (Y[0] - O[0]) / img.height, (Y[1] - O[1]) / img.height, O[0], O[1]);
  ctx.drawImage(img, 0, 0);
  ctx.restore();
  const pic = e.hi || e.lo;
  if (o.detail && !vector && e.pageObj && pic) detail(ctx, it, e, O, X, Y, v, alpha, o.detail, pic.width / w);
}

function outline(ctx              , C4             , color        , fill                    , dpr        ) {
  ctx.save();
  ctx.beginPath();
  C4.forEach((p, i) => { if (i) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]); });
  ctx.closePath();
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  ctx.strokeStyle = color; ctx.lineWidth = 1.6 * dpr; ctx.setLineDash([]);
  ctx.stroke();
  ctx.restore();
}

function placeholder(ctx              , C4             , failed         , o              ) {
  const dpr = o.dpr || 1;
  ctx.save();
  ctx.beginPath();
  C4.forEach((p, i) => { if (i) ctx.lineTo(p[0], p[1]); else ctx.moveTo(p[0], p[1]); });
  ctx.closePath();
  ctx.strokeStyle = failed ? '#c0392b' : '#9aa6b2';
  ctx.lineWidth = dpr;
  ctx.setLineDash([6 * dpr, 4 * dpr]);
  ctx.stroke();
  const cx = (C4[0][0] + C4[2][0]) / 2, cy = (C4[0][1] + C4[2][1]) / 2;
  ctx.setLineDash([]);
  ctx.fillStyle = failed ? '#c0392b' : '#7d8a99';
  ctx.font = `${12 * dpr}px Arial, Helvetica, sans-serif`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  if (!ctx.isVector) ctx.fillText(failed ? 'This PDF could not be read' : 'Reading PDF...', cx, cy);
  ctx.restore();
}

// ---------------------------------------------------------------- sharp when zoomed in
const PATCH = new Map               (); // view key + element -> { k, region, ps, canvas }
const WANT = new Map                                                                           (); // view key + element -> { timer, k, region, ps }

function detail(ctx              , it         , e           , O           , X           , Y           , v         , alpha        , D              , baseScale        ) {
  const w = it.w, h = it.h;
  const ps0 = Math.hypot(X[0] - O[0], X[1] - O[1]) / w; // device px per point on screen
  const slot = `${D.key}|${it.id}`;
  const k = `${e.key}|${vKey(v)}|${e.ver}`;
  const P = PATCH.get(slot);
  if (ps0 <= baseScale * 1.25) return; // the picture is sharp enough at this zoom
  // the part of the page on screen, in points from its top left (s, t in 0..1 across and down)
  const toST = invert([X[0] - O[0], X[1] - O[1], Y[0] - O[0], Y[1] - O[1], O[0], O[1]]);
  if (!toST) return;
  let s0 = Infinity, s1 = -Infinity, t0 = Infinity, t1 = -Infinity;
  for (const q of [[0, 0], [D.w, 0], [0, D.h], [D.w, D.h]]) {
    const st = apply(toST, q);
    s0 = Math.min(s0, st[0]); s1 = Math.max(s1, st[0]); t0 = Math.min(t0, st[1]); t1 = Math.max(t1, st[1]);
  }
  s0 = Math.max(0, s0); t0 = Math.max(0, t0); s1 = Math.min(1, s1); t1 = Math.min(1, t1);
  if (s1 <= s0 || t1 <= t0) return;
  const need = [s0 * w, t0 * h, s1 * w, t1 * h];
  if (P && P.k === k) drawPatch(ctx, P, O, X, Y, w, h, alpha);
  let ps = Math.min(ps0, MAX_PATCH_SCALE);
  const good = P && P.k === k && P.region[0] <= need[0] + 0.5 && P.region[1] <= need[1] + 0.5 && P.region[2] >= need[2] - 0.5 && P.region[3] >= need[3] - 0.5 && P.ps >= ps * 0.8 && P.ps <= ps * 2.5;
  if (good) return;
  // a little more than is on screen, so a short pan stays sharp
  const mx = (need[2] - need[0]) * 0.15, my = (need[3] - need[1]) * 0.15;
  const region = [Math.max(0, need[0] - mx), Math.max(0, need[1] - my), Math.min(w, need[2] + mx), Math.min(h, need[3] + my)];
  const area = (region[2] - region[0]) * (region[3] - region[1]) * ps * ps;
  if (area > MAX_PATCH_PX) ps *= Math.sqrt(MAX_PATCH_PX / area);
  const cur = WANT.get(slot);
  if (cur && cur.k === k && Math.abs(cur.ps - ps) < ps * 0.05 && cur.region.every((x, i) => Math.abs(x - region[i]) < 0.5)) return;
  if (cur) clearTimeout(cur.timer);
  const want                                                                    = { k, region, ps };
  want.timer = setTimeout(() => {
    enqueue(async () => {
      const page = e.pageObj;
      if (WANT.get(slot) !== want || !page) return; // superseded while waiting
      const c = processCanvas(await renderPage(page, ps, region), v);
      if (WANT.get(slot) === want) WANT.delete(slot);
      PATCH.delete(slot);
      PATCH.set(slot, { k, region, ps, canvas: c });
      for (const k of PATCH.keys()) { if (PATCH.size <= 12) break; PATCH.delete(k); }
      D.redraw?.();
    }).catch((err) => console.warn('PDF detail failed', err));
  }, 160);
  WANT.set(slot, want);
}

function drawPatch(ctx              , P       , O           , X           , Y           , w        , h        , alpha        ) {
  const at = (x        , y        ) => [O[0] + (X[0] - O[0]) * (x / w) + (Y[0] - O[0]) * (y / h), O[1] + (X[1] - O[1]) * (x / w) + (Y[1] - O[1]) * (y / h)];
  const [x0, y0, x1, y1] = P.region;
  const A = at(x0, y0), B = at(x1, y0), Cc = at(x0, y1);
  const c = P.canvas;
  const a0 = ctx.globalAlpha;
  ctx.save();
  ctx.globalAlpha = a0 * alpha;
  ctx.transform((B[0] - A[0]) / c.width, (B[1] - A[1]) / c.width, (Cc[0] - A[0]) / c.height, (Cc[1] - A[1]) / c.height, A[0], A[1]);
  ctx.drawImage(c, 0, 0);
  ctx.restore();
}
