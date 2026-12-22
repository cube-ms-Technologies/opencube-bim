// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// How 2D lines, hatch areas, text and 2D symbols draw (registered with annotations.register,
// src/kernel/api.js). `kind` is 'plan', 'section', or 'plain' for 2D views, legends and sheets;
// `pt` and `seg` collect what the pointer snaps to.
import * as G from '../../src/core/geom.js';
import { lineGraphics } from '../../src/model/lines.js';
import { PAT_COLOR, BLACK } from '../../src/views/display.js';
import { PAT_GREY } from '../../src/views/annoDraw.js';
import { drawSymbol } from './symbols.js';
import { drawLeaders, drawKeynote, drawRiserNumbers } from './notes.js';
import { noteContent } from './keynotes.js';
import { planRiserMarks } from './riserNumbers.js';
                                                        
                                                                 
                                                                                              
                                                 
import { hasEnds } from '../../src/plugin/model.js';

/** An item a drafting annotation or a legend draws (src/views/display.js): what it draws (t), its element (none for a legend's own), and its kind's own fields. */
                                                                                                             

/** Where an annotation's items go. */
                                           

/** Paper millimetres in the view's millimetres. */
                                           

/** A section's line in plan as the riser numbers read it (src/views/display.js, sectionGeometry). */
                                                                                                       

/**
 * What an annotation's drawing is given besides the element (annotations.register in
 * src/kernel/api.js; src/views/display.js, sectionPasses.js and annoDraw.js give it).
 */
                                 
               
                   
                                                                        
               
                 
                                                                            
                  
                                
                    
                                           
                                     
                                                                                                   
                                                   
                                                       
                                                    
 

/** A 2D line: its ends snap in every view; its middle in plans and 2D views. */
export function drawLine2d(doc     , el               , push      , _paper       , { kind, scale, pt, seg }                ) {
  if (!hasEnds(el)) return;
  push({ id: el.id, cat: 'dline', t: 'line', a: el.a, b: el.b, ...lineGraphics(doc            , el, scale), z: 85, pick: 'edge' });
  pt(el.a, 'end', el.id); pt(el.b, 'end', el.id);
  if (kind === 'plan') { pt(G.mid(el.a, el.b), 'mid', el.id); seg(el.a, el.b, el.id); }
  else { seg(el.a, el.b, el.id); if (kind === 'plain') pt(G.mid(el.a, el.b), 'mid', el.id); }
}

/** A hatch area: its pattern in its colour; in 2D views it has holes, and its corners and edges snap. */
export function drawHatch(_doc     , el               , push      , _paper       , { kind, pt, seg }                ) {
  if (kind === 'plan') push({ id: el.id, cat: 'region', t: 'shapes', shapes: [{ outer: el.boundary, holes: [] }], fill: el.pattern === 'solid' ? (el.color || '#999') : { pat: el.pattern || 'diag', color: el.color || PAT_COLOR }, stroke: BLACK, w: 'thin', z: 8, pick: 'area' });
  else if (kind === 'section') push({ id: el.id, cat: 'region', t: 'shapes', shapes: [{ outer: el.boundary, holes: [] }], fill: el.pattern === 'solid' ? (el.color || '#999') : { pat: el.pattern || 'diag', color: PAT_COLOR }, stroke: BLACK, w: 'thin', z: 8, pick: 'area' });
  else {
    push({ id: el.id, cat: 'region', t: 'shapes', shapes: [{ outer: el.boundary, holes: el.holes || [] }], fill: el.pattern === 'solid' ? (el.color || '#999') : { pat: el.pattern || 'diag', color: el.color || PAT_GREY }, stroke: BLACK, w: 'thin', z: 8, pick: 'area' });
    const bd = el.boundary ?? [];
    bd.forEach((p           , i        ) => { pt(p, 'end', el.id); seg(p, bd[(i + 1) % bd.length], el.id); });
  }
}

/** A text note: its leaders, then the text. */
export function drawText(doc     , el               , push      , paper       ) {
  drawLeaders(doc, el, push, paper, 95);
  push({ id: el.id, cat: 'text', t: 'text', p: el.p, text: el.text, size: paper(el.size || 2.5), rot: el.rot || 0, align: el.align || 'left', base: 'top', color: BLACK, z: 95, pick: 'area', box: !!el.box, bold: !!el.bold });
}

/** A 2D symbol: in plans its ends, or its point, snap; in 2D views too. */
export function drawSymbol2d(_doc     , el               , push      , paper       , { kind, pt, seg }                ) {
  drawSymbol(el, push, paper);
  if (kind === 'section') return;
  if (hasEnds(el)) { pt(el.a, 'end', el.id); pt(el.b, 'end', el.id); seg(el.a, el.b, el.id); }
  else if (el.p) pt(el.p, kind === 'plan' ? 'center' : 'end', el.id);
}

/** A keynote: its key in a box, with or without its text, and its leaders. */
export function drawKeynoteNote(doc     , el               , push      , paper       ) {
  drawKeynote(doc, el, push, paper);
}

/** The riser numbers of a stair, in a plan or a section; not over a stair the view hides. */
export function drawRisers(doc     , el               , push      , paper       , { regen, view, kind, range, geo, shown }                ) {
  const stair = el.hostId ? doc.el(el.hostId          ) : null;
  if (stair && (!shown || shown(stair))) drawRiserNumbers(regen, el, view, push, paper, kind === 'plan' ? { cut: range } : kind === 'section' ? { geo } : {});
}

// What each one's drawing in a plan reads besides itself (annotations.register(cat, draw, { reads })).
/** Text, 2D lines, hatch areas and 2D symbols: nothing else (line styles are the project's settings). */
export const readsNothing = () => null;
/** A keynote: its key and text (from its element, the element's type or material, and the Keynote List). */
export const keynoteReads = (doc     , el               ) => noteContent(doc, el);
/** Riser numbers: where each number goes on their stair, where the view shows the stair. */
export function riserReads(doc     , el               , { regen, range, shown }                ) {
  const stair = el.hostId ? doc.el(el.hostId          ) : null;
  if (!stair || (shown && !shown(stair))) return null;
  const g = regen.get(el.hostId          );
  return g?.runs ? planRiserMarks(el, g, range || null) : null;
}
