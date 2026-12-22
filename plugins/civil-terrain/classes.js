// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// A class of civil element, as its plugin brings it: civilClass(api, cat, def).
//   def: the class's own entries (order, typed, label, one, ifc, structural, refs) and
//   shapesGround, followsGround   it moves the ground / it stands on the ground and is worked
//                                 out again when the ground changes
//   geometry(regen, el), parts(g), cut   its geometry, its 3D parts, whether sections cut them
//   instance, type(t, helpers), fields   properties, type settings, the columns it adds to schedules
//   schedule                      the columns a schedule of the class starts with
//   plan(el, g, ctx)              how it draws in plans (ctx is the plan pass's), from the element,
//                                 its geometry and the view alone: a plan view keeps what it drew
//                                 until one of those changes
//   ifcWrite({ ifc, el, g, t, pl, rep, name }) -> { ent, catName, mat }   how it is written to IFC;
//   ifcSite                       true when it is placed in the site and not on a storey
//   ifcAfter: [order, fn(ifc)]    what it writes once every element is written
// Plans and IFC go through the elements in the document's order and ask the class of each, so
// elements of different classes come out in the order they were made.
import { partsFor } from '../../src/plugin/geometry.js';
import { SketchTool } from '../../src/plugin/tools.js';
import { tLen, tMat, TYPE_IDENT, builtinTypeParams } from '../../src/model/params.js';
import { categories } from '../../src/kernel/api.js';
import { ensureCivil } from './catalog.js';
import { openSitePlan } from './tools.js';
import { shell } from '../../src/plugin/ui.js';
                                                        
                                                                 
                                                                                                                       
                                                               
                                                             
                                                                             
                                                    

/** What a class's IFC writer is given: the export, the element, its geometry and type, its placement and body, and its name. */
                                                                                                                                                                      
/** What a class's IFC writer gives: its product, the name of its class in the summary, and its material (null or missing for none). */
                                                                                       
/** A class of civil element, as civilClass takes it (see above), for geometry of type G. */
                                                                         
                         
                          
                                                      
                       
                
                     
                                                                              
                                       
                      
                                                         
                                                    
                    
                                                            
 

const PLAN = new Map                                            ();  // cat -> plan(el, g, ctx)
const IFC = new Map                                                                          ();   // cat -> { site, write }
const AFTER                                                 = [];        // { order, run(ifc) }

export function civilClass               (api           , cat        , def                  ) {
  const { geometry, parts, cut, instance, type, fields, schedule, plan, ifcWrite, ifcSite, ifcAfter, ...meta } = def;
  api.categories.register(cat, { group: 'model', ...meta, civil: true });
  api.params.register(cat, { instance, type: (t, doc) => type?.(t, { tLen, tMat, TYPE_IDENT }) || builtinTypeParams(t, doc), ...(fields ? { fields } : {}) });
  if (schedule) api.schedules.register(cat, { fields: schedule });
  api.regen.register(cat, { geometry });
  if (parts) api.solids.register(cat, (_el, g) => parts(g), { cut: !!cut });
  if (plan) { PLAN.set(cat, plan); api.onDeactivate(() => PLAN.delete(cat)); }
  if (ifcWrite) { IFC.set(cat, { site: !!ifcSite, write: ifcWrite }); api.onDeactivate(() => IFC.delete(cat)); }
  if (ifcAfter) { const a = { order: ifcAfter[0], run: ifcAfter[1] }; AFTER.push(a); api.onDeactivate(() => AFTER.splice(AFTER.indexOf(a), 1)); }
}

/** The plan pass of civil works, one element at a time. */
export const planCivil = {
  elements: [{
    test: (el               ) => PLAN.has(el.cat),
    when: ({ rcp }             ) => !rcp,
    draw(ctx             , el               , g     ) { if (ctx.inRange(g)) PLAN.get(el.cat)?.(el, g, ctx); },
  }],
};

/** The IFC pass of civil works. */
export function ifcCivil(ifc           ) {
  const { doc, regen, S, elements, siteSt, storeyOf, sitePl, identityAxis, placeIn, tessBody, pds, typeName, associate, matEnt, productOf, siteContained, identity } = ifc;
  for (const el of elements) {
    const cls = IFC.get(el.cat);
    if (!cls) continue;
    const g = regen.get(el.id);
    if (!g) continue;
    const t                      = doc.type(el.typeId) || {};
    const st = cls.site ? siteSt : storeyOf(el.levelId);
    const pl = cls.site ? S.add('IFCLOCALPLACEMENT', sitePl, identityAxis) : placeIn(st             );
    const body = tessBody(partsFor(el, g, 'medium'), st);
    const rep = body ? pds([body]) : null;
    const { ent, catName, mat } = cls.write({ ifc, el, g, t, pl, rep, name: typeName(el) });
    if (mat) associate(`mat|${mat}`, () => matEnt(mat), ent);
    productOf.set(el.id, { ent, pl, st });
    (cls.site ? siteContained : (st             ).contained).push(ent);
    identity(ent, el, catName);
  }
  for (const a of [...AFTER].sort((p, q) => p.order - q.order)) a.run(ifc);
}

/** After a change to what shapes the ground: what stands on it follows. A rule of regeneration. */
export function groundFollows({ cats, addCat }                          ) {
  const having = (flag        ) => categories.keys().filter((c) => categories.get(c)?.[flag]);
  if (having('shapesGround').some((c) => cats.has(c))) addCat(...having('followsGround'));
}

/** What a command runs to start a tool: civilTool(PileTool). */
export const civilTool =                      (T                            , ...args   ) => () => shell().setTool(new T(...args));

/** What a command runs to start a sketch in a plan or 3D view: civilSketch(kind, what, { sitePlan, before }). Roads and terrain open the site plan when started from another plan. */
export const civilSketch = (kind        , what        , { sitePlan = false, before }                                              = {}) => () => {
  const v = shell().activeView;
  if (v?.kind !== 'plan' && v?.kind !== '3d') { shell().toast(`${what} in a plan or 3D view.`, 'warn'); return; }
  ensureCivil();
  before?.();
  const view = v.kind === 'plan' ? v.view : undefined;
  if (sitePlan && view?.levelId && view.sub !== 'site') openSitePlan(view.levelId);
  shell().setTool(new SketchTool(kind));
};
