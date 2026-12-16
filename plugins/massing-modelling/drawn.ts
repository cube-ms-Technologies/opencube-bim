// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// How many times the massing has been drawn again (ui.js, redraw): the views ask it (views.drawnFrom in
// index.js), so they draw the massing again rather than keep what they drew.
let count = 0;
export const massingDrawn = (): number => count;
export const massingChanged = (): void => { count++; };
