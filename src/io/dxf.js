// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// DXF import (Link CAD underlays, profile outlines). Pure JS: no DOM, no three.js.
//
// parseDXF(text, opts) reads ASCII DXF R12-R2018 model space, expands block INSERTs
// (nested, MINSERT arrays, anonymous DIMENSION blocks) and returns 2D primitives in mm
// in the shape the plan builder consumes:
//   { t:'line', a, b, layer } { t:'pl', pts, closed, layer } { t:'circle', c, r, layer }
//   { t:'arc', c, r, a0, a1, layer } (radians, CCW) { t:'text', p, text, h, rot, layer }

/** A point of the drawing, [x, y]. */
                           
/** A 2D affine transform [a, b, c, d, e, f]: x' = a x + c y + e ; y' = b x + d y + f. */
                                                               
/** A record of the file: its type (the value of its group code 0), and its other group codes and values, [code, value] each: codes as numbers, values as the file's text. */
                                                                            
/** A polyline vertex: its point and the bulge of the segment from it (the tangent of a quarter of the arc's angle). */
                                                    
/** How a text sits on its point. */
                                             
/** What every entity read from the file has: its layer, and whether it is in paper space. */
                                                      
/** An entity as read from the file, in the coordinates of its block (or model space). */
                               
                                                                    
                                              
                                                         
                                                                              
                                                                                                  
             
                                         
/** A block inserted (an array of it, for MINSERT), with the attributes that came with it. */
                     
                                                                                          
                                                                                                  
 
/** A block of the file: its base point and its entities. */
                                                                
/** A 2D primitive parseDXF gives, in mm (arcs in radians, counter-clockwise). */
                       
                                              
                                                          
                                                    
                                                                         
                                                                                                
/** What parseDXF is told: the units a drawing without any is in, how many entities it keeps (and walks), and whether hidden layers are read. */
                                                                                                                                                

const UNIT_MM                         = { 0: 1, 1: 25.4, 2: 304.8, 3: 1609344, 4: 1, 5: 10, 6: 1000, 7: 1e6, 8: 0.0000254, 9: 0.0254, 10: 914.4, 14: 100, 15: 10000, 16: 100000 };
const UNIT_NAME                         = { 0: 'unitless', 1: 'in', 2: 'ft', 3: 'mi', 4: 'mm', 5: 'cm', 6: 'm', 7: 'km', 8: 'uin', 9: 'mil', 10: 'yd', 14: 'dm', 15: 'dam', 16: 'hm' };
const ARC_STEP = (8 * Math.PI) / 180;
const MAX_DEPTH = 16;
// What a drawing's blocks make of it: at most MOST_REPEATED entities for each record the file has (and
// never fewer than FEW_REPEATED). A file of a few lines whose blocks insert one another in arrays would
// otherwise make millions, as a ZIP that unpacks to far more than it packs (src/io/save.ts, MOST_PACKED).
export const MOST_REPEATED = 200, FEW_REPEATED = 50000;
// and as many points (an arc a block stretches is read as a line of points): at most POINTS_EACH for each
// record, and never fewer than FEW_POINTS
export const POINTS_EACH = 2000, FEW_POINTS = 500000;

// ------------------------------------------------------------------ tokenizer
// Records are { type, pairs: [[code, value], ...] } (codes as numbers).
function readRecords(text        ) {
  const lines = text.split(/\r\n|\r|\n/);
  const recs              = [];
  let cur                   = null;
  const n = lines.length - 1;
  for (let i = 0; i < n; i += 2) {
    const code = parseInt(lines[i], 10);
    if (Number.isNaN(code)) { i -= 1; continue; } // resync on blank/odd lines
    const value = lines[i + 1];
    if (code === 0) {
      cur = { type: value.trim(), pairs: [] };
      recs.push(cur);
    } else if (cur) {
      cur.pairs.push([code, value]);
    }
  }
  return recs;
}

const num = (v        , d = 0) => { const x = parseFloat(v); return Number.isFinite(x) ? x : d; };

function first(rec           , code        , d         )                     {
  for (const [c, v] of rec.pairs) if (c === code) return v;
  return d;
}
const fnum = (rec           , code        , d = 0) => { const v = first(rec, code); return v === undefined ? d : num(v, d); };
const fstr = (rec           , code        , d = '') => { const v = first(rec, code); return v === undefined ? d : v.trim(); };

// ------------------------------------------------------------------ 2D affine
// m = [a, b, c, d, e, f]: x' = a x + c y + e ; y' = b x + d y + f
const mulM = (m        , n        )         => [
  m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5],
];
const ap = (m        , x        , y        )     => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
const apv = (m        , x        , y        )     => [m[0] * x + m[2] * y, m[1] * x + m[3] * y];
const det = (m        ) => m[0] * m[3] - m[1] * m[2];
const translate = (x        , y        )         => [1, 0, 0, 1, x, y];
const rotateM = (r        )         => [Math.cos(r), Math.sin(r), -Math.sin(r), Math.cos(r), 0, 0];
const scaleM = (sx        , sy        )         => [sx, 0, 0, sy, 0, 0];

function isConformal(m        ) {
  const sx = Math.hypot(m[0], m[1]), sy = Math.hypot(m[2], m[3]);
  const dotp = m[0] * m[2] + m[1] * m[3];
  return Math.abs(sx - sy) <= 1e-6 * Math.max(sx, sy, 1e-12) && Math.abs(dotp) <= 1e-6 * sx * sy + 1e-12;
}

// ------------------------------------------------------------------ geometry helpers
// (angles are taken modulo a turn first: a hostile 1e20 degrees is a few degrees, not 1e18 points)
const TURN = Math.PI * 2;
const span = (a0        , a1        )                          => { if (!Number.isFinite(a0) || !Number.isFinite(a1)) return null; a0 %= TURN; a1 %= TURN; while (a1 <= a0) a1 += TURN; return [a0, a1]; };
export function arcPoints(cx        , cy        , r        , a0        , a1        ) {
  const sp = span(a0, a1);
  if (!sp) return [];
  [a0, a1] = sp;
  const n = Math.max(2, Math.ceil((a1 - a0) / ARC_STEP));
  const out       = [];
  for (let i = 0; i <= n; i++) {
    const t = a0 + ((a1 - a0) * i) / n;
    out.push([cx + r * Math.cos(t), cy + r * Math.sin(t)]);
  }
  return out;
}

// Points of a bulged segment p->q, excluding p, including q.
function bulgePoints(p    , q    , b        )       {
  if (Math.abs(b) < 1e-9) return [q];
  const theta = 4 * Math.atan(b);
  const dx = q[0] - p[0], dy = q[1] - p[1];
  const c = Math.hypot(dx, dy);
  if (c < 1e-12) return [q];
  const r = c / (2 * Math.sin(Math.abs(theta) / 2));
  const mx = (p[0] + q[0]) / 2, my = (p[1] + q[1]) / 2;
  const h = Math.sqrt(Math.max(0, r * r - (c / 2) * (c / 2)));
  // center is to the left of p->q for positive bulge when |theta| < pi, right otherwise
  const nx = -dy / c, ny = dx / c;
  const s = (b > 0 ? 1 : -1) * (Math.abs(theta) > Math.PI ? -1 : 1);
  const cx = mx + nx * h * s, cy = my + ny * h * s;
  const a0 = Math.atan2(p[1] - cy, p[0] - cx);
  const n = Math.max(1, Math.ceil(Math.abs(theta) / ARC_STEP));
  const out       = [];
  for (let i = 1; i <= n; i += 1) {
    const t = a0 + (theta * i) / n;
    out.push([cx + r * Math.cos(t), cy + r * Math.sin(t)]);
  }
  out[out.length - 1] = [q[0], q[1]];
  return out;
}

function expandBulges(verts          , closed         ) {
  if (!verts.length) return [];
  const pts       = [[verts[0].x, verts[0].y]];
  const segs = closed ? verts.length : verts.length - 1;
  for (let i = 0; i < segs; i++) {
    const v = verts[i], w = verts[(i + 1) % verts.length];
    const more = bulgePoints([v.x, v.y], [w.x, w.y], v.b || 0);
    for (const p of more) pts.push(p);
  }
  if (closed && pts.length > 1) {
    const a = pts[0], z = pts[pts.length - 1];
    if (Math.abs(a[0] - z[0]) < 1e-9 && Math.abs(a[1] - z[1]) < 1e-9) pts.pop();
  }
  return pts;
}

// MTEXT formatting codes -> plain text.
export function cleanMText(s        ) {
  let out = '';
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === '\\') {
      const nx = s[i + 1];
      if (nx === undefined) break;
      if (nx === 'P' || nx === 'X') { out += '\n'; i++; continue; }
      if (nx === '~') { out += ' '; i++; continue; }
      if (nx === '\\' || nx === '{' || nx === '}') { out += nx; i++; continue; }
      if ('LlOoKk'.includes(nx)) { i++; continue; }
      if (nx === 'U' && s[i + 2] === '+') {
        const hex = s.slice(i + 3, i + 7);
        const cp = parseInt(hex, 16);
        if (!Number.isNaN(cp)) { out += String.fromCodePoint(cp); i += 6; continue; }
      }
      if (nx === 'S') {
        // stacked text \Snum^den; or \Snum/den; or \Snum#den;
        const end = s.indexOf(';', i + 2);
        const body = end < 0 ? s.slice(i + 2) : s.slice(i + 2, end);
        out += body.replace(/[\^#]/g, '/');
        i = end < 0 ? s.length : end;
        continue;
      }
      if ('ACcFfHhQqTtWp'.includes(nx)) {
        const end = s.indexOf(';', i + 2);
        i = end < 0 ? s.length : end;
        continue;
      }
      out += nx; i++;
      continue;
    }
    if (ch === '{' || ch === '}') continue;
    out += ch;
  }
  return out;
}

function cleanText(s        ) {
  return s
    .replace(/%%[cC]/g, 'Ø').replace(/%%[dD]/g, '°').replace(/%%[pP]/g, '±').replace(/%%%/g, '%')
    .replace(/%%[uUoO]/g, '')
    .replace(/\\U\+([0-9A-Fa-f]{4})/g, (_, h) => String.fromCodePoint(parseInt(h, 16)));
}

// ------------------------------------------------------------------ parser
/** The vertices of a lightweight polyline, in its plane (x the other way round when that plane faces down). */
function lwVertices(r           , ocsFlip         )           {
  const fx = (x        ) => (ocsFlip ? -x : x);
  const verts           = [];
  for (const [c, v] of r.pairs) {
    if (c === 10) verts.push({ x: fx(num(v)), y: 0, b: 0 });
    else if (c === 20 && verts.length) verts[verts.length - 1].y = num(v);
    else if (c === 42 && verts.length) verts[verts.length - 1].b = num(v) * (ocsFlip ? -1 : 1);
  }
  return verts;
}

/** The vertices of a POLYLINE, from the VERTEX records after it up to its SEQEND, and the last record it takes. */
function oldVertices(all             , i        , ocsFlip         )                                 {
  const fx = (x        ) => (ocsFlip ? -x : x);
  const verts           = [];
  let j = i + 1;
  for (; j < all.length; j++) {
    const v = all[j];
    if (v.type === 'VERTEX') {
      const vf = parseInt(fstr(v, 70, '0'), 10) || 0;
      if (vf & 16) continue; // spline frame control point
      if (vf & 128 && !(vf & 64)) continue; // polyface face record
      verts.push({ x: fx(fnum(v, 10)), y: fnum(v, 20), b: fnum(v, 42) * (ocsFlip ? -1 : 1) });
    } else if (v.type === 'SEQEND') break;
    else { j--; break; }
  }
  return { verts, j };
}

/** An ellipse, or the part of one the file gives, as points in world coordinates; and whether it is all of it. */
function ellipsePoints(r           , ocsFlip         )                               {
  const cx = fnum(r, 10), cy = fnum(r, 20), mx = fnum(r, 11), my = fnum(r, 21);
  const ratio = fnum(r, 40, 1);
  const sp = span(fnum(r, 41, 0), fnum(r, 42, Math.PI * 2)) || [0, Math.PI * 2];
  const [t0, t1] = sp;
  // (its centre and major axis are in world coordinates; its minor axis is the extrusion across the major one)
  const nx = (ocsFlip ? my : -my) * ratio, ny = (ocsFlip ? -mx : mx) * ratio;
  const n = Math.max(4, Math.ceil((t1 - t0) / ARC_STEP));
  const pts       = [];
  for (let k = 0; k <= n; k++) {
    const t = t0 + ((t1 - t0) * k) / n;
    pts.push([cx + mx * Math.cos(t) + nx * Math.sin(t), cy + my * Math.cos(t) + ny * Math.sin(t)]);
  }
  const full = Math.abs(t1 - t0 - Math.PI * 2) < 1e-6;
  if (full) pts.pop();
  return { pts, full };
}

/** A spline's fit points, or else its control points (in world coordinates). */
function splinePoints(r           )       {
  const ctrl       = [], fit       = [];
  for (const [c, v] of r.pairs) {
    if (c === 10) ctrl.push([num(v), 0]);
    else if (c === 20 && ctrl.length) ctrl[ctrl.length - 1][1] = num(v);
    else if (c === 11) fit.push([num(v), 0]);
    else if (c === 21 && fit.length) fit[fit.length - 1][1] = num(v);
  }
  return fit.length >= 2 ? fit : ctrl;
}

/** A TEXT or an ATTRIB (none for an invisible attribute). */
function textEntity(r           , type        , base            , ocsFlip         )                   {
  const { layer, paper } = base;
  const fx = (x        ) => (ocsFlip ? -x : x);
  if (type === 'ATTRIB' && (parseInt(fstr(r, 70, '0'), 10) & 1)) return null; // invisible
  const h72 = parseInt(fstr(r, 72, '0'), 10) || 0;
  const v73 = parseInt(fstr(r, type === 'ATTRIB' ? 74 : 73, '0'), 10) || 0;
  const useAlign = (h72 !== 0 || v73 !== 0) && first(r, 11) !== undefined;
  const x = useAlign ? fnum(r, 11) : fnum(r, 10), y = useAlign ? fnum(r, 21) : fnum(r, 20);
  const align = h72 === 1 || h72 === 4 ? 'center' : h72 === 2 ? 'right' : 'left';
  // upside down, its line runs at pi - rot and its letters are mirror writing: it takes the place of its mirror
  // image and still reads forwards, back along its line (-rot), its alignment the other way (one that started at
  // its point ends there), its letters standing up as the file's do
  const rot = (fnum(r, 50) * Math.PI) / 180;
  return { type: 'TEXT', layer, paper, x: fx(x), y, h: fnum(r, 40, 2.5), rot: ocsFlip ? -rot : rot, text: cleanText(fstr(r, 1)), align: ocsFlip ? ({ left: 'right', right: 'left', center: 'center' }         )[align] : align };
}

/** An MTEXT, its parts joined (its point in world coordinates). */
function mtextEntity(r           , base            )            {
  const { layer, paper } = base;
  let s = '';
  for (const [c, v] of r.pairs) if (c === 3) s += v;
  for (const [c, v] of r.pairs) if (c === 1) s += v;
  let rot = (fnum(r, 50) * Math.PI) / 180;
  if (first(r, 11) !== undefined) rot = Math.atan2(fnum(r, 21), fnum(r, 11));
  const attach = parseInt(fstr(r, 71, '1'), 10) || 1;
  const align = [2, 5, 8].includes(attach) ? 'center' : [3, 6, 9].includes(attach) ? 'right' : 'left';
  return { type: 'TEXT', layer, paper, x: fnum(r, 10), y: fnum(r, 20), h: fnum(r, 40, 2.5), rot, text: cleanText(cleanMText(s)).trim(), align };
}

/** What parseDXF's limits left out of a drawing, in words (an empty list where they left out nothing). */
function leftOut(o                                                                                                                           )           {
  const n = (v        ) => v.toLocaleString('en');
  const out = o.nowhere ? [`${n(o.nowhere)} entities at no finite place were left out (an insert scaled or placed by a value too large to be a number)`] : [];
  if (!o.truncated) return out;
  if (o.points > o.maxPoints) out.push(`Its blocks make more than ${n(o.maxPoints)} points: only the entities up to there are read`);
  else if (o.maxEnt < o.most) {
    out.push(`Its blocks repeat to more than ${n(o.maxEnt)} entities, more than ${MOST_REPEATED} for each of the ${n(o.records)} records it has:`
      + ` only the first ${n(o.maxEnt)} are read`);
  } else out.push(`Stopped after ${o.maxEnt} entities`);
  return out;
}

export function parseDXF(text        , opts             = {}) {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const recs = readRecords(String(text || ''));
  const warnings           = [];
  const said = new Set(); // (a warning once, however often its cause comes back)
  const warnOnce = (m        ) => { if (!said.has(m)) { said.add(m); warnings.push(m); } };
  const ignored = new Map                ();
  let section                = null;
  let insunits = 0;
  const layerInfo = new Map                                            (); // name -> { color, hidden }
  const blocks = new Map                  (); // name -> { base:[x,y], ents: [] }
  const modelEnts              = [];
  let curBlock                  = null;
  let headerVar                = null;

  for (let i = 0; i < recs.length; i++) {
    const r = recs[i];
    const type = r.type;
    if (type === 'SECTION') {
      section = fstr(r, 2).toUpperCase();
      headerVar = null;
      if (section === 'HEADER') {
        // HEADER variables are pairs inside the SECTION record itself: 9 $NAME, then values.
        for (const [c, v] of r.pairs) {
          if (c === 9) headerVar = v.trim();
          else if (headerVar === '$INSUNITS' && c === 70) insunits = parseInt(v, 10) || 0;
        }
      }
      continue;
    }
    if (type === 'ENDSEC') { section = null; continue; }
    if (type === 'EOF') break;
    if (section === 'HEADER') continue;
    if (section === 'TABLES') {
      if (type === 'LAYER') {
        const name = fstr(r, 2);
        if (!name) continue;
        const color = parseInt(fstr(r, 62, '7'), 10);
        const flags = parseInt(fstr(r, 70, '0'), 10) || 0;
        layerInfo.set(name, { color: Math.abs(color) || 7, hidden: color < 0 || (flags & 1) === 1 });
      }
      continue;
    }
    if (section === 'BLOCKS') {
      if (type === 'BLOCK') {
        const name = fstr(r, 2);
        curBlock = { name, base: [fnum(r, 10), fnum(r, 20)], ents: [] };
        blocks.set(name, curBlock);
        continue;
      }
      if (type === 'ENDBLK') { curBlock = null; continue; }
      if (curBlock) i = collectEntity(recs, i, curBlock.ents);
      continue;
    }
    if (section === 'ENTITIES') {
      i = collectEntity(recs, i, modelEnts);
    }
  }

  const unitScale = insunits === 0 ? (opts.assumeUnits ? (UNIT_MM[{ mm: 4, cm: 5, m: 6, in: 1, ft: 2 }[opts.assumeUnits]] || 1) : 1) : (UNIT_MM[insunits] || 1);
  const units = insunits === 0 ? (opts.assumeUnits || 'unitless') : (UNIT_NAME[insunits] || 'unitless');

  const out              = [];
  const layerCount = new Map                ();
  const most = opts.maxEntities || 500000;
  const maxEnt = Math.min(most, Math.max(FEW_REPEATED, MOST_REPEATED * recs.length));
  let truncated = false;
  // (the entities walked, not only those kept: a block that inserts itself many times, or a huge array of
  // an empty one, keeps none and would walk for ever)
  let walked = 0;
  const maxWalk = opts.maxWalked || maxEnt * 10;
  const hidden = (layer        ) => !opts.includeHidden && layerInfo.get(layer)?.hidden;
  const maxPoints = Math.max(FEW_POINTS, POINTS_EACH * recs.length);
  let points = 0, nowhere = 0;
  const fin = (p    ) => Number.isFinite(p[0]) && Number.isFinite(p[1]);
  const emit = (e           ) => {
    if (out.length >= maxEnt) { truncated = true; return; }
    // (one at no finite place, as an insert scaled by 1e400 makes, is left out)
    const placed = e.t === 'line' ? fin(e.a) && fin(e.b) : e.t === 'pl' ? e.pts.every(fin) : e.t === 'text' ? fin(e.p) : fin(e.c) && Number.isFinite(e.r);
    if (!placed) { nowhere++; return; }
    points += e.t === 'pl' ? e.pts.length : 2;
    if (points > maxPoints) { truncated = true; return; }
    out.push(e);
    layerCount.set(e.layer, (layerCount.get(e.layer) || 0) + 1);
  };

  const root = scaleM(unitScale, unitScale);

  function walk(ents             , m        , parentLayer               , depth        ) {
    for (const e of ents) {
      if (truncated) return;
      if (++walked > maxWalk) { truncated = true; return; }
      let layer = e.layer;
      if (layer === '0' && parentLayer) layer = parentLayer;
      if (e.paper) continue;
      if (hidden(layer)) continue;
      switch (e.type) {
        case 'INSERT': {
          const blk = blocks.get(e.name);
          if (!blk) { warnOnce(`Missing block ${e.name}`); break; }
          if (depth >= MAX_DEPTH) { warnOnce(`Block nesting too deep at ${e.name}`); break; }
          if (/^\*paper_space/i.test(e.name) || /^\*model_space/i.test(e.name)) break;
          let cols = Math.max(1, Math.floor(e.cols) || 1), rows = Math.max(1, Math.floor(e.rows) || 1);
          if (cols * rows > 100000) { warnings.push(`An array of ${cols} x ${rows} copies of ${e.name}: only the first ${Math.min(cols, 1000)} x ${Math.min(rows, 100)} are read`); cols = Math.min(cols, 1000); rows = Math.min(rows, 100); }
          for (let ci = 0; ci < cols && !truncated; ci++) {
            for (let ri = 0; ri < rows && !truncated; ri++) {
              let local = mulM(translate(e.x, e.y), mulM(rotateM(e.rot), mulM(translate(ci * e.colSp, ri * e.rowSp), mulM(scaleM(e.sx, e.sy), translate(-blk.base[0], -blk.base[1])))));
              if (e.mirror) local = mulM(scaleM(-1, 1), local);
              walk(blk.ents, mulM(m, local), layer, depth + 1);
            }
          }
          for (const a of e.attribs || []) emitPrim(a, m, layer);
          break;
        }
        case 'DIMENSION': {
          const blk = e.name && blocks.get(e.name);
          if (blk && depth < MAX_DEPTH) walk(blk.ents, m, layer, depth + 1);
          break;
        }
        default:
          emitPrim(e, m, layer);
      }
    }
  }

  function emitPrim(e           , m        , layer        ) {
    switch (e.type) {
      case 'LINE': {
        emit({ t: 'line', a: ap(m, e.x1, e.y1), b: ap(m, e.x2, e.y2), layer });
        break;
      }
      case 'PL': {
        const pts = e.pts.map((p) => ap(m, p[0], p[1]));
        if (pts.length >= 2) emit({ t: 'pl', pts, closed: e.closed && pts.length > 2, layer });
        break;
      }
      case 'CIRCLE': {
        if (isConformal(m)) {
          emit({ t: 'circle', c: ap(m, e.cx, e.cy), r: e.r * Math.hypot(m[0], m[1]), layer });
        } else {
          const pts = arcPoints(e.cx, e.cy, e.r, 0, Math.PI * 2).slice(0, -1).map((p) => ap(m, p[0], p[1]));
          emit({ t: 'pl', pts, closed: true, layer });
        }
        break;
      }
      case 'ARC': {
        if (isConformal(m)) {
          const c = ap(m, e.cx, e.cy);
          const v0 = apv(m, Math.cos(e.a0), Math.sin(e.a0)), v1 = apv(m, Math.cos(e.a1), Math.sin(e.a1));
          let a0 = Math.atan2(v0[1], v0[0]), a1 = Math.atan2(v1[1], v1[0]);
          if (det(m) < 0) [a0, a1] = [a1, a0];
          while (a1 <= a0) a1 += Math.PI * 2;
          emit({ t: 'arc', c, r: e.r * Math.hypot(m[0], m[1]), a0, a1, layer });
        } else {
          const pts = arcPoints(e.cx, e.cy, e.r, e.a0, e.a1).map((p) => ap(m, p[0], p[1]));
          emit({ t: 'pl', pts, closed: false, layer });
        }
        break;
      }
      case 'TEXT': {
        if (!e.text) break;
        const p = ap(m, e.x, e.y);
        const up = apv(m, -Math.sin(e.rot), Math.cos(e.rot));
        const dir = apv(m, Math.cos(e.rot), Math.sin(e.rot));
        emit({ t: 'text', p, text: e.text, h: e.h * Math.hypot(up[0], up[1]), rot: Math.atan2(dir[1], dir[0]), layer, align: e.align || 'left' });
        break;
      }
      default:
        break;
    }
  }

  // Convert a raw record (plus following VERTEX/ATTRIB records) into an entity descriptor.
  function collectEntity(all             , i        , into             )         {
    const r = all[i];
    const type = r.type;
    const layer = fstr(r, 8, '0') || '0';
    const paper = fstr(r, 67, '0') === '1';
    const ocsFlip = fnum(r, 230, 1) < 0;
    const fx = (x        ) => (ocsFlip ? -x : x);
    switch (type) {
      case 'LINE':
        into.push({ type: 'LINE', layer, paper, x1: fnum(r, 10), y1: fnum(r, 20), x2: fnum(r, 11), y2: fnum(r, 21) });
        return i;
      case 'LWPOLYLINE': {
        const closed = (parseInt(fstr(r, 70, '0'), 10) & 1) === 1;
        into.push({ type: 'PL', layer, paper, pts: expandBulges(lwVertices(r, ocsFlip), closed), closed });
        return i;
      }
      case 'POLYLINE': {
        const flags = parseInt(fstr(r, 70, '0'), 10) || 0;
        const closed = (flags & 1) === 1;
        const mesh = (flags & (16 | 64)) !== 0;
        const { verts, j } = oldVertices(all, i, ocsFlip);
        if (!mesh) into.push({ type: 'PL', layer, paper, pts: expandBulges(verts, closed), closed });
        return j;
      }
      case 'CIRCLE':
        into.push({ type: 'CIRCLE', layer, paper, cx: fx(fnum(r, 10)), cy: fnum(r, 20), r: fnum(r, 40) });
        return i;
      case 'ARC': {
        let a0 = (fnum(r, 50) * Math.PI) / 180, a1 = (fnum(r, 51) * Math.PI) / 180;
        if (ocsFlip) [a0, a1] = [Math.PI - a1, Math.PI - a0];
        into.push({ type: 'ARC', layer, paper, cx: fx(fnum(r, 10)), cy: fnum(r, 20), r: fnum(r, 40), a0, a1 });
        return i;
      }
      case 'ELLIPSE': {
        const { pts, full } = ellipsePoints(r, ocsFlip);
        into.push({ type: 'PL', layer, paper, pts, closed: full });
        return i;
      }
      case 'SPLINE': {
        const pts = splinePoints(r);
        const closed = (parseInt(fstr(r, 70, '0'), 10) & 1) === 1;
        if (pts.length >= 2) into.push({ type: 'PL', layer, paper, pts, closed });
        return i;
      }
      case 'TEXT':
      case 'ATTRIB': {
        const t = textEntity(r, type, { layer, paper }, ocsFlip);
        if (t) into.push(t);
        return i;
      }
      case 'MTEXT':
        into.push(mtextEntity(r, { layer, paper }));
        return i;
      case 'INSERT': {
        const sx = fnum(r, 41, 1), sy = fnum(r, 42, 1);
        // (placed in its frame, point and rotation as the file gives them; mirror turns that frame's x the other way)
        const ent                         = {
          type: 'INSERT', layer, paper, name: fstr(r, 2), x: fnum(r, 10), y: fnum(r, 20), sx, sy,
          rot: (fnum(r, 50) * Math.PI) / 180, cols: parseInt(fstr(r, 70, '1'), 10) || 1, rows: parseInt(fstr(r, 71, '1'), 10) || 1,
          colSp: fnum(r, 44, 0), rowSp: fnum(r, 45, 0), mirror: ocsFlip, attribs: [],
        };
        let j = i;
        if (fstr(r, 66, '0') === '1') {
          for (j = i + 1; j < all.length; j++) {
            const a = all[j];
            if (a.type === 'ATTRIB') collectEntity(all, j, ent.attribs);
            else if (a.type === 'SEQEND') break;
            else { j--; break; }
          }
          // attribs are already in WCS: emitted with the parent transform, not the block's
        }
        into.push(ent);
        return j;
      }
      case 'DIMENSION':
        into.push({ type: 'DIMENSION', layer, paper, name: fstr(r, 2) });
        return i;
      default:
        if (!['VERTEX', 'SEQEND', 'ENDBLK', 'BLOCK'].includes(type)) ignored.set(type, (ignored.get(type) || 0) + 1);
        return i;
    }
  }

  walk(modelEnts, root, null, 0);

  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  const grow = (x        , y        ) => { if (x < minX) minX = x; if (y < minY) minY = y; if (x > maxX) maxX = x; if (y > maxY) maxY = y; };
  for (const e of out) {
    if (e.t === 'line') { grow(e.a[0], e.a[1]); grow(e.b[0], e.b[1]); }
    else if (e.t === 'pl') for (const p of e.pts) grow(p[0], p[1]);
    else if (e.t === 'circle' || e.t === 'arc') { grow(e.c[0] - e.r, e.c[1] - e.r); grow(e.c[0] + e.r, e.c[1] + e.r); }
    else if (e.t === 'text') grow(e.p[0], e.p[1]);
  }
  const bbox = out.length ? { minX, minY, maxX, maxY } : null;
  warnings.push(...leftOut({ nowhere, truncated, points, maxPoints, maxEnt, most, records: recs.length }));
  if (ignored.size) warnings.push(`Skipped: ${[...ignored].map(([k, v]) => `${v} ${k}`).join(', ')}`);
  if (insunits === 0 && !opts.assumeUnits) warnings.push('Drawing has no units ($INSUNITS = 0); millimetres assumed');
  const layers = [...layerCount].map(([name, count]) => ({ name, color: layerInfo.get(name)?.color ?? 7, count })).sort((a, b) => b.count - a.count);
  const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  return { entities: out, units, unitScale, bbox, layers, warnings, ms: Math.round(t1 - t0) };
}

// Convert parsed CAD entities back to display-list items (used by tests and re-export), as items of
// the class cat.
export function entitiesToItems(entities                      , cat        ) {
  return entities.map((en) => {
    switch (en.t) {
      case 'line': return { cat, t: 'line', a: en.a, b: en.b, stroke: '#000', w: 'thin' };
      case 'pl': return { cat, t: 'pl', pts: en.pts, closed: en.closed, stroke: '#000', w: 'thin' };
      case 'circle': return { cat, t: 'circle', c: en.c, r: en.r, stroke: '#000', w: 'thin' };
      case 'arc': return { cat, t: 'arc', c: en.c, r: en.r, a0: en.a0, a1: en.a1, stroke: '#000', w: 'thin' };
      case 'text': return { cat, t: 'text', p: en.p, text: en.text, size: en.h, rot: en.rot, align: en.align || 'left', base: 'bottom' };
      default: return null;
    }
  }).filter(Boolean);
}
