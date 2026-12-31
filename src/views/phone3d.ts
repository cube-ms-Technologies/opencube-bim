// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// What a 3D view does otherwise on a phone or a tablet (view3d.js; on a computer none of this changes anything).
//
// The graphics can go away there: a phone short of memory takes them from a page, and so does one that was locked or
// whose browser was put away for a while. The view then keeps its last picture, and draws again once they are back: by
// themselves, most often; else from a renderer made anew (the model's meshes are all still in the page). Where that
// does not help either, the view says so in plain words.
// And the drawing itself can be what is slow there, which the page's own clock does not see: how late a frame comes does.
import type { Scene3D, WebGLRenderer } from './scene3d.js';
import type { View3D } from './view3d.js';

const WAIT = 1200; // ms for the graphics to come back by themselves
const AGAIN = 200; // ms between looks
const TRIES = 3; // renderers made anew, one after another, before it is given up
const COMING = 'Drawing the model again';
const GONE = 'This device cannot draw the model in 3D just now. Close other tabs and apps, then load this page again. Plans and sections still open.';

let since = 0, tries = 0;

/** Say something over the view, or take it away again. */
function note(vw: View3D, text: string): void {
  const had = vw.el.querySelector<HTMLElement>('.v3d-lost');
  if (!text) { had?.remove(); return; }
  const el = had ?? document.createElement('div');
  el.className = 'v3d-building v3d-lost';
  el.setAttribute('role', 'status');
  if (el.textContent !== text) el.textContent = text;
  if (!had) vw.el.append(el);
}

function later(vw: View3D): void {
  vw.win().setTimeout(() => { if (vw.el.isConnected) vw.schedule(); }, AGAIN);
}

/** The scene's renderer, to draw this view with; null while it cannot be drawn with (the view is drawn when it can). */
export function rendererFor(vw: View3D, sc: Scene3D): WebGLRenderer | null {
  if (!vw.phone) return sc.getRenderer();
  let r: WebGLRenderer;
  try { r = sc.getRenderer(); } catch (e) {
    console.warn('3D view', e);
    if (++tries > TRIES) note(vw, GONE); else { note(vw, COMING); later(vw); }
    return null;
  }
  if (!r.getContext().isContextLost()) {
    if (since || tries) { since = 0; tries = 0; note(vw, ''); }
    return r;
  }
  const now = performance.now();
  since ||= now;
  // (nothing is asked for while the page is put away: the browser gives nothing back until it is looked at)
  if (now - since > WAIT && document.visibilityState === 'visible') {
    if (tries >= TRIES) { note(vw, GONE); return null; }
    tries++; since = 0;
    sc.renderer = null; // (made anew on the next look)
    r.dispose();
  } else if (now - since > AGAIN) note(vw, COMING);
  later(vw);
  return null;
}

/** How long a large project's 3D view is made for in each frame (ms). On a phone, where little is waiting for the page
 *  meanwhile, longer: showing how far it has got takes a good part of a short slice. */
export const sliceFor = (vw: View3D): number => (vw.phone ? 90 : 40);

/** How long after it was asked for the frame begun at t0 came (ms), on a phone while the view moves; else 0 (navQuality.js, record). */
export function waited(vw: View3D, t0: number): number {
  const asked = vw.asked;
  vw.asked = 0; // (a frame drawn without being asked for tells nothing of how late it is)
  return vw.phone && asked && vw.nav.moving(t0) ? t0 - asked : 0;
}
