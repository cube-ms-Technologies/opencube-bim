// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The fingers in the viewer on phones and tablets (src/ui/mobile/viewer.js): one turns a model about the point it is
// put on (and moves a plan, which does not turn), two move and zoom, a tap picks. A mouse does the same with its
// buttons and its wheel, where the viewer runs on a computer (?viewer).
//
// The views have pointer handling of their own, made for editing with a mouse (src/views/input3d.js, canvasView.js):
// here every press, move and click is taken on its way down to them, at the element that holds the views, so that none
// of it runs: no grips, no dragging of what is selected, no menu, no double click that edits. What the page itself would
// do with a finger (scroll, zoom the page, select text, open a menu on a long press) is turned off there too.
import * as THREE from 'three';
import { app } from '../../ctx.js';
import type { ViewController } from '../../tools/tool.js';
import type { View3D } from '../../views/view3d.js';
import type { CanvasView } from '../../views/canvasView.js';

/** What the fingers do besides moving the view: the stage says (src/ui/mobile/stage.js). */
export interface TouchUse {
  /** The view on screen. */
  view(): ViewController | null;
  /** One finger tapped the view (CSS pixels from its corner), and when, by the finger's own clock. */
  tap(x: number, y: number, t: number): void;
  /** And tapped it again at once, at the same spot. */
  twice(x: number, y: number, t: number): void;
  /** One finger was drawn across it: true where the tool in use takes that, so that the view stays as it is. */
  drag(dx: number, dy: number): boolean;
  /** The view came to rest where fingers left it. */
  settled?(): void;
}

const SLOP = 10; // px: a finger that moved less than this was a tap
const TWICE_MS = 300, TWICE_PX = 30; // a second tap this soon and this near is a double one
const SLOW = 0.9958; // what is left of a glide's speed after each millisecond (gone in about a second)
const STILL = 0.04; // px/ms: a glide slower than this has stopped
const QUICK = 0.25; // px/ms: a finger let go slower than this leaves the view where it is
const HAIR = 1.15; // (times: a page enlarged by less does not look it)
const EVENTS = ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'lostpointercapture', 'pointerover', 'pointerenter', 'pointerout', 'pointerleave',
  'mousedown', 'mousemove', 'mouseup', 'mouseover', 'click', 'auxclick', 'dblclick', 'contextmenu', 'wheel', 'touchstart', 'touchmove', 'touchend',
  'gesturestart', 'gesturechange', 'dragstart', 'selectstart'] as const;
const OWN = ['touch-action', 'user-select', '-webkit-user-select', '-webkit-touch-callout']; // (what the page does with a finger by itself)

/** A finger (or the mouse) on the views: where it is, and where it was when the view last followed it (CSS px of the window). */
interface Finger { x: number; y: number; lx: number; ly: number; button: number }
/** What the fingers are doing to the view. */
type Doing = 'press' | 'turn' | 'move' | 'pinch' | 'tool' | 'rest';

/** How many times the page itself is enlarged: two fingers did it on the first page or on a sheet, to read it, or the browser for a field to type in. */
const larger = (win: Window): number => win.document.documentElement.clientWidth / (win.visualViewport?.width || Infinity) || 1;
const enlarged = (win: Window): boolean => larger(win) > 1.02;
let asItIs = ''; // (what the page says of its size, while something else stands there)
/** Show an enlarged page whole again: over a model its buttons would be off the screen. */
export function wholePage(win: Window = window): void {
  const meta = win.document.querySelector<HTMLMetaElement>('meta[name="viewport"]');
  if (!meta || !enlarged(win)) return;
  asItIs ||= meta.content;
  // (What makes a browser do it: one goes to the size a page begins with, once that is another, and one to the largest it
  // may have. It may be enlarged again afterwards.)
  meta.content = `${asItIs.replace('initial-scale=1', 'initial-scale=1.0001')}, maximum-scale=1.0001`;
  win.setTimeout(() => { if (asItIs) meta.content = asItIs; asItIs = ''; }, 300);
}
/** Show it whole again where it is enlarged by so little that nobody sees it: two fingers drawn apart over the model would go on enlarging the page. */
export function tidyPage(win: Window = window): void { if (larger(win) < HAIR) wholePage(win); }
/**
 * So many pixels of the glass in those of the page, which is drawn smaller than it is where a phone is asked for the
 * desktop site: a finger is no smaller there.
 */
export const onGlass = (px: number, win: Window = window): number => px / Math.min(1, win.visualViewport?.scale || 1);
/** Say on the page (`.mv-large`, styles/viewer.css) while it is enlarged: one finger moves it then, and over a model two do. Returns what stops that. */
export function watchPage(win: Window = window): () => void {
  const page = win.document.documentElement, look = () => { page.classList.toggle('mv-large', enlarged(win)); };
  win.visualViewport?.addEventListener('resize', look);
  look();
  return () => { win.visualViewport?.removeEventListener('resize', look); page.classList.remove('mv-large'); };
}

const is3d = (v: ViewController | null): v is ViewController & View3D => v?.kind === '3d';
const flat = (v: ViewController) => v as unknown as CanvasView;

/** Zoom a 3D view by f with a point of the model (metres) staying where it is on the screen; out no further than `most` (metres) shows. */
function zoomAbout(v: View3D, f: number, at: THREE.Vector3, most: number): void {
  v.nav.touch(performance.now());
  const s = 1 / f;
  if (!v.view?.persp) {
    const size = Math.min(Math.max(v.size * s, 0.05), Math.max(most, v.size)), k = size / v.size;
    v.size = size;
    const by = at.clone().sub(v.target).multiplyScalar(1 - k);
    v.target.add(by); v.camPos.add(by);
  } else {
    // (never through the point, nor so near that the picture is all one face)
    if (s < 1 ? v.camPos.distanceTo(at) * s < 0.4 : v.camPos.distanceTo(v.target) * s > most * 3) return;
    v.camPos.sub(at).multiplyScalar(s).add(at);
    v.target.sub(at).multiplyScalar(s).add(at);
  }
  v.schedule();
}

/** The point of the model at a point of a 3D view, or, where there is none, the point as far away as what the camera looks at. */
function pointAt(v: View3D, x: number, y: number): THREE.Vector3 {
  const hit = v.pick(x, y);
  if (hit) return hit.point.clone();
  const cam = v.camera();
  const ray = new THREE.Raycaster();
  ray.setFromCamera(new THREE.Vector2((x / v.W) * 2 - 1, -(y / v.H) * 2 + 1), cam);
  const ahead = v.target.clone().sub(v.camPos).normalize();
  const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(ahead, v.target);
  return ray.ray.intersectPlane(plane, new THREE.Vector3()) ?? v.target.clone();
}

/** Work the views in `host` with fingers (or a mouse) in place of the editor's own pointer handling. Returns what stops it. */
export function listen(host: HTMLElement, use: TouchUse): () => void {
  const win = host.ownerDocument.defaultView || window;
  const fingers = new Map<number, Finger>();
  const calm = !!win.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  let doing: Doing = 'rest';
  let on: ViewController | null = null; // the view the fingers went down on
  let from = { x: 0, y: 0 }; // where the first finger went down, or where the one that is left began again
  let about: THREE.Vector3 | null = null; // what a turn goes about, or a pinch keeps in place
  let spread = 0; // how far apart two fingers were when the view last followed them
  let most = Infinity, least = 0; // how far a pinch may zoom out (metres; in a drawing, px per mm), so that the model does not shrink to a dot and get lost
  let lastTap = { t: -1e9, x: 0, y: 0 };
  let frame = 0, asked = 0; // the frame asked for, and when
  let speed = { x: 0, y: 0, t: 0 }, gliding = 0; // px/ms
  let after = false; // a pinch came before: what the finger that is left does is no tap

  const corner = (v: ViewController) => v.el.getBoundingClientRect();
  /** Turn or move the view by so many CSS pixels of a finger. */
  const step = (dx: number, dy: number) => {
    if (!on || (!dx && !dy)) return;
    if (is3d(on)) {
      // (round and then up or down, not both at once: only so does what is under the finger stay under it)
      if (doing === 'turn') { on.orbit(dx, 0, about); on.orbit(0, dy, about); } else on.pan(dx, dy);
      return;
    }
    const v = flat(on);
    v.cx -= dx / v.k; v.cy += dy / v.k;
    v.schedule(true);
  };

  const pair = () => [...fingers.values()].slice(0, 2);
  const settle = () => { for (const f of fingers.values()) { f.lx = f.x; f.ly = f.y; } };

  /** Draw the view in this very frame, not in the next one, which would be a frame behind the finger. */
  const draw = (since: number) => {
    const v = on && flat(on);
    if (!v?.frame) return;
    win.cancelAnimationFrame(v.frame);
    v.frame = 0;
    if (is3d(on)) on.asked = since; // (how late this frame comes tells how slow the drawing is: src/views/navQuality.js)
    v.render();
  };

  // What the fingers did since the last frame, done to the view once.
  const follow = () => {
    frame = 0;
    if (!on) return;
    apply();
    draw(asked);
  };
  const apply = () => {
    if (!on) return;
    if (doing === 'pinch') {
      const [a, b] = pair();
      if (!a || !b) return;
      const wide = Math.max(Math.hypot(a.x - b.x, a.y - b.y), 1);
      const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2, was = [(a.lx + b.lx) / 2, (a.ly + b.ly) / 2];
      const f = Math.max(0.2, Math.min(5, wide / spread));
      spread = wide;
      settle();
      step(mx - was[0], my - was[1]);
      if (Math.abs(f - 1) < 1e-4) return;
      const c = corner(on);
      if (is3d(on)) { if (about) zoomAbout(on, f, about, most); } else flat(on).zoomAt(mx - c.left, my - c.top, Math.max(f, Math.min(1, least / flat(on).k)));
      return;
    }
    const [a] = fingers.values();
    if (!a || doing === 'rest' || doing === 'press') return;
    const dx = a.x - a.lx, dy = a.y - a.ly;
    if (!dx && !dy) return;
    a.lx = a.x; a.ly = a.y;
    if (doing === 'tool') { use.drag(dx, dy); return; }
    const t = performance.now(), dt = Math.max(1, t - speed.t);
    const k = Math.min(1, dt / 60); // (the speed of about the last three frames)
    speed = { x: speed.x * (1 - k) + (dx / dt) * k, y: speed.y * (1 - k) + (dy / dt) * k, t };
    step(dx, dy);
  };
  const soon = () => {
    if (frame) return;
    asked = performance.now();
    frame = win.requestAnimationFrame(follow);
  };

  const moving = (yes: boolean) => { if (is3d(on)) on.nav.drag(yes); };

  /** The view stays where it is now: kept, and drawn in full (in a moment, so that fingers put down again at once are not kept waiting for it). */
  const rest = () => {
    if (!on) return;
    moving(false);
    if (is3d(on)) on.nav.touch(performance.now());
    flat(on).saveCamera?.();
    flat(on).schedule(!is3d(on));
    use.settled?.();
  };
  const steady = () => {
    if (!gliding) return;
    win.cancelAnimationFrame(gliding);
    gliding = 0;
    rest();
  };

  // A view turned or moved quickly and let go glides on for a moment.
  const glide = () => {
    let at = performance.now(), last = at; // the time it was last moved, and when the next frame was asked for
    const turn = doing, v = on;
    const next = () => {
      gliding = 0;
      const now = performance.now(), dt = Math.min(64, now - at);
      at = now;
      const keep = SLOW ** dt;
      speed.x *= keep; speed.y *= keep;
      if (on !== v || !v?.el.isConnected || Math.hypot(speed.x, speed.y) < STILL) { doing = 'rest'; rest(); return; }
      doing = turn;
      step(speed.x * dt, speed.y * dt);
      draw(last);
      last = performance.now();
      gliding = win.requestAnimationFrame(next);
    };
    gliding = win.requestAnimationFrame(next);
  };

  /** Two fingers are down: they move the view and zoom it about the point between them. */
  const pinch = () => {
    const [a, b] = pair();
    if (!a || !b || !on) return;
    settle();
    spread = Math.max(Math.hypot(a.x - b.x, a.y - b.y), 1);
    const c = corner(on);
    if (is3d(on)) {
      about = pointAt(on, (a.x + b.x) / 2 - c.left, (a.y + b.y) / 2 - c.top);
      most = Math.max(on.modelBox().getSize(new THREE.Vector3()).length() * 2, 10);
    } else {
      const v = flat(on), all = v.displayList?.()?.bounds;
      least = all ? Math.min(v.W / (all.maxX - all.minX || 1), v.H / (all.maxY - all.minY || 1)) / 3 : 0;
    }
    doing = 'pinch';
    moving(true);
  };

  /** A finger that pressed has gone far enough: it turns or moves the view, or it is the tool's. */
  const begin = (f: Finger) => {
    const v = on;
    if (!v) return;
    f.lx = f.x; f.ly = f.y; // (from here: the view does not jump by what it took to tell)
    if (f.button === 0 && use.drag(f.x - from.x, f.y - from.y)) { doing = 'tool'; return; }
    speed = { x: 0, y: 0, t: performance.now() };
    if (is3d(v) && f.button === 0) {
      const c = corner(v);
      // about the point under the finger; where that is on nothing, about what is in the middle of the view
      about = (v.pick(from.x - c.left, from.y - c.top) ?? v.pick(v.W / 2, v.H / 2))?.point.clone() ?? null;
      doing = 'turn';
    } else doing = 'move';
    moving(true);
  };

  const down = (e: PointerEvent) => {
    steady();
    const v = use.view();
    if (!v || (fingers.size && v !== on)) return;
    app.ui?.focusCanvas?.(); // (a field that has the keyboard up lets go of it)
    try { host.setPointerCapture(e.pointerId); } catch { /* a synthetic pointer, or one already gone */ }
    if (frame) { win.cancelAnimationFrame(frame); frame = 0; apply(); }
    if (large && fingers.size) { fingers.clear(); doing = 'rest'; rest(); return; } // (from the second finger on it is the page that they move)
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY, lx: e.clientX, ly: e.clientY, button: e.button });
    if (fingers.size === 1) { on = v; from = { x: e.clientX, y: e.clientY }; doing = 'press'; } else if (fingers.size === 2) pinch();
  };

  const move = (e: PointerEvent) => {
    const f = fingers.get(e.pointerId);
    if (!f) return;
    f.x = e.clientX; f.y = e.clientY;
    if (doing === 'press' && Math.hypot(f.x - from.x, f.y - from.y) >= onGlass(SLOP, win)) begin(f);
    if (doing !== 'press' && doing !== 'rest') soon();
  };

  const up = (e: PointerEvent, gone = false) => {
    const f = fingers.get(e.pointerId);
    if (!f) return;
    if (!gone) { f.x = e.clientX; f.y = e.clientY; }
    if (frame) { win.cancelAnimationFrame(frame); frame = 0; apply(); }
    fingers.delete(e.pointerId);
    const was = doing;
    if (fingers.size >= 2) { pinch(); return; } // (one of three)
    if (fingers.size === 1) {
      // the finger that is left goes on by itself only once it moves away from where it is now
      const [left] = fingers.values();
      left.lx = left.x; left.ly = left.y;
      from = { x: left.x, y: left.y };
      doing = 'press';
      lastTap.t = -1e9;
      after = true;
      moving(false);
      return;
    }
    doing = 'rest';
    if (was === 'press') {
      if (after || gone || f.button !== 0) { after = false; if (on) rest(); return; }
      tapped(f.x, f.y, e.timeStamp);
      return;
    }
    after = false;
    if (was === 'tool') return;
    if (!gone && !calm && was !== 'pinch' && performance.now() - speed.t < 50 && Math.hypot(speed.x, speed.y) > QUICK) { doing = was; glide(); return; }
    rest();
  };

  // (`t`: when the finger was lifted, which on a busy phone is well before the page hears of it)
  const tapped = (x: number, y: number, t: number) => {
    const v = on;
    if (!v) return;
    const c = corner(v);
    const again = t - lastTap.t < TWICE_MS && Math.hypot(x - lastTap.x, y - lastTap.y) < onGlass(TWICE_PX, win);
    lastTap = again ? { t: -1e9, x, y } : { t, x, y };
    if (again) use.twice(x - c.left, y - c.top, t); else use.tap(x - c.left, y - c.top, t);
  };

  let wheelT = 0;
  const wheel = (e: WheelEvent) => {
    const v = use.view();
    if (!v) return;
    steady();
    on = v;
    const c = corner(v), f = Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.05 : e.ctrlKey ? 0.01 : 0.0015));
    if (is3d(v)) v.zoom(f, e.clientX - c.left, e.clientY - c.top); else flat(v).zoomAt(e.clientX - c.left, e.clientY - c.top, f);
    win.clearTimeout(wheelT);
    wheelT = win.setTimeout(rest, 300);
  };

  // On an enlarged page two fingers are the browser's, to move it and to shrink it: the buttons may be off the screen.
  let large = false;
  const look = () => {
    large = enlarged(win);
    host.style.setProperty('touch-action', large ? 'pinch-zoom' : 'none');
  };

  const take = (e: Event) => {
    e.stopPropagation();
    if (large && /^(touch|gesture|wheel)/.test(e.type)) return;
    if (e.cancelable && e.type !== 'pointermove') e.preventDefault();
    if (e.type === 'pointerdown') down(e as PointerEvent);
    else if (e.type === 'pointermove') move(e as PointerEvent);
    else if (e.type === 'pointerup') up(e as PointerEvent);
    // (the browser took the finger for itself, or the phone rang)
    else if (e.type === 'pointercancel' || (e.type === 'lostpointercapture' && e.target === host)) up(e as PointerEvent, true);
    else if (e.type === 'wheel') wheel(e as WheelEvent);
  };
  for (const type of EVENTS) host.addEventListener(type, take, { capture: true, passive: false });
  for (const name of OWN) host.style.setProperty(name, 'none');
  win.visualViewport?.addEventListener('resize', look);
  look();

  return () => {
    steady();
    if (frame) win.cancelAnimationFrame(frame);
    win.clearTimeout(wheelT);
    if (fingers.size) { fingers.clear(); rest(); }
    for (const type of EVENTS) host.removeEventListener(type, take, { capture: true });
    for (const name of OWN) host.style.removeProperty(name);
    win.visualViewport?.removeEventListener('resize', look);
  };
}
