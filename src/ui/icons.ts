// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The app's tool icons, drawn on a 32x32 grid and shown at 32 px (large) or 16 px (small), in the
// The drafting language: elements drawn as they appear on a drawing (a wall as a hatched plan cut,
// a door as its swing, a slab as a section strip, a roof as its elevation), flat, one stroke weight,
// round caps and joins; currentColor except one accent element per icon (--icon-accent), and status
// icons may use the ok/danger/warn colours. Isometric only where the subject is 3D (3D view, masses).
import { ANNO_ICONS } from './annoIcons.js';

const AC = 'var(--icon-accent,#3d8dbb)';
const A = `style="stroke:${AC}"`; // accent line
const AF = `style="stroke:${AC};fill:${AC};fill-opacity:.2"`; // accent outline over an accent tint
const AT = `style="fill:${AC};fill-opacity:.2;stroke:none"`; // accent tint only
const AS = `style="fill:${AC};stroke:${AC}"`; // solid accent (dots)
const AP = `style="fill:${AC};fill-opacity:.75;stroke:none"`; // solid accent poché (load-bearing cut)
const AW = `style="stroke:${AC};fill:var(--icon-paper,#fff)"`; // accent outline on paper
const OK = 'style="stroke:var(--ok,#1f9d55)"';
const NO = 'style="stroke:var(--danger,#c4342a)"';
const WARN = 'style="stroke:var(--warn,#c67c1a)"';
const DASH = 'stroke-dasharray="3 2.6"';
const CL = 'stroke-dasharray="6 2.6 1 2.6"'; // dash-dot centre line

const r1 = (n: number) => Math.round(n * 10) / 10;
// open arrowhead (a right-angled chevron) at (x, y) pointing along (dx, dy)
function head(x: number, y: number, dx: number, dy: number, s = 3.5) {
  const L = Math.hypot(dx, dy), ux = dx / L, uy = dy / L, bx = x - ux * s, by = y - uy * s;
  return `M${r1(bx - uy * s)} ${r1(by + ux * s)}L${r1(x)} ${r1(y)}L${r1(bx + uy * s)} ${r1(by - ux * s)}`;
}
const arrow = (x1: number, y1: number, x2: number, y2: number, s?: number) => `M${x1} ${y1}L${x2} ${y2}${head(x2, y2, x2 - x1, y2 - y1, s)}`;
// 45° section hatch (rising to the right) clipped to a rectangle; lines fall on x + y = k·step
function hatch(x0: number, y0: number, x1: number, y1: number, step = 6) {
  let d = '';
  for (let c = Math.floor((x0 + y0) / step + 1) * step; c < x1 + y1; c += step) {
    const xa = Math.max(x0, c - y1), xb = Math.min(x1, c - y0);
    if (xb - xa > 0.6) d += `M${r1(xa)} ${r1(c - xa)}L${r1(xb)} ${r1(c - xb)}`;
  }
  return d;
}
// small badges at the bottom right, on a paper disc that cuts the drawing under them
const plusBadge = (cx = 23.5, cy = 23.5) => `<circle cx="${cx}" cy="${cy}" r="6" fill="#fff"/><path ${A} d="M${cx} ${cy - 3}v6M${cx - 3} ${cy}h6"/>`;
const minusBadge = (cx = 23.5, cy = 23.5) => `<circle cx="${cx}" cy="${cy}" r="6" fill="#fff"/><path ${A} d="M${cx - 3} ${cy}h6"/>`;
const downBadge = `<circle cx="24" cy="24" r="7.5" fill="#fff"/><path ${A} d="M24 18.5v9M20.5 24.5l3.5 3.5 3.5-3.5"/>`;
const penBadge = `<circle cx="24" cy="23.5" r="8.5" fill="#fff"/><path ${AF} d="M18.5 29l1.2-4.6 7-7 3.4 3.4-7 7z"/>`;
// a pencil, tip at (tx, ty), body rising to the upper right
function pencil(tx: number, ty: number, len = 14, attrs = 'fill="#fff"') {
  const k = Math.SQRT1_2, w = 2.4, t = 4.2;
  const bx = tx + k * t, by = ty - k * t, ex = tx + k * len, ey = ty - k * len;
  const p = (x: number, y: number, s: number) => `${r1(x + s * k * w)} ${r1(y + s * k * w)}`;
  return `<path ${attrs} d="M${tx} ${ty}L${p(bx, by, 1)}L${p(ex, ey, 1)}L${p(ex, ey, -1)}L${p(bx, by, -1)}Z"/><path d="M${p(bx, by, 1)}L${p(bx, by, -1)}"/>`;
}
// a chain link of two rounded links along the falling diagonal
const link = (cx: number, cy: number) => `<rect ${AW} x="${cx - 6.4}" y="${cy - 0.2}" width="8.6" height="4.6" rx="2.3" transform="rotate(-45 ${cx - 2.1} ${cy + 2.1})"/><rect ${AW} x="${cx - 2.2}" y="${cy - 4.4}" width="8.6" height="4.6" rx="2.3" transform="rotate(-45 ${cx + 2.1} ${cy - 2.1})"/>`;
// an isometric cube (the subject is 3D); the top face takes `top`
function cube(cx: number, cy: number, r: number, top = '', sides = '') {
  const x = r1(r * 0.866), h = r1(r / 2);
  return `<path ${top} d="M${cx} ${cy - r}l${x} ${h}L${cx} ${cy}l-${x} -${h}z"/><path ${sides} d="M${cx - x} ${cy - h}v${r}L${cx} ${cy + r}l${x} -${h}v-${r}M${cx} ${cy}v${r}"/>`;
}
// a document with a folded corner
const doc = (x0: number, y0: number, x1: number, y1: number, f = 5) => `<path d="M${x0} ${y0}h${x1 - x0 - f}l${f} ${f}V${y1}H${x0}zM${x1 - f} ${y0}v${f}h${f}"/>`;
// a pointer, tip at (x, y), scaled by s
function pointer(x: number, y: number, s = 1, attrs = 'fill="#fff"') {
  const pts = [[0, 0], [0, 15.5], [3.8, 12], [6.4, 17.6], [9, 16.4], [6.5, 11], [11.5, 11]];
  return `<path ${attrs} d="M${pts.map(([a, b]) => `${r1(x + a * s)} ${r1(y + b * s)}`).join('L')}Z"/>`;
}
const grip = (x: number, y: number, r = 2) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#fff"/>`;
// the graphic override badge: a swatch, half in the accent
const swatch = `<path fill="#fff" d="M17 17h12v12H17z"/><path style="fill:${AC};stroke:none" d="M17 29 29 17v12z"/><path d="M17 17h12v12H17z"/>`;
// a scalloped outline (a tree canopy in plan) of n lobes
function scallop(cx: number, cy: number, R: number, n = 8) {
  const pt = (i: number) => { const a = (i / n) * Math.PI * 2 - Math.PI / 2; return `${r1(cx + R * Math.cos(a))} ${r1(cy + R * Math.sin(a))}`; };
  const rr = r1(R * Math.sin(Math.PI / n) * 1.15);
  let d = `M${pt(0)}`;
  for (let i = 1; i <= n; i++) d += `A${rr} ${rr} 0 0 1 ${pt(i)}`;
  return `${d}Z`;
}

const P: Record<string, string> = {
  // ---------------------------------------------------------------- elements, as drawn
  // a wall: a plan corner, hatched where it is cut
  wall: `<path d="M4 28V4h24v7H11v17z"/><path ${A} d="M4 9l5-5M4 16 16 4M4 23l7-7M16 11l7-7M6 28l5-5M23 11l5-5"/>`,
  // a tapered wall: its section, hatched
  twall: `<path d="M9 28 14 4h4l5 24z"/><path ${A} d="M13.5 6.5 16 4M11.6 15.4l7.3-7.3M9.8 24.2l10.3-10.3M13 28l8.3-8.3"/>`,
  // a load-bearing wall: the plan corner in solid poché
  swall: `<path ${AP} d="M4 28V4h24v7H11v17z"/><path d="M4 28V4h24v7H11v17z"/>`,
  // a door: its plan swing between two wall ends
  door: `<path d="M3 22h5v5H3M29 22h-5v5h5M8 22V6h2.6v16"/><path ${A} d="M10.6 6A16 16 0 0 1 24 22"/>`,
  // a window: its plan symbol in a wall
  window: `<path d="M3 12h5v8H3M29 12h-5v8h5M8 12h16M8 20h16"/><rect ${AF} x="8" y="14.5" width="16" height="3"/>`,
  // an object: an armchair in plan
  component: `<path d="M6 7h20v19h-4V12H10v14H6z"/><rect ${AF} x="10" y="12" width="12" height="13" rx="1.5"/>`,
  // a pillar: a round shaft on its square base, in plan
  acolumn: `<rect x="7" y="7" width="18" height="18" rx="1"/><circle ${AF} cx="16" cy="16" r="5.5"/>`,
  // a column: a plan square with its cross, on the grid
  column: `<path d="M16 3v4M16 25v4M3 16h4M25 16h4"/><rect x="9" y="9" width="14" height="14"/><path ${A} d="M9 9l14 14M23 9 9 23"/>`,
  // a beam: its I-section beside its elevation
  beam: `<path d="M3 9h7M3 23h7M6.5 9v14"/><rect ${AF} x="13" y="9" width="16" height="14"/><path d="M13 11.5h16M13 20.5h16"/>`,
  // a brace: the diagonal of a framed bay
  brace: `<path d="M3 28h4M25 28h4M5 28V5h22v23"/><path ${A} d="M5 28 27 5"/>`,
  // a roof: its elevation outline over the walls
  roof: `<path ${AF} d="M2 18 16 7l14 11v3L16 10 2 21z"/><path d="M7 17.1V26M25 17.1V26"/>`,
  // a ceiling: in section, hung under the slab
  ceiling: `<path d="M3 4h26M3 8h26M9 8v7M23 8v7M3 28h26"/><path ${AF} d="M3 15h26v3H3z"/>`,
  // a slab: a section strip, hatched
  floor: `<path d="M3 13h26v7H3z"/><path ${A} d="${hatch(3, 13, 29, 20, 6)}"/>`,
  // a structural slab: the section strip in solid poché
  sfloor: `<path ${AP} d="M3 13h26v7H3z"/><path d="M3 13h26v7H3z"/>`,
  // a glazed facade: its elevation grid, one panel glazed
  curtain: `<rect ${AT} x="12" y="4" width="8" height="12"/><rect x="4" y="4" width="24" height="24" rx="1"/><path d="M12 4v24M20 4v24M4 16h24"/>`,
  // a railing: in elevation, the handrail in the accent
  railing: `<path d="M5 8v20M27 8v20M11 8v16M16 8v16M21 8v16M5 24h22"/><path ${A} d="M3 8h26"/>`,
  // a stair: plan treads and the walking line
  stair: `<rect x="9" y="3" width="14" height="26" rx="1"/><path d="M9 8h14M9 13h14M9 18h14M9 23h14"/><path ${A} d="M16 25.5V5.5M13 8.5l3-3 3 3"/><circle ${AS} cx="16" cy="25.5" r="1.3"/>`,
  // a ramp: its section, with the way up
  ramp: `<path d="M3 27h26V12z"/><path ${A} d="${arrow(6, 21.5, 19, 14, 3.2)}"/>`,
  // 3D text: an extruded letter
  modeltext: `<path d="M5 8h14v4h-5v15h-4V12H5z"/><path ${A} d="M5 8l4-3h14v4l-4 3M18 12v12l-4 3"/>`,
  // a 3D line: drawn on a working plane
  modelline: `<path ${DASH} d="M3 24 10 12h19l-7 12z"/><path ${A} d="M8 21 23 15"/>${grip(8, 21)}${grip(23, 15)}`,
  // a room: the space, named
  room: `<rect ${AT} x="4" y="5" width="24" height="22"/><rect x="4" y="5" width="24" height="22" rx="1"/><path d="M11 14h10M13 19h6"/>`,
  // a room boundary line: splits a space in two
  roomsep: `<rect x="4" y="5" width="24" height="22" rx="1"/><path ${A} ${DASH} d="M16 5v22"/>`,
  // a wall opening: the wall in elevation, the opening marked with its cross
  opening: `<rect x="3" y="5" width="26" height="22" rx="1"/><path ${A} d="M10 10h12v11H10z"/><path ${A} ${DASH} d="M10 10l12 11M22 10 10 21"/>`,
  // a shaft: the plan symbol, a box and its cross
  shaft: `<rect x="6" y="6" width="20" height="20"/><path ${A} d="M6 6l20 20M26 6 6 26"/>`,
  // a storey: storey lines with the datum triangle
  level: `<path d="M3 12h22"/><path ${DASH} d="M3 24h22"/><path ${AF} d="M21 5h8l-4 7z"/>`,
  // grids: two crossing axes with their bubbles
  grid: `<path ${CL} d="M12 11v18M3 21h17"/><circle ${AF} cx="12" cy="6.5" r="4.5"/><circle ${AF} cx="24.5" cy="21" r="4.5"/>`,
  // a reference line: a dash-dot guide with its two handles
  refplane: `<path ${A} ${CL} d="M6 16h20"/><path fill="#fff" d="M3 16l3-3 3 3-3 3zM23 16l3-3 3 3-3 3z"/>`,
  // footings, in plan: dashed because they are below
  isofooting: `<rect ${AT} x="6" y="6" width="20" height="20"/><rect ${A} ${DASH} x="6" y="6" width="20" height="20"/><rect x="12" y="12" width="8" height="8"/>`,
  wallfooting: `<rect ${AT} x="3" y="7" width="26" height="18"/><path ${A} ${DASH} d="M3 7h26M3 25h26"/><path d="M3 12.5h26M3 19.5h26"/>`,
  slabfooting: `<rect ${AT} x="4" y="4" width="24" height="24"/><rect ${A} ${DASH} x="4" y="4" width="24" height="24"/><path d="M8 8h4v4H8zM20 8h4v4h-4zM8 20h4v4H8zM20 20h4v4h-4z"/>`,
  // links: a model, a CAD drawing, each with the chain
  linkmodel: `${cube(12, 12, 8)}${link(22.5, 22.5)}`,
  linkcad: `${doc(4, 3, 20, 25)}<path d="M8 19l3-5 3 3 3-5"/>${link(23, 23)}`,
  image: `<rect x="4" y="6" width="24" height="20" rx="2"/><path d="M4 22l7-7 6 6 4-4 7 7"/><circle ${AF} cx="21" cy="12" r="2.5"/>`,
  // imported PDFs: the page with its tag, lined up by two points, scaled by a known length
  pdfImport: `${doc(8, 3, 28, 29)}<rect ${AF} x="3" y="14" width="19" height="9" rx="1.5"/><path ${A} d="M6.5 21v-4.5h1.4a1.3 1.3 0 0 1 0 2.6H6.5M11 16.5v4.5h.9a2.25 2.25 0 0 0 0-4.5zM18.6 16.5h-2.4V21M16.2 18.7h1.9"/>`,
  alignpdf: `${doc(3, 3, 19, 24)}<path d="M7 9h8M7 13h8M7 17h5"/><path ${A} ${DASH} d="M11 17l14 8"/><circle ${AF} cx="11" cy="17" r="2.2"/><circle ${AF} cx="26" cy="25.5" r="2.6"/>`,
  scalepdf: `${doc(5, 3, 25, 24)}<path d="M9 9h12M9 13h12M9 17h7"/><path ${A} d="M5 28.5h22M5 26v5M27 26v5"/>`,
  // annotation
  dimaligned: `<path d="M6 22h20v5H6zM6 19v-9M26 19v-9"/><path ${A} d="M3 13h26M4 15.5l4-5M24 15.5l4-5"/>`,
  dimlinear: `<path d="M6 22h20v5H6zM6 19v-9M26 19v-9"/><path ${A} d="M3 13h26M9.5 9.5 6 13l3.5 3.5M22.5 9.5 26 13l-3.5 3.5"/>`,
  spot: `<path d="M3 25h26M15 17h13M17 12h10"/><path ${AF} d="M7 17h8l-4 8z"/>`,
  // a 2D line: a polyline with its grips
  detailline: `<path ${A} d="M5 24 13 10l14 8"/>${grip(5, 24)}${grip(13, 10)}${grip(27, 18)}`,
  // a hatch area
  region: `<rect x="4" y="6" width="24" height="20" rx="1"/><path ${A} d="${hatch(4, 6, 28, 26, 6)}"/>`,
  text: `<path ${A} d="M4 6h12M10 6v16"/><path d="M19 9h9M19 15h9M19 21h9M4 27h24"/>`,
  tag: `<rect x="3" y="19" width="8" height="8"/><path d="M11 19l4.5-6"/><rect ${AF} x="15" y="4" width="14" height="9" rx="2.5"/>`,
  // graphic settings: three sliders
  vg: `<path d="M4 9h24M4 16h24M4 23h24"/>${grip(11, 9, 2.6)}<circle ${AS} cx="21" cy="16" r="2.6"/>${grip(14, 23, 2.6)}`,
  thinlines: `<path d="M4 9h24" stroke-width="3.2"/><path d="M4 16h24"/><path ${A} d="M4 23h24" stroke-width=".9"/>`,
  // line styles, dash patterns, filters, graphic overrides
  linestyles: `<path d="M4 8h24" stroke-width="3"/><path ${A} d="M4 16h24"/><path ${DASH} d="M4 24h24"/>`,
  linepatterns: `<path stroke-dasharray="6 3" d="M4 8h24"/><path ${A} stroke-dasharray="7 3 1 3" d="M4 16h24"/><path stroke-dasharray=".1 4" d="M4 24h24"/>`,
  filters: `<path ${AF} d="M4 6h24l-9 10v8l-6 3V16z"/>`,
  ovelement: `<rect x="4" y="4" width="15" height="15" rx="1"/>${swatch}`,
  ovcategory: `<path d="M8 4h13v13"/><rect x="4" y="8" width="13" height="13" rx="1"/>${swatch}`,
  ovfilter: `<path d="M3 4h17l-6.5 7v6l-4 2v-8z"/>${swatch}`,
  // ---------------------------------------------------------------- views
  view3d: `${cube(16, 16.5, 12, AF)}`,
  // a section: the cut line through a plan, its ends marked with the direction of view
  section: `<rect x="9" y="10" width="14" height="17" rx="1"/><path ${CL} d="M9 20h14"/><path ${A} d="M3 20h6M23 20h6"/><path ${AS} d="M3.5 16h5L6 11.5zM23.5 16h5L26 11.5z"/>`,
  // an elevation: a facade standing on the ground line
  elevation: `<path d="M6 27V7h20v20M10 11h4v4h-4zM18 11h4v4h-4zM10 19h4v4h-4zM18 19h4v4h-4z"/><path ${A} d="M3 27h26"/>`,
  // a floor plan: rooms and a door swing
  planview: `<rect x="4" y="4" width="24" height="24" rx="1"/><path d="M4 14h7M17 14h11M20 14v14M17 14v6"/><path ${A} d="M17 20a6 6 0 0 1-6-6"/>`,
  // a ceiling plan: the ceiling grid with one light
  rcp: `<rect ${AT} x="12" y="12" width="8" height="8"/><rect x="4" y="4" width="24" height="24" rx="1"/><path d="M4 12h24M4 20h24M12 4v24M20 4v24"/>`,
  // a structural plan: beams between columns
  splan: `<rect x="4" y="4" width="24" height="24" rx="1"/><path ${A} d="M10 10h12v12H10z"/><path fill="currentColor" d="M8.5 8.5h3v3h-3zM20.5 8.5h3v3h-3zM8.5 20.5h3v3h-3zM20.5 20.5h3v3h-3z"/>`,
  schedule: `<rect ${AT} x="4" y="5" width="24" height="6"/><rect x="4" y="5" width="24" height="22" rx="1"/><path d="M4 11h24M4 16.5h24M4 22h24M12 11v16"/>`,
  // a sheet: landscape, with its title strip
  sheet: `<rect ${AT} x="22" y="6" width="7" height="20"/><rect x="3" y="6" width="26" height="20" rx="1"/><path d="M22 6v20M7 10h11v12H7z"/>`,
  placeview: `<rect x="3" y="6" width="26" height="20" rx="1"/><path d="M22 6v20"/><rect ${AF} x="7" y="10" width="11" height="12"/>`,
  duplicate: `<rect x="4" y="4" width="16" height="16" rx="1.5"/><rect ${AW} x="12" y="12" width="16" height="16" rx="1.5"/>`,
  closeinactive: `<path d="M9 8V4h19v19h-4"/><rect x="4" y="8" width="20" height="20" rx="1.5"/><path ${A} d="M10 14l8 8M18 14l-8 8"/>`,
  tile: `<rect ${AF} x="4" y="4" width="11" height="11" rx="1.5"/><rect x="17" y="4" width="11" height="11" rx="1.5"/><rect x="4" y="17" width="11" height="11" rx="1.5"/><rect x="17" y="17" width="11" height="11" rx="1.5"/>`,
  // ---------------------------------------------------------------- project
  materials: `<circle cx="16" cy="16" r="11"/><path d="M5 16c0 2.5 5 4.5 11 4.5s11-2 11-4.5"/><ellipse ${AF} cx="12" cy="10.5" rx="3.6" ry="2.3" transform="rotate(-30 12 10.5)"/>`,
  units: `<rect x="3" y="14" width="26" height="9" rx="1"/><path d="M7 14v3M11 14v5M15 14v3M19 14v5M23 14v3"/><path ${A} d="M11 9h8M11 7v4M19 7v4"/>`,
  projinfo: `<circle cx="16" cy="16" r="11"/><path ${A} d="M16 14.5v7"/><circle ${AS} cx="16" cy="10.5" r=".9"/>`,
  snaps: `<path d="M16 3v7M16 22v7M3 16h7M22 16h7"/><rect ${AF} x="11" y="11" width="10" height="10"/>`,
  // remove unused: a broom
  purge: `<path d="M16 3v11"/><path ${AF} d="M10 14h12l3 13H7z"/><path d="M12 21v6M16 21v6M20 21v6"/>`,
  // model checks
  warnings: `<path d="M16 4 29 27H3z"/><path ${WARN} d="M16 12v7"/><circle style="fill:var(--warn,#c67c1a);stroke:var(--warn,#c67c1a)" cx="16" cy="22.6" r=".8"/>`,
  // ---------------------------------------------------------------- editing
  // select: the pointer over a selection marquee
  select: `<rect ${DASH} x="3" y="3" width="16" height="12" rx="1"/>${pointer(12, 11, 1, AW)}`,
  props: `<rect x="5" y="4" width="22" height="24" rx="2"/><path d="M9 10h4M9 16h4M9 22h4"/><path ${A} d="M16 10h7M16 16h7M16 22h5"/>`,
  // type settings: the properties card in front of the type it shares
  typeprops: `<rect ${AF} x="10" y="3" width="18" height="19" rx="2"/><rect x="4" y="9" width="18" height="20" rx="2" fill="#fff"/><path d="M8 15h10M8 20h10M8 25h6"/>`,
  paste: `<rect x="5" y="6" width="17" height="22" rx="2"/><rect x="9.5" y="3.5" width="8" height="5" rx="1.5" fill="#fff"/><rect ${AW} x="14" y="13" width="14" height="16" rx="1.5"/>`,
  copyclip: `<rect x="4" y="3" width="15" height="19" rx="1.5"/><rect ${AW} x="12" y="10" width="15" height="19" rx="1.5"/><path d="M16 16h7M16 20h7M16 24h4"/>`,
  cut: `<circle ${A} cx="9" cy="24" r="4"/><circle ${A} cx="23" cy="24" r="4"/><path d="M11.5 21 24 4M20.5 21 8 4"/>`,
  align: `<path ${A} d="M5 3v26"/><path d="M5 6h20v6H5zM12 19h15v6H12zM11 22H6.5M9 19.5 6.5 22 9 24.5"/>`,
  offset: `<path d="M4 22 22 4"/><path ${A} d="M10 28 28 10"/><path d="${arrow(12.5, 12.5, 18.5, 18.5, 3)}"/>`,
  // mirror by edge (the axis picked) and by line (the axis drawn)
  mirrorpick: `<path ${DASH} d="M16 3v26"/><path d="M7 27V5l7 4.5L7 14"/><path ${AF} d="M25 27V5l-7 4.5 7 4.5"/>`,
  mirrordraw: `<path ${A} d="M16 6v20"/>${grip(16, 5)}${grip(16, 27)}<path d="M7 27V5l7 4.5L7 14"/><path ${DASH} d="M25 27V5l-7 4.5 7 4.5"/>`,
  move: `<path d="M16 3v8M16 21v8M3 16h8M21 16h8M12.5 6.5 16 3l3.5 3.5M12.5 25.5 16 29l3.5-3.5M6.5 12.5 3 16l3.5 3.5M25.5 12.5 29 16l-3.5 3.5"/><rect ${AF} x="12.5" y="12.5" width="7" height="7" rx="1"/>`,
  copy: `<rect x="3" y="17" width="10" height="10" rx="1.5"/><rect ${AF} x="19" y="5" width="10" height="10" rx="1.5"/><path d="${arrow(13.5, 16.5, 18.5, 11.5, 2.6)}"/>`,
  rotate: `<path d="M6 19a10 10 0 0 1 20 0M23 16l3 3 3-3"/><circle ${AF} cx="16" cy="19" r="2.5"/>`,
  // join corner and trim or extend: what stays in the accent, what goes dashed
  trim: `<path ${A} d="M9 27V9h18"/><path ${DASH} d="M9 9V3M9 9H3"/>`,
  trimsingle: `<path d="M22 4v24"/><path ${A} d="M4 16h18"/><path ${DASH} d="M22 16h6"/>`,
  split: `<path ${A} d="M3 16h10M19 16h10"/><path d="M13.5 23 18.5 9"/>`,
  array: `<rect x="3" y="12" width="7" height="8" rx="1"/><rect ${AF} x="12.5" y="12" width="7" height="8" rx="1"/><rect ${AF} x="22" y="12" width="7" height="8" rx="1"/>`,
  scale: `<rect x="4" y="18" width="10" height="10" rx="1"/><rect ${A} ${DASH} x="4" y="4" width="24" height="24" rx="1"/><path d="${arrow(14, 18, 24, 8, 3.5)}"/>`,
  pin: `<path ${AF} d="M11 4h10M13 4v8l-4 5h14l-4-5V4"/><path d="M16 17v11"/>`,
  unpin: `<path d="M11 4h10M13 4v8l-4 5h14l-4-5V4M16 17v11"/><path ${A} d="M5 5l22 22"/>`,
  // the background storey: a plan seen over a fainter one below it
  bgstorey: `<path ${A} ${DASH} d="M9 12h18v14H9z"/><path d="M5 6h18v14H5z"/><path d="M5 13h8M13 6v7"/>`,
  // filter a selection: a funnel over a few elements
  filter: `<path ${AF} d="M5 6h22l-8.5 10v8l-5 2.5V16z"/>`,
  // a room picked for a boundary: an enclosed plan with the click inside it
  pickroom: `<path d="M4 6h24v20H4z"/><path ${AF} ${DASH} d="M8 10h16v12H8z"/><path ${A} d="M16 12v8M12 16h8"/>`,
  // a slab's shape: a slab with one corner raised and a point on it
  slabshape: `<path d="M3 22l9 5 17-8-9-4z"/><path ${A} d="M3 22V15l9-4 8 4M12 11v-6"/><circle ${AF} cx="12" cy="5" r="2.2"/>`,
  // a 2D symbol: a break line between two lines
  symbol2d: `<path d="M4 8h24M4 24h24"/><path ${A} d="M16 4v9l-3 2 6 3-3 2v8"/>`,
  // a dimension's lock
  dimlock: `<path d="M4 25h24M4 21v8M28 21v8"/><rect ${AF} x="11" y="10" width="10" height="8" rx="1.5"/><path ${A} d="M13 10V7.5a3 3 0 0 1 6 0V10"/>`,
  // delete: the bin, its slats in the danger colour
  delete: `<path d="M6 8h20M13 8V5h6v3M8.5 8l1.5 19h12l1.5-19"/><path ${NO} d="M14 13v9M18 13v9"/>`,
  // match type: an eyedropper
  matchtype: `<path ${AF} d="M6.6 22.6 17.6 11.6l2.8 2.8L9.4 25.4z"/><path d="M6.6 22.6 4.6 27.4 9.4 25.4M16.5 10.5l5 5M17.4 11.4l2.8-2.9a2.3 2.3 0 0 1 3.3 3.3l-2.9 2.8"/>`,
  // measure between two references
  measure: `<path d="M5 6v20M27 6v20"/><path ${A} d="M8 16h16M11 13l-3 3 3 3M21 13l3 3-3 3"/>`,
  // create same type
  similar: `<rect x="4" y="4" width="16" height="16" rx="1.5"/>${plusBadge()}`,
  hide: `<path d="M3 16s5-8 13-8 13 8 13 8-5 8-13 8S3 16 3 16z"/><circle cx="16" cy="16" r="3.5"/><path ${A} d="M6 26 26 6"/>`,
  isolate: `<rect x="3" y="5" width="26" height="22" rx="2"/><path ${DASH} d="M6 9h4M6 23h4M22 9h4M22 23h4"/><rect ${AF} x="11" y="11" width="10" height="10" rx="1"/>`,
  override: `${pencil(5, 27, 25, AF)}`,
  // edit outline: the sketch in the accent, with the pencil
  editboundary: `<path ${A} d="M4 24V5h20v8H14v11z"/>${pencil(17, 29, 15)}`,
  // connect top and disconnect top: a wall reaching up to, or leaving, the roof
  attach: `<path ${A} d="M3 9 29 4"/><path d="M9 28V17h14v11M16 15V9M13 12l3-3 3 3"/>`,
  detach: `<path ${A} d="M3 9 29 4"/><path d="M9 28V20h14v8M16 9v8M13 14l3 3 3-3"/>`,
  flip: `<path d="M5 11h20M21 7l4 4-4 4"/><path ${A} d="M27 21H7M11 17l-4 4 4 4"/>`,
  // ---------------------------------------------------------------- sketching
  line: `<path ${A} d="M6 26 26 6"/>${grip(6, 26, 2.2)}${grip(26, 6, 2.2)}`,
  rect: `<rect ${A} x="5" y="8" width="22" height="16"/>${grip(5, 24, 2.2)}${grip(27, 8, 2.2)}`,
  // ---------------------------------------------------------------- services
  duct: `<path ${AT} d="M3 9h16a8 8 0 0 1 8 8v12h-8V17H3z"/><path d="M3 9h16a8 8 0 0 1 8 8v12M3 17h16v12"/>`,
  airterminal: `<rect x="5" y="5" width="22" height="22" rx="1"/><rect ${AF} x="11" y="11" width="10" height="10"/><path d="M5 5l6 6M27 5l-6 6M5 27l6-6M27 27l-6-6"/>`,
  mechequip: `<rect x="4" y="6" width="24" height="20" rx="1.5"/><circle ${AF} cx="16" cy="16" r="6"/><path d="M16 16v-4M16 16l3.5 2M16 16l-3.5 2"/>`,
  pipe: `<path ${A} d="M3 11h13a6 6 0 0 1 6 6v12"/><path d="M9 8v6M19 23h6"/>`,
  plumbfixture: `<rect x="9" y="3" width="14" height="6" rx="1"/><path ${AF} d="M10 9h12v9a6 8 0 0 1-12 0z"/>`,
  sprinkler: `<circle ${AF} cx="16" cy="16" r="5"/><path d="M16 3v6M16 23v6M7 7l4 4M25 7l-4 4M7 25l4-4M25 25l-4-4"/>`,
  cabletray: `<rect ${AT} x="3" y="10" width="26" height="12"/><path d="M3 10h26M3 22h26M7 10v12M12 10v12M17 10v12M22 10v12M27 10v12"/>`,
  conduit: `<rect x="3" y="14" width="7" height="8" rx="1"/><path ${A} d="M10 18h5a8 8 0 0 0 8-8V3"/>`,
  lightfixture: `<circle cx="16" cy="16" r="10"/><path ${A} d="M8.9 8.9l14.2 14.2M23.1 8.9 8.9 23.1"/>`,
  elecfixture: `<path d="M3 28h26M16 28v-3"/><circle ${AF} cx="16" cy="18" r="7"/><path d="M6 16h20M6 20h20"/>`,
  elecequip: `<path style="fill:${AC};stroke:none" d="M5 23 27 9v14z"/><rect x="5" y="9" width="22" height="14"/>`,
  // ---------------------------------------------------------------- site and civil
  // terrain: contours, the highest in the accent
  toposolid: `<path d="M4 17c0-7 6-12 13-12s11 5 11 11-6 11-13 11S4 24 4 17z"/><path d="M9 17c0-4 3.5-7 8-7s6.5 3 6.5 6.5-3.5 6.5-7.5 6.5S9 21 9 17z"/><path ${AF} d="M14 16.5c0-1.5 1.2-2.5 2.7-2.5s2.3 1 2.3 2.4-1.2 2.6-2.6 2.6S14 18 14 16.5z"/>`,
  topopoints: `<path ${A} d="M3 24 10 15l7 6 6-10 6 6"/><path fill="#fff" d="M8 13h4v4H8zM15 19h4v4h-4zM21 9h4v4h-4z"/>`,
  importpoints: `${doc(5, 3, 23, 29)}<circle ${AS} cx="10" cy="15" r="1.3"/><circle ${AS} cx="16" cy="12" r="1.3"/><circle ${AS} cx="14" cy="21" r="1.3"/><circle ${AS} cx="19" cy="18" r="1.3"/>`,
  flatsite: `<path ${A} d="M4 22 9 8l14-3 6 14-12 9z"/><path d="M10 19c3-4 7-6 12-5"/>${grip(4, 22)}${grip(23, 5)}`,
  // a profile: a closed section on its axes, the origin marked
  profile: `<path ${DASH} d="M3 27h26M8 3v26"/><path ${AF} d="M8 27V12l4-4h7v9h7v10z"/><circle fill="currentColor" cx="8" cy="27" r="1.6"/>`,
  loadprofile: `<path ${AF} d="M5 28V18l3-3h8v13z"/><path d="M23 4v13M19 13l4 4 4-4"/>`,
  // ---------------------------------------------------------------- sketch modes
  arc3: `<path ${A} d="M5 22a11 11 0 0 1 22 0"/>${grip(5, 22)}${grip(16, 11)}${grip(27, 22)}`,
  arcc: `<path ${A} d="M5 22a11 11 0 0 1 22 0"/><path ${DASH} d="M16 22 8.2 14.2"/>${grip(16, 22)}${grip(5, 22)}${grip(27, 22)}`,
  circle: `<circle ${A} cx="16" cy="16" r="11"/><path ${DASH} d="M16 16h11"/>${grip(16, 16)}`,
  editprofile: `<path ${A} d="M4 27V8h12v5h12v14z"/>${grip(16, 8)}${grip(16, 13)}`,
  resetprofile: `<path ${DASH} d="M4 13V7h12v6"/><path ${A} d="M4 27V13h24v14z"/><path d="M16 15a5.5 5.5 0 1 1-5.5 5.5${head(10.5, 20.5, 0, -1, 2.6)}"/>`,
  // view tabs and windows
  tabviews: `<path d="M4 11h24v16H4zM13 11V7h8v4"/><path ${AF} d="M4 11V7h9v4z"/>`,
  popout: `<rect x="4" y="9" width="17" height="17" rx="1.5"/><path ${A} d="M14 18 27 5M20 5h7v7"/>`,
  polygon: `<path ${A} d="M16 4 27.4 12.3 23.1 25.7H8.9L4.6 12.3z"/>${grip(16, 4)}${grip(8.9, 25.7)}`,
  picklines: `<path ${A} d="M4 27 27 4"/>${pointer(15, 16, 0.75)}`,
  pickwalls: `<path d="M3 9h26v7H3z"/><path ${A} d="${hatch(3, 9, 29, 16, 6)}"/>${pointer(14, 14, 0.75)}`,
  finish: `<path ${OK} d="M6 17l6 6L26 9"/>`,
  cancel: `<path ${NO} d="M8 8l16 16M24 8 8 24"/>`,
  // a slope arrow: tail grip, head, and the slope triangle
  slopeArrow: `<path ${A} d="${arrow(6, 26, 24, 8, 4)}"/>${grip(6, 26, 2.2)}<path d="M18 28h10v-6z"/>`,
  // ---------------------------------------------------------------- files
  save: `<path d="M5 5h17l5 5v17H5zM9 27v-8h14v8"/><path ${AF} d="M10 5v6h10V5"/>`,
  undo: `<path d="M9 10h11a7 7 0 0 1 0 14h-9M13.5 5.5 9 10l4.5 4.5"/>`,
  redo: `<path d="M23 10H12a7 7 0 0 0 0 14h9M18.5 5.5 23 10l-4.5 4.5"/>`,
  saveas: `<path d="M5 5h17l5 5v17H5zM9 27v-8h14v8"/><path ${AF} d="M10 5v6h10V5"/>${penBadge}`,
  home: `<path d="M4.5 15.5L16 5l11.5 10.5M8 13v14h16V13"/><path ${AF} d="M13 27v-8h6v8"/>`,
  sample: `<path d="M6 27V6h12v21M18 13h8v14M3.5 27h25"/><path ${A} d="M10 10.5h4M10 15h4M10 19.5h4M22 17.5h.1M22 22h.1"/>`,
  recover: `<path d="M6.6 10.5A11 11 0 1 1 5 16M6 5v6h6"/><path ${A} d="M16 10v6.5l4.5 2.5"/>`,
  storage: `<path d="M6 8v16c0 2 4.5 3.5 10 3.5s10-1.5 10-3.5V8M6 16c0 2 4.5 3.5 10 3.5S26 18 26 16"/><ellipse ${AF} cx="16" cy="8" rx="10" ry="3.5"/>`,
  tour: `<path d="M8 28V4"/><path ${AF} d="M8 5.5h17l-4 5.5 4 5.5H8"/>`,
  news: `<path ${AF} d="M14 6l2.4 6.6L23 15l-6.6 2.4L14 24l-2.4-6.6L5 15l6.6-2.4z"/><path d="M25 5v5M22.5 7.5h5M25 22v5M22.5 24.5h5"/>`,
  loadobject: `<rect x="4" y="4" width="24" height="24" rx="3"/>${cube(16, 16, 7.5, AF)}${downBadge}`,
  open: `<path d="M4 26V7h8l2.5 3H26v4"/><path ${AF} d="M4 26l3.5-12H29l-3.5 12z"/>`,
  new: `${doc(6, 3, 26, 29)}<path ${A} d="M16 14v9M11.5 18.5h9"/>`,
  print: `<path d="M9 12V4h14v8"/><rect x="4" y="12" width="24" height="11" rx="2"/><rect ${AW} x="9" y="18" width="14" height="10"/>`,
  export: `${doc(4, 3, 20, 29)}<path ${A} d="M12 16h16M24.5 12.5 28 16l-3.5 3.5"/>`,
  // openBIM: a document holding a model
  ifc: `${doc(6, 3, 26, 29)}${cube(16, 18, 6, AF, A)}`,
  // ---------------------------------------------------------------- navigation
  // orbit: a ring around the model
  orbit: `<circle cx="16" cy="16" r="6.5"/><g transform="rotate(-20 16 16)"><path ${DASH} d="M28 16a12 4.5 0 0 0-24 0"/><path ${A} d="M4 16a12 4.5 0 0 0 24 0${head(28, 16, 0.2, -1, 3)}"/></g>`,
  // Minimal UI: a window with one slim row of tools; the full ribbon: a window with a deep band of them
  uimin: `<rect x="4" y="6" width="24" height="20" rx="2"/><path d="M4 11.5h24"/><path ${A} d="M7.5 8.8h1.5M11 8.8h1.5M14.5 8.8h1.5"/>`,
  uifull: `<rect x="4" y="6" width="24" height="20" rx="2"/><path d="M4 16h24"/><path ${A} d="M8 9h3v4H8zM14 9h3v4h-3zM20 9h4"/>`,
  uinames: `<rect x="9" y="4" width="14" height="14" rx="3"/><path ${A} d="M5 23h22M9 28h14"/>`,
  uipalette: `<rect x="4" y="6" width="24" height="20" rx="2"/><path d="M4 11h24M11.5 11v15"/><path ${A} d="M7 14.5h1.5M7 18h1.5M7 21.5h1.5"/>`,
  // the command line: a prompt and a cursor in a window
  cmdline: `<rect x="4" y="7" width="24" height="18" rx="2"/><path ${A} d="M9 13l3.5 3L9 19"/><path d="M15 19.5h7"/>`,
  // the 3D view's overlays: a view with its navigation cube in the corner and a cross in the middle
  overlays: `<rect x="4" y="6" width="24" height="20" rx="2"/><path ${A} d="M19.5 9.8l2.75-1.4 2.75 1.4v3.1l-2.75 1.4-2.75-1.4zM19.5 9.8l2.75 1.4 2.75-1.4M22.25 11.2v3.1"/><path d="M8.5 19.5h5M11 17v5"/>`,
  // walk: a person striding
  walk: `<circle cx="17.5" cy="5.5" r="2.6"/><path d="M16.5 10 14 18.5l-3 5-2 6M14 18.5l3.5 4.5 1.5 6.5h2.5M15.8 11.5l4.2 3 3.5 2.5M15.8 11.5 12 15l-2 4"/>`,
  pan: `<path d="M10 16V8a2 2 0 0 1 4 0v6V5a2 2 0 0 1 4 0v9-6a2 2 0 0 1 4 0v12a8 8 0 0 1-8 8c-4 0-6-3-8-7l-2-4a2 2 0 0 1 3-2z" fill="#fff"/>`,
  zoomfit: `<path d="M4 10V4h6M22 4h6v6M28 22v6h-6M10 28H4v-6"/><rect ${AF} x="10" y="10" width="12" height="12" rx="1.5"/>`,
  // clipping box: the dashed box around a block
  sectionbox: `<path ${A} ${DASH} d="M16 3 28 9.5v13L16 29 4 22.5v-13zM4 9.5 16 16l12-6.5M16 16v13"/>${cube(16, 17, 5.5)}`,
  crop: `<path d="M9 3v20h20"/><path ${A} d="M3 9h20v20"/>`,
  // level of detail: a layered build-up
  detailcoarse: `<rect ${AT} x="4" y="12.5" width="24" height="7"/><rect x="4" y="6" width="24" height="20" rx="1"/><path d="M4 12.5h24M4 19.5h24"/>`,
  sun: `<circle ${AF} cx="16" cy="16" r="5.5"/><path d="M16 3v4M16 25v4M3 16h4M25 16h4M6.8 6.8l2.8 2.8M22.4 22.4l2.8 2.8M6.8 25.2l2.8-2.8M22.4 9.6l2.8-2.8"/>`,
  // show hidden elements: the eye over a dashed (hidden) element
  reveal: `<rect ${DASH} x="4" y="4" width="15" height="15" rx="1"/><path fill="#fff" d="M11 23s3.5-5.5 9-5.5 9 5.5 9 5.5-3.5 5.5-9 5.5-9-5.5-9-5.5z"/><circle ${AS} cx="20" cy="23" r="2"/>`,
  keyboard: `<rect x="3" y="8" width="26" height="16" rx="2"/><path d="M7 13h2M11 13h2M15 13h2M19 13h2M23 13h2"/><path ${A} d="M9 19h14"/>`,
  help: `<circle cx="16" cy="16" r="12"/><path ${A} d="M12.5 12.5a3.5 3.5 0 1 1 5 3.2c-1 .5-1.5 1.3-1.5 2.3v.5"/><circle ${AS} cx="16" cy="22.5" r=".9"/>`,
  // a storey plan: the plan frame with its storey datum
  levelplan: `<rect x="4" y="4" width="24" height="24" rx="1"/><path d="M8 22h16"/><path ${AF} d="M17 13h7l-3.5 5z"/>`,
  folder: `<path d="M3 25V7h9l2.5 3H29v15zM3 13h26"/>`,
  // an object: a library card holding a model
  family: `<rect x="4" y="4" width="24" height="24" rx="3"/>${cube(16, 16, 7.5, AF)}`,
  // a type (Project Explorer): the type diamond
  objtype: `<path ${AF} d="M16 5 27 16 16 27 5 16z"/>`,
  // custom objects and their forms
  inplace: `${cube(13, 14, 9.5)}${plusBadge()}`,
  editinplace: `${cube(13, 14, 9.5)}${pencil(16, 29, 14, AW)}`,
  // an extrusion: the profile and its depth
  extrusion: `<path ${AF} d="M4 28V10h6v12h10v6z"/><path d="M4 10l7-7h6v12h10v6l-7 7M10 10l7-7M20 22l7-7"/>`,
  blend: `<ellipse ${AF} cx="16" cy="24" rx="11" ry="4"/><path d="M10 6h12l-1 4H11zM5 24 10.5 9M27 24 21.5 9"/>`,
  revolve: `<path ${A} stroke-dasharray="4 2.5" d="M16 3v26"/><path d="M16 7h7v4l-3 3 3 3v8h-7"/><path ${DASH} d="M16 7H9v4l3 3-3 3v8h7"/>`,
  sweep: `<path ${DASH} d="M6 26c6 0 7-14 15-14h7"/><path d="${head(28, 12, 1, 0, 3)}"/><circle ${AF} cx="6" cy="26" r="3.5"/>`,
  box: `<path ${AF} d="M16 5 27 10.5 16 16 5 10.5z"/><path d="M5 10.5v11L16 27l11-5.5v-11M16 16v11"/>`,
  cylinder: `<ellipse ${AF} cx="16" cy="8.5" rx="10" ry="4"/><path d="M6 8.5v15M26 8.5v15M6 23.5c0 2.2 4.5 4 10 4s10-1.8 10-4"/>`,
  voidform: `<path ${A} ${DASH} d="M4 28V10h6v12h10v6z"/><path ${DASH} d="M4 10l7-7h6v12h10v6l-7 7M10 10l7-7M20 22l7-7"/>`,
  // object class and properties: the class label
  familycat: `<path ${AF} d="M4 4h11l13 13-11 11L4 15z"/><circle cx="10" cy="10" r="2"/>`,
  // object types: a list of types
  familytypes: `<path ${AF} d="M8 5.5l3 3-3 3-3-3zM8 13l3 3-3 3-3-3zM8 20.5l3 3-3 3-3-3z"/><path d="M14 8.5h14M14 16h14M14 23.5h10"/>`,
  user: `<circle ${AF} cx="16" cy="11" r="5"/><path d="M6 27c1-6 5-8.5 10-8.5s9 2.5 10 8.5"/>`,
  // a stair run: the walking line with its treads
  stairpath: `<path ${A} d="${arrow(7, 25, 25, 7, 4)}"/><path d="M8.5 18.5l5 5M12.5 14.5l5 5M16.5 10.5l5 5"/>${grip(7, 25)}`,
  // don't join ends: two wall ends held apart
  join: `<path d="M3 12.5h10v7H3M29 12.5H19v7h10"/><path ${A} d="M13 8v16M19 8v16"/>`,
  // groups: elements inside a dashed outline
  group: `<rect ${A} ${DASH} x="3" y="3" width="26" height="26" rx="3"/><rect x="8" y="8" width="9" height="8" rx="1"/><circle cx="20.5" cy="20.5" r="4.5"/>`,
  editgroup: `<rect ${A} ${DASH} x="3" y="3" width="22" height="22" rx="3"/><rect x="7" y="7" width="8" height="7" rx="1"/>${pencil(15, 29, 15)}`,
  ungroup: `<rect ${DASH} x="3" y="3" width="16" height="16" rx="2.5"/><rect x="7" y="7" width="8" height="8" rx="1"/><circle ${AF} cx="24" cy="24" r="4.5"/><path d="${arrow(16, 16, 20, 20, 2.5)}"/>`,
  groupadd: `<rect ${DASH} x="3" y="3" width="20" height="20" rx="2.5"/><rect x="7" y="7" width="8" height="7" rx="1"/>${plusBadge()}`,
  groupremove: `<rect ${DASH} x="3" y="3" width="20" height="20" rx="2.5"/><rect x="7" y="7" width="8" height="7" rx="1"/>${minusBadge()}`,
  // ---------------------------------------------------------------- concept design
  parking: `<rect ${AT} x="12" y="6" width="7" height="12"/><path d="M4 6h24M5 6v12M12 6v12M19 6v12M26 6v12M5 25h20M22 22l3 3-3 3"/>`,
  location: `<path d="M16 29s9-9 9-16a9 9 0 0 0-18 0c0 7 9 16 9 16z"/><circle ${AF} cx="16" cy="13" r="3.5"/>`,
  // the context: a skyline
  context: `<path d="M3 27h26M5 27V15h6v12M21 27V18h6v9"/><path ${AF} d="M12 27V7h8v20"/>`,
  // a tree: its plan symbol
  tree: `<path ${AF} d="${scallop(16, 16, 10.5, 9)}"/><circle fill="currentColor" cx="16" cy="16" r="1.6"/>`,
  mass: `<path ${AF} d="M16 4 27 10 16 16 5 10z"/><path d="M5 10v12l11 6 11-6V10M16 16v12M5 14l11 6 11-6M5 18l11 6 11-6"/>`,
  // a building: its storeys in elevation
  building: `<rect ${AT} x="8" y="18" width="16" height="6"/><path d="M8 27V6h16v21M8 12h16M8 18h16M8 24h16M4 27h24"/>`,
  // a line building: a building band along its axis
  linebuilding: `<rect x="4" y="10" width="24" height="12" rx="1"/><path ${A} ${DASH} d="M4 16h24"/>${grip(4, 16)}${grip(28, 16)}`,
  // a floor stack: storey plates in section
  stack: `<rect x="4" y="23" width="24" height="4" rx="1"/><rect x="6" y="17" width="20" height="4" rx="1"/><rect ${AF} x="8" y="11" width="16" height="4" rx="1"/><rect x="10" y="5" width="12" height="4" rx="1"/>`,
  // ---------------------------------------------------------------- analysis
  daylight: `<rect x="3" y="12" width="14" height="14" rx="1"/><path d="M10 12v14M3 19h14"/><path ${A} d="M27 5l-7 7M28 11l-6 3M21 4l-3 6"/>`,
  views: `<path d="M2 16s5-9 14-9 14 9 14 9-5 9-14 9S2 16 2 16z"/><circle ${AF} cx="16" cy="16" r="4.5"/>`,
  // an object to place: a table and its chairs in plan
  furniture: `<rect ${AF} x="9" y="10" width="14" height="12" rx="1.5"/><path d="M12 7V4h8v3M12 25v3h8v-3M6 13H3v6h3M26 13h3v6h-3"/>`,
  // drawing sets: a detail's rounded boundary with its leader and split bubble
  detailview: `<rect x="3" y="12" width="15" height="14" rx="4"/><path d="M18 12l4-3.5"/><circle ${AW} cx="25" cy="7" r="5"/><path ${A} d="M20 7h10"/>`,
  // a 2D view: a blank drawing with a 2D detail on it
  draftview: `<rect x="4" y="4" width="24" height="24" rx="1"/><path ${A} d="M8 22h16M8 22V12h6v10"/><path d="M17 12l7 0"/>`,
  // a legend: symbols in a column with their descriptions
  legend: `<rect x="3" y="4" width="26" height="24" rx="1"/><circle ${A} cx="8.5" cy="10" r="2.5"/><rect ${A} x="6" y="15" width="5" height="4"/><path ${A} d="M6 24h5"/><path d="M14 4v24M17 10h9M17 17h9M17 24h9"/>`,
  register: `<rect x="3" y="4" width="26" height="24" rx="1"/><path d="M3 10h26M11 4v24M18 10v18M24 10v18"/><path ${A} d="M13.5 16h2M20 16h2M20 22h2M26 22h1"/>`,
  pdf: `${doc(6, 3, 26, 29)}<path ${A} d="M10 14h4a2 2 0 0 1 0 4h-4v-4zM10 18v5"/><path d="M17 23v-9h2.5a3 3 0 0 1 0 9z"/>`,
  // a slope indicator: an arrow down the slope with its fall
  slope: `<path d="M3 26 29 14"/><path ${A} d="${arrow(7, 12, 25, 7, 3)}"/><path d="M8 20l2-1"/>`,
  // a coordinate label: a point, a leader and the northing and easting
  coord: `<circle ${AS} cx="6" cy="24" r="1.8"/><path d="M6 24l7-8h16"/><path ${A} d="M15 12h12M15 7h10"/>`,
};

// working planes, beam layouts and face finishes (the icons their plugins' commands name)
Object.assign(P, {
  // a working plane: a tinted plane seen at an angle, with its normal standing up from it
  workplane: `<path ${AF} d="M3 25l7-8h19l-7 8z"/><path d="M16 21V5M13 8l3-3 3 3"/>`,
  // show the working plane: the plane dashed, an eye over it
  workplaneshow: `<path ${DASH} d="M3 26l7-8h19l-7 8z"/><path ${A} d="M6 10c4-5.5 16-5.5 20 0-4 5.5-16 5.5-20 0z"/><circle ${AS} cx="16" cy="10" r="2"/>`,
  // a beam layout: its boundary dashed, the parallel beams across it
  beamlayout: `<rect ${DASH} x="3" y="4" width="26" height="24" rx="1"/><path ${A} d="M3 10.5h26M3 16h26M3 21.5h26"/><path d="M7 4v24M25 4v24"/>`,
  // the beam direction: the edge, with a double arrow along it
  beamdir: `<path d="M4 25h24"/><path ${A} d="${arrow(16, 16, 27, 16, 3)}${arrow(16, 16, 5, 16, 3)}"/>`,
});

// View Standards (two view frames, one behind the other, the accent tick: settings kept), Temporary
// Settings (a dashed view frame and a clock), Clip Zones (a dash-dot box with its name), a plan's own
// clipping, parts (a plan with one part drawn off), detaching a part (src/ui/viewLinks.js)
Object.assign(P, {
  viewstd: `<path d="M8 4h21v17"/><rect x="3" y="9" width="21" height="17" rx="1"/><path ${A} d="M8.5 17.5l3.5 3.5 7-7"/>`,
  viewstdnew: `<path d="M8 4h21v13"/><rect x="3" y="9" width="17" height="15" rx="1"/><path ${A} d="M25 20v9M20.5 24.5h9"/>`,
  viewstdapply: `<rect x="12" y="7" width="17" height="18" rx="1"/><path d="M16 12h9M16 16h9M16 20h6"/><path ${A} d="${arrow(2, 16, 12, 16)}"/>`,
  tempview: `<rect ${DASH} x="3" y="4" width="22" height="18" rx="1"/><circle ${AW} cx="22" cy="21" r="7"/><path ${A} d="M22 17.5V21l2.5 2"/>`,
  tempviewstd: `<rect ${DASH} x="3" y="4" width="22" height="18" rx="1"/><path d="M8 9h12M8 13h8"/><circle ${AW} cx="22" cy="21" r="7"/><path ${A} d="M19 21l2 2 4-4"/>`,
  clipzone: `<rect ${A} ${CL} x="4" y="6" width="24" height="20"/><path d="M8 11h8"/><rect x="2" y="4" width="4" height="4" fill="#fff"/><rect x="26" y="24" width="4" height="4" fill="#fff"/>`,
  viewclip: `<rect x="3" y="3" width="26" height="26" rx="1" ${DASH}/><rect ${AF} x="8" y="9" width="16" height="13"/>`,
  clipviews: `<rect ${A} ${CL} x="3" y="3" width="16" height="16"/><rect x="11" y="11" width="18" height="18" rx="1"/><path d="M15 23h10M15 19h6"/>`,
  viewpart: `<rect x="3" y="5" width="26" height="22" rx="1"/><path d="M7 10h7M7 14h5"/><rect ${AF} ${CL} x="16" y="9" width="10" height="15"/>`,
  detachpart: `<rect x="3" y="5" width="16" height="22" rx="1"/><path d="M7 10h7M7 14h5"/><rect ${AW} x="20" y="11" width="10" height="14" rx="1"/><path ${A} d="${arrow(19, 8, 26, 4, 2.5)}"/>`,
});

// facades, roofs and slab edges: a facade's grid (a line, a segment, a panel, a profile bar picked
// out in the accent), a roof drawn as its profile and extruded, a roof laid on a mass's top face,
// a slab's section with an upstand along its edge
Object.assign(P, {
  facadegrid: `<rect x="4" y="4" width="24" height="24" rx="1"/><path d="M12 4v24M20 4v24M4 16h24"/><path ${A} d="M4 10h24"/>`,
  gridlinev: `<rect x="4" y="4" width="24" height="24" rx="1"/><path d="M4 16h24"/><path ${A} d="M16 4v24"/>`,
  gridlineh: `<rect x="4" y="4" width="24" height="24" rx="1"/><path d="M16 4v24"/><path ${A} d="M4 12h24"/>`,
  segments: `<rect x="4" y="4" width="24" height="24" rx="1"/><path d="M16 4v8M16 20v8M4 16h24"/><path ${A} ${DASH} d="M16 12v8"/>`,
  facadepanel: `<rect ${AT} x="16" y="4" width="12" height="12"/><rect x="4" y="4" width="24" height="24" rx="1"/><path d="M16 4v24M4 16h24"/>`,
  profilebar: `<rect x="4" y="4" width="24" height="24" rx="1"/><path d="M4 16h24"/><rect ${AF} x="13" y="4" width="6" height="24"/>`,
  facadereset: `<rect x="4" y="4" width="17" height="17" rx="1"/><path d="M12.5 4v17M4 12.5h17"/><path ${A} d="M28.5 24a6 6 0 1 1-1.8-4.3M27 15v5h-5"/>`,
  roofprofile: `<path d="M12 11l8-5 9 8M21 20l8-6M3 20v7M21 20v7"/><path ${AF} d="M3 20l9-9 9 9-2 2-7-7-7 7z"/>`,
  roofface: `<path d="M5 13v13h16V13M21 26l7-6V8"/><path ${AF} d="M5 13l7-6h16l-7 6z"/>`,
  edgeprofile: `<path d="M3 17h20M3 23h20M3 17v6"/><path d="${hatch(3, 17, 23, 23, 6)}"/><path ${AF} d="M23 9h6v14h-6z"/>`,
});

// Opening View: a sheet with a start (play) mark in the accent: the project opens here
P.opening =`<rect x="3" y="6" width="26" height="20" rx="1"/><path d="M7 22h6"/><path ${AF} d="M13.5 10.5v9l7.5-4.5z"/>`;

// the Build mode: a tower crane lifting a block
P.modebuild = `<path d="M4 29h13M8 29V9h5v20M8 16h5M8 22.5h5M8 9l2.5-5 2.5 5M3 9h26M24 9v6"/><rect x="3" y="9" width="4.5" height="3.5" rx=".5"/><rect ${AF} x="20" y="15" width="8" height="7" rx="1"/>`;

// Colour Fill and spaces
Object.assign(P, {
  // Colour Fill: rooms in plan, one tinted, one hatched
  colourfill: `<rect x="4" y="5" width="24" height="22" rx="1"/><path d="M15 5v22M15 16h13"/><rect ${AT} x="4" y="5" width="11" height="22"/><path d="${hatch(15, 5, 28, 16, 4)}"/>`,
  // a Colour Fill legend: swatches and their labels
  filllegend: `<rect ${AF} x="4" y="5" width="7" height="5"/><rect x="4" y="13.5" width="7" height="5"/><rect x="4" y="22" width="7" height="5"/><path d="M15 7.5h13M15 16h10M15 24.5h12"/>`,
  // a space: a dashed outline round its marked point
  space: `<rect ${DASH} x="4" y="5" width="24" height="22" rx="1"/><circle ${AF} cx="16" cy="14" r="3"/><path d="M11 22h10"/>`,
});

// leaders, keynotes, riser numbers and the schedule Table Style (src/ui/annoIcons.js)
Object.assign(P, ANNO_ICONS);

// The plugins' own icons (the plugin API's icons.register), by name: drawn as the app's are. A plugin
// draws its icons in its own code, as the app draws these: they read no project either.
const OWN: Record<string, string> = Object.create(null);
/** Adds a plugin's icon, under a name no icon has; returns what takes it away again. */
export function addIcon(name: string, body: string): () => void {
  if (!name || Object.hasOwn(P, name) || name in OWN) throw new Error(`there is already an icon named '${name}'`);
  OWN[name] = body;
  return () => { if (OWN[name] === body) delete OWN[name]; };
}

// White fills take the theme's paper colour, so icons work in dark mode. Small sizes draw a little
// heavier so a line stays a pixel wide.
export function icon(name: string | null | undefined, size = 32): string {
  const body = (P[name as string] || OWN[name as string] || P.family).replace(/fill="#fff"/g, 'style="fill:var(--icon-paper,#fff)"');
  const sw = size < 24 ? 2.1 : 1.9;
  return `<svg viewBox="0 0 32 32" width="${size}" height="${size}" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="${sw}" stroke-linejoin="round" stroke-linecap="round">${body}</g></svg>`;
}

export const ICONS = Object.keys(P);
