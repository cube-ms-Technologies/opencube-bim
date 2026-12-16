// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Test helper: several people with the same project open, joined through the loopback server.
import '../harness.mjs';

const { Doc } = await import('../../src/model/doc.js');
const { SyncClient } = await import('../../src/kernel/sync.js');
const { canonical } = await import('../../src/kernel/changes.js');
const { Network, FakeServer, LoopbackProvider } = await import('./loopback.mjs');

/**
 * n copies of the project `base` (a Doc or its JSON), each with its own identity, connected to one
 * server. Returns { net, server, docs, clients, providers, sync(), same(), json(i) }.
 */
export async function openRoom(n, base, { net: netOpts = {}, validate = null, users = null } = {}) {
  const json = JSON.stringify(base.toJSON ? base.toJSON() : base);
  const net = new Network(netOpts);
  const server = new FakeServer(net, { validate });
  const docs = [], clients = [], providers = [];
  for (let i = 0; i < n; i++) {
    const doc = new Doc(JSON.parse(json), { clientId: `usr${i + 1}`, user: users?.[i] || `User ${i + 1}` });
    const provider = new LoopbackProvider(server);
    const client = new SyncClient(doc, provider, { docId: 'room' });
    await client.start();
    docs.push(doc); clients.push(client); providers.push(provider);
  }
  const room = {
    net, server, docs, clients, providers,
    /** Deliver everything that is on its way. */
    sync() { net.run(); return room; },
    json: (i) => canonical(docs[i].toJSON()),
    /** The order of the records in every collection, which is part of what must agree. */
    order: (i) => JSON.stringify(Object.fromEntries(Object.entries(docs[i].c).map(([k, m]) => [k, [...m.keys()]]))),
    /** Do all copies hold the same records, in the same order, with nothing unconfirmed? */
    same() {
      for (let i = 1; i < n; i++) if (room.json(i) !== room.json(0) || room.order(i) !== room.order(0)) return false;
      return docs.every((d) => d.pending.length === 0);
    },
    /** The project as the server's order makes it: its log replayed on a copy nobody edited. */
    replay() {
      const d = new Doc(JSON.parse(json), { clientId: 'oracle', user: 'Oracle' });
      for (const set of server.log) d.applyRemote(structuredClone(set));
      return d;
    },
    /** Where two copies differ (for a failing test's message). */
    diff(a = 0, b = 1) {
      const A = docs[a].toJSON(), B = docs[b].toJSON(), out = [];
      for (const coll of Object.keys(docs[a].c)) {
        for (const id of new Set([...Object.keys(A[coll] || {}), ...Object.keys(B[coll] || {})])) {
          const x = canonical(A[coll]?.[id] ?? null), y = canonical(B[coll]?.[id] ?? null);
          if (x === y) continue;
          const ra = A[coll]?.[id] || {}, rb = B[coll]?.[id] || {};
          const fields = [...new Set([...Object.keys(ra), ...Object.keys(rb)])].filter((f) => canonical(ra[f] ?? null) !== canonical(rb[f] ?? null));
          out.push(`${coll}/${id}: ${fields.map((f) => `${f}: ${canonical(ra[f] ?? null).slice(0, 120)} | ${canonical(rb[f] ?? null).slice(0, 120)}`).join('; ')}`);
        }
      }
      if (!out.length && room.order(a) !== room.order(b)) {
        for (const coll of Object.keys(docs[a].c)) {
          const x = [...docs[a].c[coll].keys()], y = [...docs[b].c[coll].keys()];
          const i = x.findIndex((id, k) => id !== y[k]);
          if (i >= 0) out.push(`the records are the same but ${coll} is in a different order from #${i}: ${x.slice(i, i + 4).join(' ')} | ${y.slice(i, i + 4).join(' ')}`);
        }
      }
      docs.forEach((d, k) => { if (d.pending.length) out.push(`copy ${k} still has ${d.pending.length} unconfirmed change sets (${d.pending.slice(0, 3).map((p) => p.name).join('; ')}); it is at ${d.seq} of ${server.seq}`); });
      return out.slice(0, 8).join('\n');
    },
  };
  return room;
}
