// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The viewer's own small drawings, in the strokes of the app's icons (src/ui/brand.js uiIcon).
const line = (body: string, size = 24, width = 1.9) => `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none"`
  + ` stroke="currentColor" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

/** Back to the models. */
export const HOUSE = line('<path d="M4 11l8-7 8 7M6 9.5V20h12V9.5M10 20v-6h4v6"/>');
/** The round button that holds the tools: four of them. */
export const TOOLBOX = line([[4, 4], [13.5, 4], [4, 13.5], [13.5, 13.5]]
  .map(([x, y]) => `<rect x="${x}" y="${y}" width="6.5" height="6.5" rx="1.8"/>`).join(''), 28);

/** Where the tools are, as a phone with them in place: the menu's Tool position. */
export const PLACES = {
  bar: line('<rect x="6" y="2.5" width="12" height="19" rx="2.5"/><path d="M8.5 18h7" stroke-width="3.2"/>', 30, 1.6),
  button: line('<rect x="6" y="2.5" width="12" height="19" rx="2.5"/><circle cx="14.7" cy="18" r="1.3" fill="currentColor"/>', 30, 1.6),
  column: line('<rect x="6" y="2.5" width="12" height="19" rx="2.5"/><path d="M15.2 8.5v7" stroke-width="3.2"/>', 30, 1.6),
};

// a finger seen from above, and the ways it moves
const TIP = '<circle cx="12" cy="13" r="4.3" fill="currentColor" fill-opacity=".18"/>';
export const FINGERS = {
  one: line(`${TIP}<path d="M3.5 13a8.5 8.5 0 0 1 17 0"/><path d="M18 10.7l2.5 2.3 2.3-2.5"/>`, 34, 1.7),
  two: line(`${[[8, 15], [16, 9]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="3.3" fill="currentColor" fill-opacity=".18"/>`).join('')}`
    + '<path d="M4.5 21L3 21.5l.3-1.7M19.5 3l1.5-.5-.3 1.7"/>', 34, 1.7),
  tap: line(`${TIP}<path d="M12 5.5V3M6.3 7.3L4.6 5.6M17.7 7.3l1.7-1.7"/>`, 34, 1.7),
  twice: line(`${TIP}<circle cx="12" cy="13" r="7.7"/>`, 34, 1.7),
};
