// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The viewer's Cut: the model opened along its height, its length or its width, from either end, and along more than one
// of them at once. Each has a line with a handle at both ends (src/ui/mobile/trim.js), and the height its storeys as well
// (what is over people's heads in one is taken away). It clips this view for now (View3D.cut, src/views/view3d.js): no
// record changes, and a clipping box that the view has of its own stays under it. Another view starts whole.
import { app } from '../../ctx.js';
import { hasEnds } from '../../model/fields.js';
import { icon } from '../icons.js';
import { defaultSectionBox } from '../props.js';
import { h } from '../widgets.js';
import { fmtLen, isImperial } from '../../core/units.js';
import { closeDetails } from './details.js';
import { inRoom } from './room.js';
import { currentView, frameAgain, say } from './stage.js';
import { trim } from './trim.js';
import type { BBox } from '../../core/geom.js';
import type { LevelRec } from '../../model/doc.js';
import type { End, Mark, Trim } from './trim.js';
import type { MobileTool } from './types.js';

/** A box that a view shows what is in, in millimetres. */
interface Box { min: number[]; max: number[] }
/** A 3D view as Cut uses it. */
interface CutView {
  id: string; view?: { sectionBox?: Box | null }; cut?: Box | null;
  camPos: { x: number; y: number }; target: { x: number; y: number };
  schedule(full?: boolean): void; nav?: { touch(t: number): void };
}

const HEAD = 2600, SILL = 1200, SLAB = 400; // (mm over a storey's floor: where it is cut at most and at least, and how far under the next)
const GLIDE = 260; // (ms from one place to the next)
const WIDER = 500, MARGIN = 450; // (mm that the model's box is wider than the model on each side, and how much of it a line leaves out)
const LEAST = 300; // (mm of the model that always stay between two cuts)
const ROUND = 0.12; // (how much of a line, at each of its ends, what lies round the building has at most: its ground and trees)
const SOME = 3000; // (mm of a building, from which on a line is the building's)
const ACROSS = 0.15; // (how far from straight on a line has to be looked at, for one of its ends to be at the left)

/** A length in words: metres, or feet and inches. */
const lengthOf = (mm: number) => (isImperial() ? fmtLen(Math.round(mm)) : `${(Math.round(mm / 100) / 10).toFixed(1).replace('-0.0', '0.0')} m`);

/** Where a storey is cut (mm): over people's heads, under its ceilings, and well under the next storey. */
export function storeyCut(lv: LevelRec, next?: LevelRec): number {
  let up = next ? Math.min(HEAD, Math.max(next.elevation - lv.elevation - SLAB, (next.elevation - lv.elevation) * 0.45)) : HEAD;
  for (const c of app.doc.elements()) {
    if (c.cat !== 'ceiling' || c.levelId !== lv.id) continue;
    const made = app.regen.get(c.id) as { z0?: number } | undefined;
    const z = (made?.z0 ?? Infinity) - lv.elevation - 50;
    if (z >= SILL) up = Math.min(up, z);
  }
  return lv.elevation + up;
}

/** The storeys a view can be cut at, from the top down, with their heights: with some of the model over the cut, and in the view (from `low` up). */
export function cutStoreys(low: number, top: number): { lv: LevelRec; z: number }[] {
  const storeys = (app.doc.levels() as LevelRec[]).filter((l) => l.story !== false).sort((a, b) => a.elevation - b.elevation);
  return storeys.map((lv, i) => ({ lv, z: storeyCut(lv, storeys[i + 1]) })).filter((s) => s.z > low && s.z < top - 200).reverse();
}

/** The box of the building itself, without its ground and what stands round it: of its walls and columns. */
function buildingBox(): Box | null {
  const box: Box = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
  for (const el of [...app.doc.byCat('wall'), ...app.doc.byCat('column')]) {
    const g: { bbox?: BBox | null; z0: number; z1: number } | null = app.regen.get(el.id), b = g?.bbox;
    if (!g || !b) continue;
    [b.minX, b.minY, g.z0].forEach((n, i) => { box.min[i] = Math.min(box.min[i], n); });
    [b.maxX, b.maxY, g.z1].forEach((n, i) => { box.max[i] = Math.max(box.max[i], n); });
  }
  return box.min.every((n, i) => box.max[i] > n) ? box : null;
}

/** A line along the model: its first place and its last (mm), where a place is on it (0 to 1), and which place is there. */
interface Line { from: number; to: number; part(at: number): number; place(part: number): number }
/**
 * The line from one place to another. What lies outside the building, which is from `a` to `b`, has little of it, so that
 * the building is not a small part in its middle. (Where next to nothing of the building is on it, it is even.)
 */
export function lineOf(from: number, to: number, a: number, b: number): Line {
  const all = Math.max(1, to - from), much = Math.min(to, b) - Math.max(from, a) > Math.min(all / 5, SOME);
  const low = much ? Math.max(from, a) : from, high = much ? Math.min(to, b) : to;
  const at = [from, low, high, to], on = [0, Math.min(ROUND, (low - from) / all), 1 - Math.min(ROUND, (to - high) / all), 1];
  const read = (x: number, X: number[], Y: number[]) => {
    const i = x < X[1] ? 0 : x <= X[2] ? 1 : 2;
    return X[i + 1] > X[i] ? Y[i] + ((x - X[i]) / (X[i + 1] - X[i])) * (Y[i + 1] - Y[i]) : Y[i];
  };
  return { from, to, part: (x) => Math.min(1, Math.max(0, read(x, at, on))), place: (p) => read(p, on, at) };
}

/** The lines of the grid that an axis crosses (0: x, 1: y), each where it does. */
function gridAcross(axis: number): Mark[] {
  const at = new Map<number, string>();
  for (const g of app.doc.byCat('grid')) {
    if (!hasEnds(g) || g.bulge) continue;
    const off = Math.abs(g.b[axis] - g.a[axis]), run = Math.abs(g.b[1 - axis] - g.a[1 - axis]);
    if (run && off < run * 0.02) at.set(Math.round((g.a[axis] + g.b[axis]) / 2), String(g.name ?? ''));
  }
  return [...at].map(([x, name]) => ({ at: x, name }));
}

// where the view on screen is cut: along x, y and z, from the low end of each and from the high one (mm; null: not there)
type Cuts = (number | null)[];
const WHOLE: Cuts = [null, null, null, null, null, null];
let cutId = '', cuts: Cuts = [...WHOLE];

/** Which axis the building is longer along (0: x, 1: y): by its grid, where there is one, as a wall may stand by itself on the site. */
function longAxis(box: Box): number {
  const grid = [0, 1].map((i) => { const at = gridAcross(i).map((m) => m.at); return at.length > 1 ? Math.max(...at) - Math.min(...at) : 0; });
  const [x, y] = grid[0] && grid[1] ? grid : [0, 1].map((i) => box.max[i] - box.min[i]);
  return x >= y ? 0 : 1;
}

/** The ways it is cut: along its height, and along its longer side and its shorter one. */
const WAYS = ['height', 'length', 'width'] as const;
type Way = (typeof WAYS)[number];
const NAMES: { [way in Way]: string } = { height: 'Height', length: 'Length', width: 'Width' };
let way: Way = 'height';
const told = new Set<string>(); // (what was said of how it goes: once is enough)
const tell = (text: string) => { if (!told.has(text)) { told.add(text); say(text); } };

/** Whether the view on screen is cut. */
const isCut = () => !!cutId && cutId === currentView()?.id;
/** Mark the tool while the model is cut: it stays so when the tool is put away. */
export function mark(): void { document.querySelector('.mv-stage')?.classList.toggle('mv-cutopen', isCut()); }
function forget() { cutId = ''; cuts = [...WHOLE]; }
/** Show the whole model again. */
export function endCut(): void {
  const v = currentView() as unknown as CutView | null;
  if (v?.cut) { v.cut = null; v.schedule(true); }
  forget();
  mark();
}
app.bus.on('viewactivate', () => { if (cutId && !isCut()) forget(); mark(); });

let look: (() => void) | null = null; // (the lines as they lie for someone who looks from here)

export const cutTool: MobileTool = {
  id: 'cut',
  label: 'Cut',
  icon: (size) => icon('sectionbox', size),
  fits: (kind) => kind === '3d',
  settled() { look?.(); },
  start(panel) {
    const v = currentView() as unknown as CutView | null, stage = panel.parentElement;
    if (!v || !stage) return () => {};
    closeDetails(); // (its sheet would lie over the lines)
    const own = v.view?.sectionBox, box: Box = own || defaultSectionBox(), out = own ? 0 : MARGIN, edge = own ? 0 : WIDER - MARGIN;
    const core = buildingBox() ?? box;
    const lines = [0, 1, 2].map((i) => lineOf(box.min[i] + out, box.max[i] - out, core.min[i], core.max[i]));
    const long = longAxis(core);
    const AXIS: { [w in Way]: number } = { height: 2, length: long, width: 1 - long };
    const storeys = cutStoreys(lines[2].from, lines[2].to);
    if (!isCut()) way = 'height';
    let glide = 0, line: Trim | null = null, off: (() => void) | null = null;

    /** Where an end is: what is cut, or where its line ends. */
    const placeOf = (c: Cuts, k: number) => c[k] ?? (k % 2 ? lines[k >> 1].to : lines[k >> 1].from);
    const put = (to: Cuts) => {
      cuts = to.map((at, k) => (at == null || Math.abs(at - placeOf(WHOLE, k)) < 1 ? null : at));
      const any = cuts.some((c) => c != null);
      cutId = any ? v.id : '';
      v.cut = any ? { min: box.min.map((n, i) => cuts[2 * i] ?? n), max: box.max.map((n, i) => cuts[2 * i + 1] ?? n) } : null;
      v.nav?.touch(performance.now()); // (as while the camera moves: a large model is drawn lighter until it stops)
      v.schedule(true);
      mark();
      show();
    };
    // one end goes to a place, as far as it can: some of the model stays before the other
    const move = (axis: number, end: End, to: number) => {
      cancelAnimationFrame(glide);
      const { from, to: last } = lines[axis], least = Math.min(LEAST, (last - from) / 20), other = placeOf(cuts, 2 * axis + 1 - end);
      const at = end ? Math.min(last, Math.max(other + least, to)) : Math.max(from, Math.min(other - least, to));
      put(cuts.map((c, k) => (k === 2 * axis + end ? at : c)));
      if (cuts[2 * axis] != null && cuts[2 * axis + 1] != null) tell('Drag the middle to move the slice.');
    };
    // from where the ends are to other places, over a moment, so that it is seen what goes
    const slideTo = (to: Cuts) => {
      cancelAnimationFrame(glide);
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) { put(to); return; }
      const was = cuts, t0 = performance.now();
      const step = (t: number) => {
        const p = Math.min(1, Math.max(0, (t - t0) / GLIDE)), part = 1 - (1 - p) ** 3;
        put(p === 1 ? to : was.map((_, k) => placeOf(was, k) + (placeOf(to, k) - placeOf(was, k)) * part));
        if (p < 1) glide = requestAnimationFrame(step);
      };
      glide = requestAnimationFrame(step);
    };

    // which way it is cut, what goes with that way, and the whole model again
    const ways = WAYS.map((w) => h('button', { type: 'button', 'data-way': w, onclick: () => choose(w) }, NAMES[w]));
    const row = h('div', { class: 'mv-cutrow' });
    const whole = h('button', { type: 'button', class: 'mv-b mv-whole', 'aria-label': 'Show the whole model', onclick: () => slideTo(WHOLE) }, 'Whole');
    panel.append(h('div', { class: 'mv-cut' }, h('div', { class: 'mv-ways', role: 'group', 'aria-label': 'Direction of the cut' }, ...ways), row, whole));

    // (a second press lets a storey go again)
    const chips = storeys.map((s) => h('button', {
      type: 'button', class: 'mv-chip', 'data-z': String(Math.round(s.z)),
      onclick: () => {
        const on = atStorey(s.z), low = cuts[4] != null && cuts[4] > s.z - LEAST ? null : cuts[4];
        slideTo([...cuts.slice(0, 4), low, on ? null : s.z]);
      },
    }, s.lv.name));
    const atStorey = (z: number) => cuts[5] != null && Math.abs(cuts[5] - z) < 60;

    const swapped = [false, false];
    const show = () => {
      const axis = AXIS[way];
      line?.show([cuts[2 * axis], cuts[2 * axis + 1]], axis < 2 && swapped[axis]);
      for (const c of chips) {
        const on = atStorey(Number(c.dataset.z));
        c.classList.toggle('on', on);
        c.setAttribute('aria-pressed', String(on));
      }
      for (const b of ways) {
        const w = b.dataset.way as Way, has = cuts[2 * AXIS[w]] != null || cuts[2 * AXIS[w] + 1] != null;
        b.classList.toggle('cut', has);
        b.setAttribute('aria-pressed', String(w === way));
        b.setAttribute('aria-label', has ? `${NAMES[w]}, cut` : NAMES[w]);
      }
      whole.disabled = !isCut();
    };
    // (an end of a line that lies is on the side of the screen where that end of the model is, whichever way it was turned)
    look = () => {
      const r = [v.target.y - v.camPos.y, v.camPos.x - v.target.x], size = Math.hypot(r[0], r[1]) || 1; // (to the right of who looks)
      for (const i of [0, 1]) if (Math.abs(r[i]) > size * ACROSS) swapped[i] = r[i] < 0;
      show();
    };

    const choose = (w: Way) => {
      off?.();
      off = null;
      way = w;
      const axis = AXIS[w], up = axis === 2, { from, to, part, place } = lines[axis];
      line = trim({
        upright: up, from, to, part, place,
        name: (end) => (up ? `Cut from the ${end ? 'top' : 'bottom'}` : `Cut along the ${w}, from the ${(end === 1) === swapped[axis] ? 'left' : 'right'}`),
        says: (end, at) => lengthOf(up ? at : Math.max(0, Math.abs(at - (end ? to : from)) - edge)),
        marks: (up ? storeys.map((s) => ({ at: s.lv.elevation })) : gridAcross(axis)).filter((m) => m.at > from && m.at < to),
        move: (end, at) => move(axis, end, at),
        slide: (low, high) => put(cuts.map((c, k) => (k >> 1 === axis ? [low, high][k % 2] : c))),
      });
      if (up) {
        // beside the view, between its name and the storeys (the tools' own side is the right, where they are a column)
        const slide = h('div', { class: 'mv-slide' }, line.el);
        row.replaceChildren(...(chips.length ? [h('div', { class: 'mv-chips', role: 'group', 'aria-label': 'Cut at' }, ...chips)] : []));
        stage.append(slide);
        const free = inRoom(stage, app.prefs.viewerTools === 'column' ? 'left' : 'right', (top, bottom) => {
          const tall = Math.max(110, Math.min(300, bottom - top));
          slide.style.height = `${tall}px`;
          slide.style.top = `${Math.max(top, Math.min(bottom - tall, top + (bottom - top - tall) * 0.6))}px`;
        });
        off = () => { free(); slide.remove(); };
      } else row.replaceChildren(line.el);
      look?.();
      if (up) row.querySelector('.on')?.scrollIntoView({ inline: 'center', block: 'nearest' });
      else tell('Drag either end inwards to cut from that side.');
    };
    choose(way);
    frameAgain(); // (over the card)
    const sized = new ResizeObserver(() => show()); // (the phone was turned: there is room for more names on the line, or for fewer)
    sized.observe(row);
    return () => { cancelAnimationFrame(glide); sized.disconnect(); off?.(); look = null; mark(); };
  },
};
