// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Drawing in the Object Editor: sketching a form or a plan symbol in a view, point by point, and moving,
// mirroring, copying and deleting what is selected.
import { app } from '../../../src/plugin.js';
import { fmtLen, parseLen } from '../../../src/core/units.js';
import { h, round3, PANE_WP, PANE_NAME, unproject, shiftExpr, negExpr, subExpr } from './util.js';
import { hasFormulas } from '../formulas.js';
                                                
                                                                           
import { ed, redraw, toast, FORM_LABEL, SYMBOLS, redraw2d, formName, selObj, commit, evaluateNow } from './session.js';

const near = (a          , b          ) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 0.5;
const f3 = (v        ) => String(round3(v));
const fp = (p          ) => [f3(p[0]), f3(p[1])];
const defaultMat = () => { const p = ed?.fam.params.find((q) => q.kind === 'material'); return p ? `param:${p.name}` : 'm-default'; };
const isPoly = (t        , ts             ) => t === 'extrusion' || t === 'blend' || t === 'sweep' || (t === 'revolve' && ts.phase === 'profile');

export function clean(pts            ) {
  const out             = [];
  for (const p of pts) if (!out.length || !near(p, out[out.length - 1])) out.push(p);
  if (out.length > 2 && near(out[0], out[out.length - 1])) out.pop();
  return out;
}

export function sketchPoint(kind          , p          ) {
  if (!ed) return;
  const t = ed.tool;
  if (SYMBOLS.has(t) && kind !== 'plan') { toast('Plan symbols are drawn in the Plan view.', 'warn'); return; }
  if (!ed.ts || ed.ts.pane !== kind) {
    if (ed.ts?.pts?.length || ed.ts?.base) toast(`The sketch started in the ${PANE_NAME[ed.ts.pane]} view; it starts again here.`);
    ed.ts = { pane: kind, pts: [], phase: t === 'revolve' ? 'axis' : t === 'blend' ? 'base' : 'pts' };
  }
  const ts = ed.ts;
  if (isPoly(t, ts)) {
    if (ts.pts.length >= (t === 'sweep' ? 2 : 3) && near(p, ts.pts[0])) { ts.closed = true; sketchFinish(kind); return; }
    if (ts.pts.length && near(p, ts.pts[ts.pts.length - 1])) return;
    ts.pts.push(p);
    redraw2d();
    redraw.prompt();
    return;
  }
  ts.pts.push(p);
  const pts = ts.pts;
  if (t === 'box' && pts.length === 2) {
    const [a, b] = pts;
    const w = Math.abs(b[0] - a[0]), d = Math.abs(b[1] - a[1]);
    if (w < 1 || d < 1) { pts.pop(); return; }
    const mu = (a[0] + b[0]) / 2, mv = (a[1] + b[1]) / 2, lo = Math.min(a[1], b[1]);
    const box = kind === 'plan' ? { x: f3(mu), y: f3(mv), z: '0', w: f3(w), d: f3(d), h: '300' }
      : kind === 'front' ? { x: f3(mu), y: '0', z: f3(lo), w: f3(w), d: '100', h: f3(d) }
        : { x: '0', y: f3(mu), z: f3(lo), w: '100', d: f3(w), h: f3(d) };
    addForm({ kind: 'box', ...box });
  } else if (t === 'cylinder' && pts.length === 2) {
    const r = Math.hypot(pts[1][0] - pts[0][0], pts[1][1] - pts[0][1]);
    if (r < 1) { pts.pop(); return; }
    const [u, v] = pts[0];
    const cyl = kind === 'plan' ? { cx: f3(u), cy: f3(v), cz: '0', axis: 'z', h: '300' }
      : kind === 'front' ? { cx: f3(u), cy: '-50', cz: f3(v), axis: 'y', h: '100' }
        : { cx: '-50', cy: f3(u), cz: f3(v), axis: 'x', h: '100' };
    addForm({ kind: 'cylinder', ...cyl, r: f3(r), segments: '24' });
  } else if (t === 'revolve' && ts.phase === 'axis' && pts.length === 2) {
    if (near(pts[0], pts[1])) { pts.pop(); return; }
    ts.axis = pts.slice();
    ts.pts = [];
    ts.phase = 'profile';
  } else if (t === 'line' && pts.length === 2) {
    addSymbol({ t: 'line', a: fp(pts[0]), b: fp(pts[1]), w: 'proj' });
    ed.ts = { pane: kind, pts: [pts[1]], phase: 'pts' };
  } else if (t === 'circle' && pts.length === 2) {
    const r = Math.hypot(pts[1][0] - pts[0][0], pts[1][1] - pts[0][1]);
    if (r < 1) { pts.pop(); return; }
    ed.ts = null;
    addSymbol({ t: 'circle', c: fp(pts[0]), r: f3(r), w: 'proj' });
  } else if (t === 'arc' && pts.length === 3) {
    const [c, s, e] = pts;
    const r = Math.hypot(s[0] - c[0], s[1] - c[1]);
    ed.ts = null;
    if (r < 1) return;
    const deg = (q          ) => (Math.atan2(q[1] - c[1], q[0] - c[0]) * 180) / Math.PI;
    addSymbol({ t: 'arc', c: fp(c), r: f3(r), a0: f3(deg(s)), a1: f3(deg(e)), w: 'fine' });
  }
  redraw2d();
  redraw.prompt();
}

export function sketchFinish(kind          ) {
  if (!ed) return;
  const ts = ed.ts;
  if (!ts || ts.pane !== kind) return;
  const t = ed.tool;
  const pts = clean(ts.pts);
  const wp = structuredClone(PANE_WP[kind]);
  const need = (n        , what        ) => { toast(`${what} needs at least ${n} points.`, 'warn'); };
  if (t === 'extrusion') {
    if (pts.length < 3) return need(3, 'An extrusion profile');
    addForm({ kind: 'extrusion', plane: kind, profile: pts.map(fp), from: kind === 'plan' ? '0' : '-50', to: kind === 'plan' ? '300' : '50' });
  } else if (t === 'blend') {
    if (pts.length < 3) return need(3, ts.phase === 'base' ? 'The blend\'s base' : 'The blend\'s top');
    if (ts.phase === 'base') { ts.base = pts; ts.pts = []; ts.phase = 'top'; ts.closed = false; redraw2d(); redraw.prompt(); return; }
    if (!ts.base) return need(3, 'The blend\'s base');
    addForm({ kind: 'blend', base: ts.base.map(fp), top: pts.map(fp), from: '0', to: '300', wp });
  } else if (t === 'revolve') {
    if (ts.phase !== 'profile' || !ts.axis) return;
    if (pts.length < 3) return need(3, 'A revolve profile');
    addForm({ kind: 'revolve', loops: [pts.map(fp)], axis: ts.axis.map(fp), a0: '0', a1: '360', wp });
  } else if (t === 'sweep') {
    if (pts.length < 2) return need(2, 'A sweep path');
    addForm({ kind: 'sweep', path: pts.map(fp), closed: !!ts.closed && pts.length > 2, profileSpec: { kind: 'rect', w: '50', h: '50', d: '50', just: 'bottom' }, wp });
  }
  ed.ts = null;
  redraw2d();
  redraw.prompt();
}

export function addForm(props            ) {
  if (!ed) return;
  const s = { name: '', ...props, mat: defaultMat(), visible: '' };
  if (ed.makeVoid) s.void = true;
  const n = ed.fam.solids.filter((x) => x.kind === s.kind && !!x.void === !!s.void).length + 1;
  s.name = `${s.void ? 'Void ' : ''}${FORM_LABEL[s.kind ?? ''] ?? 'Form'} ${n}`;
  ed.fam.solids.push(s);
  ed.ts = null;
  ed.sel = { kind: 'solid', i: ed.fam.solids.length - 1 };
  commit();
  redraw.edit();
  redraw.ribbon();
  const r = ed.ev?.solids[ed.sel.i];
  if (r?.error) toast(`${s.name}: ${r.error}`, 'warn');
}

function addSymbol(item            ) {
  if (!ed) return;
  ed.fam.symbolic.push(item);
  ed.sel = { kind: 'sym', i: ed.fam.symbolic.length - 1 };
  commit();
  redraw.edit();
  redraw.ribbon();
}

// ---------------------------------------------------------------- moving, mirroring, copying
/** A form or symbol moved by d = [dx, dy, dz] (formula fields stay formulas). */
function moveItem(o            , [dx, dy, dz]          , isSym         ) {
  const S = shiftExpr;
  const P2 = (p        , a        , b        ) => { p[0] = S(p[0], a); p[1] = S(p[1], b); };
  if (isSym) {
    if (o.t === 'line' && o.a && o.b) { P2(o.a, dx, dy); P2(o.b, dx, dy); }
    if (o.t === 'pl') o.pts?.forEach((p) => { P2(p, dx, dy); });
    if ((o.t === 'arc' || o.t === 'circle') && o.c) P2(o.c, dx, dy);
    return o;
  }
  if (o.wp) { o.wp = { ...o.wp, o: [o.wp.o[0] + dx, o.wp.o[1] + dy, o.wp.o[2] + dz] }; return o; }
  if (o.kind === 'box') { o.x = S(o.x, dx); o.y = S(o.y, dy); o.z = S(o.z, dz); }
  else if (o.kind === 'cylinder') { o.cx = S(o.cx, dx); o.cy = S(o.cy, dy); o.cz = S(o.cz, dz); }
  else if (o.kind === 'extrusion') {
    const pl = o.plane || 'plan';
    const [du, dv, dn] = pl === 'plan' ? [dx, dy, dz] : pl === 'front' ? [dx, dz, dy] : [dy, dz, dx];
    (o.profile            ).forEach((p) => { P2(p, du, dv); });
    o.from = S(o.from, dn); o.to = S(o.to, dn);
  }
  return o;
}

/** A form or symbol mirrored across the left-right ('x') or front-back ('y') centre line. */
function mirrorItem(o            , axis           , isSym         ) {
  const N = negExpr;
  const flip = (p        ) => { const k = axis === 'x' ? 0 : 1; p[k] = N(p[k]); };
  if (isSym) {
    if (o.t === 'line' && o.a && o.b) { flip(o.a); flip(o.b); }
    if (o.t === 'pl') o.pts?.forEach(flip);
    if ((o.t === 'arc' || o.t === 'circle') && o.c) flip(o.c);
    if (o.t === 'arc') [o.a0, o.a1] = axis === 'x' ? [subExpr('180', o.a1), subExpr('180', o.a0)] : [N(o.a1), N(o.a0)];
    return o;
  }
  if (o.wp) {
    const f = (v          ) => (axis === 'x' ? [-v[0], v[1], v[2]] : [v[0], -v[1], v[2]]);
    o.wp = { ...o.wp, o: f(o.wp.o), u: f(o.wp.u), v: f(o.wp.v), n: f(o.wp.n) };
    return o;
  }
  if (o.kind === 'box') { if (axis === 'x') o.x = N(o.x); else o.y = N(o.y); }
  else if (o.kind === 'cylinder') {
    const ax = o.axis || 'z';
    if (axis === 'x') o.cx = ax === 'x' ? subExpr(N(o.cx), o.h) : N(o.cx);
    else o.cy = ax === 'y' ? subExpr(N(o.cy), o.h) : N(o.cy);
  } else if (o.kind === 'extrusion') {
    const pl = o.plane || 'plan';
    const flipEnds = () => { [o.from, o.to] = [N(o.to), N(o.from)]; };
    if (pl === 'plan') (o.profile            ).forEach((p) => { const k = axis === 'x' ? 0 : 1; p[k] = N(p[k]); });
    else if (pl === 'front') { if (axis === 'x') (o.profile            ).forEach((p) => { p[0] = N(p[0]); }); else flipEnds(); }
    else if (axis === 'x') flipEnds(); else (o.profile            ).forEach((p) => { p[0] = N(p[0]); });
  }
  return o;
}

export function dragSel(sel         , kind          , d2          , done         ) {
  if (!ed) return;
  const isSym = sel.kind === 'sym';
  if (isSym && kind !== 'plan') return;
  const list = isSym ? ed.fam.symbolic : ed.fam.solids;
  if (!ed.dragOrig || ed.dragOrig.i !== sel.i || ed.dragOrig.kind !== sel.kind) ed.dragOrig = { ...sel, obj: structuredClone(list[sel.i]) };
  const d3 = unproject(kind, d2[0], d2[1]);
  list[sel.i] = moveItem(structuredClone(ed.dragOrig.obj), d3, isSym);
  if (done) {
    ed.dragOrig = null;
    if (Math.hypot(...d3) > 1e-9) { commit(); redraw.edit(); }
    return;
  }
  evaluateNow();
  redraw2d();
}

export function duplicateSel() {
  if (!ed) return;
  const o = selObj(), sel = ed.sel;
  if (!o || !sel) return;
  const c = structuredClone(o);
  if (sel.kind === 'solid') {
    c.name = `${formName(o)} copy`;
    ed.fam.solids.push(c);
    ed.sel = { kind: 'solid', i: ed.fam.solids.length - 1 };
  } else {
    ed.fam.symbolic.push(c);
    ed.sel = { kind: 'sym', i: ed.fam.symbolic.length - 1 };
  }
  commit(); redraw.edit(); redraw.ribbon();
  toast('Copied in place: drag the copy, or use Move.');
}

export function mirrorSel(axis           ) {
  if (!ed) return;
  const o = selObj(), sel = ed.sel;
  if (!o || !sel) return;
  const isSym = sel.kind === 'sym';
  const c = mirrorItem(structuredClone(o), axis, isSym);
  if (!isSym) { c.name = `${formName(o)} mirrored`; ed.fam.solids.push(c); ed.sel = { kind: 'solid', i: ed.fam.solids.length - 1 }; }
  else { ed.fam.symbolic.push(c); ed.sel = { kind: 'sym', i: ed.fam.symbolic.length - 1 }; }
  commit(); redraw.edit(); redraw.ribbon();
}

export function deleteSel() {
  if (!ed) return;
  if (!ed.sel) return;
  if (ed.sel.kind === 'solid') ed.fam.solids.splice(ed.sel.i, 1); else ed.fam.symbolic.splice(ed.sel.i, 1);
  ed.sel = null;
  commit(); redraw.edit(); redraw.ribbon();
}

export function moveDialog() {
  if (!ed) return;
  const o = selObj(), sel = ed.sel;
  if (!o || !sel) return;
  const isSym = sel.kind === 'sym';
  const ins                                   = {};
  app.dialogs.modal({
    title: 'Move', width: 340,
    build: (b             ) => {
      for (const k of isSym ? ['X', 'Y'] : ['X', 'Y', 'Z']) {
        ins[k] = h('input', { type: 'text', value: fmtLen(0) });
        b.append(h('div', { class: 'row' }, h('label', { text: `Along ${k}:` }), ins[k]));
      }
      b.append(h('div', { class: 'note', text: `X runs left to right, Y front to back, Z up.${hasFormulas() ? ' Fields that are formulas stay formulas.' : ''}` }));
    },
    buttons: [
      {
        label: 'Move', primary: true, run: () => {
          const d = ['X', 'Y', 'Z'].map((k) => (ins[k] ? parseLen(ins[k].value) : 0));
          if (d.some((v) => !Number.isFinite(v))) { toast('Type a length for each direction.', 'err'); return false; }
          if (!ed?.sel) return false;
          const list = isSym ? ed.fam.symbolic : ed.fam.solids;
          list[ed.sel.i] = moveItem(structuredClone(o), d, isSym);
          commit(); redraw.edit();
          return true;
        },
      },
      { label: 'Cancel' },
    ],
  });
}
