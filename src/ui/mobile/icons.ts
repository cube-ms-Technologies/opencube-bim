// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The pictures of the viewer's own tools and buttons, where the app has none (src/ui/icons.js, uiIcon in src/ui/brand.js).

const ROUND = 'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"';
const line = (size: number, d: string) =>
  `<svg viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="1.9" ${ROUND}>${d}</svg>`;

/** Sheets one over another, the top one in the accent colour, as the tools' other pictures have it. */
export const layersIcon = (size: number): string => `<svg viewBox="0 0 32 32" width="${size}" height="${size}"
fill="none" stroke="currentColor" stroke-width="2.1" ${ROUND}>
<path d="M16 4 28 10.5 16 17 4 10.5z" stroke="var(--accent)" fill="var(--accent)" fill-opacity=".2"/><path d="M4 16l12 6.5L28 16M4 21.5 16 28l12-6.5"/></svg>`;
export const hideIcon = (size: number): string => line(size, '<path d="M4 4l16 16M9.5 5.4A9.7 9.7 0 0 1 12 5c5 0 8.5 4.5 9.5 7-.4 1-1.2 2.4-2.5 3.7'
  + 'M6.3 7C4.3 8.5 3 10.5 2.5 12c1 2.5 4.5 7 9.5 7 1.7 0 3.2-.5 4.5-1.2"/>');
export const showIcon = (size: number): string =>
  line(size, '<path d="M2.5 12c1-2.5 4.5-7 9.5-7s8.5 4.5 9.5 7c-1 2.5-4.5 7-9.5 7s-8.5-4.5-9.5-7z"/><circle cx="12" cy="12" r="3"/>');
export const isolateIcon = (size: number): string => line(size, '<path d="M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4"/><path d="M12 8l4 2v4l-4 2-4-2v-4z"/>');
export const zoomIcon = (size: number): string => line(size, '<circle cx="11" cy="11" r="7"/><path d="M16 16l5 5M11 8v6M8 11h6"/>');
export const tickIcon = (size: number): string => line(size, '<path d="M5 12.5l4.5 4.5L19 7.5"/>');
export const downIcon = (size: number): string => line(size, '<path d="M6 9.5l6 6 6-6"/>');
