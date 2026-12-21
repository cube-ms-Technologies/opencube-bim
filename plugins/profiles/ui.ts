// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Profiles in the interface: the Profile Editor (sketch or type the outline and its holes, start
// from a preset, set the insertion point), File > Settings > Profiles, Link & Import > Import
// Profile (a DXF outline), the profile pickers in Type Settings and the railing types'
// Intermediate Rails dialog.
import { app, actions } from '../../src/plugin.js';
import { modal, confirm, h, esc, listbox, shell } from '../../src/plugin/ui.js';
import { fmtLen, parseLen, lengthProblem, fmtArea as fmtAreaM2 } from '../../src/core/units.js';
import * as P from './profiles.js';
import type { PresetSettings, ProfileType, Shape, ShapeIn } from './profiles.js';
import type { Doc, Param } from '../../src/plugin-api/declared.js';

/** What `h` sets on the element it makes: class, html, style and on<event> listeners, and any other attribute (true for an empty one; null, undefined and false set nothing). Values of every kind, listeners too, so any. */
/** A child `h` appends: an element, or text; null and undefined are left out. */
/** What the Profile Editor opens on, besides a profile: a new profile's usage and name, and the outline to start from. */
/** A dialog (src/ui/dialogs.js, not type-checked yet): its title and width, what builds its body, its buttons (a run that gives false keeps it open), and what runs however it closes. */
type Modal = (opts: { title: string; width?: number | string; build(body: HTMLElement): void; buttons?: { label: string; primary?: boolean; run?(): unknown }[]; onClose?(): void }) => unknown;
interface EditOptions { usage?: string; name?: string; init?: { outer: number[][]; holes?: number[][][] } }
/**
 * The Profile Editor's state: the profile's name, usage, preset and insertion point, its loops (the
 * outline, then the holes) with the loop and point selected, a sketch in progress, the pointer, a
 * point being dragged, and the view (its centre and scale, null to fit it again).
 */
/** The editor's view: the model point at its middle and how many SVG units a model unit is. */
interface Cam { cx: number; cy: number; k: number }
interface EditorState {
  name: string;
  usage: string;
  preset: PresetSettings | null;
  anchor: string | null;
  loops: number[][][];
  active: number;
  sel: number | null;
  draw: { hole: boolean; pts: number[][] } | null;
  cursor: number[] | null;
  drag: { li: number; i: number; moved: boolean; inserted?: boolean } | null;
  view: Cam | null;
}

const keep = (e: Event) => e.stopPropagation(); // keys in our inputs never reach the dialog's Enter / Esc
// section areas are small: square millimetres up to 1 m²
const fmtArea = (a: number) => (a < 1e6 ? `${Math.round(a).toLocaleString()} mm²` : fmtAreaM2(a));
const doc = (): Doc => app.doc;
// why a typed length is not taken
const refusal = (typed: string) => lengthProblem(typed) || `"${typed}" is not a length.`;

// A small picture of a profile (outline and holes) as SVG markup.
export function profileThumb(shape: ShapeIn, size = 44) {
  const b = P.shapeBox(shape), outer = shape.outer;
  if (!b || !outer) return `<svg width="${size}" height="${size}" aria-hidden="true"></svg>`;
  const ext = Math.max(b.w, b.h, 1), k = (size - 6) / ext;
  const cx = (b.minX + b.maxX) / 2, cy = (b.minY + b.maxY) / 2;
  const d = [outer, ...(shape.holes || [])].map((r) => `M${r.map((p) => `${(size / 2 + (p[0] - cx) * k).toFixed(1)},${(size / 2 - (p[1] - cy) * k).toFixed(1)}`).join('L')}Z`).join('');
  return `<svg class="pf-thumb" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" aria-hidden="true"><path d="${d}" fill-rule="evenodd"/></svg>`;
}

// ---------------------------------------------------------------- picker (Type Settings)
// A profile chooser for a type parameter of kind 'profile' (p.usage, p.none): the list, New...
// (opens the editor for a new profile of that usage) and Edit... (the chosen one).
export function profilePicker(value: string, onChange: (id: string) => void, p: Partial<Param> = {}) {
  const wrap = h('span', { class: 'pf-pick' });
  const sel = h('select', { title: 'Profile' });
  sel.append(h('option', { value: '' }, p.none || '<None>'));
  for (const t of P.profilesOf(doc(), p.usage)) sel.append(h('option', { value: t.id }, `${t.name}${t.usage !== p.usage && p.usage ? ` (${P.usageLabel(t.usage)})` : ''}`));
  if (value && !doc().type(value)) sel.append(h('option', { value }, '<missing profile>'));
  sel.value = value || '';
  sel.onchange = () => onChange(sel.value);
  const edit = h('button', { class: 'btn sm', type: 'button', title: 'Edit the chosen profile', disabled: !value || !doc().type(value), onclick: async () => { if (await editProfile(sel.value)) onChange(sel.value); } }, 'Edit...');
  const add = h('button', { class: 'btn sm', type: 'button', title: 'Make a new profile and use it', onclick: async () => { const id = await editProfile(null, { usage: p.usage || 'generic' }); if (id) onChange(id); } }, 'New...');
  wrap.append(sel, edit, add);
  return wrap;
}

// ---------------------------------------------------------------- Profile Editor
/** What a new profile of a usage starts from: the preset given or the usage's own, at the sizes the usage gives it. */
function startPreset(usage: string, kind?: string): PresetSettings {
  const [own, sizes] = P.usageOf(usage)?.start || ['round'];
  const k = kind || own;
  return { kind: k, ...P.presetDefaults(k), ...(k === own ? sizes : {}) };
}

const W = 460, H = 380;
const niceStep = (v: number) => { const p = 10 ** Math.floor(Math.log10(v)); return [1, 2, 5, 10].map((m) => m * p).find((s) => s >= v) || 10 * p; };

// Edit a profile (id) or make a new one (id null; opts.usage, opts.name, opts.init { outer, holes }).
// Resolves to the profile's id when saved, null when cancelled.
export function editProfile(id: string | null, opts: EditOptions = {}): Promise<string | null> {
  P.ensureProfiles(doc());
  const t = id ? doc().type(id) : null;
  const usage0 = t?.usage || opts.usage || 'generic';
  const S: EditorState = {
    name: t?.name || opts.name || 'New Profile',
    usage: usage0,
    // (a profile from a preset no loaded plugin brings is edited as sketched)
    preset: t ? (t.preset && P.presetOf(t.preset.kind) ? { ...t.preset } : null) : opts.init ? null : startPreset(usage0),
    anchor: null,
    loops: [], active: 0, sel: null, draw: null, cursor: null, drag: null, view: null,
  };
  if (t) S.loops = [t.outer ?? [], ...(t.holes || [])].map((r) => r.map((p: number[]) => [...p]));
  else if (opts.init) S.loops = [opts.init.outer, ...(opts.init.holes || [])].map((r) => r.map((p) => [...p]));
  else {
    const pre = S.preset, s = pre && P.presetShape(pre.kind, pre, S.usage);
    S.loops = s ? shapeLoops(s) : [];
  }
  const history: string[] = [];
  const snapshot = () => { history.push(JSON.stringify({ loops: S.loops, preset: S.preset, anchor: S.anchor })); if (history.length > 100) history.shift(); };
  const undo = () => { const s = history.pop(); if (!s) return; Object.assign(S, JSON.parse(s)); S.sel = null; S.active = Math.min(S.active, S.loops.length - 1); refresh(); };
  const shape = (): Shape => ({ outer: S.loops[0] || [], holes: S.loops.slice(1) });
  let svg: SVGSVGElement, side: HTMLDivElement, readout: HTMLDivElement, table: HTMLDivElement, presetHost: HTMLDivElement, loopSel: HTMLSelectElement, saved: string | null = null;

  function shapeLoops(s: Shape) { return [s.outer, ...(s.holes || [])].map((r) => r.map((p) => [...p])); }
  function applyPreset() {
    if (!S.preset) return;
    let s = P.presetShape(S.preset.kind, S.preset, S.usage);
    if (!s) return;
    if (S.anchor && !P.presetOf(S.preset.kind)?.usage) s = P.anchorShape(s, S.anchor);
    S.loops = shapeLoops(s);
    S.sel = null; S.active = 0;
  }
  const edited = () => { S.preset = null; };

  // ---- view transform (fits the shape and the origin, frozen while dragging or sketching)
  function fit(): Cam {
    const pts = S.loops.flat().concat([[0, 0]]);
    if (S.draw) pts.push(...S.draw.pts);
    const minX = Math.min(...pts.map((p) => p[0])), maxX = Math.max(...pts.map((p) => p[0]));
    const minY = Math.min(...pts.map((p) => p[1])), maxY = Math.max(...pts.map((p) => p[1]));
    const ext = Math.max(maxX - minX, maxY - minY, 20);
    const k = Math.min((W - 90) / Math.max(maxX - minX, ext * 0.3), (H - 90) / Math.max(maxY - minY, ext * 0.3));
    S.view = { cx: (minX + maxX) / 2, cy: (minY + maxY) / 2, k };
    return S.view;
  }
  // the view as it is, fitted first where it is not yet
  const cam = (): Cam => S.view ?? fit();
  const sx = (x: number) => W / 2 + (x - cam().cx) * cam().k;
  const sy = (y: number) => H / 2 - (y - cam().cy) * cam().k;
  const toModel = (ev: MouseEvent) => {
    const r = svg.getBoundingClientRect();
    const X = ((ev.clientX - r.left) / r.width) * W, Y = ((ev.clientY - r.top) / r.height) * H;
    const { cx, cy, k } = cam();
    return [cx + (X - W / 2) / k, cy - (Y - H / 2) / k];
  };
  const snapStep = () => (niceStep(14 / cam().k) >= 5 ? 1 : 0.5);
  const snap = (p: number[]) => { const s = snapStep(); return [Math.round(p[0] / s) * s, Math.round(p[1] / s) * s]; };

  // ---- drawing
  function draw() {
    const { cx, cy, k } = S.view && (S.drag || S.draw) ? S.view : fit();
    const step = niceStep(14 / k), major = 5 * step;
    const x0 = cx - W / 2 / k, x1 = cx + W / 2 / k, y0 = cy - H / 2 / k, y1 = cy + H / 2 / k;
    let g = '';
    const isMajor = (v: number) => Math.abs(v / major - Math.round(v / major)) < 1e-3;
    for (let i = Math.ceil(x0 / step); i * step <= x1; i++) g += `<line class="${isMajor(i * step) ? 'pe-maj' : 'pe-min'}" x1="${sx(i * step)}" y1="0" x2="${sx(i * step)}" y2="${H}"/>`;
    for (let i = Math.ceil(y0 / step); i * step <= y1; i++) g += `<line class="${isMajor(i * step) ? 'pe-maj' : 'pe-min'}" x1="0" y1="${sy(i * step)}" x2="${W}" y2="${sy(i * step)}"/>`;
    g += `<line class="pe-axx" x1="0" y1="${sy(0)}" x2="${W}" y2="${sy(0)}"/><line class="pe-axy" x1="${sx(0)}" y1="0" x2="${sx(0)}" y2="${H}"/>`;
    const hint = P.usageOf(S.usage)?.hint || ['', ''];
    g += `<text class="pe-hint" x="6" y="${Math.min(H - 6, Math.max(12, sy(0) - 5))}">${esc(hint[0])}</text>`;
    if (hint[1]) g += `<text class="pe-hint" x="${W - 6}" y="${Math.min(H - 6, Math.max(12, sy(0) + 14))}" text-anchor="end">${esc(hint[1])}</text>`;
    g += `<circle class="pe-origin" cx="${sx(0)}" cy="${sy(0)}" r="4"/>`;
    // the shape
    const d = S.loops.filter((r) => r.length >= 2).map((r) => `M${r.map((p) => `${sx(p[0])},${sy(p[1])}`).join('L')}Z`).join('');
    const err = P.validateShape(shape());
    g += `<path class="pe-shape${err ? ' bad' : ''}" d="${d}" fill-rule="evenodd"/>`;
    const act = S.loops[S.active] || [];
    if (act.length >= 2) g += `<path class="pe-active" d="M${act.map((p) => `${sx(p[0])},${sy(p[1])}`).join('L')}Z"/>`;
    // dimensions: overall width and height, the selected point's edges and coordinates
    const b = P.shapeBox(shape());
    if (b && b.w > 0 && b.h > 0) {
      const yb = sy(b.minY) + 24, xl = sx(b.minX) - 24;
      g += `<path class="pe-dim" d="M${sx(b.minX)},${yb}H${sx(b.maxX)}M${sx(b.minX)},${yb - 5}v10M${sx(b.maxX)},${yb - 5}v10M${sx(b.minX)},${sy(b.minY) + 4}V${yb + 4}M${sx(b.maxX)},${sy(b.minY) + 4}V${yb + 4}"/>`;
      g += `<text class="pe-dimt" x="${(sx(b.minX) + sx(b.maxX)) / 2}" y="${yb - 4}" text-anchor="middle">${esc(fmtLen(b.w))}</text>`;
      g += `<path class="pe-dim" d="M${xl},${sy(b.minY)}V${sy(b.maxY)}M${xl - 5},${sy(b.minY)}h10M${xl - 5},${sy(b.maxY)}h10M${sx(b.minX) - 4},${sy(b.minY)}H${xl - 4}M${sx(b.minX) - 4},${sy(b.maxY)}H${xl - 4}"/>`;
      g += `<text class="pe-dimt" transform="translate(${xl - 5},${(sy(b.minY) + sy(b.maxY)) / 2}) rotate(-90)" text-anchor="middle">${esc(fmtLen(b.h))}</text>`;
    }
    if (S.sel != null && act[S.sel]) {
      const n = act.length, p = act[S.sel];
      for (const q of [act[(S.sel + n - 1) % n], act[(S.sel + 1) % n]]) {
        const L = Math.hypot(q[0] - p[0], q[1] - p[1]);
        g += `<text class="pe-edge" x="${(sx(p[0]) + sx(q[0])) / 2}" y="${(sy(p[1]) + sy(q[1])) / 2 - 4}" text-anchor="middle">${esc(fmtLen(L))}</text>`;
      }
      g += `<text class="pe-coord" x="${sx(p[0]) + 8}" y="${sy(p[1]) - 8}">${esc(`${fmtLen(p[0])}, ${fmtLen(p[1])}`)}</text>`;
    }
    // points
    S.loops.forEach((r, li) => { r.forEach((p, i) => { g += `<circle class="pe-pt${li === S.active ? ' act' : ''}${li === S.active && i === S.sel ? ' sel' : ''}" cx="${sx(p[0])}" cy="${sy(p[1])}" r="${li === S.active ? 4.5 : 3}"/>`; }); });
    // sketching
    if (S.draw) {
      const pts = [...S.draw.pts, ...(S.cursor ? [S.cursor] : [])];
      if (pts.length) g += `<polyline class="pe-sketch" points="${pts.map((p) => `${sx(p[0])},${sy(p[1])}`).join(' ')}"/>`;
      for (const p of S.draw.pts) g += `<circle class="pe-pt sel" cx="${sx(p[0])}" cy="${sy(p[1])}" r="4"/>`;
      if (S.cursor && S.draw.pts.length) {
        const a = S.draw.pts[S.draw.pts.length - 1];
        g += `<text class="pe-edge" x="${sx(S.cursor[0]) + 10}" y="${sy(S.cursor[1]) + 16}">${esc(fmtLen(Math.hypot(S.cursor[0] - a[0], S.cursor[1] - a[1])))}</text>`;
      }
    }
    svg.innerHTML = g;
  }

  function refresh() { draw(); drawSide(); }

  // ---- the panel beside the drawing
  function drawSide() {
    const sh = shape();
    const err = P.validateShape(sh);
    const b = P.shapeBox(sh);
    readout.innerHTML = '';
    readout.append(
      h('div', {}, `Size ${b ? `${fmtLen(b.w)} x ${fmtLen(b.h)}` : '-'}   Area ${fmtArea(Math.max(0, P.shapeArea(sh)))}   ${S.loops.reduce((s, r) => s + r.length, 0)} points`),
      h('div', { class: err ? 'pe-err' : 'pe-ok' }, err || (S.loops.length > 1 ? `Valid closed section with ${S.loops.length - 1} hole${S.loops.length > 2 ? 's' : ''}.` : 'Valid closed section.')),
    );
    // preset parameters
    presetHost.innerHTML = '';
    const ps = h('select', { onchange: () => { snapshot(); S.preset = ps.value ? startPreset(S.usage, ps.value) : null; if (S.preset) applyPreset(); refresh(); } });
    ps.append(h('option', { value: '' }, S.preset ? '' : 'Custom (sketched)'));
    for (const [k, def] of P.presetsFor(S.usage)) ps.append(h('option', { value: k }, def.label));
    ps.value = S.preset?.kind || '';
    presetHost.append(h('div', { class: 'row' }, h('label', {}, 'Start from'), ps));
    if (S.preset) {
      const grid = h('div', { class: 'pe-params' });
      for (const [k, label] of P.presetOf(S.preset.kind)?.params || []) {
        const inp = h('input', { type: 'text', value: fmtLen(S.preset[k] as number), onkeydown: (e: KeyboardEvent) => { keep(e); if (e.key === 'Enter') inp.blur(); } });
        inp.onchange = () => {
          const v = parseLen(inp.value), pre = S.preset;
          if (!pre) return;
          if (!Number.isFinite(v) || v < 0) {
            shell().toast(Number.isFinite(v) ? `${label} cannot be less than zero.` : refusal(inp.value), 'err');
            inp.value = fmtLen(pre[k] as number); return;
          }
          snapshot(); S.preset = { ...pre, [k]: v }; applyPreset(); refresh();
        };
        grid.append(h('label', {}, label), inp);
      }
      presetHost.append(grid);
    }
    // loops and their points
    loopSel.innerHTML = '';
    S.loops.forEach((r, i) => { loopSel.append(h('option', { value: i }, i ? `Hole ${i} (${r.length} points)` : `Outline (${r.length} points)`)); });
    loopSel.value = String(S.active);
    table.innerHTML = '';
    const tb = h('table', { class: 'grid pe-pts' }, h('tr', {}, h('th', {}, '#'), h('th', {}, 'X'), h('th', {}, 'Y'), h('th', {}, '')));
    (S.loops[S.active] || []).forEach((p, i) => {
      const cell = (j: number) => {
        const inp = h('input', { type: 'text', value: fmtLen(p[j]), onkeydown: (e: KeyboardEvent) => { keep(e); if (e.key === 'Enter') inp.blur(); }, onfocus: () => { S.sel = i; draw(); } });
        inp.onchange = () => {
          const v = parseLen(inp.value);
          if (!Number.isFinite(v)) { shell().toast(refusal(inp.value), 'err'); inp.value = fmtLen(p[j]); return; }
          snapshot(); edited(); S.loops[S.active][i][j] = v; S.view = null; refresh();
        };
        return inp;
      };
      const del = h('button', { class: 'pe-x', type: 'button', title: 'Delete this point', onclick: () => removePoint(S.active, i) }, '×');
      tb.append(h('tr', { class: i === S.sel ? 'on' : '', onclick: () => { S.sel = i; draw(); } }, h('td', {}, String(i + 1)), h('td', {}, cell(0)), h('td', {}, cell(1)), h('td', {}, del)));
    });
    table.append(tb);
  }

  function removePoint(li: number, i: number) {
    if ((S.loops[li] || []).length <= 3) { shell().toast(li ? 'A hole needs three points; delete the hole instead.' : 'The outline needs at least three points.', 'warn'); return; }
    snapshot(); edited();
    S.loops[li].splice(i, 1);
    S.sel = null; S.view = null;
    refresh();
  }
  function addPointAfter() {
    const r = S.loops[S.active];
    if (!r?.length) return;
    const i = S.sel ?? r.length - 1, q = r[(i + 1) % r.length];
    snapshot(); edited();
    r.splice(i + 1, 0, [(r[i][0] + q[0]) / 2, (r[i][1] + q[1]) / 2]);
    S.sel = i + 1;
    refresh();
  }

  // ---- pointer handling on the drawing
  const hitPoint = (m: number[]) => {
    const tol = 7 / cam().k;
    let best = null as { li: number; i: number; d: number } | null;
    S.loops.forEach((r, li) => { r.forEach((p, i) => { const d = Math.hypot(p[0] - m[0], p[1] - m[1]); if (d < tol && (!best || d < best.d || li === S.active)) best = { li, i, d }; }); });
    return best;
  };
  const hitEdge = (m: number[]) => {
    const tol = 6 / cam().k;
    let best = null as { li: number; i: number; c: number[]; d: number } | null;
    S.loops.forEach((r, li) => { r.forEach((p, i) => {
      const q = r[(i + 1) % r.length];
      const dx = q[0] - p[0], dy = q[1] - p[1], L2 = dx * dx + dy * dy || 1;
      const t = Math.max(0, Math.min(1, ((m[0] - p[0]) * dx + (m[1] - p[1]) * dy) / L2));
      const c = [p[0] + dx * t, p[1] + dy * t], d = Math.hypot(c[0] - m[0], c[1] - m[1]);
      if (d < tol && t > 0.02 && t < 0.98 && (!best || d < best.d)) best = { li, i, c, d };
    }); });
    return best;
  };
  function finishSketch() {
    const draw = S.draw;
    if (!draw) return;
    const pts = draw.pts;
    if (pts.length < 3) { shell().toast('Sketch at least three points.', 'warn'); return; }
    snapshot(); edited();
    if (draw.hole) { S.loops.push(pts); S.active = S.loops.length - 1; } else { S.loops[0] = pts; S.active = 0; }
    S.draw = null; S.sel = null; S.view = null;
    side.querySelectorAll('.pe-sketching').forEach((b) => { b.classList.remove('pe-sketching'); });
    refresh();
  }
  function startSketch(hole: boolean) {
    S.draw = { hole, pts: [] };
    S.sel = null;
    svg.focus();
    shell().setPrompt?.(hole ? 'Profile Editor: click the hole\'s corners; click the first point or press Enter to close it. Esc stops.' : 'Profile Editor: click the outline\'s corners; click the first point or press Enter to close it. Esc stops.');
    draw();
  }
  function onDown(ev: PointerEvent) {
    if (ev.button !== 0) return;
    svg.focus();
    const m = toModel(ev);
    if (S.draw) {
      const p = snap(m);
      const first = S.draw.pts[0];
      if (first && S.draw.pts.length >= 3 && Math.hypot(first[0] - p[0], first[1] - p[1]) * cam().k < 9) { finishSketch(); return; }
      S.draw.pts.push(p);
      draw();
      return;
    }
    const hp = hitPoint(m);
    if (hp) { S.active = hp.li; S.sel = hp.i; S.drag = { li: hp.li, i: hp.i, moved: false }; svg.setPointerCapture(ev.pointerId); drawSide(); draw(); return; }
    const he = hitEdge(m);
    if (he) {
      snapshot(); edited();
      S.loops[he.li].splice(he.i + 1, 0, snap(he.c));
      S.active = he.li; S.sel = he.i + 1;
      S.drag = { li: he.li, i: he.i + 1, moved: true, inserted: true };
      svg.setPointerCapture(ev.pointerId);
      refresh();
      return;
    }
    S.sel = null;
    draw();
  }
  function onMove(ev: PointerEvent) {
    const m = toModel(ev);
    if (S.draw) { S.cursor = snap(m); draw(); return; }
    if (!S.drag) return;
    if (!S.drag.moved) { snapshot(); edited(); S.drag.moved = true; }
    S.loops[S.drag.li][S.drag.i] = snap(m);
    draw();
  }
  function onUp() {
    if (!S.drag) return;
    const moved = S.drag.moved;
    S.drag = null;
    if (moved) { S.view = null; refresh(); }
  }
  function onKey(ev: KeyboardEvent) {
    if (S.draw) {
      if (ev.key === 'Escape') { ev.stopPropagation(); ev.preventDefault(); S.draw = null; S.cursor = null; draw(); }
      else if (ev.key === 'Enter') { ev.stopPropagation(); ev.preventDefault(); finishSketch(); }
      else if (ev.key === 'Backspace') { ev.stopPropagation(); ev.preventDefault(); S.draw.pts.pop(); draw(); }
      return;
    }
    if ((ev.key === 'Delete' || ev.key === 'Backspace') && S.sel != null) { ev.stopPropagation(); ev.preventDefault(); removePoint(S.active, S.sel); }
    else if (ev.key === 'z' && (ev.ctrlKey || ev.metaKey)) { ev.stopPropagation(); ev.preventDefault(); undo(); }
    else if (ev.key === 'Enter') ev.stopPropagation();
  }

  return new Promise((resolve) => {
    (modal as Modal)({
      title: t ? `Profile Editor — ${t.name}` : 'Profile Editor — New Profile', width: 'min(1000px, 96vw)',
      onClose: () => { shell().setPrompt?.(''); resolve(saved); },
      build: (body: HTMLElement) => {
        body.classList.add('pe-body');
        const nameIn = h('input', { type: 'text', value: S.name, style: 'flex:1', onkeydown: keep, oninput: () => { S.name = nameIn.value; } });
        const useSel = h('select', { onchange: () => { S.usage = useSel.value; const pre = S.preset; if (pre) { if (!P.presetsFor(S.usage).some(([k]) => k === pre.kind)) S.preset = null; else { snapshot(); applyPreset(); } } refresh(); } });
        for (const [k, u] of P.usageList()) useSel.append(h('option', { value: k }, u.label));
        // (a usage no loaded plugin brings stays, under its profiles' family)
        if (!P.usageOf(S.usage)) useSel.append(h('option', { value: S.usage }, t?.family || S.usage));
        useSel.value = S.usage;
        svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
        svg.setAttribute('class', 'pe-svg');
        svg.setAttribute('tabindex', '0');
        svg.addEventListener('pointerdown', onDown);
        svg.addEventListener('pointermove', onMove);
        svg.addEventListener('pointerup', onUp);
        svg.addEventListener('pointerleave', () => { if (S.draw) { S.cursor = null; draw(); } });
        svg.addEventListener('dblclick', (ev) => { const hp = !S.draw && hitPoint(toModel(ev)); if (hp) removePoint(hp.li, hp.i); });
        svg.addEventListener('keydown', onKey);
        readout = h('div', { class: 'pe-readout' });
        presetHost = h('div', { class: 'pe-preset' });
        loopSel = h('select', { onchange: () => { S.active = Number(loopSel.value); S.sel = null; refresh(); } });
        table = h('div', { class: 'pe-table' });
        const anchors = h('div', { class: 'pe-btns' }, ...P.ANCHORS.map(([k, l]) => h('button', { class: 'btn sm', type: 'button', title: `Put the insertion point at the ${l.toLowerCase()} of the section`, onclick: () => {
          snapshot();
          S.anchor = k;
          if (S.preset && !P.presetOf(S.preset.kind)?.usage) applyPreset(); else { const s = P.anchorShape(shape(), k); S.loops = shapeLoops(s); }
          S.view = null; refresh();
        } }, l)));
        const flips = h('div', { class: 'pe-btns' },
          h('button', { class: 'btn sm', type: 'button', onclick: () => { snapshot(); edited(); S.loops = shapeLoops(P.mirrorShape(shape(), 'x')); S.view = null; refresh(); } }, 'Flip left-right'),
          h('button', { class: 'btn sm', type: 'button', onclick: () => { snapshot(); edited(); S.loops = shapeLoops(P.mirrorShape(shape(), 'y')); S.view = null; refresh(); } }, 'Flip up-down'),
          h('button', { class: 'btn sm', type: 'button', title: 'Undo the last change (Ctrl+Z)', onclick: undo }, 'Undo'));
        const sketchOuter = h('button', { class: 'btn sm', type: 'button', onclick: () => { sketchOuter.classList.add('pe-sketching'); startSketch(false); } }, 'Sketch outline');
        const sketchHole = h('button', { class: 'btn sm', type: 'button', onclick: () => { sketchHole.classList.add('pe-sketching'); startSketch(true); } }, 'Sketch hole');
        const delHole = h('button', { class: 'btn sm', type: 'button', onclick: () => { if (!S.active) { shell().toast('Choose a hole in the list to delete it.', 'warn'); return; } snapshot(); edited(); S.loops.splice(S.active, 1); S.active = 0; S.sel = null; S.view = null; refresh(); } }, 'Delete hole');
        const paste = h('textarea', { rows: 3, placeholder: 'x, y on each line (or x1,y1; x2,y2; ...) in project units', style: 'width:100%', onkeydown: keep });
        const pasteBtn = h('button', { class: 'btn sm', type: 'button', onclick: () => {
          const pts = paste.value.split(/[;\n]+/).map((s) => s.trim()).filter(Boolean).map((s) => { return s.split(/[,\s]+/).filter(Boolean).map((v) => parseLen(v)); });
          if (pts.length < 3 || pts.some((p) => p.length < 2 || !Number.isFinite(p[0]) || !Number.isFinite(p[1]))) { shell().toast('Type at least three points as x, y pairs.', 'err'); return; }
          snapshot(); edited(); S.loops[S.active] = pts.map((p) => [p[0], p[1]]); S.sel = null; S.view = null; refresh();
        } }, 'Use these points');
        side = h('div', { class: 'pe-side' },
          presetHost,
          h('div', { class: 'pe-sec' }, 'Insertion point (origin)'), anchors, flips,
          h('div', { class: 'pe-sec' }, 'Outline and holes'),
          h('div', { class: 'row' }, loopSel, h('button', { class: 'btn sm', type: 'button', onclick: addPointAfter, title: 'Add a point after the selected one' }, 'Add point')),
          h('div', { class: 'pe-btns' }, sketchOuter, sketchHole, delHole),
          table,
          h('details', { class: 'pe-paste' }, h('summary', {}, 'Type or paste coordinates'), paste, pasteBtn),
        );
        body.append(
          h('div', { class: 'row' }, h('label', {}, 'Name'), nameIn, h('label', { style: 'width:auto' }, 'Usage'), useSel),
          h('div', { class: 'pe-main' }, h('div', { class: 'pe-left' }, svg, h('div', { class: 'note' }, 'Drag a point to move it, click an edge to add one, double-click or Delete removes one. Sketch outline / Sketch hole: click the corners. Values in project units.'), readout), side),
        );
        refresh();
      },
      buttons: [
        {
          label: 'OK', primary: true, run: () => {
            if (S.draw) { shell().toast('Finish the sketch (Enter) or press Esc first.', 'warn'); return false; }
            const sh = P.normalizeShape(shape());
            const err = P.validateShape(sh);
            if (err) { shell().toast(err, 'err'); return false; }
            const name = S.name.trim() || 'Profile';
            // (the action profiles.save: ./actions.js; what it refuses keeps the editor open)
            return actions.run('profiles.save', { ...(id ? { profile: id } : {}), name, usage: S.usage, outer: sh.outer, holes: sh.holes, ...(S.preset !== undefined ? { preset: S.preset } : {}) }).then((r) => {
              saved = r.id;
              const updated = r.elements ? `: ${r.elements} element(s) that use it updated` : '';
              shell().toast(id ? `Profile "${name}" saved${updated}.` : `Profile "${name}" created.`);
              return true;
            }, (e) => { shell().toast(e.message, 'err'); return false; });
          },
        },
        { label: 'Cancel' },
      ],
    });
  });
}

// ---------------------------------------------------------------- deleting with a replacement
export async function deleteProfileWithReplacement(id: string) {
  const d = doc();
  const t = d.type(id);
  if (!t) return false;
  const users = P.profileUsers(d, id);
  if (!users.length) {
    if (!(await confirm(`Delete the profile "${t.name}"? Nothing uses it. This can be undone.`))) return false;
    await actions.run('profiles.delete', { profile: id });
    return true;
  }
  const needs = P.profileNeedsReplacement(d, id);
  return new Promise<boolean>((resolve) => {
    let sel: HTMLSelectElement;
    (modal as Modal)({
      title: `Delete Profile — ${t.name}`, width: 480,
      build: (b: HTMLElement) => {
        const els = P.profileElements(d, id).length;
        b.append(h('p', {}, `"${t.name}" is used by ${users.length} type(s) and ${els} element(s):`));
        b.append(h('ul', { class: 'pf-users' }, ...users.map((u) => h('li', {}, `${u.family}: ${u.name}`))));
        sel = h('select', { style: 'flex:1' });
        if (!needs) sel.append(h('option', { value: '' }, '<None: each type\'s own default shape>'));
        for (const x of P.profilesOf(d, t.usage)) if (x.id !== id) sel.append(h('option', { value: x.id }, x.name));
        b.append(h('div', { class: 'row' }, h('label', {}, 'Replace it with'), sel));
        if (needs) b.append(h('div', { class: 'note' }, `${P.profileNeededBy(d, id).join(', ')} types use it, so it needs a replacement profile.`));
      },
      buttons: [
        {
          label: 'Delete', primary: true, run: () => {
            if (needs && !sel.value) { shell().toast('Choose a replacement profile.', 'err'); return false; }
            const by = sel.value ? `"${d.type(sel.value)?.name}"` : 'their default shapes';
            return actions.run('profiles.delete', { profile: id, ...(sel.value ? { replaceWith: sel.value } : {}) }).then(() => {
              shell().toast(`Profile "${t.name}" deleted; its users now use ${by}.`);
              resolve(true);
              return true;
            }, (e) => { shell().toast(e.message, 'err'); return false; });
          },
        },
        { label: 'Cancel', run: () => resolve(false) },
      ],
    });
  });
}

// ---------------------------------------------------------------- File > Settings > Profiles
export function profilesDialog() {
  const d = doc();
  P.ensureProfiles(d);
  let cur = d.typesOf('profile')[0]?.id || null;
  let filter = '', usage = '';
  let list: HTMLDivElement, info: HTMLDivElement;
  const rows = () => (d.typesOf('profile') as ProfileType[]).filter((t) => (!usage || t.usage === usage) && (!filter || `${t.name} ${t.family}`.toLowerCase().includes(filter)));
  const drawList = () => {
    list.innerHTML = '';
    const rs = rows();
    if (!rs.some((t) => t.id === cur)) cur = rs[0]?.id || null;
    const items = rs.map((t) => {
      const n = P.profileUsers(d, t.id).length;
      return h('div', { class: `pf-row${t.id === cur ? ' sel' : ''}`, onclick: () => { cur = t.id; drawList(); drawInfo(); }, ondblclick: () => edit(t.id) },
        h('span', { html: profileThumb(t, 34) }), h('span', { class: 'pf-nm' }, h('b', {}, t.name), h('small', {}, `${P.usageLabel(t.usage)}${n ? ` · used by ${n} type(s)` : ''}`)));
    });
    list.append(...items);
    if (!rs.length) list.append(h('div', { class: 'note', style: 'padding:8px' }, 'No profiles match.'));
    listbox(list, 'Profiles', items, items[rs.findIndex((t) => t.id === cur)]);
  };
  const drawInfo = () => {
    info.innerHTML = '';
    const t = cur && d.type(cur) as ProfileType | undefined;
    if (!t) return;
    const b = P.shapeBox(t);
    if (!b) return;
    const users = P.profileUsers(d, t.id);
    info.append(
      h('div', { class: 'pf-big', html: profileThumb(t, 180) }),
      h('div', { class: 'pf-facts' },
        h('div', {}, h('b', {}, t.name)),
        h('div', {}, `${t.family} · ${P.usageLabel(t.usage)}`),
        h('div', {}, `${fmtLen(b.w)} x ${fmtLen(b.h)} · area ${fmtArea(P.shapeArea(t))}${t.holes?.length ? ` · ${t.holes.length} hole(s)` : ''}`),
        h('div', {}, `Insertion point ${fmtLen(-b.minX)} from the left, ${fmtLen(-b.minY)} up from the bottom`),
        h('div', { class: 'pf-used' }, users.length ? `Used by: ${users.map((u) => `${u.family}: ${u.name}`).join(', ')}` : 'Not used by any type.')),
    );
  };
  const edit = async (id: string | null) => { if (id && await editProfile(id)) { drawList(); drawInfo(); } };
  (modal as Modal)({
    title: 'Profiles', width: 'min(820px, 96vw)',
    build: (b: HTMLElement) => {
      const search = h('input', { type: 'search', class: 'dlg-search', placeholder: 'Search profiles', onkeydown: keep, oninput: () => { filter = search.value.trim().toLowerCase(); drawList(); drawInfo(); } });
      const us = h('select', { 'aria-label': 'Usage', onchange: () => { usage = us.value; drawList(); drawInfo(); } }, h('option', { value: '' }, 'All usages'), ...P.usageList().map(([k, u]) => h('option', { value: k }, u.label)));
      list = h('div', { class: 'pf-list' });
      info = h('div', { class: 'pf-info' });
      const btn = (label: string, fn: () => void, cls = 'btn') => h('button', { class: cls, type: 'button', onclick: fn }, label);
      b.append(
        h('div', { class: 'note' }, 'Profiles are the closed sections that railings sweep as rails and balusters, facades as their bars and slabs along their edges. Changing one updates everything that uses it.'),
        h('div', { class: 'pf-grid' },
          h('div', {}, h('div', { class: 'row' }, search, us), list),
          h('div', {}, info, h('div', { class: 'pe-btns' },
            btn('New...', async () => { const id = await editProfile(null, { usage: usage || 'generic' }); if (id) { cur = id; drawList(); drawInfo(); } }),
            btn('Edit...', () => edit(cur)),
            btn('Duplicate', () => {
              const t = cur && d.type(cur);
              if (!t) return;
              actions.run('profiles.duplicate', { profile: t.id }).then(({ id: nid }) => { cur = nid; drawList(); drawInfo(); }, (e) => shell().toast(e.message, 'err'));
            }),
            btn('Delete...', async () => { if (cur && await deleteProfileWithReplacement(cur)) { cur = null; drawList(); drawInfo(); } }, 'btn danger'),
            btn('Import DXF...', async () => { const id = await importProfileDXF({ usage: usage || 'generic' }); if (id) { cur = id; drawList(); drawInfo(); } }),
          ))),
      );
      drawList(); drawInfo();
    },
    buttons: [{ label: 'Close', primary: true }],
  });
}

// ---------------------------------------------------------------- Link & Import > Import Profile (DXF)
function pickFile(accept: string) {
  return new Promise<File | null>((resolve) => {
    const inp = document.createElement('input');
    inp.type = 'file';
    inp.accept = accept;
    inp.onchange = () => resolve(inp.files?.[0] || null);
    inp.click();
  });
}
export async function importProfileDXF(opts: { usage?: string } = {}) {
  const f = await pickFile('.dxf');
  if (!f) return null;
  const r = await actions.run('profiles.fromDXF', { text: await f.text() });
  if (r.error && !r.outer?.length) { shell().toast(r.error, 'err'); return null; }
  if (r.error) shell().toast(`${r.error} Fix it in the editor.`, 'warn');
  else if (r.moved) shell().toast('The drawing was far from its origin: the insertion point is at its centre.', 'info');
  return editProfile(null, { usage: opts.usage || 'generic', name: f.name.replace(/\.dxf$/i, ''), init: { outer: r.outer, holes: r.holes } });
}
export const newProfile = () => editProfile(null, {});
