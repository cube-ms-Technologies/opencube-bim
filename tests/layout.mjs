// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The window layout model (src/ui/layout/model.js): docking, splitting, tabs, floating, pop-outs,
// maximising, resizing, saving, and the geometry the manager draws from.
//    node tests/layout.mjs
import * as M from '../src/ui/layout/model.js';

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };
const sides = (L) => L.rings.map((r) => r.side).join(',');
const tabsOf = (L, item) => L.frames[M.frameOf(L, item)]?.tabs || [];
const SPOTS = {
  properties: { dock: 'left' },
  browser: { dock: 'left', below: ['properties'] },
  tree: { dock: 'left', tabWith: ['browser'] },
  categories: { dock: 'left', below: ['browser', 'tree', 'properties'] },
  types: { dock: 'bottom', full: true },
  settings: { dock: 'right' },
  ai: { float: true },
};
const open = (L, item) => M.open(L, item, item.startsWith('v:') ? { doc: true } : SPOTS[item], { w: 1000, h: 700 });

// the start state: Properties above the Project Explorer on the left, one plan in the views area
let L = M.blank();
for (const i of ['properties', 'browser', 'v:plan1']) L = open(L, i);
ok(sides(L) === 'left' && L.rings[0].lines.length === 2, 'Properties and the Project Explorer share one left dock, in two rows');
ok(L.doc.lines.length === 1 && L.focus === M.frameOf(L, 'v:plan1'), 'the plan opens in the views area and has the focus');
const start = M.clone(L);

// panels and views are kept apart
const planF = M.frameOf(L, 'v:plan1'), propF = M.frameOf(L, 'properties');
ok(M.move(L, ['properties'], 'properties', { type: 'tab', fid: planF }) === null && M.move(L, ['properties'], 'properties', { type: 'split', fid: planF, dir: 'right' }) === null, 'a panel cannot join or split a view\'s frame');
ok(M.move(L, ['properties'], 'properties', { type: 'doc' }) === null, 'a panel cannot go into the views area');
ok(M.move(L, ['v:plan1'], 'v:plan1', { type: 'tab', fid: propF }) === null && M.move(L, ['v:plan1'], 'v:plan1', { type: 'split', fid: propF, dir: 'bottom' }) === null, 'a view cannot join or split a panel\'s frame');
ok(M.move(L, ['v:plan1'], 'v:plan1', { type: 'dock', side: 'right' }) === null, 'a view cannot dock beside the panels');
ok(M.move(L, ['v:plan1'], 'v:plan1', { type: 'float', x: 10, y: 10 }) && M.move(L, ['properties'], 'properties', { type: 'float', x: 10, y: 10 }), 'both can float');
const mixed = M.clone(L);
mixed.frames[planF].tabs.push('browser');
mixed.frames[propF].tabs.push('v:sec');
for (const fid of mixed.rings[0].lines[1].frames) delete mixed.frames[fid];
mixed.rings[0].lines.pop();
const sep = M.separate(M.cleanup(mixed), (i) => (i.startsWith('v:') ? { doc: true } : SPOTS[i]));
ok(tabsOf(sep, 'v:plan1').every((i) => i.startsWith('v:')) && tabsOf(sep, 'v:sec').includes('v:plan1') && sep.rings.every((r) => r.lines.every((l) => l.frames.every((f) => !sep.frames[f].tabs.some((i) => i.startsWith('v:'))))) && M.isOpen(sep, 'browser'), 'an old layout that mixed them is separated: views to the views area, panels to their docks');

// 1. open a panel at its default spot; opening it again only activates it
L = open(L, 'settings');
ok(sides(L) === 'right,left', 'Settings opens in a new right dock, next to the views area');
ok(open(L, 'settings').rings.length === 2, 'opening an open panel does not move it');
L = M.closeItem(L, 'settings');
ok(sides(L) === 'left' && !M.isOpen(L, 'settings'), 'closing the last tab removes its frame and its dock');

// 2. a frame dropped on another frame's centre merges as tabs
L = open(L, 'settings');
L = M.move(L, ['properties'], 'properties', { type: 'tab', fid: M.frameOf(L, 'settings') });
ok(tabsOf(L, 'settings').join() === 'settings,properties' && L.frames[M.frameOf(L, 'settings')].active === 'properties', 'Properties becomes the active tab beside Settings');
L = M.move(L, ['browser'], 'browser', { type: 'tab', fid: M.frameOf(L, 'settings') });
ok(sides(L) === 'right', 'the left dock is gone once its last frame leaves');

// 3. a tab pulled out to the left, then another panel split below it: two rows that resize
L = M.move(L, ['browser'], 'browser', { type: 'dock', side: 'left' });
ok(sides(L) === 'left,right' && tabsOf(L, 'settings').length === 2, 'one tab leaves its frame for a new left dock');
L = open(L, 'categories');
ok(L.rings[0].lines.length === 2, 'Categories opens below the browser: two rows');
const lf = L.rings[0];
const R = M.measure(L, 1400, 900);
const h = R.handles.find((x) => x.type === 'line' && x.cid === lf.id);
const L2 = M.resizeSplit(L, lf.id, h, 200, R.boxes.get(lf.id).h);
ok(L2.rings[0].lines[0].size > L2.rings[0].lines[1].size, 'dragging the row boundary down grows the top row');
const L3 = M.resizeSplit(L, lf.id, h, 5000, R.boxes.get(lf.id).h);
const H3 = M.measure(L3, 1400, 900).frames.get(M.frameOf(L3, 'categories')).h;
ok(Math.abs(H3 - M.LIMITS.row) < 1, `the shrinking row stops at its minimum (${H3.toFixed(0)}px)`);

// splitting side by side widens the dock
L = M.move(L, ['settings'], 'settings', { type: 'split', fid: M.frameOf(L, 'browser'), dir: 'right' });
ok(L.rings[0].lines[0].frames.length === 2 && L.rings[0].size >= 2 * M.CELL, `frames side by side widen the dock to ${L.rings[0].size}px`);
ok(L.rings[0].lines[0].sizes.every((s) => s === 1), 'a dock whose frames changed goes back to equal splits');

// 4. thrown at an edge: dock to that side
L = M.move(L, ['settings'], 'settings', { type: 'dock', side: 'right' });
ok(sides(L) === 'left,right' && L.rings[1].lines.length === 2, `Settings joins the right dock across the views area rather than doubling it (${sides(L)})`);

// 5. bottom full width, then a panel docked left at full height cuts the bottom dock short
L = M.clone(start);
L = open(L, 'types');
ok(sides(L) === 'left,bottom', 'Types opens in a full-width bottom dock (outermost)');
let G = M.measure(L, 1400, 900);
ok(G.rings[1].rect.w === 1400 && G.rings[0].rect.h === 900 - G.rings[1].rect.h, 'the bottom dock spans the full width; the left dock stops above it');
ok(M.outerTargets(L).includes('left') && M.outerTargets(L).includes('right'), 'full-height targets show once a bottom dock exists');
ok(!M.outerTargets(start).includes('left') && M.outerTargets(start).includes('bottom'), 'with only a left dock, full height is hidden (it would equal Left) and full width shows');
L = M.move(L, ['properties'], 'properties', { type: 'dock', side: 'left', full: true });
ok(sides(L) === 'left,bottom,left', `Properties docks left at full height (${sides(L)})`);
G = M.measure(L, 1400, 900);
ok(G.rings[2].rect.h === 900 && G.rings[1].rect.x === G.rings[2].rect.w, 'the bottom dock now stops at the full-height dock');
// never two docks on one side next to each other
L = M.move(L, ['browser'], 'browser', { type: 'dock', side: 'left', full: true });
ok(sides(L) === 'bottom,left', `docking left again joins the neighbouring left dock (${sides(L)})`);

// 6. dropped in the middle: floating, then moved, resized, docked from the menu
L = M.clone(start);
L = M.move(L, ['browser'], 'browser', { type: 'float', x: 200, y: 120 });
const fl = L.floats[0];
ok(fl && fl.w === M.FLOAT.w && fl.h === M.FLOAT.h, 'it floats at 320 x 380');
L = M.resizeBox(L, 'floats', fl.id, { x: 300, y: 40, w: 500, h: 420 });
G = M.measure(L, 1400, 900);
ok(G.boxes.get(fl.id).w === 500, 'a floating window keeps its new size');
L = M.resizeBox(L, 'floats', fl.id, { x: 5000, y: 5000 });
G = M.measure(L, 1400, 900);
const fb = G.boxes.get(fl.id);
ok(fb.x + fb.w <= G.model.x + G.model.w + 0.5 && fb.y + fb.h <= G.model.y + G.model.h + 0.5, 'a floating window stays inside the views area');
L = M.move(L, ['tree'], 'tree', { type: 'split', fid: M.frameOf(L, 'browser'), dir: 'right' });
ok(L.floats[0].w >= 2 * M.FLOAT.col, 'a floating window grows 320px per column');
L = M.move(L, M.frameOf(L, 'browser') && L.frames[M.frameOf(L, 'browser')].tabs, 'browser', { type: 'dock', side: 'left' });
ok(L.rings[0].lines.some((ln) => ln.frames.includes(M.frameOf(L, 'browser'))), 'Dock left from the menu puts it back in the left dock');

// 7. pop out and dock back to the same dock, neighbour and side
L = M.clone(start);
const pf = M.frameOf(L, 'browser');
L = M.popOut(L, pf, { x: 900, y: 60, w: 380, h: 480 }, 'page');
ok(L.pops.length === 1 && L.rings[0].lines.length === 1, 'the browser leaves its dock for a pop-out');
L = M.dockBack(L, L.pops[0].id, (item) => SPOTS[item]);
ok(L.pops.length === 0 && L.rings[0].lines.length === 2 && L.rings[0].lines[1].frames[0] === pf, 'Dock back returns it below Properties');
L = M.popOut(L, M.frameOf(L, 'properties'), { x: 0, y: 0, w: 380, h: 480 });
L = M.dockBack(L, L.pops[0].id, (item) => SPOTS[item]);
ok(L.rings[0].lines[0].frames[0] === M.frameOf(L, 'properties'), 'and Properties goes back above the browser');
// a float origin comes back at its old place and size
L = M.move(L, ['browser'], 'browser', { type: 'float', x: 120, y: 80 });
L = M.popOut(L, M.frameOf(L, 'browser'), { x: 0, y: 0, w: 380, h: 480 });
L = M.dockBack(L, L.pops[0].id, (item) => SPOTS[item]);
ok(L.floats.length === 1 && L.floats[0].x === 120 && L.floats[0].y === 80, 'a floating origin restores its position and size');
// the old dock is gone: the default spot
L = M.clone(start);
L = M.popOut(L, M.frameOf(L, 'properties'), { x: 0, y: 0, w: 380, h: 480 });
L = M.popOut(L, M.frameOf(L, 'browser'), { x: 0, y: 0, w: 380, h: 480 });
L = M.dockBack(L, L.pops[1].id, (item) => SPOTS[item]);
ok(sides(L) === 'left', 'with its dock gone, a pop-out docks back at the default spot');
// a view pops out of the views area and returns to it
L = M.clone(start);
L = open(L, 'v:3d');
L = M.move(L, ['v:3d'], 'v:3d', { type: 'split', fid: M.frameOf(L, 'v:plan1'), dir: 'right' });
ok(L.doc.lines[0].frames.length === 2, 'plan and 3D sit side by side in the views area');
L = M.popOut(L, M.frameOf(L, 'v:3d'), { x: 0, y: 0, w: 380, h: 480 }, 'window');
L = M.dockBack(L, L.pops[0].id, () => ({ doc: true }));
ok(L.doc.lines[0].frames.length === 2 && L.doc.lines[0].frames[1] === M.frameOf(L, 'v:3d'), 'the 3D view docks back to the right of the plan');

// one tab of several pops out and docks back as a tab of its frame
L = open(L, 'v:sec');
const before = M.frameOf(L, 'v:sec');
L = M.popOut(L, before, { x: 0, y: 0, w: 640, h: 480 }, 'window', ['v:sec']);
ok(L.pops.length === 1 && M.frameOf(L, 'v:sec') !== before && L.frames[before].tabs.length >= 1, 'one tab pops out on its own');
L = M.dockBack(L, L.pops[0].id, () => ({ doc: true }));
ok(M.frameOf(L, 'v:sec') === before && L.frames[before].active === 'v:sec', 'and docks back into the frame it came from');
// Tile Views and Tab Views
const tiled = M.arrangeDoc(L, 2);
ok(tiled.doc.lines.length === 2 && tiled.doc.lines[0].frames.length === 2 && Object.keys(tiled.frames).length === Object.keys(L.frames).length + 1, `Tile Views puts each view in its own frame (${tiled.doc.lines.map((l) => l.frames.length).join('+')})`);
const tabbed = M.arrangeDoc(tiled);
ok(tabbed.doc.lines.length === 1 && L.frames[M.frameOf(tabbed, 'v:3d')] === undefined && tabbed.frames[M.frameOf(tabbed, 'v:3d')].tabs.length === 3, 'Tab Views puts them back in one frame');

// 8. maximise and restore
const mf = M.frameOf(L, 'v:3d');
L = M.maximize(L, mf);
ok(L.max === mf, 'maximise remembers the frame');
ok(M.maximize(L, mf).max === null, 'and restore clears it');
ok(M.closeItem(L, 'v:3d').max === null, 'closing a maximised frame clears it');

// 9 / tabs: closing the active tab activates the next; reordering
L = M.clone(start);
for (const i of ['v:a', 'v:b', 'v:c']) L = open(L, i);
const df = M.frameOf(L, 'v:plan1');
ok(L.frames[df].tabs.length === 4, 'views open as tabs in the focused frame');
L = M.activate(L, 'v:a');
L = M.closeItem(L, 'v:a');
ok(L.frames[df].active === 'v:b', 'closing the active tab makes the next one active');
L = M.activate(L, 'v:c');
L = M.closeItem(L, 'v:c');
ok(L.frames[df].active === 'v:b', 'closing the last tab makes the one before it active');
L = M.reorder(L, 'v:b', 0);
ok(L.frames[df].tabs[0] === 'v:b', 'a tab moves along its strip');
ok(M.move(L, ['v:b'], 'v:b', { type: 'tab', fid: df }) === null, 'dropping a tab on its own frame does nothing');
ok(M.move(L, L.frames[df].tabs, 'v:b', { type: 'split', fid: df, dir: 'left' }) === null, 'dropping a whole frame on itself does nothing');
const own = M.move(L, ['v:b'], 'v:b', { type: 'split', fid: df, dir: 'right' });
ok(own && own.doc.lines[0].frames.length === 2, 'one tab can split its own frame');

// geometry: the views area keeps its minimum; phones get sheets
L = M.clone(start);
L = M.resizeRing(L, L.rings[0].id, 5000);
ok(L.rings[0].size === M.LIMITS.side[1], 'a side dock stops at 760px');
G = M.measure(L, 700, 600);
ok(G.model.w >= M.LIMITS.model - 0.5, `the views area keeps ${M.LIMITS.model}px however wide the docks are`);
G = M.measure(L, 390, 700);
ok(G.mobile && G.model.w === 390 && G.rings[0].rect.w <= 390 * 0.86 + 0.5, 'below 640px the docks lie over the views area as sheets');
const Lp = M.move(L, ['browser'], 'browser', { type: 'dock', side: 'bottom' });
const Gp = M.measure(Lp, 390, 700);
const bot = Gp.rings[Lp.rings.findIndex((r) => r.side === 'bottom')].rect;
ok(bot.w === 390 && bot.h <= 700 * 0.55 + 0.5, `on phones a bottom sheet spans the width even inside a side dock (${Math.round(bot.w)} x ${Math.round(bot.h)})`);

// saving: a broken or old layout falls back
ok(M.restore(JSON.parse(JSON.stringify(start)), () => true) !== null, 'a saved layout restores');
ok(M.restore({ v: 1 }, () => true) === null && M.restore('junk', () => true) === null && M.restore({ v: 2, frames: 3 }, () => true) === null, 'an old or broken one is refused');
const pruned = M.restore(start, (i) => i !== 'v:plan1');
ok(pruned.doc.lines.length === 0 && pruned.focus === null, 'items that no longer exist are dropped with their frames');
const dup = M.clone(start);
dup.frames.f99 = { tabs: ['properties'], active: 'properties' };
dup.doc.lines.push({ size: 1, frames: ['f99'], sizes: [1] });
const fixed = M.restore(dup, () => true);
ok(Object.values(fixed.frames).filter((f) => f.tabs.includes('properties')).length === 1, 'an item listed twice keeps its first place');

// six rings at most
L = M.blank();
const order = ['left', 'top', 'right', 'bottom', 'left', 'top', 'right', 'bottom'];
order.forEach((s, i) => { L = M.move(L, [`p${i}`], `p${i}`, { type: 'dock', side: s, full: true }); });
ok(L.rings.length === M.MAX_RINGS && M.openItems(L).size === order.length, 'at most six docks deep; later ones join a dock on the same side');

// two views stacked beside one that keeps its full height, reached either way round
{
  const W = 1200, H = 800;
  const near = (a, b) => Math.abs(a - b) < 0.5;
  let V = M.blank();
  for (const i of ['v:a', 'v:c']) V = open(V, i);
  V = M.move(V, ['v:c'], 'v:c', { type: 'split', fid: M.frameOf(V, 'v:a'), dir: 'right' });
  V = open(V, 'v:b');
  // B below A, of A and C side by side: the views area turns to columns
  let S = M.move(V, ['v:b'], 'v:b', { type: 'split', fid: M.frameOf(V, 'v:a'), dir: 'bottom' });
  let g = M.measure(S, W, H, false);
  const r = (it) => g.frames.get(M.frameOf(S, it));
  ok(S.doc.axis === 'cols' && S.doc.lines.length === 2 && S.doc.lines[0].frames.length === 2, 'B below A, with A and C side by side: the views area turns to columns');
  ok(near(r('v:a').x, r('v:b').x) && r('v:b').y > r('v:a').y && near(r('v:c').h, H) && near(r('v:a').h + r('v:b').h, H) && r('v:c').x > r('v:a').x, 'A over B on the left, C full height on the right');
  ok(g.handles.some((h) => h.type === 'line' && h.axis === 'x') && g.handles.some((h) => h.type === 'cell' && h.axis === 'y'), 'with a handle between the columns and one between A and B');
  S = M.move(V, ['v:b'], 'v:b', { type: 'split', fid: M.frameOf(V, 'v:c'), dir: 'top' });
  g = M.measure(S, W, H, false);
  ok(near(r('v:a').h, H) && r('v:b').y < r('v:c').y && near(r('v:b').x, r('v:c').x), 'the same on the right: B above C, A full height');
  S = M.move(S, ['v:b'], 'v:b', { type: 'split', fid: M.frameOf(S, 'v:a'), dir: 'top' });
  ok(S && S.doc.axis === 'cols' && S.doc.lines[0].frames.length === 2 && S.doc.lines[1].frames.length === 1, 'and the columns stay columns as views move between them');
  // the other way round: A over B first, then C down the whole right side of the views area
  let T = M.blank();
  for (const i of ['v:a', 'v:b']) T = open(T, i);
  T = M.move(T, ['v:b'], 'v:b', { type: 'split', fid: M.frameOf(T, 'v:a'), dir: 'bottom' });
  T = open(T, 'v:c');
  T = M.move(T, ['v:c'], 'v:c', { type: 'tab', fid: M.frameOf(T, 'v:a') }) || T;
  ok(['top', 'bottom', 'left', 'right'].every((s) => M.canEdge(M.cleanup(M.removeItems(M.clone(T), ['v:c'])).doc, s)), 'with A over B, a view can go along any side of the views area');
  const E = M.move(T, ['v:c'], 'v:c', { type: 'edge', side: 'right' });
  g = M.measure(E, W, H, false);
  const e = (it) => g.frames.get(M.frameOf(E, it));
  ok(E.doc.axis === 'cols' && near(e('v:c').h, H) && e('v:c').x > e('v:a').x && near(e('v:a').x, e('v:b').x) && e('v:b').y > e('v:a').y, 'Right of all views: C full height on the right of A over B');
  const top = M.move(E, ['v:c'], 'v:c', { type: 'edge', side: 'left' });
  g = M.measure(top, W, H, false);
  ok(near(g.frames.get(M.frameOf(top, 'v:c')).x, 0) && near(g.frames.get(M.frameOf(top, 'v:c')).h, H), 'and Left of all views puts it down the left side');
  // what two levels cannot hold is not offered
  let G = M.blank();
  for (const i of ['v:a', 'v:c', 'v:b']) G = open(G, i);
  G = M.move(G, ['v:c'], 'v:c', { type: 'split', fid: M.frameOf(G, 'v:a'), dir: 'right' });
  G = M.move(G, ['v:b'], 'v:b', { type: 'split', fid: M.frameOf(G, 'v:a'), dir: 'bottom' }); // columns: [A over B] [C]
  G = open(G, 'v:d');
  ok(!M.canEdge(G.doc, 'bottom') && !M.canEdge(G.doc, 'top') && M.move(G, ['v:d'], 'v:d', { type: 'edge', side: 'bottom' }) === null, 'with A over B beside C, a view cannot go full width (it would need a third level): not offered');
  const rowsGrid = { id: 'doc', lines: [{ size: 1, frames: ['f1', 'f2'], sizes: [1, 1] }, { size: 1, frames: ['f3'], sizes: [1] }] };
  ok(!M.canEdge(rowsGrid, 'left') && !M.canEdge(rowsGrid, 'right') && M.canEdge(rowsGrid, 'top') && M.canEdge(rowsGrid, 'bottom'), 'two side by side over one: full width above or below, not full height beside');
  ok(M.move(V, ['properties'], 'properties', { type: 'edge', side: 'right' }) === null, 'only views go along the views area\'s edges (panels dock)');
  // kept when saved, in a pop-out, and Tile Views goes back to rows
  S = M.move(V, ['v:b'], 'v:b', { type: 'split', fid: M.frameOf(V, 'v:a'), dir: 'bottom' });
  ok(M.restore(JSON.parse(JSON.stringify(S)), () => true)?.doc.axis === 'cols', 'columns are kept when the layout is saved and restored');
  ok(M.arrangeDoc(S, 2).doc.axis === undefined, 'Tile Views puts the views back in rows');
  const pop = { id: 'p1', axis: 'cols', lines: [{ size: 1, frames: ['f1', 'f2'], sizes: [1, 1] }, { size: 1, frames: ['f3'], sizes: [1] }] };
  const pb = M.measureBox(pop, 600, 400);
  ok(near(pb.frames.get('f3').h, 400) && near(pb.frames.get('f1').h, 200), 'a pop-out keeps its columns');
}

// a frame's tabs that do not all fit: as many show as fit, the active one always, the rest fold into "+N"
{
  await import('./harness.mjs'); // the manager's imports need it
  const { tabsThatFit } = await import('../src/ui/layout/frameTabs.js');
  const w = [140, 120, 130, 110, 150, 120, 125, 135]; // eight view tabs
  ok(tabsThatFit(w, 0, 2000).length === 8, 'tabs: all show when they fit');
  const a = tabsThatFit(w, 0, 640);
  ok(a.join() === '0,1,2,3', `tabs: with room for some, as many show as fit (${a.length}, then +${8 - a.length}), not just the active one`);
  const b = tabsThatFit(w, 6, 640);
  ok(b.join() === '0,1,2,3,6' && b.reduce((s, i) => s + w[i], 0) <= 640, 'tabs: the active one always shows, with the first ones that fit beside it');
  ok(tabsThatFit(w, 3, 50).join() === '3', 'tabs: with no room, the active one alone');
  const css = (await import('node:fs')).readFileSync(new URL('../styles/layout.css', import.meta.url), 'utf8');
  ok(/\.lf-tab\.lf-off\s*\{\s*display:\s*none;?\s*\}/.test(css) && !/\.lf-narrow \.lf-tab:not\(\.on\)/.test(css), 'tabs: only the tabs that do not fit are folded away');
}

console.log(fails ? `\n${fails} FAILED` : '\nALL PASS');
process.exit(fails ? 1 : 0);
