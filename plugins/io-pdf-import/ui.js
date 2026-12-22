// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Import PDF (Link & Import > PDF): pick a file and a page, say the scale it was drawn at, and the
// page goes into the open view: flat on the storey in a plan or 3D view, upright in the plane of a
// section or elevation. Align PDF lines it up with the model by two points; Scale PDF sets its
// scale from a length you know. Move, Rotate, Mirror and Align (AL) work on it as on any element.
import * as G from '../../src/core/geom.js';
import { app } from '../../src/plugin.js';
import { Tool, opt } from '../../src/plugin/tools.js';
import { fmtLen } from '../../src/core/units.js';
import { openBytes, bytesToB64, pageSize, paperName, PT_MM, closeUnused, release } from './pdfjs.js';
import { onPdfUpdate, forgetPages } from './raster.js';
import { similarityPatch, centreIn } from './geom.js';
import { ctx2d, shell } from '../../src/plugin/ui.js';
                                                              
                                                                                        
                                                                  
                                                 
                                                            
                                                                            
                                                
                                                                          
                                                                                        

                                   
                        
                                                                                                    
                            
   
 

/** The view a page is imported into, as Import PDF reads it (a plan, section or 3D view's controller, src/views). */
                                        
             
               
                
                                                                                       
                         
                                                
                                   
                                                      
                                            
                               
                                  
                                                 
                                                                
 
/** What the Import dialog asks: the page, the scale it was drawn at (1 : N), where it goes, and how it shows. */
                                                                                                                     

const MAX_MB = 60;
const SCALES = [1, 2, 5, 10, 20, 25, 50, 75, 100, 125, 150, 200, 250, 500, 1000, 1250, 2000, 2500, 5000];

// ---------------------------------------------------------------- keeping views up to date
let wired = false;
// How many times a page's lines have arrived: the views ask it (views.drawnFrom in index.js)
let linesRead = 0;
export const pdfDrawn = ()         => linesRead;
export function initPdf() {
  if (wired) return;
  wired = true;
  onPdfUpdate((kind) => {
    // a page's lines arrived: display lists (which carry them for snapping) are rebuilt
    if (kind === 'vectors') linesRead++;
    for (const c of app.ui?.controllers?.values?.() || []) {
      if (kind === 'vectors' || !c.schedule) c.invalidate?.();
      else c.schedule(true);
    }
  });
  // files taken out of the project (undo of an import, delete) let their open documents go
  app.bus?.on?.('docattach', () => tidy());
}
function tidy() {
  const doc = app.doc;
  if (!doc) return;
  closeUnused(doc);
  forgetPages(new Set(doc.c.files?.keys() || []));
}

// ---------------------------------------------------------------- import
function pickFile(accept        ) {
  return new Promise             ((resolve) => {
    const inp = document.createElement('input');
    inp.type = 'file';
    inp.accept = accept;
    inp.onchange = () => resolve(inp.files?.[0] || null);
    inp.click();
  });
}

async function sha256(bytes                         ) {
  try {
    const d = await crypto.subtle.digest('SHA-256', bytes);
    return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
  } catch { return null; }
}

export async function importPdf() {
  const v = shell().activeView                     ;
  const kind = v?.kind;
  if (!v || (kind !== 'plan' && kind !== 'section' && kind !== '3d')) {
    shell().toast('Open a plan, section, elevation or 3D view to import the PDF into.', 'warn');
    return;
  }
  const f = await pickFile('.pdf,application/pdf');
  if (!f) return;
  if (f.size > MAX_MB * 1048576) { shell().toast(`${f.name} is over ${MAX_MB} MB. Save a smaller copy (fewer pages, or pictures at a lower resolution) and import that.`, 'warn'); return; }
  const bytes = new Uint8Array(await f.arrayBuffer());
  let pdf               ;
  try { pdf = await openBytes(bytes); } catch (e) {
    if ((e                     )?.name === 'PasswordException') shell().toast(`${f.name} is protected by a password. Save a copy without the password and import that.`, 'warn');
    else shell().toast(`${f.name} could not be read as a PDF.`, 'warn');
    return;
  }
  if (!(pdf.numPages > 0)) { release(pdf); shell().toast(`${f.name} has no pages to import.`, 'warn'); return; }
  dialog(v, f, bytes, pdf);
}

function dialog(v            , f      , bytes                         , pdf               ) {
  const h = app.dialogs.h;
  const kind = v.kind;
  const N = pdf.numPages;
  let page = 1;
  const viewScale = v.view?.scale || 100;
  let pageInput                              , info             , scaleSel                   , scaleIn                  , placeSel                   , knockCb                  , show3dCb                  , thisViewCb                              ;
  const thumbs                = [];
  const setPage = async (n        ) => {
    page = Math.min(N, Math.max(1, Math.round(n) || 1));
    if (pageInput) pageInput.value = String(page);
    thumbs.forEach((t, i) => { t.classList.toggle('on', i + 1 === page); });
    try {
      const pg = await pdf.getPage(page);
      const { w, h: hh } = pageSize(pg);
      info.textContent = `Page ${page} of ${N}: ${paperName(w, hh)}.`;
    } catch { info.textContent = `Page ${page} of ${N}.`; }
  };
  app.dialogs.modal({
    title: `Import PDF: ${f.name}`, width: 560,
    build: (b             ) => {
      if (N > 1) {
        const grid = h('div', { class: 'pdf-pages' });
        for (let i = 1; i <= Math.min(N, 48); i++) {
          const c = h('canvas', { width: 1, height: 1 });
          const t = h('button', { class: `pdf-page${i === 1 ? ' on' : ''}`, title: `Page ${i}`, onclick: () => setPage(i) }, c, h('span', {}, String(i)));
          thumbs.push(t);
          grid.append(t);
        }
        b.append(grid);
        // thumbnails one after another, so the dialog opens at once
        (async () => {
          for (let i = 0; i < thumbs.length; i++) {
            if (!thumbs[i].isConnected) return;
            try {
              const pg = await pdf.getPage(i + 1);
              const vp1 = pg.getViewport({ scale: 1 });
              const s = 110 / Math.max(vp1.width, vp1.height);
              const vp = pg.getViewport({ scale: s * (window.devicePixelRatio || 1) });
              const c = thumbs[i].querySelector('canvas');
              if (!c) continue;
              c.width = Math.ceil(vp.width); c.height = Math.ceil(vp.height);
              c.style.width = `${Math.ceil(vp1.width * s)}px`;
              const ctx = ctx2d(c);
              ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
              await pg.render({ canvas: c, viewport: vp }).promise;
            } catch { /* a page that will not draw keeps its number */ }
          }
        })();
        const onchange = () => setPage(Number(pageInput?.value ?? 1));
        pageInput = h('input', { type: 'number', min: 1, max: N, step: 1, value: '1', style: 'width:80px', onchange });
        b.append(h('div', { class: 'row' }, h('label', {}, 'Page:'), pageInput, h('span', { class: 'note', style: 'margin-left:8px' }, `of ${N}`)));
      }
      info = h('div', { class: 'note' }, '');
      b.append(info);
      scaleSel = h('select', { onchange: () => { if (scaleSel.value) scaleIn.value = scaleSel.value; } });
      scaleSel.append(h('option', { value: '' }, 'Other'));
      for (const s of SCALES) scaleSel.append(h('option', { value: String(s) }, s === 1 ? 'Full size (1 : 1)' : `1 : ${s}`));
      const def = SCALES.includes(viewScale) ? viewScale : 100;
      scaleSel.value = String(def);
      scaleIn = h('input', { type: 'number', min: 0.001, step: 'any', value: String(def), style: 'width:90px', oninput: () => { scaleSel.value = SCALES.includes(Number(scaleIn.value)) ? scaleIn.value : ''; } });
      b.append(h('div', { class: 'row' }, h('label', {}, 'Drawn at:'), scaleSel, h('span', { style: 'margin:0 4px' }, '1 :'), scaleIn));
      placeSel = h('select');
      placeSel.append(h('option', { value: 'centre' }, 'Centre of the view'));
      if (kind !== 'section') placeSel.append(h('option', { value: 'origin' }, "Page's bottom left corner at the project origin"));
      b.append(h('div', { class: 'row' }, h('label', {}, 'Placement:'), placeSel));
      knockCb = h('input', { type: 'checkbox', checked: true });
      show3dCb = h('input', { type: 'checkbox', checked: true });
      b.append(h('div', { class: 'row' }, h('label', { style: 'width:auto' }, knockCb, ' White is see-through (only the drawing shows over the model)')));
      b.append(h('div', { class: 'row' }, h('label', { style: 'width:auto' }, show3dCb, ' Show in 3D views')));
      if (kind === 'plan') {
        thisViewCb = h('input', { type: 'checkbox' });
        b.append(h('div', { class: 'row' }, h('label', { style: 'width:auto' }, thisViewCb, ' This plan view only (otherwise every plan of the storey)')));
      }
      const where = kind === 'plan' ? `flat on ${app.doc.level(v.view.levelId)?.name || 'the storey'}` : kind === 'section' ? 'standing upright in the plane of this view' : 'flat on the storey of the 3D view\'s working plane';
      b.append(h('div', { class: 'note' }, `The page goes ${where}. Align PDF lines it up with the model, Scale PDF sets its scale from a length you know; its lines snap and can be picked by Align and Pick Lines.`));
      setPage(1);
    },
    buttons: [
      { label: 'Import', primary: true, run: () => place(v, f, bytes, pdf, { page, N: Number(scaleIn.value), place: placeSel.value, knock: knockCb.checked, show3d: show3dCb.checked, thisView: !!thisViewCb?.checked }) },
      { label: 'Cancel' },
    ],
    // however it closes (Import, Cancel, Escape, its ×), what pdf.js opened for it is let go (place() lets it go
    // too, once it has the page: a second time does nothing)
    onClose: () => { release(pdf); },
  });
}

async function place(v            , f      , bytes                         , pdf               , o              ) {
  if (!(o.N > 0)) { shell().toast('Give the scale the drawing was made at, such as 100 for 1 : 100.', 'warn'); return false; }
  const doc = app.doc;
  const pg = await pdf.getPage(o.page);
  const { w, h } = pageSize(pg);
  release(pdf);
  const scale = o.N * PT_MM;
  const el                      = { cat: 'pdf', name: pdf.numPages > 1 ? `${f.name}, page ${o.page}` : f.name, page: o.page, w, h, scale, rot: 0, offset: 0, knock: o.knock ? undefined : false, show3d: o.show3d ? undefined : false };
  const corner = [(w / 2) * scale, (h / 2) * scale];
  if (v.kind === 'plan') {
    Object.assign(el, { levelId: v.view.levelId, p: o.place === 'origin' ? corner : [v.cx, v.cy] });
    if (o.thisView) el.viewId = v.id;
  } else if (v.kind === '3d') {
    const lv = v.workLevel?.() || doc.levels()[0];
    Object.assign(el, { levelId: lv?.id, p: o.place === 'origin' ? corner : [v.target.x * 1000, v.target.y * 1000] });
  } else {
    const geo = v.geometry();
    const z = v.cy;
    const levels = doc.levels();
    const lv = [...levels].reverse().find((l) => l.elevation <= z + 1) || levels[0];
    Object.assign(el, { upright: true, levelId: lv?.id, p: G.add(geo.a, G.mul(geo.d, v.cx)), offset: z - (lv?.elevation || 0), rot: Math.atan2(geo.d[1], geo.d[0]) });
  }
  const hash = await sha256(bytes);
  let fileId = hash ? [...(doc.c.files?.values() || [])].find((r) => r.hash === hash)?.id : null;
  let id         ;
  doc.run('Import PDF', () => {
    if (!fileId) fileId = doc.add('files', { kind: 'pdf', name: f.name, size: bytes.length, hash: hash || undefined, data: bytesToB64(bytes) }).id;
    id = doc.addEl({ ...el, fileId }).id;
  });
  shell().setSelection([id]);
  // show the whole page
  if (v.kind !== '3d' && v.zoomToBounds) {
    const it = v.displayList?.()?.byId?.get(id)?.find((x) => x.t === 'img');
    if (it?.corners) v.zoomToBounds(G.bbox(it.corners), 0.06);
  } else v.zoomToFit?.([id]);
  shell().toast(`Imported ${el.name} at 1 : ${o.N}. Align PDF (AP) lines it up with the model; Scale PDF (PS) sets its scale from a length you know.`);
  return true;
}

// ---------------------------------------------------------------- tools
// Tools that work on one PDF: the selected one, or the one clicked first.
// (what each tool does with a point, and how it asks for the next)
         class PdfTool extends Tool {
                         
                                  
  /** The PDF it works on, once picked. */
                                
                        
  /** The points picked so far. */
                        
  constructor() { super(); this.in3d = true; this.el = null; this.pts = []; }
  start() {
    const v = this.view;
    if (v?.kind !== 'plan' && v?.kind !== 'section' && v?.kind !== '3d') { shell().toast(`${this.label} works in plans, sections, elevations and 3D views.`, 'warn'); this.exit(); return; }
    const sel = [...app.selection].map((id) => app.doc.el(id)).filter((e)                  => e?.cat === 'pdf');
    if (sel.length === 1 && this.take(sel[0])) return;
    this.setPrompt(`${this.label}: click the PDF.`);
  }
  take(el            ) {
    const v = this.view;
    if (!v) return false;
    if (el.pinned) { shell().toast('That PDF is pinned. Unpin it first (UP, or the pin on the selection).', 'warn'); return false; }
    if (el.upright && v.kind !== 'section') { shell().toast('This PDF stands upright: use it in the section or elevation it faces.', 'warn'); return false; }
    this.el = el;
    this.pts = [];
    this.begin();
    this.redraw();
    return true;
  }
  geo()                                     { return this.view?.kind === 'section' ? this.view.geometry?.() : null; }
  get cur()             {
    const el = app.doc.el(this.el?.id) || this.el;
    if (!el) throw new Error('No PDF has been picked to scale');
    return el;
  }
  pdfAt(e              , v                )                    {
    const h = v.hitTest(e.sx, e.sy, { filter: (it) => it.cat === 'pdf' && it.t === 'img' })[0];
    return (h && app.doc.el(h.id)) || null;
  }
  wantsSnap() { return !!this.el; }
  snapRef() { return this.pts[this.pts.length - 1] || null; }
  escape() { if (this.pts.length) { this.pts = []; this.begin(); this.redraw(); return true; } return false; }
  onMove() { this.redraw(); }
  onDown(e              , v                ) {
    if (!this.el) { const el = this.pdfAt(e, v); if (el) this.take(el); return; }
    this.click(e.p);
  }
  apply(name        , sim                                                 ) {
    const el = this.cur;
    const patch = similarityPatch(app.doc, el, { ...sim, centre: sim.centre }, this.geo());
    app.doc.run(name, () => app.doc.setEl(el.id, patch));
    shell().setSelection([el.id]);
  }
}

export class AlignPdfTool extends PdfTool {
                        
                       
                        
  /** Whether the PDF is scaled to match the second pair of points too. */
                            
  constructor() { super(); this.name = 'alignPdf'; this.label = 'Align PDF'; this.scaleToo = !!app.toolMemory?.alignPdfScale; }
  options() {
    return [opt.check('Scale to Match Both Points', this.scaleToo, (on         ) => { this.scaleToo = on; if (app.toolMemory) app.toolMemory.alignPdfScale = on; })];
  }
  begin() {
    const n = this.pts.length;
    this.setPrompt([
      'Align PDF: click a point on the PDF (its lines snap).',
      'Click where that point goes in the model.',
      'Click a second point on the PDF, or press Enter to just move it.',
      `Click where the second point goes${this.scaleToo ? ' (the PDF is scaled to fit)' : ''}.`,
    ][n] || '');
  }
  // the PDF's own lines snap while picking points on it, not while picking where they go
  snapOpts() { return this.pts.length % 2 && this.el ? { ignoreIds: new Set([this.el.id]) } : {}; }
  click(p        ) {
    this.pts.push(p);
    if (this.pts.length === 4) { this.finishAlign(); return; }
    this.begin();
    this.redraw();
  }
  onKey(ev               ) {
    if (ev.key === 'Enter' && this.pts.length === 2) { this.finishAlign(); return true; }
    return false;
  }
  finishAlign() {
    const [a1, b1, a2, b2] = this.pts;
    const c0 = centreIn(app.doc, this.cur, this.geo());
    let ang = 0, k = 1;
    if (a2 && b2) {
      const da = G.sub(a2, a1), db = G.sub(b2, b1);
      if (G.len(da) < 1e-3 || G.len(db) < 1e-3) { shell().toast('The two points are on top of each other: pick points further apart.', 'warn'); this.pts = this.pts.slice(0, 2); this.begin(); return; }
      ang = Math.atan2(db[1], db[0]) - Math.atan2(da[1], da[0]);
      ang = Math.atan2(Math.sin(ang), Math.cos(ang));
      if (Math.abs(ang) < 1e-9) ang = 0;
      if (this.scaleToo) k = G.len(db) / G.len(da);
    }
    const centre = G.add(b1, G.mul(G.rotate(G.sub(c0, a1), ang), k));
    this.apply('Align PDF', { centre, ang, k });
    this.pts = [];
    this.setPrompt('Aligned. Click a point on the PDF to align it again, or Esc.');
    this.redraw();
  }
  drawOverlay(g            , v                ) {
    const P = this.pts;
    const cur = v.snapInfo?.p || v.cursor;
    const green = '#2f9e44';
    for (let i = 0; i < P.length; i++) g.circle(P[i], 0, { px: 5, color: i % 2 ? green : '#1f6fe5', w: 2 });
    if (P[0] && P[1]) g.line(P[0], P[1], { dash: [5, 3], color: green });
    if (P[2] && P[3]) g.line(P[2], P[3], { dash: [5, 3], color: green });
    if (cur && P.length % 2 === 1) g.line(P[P.length - 1], cur, { dash: [5, 3], color: green });
    if (P.length >= 3) g.line(P[0], P[2], { color: '#1f6fe5' });
    if (P.length === 3 && cur) g.line(P[1], cur, { color: green });
  }
}

export class ScalePdfTool extends PdfTool {
                                 
                        
                       
                        
  constructor() { super(); this.name = 'scalePdf'; this.label = 'Scale PDF'; this.acceptsLength = true; }
  begin() {
    const n = this.pts.length;
    if (n === 0) this.setPrompt('Scale PDF: click the start of a length you know on the PDF (its lines snap).');
    else if (n === 1) this.setPrompt('Click the end of that length.');
    else this.setPrompt(`That measures ${fmtLen(G.dist(this.pts[0], this.pts[1]))} now. Type the length it should be and press Enter.`);
  }
  click(p        ) {
    if (this.pts.length >= 2) this.pts = [];
    this.pts.push(p);
    this.begin();
    this.redraw();
  }
  onLength(L        ) {
    if (this.pts.length < 2 || !(L > 0)) return;
    const [a, b] = this.pts;
    const d = G.dist(a, b);
    if (d < 1e-3) return;
    const k = L / d;
    const c0 = centreIn(app.doc, this.cur, this.geo());
    this.apply('Scale PDF', { centre: G.add(a, G.mul(G.sub(c0, a), k)), k });
    this.pts = [];
    shell().toast(`Scaled by ${k.toFixed(4)}: the PDF is now at 1 : ${Math.round(((this.cur.scale || 1) / PT_MM) * 100) / 100}.`);
    this.begin();
    this.redraw();
  }
  drawOverlay(g            , v                ) {
    const P = this.pts;
    const cur = v.snapInfo?.p || v.cursor;
    for (const p of P) g.circle(p, 0, { px: 5, w: 2 });
    const b = P[1] || (P[0] && cur);
    if (P[0] && b) { g.line(P[0], b, { dash: [5, 3] }); g.tempDim(P[0], b, fmtLen(G.dist(P[0], b)), { offset: 16 }); }
  }
}
