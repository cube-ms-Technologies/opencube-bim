// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Icons of leaders, keynotes, riser numbers and the schedule Table Style, in the drafting style of
// icons.js (32 x 32 grid, currentColor strokes, one accent element), which merges them into its set.
const AC = 'var(--icon-accent,#3d8dbb)';
const A = `style="stroke:${AC}"`;
const AF = `style="stroke:${AC};fill:${AC};fill-opacity:.2"`;
const AS = `style="fill:${AC};stroke:${AC}"`;
const AW = `style="stroke:${AC};fill:var(--icon-paper,#fff)"`;
const HATCH = 'M5 29l6-6M5 25l4-4M9 29l4-4';

export const ANNO_ICONS = {
  // text with a leader: an arrow up to an elbow and a shoulder into the lines of text
  textleader: `<path ${A} d="M4 28l8-9h5"/><path ${AS} d="M4 28l1.2-4.4 3 2.7z"/><path d="M19 15h10M19 20h10M19 25h7M21 6h6M24 6v6"/>`,
  // add a leader: a leader and a plus
  addleader: `<path d="M4 28l8-9h6M20 19h9M20 24h6"/><path d="M4 28l1.2-4.4 3 2.7z"/><path ${A} d="M24 4v10M19 9h10"/>`,
  // remove leaders: a leader struck out
  removeleader: `<path d="M4 28l8-9h6M20 19h9M20 24h6"/><path d="M4 28l1.2-4.4 3 2.7z"/><path ${A} d="M20 5l8 8M28 5l-8 8"/>`,
  // straighten: a bent leader (dashed) and the straight one
  straightenleader: `<path d="M4 28l6-14 8-2" stroke-dasharray="3 2.6"/><path ${A} d="M4 28l14-16"/><path ${AS} d="M4 28l1-4.6 3.4 2.9z"/><path d="M21 10h8M21 15h6"/>`,
  // re-attach the arrow: an element and the arrow back on it
  reattach: `<rect x="3" y="18" width="12" height="11"/><path d="${HATCH}"/><path ${A} d="M15 18l9-10h5"/><path ${AS} d="M15 18l1.2-4.5 3 2.7z"/><path d="M20 23a4 4 0 0 0 8 0" stroke-dasharray="2.4 2"/>`,
  // keynote tag: a cut element, a leader and the key in its box
  keynote: `<rect x="3" y="20" width="11" height="9"/><path d="${HATCH}"/><path d="M9 24l6-8h3"/><rect ${AF} x="18" y="10" width="11" height="9" rx="1"/><path ${A} d="M22 13v4M21 13h1"/>`,
  // free keynote: the key's box with a leader to a point
  keynotefree: `<circle ${AS} cx="6" cy="26" r="1.8"/><path d="M6 26l8-10h4"/><rect ${AF} x="18" y="11" width="11" height="9" rx="1"/><path ${A} d="M22 14v4M21 14h1"/>`,
  // keynote list: keys in boxes, each with its text
  keynotelist: `<rect ${AW} x="3" y="4" width="7" height="6"/><rect ${AW} x="6" y="13" width="7" height="6"/><rect ${AW} x="6" y="22" width="7" height="6"/><path d="M13 7h16M16 16h13M16 25h10"/>`,
  // keynote legend: a table with a column of keys
  keynotelegend: `<rect x="3" y="4" width="26" height="24" rx="1"/><path d="M3 10h26M12 4v24"/><rect ${AF} x="5" y="13" width="5" height="4"/><rect ${AF} x="5" y="20" width="5" height="4"/><path d="M15 15h11M15 22h9"/>`,
  // riser numbers: a stair in plan with its risers counted
  risernum: `<rect x="9" y="3" width="14" height="26" rx="1"/><path d="M9 9h14M9 15h14M9 21h14"/><path ${A} d="M16 22.5v5M14.6 23.9l1.4-1.4M14.4 17a1.6 1.6 0 1 1 2.7 1.2l-2.7 2.3h3.2M14.5 10h3l-1.6 1.9a1.6 1.6 0 1 1-1.5 2.6"/>`,
  // table style: a table, its heading row filled, a pen
  tablestyle: `<rect x="3" y="5" width="22" height="20" rx="1"/><rect ${AF} x="3" y="5" width="22" height="5"/><path d="M3 15h22M3 20h22M11 10v15M18 10v15"/><path ${A} d="M18 30l1.5-4.5 8-8 3 3-8 8z"/>`,
};
