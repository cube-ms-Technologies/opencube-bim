// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Leader grips and the drafting tools: Text with Leader, Add Leader, Keynote Tag, Free Keynote and
// Riser Numbers, with the commands that tidy leaders. Leader points step by 15 degrees about the
// point they swing around (Shift places them freely); snapping onto the drawing wins over the angle.
import * as G from '../../src/core/geom.js';
import { app, actions } from '../../src/plugin.js';
import { Tool, opt, draftsIn, draftingHint } from '../../src/plugin/tools.js';
import { tagContent, viewKinds } from '../../src/plugin/views.js';
import { CATS, hasPoint } from '../../src/plugin/model.js';
import { ARROWS, arrowOf, leaderPoint, noteLeaders, newNoteLeader, noteBeside, attachDepth, tagLeader, tagHalfSize, boxExit, segAngleDeg } from './leaders.js';
import { keynoteList, elementKeynote, KEYNOTE_SHOW } from './keynotes.js';
import { ACROSS, ALONG } from './riserNumbers.js';
import { shell } from '../../src/plugin/ui.js';
                                                              
                                                                                  
                                                                              
                                                                                  
                                                             

/** The view a selected element's grips are asked for in: its kind, and the view record it shows (src/tools/select.js). */
                                                                               

/** A keynote to add (KeynoteTool): where it goes, how it shows, its leaders, and its key (free) or its element (hostId). */
                     
              
                 
               
                
               
               
                
                                      
               
                  
                  
  

/** What the Riser Numbers tool remembers, and what addRiserNumbers is given. */
                                                                                                           

/** What the note tools (Text with Leader, the keynote tools) remember: size (paper mm), arrowhead, what a keynote shows, its leader, where its keynote comes from, and the free keynote's key. */
                                                                                                                 

                                   
                        
                                                          
                       
                                                               
                                   
   
 

const NOTE_CATS = new Set(['text', 'keynote']);
export const LEADER_CATS = new Set(['tag', 'text', 'keynote']);

/** View units per paper mm in a canvas view (plans and sections at their scale, sheets and legends 1). */
export function paperScale(v                                                   ) {
  const view = v?.view;
  if (!view) return 100;
  if (view.kind === 'legend' || viewKinds.get(view.kind)?.holds) return 1; // (paper: a legend, a sheet)
  if (view.kind === 'drafting') return view.scale || 10;
  return view.scale || 100;
}

const angleHint = 'Leader points step by 15 degrees; hold Shift to place them freely.';
// the leader's angle, written beside the point being placed
const showAngle = (g            , a                              , b                              ) => { if (a && b && G.dist(a, b) > 1e-6) g.text?.(b, `  ${segAngleDeg(a, b)}°`, { align: 'left', px: 11, bg: 'rgba(255,255,255,0.9)' }); };

/**
 * A grip that places a leader point swinging about `ref`. The last pointer event carries Shift and
 * the snap, so the angle steps while dragging; `preview(g, q)` draws it and `commit(q)` stores it.
 */
function leaderGrip(id        , p           , ref           , preview                                       , commit                        , extra         = {})       {
  let ev                      = null;
  const at = (cur           ) => leaderPoint(ref, ev || { p: cur, raw: cur });
  return {
    id, p, ...extra,
    drag: (_cur, e) => { ev = e || null; },
    overlay: (g, cur) => { if (!cur) return; const q = at(cur); preview(g, q); showAngle(g, ref, q); },
    drop: (cur) => commit(at(cur)),
  };
}

// ---------------------------------------------------------------- grips
/** The tag's head and leader in view coordinates, or null. */
function tagParts(el               , v          ) {
  const c                    = tagContent(app.doc, app.regen, el);
  if (!c) return null;
  const head = G.add(c.anchor, el.off || [0, 0]);
  const half = tagHalfSize(c, 2.2 * paperScale(v));
  return { c, head, half, L: tagLeader(el, c.anchor, head, half) };
}

/**
 * Grips of a selected tag (its arrow end and elbow; its head has its own grip), text note or
 * keynote (the note itself, and each leader's arrow end and elbow).
 */
export function noteGrips(el               , v          ) {
  const out         = [];
  const id = el.id;
  if (el.cat === 'tag') {
    if (v.kind !== 'plan' || !el.leader) return out;
    const T = tagParts(el, v);
    if (!T?.L) return out;
    const { L, head, c, half } = T;
    // a straight leader points at the tag's centre (it leaves the tag's box on that line), so the
    // arrow end swings about the centre; with an elbow, about the elbow
    const from = L.elbow || head;
    out.push(leaderGrip(id, L.end, from,
      (g, q) => g.pl(L.elbow ? [q, L.elbow, L.attach] : [q, boxExit(head, half, q)], false, { w: 2 }),
      (q) => {
        const back = G.dist(q, c.anchor) < paperScale(v) * 1.5; // dropped back on the element: attached again
        app.doc.run(back ? 'Re-attach Arrow' : 'Move Arrow End', () => app.doc.setEl(id, back ? { freeEnd: undefined, end: undefined } : { freeEnd: true, end: q }));
      },
      { shape: 'tri', dir: G.norm(G.sub(L.end, from)), hint: `Drag the arrow end: it then stays where you leave it (Arrow Follows Element brings it back). ${angleHint}` }));
    out.push(leaderGrip(id, L.elbow || G.mid(L.end, L.attach), L.end,
      (g, q) => g.pl([L.end, q, L.attach], false, { w: 2 }),
      (q) => app.doc.run('Move Elbow', () => app.doc.setEl(id, { elbow: G.sub(q, head) })),
      { hint: `Drag the elbow. ${angleHint}` }));
    return out;
  }
  if (!NOTE_CATS.has(el.cat) || !hasPoint(el)) return out;
  const scale = paperScale(v);
  out.push({
    id, p: el.p, drag: () => {}, hint: el.leaders?.length ? 'Drag the note: its arrows stay where they point.' : undefined,
    overlay: (g, cur) => { if (cur) g.circle(cur, 0, { px: 5 }); },
    drop: (cur) => {
      const d = G.sub(cur, el.p);
      if (G.len(d) < 1e-6) return;
      const leaders = el.leaders?.map((l              ) => ({
        ...l, ...(l.end ? { end: G.sub(l.end, d) } : {}), ...(l.elbow ? { elbow: G.sub(l.elbow, d) } : {}),
      }));
      app.doc.run(el.cat === 'keynote' ? 'Move Keynote' : 'Move Text', () => app.doc.setEl(id, { p: cur, ...(leaders ? { leaders } : {}) }));
    },
  });
  for (const L of noteLeaders(app.doc, el, scale)) {
    const set = (patch              , name        ) => app.doc.run(name, () => {
      const leaders = app.doc.el(id)?.leaders;
      if (leaders) app.doc.setEl(id, { leaders: leaders.map((l              , j        ) => (j === L.i ? { ...l, ...patch } : l)) });
    });
    const from = L.elbow || L.attach;
    out.push(leaderGrip(id, L.end, from,
      (g, q) => g.pl(L.elbow ? [q, L.elbow, L.attach] : [q, L.attach], false, { w: 2 }),
      (q) => set({ end: G.sub(q, el.p) }, 'Move Arrow End'),
      { shape: 'tri', dir: G.norm(G.sub(L.end, from)), hint: `Drag the arrow end. ${angleHint}` }));
    out.push(leaderGrip(id, L.elbow || G.mid(L.end, L.attach), L.end,
      (g, q) => g.pl([L.end, q, L.attach], false, { w: 2 }),
      (q) => set({ elbow: G.sub(q, el.p) }, 'Move Elbow'),
      { hint: `Drag the elbow. ${angleHint}` }));
  }
  return out;
}

// ---------------------------------------------------------------- commands on the selection
const selNotes = (cats = LEADER_CATS) => [...(app.selection || [])].map((id) => app.doc.el(id)).filter((e) => e && cats.has(e.cat))                   ;

/** Add Leader: a tag gets its leader back; a text note or keynote gets one more, pointing where you click. */
export function addLeader() {
  const els = selNotes();
  if (!els.length) { shell().toast('Select a tag, text note or keynote first.', 'warn'); return; }
  const tags = els.filter((e) => e.cat === 'tag' && !e.leader);
  if (tags.length) actions.run('annotate.addTagLeaders', { tags: tags.map((t) => t.id) });
  const note = els.find((e) => NOTE_CATS.has(e.cat));
  if (note) shell().setTool(new AddLeaderTool(note.id));
}

export function removeLeaders() {
  const els = selNotes();
  if (!els.length) { shell().toast('Select a tag, text note or keynote first.', 'warn'); return; }
  actions.run('annotate.removeLeaders', { notes: els.map((e) => e.id) });
}

export function straightenLeaders() {
  const els = selNotes();
  if (!els.length) { shell().toast('Select a tag, text note or keynote first.', 'warn'); return; }
  actions.run('annotate.straightenLeaders', { notes: els.map((e) => e.id) });
}

export function reattachLeaders() {
  const tags = selNotes(new Set(['tag'])).filter((t) => t.freeEnd);
  if (!tags.length) { shell().toast('Select a tag whose arrow was dragged off its element.', 'warn'); return; }
  actions.run('annotate.reattachArrows', { tags: tags.map((t) => t.id) });
}

// ---------------------------------------------------------------- tools
const memory = () => { app.toolMemory ||= {}; app.toolMemory.notes ||= { size: 2.5, arrow: 'arrow', show: 'key', leader: true, source: 'auto' }; return app.toolMemory.notes; };

/** Adds leaders to one text note or keynote: each click puts an arrow there. */
export class AddLeaderTool extends Tool {
  /** The leader the pointer would add: the note, its elbow and arrow end, and the leader as stored. */
                                                                                               
  /** The note's id. */
                     
  constructor(id        ) { super(); this.name = 'addLeader'; this.label = 'Add Leader'; this.id = id; }
  start() {
    if (!app.doc.el(this.id)) { this.exit(); return; }
    this.setPrompt(`Click where the new leader points (Esc when done). ${angleHint}`);
  }
  snapOpts() { return { noAngle: true }; }
  plan(e              , v                ) {
    const el                            = app.doc.el(this.id);
    if (!el || !hasPoint(el)) return null;
    const scale = paperScale(v);
    const raw = e.raw || e.p;
    const first = newNoteLeader(app.doc, el, raw, scale);
    const elbow = G.add(el.p, first.elbow);
    const end = leaderPoint(elbow, e);
    return { el, elbow, end, leader: newNoteLeader(app.doc, el, end, scale) };
  }
  onMove(e              , v                ) { this.cur = this.plan(e, v); this.redraw(); }
  onDown(e              , v                ) {
    const P = this.plan(e, v);
    if (!P) return;
    app.doc.run('Add Leader', () => app.doc.setEl(this.id, { leaders: [...(P.el.leaders || []), P.leader] }));
    shell().setSelection?.([this.id]);
  }
  drawOverlay(g            ) { const c = this.cur; if (c) { g.line(c.end, c.elbow, { w: 1.5, dash: [4, 3] }); showAngle(g, c.elbow, c.end); } }
}

/**
 * A note with a leader: click the arrow end, then the elbow (the text goes a shoulder's length past
 * it), then type. Text with Leader makes a text note; the keynote tools make keynotes.
 */
/** What each note tool brings: what it is called in prompts, the class of note it makes, its first prompt, and how it places the note. */
         class LeaderNoteTool extends Tool {
  /** What the prompts call the note. */
                       
  /** The class of the note it makes. */
                          
                                 
  /** Makes the note: with its leader from end through elbow, or (both null) at the click alone. */
                                                                                                              
  /** The point the pointer would place next. */
                                
  /** The arrow end, once clicked. */
                                
  constructor() { super(); this.end = null; this.cur = null; }
  get m() { return memory(); }
  snapOpts() { return { noAngle: true }; }
  okView(v                       ) {
    if (draftsIn(v?.kind) || draftsIn(v?.view?.kind)) return true;
    shell().toast(draftingHint(), 'warn');
    return false;
  }
  start() { if (!this.okView(this.view)) { this.exit(); return; } this.setPrompt(this.firstPrompt()); }
  escape() { if (this.end) { this.end = null; this.setPrompt(this.firstPrompt()); this.redraw(); return true; } return false; }
  leaderOn() { return true; }
                                                   
  onMove(e              ) { this.cur = this.end ? leaderPoint(this.end, e) : e.p; this.redraw(); }
  // first click: the arrow end (and, for keynote tags, the element); second: the elbow
  onDown(e              , v                ) {
    if (!this.okView(v)) return;
    if (!this.end) {
      if (!this.pickFirst(e, v)) return;
      if (!this.leaderOn()) { this.place(v, e, null, null); return; }
      this.end = e.p;
      this.setPrompt(`Click the elbow: the ${this.noun} goes beside it. ${angleHint}`);
      return;
    }
    const elbow = leaderPoint(this.end, e);
    const end = this.end;
    this.end = null;
    this.place(v, e, end, elbow);
    this.setPrompt(this.firstPrompt());
  }
                                                         
  pickFirst() { return true; }
  drawOverlay(g            ) { if (this.end && this.cur) { g.line(this.end, this.cur, { w: 1.5, dash: [4, 3] }); showAngle(g, this.end, this.cur); } }
  /** Where the note goes and its leader, as stored. */
  layout(v                , at           , end                  , elbow                  )                                                                       {
    const size = this.m.size * paperScale(v);
    if (!end || !elbow) return { p: at, align: 'left', leaders: undefined };
    const b = noteBeside(end, elbow, size, size * attachDepth(this.noteCat));
    return { p: b.p, align: b.align, leaders: [{ end: G.sub(end, b.p), elbow: G.sub(elbow, b.p) }] };
  }
  sharedOptions() {
    const m = this.m;
    return [
      opt.num('Size (paper mm):', m.size, (x        ) => { if (x > 0.5) m.size = x; }),
      opt.select('Arrowhead:', m.arrow, ARROWS, (x        ) => { m.arrow = x; }),
    ];
  }
}

export class TextLeaderTool extends LeaderNoteTool {
                          
                       
  constructor() { super(); this.name = 'textLeader'; this.label = 'Text with Leader'; this.noun = 'text'; this.noteCat = 'text'; }
  firstPrompt() { return 'Click where the arrow points, then the elbow, then type the text.'; }
  options() { return this.sharedOptions(); }
  place(v                , e              , end                  , elbow                  ) {
    const L = this.layout(v, e.p, end, elbow);
    shell().inlineEdit(e.sx, e.sy, '', (txt        ) => {
      if (!txt) return;
      app.doc.run('Text with Leader', () => app.doc.addEl({ cat: 'text', viewId: v.id, p: L.p, align: L.align, text: txt, size: this.m.size, leaders: L.leaders, arrow: this.m.arrow }));
    }, { multiline: true });
  }
}

const isModel = (cat        ) => CATS[cat]?.group === 'model' || cat === 'inplace';

/** Keynote Tag (mode 'element': click an element, it shows that element's keynote) and Free Keynote (a key picked from the list). */
export class KeynoteTool extends LeaderNoteTool {
                                
  /** 'element' (Keynote Tag) or 'free' (Free Keynote). */
                       
                          
                       
  /** The element a Keynote Tag is placed on, once clicked. */
                                
  constructor(mode = 'element') {
    super();
    this.mode = mode;
    this.name = mode === 'free' ? 'freeKeynote' : 'keynoteTag';
    this.label = mode === 'free' ? 'Free Keynote' : 'Keynote Tag';
    this.noun = 'keynote';
    this.noteCat = 'keynote';
    this.target = null;
    if (mode === 'free' && !this.m.key) this.m.key = keynoteList(app.doc)[0]?.key || '';
  }
  start() {
    if (this.mode === 'free' && !keynoteList(app.doc).length) {
      shell().toast('The Keynote List is empty: add keynotes first (Drafting > Keynotes > Keynote List).', 'warn');
      app.commands.run('keynoteList');
      this.exit();
      return;
    }
    super.start();
  }
  firstPrompt() {
    if (this.mode === 'free') return this.leaderOn() ? 'Click where the arrow points, then the elbow.' : 'Click where the keynote goes.';
    return this.leaderOn() ? 'Click an element (where the arrow points), then the elbow.' : 'Click an element to place its keynote there.';
  }
  leaderOn() { return this.m.leader !== false; }
  wantsSnap() { return this.mode === 'free' || !!this.end; }
  options() {
    const m = this.m;
    const out               = [];
    if (this.mode === 'free') {
      const keys = keynoteList(app.doc).map((k)                   => [k.key, `${k.key}  ${k.text || ''}`.trim()]);
      out.push(opt.select('Keynote:', m.key ?? '', keys, (x        ) => { m.key = x; }), opt.button('Keynote List...', () => app.commands.run('keynoteList')));
    } else {
      out.push(opt.select('Keynote of:', m.source || 'auto', [['auto', 'Element (else its type or material)'], ['material', 'Material']], (x        ) => { m.source = x; }));
    }
    out.push(opt.select('Show:', m.show || 'key', KEYNOTE_SHOW, (x        ) => { m.show = x; }),
      opt.check('Leader', m.leader !== false, (x         ) => { m.leader = x; this.end = null; this.setPrompt(this.firstPrompt()); }),
      ...this.sharedOptions());
    return out;
  }
  onMove(e              , v                ) {
    super.onMove(e, v);
    if (this.mode === 'element' && !this.end) v.hover = this.hit(e, v)?.id || null;
  }
  hit(e              , v                ) { return v.hitTest?.(e.sx, e.sy, { filter: (it) => isModel(it.cat) })?.[0] || null; }
  pickFirst(e              , v                ) {
    if (this.mode === 'free') return true;
    const h = this.hit(e, v);
    if (!h) { shell().toast('Click an element: a wall, slab, door, stair...', 'warn'); return false; }
    this.target = h.id;
    const k = elementKeynote(app.doc, app.doc.el(h.id), this.m.source || 'auto');
    if (!k.key) shell().toast('That element has no keynote yet: the tag shows ? until it gets one (Properties > Keynote, its Type Settings, or its material).', 'info');
    return true;
  }
  place(v                , e              , end                  , elbow                  ) {
    const m = this.m;
    const L = this.layout(v, e.p, end, elbow);
    const el               = { cat: 'keynote', viewId: v.id, p: L.p, align: L.align, show: m.show || 'key', size: m.size, arrow: m.arrow, leaders: L.leaders };
    if (this.mode === 'free') el.key = m.key;
    else { el.hostId = this.target ?? undefined; if (m.source === 'material') el.source = 'material'; }
    const id = app.doc.run(this.label, () => app.doc.addEl(el).id);
    this.target = null;
    return id;
  }
}

/** Riser Numbers: click a stair in a plan or section to number its risers there. */
export class RiserNumberTool extends Tool {
  constructor() { super(); this.name = 'riserNumber'; this.label = 'Riser Numbers'; this.cursor = 'pointer'; }
  get m() { app.toolMemory ||= {}; app.toolMemory.risers ||= { start: 1, reverse: false, size: 2, across: 'center', along: 'middle' }; return app.toolMemory.risers; }
  wantsSnap() { return false; }
  start() {
    if (!['plan', 'section'].includes(this.view?.kind          )) { shell().toast('Open a plan or section to number risers.', 'warn'); this.exit(); return; }
    this.setPrompt('Click a stair to number its risers.');
  }
  options() {
    const m = this.m;
    return [
      opt.num('First number:', m.start, (x        ) => { if (Number.isFinite(x)) m.start = Math.round(x); }),
      opt.check('Count from the top', m.reverse, (x         ) => { m.reverse = x; }),
      opt.num('Size (paper mm):', m.size, (x        ) => { if (x > 0.5) m.size = x; }),
      opt.select('Across:', m.across, ACROSS, (x        ) => { m.across = x; }),
      opt.select('On the tread:', m.along, ALONG, (x        ) => { m.along = x; }),
    ];
  }
  hit(e              , v                ) { return v.hitTest?.(e.sx, e.sy, { filter: (it) => it.cat === 'stair' })?.[0] || null; }
  onMove(e              , v                ) { v.hover = this.hit(e, v)?.id || null; }
  onDown(e              , v                ) {
    const h = this.hit(e, v);
    if (!h) { shell().toast('Click a stair.', 'warn'); return; }
    if (!v.view) return;
    const id = addRiserNumbers(v.view, h.id, this.m);
    if (id) shell().setSelection?.([id]);
  }
}

/** Numbers a stair's risers in a view; returns the annotation's id (an existing one when the stair is numbered there already). */
export function addRiserNumbers(view            , stairId        , m              = {}) {
  const doc = app.doc;
  const have = [...doc.elements()].find((e) => e.cat === 'riserNum' && e.viewId === view.id && e.hostId === stairId);
  if (have) { app.ui?.toast?.('That stair is numbered in this view already: change it in Properties.', 'info'); return have.id; }
  return doc.run('Riser Numbers', () => {
    return doc.addEl({ cat: 'riserNum', viewId: view.id, hostId: stairId, start: m.start ?? 1, reverse: m.reverse || undefined, size: m.size || 2, across: m.across || 'center', along: m.along || 'middle' }).id;
  });
}

/** Riser Numbers command: numbers the selected stairs in this view, or starts the tool. */
export function riserNumbersCommand() {
  const v = shell().activeView;
  const stairs = [...(app.selection || [])].filter((id) => app.doc.el(id)?.cat === 'stair');
  const viewId = v?.view?.id;
  if (stairs.length && viewId && ['plan', 'section'].includes(v?.kind          )) {
    // (the action annotate.riserNumbers: ./actions.js)
    const m              = app.toolMemory?.risers || {};
    const opts = Object.fromEntries((['start', 'reverse', 'size', 'across', 'along']         ).filter((k) => m[k] != null).map((k) => [k, m[k]]));
    actions.run('annotate.riserNumbers', { view: viewId, stairs, ...opts }).then(({ ids, existing }) => {
      if (existing.length) shell().toast('That stair is numbered in this view already: change it in Properties.', 'info');
      const last = ids.at(-1) || existing.at(-1);
      if (last) shell().setSelection([last]);
    });
    return;
  }
  shell().setTool(new RiserNumberTool());
}

export { arrowOf };
