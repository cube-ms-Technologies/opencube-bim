// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Paints display-list items on a Canvas 2D context. xf maps model points to device pixels.
import { arcSpan } from '../core/geom.js';
                                                 
                                                  
import { hasEnds, hasPoint } from '../model/fields.js';
import { ctx2d } from '../ui/dom.js';

/** An outline and its holes, as an item of kind 'shapes' has them. */
                                                                        

/**
 * An item of a display list: one drafting primitive, of the kind `t` says ('line', 'pl' (a polyline),
 * 'poly' (a polygon), 'multi' (lines), 'shapes', 'circle', 'arc', 'text', 'spot' (a spot elevation's
 * arrow), 'img', or a kind a plugin draws itself: display.registerItem), with the fields of its kind,
 * the element it draws and how. Points are model mm in a view, paper mm on a sheet.
 */
                       
            
                                                                              
                     
                                                               
              
               
                                                                                    
               
                                            
             
                                                                              
                
                         
                                                              
                      
                                                                             
                       
                           
                                                         
               
                                                                
                              
                     
                  
               
                                                       
                         
                             
                
                
                                                            
                    
                   
                                         
                       
                       
                                                                                                                                  
                
             
              
              
                                                                
                
                
                
                          
                
               
                 
                   
                
                 
                            
                        
                           
 

/** Adds an item to the display list being drawn (what it gives back is not read). */
                                         

/** Maps a point (model or paper mm) to device pixels. */
                                             

/** A hatch as a context that writes vectors draws it, as lines (what its vectorPattern gives, for its fillStyle). */
                                                                                                       

/**
 * What items are painted on: a canvas's 2D context, or one that writes a PDF page (plugins/print-view,
 * PdfCanvas), which draws hatches as lines (vectorPattern gives what its fillStyle takes for one) and
 * pictures only from a canvas. The part of the Canvas 2D API both have, which the painters use.
 */
                                                                    
                                                                                                                                   
                                                                       
                                                                                                                       
                                                                                  
                                                            
                                                                       
                                                                
                                                                    
                                        
                                        
                                        
                                                              
                                                                    
                                                                                            
                                                                                                                                            
                                                                                                                  
                                                     
                                                       
                                                                                                                                                    
                                                                
                                                             
                              
 

/** How items are painted. */
                            
                                     
               
                                                    
            
                                 
                 
                                                                         
                 
                     
                                
                 
                        
                                                                                             
                   
                                 
                                 
                                                                                      
                            
 

export const WEIGHTS = { cut: 2.4, heavy: 1.8, medium: 1.3, proj: 0.9, thin: 0.7, fine: 0.5 };
export const DASHES = { hidden: [6, 4], dash: [9, 5], center: [18, 4, 3, 4], dot: [2, 3] };
export const HIGHLIGHT = '#1f6fe5';
export const PREHIGHLIGHT = '#3d8bff';

// Dark drawing canvas (opt-in per call with o.themed, so sheets and prints stay black on white).
export const CANVAS_DARK = { bg: '#131c27', ink: '#e6edf3', ht: '#6b7a8c', pat: '#8596a7', patHt: '#56677a', overlayBg: 'rgba(19,28,39,0.9)' }; // the dark theme's drawing area
let darkCanvas = false;
export function setPaintTheme(dark         ) { darkCanvas = !!dark; }
export const isDarkCanvas = () => darkCanvas;
export const canvasBg = () => (darkCanvas ? CANVAS_DARK.bg : '#ffffff');

function hexRGB(c         )                  {
  if (typeof c !== 'string' || c[0] !== '#') return null;
  const h = c.length === 4 ? c.slice(1).split('').map((x) => x + x).join('') : c.slice(1, 7);
  if (h.length !== 6) return null;
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

// Map a paper colour to the dark canvas: dark ink turns light, white fills turn to the background.
export function darkInk(c        , ht          )         {
  if (typeof c === 'string' && c.startsWith('hsl(')) return c.replace(/(\d+)%\)\s*$/, '30%)');
  const rgb = hexRGB(c);
  if (!rgb) return c;
  const L = (0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2]) / 255;
  if (L < 0.45) return ht ? CANVAS_DARK.ht : CANVAS_DARK.ink;
  if (L > 0.88) return CANVAS_DARK.bg;
  return ht ? halftoneToward(c, CANVAS_DARK.bg) : c;
}

// A colour, not a grey (line styles and overrides keep these on the dark canvas).
function vivid(c        ) {
  const rgb = hexRGB(c);
  return !!rgb && Math.max(...rgb) - Math.min(...rgb) > 48;
}

function halftoneToward(c        , bg        ) {
  const a = hexRGB(c), b = hexRGB(bg);
  if (!a || !b) return c;
  const m = (i        ) => Math.round(a[i] + (b[i] - a[i]) * 0.55);
  return `rgb(${m(0)},${m(1)},${m(2)})`;
}

const patternCache = new Map                              ();

function tile(pat        , color        , dpr        )                                   {
  const key = `${pat}|${color}|${dpr}`;
  if (patternCache.has(key)) return patternCache.get(key);
  const s = Math.round((pat === 'concrete' ? 28 : pat === 'sand' ? 14 : pat === 'wood' ? 16 : pat === 'earth' ? 16 : 8) * dpr);
  const c = document.createElement('canvas');
  c.width = c.height = s;
  const g = ctx2d(c);
  g.strokeStyle = color; g.fillStyle = color;
  g.lineWidth = Math.max(0.6, dpr * 0.6);
  const line = (x0        , y0        , x1        , y1        ) => { g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); };
  switch (pat) {
    case 'diag':
      line(0, s, s, 0); line(-s / 2, s * 0.5, s / 2, -s * 0.5); line(s / 2, s + s / 2, s + s / 2, s / 2);
      break;
    case 'cross':
      line(0, s, s, 0); line(0, 0, s, s);
      break;
    case 'concrete': {
      const dots = [[3, 4], [17, 6], [9, 14], [22, 19], [5, 23], [14, 25], [25, 11]];
      for (const [x, y] of dots) { g.beginPath(); g.arc((x * s) / 28, (y * s) / 28, 0.7 * dpr, 0, Math.PI * 2); g.fill(); }
      const tri = (x        , y        , r        ) => { g.beginPath(); g.moveTo(x, y - r); g.lineTo(x + r, y + r * 0.8); g.lineTo(x - r, y + r * 0.8); g.closePath(); g.stroke(); };
      tri((11 * s) / 28, (6 * s) / 28, 1.8 * dpr); tri((21 * s) / 28, (24 * s) / 28, 1.6 * dpr);
      break;
    }
    case 'sand': {
      for (const [x, y] of [[2, 3], [9, 5], [5, 10], [12, 12]]) { g.beginPath(); g.arc((x * s) / 14, (y * s) / 14, 0.55 * dpr, 0, Math.PI * 2); g.fill(); }
      break;
    }
    case 'insul': {
      g.beginPath(); g.moveTo(0, s * 0.2); g.lineTo(s / 2, s * 0.8); g.lineTo(s, s * 0.2); g.stroke();
      break;
    }
    case 'wood': {
      g.beginPath(); g.moveTo(0, s * 0.3); g.bezierCurveTo(s * 0.3, s * 0.1, s * 0.6, s * 0.5, s, s * 0.3); g.stroke();
      g.beginPath(); g.moveTo(0, 0.8 * s); g.bezierCurveTo(s * 0.4, s * 0.6, s * 0.7, s * 0.95, s, s * 0.8); g.stroke();
      break;
    }
    case 'earth': {
      line(0, s, s, 0); line(0, s * 0.5, s * 0.5, 0);
      g.beginPath(); g.arc(s * 0.75, s * 0.75, 0.7 * dpr, 0, Math.PI * 2); g.fill();
      break;
    }
    default:
      break;
  }
  const p = g.createPattern(c, 'repeat');
  patternCache.set(key, p);
  return p;
}

export function halftoneColor   (c   )             {
  if (!c || typeof c !== 'string') return c;
  if (c.startsWith('#') && c.length === 7) {
    const r = parseInt(c.slice(1, 3), 16), g = parseInt(c.slice(3, 5), 16), b = parseInt(c.slice(5, 7), 16);
    const m = (v        ) => Math.round(v + (255 - v) * 0.55);
    return `rgb(${m(r)},${m(g)},${m(b)})`;
  }
  return c;
}

function tracePath(ctx              , pts             , xf    , closed                     ) {
  if (!pts.length) return;
  const p0 = xf(pts[0]);
  ctx.moveTo(p0[0], p0[1]);
  for (let i = 1; i < pts.length; i++) { const p = xf(pts[i]); ctx.lineTo(p[0], p[1]); }
  if (closed) ctx.closePath();
}

// A text item: its lines at its point, turned, in a box when it has one; none too small to read.
function paintText(ctx              , it      , xf    , o           , col                       ) {
  const dpr = o.dpr || 1;
  const px = (it.size ?? 0) * o.k;
  if (px < 2.2 * dpr || !it.text || !hasPoint(it)) return;
  const p = xf(it.p);
  ctx.save();
  ctx.translate(p[0], p[1]);
  if (it.rot) ctx.rotate(-it.rot);
  ctx.font = `${it.italic ? 'italic ' : ''}${it.bold ? '600 ' : ''}${px}px Arial, Helvetica, sans-serif`;
  ctx.textAlign = it.align || 'left';
  ctx.textBaseline = it.base === 'middle' ? 'middle' : it.base === 'top' ? 'top' : 'alphabetic';
  const lines = String(it.text).split('\n');
  if (it.box) {
    const w = Math.max(...lines.map((l) => ctx.measureText(l).width));
    ctx.strokeStyle = col('#000'); ctx.lineWidth = 0.7 * dpr; ctx.setLineDash([]);
    const x0 = it.align === 'center' ? -w * 0.5 : it.align === 'right' ? -w : 0;
    ctx.strokeRect(x0 - px * 0.3, -px * 0.3, w + px * 0.6, lines.length * px * 1.25 + px * 0.3);
  }
  ctx.fillStyle = col(it.color || '#000');
  lines.forEach((l, i) => { ctx.fillText(l, 0, i * px * 1.25); });
  ctx.restore();
}

// A spot elevation: its arrow on the point, and its text above the arrow's line.
function paintSpot(ctx              , it      , xf    , o           , col                       ) {
  const dpr = o.dpr || 1;
  if (!hasPoint(it) || it.r === undefined) return;
  const p = xf(it.p);
  const r = it.r * o.k;
  ctx.save();
  ctx.strokeStyle = col('#000'); ctx.fillStyle = col('#000'); ctx.lineWidth = 0.8 * dpr; ctx.setLineDash([]);
  ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.lineTo(p[0] - r, p[1] - r); ctx.lineTo(p[0] + r * 6, p[1] - r); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.lineTo(p[0] - r * 0.6, p[1] - r * 0.6); ctx.lineTo(p[0] + r * 0.6, p[1] - r * 0.6); ctx.closePath(); ctx.fill();
  const px = (it.size ?? 0) * o.k;
  if (px >= 2.2 * dpr && it.text) {
    ctx.font = `${px}px Arial, Helvetica, sans-serif`;
    ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
    ctx.fillText(it.text, p[0] + r * 0.2, p[1] - r * 1.3);
  }
  ctx.restore();
}

// A circle (its outline, and its fill) or an arc, where it has its centre, radius and angles; stroke and
// fill set the context's paint for the item.
function paintRound(ctx              , it      , xf    , o           , stroke            , fill               ) {
  if (!it.c || it.r === undefined) return;
  const c = xf(it.c), r = it.r * o.k;
  if (it.t === 'circle') {
    ctx.beginPath(); ctx.arc(c[0], c[1], r, 0, Math.PI * 2);
    if (it.fill && !o.color) { if (fill()) ctx.fill(); }
    if (it.stroke || o.color) { stroke(); ctx.stroke(); }
    return;
  }
  const span = it.a0 !== undefined && it.a1 !== undefined && arcSpan(it.a0, it.a1);
  if (!span) return;
  ctx.beginPath(); ctx.arc(c[0], c[1], r, -span[0], -span[1], true);
  stroke(); ctx.stroke();
}

// o: { dpr, k (px per mm, device), thin, color (override), lwMul, fillAlpha, halftoneAll }
export function paintItem(ctx              , it      , xf    , o           ) {
  const dpr = o.dpr || 1;
  const ht = it.ht || o.halftoneAll;
  const themed = o.themed && darkCanvas;
  // keep: a colour chosen in a line style or an override keeps its hue on the dark canvas
  const col = (c        , keep          ) => (o.color ? o.color : themed ? (keep && vivid(c) ? (ht ? halftoneToward(c, CANVAS_DARK.bg) : c) : darkInk(c, ht)) : ht ? halftoneColor(c) : c);
  const lw = (o.thin ? 1 : (WEIGHTS[it.w                        ] ?? (typeof it.w === 'number' ? it.w : 0.8))) * dpr * (o.lwMul || 1);
  const a0 = ctx.globalAlpha;
  const setStroke = () => {
    if (it.fa != null) ctx.globalAlpha = a0;
    ctx.strokeStyle = col(it.stroke || '#000', it.xc);
    ctx.lineWidth = lw;
    ctx.setLineDash(it.dashMM ? paperDash(it.dashMM, o.k, dpr) : it.dash ? DASHES[it.dash                       ].map((v) => v * dpr) : []);
  };
  const setFill = () => {
    if (o.color) { ctx.fillStyle = o.fillColor || o.color; return true; }
    if (!it.fill) return false;
    if (it.fa != null) ctx.globalAlpha = a0 * it.fa; // surface transparency (Graphic Override)
    if (typeof it.fill === 'string') { ctx.fillStyle = col(it.fill); return true; }
    if (it.fill.pat === 'solid') { ctx.fillStyle = col(it.fill.color || '#666', it.fill.oc); return true; }
    const pc = themed ? (it.fill.oc ? col(it.fill.color, true) : ht ? CANVAS_DARK.patHt : CANVAS_DARK.pat) : ht ? halftoneColor(it.fill.color) : it.fill.color;
    // a vector context (a PDF page) draws hatches as patterns of lines rather than a bitmap tile
    const p = ctx.vectorPattern ? ctx.vectorPattern(it.fill.pat, pc) : tile(it.fill.pat, pc, dpr);
    if (!p) return false;
    ctx.fillStyle = p;
    return true;
  };
  switch (it.t) {
    case 'line': {
      if (!hasEnds(it)) break;
      const a = xf(it.a), b = xf(it.b);
      ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]);
      setStroke(); ctx.stroke();
      break;
    }
    case 'multi': {
      ctx.beginPath();
      for (const [a, b] of it.segs ?? []) { const A = xf(a), B = xf(b); ctx.moveTo(A[0], A[1]); ctx.lineTo(B[0], B[1]); }
      setStroke(); ctx.stroke();
      break;
    }
    case 'pl':
    case 'poly': {
      ctx.beginPath(); tracePath(ctx, it.pts ?? [], xf, it.t === 'poly' || it.closed);
      if ((it.fill && !(o.color && !o.fillColor)) || (o.color && o.fillColor && it.pick === 'area')) { if (setFill()) ctx.fill(); }
      if (it.stroke || (o.color && it.t === 'poly')) { setStroke(); ctx.stroke(); }
      break;
    }
    case 'shapes': {
      ctx.beginPath();
      for (const s of it.shapes ?? []) { tracePath(ctx, s.outer, xf, true); for (const h of s.holes || []) tracePath(ctx, h, xf, true); }
      if (it.fill && !o.color) { if (setFill()) ctx.fill('evenodd'); }
      if (o.color && o.fillColor) { ctx.fillStyle = o.fillColor; ctx.fill('evenodd'); }
      if (it.stroke || o.color) { setStroke(); ctx.stroke(); }
      break;
    }
    case 'circle':
    case 'arc':
      paintRound(ctx, it, xf, o, setStroke, setFill);
      break;
    case 'text':
      paintText(ctx, it, xf, o, col);
      break;
    case 'spot':
      paintSpot(ctx, it, xf, o, col);
      break;
    default: { // a kind of item a plugin draws itself (display.registerItem in src/kernel/api.js: an imported PDF's page)
      const kind = displayItems.get(it.t);
      if (kind?.draw) kind.draw(ctx, it, xf, { ...o, dark: themed });
      break;
    }
  }
  if (it.fa != null) ctx.globalAlpha = a0;
}

// A line pattern in model mm (paper mm x view scale) at k device px per mm: dashes and dots keep
// at least a pixel, and a pattern too small to see draws solid.
function paperDash(mm          , k        , dpr        ) {
  const px = mm.map((v, i) => (i % 2 ? v * k : Math.max(v * k, dpr)));
  return px.reduce((s, v) => s + v, 0) < 4 * dpr ? [] : px;
}

export function paintItems(ctx              , items                , xf    , o           ) {
  for (const it of items) {
    if (o.filter && !o.filter(it)) continue;
    if (it.onlySelected && !o.color) continue;
    paintItem(ctx, it, xf, o);
  }
  ctx.setLineDash([]);
}

// Snap glyphs drawn in screen space at device pixel p.
export function drawSnapGlyph(ctx                          , kind                           , p           , dpr        ) {
  const s = 6 * dpr;
  ctx.save();
  ctx.strokeStyle = '#1f6fe5'; ctx.lineWidth = 1.6 * dpr; ctx.setLineDash([]);
  ctx.beginPath();
  switch (kind) {
    case 'end': ctx.rect(p[0] - s, p[1] - s, 2 * s, 2 * s); break;
    case 'mid': ctx.moveTo(p[0], p[1] - s); ctx.lineTo(p[0] + s, p[1] + s * 0.8); ctx.lineTo(p[0] - s, p[1] + s * 0.8); ctx.closePath(); break;
    case 'int': ctx.moveTo(p[0] - s, p[1] - s); ctx.lineTo(p[0] + s, p[1] + s); ctx.moveTo(p[0] + s, p[1] - s); ctx.lineTo(p[0] - s, p[1] + s); break;
    case 'center': ctx.arc(p[0], p[1], s, 0, Math.PI * 2); break;
    case 'perp': ctx.moveTo(p[0] - s, p[1] + s); ctx.lineTo(p[0] + s, p[1] + s); ctx.moveTo(p[0] - s * 0.4, p[1] + s); ctx.lineTo(p[0] - s * 0.4, p[1] - s); break;
    case 'near': ctx.moveTo(p[0] - s, p[1] - s); ctx.lineTo(p[0] + s, p[1] - s); ctx.lineTo(p[0] - s, p[1] + s); ctx.lineTo(p[0] + s, p[1] + s); ctx.closePath(); break;
    default: ctx.arc(p[0], p[1], s * 0.5, 0, Math.PI * 2);
  }
  ctx.stroke();
  ctx.restore();
}import { displayItems } from '../kernel/api.js';
