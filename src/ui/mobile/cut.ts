// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The viewer's Cut: the model opened from above, at a storey (what is over people's heads in it is taken away) or at any
// height, with a slider beside the view. It clips this view for now (View3D.cut, src/views/view3d.js): no record
// changes, and a clipping box that the view has of its own stays under it. Another view starts whole.
import { app } from '../../ctx.js';
import { icon } from '../icons.js';
import { defaultSectionBox } from '../props.js';
import { h } from '../widgets.js';
import { fmtLen, isImperial } from '../../core/units.js';
import { closeDetails } from './details.js';
import { inRoom } from './room.js';
import { currentView } from './stage.js';
import type { LevelRec } from '../../model/doc.js';
import type { MobileTool } from './types.js';

/** A box that a view shows what is in, in millimetres. */
interface Box { min: number[]; max: number[] }
/** A 3D view as Cut uses it. */
interface CutView { id: string; view?: { sectionBox?: Box | null }; cut?: Box | null; schedule(full?: boolean): void; nav?: { touch(t: number): void } }

const HEAD = 2600, SILL = 1200, SLAB = 400; // (mm over a storey's floor: where it is cut at most and at least, and how far under the next)
const STEP = 100, STRIDE = 1000; // (mm, by the arrow keys and by Page Up and Page Down)
const KEYS: { [key: string]: number | undefined } = {
  ArrowUp: STEP, ArrowRight: STEP, ArrowDown: -STEP, ArrowLeft: -STEP, PageUp: STRIDE, PageDown: -STRIDE,
};
const GLIDE = 260; // (ms from one height to the next)

/** How high a point is, in words: metres from the project's zero, or feet and inches. */
const heightOf = (mm: number) => (isImperial() ? fmtLen(Math.round(mm)) : `${(Math.round(mm / 100) / 10).toFixed(1).replace('-0.0', '0.0')} m`);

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

/** The storeys a view can be cut at, from the top down, each with its height: with some of the model over the cut, and in the view (from `low` up). */
export function cutStoreys(low: number, top: number): { lv: LevelRec; z: number }[] {
  const storeys = (app.doc.levels() as LevelRec[]).filter((l) => l.story !== false).sort((a, b) => a.elevation - b.elevation);
  return storeys.map((lv, i) => ({ lv, z: storeyCut(lv, storeys[i + 1]) })).filter((s) => s.z > low && s.z < top - 200).reverse();
}

let cutId = '', cutZ: number | null = null; // the view that is cut, and at what height

/** Whether the view on screen is cut. */
const isCut = () => cutZ != null && cutId === currentView()?.id;
/** Mark the tool while the model is cut: it stays so when the tool is put away. */
export function mark(): void { document.querySelector('.mv-stage')?.classList.toggle('mv-cutopen', isCut()); }
/** Show the whole model again. */
export function endCut(): void {
  const v = currentView() as unknown as CutView | null;
  if (v?.cut) { v.cut = null; v.schedule(true); }
  cutId = ''; cutZ = null;
  mark();
}
app.bus.on('viewactivate', () => { if (cutId && !isCut()) { cutId = ''; cutZ = null; } mark(); });

export const cutTool: MobileTool = {
  id: 'cut',
  label: 'Cut',
  icon: (size) => icon('sectionbox', size),
  fits: (kind) => kind === '3d',
  start(panel) {
    const v = currentView() as unknown as CutView | null, stage = panel.parentElement;
    if (!v || !stage) return () => {};
    closeDetails(); // (its sheet would lie over the storeys)
    const box: Box = v.view?.sectionBox || defaultSectionBox();
    const low = box.min[2] + 500, high = box.max[2]; // (from just over the lowest point of the model up to all of it)
    const storeys = cutStoreys(low, high - (v.view?.sectionBox ? 0 : 500));
    let z = isCut() && cutZ != null ? cutZ : high;
    let glide = 0;

    const put = (to: number) => {
      z = Math.min(high, Math.max(low, to));
      const whole = z >= high - 1;
      cutId = whole ? '' : v.id; cutZ = whole ? null : z;
      v.cut = whole ? null : { min: [...box.min], max: [box.max[0], box.max[1], z] };
      v.nav?.touch(performance.now()); // (as while the camera moves: a large model is drawn lighter until it stops)
      v.schedule(true);
      mark();
      show();
    };
    // from the height it is at to another, over a moment, so that it is seen what goes
    const slideTo = (to: number) => {
      cancelAnimationFrame(glide);
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) { put(to); return; }
      const from = z, t0 = performance.now();
      const step = (t: number) => {
        const k = Math.min(1, Math.max(0, (t - t0) / GLIDE));
        put(k === 1 ? to : from + (to - from) * (1 - (1 - k) ** 3));
        if (k < 1) glide = requestAnimationFrame(step);
      };
      glide = requestAnimationFrame(step);
    };

    // the storeys, in one row that scrolls where there are many
    const chip = (name: string, to: number) => h('button', {
      type: 'button', class: 'mv-chip', 'data-z': String(Math.round(to)), onclick: () => slideTo(to),
    }, name);
    const chips = h('div', { class: 'mv-chips', role: 'group', 'aria-label': 'Cut at' }, chip('Whole', high), ...storeys.map((s) => chip(s.lv.name, s.z)));
    panel.append(chips);

    // the slider: its line from the lowest point of the model to the top, with the storeys' floors marked on it
    const part = (at: number) => `${((at - low) / (high - low)) * 100}%`;
    const text = h('span', { class: 'mv-slabel' });
    const thumb = h('div', { class: 'mv-thumb' }, text), fill = h('div', { class: 'mv-fill' });
    const rail = h('div', { class: 'mv-rail' }, fill, ...storeys.map((s) => h('i', { style: { bottom: part(Math.max(low, s.lv.elevation)) } })), thumb);
    const slide = h('div', {
      class: 'mv-slide', role: 'slider', tabindex: '0', 'aria-label': 'Height of the cut', 'aria-orientation': 'vertical',
      'aria-valuemin': String(Math.round(low)), 'aria-valuemax': String(Math.round(high)),
    }, rail);
    stage.append(slide);

    const show = () => {
      const whole = z >= high - 1;
      fill.style.height = part(z);
      thumb.style.bottom = part(z);
      text.textContent = whole ? 'Whole' : heightOf(z);
      slide.setAttribute('aria-valuenow', String(Math.round(z)));
      slide.setAttribute('aria-valuetext', whole ? 'The whole model' : heightOf(z));
      for (const c of chips.children as HTMLCollectionOf<HTMLElement>) {
        const on = Math.abs(Number(c.dataset.z) - z) < 60;
        c.classList.toggle('on', on);
        c.setAttribute('aria-pressed', String(on));
      }
    };

    // the thumb goes with the finger from where it was taken; a press on the line beside it brings it there first
    let held: { id: number; by: number } | null = null;
    const at = (y: number) => { const r = rail.getBoundingClientRect(); return high - ((y - r.top) / Math.max(1, r.height)) * (high - low); };
    slide.addEventListener('pointerdown', (e) => {
      if (e.button) return;
      e.preventDefault();
      cancelAnimationFrame(glide);
      slide.setPointerCapture(e.pointerId);
      slide.classList.add('held');
      slide.focus({ preventScroll: true });
      const r = thumb.getBoundingClientRect(), on = Math.abs(e.clientY - (r.top + r.height / 2)) < 30;
      held = { id: e.pointerId, by: on ? z - at(e.clientY) : 0 };
      if (!on) put(at(e.clientY));
    });
    slide.addEventListener('pointermove', (e) => { if (held?.id === e.pointerId) put(at(e.clientY) + held.by); });
    const drop = (e: PointerEvent) => { if (held?.id === e.pointerId) { held = null; slide.classList.remove('held'); } };
    slide.addEventListener('pointerup', drop);
    slide.addEventListener('pointercancel', drop);
    slide.addEventListener('keydown', (e) => {
      const by = KEYS[e.key];
      if (!by && e.key !== 'Home' && e.key !== 'End') return;
      e.preventDefault();
      put(e.key === 'Home' ? low : e.key === 'End' ? high : z + (by || 0));
    });

    // beside the view, between its name and the storeys (the tools' own side is the right, where they are a column)
    const free = inRoom(stage, app.prefs.viewerTools === 'column' ? 'left' : 'right', (from, to) => {
      const tall = Math.max(110, Math.min(300, to - from));
      slide.style.height = `${tall}px`;
      slide.style.top = `${Math.max(from, Math.min(to - tall, from + (to - from - tall) * 0.6))}px`;
    });
    show();
    chips.querySelector('.on')?.scrollIntoView({ inline: 'center', block: 'nearest' });
    return () => { cancelAnimationFrame(glide); free(); slide.remove(); mark(); };
  },
};
