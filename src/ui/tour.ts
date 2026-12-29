// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The tour: six short steps in the sample project, for someone who has not used the app before. The start screen
// offers it, and File > Take the Tour starts it at any time.
//
// Each step lights the part of the window it is about, with a card beside it that says what to do there. The app
// works as always meanwhile: what the step says can be done, the card says so once it is, and Next goes on whether
// it was done or not. A step about a command the edition does not have is left out. The tour ends with its last
// step, with End Tour, with Escape while the card has the keyboard, or when another project or the start screen
// opens (src/ui/startScreen.js ends it). Styles: styles/start.css.
import { app, shell } from '../ctx.js';
import { starters } from '../kernel/api.js';
import { byId } from './dom.js';
import { h } from './widgets.js';
import { keyStyle, keysOf, panHelp } from './controls.js';

interface Step {
  title: string;
  text(): string;
  /** The command it is about: without it the step is left out. */
  command?: string;
  /** Make what it is about show. */
  enter?(): void;
  /** What it lights: the card goes beside the first. */
  lit(): (Element | null | undefined)[];
  /** What the person has done of it since it came (`was`: how things were then), in a sentence, or ''. */
  done(was: Was): string;
}
/** How things were as a step came: the view open and what it looked at, and how many of a class there were. */
interface Was { view: string; look: string; walls: number; doors: number }

const view = () => shell().activeView;
const pane = () => view()?.el;
const frameOf = (id: string) => byId(id).closest('.lf');
/** A command's button, where the layout has it. */
const button = (command: string) => document.querySelector(['#ribbon', '#palette', '#ribbon-tabs'].map((at) => `${at} [data-cmd="${command}"]`).join());
const count = (cat: string): number => app.doc?.byCat(cat).length ?? 0;
/** What a plan looks at: its middle and its scale, once it has been zoomed to fit. */
const look = () => { const v = view() as { cx?: number; cy?: number; k?: number; fitted?: boolean } | null; return v?.fitted ? [v.cx, v.cy, v.k].join() : ''; };
const now = (): Was => ({ view: view()?.id ?? '', look: look(), walls: count('wall'), doors: count('door') });
/** How a command is typed: with the command line on, Enter runs what was typed. */
const typed = (command: string): string => {
  const keys = keysOf(command)[0];
  return keys ? `, or type ${keys}${keyStyle() === 'typed' ? ' and press Enter' : ''}` : '';
};
/** In a narrow window the panels lie over the views: fold them away. */
const fold = () => { if (shell().win.narrow) shell().win.setDrawer(false); };
/** A plan to draw in: the one open, else the one the project opened on. */
function toPlan() {
  fold();
  if (view()?.kind === 'plan') return;
  const plan = app.doc?.view(first) ?? [...(app.doc?.c.views.values() ?? [])].find((v) => v.kind === 'plan');
  if (plan) shell().openView(plan.id);
}
const drawing = (command: string) => () => { toPlan(); shell().setTool(null); app.ribbon.showCommand(command); };

const STEPS: Step[] = [
  {
    title: 'Look around the plan',
    text: () => `This is the ground floor. ${panHelp()}`,
    enter: toPlan,
    lit: () => [pane()],
    done: (was) => (was.look && view()?.id === was.view && look() !== was.look ? 'That is how you move in every drawing.' : ''),
  },
  {
    title: 'Open another view',
    text: () => 'Every plan, section and 3D view of the project is listed here. Double-click one to open it.',
    enter: () => shell().win.show('browser'),
    lit: () => [frameOf('browser'), pane()],
    done: (was) => { const v = view(); return v?.view && v.id !== was.view ? `You opened ${shell().viewTitle(v.view)}.` : ''; },
  },
  {
    title: 'Draw a wall',
    command: 'wall',
    text: () => `Choose Wall${typed('wall')}. Then click in the plan where it starts and where it ends.`,
    enter: drawing('wall'),
    lit: () => [button('wall'), pane()],
    done: (was) => (count('wall') > was.walls ? 'You drew a wall. Escape puts the tool away.' : ''),
  },
  {
    title: 'Add a door',
    command: 'door',
    text: () => `Choose Door${typed('door')}. Then click on a wall: the opening is cut for you.`,
    enter: drawing('door'),
    lit: () => [button('door'), pane()],
    done: (was) => (count('door') > was.doors ? 'You added a door. If the wall moves, the door goes with it.' : ''),
  },
  {
    title: 'Change what you drew',
    text: () => 'Click anything in the plan. Its type, sizes and materials appear here, and the model follows what you change.',
    enter: () => { toPlan(); shell().setTool(null); shell().setSelection([]); shell().win.show('properties'); },
    lit: () => [frameOf('properties'), pane()],
    done: () => (app.selection.size ? 'These are its properties. Ctrl+Z undoes any change.' : ''),
  },
  {
    title: 'Save your work',
    text: () => `Your project is kept in this browser as you go. Save writes it to a file (${app.files.saveFormat().ext}) that is yours to keep and to share.`,
    enter: () => { fold(); shell().setTool(null); },
    lit: () => [byId('save-btn')],
    done: () => '',
  },
];

/** The project the tour is in: the one to start from that a first visit is offered. */
const sample = () => starters.entries().map(([id, d]) => ({ id, ...d })).find((s) => s.startup);
const steps = () => STEPS.filter((s) => !s.command || app.commands.get(s.command));
const WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven'];
/** How long the tour is, in words ("six short steps"), or '' where there is no project to give it in. */
export function tourSteps(): string {
  const n = steps().length;
  return sample() ? `${WORDS[n] ?? n} short steps` : '';
}

let end: (() => void) | null = null;
let first = ''; // (the view the project opened on)

/** Open the sample project and give the tour in it. Unsaved work in the open project is asked about first. */
export async function takeTour(): Promise<void> {
  const s = sample();
  if (!s) return;
  endTour();
  const before = app.doc;
  await app.files.openStarter(s.id, { quiet: true });
  if (!app.doc || app.doc === before) return; // (what was open stays)
  begin();
}
export function endTour(): void { end?.(); }

const GAP = 14;
interface Box { x: number; y: number; w: number; h: number }
function boxOf(e: Element | null | undefined): Box | null {
  if (!e || e.ownerDocument !== document) return null; // (a view in a window of its own)
  const r = e.getBoundingClientRect();
  const x = Math.max(0, r.left), y = Math.max(0, r.top), w = Math.min(innerWidth, r.right) - x, hh = Math.min(innerHeight, r.bottom) - y;
  return w > 4 && hh > 4 ? { x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(hh) } : null;
}
const placed = (b: Box) => ({ left: `${b.x}px`, top: `${b.y}px`, width: `${b.w}px`, height: `${b.h}px` });
const along = (a: number, aw: number, b: number, bw: number) => Math.max(0, Math.min(a + aw, b + bw) - Math.max(a, b));
const common = (a: Box, b: Box) => along(a.x, a.w, b.x, b.w) * along(a.y, a.h, b.y, b.h);

/** Where a card of this size goes: beside the first of the boxes, where it covers the least part of them (of the first most of all). */
export function besides(boxes: readonly Box[], w: number, hh: number, W = innerWidth, H = innerHeight): { x: number; y: number } {
  const [b] = boxes;
  if (!b) return { x: W - w - GAP, y: H - hh - GAP };
  const at = (x: number, y: number) => ({ x: Math.max(GAP, Math.min(x, W - w - GAP)), y: Math.max(GAP, Math.min(y, H - hh - GAP)) });
  const places = [
    at(b.x - w - GAP, b.y), at(b.x + b.w + GAP, b.y), at(b.x, b.y + b.h + GAP), at(GAP, b.y + b.h + GAP),
    at(b.x + b.w - w, b.y + b.h + GAP), at(b.x, b.y - hh - GAP), at(b.x + b.w - w - GAP, b.y + GAP),
  ];
  const covers = (p: { x: number; y: number }) => boxes.reduce((n, o, i) => n + common({ ...p, w, h: hh }, o) / (o.w * o.h) * (i ? 1 : 4), 0);
  return places.reduce((best, p) => (covers(p) < covers(best) ? p : best));
}

function begin(): void {
  const list = steps();
  let at = 0, was = now(), drawn = '';
  first = view()?.id ?? '';
  const nth = h('p', { class: 'tr-n' }), title = h('h2', { id: 'tour-title' }), said = h('p', { id: 'tour-text' }), did = h('p', { class: 'tr-did' });
  const leave = h('button', { type: 'button', class: 'ss-more tr-end', onclick: () => endTour() }, 'End tour');
  const back = h('button', { type: 'button', class: 'btn', onclick: () => go(at - 1) }, 'Back');
  const next = h('button', { type: 'button', class: 'btn primary', onclick: () => (leave.hidden ? endTour() : go(at + 1)) });
  const card = h('section', { class: 'tr-card', role: 'dialog', 'aria-labelledby': 'tour-title', 'aria-describedby': 'tour-text' },
    h('div', { class: 'tr-said', 'aria-live': 'polite' }, nth, title, said, did),
    h('div', { class: 'tr-acts' }, leave, back, next));
  const dim = h('div', { class: 'tr-dim' }), rings = h('div', { class: 'tr-rings' });
  const root = h('div', { id: 'tour' }, dim, rings, card);

  function go(to: number) {
    at = to;
    const s = list[at];
    s.enter?.();
    was = now();
    nth.textContent = `Step ${at + 1} of ${list.length}`;
    title.textContent = s.title;
    said.textContent = s.text();
    did.textContent = '';
    back.hidden = !at;
    leave.hidden = at === list.length - 1; // (Done is the same)
    next.textContent = leave.hidden ? 'Done' : 'Next';
    draw();
  }
  /** The light and the card where the window has things now, and what has been done of the step. */
  function draw() {
    const s = list[at];
    was.look ||= look(); // (the view zooms to fit a moment after it opens)
    const done = s.done(was);
    if (did.textContent !== done) did.textContent = done;
    // (what lies under the first, as a view does under a panel in a narrow window, is not lit)
    const boxes = s.lit().map(boxOf).filter((b): b is Box => !!b).filter((b, i, all) => !i || !common(b, all[0]));
    const place = besides(boxes, card.offsetWidth, card.offsetHeight);
    const key = JSON.stringify([boxes, place, innerWidth, innerHeight]);
    if (key === drawn) return;
    drawn = key;
    dim.hidden = !boxes.length;
    dim.style.clipPath = `path(evenodd, "M0 0H${innerWidth}V${innerHeight}H0Z${boxes.map((b) => `M${b.x} ${b.y}h${b.w}v${b.h}h${-b.w}Z`).join('')}")`;
    rings.replaceChildren(...boxes.map((b) => h('div', { style: placed(b) })));
    Object.assign(card.style, { left: `${place.x}px`, top: `${place.y}px` });
  }

  // (Escape puts a tool away while the pointer works in the plan: it ends the tour only from the card's own buttons)
  card.onkeydown = (e) => {
    if (e.key !== 'Escape' || !(e.target as Element).matches(':focus-visible')) return;
    e.preventDefault();
    e.stopPropagation();
    endTour();
  };
  document.body.insertBefore(root, byId('menus'));
  const timer = setInterval(draw, 200);
  addEventListener('resize', draw);
  const off = app.bus.on('docattach', () => endTour());
  end = () => {
    end = null;
    clearInterval(timer);
    removeEventListener('resize', draw);
    off();
    root.remove();
  };
  go(0);
  next.focus();
}
