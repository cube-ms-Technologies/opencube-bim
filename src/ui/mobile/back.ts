// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The phone's own Back (a swipe from the edge, or the button): in the viewer it closes the sheet that is open, then the
// tool, then the model, as it does in an app, and only from the first page does it leave. One entry of the tab's history
// stands for "there is something to go back from": it is there while there is.

/** What Back has to do in the viewer (src/ui/mobile/viewer.js). */
export interface BackUse {
  /** Whether there is something for it to close. */
  any(): boolean;
  /** Close the last of it. */
  one(): void;
}

const SETTLE = 50; // (ms: a sheet that closes as another opens is no change)
let use: BackUse | null = null;
let entry = false; // whether the tab is at our entry
let going = false; // whether we are on our way back from it ourselves
let timer = 0;

function sync() {
  if (going) return; // (heard, when we are back)
  const want = !!use?.any();
  if (want === entry) return;
  try {
    if (want) { history.pushState({ viewer: 1 }, ''); entry = true; return; }
    entry = false;
    going = true;
    history.back();
    setTimeout(() => { if (going) { going = false; sync(); } }, 500); // (a browser that does not say)
  } catch { entry = false; going = false; } // (a page shown inside another may not have the history: Back leaves it, as ever)
}

function heard() {
  if (going) { going = false; sync(); return; }
  if (!entry) return;
  entry = false;
  if (use?.any()) use.one();
  syncBack();
}

/** Bring the tab's history in line with what is open, once that has settled. */
export function syncBack(): void {
  clearTimeout(timer);
  timer = window.setTimeout(sync, SETTLE);
}

/** Follow the phone's Back. Returns what stops it. */
export function startBack(what: BackUse): () => void {
  use = what;
  entry = (history as { state: { viewer?: number } | null }).state?.viewer === 1; // (the page loaded again)
  window.addEventListener('popstate', heard);
  syncBack();
  return () => {
    use = null;
    sync();
    // (its own step back is heard first)
    setTimeout(() => { if (!use) window.removeEventListener('popstate', heard); }, 600);
  };
}
