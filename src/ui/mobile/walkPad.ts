// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The viewer's Walk: through the model on foot, with a pad under one thumb to go, and a finger drawn anywhere else to
// look round. The walking itself is the 3D view's (src/views/walk.js: it stops at walls, climbs stairs and stands on
// floors). Turned off, the view is as it was before.
import { icon } from '../icons.js';
import { h } from '../widgets.js';
import { endCut } from './cut.js';
import { closeDetails } from './details.js';
import { inRoom } from './room.js';
import { currentView, say, useTool } from './stage.js';
import { app } from '../../ctx.js';
import type { View3D } from '../../views/view3d.js';
import type { Walk } from '../../views/walk.js';
import type { MobileTool } from './types.js';

const TURN = 2.2; // (how far a finger turns them, for the same distance of a mouse: about 110 degrees across a phone)
const REST = 0.14, RUN = 0.94; // (of the pad's reach: under the one it is not pushed, over the other they run)
const PAD = 128; // (CSS pixels, as in styles/viewer-tools.css)
const ROOM = 1000; // (mm: a floor is in a view of a part of the building where it is less than this under its box, or more than this under its top)
const KEYS: { [key: string]: [f: number, s: number] | undefined } = {
  ArrowUp: [1, 0], ArrowDown: [-1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1],
};

let walk: Walk | null = null;

/** A pad for a thumb: pushed from its middle, it says how far ahead and to the right (-1 to 1 each); let go, it is back in its middle. */
function thumbPad(push: (f: number, s: number, run: boolean) => void): HTMLElement {
  const knob = h('i', { class: 'mv-knob' });
  const pad = h('div', {
    class: 'mv-stick', role: 'application', tabindex: '0', 'aria-label': 'Walk: push the pad, or press an arrow key, to go that way',
  }, knob);
  let thumb: number | null = null;
  const to = (x: number, y: number) => {
    const far = Math.min(1, Math.hypot(x, y)), k = far > REST ? (far - REST) / (1 - REST) / far : 0;
    push(-y * k || 0, x * k || 0, far > RUN);
    pad.classList.toggle('run', far > RUN);
  };
  const move = (e: PointerEvent) => {
    if (e.pointerId !== thumb) return;
    const r = pad.getBoundingClientRect(), R = r.width / 2 - 22;
    let x = (e.clientX - r.left - r.width / 2) / R, y = (e.clientY - r.top - r.height / 2) / R;
    const d = Math.max(1, Math.hypot(x, y));
    x /= d; y /= d;
    knob.style.transform = `translate(${x * R}px, ${y * R}px)`;
    to(x, y);
  };
  const rest = () => { thumb = null; knob.style.transform = ''; pad.classList.remove('held'); to(0, 0); };
  pad.addEventListener('pointerdown', (e) => {
    if (thumb != null || e.button) return;
    e.preventDefault();
    thumb = e.pointerId;
    pad.setPointerCapture(e.pointerId);
    pad.classList.add('held');
    move(e);
  });
  pad.addEventListener('pointermove', move);
  for (const end of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) pad.addEventListener(end, (e) => { if (e.pointerId === thumb) rest(); });
  pad.addEventListener('keydown', (e) => { const way = KEYS[e.key]; if (way) { e.preventDefault(); to(way[1], -way[0]); } });
  pad.addEventListener('keyup', (e) => { if (KEYS[e.key]) rest(); });
  pad.addEventListener('blur', rest);
  return pad;
}

export const walkTool: MobileTool = {
  id: 'walk',
  label: 'Walk',
  icon: (size) => icon('walk', size),
  fits: (kind) => kind === '3d',
  start(panel) {
    const v = currentView() as unknown as View3D | null, stage = panel.parentElement;
    if (!v || !stage) return () => {};
    closeDetails();
    endCut(); // (people walk under ceilings)
    const pad = thumbPad((f, s, run) => { if (walk) walk.stick = { f, s, run }; });
    const storeys = app.doc.levels().filter((l: { story?: boolean }) => l.story !== false).length;
    const row = h('div', { class: 'mv-chips mv-storeys', role: 'group', 'aria-label': 'Storey' });
    const tip = h('p', { class: 'mv-tip' }, 'Push the pad to walk. Drag the view to look round.');
    panel.append(storeys > 1 ? row : tip);
    stage.append(pad);
    const free = inRoom(stage, 'left', (_from, to) => { pad.style.top = `${to - PAD}px`; });
    let over = false, timer = 0;
    // the storeys there is somewhere to stand on, of those that the view shows
    const box = v.view?.sectionBox;
    const stands = () => (walk?.standable() || []).filter((s) => !box || (s.z * 1000 > box.min[2] - ROOM && s.z * 1000 < box.max[2] - ROOM));

    // the storeys there is somewhere to stand on, from the top down, with the one they are on marked
    const mark = () => {
      const here = walk?.storey()?.id;
      for (const c of row.children as HTMLCollectionOf<HTMLElement>) {
        const is = c.dataset.storey === here;
        if (is && !c.classList.contains('on')) c.scrollIntoView({ inline: 'center', block: 'nearest' });
        c.classList.toggle('on', is);
        c.setAttribute('aria-pressed', String(is));
      }
    };
    const list = () => {
      const there = stands();
      if (storeys < 2) return;
      if (there.length < 2) { row.replaceWith(tip); return; }
      row.replaceChildren(...[...there].sort((a, b) => b.z - a.z).map((s) => h('button', {
        type: 'button', class: 'mv-chip', 'data-storey': s.lv.id, onclick: () => { walk?.goStorey(s.lv.id); mark(); },
      }, s.lv.name)));
      mark();
      timer = window.setInterval(mark, 400);
    };
    import('../../views/walk.js').then((m) => {
      if (over) return;
      walk = new m.Walk(v);
      walk.start();
      // (the middle of the view is often on the roof: they start under it, on the storey nearest the ground, and the roof is there to pick)
      const there = stands(), top = there.reduce((a, s) => Math.max(a, s.z), -Infinity);
      const ground = [...there].sort((a, b) => Math.abs(a.z) - Math.abs(b.z))[0];
      if (ground && ground.z < top && walk.walker.pos.z > top - 0.6) walk.goStorey(ground.lv.id);
      if (storeys > 1) say('Push the pad to walk. Drag the view to look round.');
      list();
    }, () => { if (!over) { say('Walk could not be loaded. Check the connection.'); useTool(null); } });
    return () => {
      over = true;
      clearInterval(timer);
      free();
      pad.remove();
      walk?.stop();
      walk = null;
    };
  },
  // (what is in view goes with the finger, as a model does when it is turned)
  drag(dx, dy) { walk?.walker.look(-dx * TURN, -dy * TURN); return true; },
};
