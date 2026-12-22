// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Beam Layout (Structure > Elements > Beam Layout, BY): sketch the boundary (lines, a rectangle, a
// polygon, Pick Walls, Pick Lines, or Pick Slab for a slab's outline), choose the edge the beams run
// along (Beam Direction; the first line drawn until then), the spacing rule, the beam type and the
// height in Tool Options, then Finish. The beams show in 3D while sketching. Edit Outline on a layout
// brings its sketch back. After placing, the layout's Properties (or a beam of it) change its Spacing
// Rule, Spacing, Number of Beams, Justification and Beam Type. The layout and its beams:
// ./beamLayout.js.
import * as G from '../../src/core/geom.js';
import { app, actions } from '../../src/plugin.js';
import { opt, SketchTool } from '../../src/plugin/tools.js';
import { fmtLen } from '../../src/core/units.js';
import { SPACING_RULES, JUSTIFICATIONS, LAYOUT_USAGES, layoutBeams, newLayout, syncLayoutBeams, layoutFrame, layoutMembers, justified } from './beamLayout.js';
import { shell } from '../../src/plugin/ui.js';
                                                        
                                                                  
                                                                      
                                                                  
                                                                                                             
import { hasEnds } from '../../src/plugin/model.js';

                                   
                        
                                                           
                                                       
   
 

/** The settings Tool Options sets and the tool remembers between uses. */
                                                                                      
/** Those settings, as one record. */
                                         
/** The layout a sketch makes now (not added): a new layout, with its id or '__new'. */
                                                                 

const PURPLE = '#7a4fb3';
const MEM_KEYS           = ['rule', 'spacing', 'count', 'just', 'offset', 'usage', 'slopeDeg'];

// the outer loops of a sketch, each with the loops inside it as holes, largest first
function outerLoops(loops                       ) {
  const sorted = loops.map((l) => ({ ...l, area: Math.abs(G.polyArea(l.pts)) })).sort((a, b) => b.area - a.area);
  const outers                                                          = [];
  for (const l of sorted) {
    const host = outers.find((o) => G.pointInPoly(G.polyCentroid(l.pts), o.pts) && G.pointInPoly(l.pts[0], o.pts));
    if (host) host.holes.push(l.pts); else outers.push({ ...l, holes: [] });
  }
  return outers;
}

export class BeamLayoutTool extends SketchTool {
  /** The number of beams, for the rule 'number'. */
                        
  /** The sketch line the beams run along (the first line until one is chosen). */
                                     
  /** The justification of fixed and clear spacing. */
                       
                       
                        
                          
                       
  /** The height of the beams' tops over the storey (mm). */
                         
  /** The spacing rule: 'fixed', 'number', 'max' or 'clear'. */
                       
  /** The slope (degrees) the beams rise at, going away from the direction edge. */
                           
  /** The spacing (mm). */
                          
                          
  /** The beams' structural usage. */
                        
  constructor(editId                = null) {
    super('floor', editId);
    this.kind = 'beamLayout';
    this.name = 'sketch-beamLayout';
    this.cfg = { label: 'Beam Layout', typeCat: 'beam', closed: true, pick: 'walls', in3d: true };
    this.label = this.cfg.label;
    this.typeCat = 'beam';
    const m = app.toolMemory?.beamLayout || {};
    this.rule = m.rule || 'fixed';
    this.spacing = m.spacing ?? 1500;
    this.count = m.count ?? 5;
    this.just = m.just || 'start';
    this.offset = m.offset ?? 0;
    this.usage = m.usage || 'joist';
    this.slopeDeg = m.slopeDeg ?? 0;
    this.dirLine = null; // the sketch line the beams run along (the first line until one is chosen)
  }

  remember() {
    if (app.toolMemory) app.toolMemory.beamLayout = Object.fromEntries(MEM_KEYS.map((k) => [k, this[k]]));
    this.redraw();
  }

  start() {
    super.start();
    if (!this.viewId) return; // no storey to sketch on: the sketch has already ended
    if (this.editId) {
      const e = app.doc.el(this.editId);
      if (e) {
        for (const k of ['rule', 'spacing', 'count', 'just', 'offset', 'usage']            ) if (e[k] != null) (this          )[k] = e[k];
        this.slopeDeg = e.slope ? Math.round((e.slope * 180) / Math.PI * 100) / 100 : 0;
        this.dirLine = this.lines[e.dirEdge || 0] || null;
        if (e.beamType && app.toolTypes) app.toolTypes.beam = e.beamType;
      }
    }
    this.setPrompt('Beam Layout: sketch the boundary (or Pick Walls, Pick Slab), then choose Beam Direction and click the edge the beams run along. Then Finish (✓).');
  }

  // in 3D the boundary is sketched at the beams' tops
  planeZ() { return app.doc.elev(this.levelId) + (this.offset || 0); }

  contextTab() {
    const t = super.contextTab()           ;
    t.title = 'Sketch: Beam Layout Boundary';
    const draw = t.panels.find((p) => p.title === 'Draw');
    if (draw) {
      draw.items.push({ label: 'Pick Slab', icon: 'floor', on: this.mode === 'slab', run: () => this.setMode('slab') });
      draw.items.push({ label: 'Beam Direction', icon: 'beamdir', on: this.mode === 'direction', run: () => this.setMode('direction') });
    }
    return t;
  }

  setMode(m        ) {
    super.setMode(m);
    if (m === 'direction') this.setPrompt('Beam Direction: click the boundary line the beams run along.');
    if (m === 'slab') this.setPrompt('Pick Slab: click a slab; its outline becomes the boundary.');
  }

  options() {
    const ch =    (k        , f                    = (v   ) => v) => (v   ) => { (this          )[k] = f(v); this.remember(); shell().refreshOptions(); };
    const out = [opt.info('Sketch: Beam Layout')];
    out.push(opt.select('Spacing Rule:', this.rule, SPACING_RULES, ch('rule')));
    if (this.rule === 'number') out.push(opt.num('Beams:', this.count, ch('count', (v        ) => Math.max(1, Math.round(v) || 1))));
    else out.push(opt.len(this.rule === 'max' ? 'At Most:' : this.rule === 'clear' ? 'Clear:' : 'Spacing:', this.spacing, ch('spacing', (v        ) => (v >= 50 ? v : this.spacing))));
    if (justified(this.rule)) out.push(opt.select('Justify:', this.just, JUSTIFICATIONS, ch('just')));
    out.push(opt.len('Height Offset:', this.offset, ch('offset')));
    out.push(opt.num('Slope (°):', this.slopeDeg, ch('slopeDeg', (v        ) => { return Math.max(-60, Math.min(60, Number(v) || 0)); }), { title: 'The beams rise at this angle going away from the direction edge' }));
    out.push(opt.select('Usage:', this.usage, LAYOUT_USAGES, ch('usage')));
    const rest = super.options().slice(1);
    return [...out, ...rest];
  }

  onDown(e              , v                ) {
    if (this.mode === 'direction') {
      const h = this.lineAt(e, v);
      if (h) { this.dirLine = this.lines[h.i]; this.setPrompt('Beams run along the marked line. Finish (✓), or click another line.'); this.redraw(); }
      return;
    }
    if (this.mode === 'slab') { this.pickSlab(e, v); return; }
    super.onDown(e, v);
  }

  pickSlab(e              , v                ) {
    const h = v.hitTest(e.sx, e.sy, { filter: (it) => it.cat === 'floor' || it.cat === 'roof' })[0];
    const el = h && app.doc.el(h.id);
    if (!el?.boundary) { shell().toast('Click a slab.', 'warn'); return; }
    for (const loop of [el.boundary, ...(el.holes || [])]) {
      for (let i = 0; i < loop.length; i++) {
        const a = loop[i], b = loop[(i + 1) % loop.length];
        if (!this.lines.some((l            ) => (G.eq(l.a, a, 1) && G.eq(l.b, b, 1)) || (G.eq(l.a, b, 1) && G.eq(l.b, a, 1)))) this.addLine(a, b);
      }
    }
    if (!this.editId && el.levelId) this.levelId = el.levelId;
    this.setPrompt('Boundary taken from the slab. Choose Beam Direction, then Finish (✓).');
    this.redraw();
  }

  // the layout the sketch makes now (not added), or { error }
  layoutFromSketch()                                                       {
    if (!this.lines.length) return { error: 'Sketch the boundary of the beam layout.' };
    const r = this.loops();
    if (r.error || !r.loops) return { error: r.error || 'Sketch a closed boundary.' };
    const outers = outerLoops(r.loops);
    if (!outers.length) return { error: 'Sketch a closed boundary.' };
    const o = outers[0];
    const pts = o.pts;
    // the boundary edge along the chosen line (the first line drawn when none was chosen)
    const dl = this.chosenLine();
    let dirEdge = 0;
    for (let i = 0; dl && i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      if ((G.eq(a, dl.a, 2) && G.eq(b, dl.b, 2)) || (G.eq(a, dl.b, 2) && G.eq(b, dl.a, 2))) { dirEdge = i; break; }
      // a chosen line split by the loop's points: the edge lying along it
      if (G.distToSeg(a, dl.a, dl.b) < 2 && G.distToSeg(b, dl.a, dl.b) < 2) { dirEdge = i; break; }
    }
    const props = {
      levelId: this.levelId, offset: this.offset, boundary: pts, holes: o.holes, dirEdge,
      rule: this.rule, spacing: this.spacing, count: this.count, just: this.just,
      beamType: shell().toolType?.('beam') || app.doc.defaultType('beam')?.id, usage: this.usage,
      slope: this.slopeDeg ? (this.slopeDeg * Math.PI) / 180 : undefined,
    };
    const el = { ...newLayout(app.doc, props), id: this.editId || '__new' };
    return { el, extra: outers.length - 1 };
  }

  ghosts() {
    const r = this.layoutFromSketch();
    return r.el ? layoutBeams(app.doc, r.el                 ) : [];
  }

  /** The line the beams run along: the one chosen, or the first drawn. */
  chosenLine()                         {
    const d = this.dirLine;
    return d && this.lines.includes(d) ? d : this.lines[0];
  }

  drawOverlay(g            , v                ) {
    super.drawOverlay(g, v);
    const dl = this.chosenLine();
    if (dl) {
      // the direction line, marked like the layout marks it in plan
      g.line(dl.a, dl.b, { color: PURPLE, w: 3 });
      const m = G.mid(dl.a, dl.b), d = G.norm(G.sub(dl.b, dl.a));
      const L = 26 / v.k;
      g.line(G.sub(m, G.mul(d, L)), G.add(m, G.mul(d, L)), { color: PURPLE, w: 1.6 });
      for (const s of [-1, 1]) {
        const tip = G.add(m, G.mul(d, s * L));
        const back = G.sub(tip, G.mul(d, s * 7 / v.k));
        g.line(tip, G.add(back, G.mul(G.perp(d), 4 / v.k)), { color: PURPLE, w: 1.6 });
        g.line(tip, G.sub(back, G.mul(G.perp(d), 4 / v.k)), { color: PURPLE, w: 1.6 });
      }
    }
    if (v.kind !== 'plan') return;
    const r = this.layoutFromSketch();
    if (!r.el) return;
    const beams = layoutBeams(app.doc, r.el                 );
    for (const b of beams) if (hasEnds(b)) g.line(b.a, b.b, { color: '#1f6fe5', w: 1, dash: [6, 3] });
    const F = layoutFrame(r.el                 );
    if (F && beams.length) g.text(G.add(G.mid(r.el.boundary[F.edge], r.el.boundary[(F.edge + 1) % r.el.boundary.length]), G.mul(F.nrm, 22 / v.k)), `${beams.length} beams${this.rule !== 'number' ? ` · ${fmtLen(this.spacing)}` : ''}`, { px: 11, color: PURPLE, bg: 'rgba(255,255,255,.85)' });
  }

  finishSketch() {
    const r = this.layoutFromSketch();
    const made = r.el;
    if (r.error || !made) { shell().toast(r.error || 'Sketch a closed boundary.', 'err'); return; }
    const doc = app.doc;
    let id = this.editId || '';
    doc.run(this.editId ? 'Edit Beam Layout' : 'Beam Layout', () => {
      const el                      = { ...made };
      delete el.id;
      if (this.editId) {
        const cur = doc.el(this.editId);
        delete el.name; delete el.mark;
        doc.setEl(this.editId, { ...(el                       ), holes: el.holes || undefined, slope: el.slope, slopeEdge: cur?.slopeEdge != null && cur.slopeEdge < (el.boundary?.length ?? 0) ? cur.slopeEdge : undefined });
      } else id = doc.addEl(el).id;
      syncLayoutBeams(doc, id);
    });
    if (r.extra) shell().toast('Only the largest closed boundary made a layout: sketch the others as layouts of their own.', 'warn');
    const n = doc.byCat('beam').filter((b               ) => b.hostId === id).length;
    shell().toast(`${doc.el(id)?.name || 'Beam Layout'}: ${n} beam${n === 1 ? '' : 's'}.`);
    shell().setTool(null);
    shell().setSelection([id]);
  }
}

/** Remove Beam Layout: the selected layout (or the layout of the selected beam), keeping or deleting its beams. */
export function removeBeamLayoutCommand() {
  const doc = app.doc;
  const ids = new Set        ();
  for (const id of app.selection) {
    const e = doc.el(id);
    if (e?.cat === 'beamLayout') ids.add(e.id);
    else if (e?.cat === 'beam' && doc.el(e.hostId          )?.cat === 'beamLayout') ids.add(e.hostId          );
  }
  if (!ids.size) { shell().toast('Select a beam layout (or one of its beams).', 'warn'); return; }
  const n = [...ids].reduce((s, id) => s + layoutMembers(doc, id).length, 0);
  const h = app.dialogs.h;
  app.dialogs.modal({
    title: 'Remove Beam Layout', width: 420,
    build: (b             ) => b.append(h('p', {}, `${ids.size === 1 ? 'The layout owns' : 'The layouts own'} ${n} beam${n === 1 ? '' : 's'}. Keep them as ordinary beams, or delete them with the layout?`)),
    buttons: [
      // (the action framing.removeBeamLayout: ./actions.js)
      { label: 'Keep Beams', primary: true, run: () => actions.run('framing.removeBeamLayout', { items: [...ids], keepBeams: true }).then(() => { shell().setSelection([]); shell().toast(`Layout removed; ${n} beams kept.`); }) },
      { label: 'Delete Beams', run: () => actions.run('framing.removeBeamLayout', { items: [...ids], keepBeams: false }).then(() => { shell().setSelection([]); shell().toast(`Layout and ${n} beams deleted.`); }) },
      { label: 'Cancel' },
    ],
  });
}

/** Select Beam Layout: from a selected beam, its layout. */
export function selectBeamLayoutCommand() {
  const doc = app.doc;
  const ids = new Set([...app.selection].map((id) => doc.el(id)).filter((e)                                          => e?.cat === 'beam' && doc.el(e.hostId          )?.cat === 'beamLayout').map((e) => e.hostId));
  if (!ids.size) { shell().toast('The selected beams do not belong to a beam layout.', 'warn'); return; }
  shell().setSelection([...ids]);
}
