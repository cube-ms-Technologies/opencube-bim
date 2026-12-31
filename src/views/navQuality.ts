// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// How a 3D view draws while its camera moves (wheel zoom, pan, orbit, the navigation cube).
// A view whose full frames take longer than the frame budget draws lighter frames while it moves:
// fewer pixels (a lower pixel ratio, scaled up to the view), no edges, no sun-study shadows, and
// no elements smaller than a few pixels. When the camera stops, the next frame is drawn in full
// again. A view that keeps up with full frames is never changed. Pure: no three.js and no clock
// of its own (the view gives it the time).

export const BUDGET = 33; // ms: about 30 frames a second
export const HOLD = 160; // ms after the last wheel step (or cube turn) that still counts as moving
const MIN_SCALE = 0.35; // the lowest pixel ratio, as a share of the screen's
const LONGEST = 250; // ms: how late a frame counts at most
const AWAY = 1000; // ms: a frame later than this waited for something else (the page was put away), and says nothing
const AGAIN = 0.85; // (each time the camera stops: a view that was slow is tried in full again after a few moves)

/** How to draw a frame (NavQuality.plan): light or full, at what share of the pixel ratio, with edges or not, leaving out what is under minPx pixels. */
export interface FramePlan { light: boolean; scale: number; edges: boolean; minPx: number }

export class NavQuality {
  declare dragging: boolean;
  declare fullMs: number;
  declare lateMs: number;
  declare scale: number;
  declare until: number;
  constructor() {
    this.until = 0; // moving until this time (wheel, animation)
    this.dragging = false; // a pan or orbit drag is on
    this.fullMs = 0; // how long a full frame takes (smoothed)
    this.lateMs = 0; // how late full frames come while it moves, where the drawing itself is slow (phones: record's wait)
    this.scale = 1; // the pixel ratio while moving, as a share of the screen's
  }

  // A camera step that is not a drag (a wheel step, a frame of a turn): moving for a moment.
  touch(now: number): void { this.until = Math.max(this.until, now + HOLD); }
  drag(on: boolean): void {
    if (this.dragging && !on) this.lateMs *= AGAIN;
    this.dragging = !!on;
  }
  // A drag released: the camera has stopped, the next frame is a full one.
  stop(): void { this.drag(false); this.until = 0; }
  moving(now: number): boolean { return this.dragging || now < this.until; }

  // How to draw a frame now: { light, scale (of the pixel ratio), edges, minPx }.
  plan(now: number): FramePlan {
    const slow = Math.max(this.fullMs, this.lateMs);
    if (!this.moving(now) || !this.fullMs || slow <= BUDGET) return { light: false, scale: 1, edges: true, minPx: 0 };
    return { light: true, scale: this.scale, edges: false, minPx: slow > 4 * BUDGET ? 3 : 2 };
  }

  // After a frame: how long it took, and whether it was a light one. Full frames set how slow the
  // view is; light frames tune how light they need to be to keep within the budget. `wait` (phones, while the
  // camera moves): how long after it was asked for the frame came. The page's own clock sees what the page does;
  // where the graphics chip is what is slow, the next frame comes late instead, and that counts as its time.
  record(ms: number, light: boolean, wait = 0): void {
    if (!Number.isFinite(ms) || ms < 0) return;
    const late = wait > 0 && wait < AWAY ? Math.min(wait, LONGEST) : 0;
    if (!light) {
      if (late > BUDGET) { this.lateMs = Math.max(late, this.lateMs); this.scale = Math.min(this.scale, clampScale(Math.sqrt(BUDGET / late))); }
      const first = !this.fullMs;
      this.fullMs = first ? ms : this.fullMs * 0.5 + ms * 0.5;
      // start from the share of pixels that would fit the budget (fill time goes with the pixels)
      if (first || this.scale === 1) this.scale = clampScale(Math.sqrt(BUDGET / this.fullMs));
      return;
    }
    const took = Math.max(ms, late);
    if (took > BUDGET * 1.25) this.scale = clampScale(this.scale * 0.85);
    else if (took < BUDGET * 0.6) this.scale = clampScale(this.scale * 1.1);
  }
}

const clampScale = (s: number) => Math.round(Math.min(1, Math.max(MIN_SCALE, s)) * 20) / 20;

/** The size in model millimetres below which an element is left out of a light frame:
 *  minPx screen pixels at this zoom. mmPerPx: millimetres per CSS pixel at the target. */
export const minSizeMm = (minPx: number, mmPerPx: number): number => (minPx > 0 && Number.isFinite(mmPerPx) ? minPx * mmPerPx : 0);
