// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Walk's map (the radar, src/views/walk.js): its palette in each theme, its layers in the order they lie,
// and how one plan item is drawn in its colours.
import { app } from '../ctx.js';
import { categories } from '../kernel/api.js';
import { classTrait } from '../model/foreign.js';
import { paintItem } from './painter.js';
import type { Item } from './painter.js';
import type { PointLike } from '../core/geom.js';
import type { WalkMapLayer } from '../plugin-api/declared.js';

/** How the radar draws a layer: [stroke, fill for closed outlines or null, line width]. */
export type RadarStyle = [stroke: string, fill: string | null, width: number];
/** A theme's radar: its colours, and the style of each class in the site plan and in a storey's plan. */
export interface RadarPalette {
  ground: string; edge: string; ring: string; tree: RadarStyle; fit: RadarStyle; vignette: string; cone: string; coneAlpha: number;
  arrow: { fill: string; stroke: string; glow: string };
  north: { fill: string; stroke: string; ink: string; shadow: string };
  site: Record<string, RadarStyle>;
  plan: Record<string, RadarStyle>;
}

// Radar styles for the site plan under the storey and the storey's own plan, per layer: [stroke,
// fill for closed outlines or null, line width]. Unlisted layers (dimensions, tags, grids, terrain
// contours, text) are left out; a class that says it is a layer of the site brings its own styles
// (walkMap: { ground, dark, light, trees } in categories.register), and tree is how the circles of
// one that says trees are drawn; fit is how a storey's plan draws the classes that say they are
// drawn as fittings (walkMap: 'fitting').
// The dark theme draws a night radar (dark ground, light walls), the light theme a plan on paper
// (light ground, dark walls).
const DARK_TREE: RadarStyle = ['#7fd19b', 'rgba(86,170,110,0.8)', 1];
const LIGHT_TREE: RadarStyle = ['#4f9466', 'rgba(118,190,138,0.55)', 1];
const DARK_FIT: RadarStyle = ['rgba(175,198,220,0.7)', 'rgba(175,198,220,0.25)', 1];
const LIGHT_FIT: RadarStyle = ['rgba(74,98,122,0.55)', 'rgba(74,98,122,0.1)', 1];
export const RADAR: { dark: RadarPalette; light: RadarPalette } = {
  dark: {
    ground: '#1b3046', edge: '#0b1826', ring: 'rgba(255,255,255,0.92)', tree: DARK_TREE, fit: DARK_FIT,
    vignette: 'rgba(8,18,30,0.55)', cone: '107,196,239', coneAlpha: 0.45,
    arrow: { fill: '#ffffff', stroke: '#1eb5e4', glow: 'rgba(30,181,228,0.9)' },
    north: { fill: '#0e1e33', stroke: '#ffffff', ink: '#ffffff', shadow: 'rgba(8,18,30,0.55)' },
    site: {
      parking: ['#5f7790', '#34495e', 1.2], planting: DARK_TREE, siteEl: ['#56708a', '#33495f', 1],
      floor: ['#5a83a6', '#2f4f6d', 1], roof: ['#5a83a6', '#2f4f6d', 1], wall: ['#87a7c4', null, 1],
    },
    plan: {
      floor: ['rgba(160,200,230,0.45)', 'rgba(96,140,178,0.4)', 1], stair: ['#f2c14e', 'rgba(242,193,78,0.45)', 1], ramp: ['#f2c14e', 'rgba(242,193,78,0.35)', 1],
      furniture: DARK_FIT, casework: DARK_FIT, inplace: DARK_FIT, planting: DARK_TREE, railing: ['#9db3c7', null, 1],
      door: ['#b6c8d8', null, 1], window: ['#73cdf5', '#73cdf5', 1.6], column: ['#eef5fb', '#eef5fb', 1], acolumn: ['#eef5fb', '#eef5fb', 1], wall: ['#eef5fb', '#eef5fb', 1.6],
    },
  },
  light: {
    ground: '#f7fafc', edge: '#dfe8ef', ring: '#ffffff', tree: LIGHT_TREE, fit: LIGHT_FIT,
    vignette: 'rgba(14,30,51,0.12)', cone: '47,122,160', coneAlpha: 0.3,
    arrow: { fill: '#2f7aa0', stroke: '#ffffff', glow: 'rgba(47,122,160,0.55)' },
    north: { fill: '#0e1e33', stroke: '#ffffff', ink: '#ffffff', shadow: 'rgba(14,30,51,0.3)' },
    site: {
      parking: ['#a6b5c1', '#d7e0e7', 1.2], planting: LIGHT_TREE, siteEl: ['#9cadbb', '#dce4ea', 1],
      floor: ['#8eaec6', '#d4e3ee', 1], roof: ['#8eaec6', '#d4e3ee', 1], wall: ['#7c9cb5', null, 1],
    },
    plan: {
      floor: ['rgba(71,148,186,0.55)', 'rgba(107,187,227,0.2)', 1], stair: ['#c98a0c', 'rgba(242,193,78,0.38)', 1], ramp: ['#c98a0c', 'rgba(242,193,78,0.26)', 1],
      furniture: LIGHT_FIT, casework: LIGHT_FIT, inplace: LIGHT_FIT, planting: LIGHT_TREE, railing: ['#7d93a7', null, 1],
      door: ['#7d93a7', null, 1], window: ['#2496d0', '#2496d0', 1.6], column: ['#1c2a38', '#1c2a38', 1], acolumn: ['#1c2a38', '#1c2a38', 1], wall: ['#1c2a38', '#1c2a38', 1.6],
    },
  },
};
// The radar's layers in the order they lie: ground things and the fittings named here first, among them the layers of
// the site that classes bring (walkMap: { ground }: its place among these, by the number here), then what the classes
// drawn as fittings bring (walkMap: 'fitting'), then what stands, walls and glazing last.
const GROUND: [cat: string, at: number][] = [['parking', 2], ['planting', 6], ['siteEl', 7], ['floor', 8], ['roof', 9], ['furniture', 10], ['casework', 11]];
const STANDING = ['inplace', 'stair', 'ramp', 'railing', 'door', 'column', 'acolumn', 'wall', 'window'];
/**
 * The radar's layers in a theme's palette: { order, site, plan, trees }, the classes in the order they are drawn, the
 * style of each in the site plan and in a storey's plan, and the classes whose circles are drawn as trees. The classes
 * that say they are a layer of the site (walkMap: { ground, dark, light, trees } in categories.register; where their
 * plugin is not loaded, what the project saved of them) lie among the ground layers in their own styles; those that say
 * Walk's map draws them as fittings (walkMap: 'fitting') come after the fittings named above, drawn as those are in a
 * storey's plan.
 */
export function radarLayers(pal: RadarPalette, theme: 'dark' | 'light' = pal === RADAR.light ? 'light' : 'dark', doc: { fileTraits?: object } | null = app.doc):
  { order: string[]; site: Record<string, RadarStyle>; plan: Record<string, RadarStyle>; trees: Set<string> } {
  const named = new Set([...GROUND.map(([cat]) => cat), ...STANDING]);
  const classes = [...new Set([...categories.keys(), ...Object.keys(doc?.fileTraits || {})])];
  const layers = classes.map((cat) => [cat, classTrait(doc, cat, 'walkMap')] as const)
    .filter((x): x is readonly [string, WalkMapLayer] => typeof x[1] === 'object' && !!x[1] && Number.isFinite(x[1].ground) && !named.has(x[0]));
  const ground = [...GROUND, ...layers.map(([cat, l]) => [cat, l.ground] as [string, number])].sort((a, b) => a[1] - b[1]).map(([cat]) => cat);
  const fittings = categories.keys().filter((cat) => categories.get(cat)?.walkMap === 'fitting' && !named.has(cat));
  return {
    order: [...ground, ...fittings, ...STANDING],
    site: { ...pal.site, ...Object.fromEntries(layers.map(([cat, l]) => [cat, [...l[theme]] as RadarStyle])) },
    plan: { ...pal.plan, ...Object.fromEntries(fittings.map((cat) => [cat, pal.fit])) },
    trees: new Set(layers.filter(([, l]) => l.trees).map(([cat]) => cat)),
  };
}
/** Which radar to draw: 'dark' in the dark theme, else 'light' (the theme the app shows, src/ui/theme.js). */
export const radarTheme = (): 'dark' | 'light' => ((app.theme || globalThis.document?.documentElement?.dataset?.theme) === 'dark' ? 'dark' : 'light');
// one plan item in the radar's colours: closed outlines filled, then their lines
export function radarItem(ctx: CanvasRenderingContext2D, it: Item, xf: (p: PointLike) => number[], sc: number, style: RadarStyle | undefined): void {
  if (it.t === 'text' || !style) return;
  const [stroke, fill, w] = style;
  const pts = it.pts ?? [], n = pts.length;
  const ends = n > 3 ? Math.hypot(pts[0][0] - pts[n - 1][0], pts[0][1] - pts[n - 1][1]) : Infinity; // (a line that comes back to its start)
  const closed = it.t === 'poly' || (it.t === 'pl' && (it.closed || ends < 1));
  if (fill && (closed || it.t === 'circle')) {
    ctx.beginPath();
    if (it.t === 'circle') { if (it.c) { const c = xf(it.c); ctx.arc(c[0], c[1], (it.r ?? 0) * sc, 0, Math.PI * 2); } } else pts.forEach((p: PointLike, i: number) => { const P = xf(p); if (i) ctx.lineTo(P[0], P[1]); else ctx.moveTo(P[0], P[1]); });
    ctx.fillStyle = fill; ctx.fill('evenodd');
  }
  paintItem(ctx, it, xf, { dpr: 1, k: sc, thin: true, color: stroke, fillColor: it.t === 'shapes' ? fill || undefined : undefined, lwMul: w });
}
