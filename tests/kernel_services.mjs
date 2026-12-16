// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The services around the document: node tests/kernel_services.mjs
//
// Presence (who is where, never part of the document), the document store (snapshots, named
// versions, change sets since a sequence number), the change log, and the sync client's
// handling of what arrives out of order.
import './harness.mjs';

const { Doc } = await import('../src/model/doc.js');
const { newProject } = await import('../src/model/template.js');
const { Presence, NoopPresenceProvider, colourOf } = await import('../src/kernel/presence.js');
const { LocalDocumentStore, memoryKV } = await import('../src/kernel/store.js');
const { NoopSyncProvider, SyncClient, wireSet } = await import('../src/kernel/sync.js');
const { ChangeLog } = await import('../src/kernel/changelog.js');
const { canonical } = await import('../src/kernel/changes.js');
const { openRoom } = await import('./collab/room.mjs');

let fails = 0;
const ok = (c, msg) => { if (c) console.log('PASS', msg); else { fails++; console.log('FAIL', msg); } };

const base = newProject({ clientId: 'svc001', user: 'Base' });
const L1 = base.levels()[0].id;
let wallId;
base.run('Wall', () => { wallId = base.addEl({ cat: 'wall', typeId: 'wt-gen200', levelId: L1, a: [0, 0], b: [6000, 0], height: 3000 }).id; });

// ---------------------------------------------------------------- presence
{
  const r = await openRoom(3, base, { users: ['Asha', 'Ben', 'Chen'] });
  const sets = [];
  r.docs.forEach((d) => { d.bus.on('commit', (s) => sets.push(s)); });
  const before = r.json(0);
  const P = r.docs.map((d, i) => new Presence({ id: d.origin, user: d.user, provider: r.providers[i].presence(d.origin) }));
  r.sync();
  ok(P[0].peers.size === 2 && P[1].peers.get(r.docs[0].origin).user === 'Asha', 'each person sees the others who have the project open');
  let heard = 0;
  P[1].on(() => heard++);
  P[0].set({ view: 'v-plan1', selection: [wallId], tool: 'wall', cursor: { view: 'v-plan1', x: 1200, y: 800 }, editing: 'v-plan1' });
  r.sync();
  const seen = P[1].peers.get(r.docs[0].origin);
  ok(seen.view === 'v-plan1' && seen.selection[0] === wallId && seen.tool === 'wall' && seen.cursor.x === 1200 && seen.editing === 'v-plan1' && heard > 0, 'their active view, selection, pointer, tool and what they are editing travel to the others');
  ok(P[1].inView('v-plan1').length === 1 && P[1].inView('v-plan1')[0].user === 'Asha' && P[1].inView('v-other').length === 0, 'a view can ask who else is looking at it');
  ok(P[2].selectedBy(wallId).map((p) => p.user).join() === 'Asha' && P[2].selectedBy('nothing').length === 0, 'and who has an element selected');
  ok(seen.colour === colourOf(r.docs[0].origin) && /^#[0-9a-f]{6}$/.test(seen.colour) && P[2].peers.get(r.docs[0].origin).colour === seen.colour, 'a person has the same colour on every screen');
  ok(r.json(0) === before && r.same() && sets.length === 0 && r.server.log.length === 0, 'none of it is written to the document: no change set, nothing to save or undo');
  P[0].close();
  r.sync();
  ok(P[1].peers.size === 1 && !P[1].peers.has(r.docs[0].origin), 'someone who leaves is gone from the others\' screens');
  const alone = new Presence({ id: 'x', user: 'Solo' });
  alone.set({ view: 'v1', selection: ['a'] });
  ok(alone.provider instanceof NoopPresenceProvider && alone.peers.size === 0 && alone.local.view === 'v1', 'with no provider there is simply nobody else');
}

// ---------------------------------------------------------------- the document store
{
  const store = new LocalDocumentStore(memoryKV());
  ok(await store.load('p1') === null && (await store.listVersions('p1')).length === 0, 'an empty store has no snapshot and no versions');
  const d = new Doc(JSON.parse(JSON.stringify(base.toJSON())), { clientId: 'store1', user: 'Asha' });
  await store.saveSnapshot('p1', JSON.stringify(d.toJSON()), { seq: 4, user: 'Asha', time: 1000 });
  d.run('Raise', () => d.setEl(wallId, { height: 4000 }));
  const v1 = await store.saveSnapshot('p1', d.toJSON(), { name: 'Before review', seq: 5, user: 'Asha', time: 2000 });
  d.run('Raise more', () => d.setEl(wallId, { height: 5000 }));
  const v2 = await store.saveSnapshot('p1', d.toJSON(), { name: 'After review', seq: 6, user: 'Ben', time: 3000 });
  await store.saveSnapshot('p1', JSON.stringify(d.toJSON()), { seq: 6, user: 'Ben', time: 3500 });
  const list = await store.listVersions('p1');
  ok(list.length === 2 && list[0].id === v2.id && list[0].name === 'After review' && list[0].user === 'Ben' && list[0].time === 3000 && list[1].name === 'Before review' && list[1].seq === 5 && list[1].size > 100, 'named versions are listed newest first with who, when and the sequence number');
  const old = await store.loadVersion('p1', v1.id);
  ok(new Doc(JSON.parse(old.snapshot), { clientId: 'store2' }).el(wallId).height === 4000 && old.name === 'Before review', 'a named version opens as the project was then');
  const cur = await store.load('p1');
  ok(cur.seq === 6 && cur.user === 'Ben' && new Doc(JSON.parse(cur.snapshot), { clientId: 'store3' }).el(wallId).height === 5000, 'an unnamed save replaces the latest snapshot (the autosave)');
  await store.appendChanges('p1', [{ txId: 'a', seq: 6, ops: [] }, { txId: 'b', seq: 7, ops: [] }, { txId: 'c', seq: 8, ops: [] }]);
  ok((await store.load('p1')).changes.map((s) => s.txId).join() === 'b,c' && (await store.load('p1', { afterSeq: 7 })).changes.map((s) => s.txId).join() === 'c', 'load gives the snapshot and the change sets sequenced after it (or after a given number)');
  await store.saveSnapshot('p1', JSON.stringify(d.toJSON()), { seq: 8 });
  ok((await store.load('p1')).changes.length === 0, 'change sets a new snapshot already holds are let go');
  await store.deleteVersion('p1', v1.id);
  ok((await store.listVersions('p1')).length === 1 && await store.loadVersion('p1', v1.id) === null && await store.loadVersion('p1', 'nope') === null, 'a version can be deleted');
  ok((await store.listVersions('p2')).length === 0 && await store.load('p2') === null, 'documents are kept apart');
  // an autosave in the older form: { json, name, time, elements }
  const kv = memoryKV();
  await kv.set('autosave', { json: JSON.stringify(base.toJSON()), name: 'Old Project', time: 5, elements: 3 });
  const legacy = await new LocalDocumentStore(kv).load('autosave');
  ok(legacy.name === 'Old Project' && legacy.seq === 0 && JSON.parse(legacy.snapshot).format === base.toJSON().format, 'an autosave kept by an earlier version of the app is read as it is');
}

// ---------------------------------------------------------------- the sync client
{
  // out of order from the server: applied in sequence order all the same
  const d = new Doc(JSON.parse(JSON.stringify(base.toJSON())), { clientId: 'sync01', user: 'A' });
  const other = new Doc(JSON.parse(JSON.stringify(base.toJSON())), { clientId: 'sync02', user: 'B' });
  const made = [];
  other.bus.on('commit', (s) => made.push(wireSet(s)));
  other.run('one', () => other.setEl(wallId, { height: 3100 }));
  other.run('two', () => other.setEl(wallId, { height: 3200 }));
  other.run('three', () => other.setEl(wallId, { height: 3300, baseOffset: 9 }));
  const fns = {};
  const provider = { connect: async () => {}, send() {}, onRemote: (f) => { fns.remote = f; return () => {}; }, onAck: () => () => {}, onReject: () => () => {}, onState: () => () => {}, disconnect() {} };
  const client = await new SyncClient(d, provider).start();
  fns.remote({ ...made[2], seq: 3 });
  fns.remote({ ...made[1], seq: 2 });
  ok(d.el(wallId).height === 3000 && client.held.size === 2, 'change sets that arrive before an earlier one wait for it');
  fns.remote({ ...made[0], seq: 1 });
  ok(d.el(wallId).height === 3300 && d.el(wallId).baseOffset === 9 && d.seq === 3 && client.held.size === 0, 'and are applied in sequence order once it is there');
  fns.remote({ ...made[1], seq: 2 });
  ok(d.el(wallId).height === 3300, 'one that comes twice is applied once');
  client.stop();
  ok(d.tracking === false, 'a document that stops syncing keeps nothing waiting for a server');

  // with the provider the app ships with, nothing is ever waiting
  const solo = new Doc(JSON.parse(JSON.stringify(base.toJSON())), { clientId: 'sync03', user: 'Solo' });
  solo.run('alone', () => solo.setEl(wallId, { height: 1 }));
  ok(solo.pending.length === 0 && solo.tracking === false && new NoopSyncProvider().state === 'offline', 'a document nobody else is editing keeps no unconfirmed change sets');
}

// ---------------------------------------------------------------- the change log, across people
{
  const r = await openRoom(2, base, { users: ['Asha', 'Ben'] });
  const [A, B] = r.docs;
  const log = new ChangeLog(B);
  A.run('Raise Wall', () => A.setEl(wallId, { height: 4000 }));
  r.sync();
  B.run('Offset Wall', () => B.setEl(wallId, { baseOffset: 100 }));
  const mine = log.whoChanged('elements', wallId);
  ok(mine.user === 'Ben' && mine.seq === null && !mine.remote, 'the log has this person\'s change before the server has confirmed it');
  r.sync();
  ok(mine.seq === 2 && log.recent().map((e) => `${e.user}:${e.name}:${e.seq}:${e.remote}`).join() === 'Ben:Offset Wall:2:false,Asha:Raise Wall:1:true', 'and the sequence number once it has; other people\'s changes are in it too');
  ok(canonical(log.recent()[1].targets) === canonical([`elements/${wallId}`]) && typeof log.recent()[1].time === 'number' && !!log.recent()[1].txId, 'each entry says which records it touched, when, and its id');
  log.dispose();
  A.run('Later', () => A.setEl(wallId, { height: 4100 }));
  r.sync();
  ok(log.recent().length === 2, 'a log that was let go hears no more');
}

console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
