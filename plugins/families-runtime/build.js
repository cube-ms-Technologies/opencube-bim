// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Family evaluation: parameter values (with formulas), solids and symbolic lines in the
// family's LOCAL frame (millimetres). Solids marked `void` cut the family's other solids.
import { prism, sweep } from '../../src/plugin/geometry.js';
import { evaluate, truthy, ExprError } from './expr.js';
import { extrusionMesh, blendMesh, revolveMesh, sweepMesh, hullXY, profileLoops, checkProfile, MOST_OBJECT_SIDES, LEVEL_WP } from './forms.js';
import { subtractMeshes } from '../../src/geometry/csg.js';
                                                    
                                                                   
                                       
                                              

// ---------------------------------------------------------------- an object, as its record keeps it
/** A number, or a formula over the object's properties (./expr.js). */
                                      
/** A point of a form or a symbolic line: [x, y], each a number or a formula. */
                                     
/** The values of an object's properties, by name. */
                                           

/** A property of an object: its kind ('len', 'num', 'bool', 'material', 'text', 'angle'), set per type or per element (instance), and its formula. */
                                                                                                                 
/** A type of an object: its name and the values of its properties. */
                                                            

/** What every form of an object has. A void cuts the others; visible is a condition, the form left out where it is false. */
                                                                                                                  
/** A box: its base centred on x, y at z, w wide (x), d deep (y) and h high. */
                                                                                                                                    
/** An extrusion: a profile on a plane ('front', 'side' or the plan) from one depth to another; or sketched, its loops on a working plane. */
                                                                                                                                                                                   
/** A cylinder: its centre, radius and height along an axis, in so many segments. */
                                                                                                                                                                        
/** A blend: a base loop and a top loop on a working plane, at two depths. */
                                                                                                                                                  
/** A revolve: loops turned about an axis line from one angle to another (degrees). */
                                                                                                                                                        
/** A sweep: a profile (its loops, or a rectangle or circle its spec gives) along a path on a working plane. */
                                                                                                                                                                                                                                    
/** A form (solid) of an object. */
                                                                                                       

/** A line, polyline, circle or arc an object draws in plans (arcs in degrees); visible is a condition; dash: dashed (true, as the Object Editor keeps it) or a line pattern's name. */
                                                                                                
                                                   
                                                      
                                                
                                                                         

/**
 * An object definition (doc.c.families): a library object ('furniture', 'door', 'window') or a
 * custom object (cat 'inplace', in the class `category`, with that class's object properties in fparams).
 */
                         
             
               
              
                                                                                   
                    
                                        
                
                        
                      
                        
                           
                              
                    
                                             
                                                                                                
               
 
/** An object definition that may not be in a project yet: a new one has no id until it is loaded (eval.js, loadFamilyInto). */
                                                               

// ---------------------------------------------------------------- what is worked out from it
/** A line, polyline, outline, circle or arc in an object's frame (arcs in radians, anticlockwise from a0 to a1). */
                                                        
                                   
                                             
                              
                                       
                                                              
/** A form's outline seen from above (plan), from the front or from the side. */
                                                                         
/** A form built: its mesh and its outlines. */
                                                                                            
/** A form of an object as worked out: built (and cut by voids), a void, left out (hidden), or the error that stopped it. */
                                                          
                
                   
                 
                                                      
                 
                      
                                              
                
                    
 
/** A symbolic item as worked out: built, left out, or the error that stopped it. */
                                                                                                  
/** What paramNames and resolveValues read of an object: its properties, and the values of its first type (an object being edited may have neither yet). */
                                                                                                        
/** An object worked out for a set of values. */
                                                                                                                                                      

export const KIND_DEFAULT         = { len: 0, num: 0, bool: false, material: 'm-default', text: '', angle: 0 };

export function paramNames(family             ) { return (family.params || []).map((p) => p.name); }

// Resolve every parameter for a set of input values (type values + instance values).
// Returns { values, errors: { [name]: message } }.
export function resolveValues(family             , input         = {})                                                     {
  const params = family.params || [];
  const names = paramNames(family);
  const byName = new Map(params.map((p) => [p.name, p]));
  const fallback = family.types?.[0]?.values || {};
  const values         = {};
  const errors                         = {};
  const state = new Map                         (); // name -> 'busy' | 'done'
  const get = (name        )                    => {
    const p = byName.get(name);
    if (!p) return undefined;
    if (state.get(name) === 'done') return values[name];
    if (state.get(name) === 'busy') throw new ExprError(`Circular formula involving "${name}"`);
    state.set(name, 'busy');
    let v       ;
    if (p.formula && String(p.formula).trim()) {
      try { v = coerce(p, evaluate(p.formula, get, names)); }
      catch (err) { errors[name] = (err         ).message; v = coerce(p, input[name] ?? fallback[name] ?? KIND_DEFAULT[p.kind] ?? 0); }
    } else {
      v = coerce(p, input[name] ?? fallback[name] ?? KIND_DEFAULT[p.kind] ?? 0);
    }
    values[name] = v;
    state.set(name, 'done');
    return v;
  };
  for (const p of params) {
    try { get(p.name); } catch (err) { errors[p.name] = (err         ).message; values[p.name] = coerce(p, KIND_DEFAULT[p.kind] ?? 0); state.set(p.name, 'done'); }
  }
  return { values, errors };
}

function coerce(p             , v       )        {
  switch (p.kind) {
    case 'bool': return truthy(v) && v !== '0' && v !== 'false';
    case 'text': case 'material': return v == null ? '' : String(v);
    default: {
      const f = typeof v === 'number' ? v : parseFloat(v          );
      return Number.isFinite(f) ? f : 0;
    }
  }
}

// Evaluate a numeric field against resolved values.
export function num(expr         , values        , names                   ) {
  const v = evaluate(expr, (n) => values[n], names);
  const f = typeof v === 'boolean' ? (v ? 1 : 0) : typeof v === 'number' ? v : parseFloat(v);
  if (!Number.isFinite(f)) throw new ExprError('Result is not a number');
  return f;
}

export function bool(expr         , values        , names                   ) {
  if (expr === undefined || expr === null || String(expr).trim() === '') return true;
  return truthy(evaluate(expr, (n) => { return values[n]; }, names));
}

export function materialOf(solid             , values        , fallback = 'm-default')         {
  const m = solid.mat || fallback;
  if (String(m).startsWith('param:')) return (values[m.slice(6)]          ) || fallback;
  return m;
}

const rect = (x0        , y0        , x1        , y1        )         => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const circlePts = (cx        , cy        , r        , n        ) => Array.from({ length: n }, (_, i)       => [cx + Math.cos((i / n) * Math.PI * 2) * r, cy + Math.sin((i / n) * Math.PI * 2) * r]);

function area(pts        ) {
  let a = 0;
  for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; a += p[0] * q[1] - q[0] * p[1]; }
  return a / 2;
}

// One solid -> { part, plan: outline item, front: outline item, side: outline item, bbox } or { error }.
export function buildSolid(solid             , values        , names                   )             {
  const N = (e         ) => num(e, values, names);
  const mat = materialOf(solid, values);
  switch (solid.kind) {
    case 'box': {
      const x = N(solid.x ?? 0), y = N(solid.y ?? 0), z = N(solid.z ?? 0), w = N(solid.w), d = N(solid.d), h = N(solid.h);
      if (!(w > 0 && d > 0 && h > 0)) throw new ExprError('Width, depth and height must be greater than zero');
      const pl = rect(x - w / 2, y - d / 2, x + w / 2, y + d * 0.5);
      return {
        part: prism(mat, pl, [], z, z + h),
        plan: { t: 'poly', pts: pl }, front: { t: 'poly', pts: rect(x - w / 2, z, x + w / 2, z + h) }, side: { t: 'poly', pts: rect(y - d / 2, z, y + d / 2, z + h) },
      };
    }
    case 'extrusion': {
      if (solid.loops) return sketched(extrusionMesh(loops2(solid.loops, N), N(solid.from ?? 0), N(solid.to ?? 0), solid.wp || LEVEL_WP), mat);
      const prof = (solid.profile || []).map(([a, b])       => [N(a), N(b)]);
      if (prof.length < 3 || Math.abs(area(prof)) < 1e-3) throw new ExprError('The profile needs at least 3 points enclosing an area');
      checkProfile(prof); // (a file's, as a sketch's loops are: held to their counts before it is triangulated)
      const f = N(solid.from ?? 0), t = N(solid.to ?? 0);
      if (Math.abs(t - f) < 1e-6) throw new ExprError('Extrusion start and end are equal');
      const lo = Math.min(f, t), hi = Math.max(f, t);
      const xs = prof.map((p) => p[0]), ys = prof.map((p) => p[1]);
      const bx = [Math.min(...xs), Math.max(...xs)], by = [Math.min(...ys), Math.max(...ys)];
      if (solid.plane === 'front') {
        // profile in X/Z, extruded along Y
        return {
          part: sweep(mat, prof, [], (u, v, s) => [u, s ? hi : lo, v]),
          plan: { t: 'poly', pts: rect(bx[0], lo, bx[1], hi) }, front: { t: 'poly', pts: prof }, side: { t: 'poly', pts: rect(lo, by[0], hi, by[1]) },
        };
      }
      if (solid.plane === 'side') {
        // profile in Y/Z, extruded along X
        return {
          part: sweep(mat, prof, [], (u, v, s) => { return [s ? hi : lo, u, v]; }),
          plan: { t: 'poly', pts: rect(lo, bx[0], hi, bx[1]) }, front: { t: 'poly', pts: rect(lo, by[0], hi, by[1]) }, side: { t: 'poly', pts: prof },
        };
      }
      return {
        part: prism(mat, prof, [], lo, hi),
        plan: { t: 'poly', pts: prof }, front: { t: 'poly', pts: rect(bx[0], lo, bx[1], hi) }, side: { t: 'poly', pts: rect(by[0], lo, by[1], hi) },
      };
    }
    case 'cylinder': {
      const cx = N(solid.cx ?? 0), cy = N(solid.cy ?? 0), cz = N(solid.cz ?? 0), r = N(solid.r), h = N(solid.h);
      const n = Math.max(8, Math.min(96, Math.round(N(solid.segments ?? 24))));
      if (!(r > 0 && h > 0)) throw new ExprError('Radius and height must be greater than zero');
      const axis = solid.axis || 'z';
      if (axis === 'x') {
        const ring = circlePts(cy, cz, r, n);
        return {
          part: sweep(mat, ring, [], (u, v, s) => [cx + (s ? h : 0), u, v]),
          plan: { t: 'poly', pts: rect(cx, cy - r, cx + h, cy + r) }, front: { t: 'poly', pts: rect(cx, cz - r, cx + h, cz + r) }, side: { t: 'circle', c: [cy, cz], r },
        };
      }
      if (axis === 'y') {
        const ring = circlePts(cx, cz, r, n);
        return {
          part: sweep(mat, ring, [], (u, v, s) => [u, cy + (s ? h : 0), v]),
          plan: { t: 'poly', pts: rect(cx - r, cy, cx + r, cy + h) }, front: { t: 'circle', c: [cx, cz], r }, side: { t: 'poly', pts: rect(cy, cz - r, cy + h, cz + r) },
        };
      }
      return {
        part: prism(mat, circlePts(cx, cy, r, n), [], cz, cz + h),
        plan: { t: 'circle', c: [cx, cy], r }, front: { t: 'poly', pts: rect(cx - r, cz, cx + r, cz + h) }, side: { t: 'poly', pts: rect(cy - r, cz, cy + r, cz + h) },
      };
    }
    // sketched forms (Custom Objects and the Object Editor): points in working plane coordinates;
    // points, ends, angles and a sweep's profile sizes may be formulas
    case 'blend': return sketched(blendMesh(pts2(solid.base, N), pts2(solid.top, N), N(solid.from ?? 0), N(solid.to ?? 0), solid.wp || LEVEL_WP), mat);
    case 'revolve': return sketched(revolveMesh(loops2(solid.loops, N), pts2(solid.axis, N), N(solid.a0 ?? 0), N(solid.a1 ?? 360), solid.wp || LEVEL_WP), mat);
    case 'sweep': {
      const ps = solid.profileSpec;
      const dims = ps ? (['w', 'h', 'd']         ).flatMap((k) => { const v = ps[k]; return v == null ? [] : [[k, coord(v, N)]]; }) : [];
      const spec = ps && { ...ps, ...Object.fromEntries(dims) };
      return sketched(sweepMesh(pts2(solid.path, N), !!solid.closed, spec ? profileLoops(spec               ) : loops2(solid.profile, N), solid.wp || LEVEL_WP), mat);
    }
    default:
      throw new ExprError(`Unknown solid kind "${(solid               ).kind}"`);
  }
}

// a sketched point's coordinate: a number, or a formula
const coord = (v         , N                        ) => (typeof v === 'number' ? v : N(v));
const pts2 = (loop                            , N                        ) => (loop || []).map((p)       => [coord(p[0], N), coord(p[1], N)]);
const loops2 = (loops                              , N                        ) => (loops || []).map((l) => pts2(l, N));

function sketched(pos          , mat        )             {
  if (!pos.length) throw new ExprError('The form has no volume');
  return { part: { mat, pos }, plan: { t: 'poly', pts: hullXY(pos, 0, 1) }, front: { t: 'poly', pts: hullXY(pos, 0, 2) }, side: { t: 'poly', pts: hullXY(pos, 1, 2) } };
}

/** The most faces an object's void forms and the forms they cut may have, counted cut by cut, in all. */
export const MOST_CUT_FACES = 5000;

// Void solids cut every solid they reach; they leave no geometry of their own. Past MOST_CUT_FACES, a form is left
// uncut, and says why.
function applyVoids(solids               , family             )                {
  const voids = solids.filter((s) => s.part && family.solids[s.index]?.void);
  if (!voids.length) return solids;
  const cutters = voids.flatMap((s) => (s.part ? [s.part.pos] : []));
  const budget = { faces: MOST_CUT_FACES, most: MOST_CUT_FACES };
  return solids.map((s) => {
    if (!s.part) return s;
    // a void keeps its outlines (the Object Editor draws and picks it), not a part of its own
    if (family.solids[s.index]?.void) return { index: s.index, void: true, voidPart: s.part, plan: s.plan, front: s.front, side: s.side };
    try {
      const pos = subtractMeshes(s.part.pos, cutters, budget);
      return { ...s, part: { mat: s.part.mat, pos }, cut: true };
    } catch (err) { return { ...s, cutError: (err         ).message }; }
  });
}

// Symbolic plan item -> concrete item (arcs in radians, CCW from a0 to a1).
export function buildSymbolic(item              , values        , names                   )           {
  const N = (e         ) => num(e, values, names);
  const P = (p              )       => [N(p[0]), N(p[1])];
  // (a symbol marked dashed draws with the dashed line pattern)
  const dash = item.dash === true ? 'dash' : item.dash || undefined;
  switch (item.t) {
    case 'line': return { t: 'line', a: P(item.a), b: P(item.b), w: item.w, dash };
    case 'pl': return { t: 'pl', pts: item.pts.map(P), closed: !!item.closed, w: item.w, dash };
    case 'circle': return { t: 'circle', c: P(item.c), r: N(item.r), w: item.w, dash };
    case 'arc': return { t: 'arc', c: P(item.c), r: N(item.r), a0: (N(item.a0) * Math.PI) / 180, a1: (N(item.a1) * Math.PI) / 180, w: item.w, dash };
    default: throw new ExprError(`Unknown symbolic item "${(item                ).t}"`);
  }
}

// Arc -> polyline (keeps plan items valid under mirroring when the host flips).
// Its angles may be any size (an object's formulas give them): the sweep is brought round to a0 or past it
// within one turn, more than a turn draws as one, and angles too large to subtract draw nothing.
export function arcToPolyline(it                                 )           {
  const TAU = Math.PI * 2;
  let sweep = it.a1 - it.a0;
  if (!Number.isFinite(sweep)) return { t: 'pl', pts: [], closed: false, w: it.w || 'fine', dash: it.dash };
  if (sweep < 0) sweep = ((sweep % TAU) + TAU) % TAU;
  sweep = Math.min(sweep, TAU);
  const a0 = it.a0 % TAU;
  const n = Math.max(6, Math.ceil((sweep / TAU) * 48));
  const pts         = [];
  for (let i = 0; i <= n; i++) { const a = a0 + (sweep * i) / n; pts.push([it.c[0] + Math.cos(a) * it.r, it.c[1] + Math.sin(a) * it.r]); }
  return { t: 'pl', pts, closed: false, w: it.w || 'fine', dash: it.dash };
}

// Full evaluation of a family for a set of input values.
// Returns { values, errors, solids: [{ index, part?, plan?, front?, side?, error?, hidden? }], symbolic: [...] }.
export function evaluateFamily(family             , input         = {})                   {
  const { values, errors } = resolveValues(family, input);
  const names = paramNames(family);
  // (the faces made so far: once the object's forms have MOST_OBJECT_SIDES, the rest are not made)
  let faces = 0;
  const say = (x        ) => x.toLocaleString('en');
  const solids = applyVoids((family.solids || []).map((s, index)              => {
    try {
      if (!bool(s.visible, values, names)) return { index, hidden: true };
      if (faces >= MOST_OBJECT_SIDES) {
        return { index, error: `The object's forms before this one have ${say(faces)} faces, as many as the ${say(MOST_OBJECT_SIDES)} an object may have` };
      }
      const built = buildSolid(s, values, names);
      faces += (built.part?.pos.length ?? 0) / 9;
      return { index, ...built };
    } catch (err) { return { index, error: (err         ).message }; }
  }), family);
  const symbolic = (family.symbolic || []).map((it, index)               => {
    try {
      if (!bool(it.visible, values, names)) return { index, hidden: true };
      return { index, item: buildSymbolic(it, values, names) };
    } catch (err) { return { index, error: (err         ).message }; }
  });
  return { values, errors, solids, symbolic, names };
}
