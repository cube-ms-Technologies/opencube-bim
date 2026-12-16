// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Test harness (not part of any edition): a server that orders change sets, and sync and presence
// providers that reach it through a simulated network, all in memory and repeatable.
//
//   const net = new Network({ seed: 7, latency: [5, 60], reorder: 0.3 });
//   const server = new FakeServer(net);
//   const a = new LoopbackProvider(server), b = new LoopbackProvider(server);
//   await new SyncClient(docA, a).start(); await new SyncClient(docB, b).start();
//   ... edit docA and docB ...
//   net.run();            // deliver everything that is on its way
//
// latency: [min, max] in simulated milliseconds for every message. reorder: the chance that a
// message from the server is held back longer, so it arrives after later ones (what one client
// sends keeps its order, as it would on one connection). A provider can drop() its connection
// (what is on its way in either direction is lost) and connect again later.

/** A small repeatable random generator (mulberry32). */
export function rng(seed = 1) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class Network {
  constructor({ seed = 1, latency = [1, 1], reorder = 0 } = {}) {
    this.rand = rng(seed);
    this.latency = latency;
    this.reorder = reorder;
    this.now = 0;
    this.queue = []; // { at, n, fn }
    this.n = 0;
  }
  delay(mayReorder) {
    const [lo, hi] = this.latency;
    let d = lo + this.rand() * (hi - lo);
    if (mayReorder && this.reorder && this.rand() < this.reorder) d += hi * (1 + this.rand() * 3);
    return d;
  }
  /** Run fn after `delay` simulated milliseconds. */
  at(delay, fn) { this.queue.push({ at: this.now + delay, n: this.n++, fn }); }
  /** Deliver the next message. Returns false when nothing is on its way. */
  step() {
    if (!this.queue.length) return false;
    let k = 0;
    for (let i = 1; i < this.queue.length; i++) {
      const a = this.queue[i], b = this.queue[k];
      if (a.at < b.at || (a.at === b.at && a.n < b.n)) k = i;
    }
    const [ev] = this.queue.splice(k, 1);
    this.now = Math.max(this.now, ev.at);
    ev.fn();
    return true;
  }
  /** Deliver everything, including what the deliveries send in turn. */
  run(max = 1e6) { let n = 0; while (n < max && this.step()) n++; return n; }
  /** Deliver what arrives within the next `ms` simulated milliseconds. */
  runFor(ms) {
    const until = this.now + ms;
    for (;;) {
      const next = this.queue.reduce((m, e) => Math.min(m, e.at), Infinity);
      if (next > until) break;
      this.step();
    }
    this.now = until;
  }
}

/**
 * The authority that orders change sets. validate(set) may return a reason to refuse one (the
 * sender then gets onReject). A change set sent twice (same txId) is sequenced once.
 */
export class FakeServer {
  constructor(net = new Network(), { validate = null } = {}) {
    this.net = net;
    this.validate = validate;
    this.seq = 0;
    this.log = [];          // sequenced change sets, in order
    this.seen = new Map();  // txId -> seq
    this.conns = new Set();
    this.presence = new Map(); // presence id -> state
  }

  submit(conn, set) {
    const known = this.seen.get(set.txId);
    if (known) { conn.toClient(() => conn.ack?.(set.txId, known), false); return; }
    const reason = this.validate?.(set);
    if (reason) { conn.toClient(() => conn.reject?.(set.txId, reason), false); return; }
    const seq = ++this.seq;
    const sequenced = { ...set, seq };
    this.log.push(sequenced);
    this.seen.set(set.txId, seq);
    for (const c of this.conns) {
      if (c === conn) c.toClient(() => c.ack?.(set.txId, seq), true);
      else c.toClient(() => c.remote?.(structuredClone(sequenced)), true);
    }
  }

  since(seq) { return this.log.filter((s) => s.seq > seq).map((s) => structuredClone(s)); }

  setPresence(conn, id, state) {
    if (state) this.presence.set(id, state); else this.presence.delete(id);
    for (const c of this.conns) if (c !== conn) c.toClient(() => c.peer?.(id, state ? structuredClone(state) : null), false);
  }
}

/** A SyncProvider (src/kernel/sync.js) whose server is a FakeServer in the same process. */
export class LoopbackProvider {
  constructor(server) {
    this.server = server;
    this.net = server.net;
    this.state = 'offline';
    this.epoch = 0; // a new connection each time: what was on its way on the old one is lost
    this.fn = { remote: new Set(), ack: new Set(), reject: new Set(), state: new Set() };
    this.lastUp = 0;
    const emit = (k, ...args) => { for (const f of [...this.fn[k]]) f(...args); };
    this.remote = (set) => emit('remote', set);
    this.ack = (txId, seq) => emit('ack', txId, seq);
    this.reject = (txId, reason) => emit('reject', txId, reason);
  }
  setState(s) { this.state = s; for (const f of [...this.fn.state]) f(s); }

  // server -> this client, after the network's delay, unless the connection is gone by then
  toClient(fn, mayReorder) {
    const epoch = this.epoch;
    this.net.at(this.net.delay(mayReorder), () => { if (this.state === 'connected' && this.epoch === epoch) fn(); });
  }
  // this client -> server: in the order sent
  toServer(fn) {
    const epoch = this.epoch;
    const at = Math.max(this.net.now + this.net.delay(false), this.lastUp + 0.001);
    this.lastUp = at;
    this.net.at(at - this.net.now, () => { if (this.state === 'connected' && this.epoch === epoch) fn(); });
  }

  async connect(_docId, { since = 0 } = {}) {
    this.epoch++;
    this.setState('connecting');
    this.server.conns.add(this);
    this.state = 'connected';
    // catching up: everything sequenced since, in order (this client's own sets come back too)
    for (const set of this.server.since(since)) this.remote(set);
    for (const [id, state] of this.server.presence) this.peer?.(id, structuredClone(state));
    this.setState('connected');
  }
  send(set) { if (this.state === 'connected') this.toServer(() => this.server.submit(this, structuredClone(set))); }
  onRemote(fn) { this.fn.remote.add(fn); return () => this.fn.remote.delete(fn); }
  onAck(fn) { this.fn.ack.add(fn); return () => this.fn.ack.delete(fn); }
  onReject(fn) { this.fn.reject.add(fn); return () => this.fn.reject.delete(fn); }
  onState(fn) { this.fn.state.add(fn); return () => this.fn.state.delete(fn); }
  /** The connection is lost: nothing on its way arrives. */
  drop() { this.epoch++; this.server.conns.delete(this); this.setState('offline'); }
  disconnect() { this.drop(); }

  /** A presence provider (src/kernel/presence.js) on the same connection. */
  presence(id) {
    const fns = new Set();
    this.peer = (pid, state) => { for (const f of [...fns]) f(pid, state); };
    return {
      send: (state) => { if (this.state === 'connected') this.toServer(() => this.server.setPresence(this, id, state)); },
      onPeer: (fn) => { fns.add(fn); return () => fns.delete(fn); },
      close: () => { fns.clear(); },
    };
  }
}

/**
 * Two browser tabs on one machine as each other's server-less peers, for trying things by hand
 * during development: the tab that sequences is whichever holds the lock named after the
 * document. Not used by the tests.
 */
export class BroadcastChannelProvider {
  constructor(name = 'opencube-dev-sync') {
    this.name = name;
    this.fn = { remote: new Set(), ack: new Set(), reject: new Set(), state: new Set() };
    this.log = [];
    this.seen = new Map();
    this.leader = false;
  }
  async connect(docId, { since = 0 } = {}) {
    this.ch = new BroadcastChannel(`${this.name}:${docId}`);
    navigator.locks?.request(`${this.name}:${docId}`, () => { this.leader = true; return new Promise(() => {}); });
    this.ch.onmessage = ({ data }) => {
      if (data.t === 'submit' && this.leader) this.sequence(data.set);
      else if (data.t === 'seq') { this.log[data.set.seq - 1] = data.set; for (const f of this.fn.remote) f(data.set); }
      else if (data.t === 'since' && this.leader) for (const set of this.log.filter((s) => s && s.seq > data.since)) this.ch.postMessage({ t: 'seq', set });
    };
    this.ch.postMessage({ t: 'since', since });
    for (const f of this.fn.state) f('connected');
  }
  sequence(set) {
    if (this.seen.has(set.txId)) return;
    const s = { ...set, seq: this.log.length + 1 };
    this.log.push(s);
    this.seen.set(set.txId, s.seq);
    this.ch.postMessage({ t: 'seq', set: s });
    for (const f of this.fn.remote) f(s);
  }
  send(set) { if (this.leader) this.sequence(set); else this.ch?.postMessage({ t: 'submit', set }); }
  onRemote(fn) { this.fn.remote.add(fn); return () => this.fn.remote.delete(fn); }
  onAck(fn) { this.fn.ack.add(fn); return () => this.fn.ack.delete(fn); }
  onReject(fn) { this.fn.reject.add(fn); return () => this.fn.reject.delete(fn); }
  onState(fn) { this.fn.state.add(fn); return () => this.fn.state.delete(fn); }
  disconnect() { this.ch?.close(); for (const f of this.fn.state) f('offline'); }
}
