// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The viewer's Measure: two taps, and the distance between them shows, with how far it goes along each direction. A tap
// catches on the corners, middles and edges near it (src/views/modelSnap.js, and in a drawing the view's own snaps) from
// further off than a pointer does, because a finger covers what it points at. Nothing of it is kept in the project.
import { shell } from '../../ctx.js';
import { fmtLen, isImperial } from '../../core/units.js';
import { Tool } from '../../tools/tool.js';
import { CanvasView } from '../../views/canvasView.js';
import { modelSnap, SNAP_LABEL } from '../../views/modelSnap.js';
import { ctx2d } from '../dom.js';
import { icon } from '../icons.js';
import { h } from '../widgets.js';
import { closeDetails } from './details.js';
import { freeOf } from './sight.js';
import { currentView } from './stage.js';
import type { OverlayGfx, ViewController } from '../../tools/tool.js';
import type { View3D } from '../../views/view3d.js';
import type { MobileTool } from './types.js';

/** A point that was tapped: where it is (mm; in a drawing, along the drawing's own two directions), and what it caught on. */
interface Spot { P: readonly number[]; on: string }
/** A point on the screen (CSS pixels from the view's corner), or null for one that is not in view. */
type Place = (P: readonly number[]) => readonly number[] | null;

const REACH = 2.4; // (how many times further it catches than a pointer: about half a fingertip)
const AGAIN_MS = 350, AGAIN_PX = 26; // (a second tap this soon and this near is the same one: a double tap)
const BLUE = '#1f6fe5';
const CAUGHT: { [kind: string]: string | undefined } = { ...SNAP_LABEL, int: 'Crossing', near: 'On edge' };
const HINT = 'Tap two points. They catch on corners and edges.', MISSED = 'There is nothing to measure there. Tap a point on the model.';

/** A length as it is read on a phone: in metres from one metre on, in millimetres under it, or in feet and inches. */
export function spoken(mm: number): string {
  if (isImperial()) return fmtLen(mm);
  return mm >= 999.5 ? fmtLen(mm, { unit: 'm', decimals: 3, trim: true, suffix: true }) : `${Math.round(mm)} mm`;
}

/** The point that a tap means. */
function spotAt(v: ViewController, x: number, y: number): Spot | null {
  if (v.kind === '3d') {
    const s = modelSnap(v as unknown as View3D, x, y, { reach: REACH });
    return s && { P: s.P, on: s.kind };
  }
  // (the drawing's own snapping works its reach out from its scale: it is given a smaller one)
  const flat = v as unknown as CanvasView;
  const wide = Object.create(flat, {
    k: { value: flat.k / REACH }, recentPts: { value: [], writable: true },
    toModel: { value: flat.toModel.bind(flat) }, displayList: { value: () => flat.displayList?.() },
  }) as CanvasView;
  const s = CanvasView.prototype.snap.call(wide, x, y, null, { noAngle: true });
  return { P: s.p, on: s.kind || '' };
}

// the line and its ends, on a canvas set to CSS pixels
function paint(ctx: CanvasRenderingContext2D, spots: readonly Spot[], at: Place, width: number) {
  const S = spots.map((s) => at(s.P)), [a, b] = S;
  ctx.save();
  ctx.setLineDash([]);
  ctx.lineCap = 'round';
  if (a && b) for (const [w, colour] of [[7, '#ffffff'], [3.5, BLUE]] as const) {
    ctx.lineWidth = w; ctx.strokeStyle = colour;
    ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
  }
  for (const p of S) if (p) {
    ctx.beginPath(); ctx.arc(p[0], p[1], 8, 0, Math.PI * 2);
    ctx.fillStyle = BLUE; ctx.fill();
    ctx.lineWidth = 3; ctx.strokeStyle = '#ffffff'; ctx.stroke();
  }
  // what the last tap caught on, beside it
  const end = S.at(-1), from = S.length > 1 ? S[0] : null, text = CAUGHT[spots.at(-1)?.on ?? ''];
  if (end && text) {
    ctx.font = '650 14px "Source Sans 3", "Segoe UI", sans-serif';
    // (clear of the line: under the point where the line comes from above it)
    const w = ctx.measureText(text).width + 20, x = Math.max(8, Math.min(end[0] + 12, width - 8 - w)), y = from && from[1] < end[1] ? end[1] + 16 : end[1] - 44;
    ctx.fillStyle = '#10233a';
    ctx.beginPath(); ctx.roundRect(x, y, w, 28, 9); ctx.fill();
    ctx.fillStyle = '#ffffff'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillText(text, x + 10, y + 15);
  }
  ctx.restore();
}

/** The points tapped so far, over the view. */
class Tape extends Tool {
  declare spots: Spot[];
  constructor() { super(); this.name = 'measure'; this.label = 'Measure'; this.spots = []; }
  wantsSnap() { return false; }
  draw3d(ctx: CanvasRenderingContext2D, v: ViewController) {
    const view = v as unknown as View3D;
    paint(ctx, this.spots, (P) => { const S = view.project(P); return Math.abs(S[2]) <= 1 ? S : null; }, freeOf(v).right);
  }
  drawOverlay(_g: OverlayGfx, v: ViewController) {
    if (v.kind === '3d') return;
    const view = v as unknown as CanvasView, ctx = ctx2d(view.over);
    ctx.save();
    ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
    paint(ctx, this.spots, (P) => view.toScreen(P), freeOf(v).right);
    ctx.restore();
  }
}

let on: { tape: Tape; show(missed?: boolean): void; last: { t: number; x: number; y: number } } | null = null;

export const measureTool: MobileTool = {
  id: 'measure',
  label: 'Measure',
  icon: (size) => icon('measure', size),
  fits: (kind) => ['3d', 'plan', 'section'].includes(kind),
  start(panel) {
    closeDetails();
    const kind = currentView()?.kind, tape = new Tape();
    const ways = kind === '3d' ? ['X', 'Y', 'Z'] : kind === 'plan' ? ['X', 'Y'] : ['Across', 'Up'];
    const said = h('div', { class: 'mv-said', role: 'status' });
    const again = h('button', { type: 'button', class: 'mv-b', onclick: () => { tape.spots = []; show(); tape.redraw(); } }, 'Clear');
    const show = (missed = false) => {
      const [a, b] = tape.spots;
      again.hidden = !a;
      if (!b) { said.replaceChildren(h('p', {}, missed ? MISSED : a ? 'Now tap the second point.' : HINT)); return; }
      const by = ways.map((_, i) => Math.abs(b.P[i] - a.P[i]));
      said.replaceChildren(h('b', {}, spoken(Math.hypot(...by))),
        h('dl', {}, ...ways.map((way, i) => h('div', {}, h('dt', {}, way), h('dd', {}, spoken(by[i]))))));
    };
    panel.append(h('div', { class: 'mv-measure' }, said, again));
    show();
    shell().setTool(tape);
    on = { tape, show, last: { t: -Infinity, x: 0, y: 0 } };
    return () => { on = null; shell().setTool(null); };
  },
  tap(x, y) {
    const v = currentView(), now = performance.now();
    if (!on || !v) return true;
    const { tape, last } = on;
    const same = now - last.t < AGAIN_MS && Math.hypot(x - last.x, y - last.y) < AGAIN_PX;
    on.last = { t: now, x, y };
    if (same) return true;
    const spot = spotAt(v, x, y);
    if (spot) tape.spots = tape.spots.length === 1 ? [tape.spots[0], spot] : [spot];
    on.show(!spot);
    tape.redraw();
    on.last.t = performance.now(); // (finding the corner takes a slow phone a while, which is not the finger's)
    return true;
  },
};
