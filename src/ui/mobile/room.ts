// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The room that a tool's own controls have over the view (Cut's slider, Walk's pad): under the model's name, and over
// the card of the tool, wherever the tools are and whichever way the phone is held.

/**
 * Call `put` with where that room starts and ends (CSS pixels from the top of the stage), now and whenever it changes.
 * `side`: the side of the view that the controls are on, for the round button at the right. Returns what stops it.
 */
export function inRoom(stage: HTMLElement, side: 'left' | 'right', put: (from: number, to: number) => void): () => void {
  const place = () => {
    const s = stage.getBoundingClientRect();
    const box = (sel: string) => { const r = stage.querySelector(sel)?.getBoundingClientRect(); return r?.height ? r : null; };
    const under = [box('.mv-panel'), stage.dataset.tools === 'bar' ? box('.mv-tools') : null, side === 'right' ? box('.mv-fab') : null];
    put((box('.mv-top')?.bottom ?? s.top) - s.top + 14, Math.min(s.bottom, ...under.map((r) => r?.top ?? s.bottom)) - s.top - 14);
  };
  const watch = new ResizeObserver(place);
  watch.observe(stage);
  for (const el of stage.querySelectorAll('.mv-panel, .mv-tools')) watch.observe(el); // (the tools too: moved meanwhile, they move the card)
  place();
  return () => watch.disconnect();
}
