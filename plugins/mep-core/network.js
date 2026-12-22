// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// MEP networks. Runs (ducts, pipes, cable trays, conduits) whose ends meet form nodes; each
// node gets a fitting from what meets there (elbow, transition, tee, cross) and the runs are
// cut back to it. Component connectors (air terminals, equipment, fixtures, sprinklers) join
// runs whose end sits on them. Connected runs and components make systems, named from their
// system type ("Supply Air 2"); flows are worked out by a step added to the network. Tee and cross branches
// start on the main's surface; cable tray tees leave an opening in the main's side wall.
import { v3, runFrame, profileRing, resampleRing, straightStations, elbowStations, halfExtent, isVertical, branchStart, channelWall, stationRing } from '../../src/geometry/sweep3d.js';
import { listed } from '../../src/plugin.js';
import { RUN_CATS, COMP_CATS, mepDef, sectionOf, shapeOf, runOfDomain } from './catalog.js';
                                                                                       
                                                                               
                                                 
                                                     
import { entryIn, hasEnds } from '../../src/plugin/model.js';
                                                        

/** Which system a run belongs to, and what systems are called: what systemAssigner.use is given. */
                                 
                                           
                                                                  
                                                                                                  
                                                      
                                                                      
                                         
                                                       
                                                                                    
                                    
                                   
 

/** A run as the network reads it from its record (runRaw): its centre line, section and system. */
                         
             
              
                    
                                           
                         
                                              
          
          
            
              
                      
                                                                                                                    
            
            
                         
                                                  
               
                       
                                     
              
                
 
/** A run of a network: what runRaw reads, with the frame of its section along it and the section's ring. */
                                                                 
/** A run's end at a node: which run and which end ('a' or 'b'), and the way out of the node along it. */
                                                                           
/** A component's connector on a node: the component, the connector's place in its list, and the connector. */
                                                                       
/** A node: where run ends meet, the ends there and the component connectors on it; i: the order it was made in. */
                                                                                  
/** The nodes of one class of run, found by where they are (clusterer). */
                                                                                                                                          
/** The kinds of fitting. */
                                                                   
/** A piece of a fitting, swept along its stations; noAxis: a cable tray's wall, whose floor carries the line in single-line plans. */
                                                     
/** A fitting at a node: its kind, its class of run, the node, the runs it joins, their system, material and colour, its size, its pieces, and an elbow's angle. */
                                                                                                                                                                                        
/** A system: connected runs and the component connectors on them, its class of run, its system type, its name and its flow (L/s). */
                            
                          
                       
                                     
                 
                  
                                                                     
               
               
 
/** What buildMEP works out for a project (regen.shared('mep')). */
                             
                            
                                                                                    
                                                
                                    
                                   
                                                         
                               
                       
                                                                               
                                              
                                                                   
                               
                                        
                                         
 
/** What is worked out on a network once it is built (networkSteps). */
                                                              

// Which system a run belongs to, and what systems are called, is said by one plugin
// (mep-system-assignment): systemAssigner.use({ ofRun(doc, el), ofConnector(cls), startsWith(cat),
// typesFor(doc, cat), name(systems) }). ofRun, ofConnector and startsWith give a system type's id
// or null; typesFor the system types a class of run can take; name gives each system its name.
// Without one, runs belong to no system.
export const systemAssigner                                                                     = { now: null, use(a) { this.now = a; return () => { if (this.now === a) this.now = null; }; } };

// More worked out on a network once it is built: networkSteps.add(fn(doc, net)), where net is what
// buildMEP returns. A step fills in what it knows: the flow each run carries in net.runFlow (run
// id -> L/s), and the flow of each system in its `flow`.
export const networkSteps = listed             ('mep.network.steps');

const TOL = 2; // mm: ends closer than this share a node
const CONN_TOL = 5; // mm: a run end this close to a connector is connected to it
const NO_SIZE = 100; // mm: the size of a run whose class gives none

// Raw description of a run element: centre line, section and system. The section is what its
// class says (run.section): sized by nominal diameter, by diameter where it is round, or by width
// and height.
export function runRaw(doc     , el                       )         {
  const t                      = doc.type(el.typeId) || {};
  const z0 = doc.elev(el.levelId);
  const A = [el.a[0], el.a[1], z0 + (el.offA ?? 0)];
  const B = [el.b[0], el.b[1], z0 + (el.offB ?? el.offA ?? 0)];
  const s = sectionOf(el.cat), shape = shapeOf(s, t);
  let w        , h        , nominal                = null;
  // (a run's d is its diameter: a number)
  if (s.sizes) { nominal = (el.d                      ) ?? t.d ?? s.d; w = h = s.od(nominal, t); }
  // (a class whose section gives no size: drawn NO_SIZE across, not as nothing)
  else if (shape === 'round') { w = h = (el.d                      ) ?? t.d ?? s.d ?? NO_SIZE; nominal = w; }
  else { w = el.w ?? t.w ?? s.w ?? NO_SIZE; h = el.h ?? t.h ?? s.h ?? NO_SIZE; }
  const sysId = systemAssigner.now?.ofRun(doc, el) ?? null;
  const sys = sysId ? doc.type(sysId) : null;
  const len = v3.dist(A, B);
  const dir = len > 1e-6 ? v3.mul(v3.sub(B, A), 1 / len) : [1, 0, 0];
  return {
    id: el.id, cat: el.cat, el, t, A, B, dir, len, shape, w, h, nominal,
    bend: t.bend ?? 1, sysId, sys, mat: sys?.mat || t.mat || 'm-galv', color: sys?.color || '#4d5560',
  };
}

// Points within TOL of each other share a cluster (simple spatial hash).
function clusterer(tol        )            {
  const cells = new Map                   ();
  const nodes            = [];
  const key = (x        , y        , z        ) => `${Math.floor(x / (tol * 4))},${Math.floor(y / (tol * 4))},${Math.floor(z / (tol * 4))}`;
  return {
    nodes,
    find(p, create = true) {
      const cx = Math.floor(p[0] / (tol * 4)), cy = Math.floor(p[1] / (tol * 4)), cz = Math.floor(p[2] / (tol * 4));
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) {
        for (const n of cells.get(`${cx + i},${cy + j},${cz + k}`) || []) if (v3.dist(n.p, p) <= tol) return n;
      }
      if (!create) return null;
      const n          = { p: [...p], ends: [], conns: [], i: nodes.length };
      nodes.push(n);
      const kk = key(p[0], p[1], p[2]);
      entryIn(cells, kk, () => []).push(n);
      return n;
    },
    // The first node made (lowest index) within r of p, looking only in the cells around p.
    near(p, r) {
      const c = tol * 4, reach = Math.ceil(r / c);
      const cx = Math.floor(p[0] / c), cy = Math.floor(p[1] / c), cz = Math.floor(p[2] / c);
      let best                 = null;
      for (let i = -reach; i <= reach; i++) for (let j = -reach; j <= reach; j++) for (let k = -reach; k <= reach; k++) {
        for (const n of cells.get(`${cx + i},${cy + j},${cz + k}`) || []) if ((!best || n.i < best.i) && v3.dist(n.p, p) <= r) best = n;
      }
      return best;
    },
  };
}

const sameSection = (a        , b        ) => a.shape === b.shape && Math.abs(a.w - b.w) < 0.5 && Math.abs(a.h - b.h) < 0.5;

// Build everything for a document. `compGeo(el)` returns a component's geometry with
// world-space connectors `conns: [{ p, dir, domain, cls, size, name }]`.
export function buildMEP(doc     , compGeo                                       )             {
  const runs = new Map                ();
  const comps                  = [];
  for (const el of doc.elements()) {
    if (RUN_CATS.has(el.cat) && hasEnds(el)) { const R = runRaw(doc, el); if (R.len > 1) runs.set(el.id, R          ); }
    else if (COMP_CATS.has(el.cat)) comps.push(el);
  }
  const clusters                               = {};
  const nodeOf = new Map                 (); // `${id}:a|b` -> node
  joinEnds(runs, clusters, nodeOf);
  const compConns = attachConnectors(comps, compGeo, clusters);
  frameRuns(runs, nodeOf);
  const { trims, fittings } = fitNodes(runs, clusters);
  const { systems, sysOf } = systemsOf(doc, runs, clusters, compConns);

  // what else is worked out on the network, by whoever added a step (the flows)
  const net             = { runs, trims, fittings, nodeOf, systems, sysOf, runFlow: new Map(), clusters };
  for (const step of networkSteps.all()) step(doc, net);
  return net;
}

// The ends of runs of a class that meet are one node.
function joinEnds(runs                     , clusters                              , nodeOf                      ) {
  for (const R of runs.values()) {
    let cl = clusters[R.cat];
    if (!cl) { cl = clusterer(TOL); clusters[R.cat] = cl; }
    for (const which of ['a', 'b']) {
      const P = which === 'a' ? R.A : R.B;
      const n = cl.find(P);
      if (!n) continue;
      const out = which === 'a' ? R.dir : v3.mul(R.dir, -1);
      n.ends.push({ id: R.id, which, out, R });
      nodeOf.set(`${R.id}:${which}`, n);
    }
  }
}

// The connectors of components join the nodes of the class of run that serves their domain.
function attachConnectors(comps                 , compGeo                                       , clusters                              ) {
  const compConns = new Map                     ();
  const runOf = new Map                            ();
  for (const el of comps) {
    const g = compGeo(el);
    if (!g?.conns) continue;
    compConns.set(el.id, g.conns);
    g.conns.forEach((c, idx) => {
      if (!runOf.has(c.domain)) runOf.set(c.domain, runOfDomain(c.domain));
      const cat = runOf.get(c.domain);
      const cl = cat && clusters[cat];
      if (!cl) return;
      // the nearby cells only: scanning every node for every connector took seconds on a large import
      const n = cl.near(c.p, CONN_TOL);
      if (n) n.conns.push({ compId: el.id, idx, c });
    });
  }
  return compConns;
}

// Each run's frame and ring: horizontal and sloped runs first, vertical ones from a neighbour they turn from.
function frameRuns(runs                     , nodeOf                      ) {
  for (const R of runs.values()) if (!isVertical(R.dir)) R.f = runFrame(R.dir);
  for (const R of runs.values()) {
    if (R.f) continue;
    let hint              = null;
    for (const which of ['a', 'b']) {
      const n = nodeOf.get(`${R.id}:${which}`);
      const nb = n?.ends.find((e) => e.id !== R.id && e.R.f && !isVertical(e.R.dir));
      if (nb) { hint = nb.R.f.u; break; }
    }
    R.f = runFrame(R.dir, hint);
  }
  for (const R of runs.values()) R.ring = profileRing(R.shape, R.w, R.h, R.shape === 'round' ? (R.w < 60 ? 10 : 16) : 0);
}

// The fittings at the nodes: a transition or an elbow where two runs meet, a tee or a cross where three
// or four do; and how far each run's ends are cut back for them.
function fitNodes(runs                     , clusters                              ) {
  const trims = new Map([...runs.keys()].map((id)                                      => [id, { a: 0, b: 0 }]));
  const fittings = new Map                   (); // owner run id -> [fitting]
  const setTrim = (e        , L        ) => { const R = e.R, at = trims.get(R.id); if (at) at[e.which] = Math.min(L, R.len * 0.48); };
  const trimAt = (e        ) => trims.get(e.id)?.[e.which] ?? 0;
  const addFitting = (ends          , fit         ) => {
    const owner = ends.map((e) => e.id).sort()[0];
    entryIn(fittings, owner, () => []).push(fit);
  };
  const fittingBase = (n         , ends          , kind             )          => {
    const R = ends[0].R;
    return { kind, cat: R.cat, node: n.p, ends: ends.map((e) => e.id), sysId: R.sysId, mat: R.mat, color: R.color, size: sizeLabel(R), pieces: [] };
  };
  const fit          = { trimAt, setTrim, addFitting, fittingBase };
  for (const cat of Object.keys(clusters)) {
    for (const n of clusters[cat].nodes) {
      if (n.ends.length === 2) fitTwo(n, n.ends, fit);
      else if (n.ends.length === 3 || n.ends.length === 4) fitJunction(n, n.ends, fit);
    }
  }
  return { trims, fittings };
}

/** What the fittings are made with: the trims of the runs' ends, and fittings added at a node. */
                   
                                         
                            
                                      
                                                 
                                                                      
 

// Two runs at a node: a transition between two sizes in line, or an elbow.
function fitTwo(n         , ends          , { trimAt, setTrim, addFitting, fittingBase }         ) {
  const [e1, e2] = ends;
  const d = v3.dot(e1.out, e2.out);
  if (d < -0.9995) {
    if (sameSection(e1.R, e2.R)) return;
    // transition between two sizes
    const Lt = Math.max(150, 1.2 * Math.abs(Math.max(e1.R.w, e1.R.h) - Math.max(e2.R.w, e2.R.h)));
    setTrim(e1, Lt / 2); setTrim(e2, Lt / 2);
    const P1 = v3.add(n.p, v3.mul(e1.out, trimAt(e1)));
    const P2 = v3.add(n.p, v3.mul(e2.out, trimAt(e2)));
    const k = Math.max(e1.R.ring.length, e2.R.ring.length);
    const fit = fittingBase(n, ends, 'transition');
    fit.size = `${sizeLabel(e1.R)}-${sizeLabel(e2.R)}`;
    fit.pieces.push(straightStations(P1, P2, e1.R.f, resampleRing(e1.R.ring, k), resampleRing(e2.R.ring, k)));
    addFitting(ends, fit);
    return;
  }
  if (d > 0.999) return; // doubled back on itself: leave as is
  // elbow: travel in along run 1, out along run 2
  const t1 = v3.mul(e1.out, -1), t2 = e2.out;
  const bendDir = v3.norm(v3.sub(t2, v3.mul(t1, v3.dot(t2, t1))));
  const W = 2 * halfExtent(e1.R.f, e1.R.w, e1.R.h, bendDir);
  let Rb = Math.max(e1.R.bend * W, W * 0.5 + 1);
  const alpha = Math.acos(Math.max(-1, Math.min(1, v3.dot(e1.out, e2.out))));
  const room = 0.48 * Math.min(e1.R.len, e2.R.len);
  // (no tighter than half the section across the bend, though, where a run is too short for it: inside
  // that, the inside of the bend would fold through itself. The elbow then reaches past the short run)
  if (Rb / Math.tan(alpha / 2) > room) Rb = Math.max(room * Math.tan(alpha / 2), W * 0.5 + 1);
  // the elbow starts with run 1's frame, oriented along the direction of travel
  const el = elbowStations(n.p, t1, t2, Rb, e1.R.f, e1.R.ring);
  setTrim(e1, el.L); setTrim(e2, el.L);
  const fit = fittingBase(n, ends, 'elbow');
  fit.angle = Math.PI - alpha;
  fit.pieces.push(el.stations);
  addFitting(ends, fit);
}

// Three or four runs at a node: a tee or a cross, its main the most opposite pair, the rest branches.
function fitJunction(n         , ends          , { trimAt, setTrim, addFitting, fittingBase }         ) {
  let mi = 0, mj = 1, best = 2;
  for (let i = 0; i < ends.length; i++) for (let j = i + 1; j < ends.length; j++) {
    const d = v3.dot(ends[i].out, ends[j].out);
    if (d < best) { best = d; mi = i; mj = j; }
  }
  const main = [ends[mi], ends[mj]];
  const branches = ends.filter((_, i) => i !== mi && i !== mj);
  const big = main[0].R.w * main[0].R.h >= main[1].R.w * main[1].R.h ? main[0] : main[1];
  const md = v3.norm(v3.sub(main[1].out, main[0].out));
  // the main's piece covers where every branch lands on it (wider for angled branches)
  const starts = branches.map((b) => branchStart(n.p, big.R, b.out, b.R.f, b.R.ring));
  let Lm = 0;
  for (const st of starts) for (const q of stationRing(st)) Lm = Math.max(Lm, Math.abs(v3.dot(v3.sub(q, n.p), md)) + 50);
  const fit = fittingBase(n, ends, ends.length === 3 ? 'tee' : 'cross');
  for (const e of main) setTrim(e, Lm);
  const P0 = v3.add(n.p, v3.mul(main[0].out, trimAt(main[0])));
  const P1 = v3.add(n.p, v3.mul(main[1].out, trimAt(main[1])));
  const k = Math.max(main[0].R.ring.length, main[1].R.ring.length);
  const openTray = main.every((e) => e.R.shape === 'channel') && branches.every((b) => Math.abs(v3.dot(b.out, big.R.f.v)) < 0.2);
  if (openTray) fit.pieces.push(...trayTeeBody(n.p, P0, P1, big.R.f, main[0].R, main[1].R, branches));
  else fit.pieces.push(straightStations(P0, P1, big.R.f, resampleRing(main[0].R.ring, k), resampleRing(main[1].R.ring, k)));
  branches.forEach((b, i) => {
    // the branch's stub reaches 50 past its farthest point on the main
    const st = starts[i];
    const Lb = Math.max(...stationRing(st).map((q) => v3.dot(v3.sub(q, n.p), b.out))) + 50;
    setTrim(b, Lb);
    const Q = v3.add(n.p, v3.mul(b.out, trimAt(b)));
    fit.pieces.push([st, { p: Q, f: b.R.f, ring: b.R.ring }]);
  });
  fit.size = `${sizeLabel(big.R)}-${branches.map((b) => sizeLabel(b.R)).join('-')}`;
  addFitting(ends, fit);
}

// The systems: what is joined is one system, named after its class or by whoever assigns systems.
function systemsOf(doc     , runs                     , clusters                              , compConns                          ) {
  const parent = new Map                ();
  const find = (x        ) => {
    for (let up = parent.get(x) ?? x; up !== x; up = parent.get(x) ?? x) { const top = parent.get(up) ?? up; parent.set(x, top); x = top; }
    return x;
  };
  const unite = (a        , b        ) => { const ra = find(a), rb = find(b); if (ra !== rb) parent.set(ra, rb); };
  // components join a network per connector, so an FCU can sit in supply, return and piping
  const memberKey = (compId        , idx        ) => `${compId}#${idx}`;
  for (const id of runs.keys()) parent.set(id, id);
  for (const cat of Object.keys(clusters)) {
    for (const n of clusters[cat].nodes) {
      for (let i = 1; i < n.ends.length; i++) unite(n.ends[0].id, n.ends[i].id);
      for (const c of n.conns) { const k = memberKey(c.compId, c.idx); parent.set(k, k); if (n.ends.length) unite(k, n.ends[0].id); }
    }
  }
  const groups = new Map                                             ();
  for (const key of parent.keys()) {
    const r = find(key);
    let gr = groups.get(r);
    if (!gr) { gr = { runs: [], conns: [] }; groups.set(r, gr); }
    (runs.has(key) ? gr.runs : gr.conns).push(key);
  }
  const systems              = [];
  const sysOf = new Map                                 (); // run id -> system; component id -> [systems]
  for (const gr of groups.values()) {
    const rs = gr.runs.map((id) => runs.get(id)).filter((R) => R !== undefined);
    const cat = rs[0]?.cat;
    const votes = new Map                ();
    for (const R of rs) if (R.sysId) votes.set(R.sysId, (votes.get(R.sysId) || 0) + 1);
    let sysId = [...votes.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || null;
    const conns = gr.conns.map((k) => { const [compId, idx] = k.split('#'); return { compId, idx: Number(idx), c: compConns.get(compId)?.[Number(idx)] }; });
    if (!sysId && conns.length) sysId = systemAssigner.now?.ofConnector(conns[0].c?.cls) ?? null;
    const s = { cat, sysId, sys: sysId ? doc.type(sysId) : null, runs: gr.runs, comps: [...new Set(conns.map((c) => c.compId))], conns, flow: 0 }             ;
    systems.push(s);
    for (const id of gr.runs) sysOf.set(id, s);
    for (const c of conns) { if (!sysOf.has(c.compId)) sysOf.set(c.compId, []); (sysOf.get(c.compId)               ).push(s); }
  }
  // names, in a stable order: runs of a class without systems (trays, conduits) are named after
  // their class; the rest by whoever assigns systems, and "Unassigned" until then
  const order = (s           ) => [...s.runs, ...s.comps].sort()[0] || '';
  systems.sort((a, b) => order(a).localeCompare(order(b)));
  for (const s of systems) s.name = s.cat && !mepDef(s.cat).systems ? `${mepDef(s.cat).one} Run` : 'Unassigned';
  systemAssigner.now?.name(systems);

  return { systems, sysOf };
}

// The main of a cable tray tee or cross: its floor, the side wall away from the branches, and
// the wall on a branch's side in pieces either side of the branch's clear width, so the trays
// open into each other. P0, P1 are the main's ends, sections M0, M1: a reducing tee keeps the
// larger section where the branches land and tapers to the smaller one beyond them. Pieces lie
// along the axis through N, in frame f.
function trayTeeBody(N      , P0      , P1      , f       , M0        , M1        , branches          )          {
  const Wb = Math.max(M0.w, M1.w) / 2, Hb = Math.max(M0.h, M1.h) / 2;
  const t = channelWall(2 * Wb, 2 * Hb);
  const axis = v3.norm(v3.sub(P1, P0));
  const a0 = v3.dot(v3.sub(P0, N), axis), a1 = v3.dot(v3.sub(P1, N), axis);
  // where the branches land on the main (outer widths), at the larger section
  const land = (b        ) => { const c = Math.abs(v3.dot(b.out, f.u)); if (c < 0.2) return null; const mid = (v3.dot(b.out, axis) * Wb) / c; const half = b.R.w / 2 / c; return [mid - half, mid + half]; };
  const spans = branches.map(land).filter(Boolean)              ;
  const lo = Math.max(a0, Math.min(0, ...spans.map((x) => x[0]))), hi = Math.min(a1, Math.max(0, ...spans.map((x) => x[1])));
  const sz = (a        , x0        , x1        , big        ) => (a < lo ? x0 + (big - x0) * ((a - a0) / Math.max(lo - a0, 1e-6)) : a > hi ? big + (x1 - big) * ((a - hi) / Math.max(a1 - hi, 1e-6)) : big);
  const Wat = (a        ) => sz(a, M0.w / 2, M1.w / 2, Wb), Hat = (a        ) => sz(a, M0.h / 2, M1.h / 2, Hb);
  const at = (a        ) => v3.add(N, v3.mul(axis, a));
  // stations at the ends and at the kinks between them
  const taper = Math.abs(M0.w - M1.w) > 0.5 || Math.abs(M0.h - M1.h) > 0.5;
  const piece = (s0        , s1        , ring                       ) => {
    const ks = [s0, ...(taper ? [lo, hi] : []).filter((x) => x > s0 + 0.5 && x < s1 - 0.5), s1].sort((x, y) => x - y);
    const st        = ks.map((a) => ({ p: at(a), f, ring: ring(a) }));
    st.noAxis = true;
    return st;
  };
  const pieces          = [];
  const floor = piece(a0, a1, (a) => { const W = Wat(a), H = Hat(a); return [[-W, -H], [W, -H], [W, -H + t], [-W, -H + t]]; });
  floor.noAxis = false; // the main's centre line in single-line plans
  pieces.push(floor);
  for (const side of [1, -1]) {
    const ring = (a        ) => {
      const W = Wat(a), H = Hat(a);
      return side > 0 ? [[W - t, -H + t], [W, -H + t], [W, H], [W - t, H]] : [[-W, -H + t], [-W + t, -H + t], [-W + t, H], [-W, H]];
    };
    // openings: where each branch on this side crosses the wall line, its inner width along the wall
    const gaps             = [];
    for (const b of branches) {
      const c = v3.dot(b.out, f.u);
      if (Math.sign(c) !== side || Math.abs(c) < 0.2) continue;
      const mid = (v3.dot(b.out, axis) * Wb) / Math.abs(c);
      const half = Math.max(0, b.R.w / 2 - channelWall(b.R.w, b.R.h)) / Math.abs(c);
      gaps.push([mid - half, mid + half]);
    }
    gaps.sort((x, y) => x[0] - y[0]);
    let s = a0;
    for (const [g0, g1] of gaps) {
      if (g0 > s + 0.5) pieces.push(piece(s, Math.min(g0, a1), ring));
      s = Math.max(s, g1);
    }
    if (a1 > s + 0.5) pieces.push(piece(s, a1, ring));
  }
  return pieces;
}

// What a run's size reads: its nominal diameter where its class is sized by one.
export function sizeLabel(R                                                                              ) {
  if (sectionOf(R.cat).sizes) return `${R.nominal}ø`;
  if (R.shape === 'round') return `${Math.round(R.w)}ø`;
  return `${Math.round(R.w)}x${Math.round(R.h)}`;
}
