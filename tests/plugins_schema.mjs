// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// A plugin's schema version: node tests/plugins_schema.mjs
//
// A plugin says which version of its records it writes. A saved project records which plugins wrote
// it; an older project is brought up to date by the plugin when it is opened; records written by a
// newer version of the plugin are kept and shown, and are not changed here (what others change in
// them still arrives).
import './harness.mjs';

const { plugins, registerPlugin } = await import('../src/kernel/plugins.js');
const { Doc } = await import('../src/model/doc.js');
const { newProject } = await import('../src/model/template.js');
const { wireSet } = await import('../src/kernel/sync.js');

let fails = 0;
const ok = (c, msg) => { if (c) console.log('PASS', msg); else { fails++; console.log('FAIL', msg); } };
const throws = (fn) => { try { fn(); return false; } catch { return true; } };

// a plugin at the second version of its records: a crate's `w` became `width`
const migrated = [];
registerPlugin({
  id: 'test-crates',
  version: '2.3.0',
  schemaVersion: 2,
  requires: ['kernel'],
  migrate(json, from) {
    migrated.push(from);
    for (const [id, el] of Object.entries(json.elements || {})) {
      if (el.cat !== 'crate' || el.w === undefined) continue;
      const { w, ...rest } = el;
      json.elements[id] = { ...rest, width: w }; // replaced, not changed in place: records may be frozen
    }
  },
  activate(api) {
    api.categories.register('crate', { label: 'Crates', one: 'Crate', group: 'model' });
    api.regen.register('crate', { geometry: (_r, el) => ({ z0: 0, z1: 1000, bbox: { minX: el.p[0], minY: el.p[1], maxX: el.p[0] + (el.width || 0), maxY: el.p[1] + 500 }, sig: `${el.p}|${el.width}` }) });
  },
});
await plugins.activate(['test-crates']);

ok(throws(() => registerPlugin({ id: 'bad-zero', schemaVersion: 0, activate() {} })) && throws(() => registerPlugin({ id: 'bad-half', schemaVersion: 1.5, activate() {} }))
  && throws(() => registerPlugin({ id: 'bad-text', schemaVersion: '2', activate() {} })) && throws(() => registerPlugin({ id: 'bad-migrate', migrate: 3, activate() {} }))
  && registerPlugin({ id: 'plain', activate() {} }).schemaVersion === 1,
  'registerPlugin: schemaVersion is a whole number from 1 up, and 1 when it is not said');
ok(plugins.active().find((p) => p.id === 'test-crates')?.schemaVersion === 2 && plugins.active().every((p) => Number.isInteger(p.schemaVersion)), 'plugins.active(): each plugin with its schemaVersion');

// a project says which plugins wrote it
const doc = newProject({ clientId: 'sch001', user: 'Test' });
const [L1] = doc.levels();
let crate, wall;
doc.run('crate', () => {
  crate = doc.addEl({ cat: 'crate', levelId: L1.id, p: [0, 0], width: 800 });
  wall = doc.addEl({ cat: 'wall', typeId: doc.defaultType('wall').id, a: [0, 5000], b: [4000, 5000], baseLevel: L1.id, baseOffset: 0, topLevel: '', height: 3000 });
});
const saved = JSON.parse(JSON.stringify(doc.toJSON()));
const by = saved.meta.plugins?.by || {};
ok(by['test-crates']?.schema === 2 && by['test-crates'].version === '2.3.0' && by['arch-stairs']?.schema === 1 && !('kernel' in by) && !doc.c.meta.has('plugins'),
  'a saved project records the plugins that wrote it and their schema versions (not as a record of the document)');

// the same project opened again: nothing to do, nothing newer, and the record is not kept as one
migrated.length = 0;
const again = new Doc(JSON.parse(JSON.stringify(saved)));
ok(migrated.length === 0 && again.newerPlugins.size === 0 && !again.c.meta.has('plugins') && again.filePlugins['test-crates'].schema === 2 && again.el(crate.id).width === 800
  && JSON.stringify(again.toJSON().meta.plugins) === JSON.stringify(saved.meta.plugins),
  'opening a project written at the same schema changes nothing, and saving writes the record again');

// an older project: the plugin brings its records up to date
const older = JSON.parse(JSON.stringify(saved));
older.meta.plugins.by['test-crates'].schema = 1;
older.elements[crate.id] = { ...older.elements[crate.id], w: 650 };
delete older.elements[crate.id].width;
const up = new Doc(older);
ok(migrated.join() === '1' && up.el(crate.id).width === 650 && up.el(crate.id).w === undefined && up.newerPlugins.size === 0 && up.canEdit('elements', crate.id),
  'an older project: migrate(json, from) runs before it is loaded, and its records can be edited');
// a project from before plugins were recorded counts as schema 1 throughout
migrated.length = 0;
const ancient = JSON.parse(JSON.stringify(saved));
delete ancient.meta.plugins;
ancient.elements[crate.id] = { cat: 'crate', id: crate.id, levelId: L1.id, p: [0, 0], w: 400 };
const old = new Doc(ancient);
ok(migrated.join() === '1' && old.filePlugins === null && old.el(crate.id).width === 400, 'a project with no record of its plugins is taken to be at schema 1');

// a newer project: its records are kept and shown, and not changed here
const newer = JSON.parse(JSON.stringify(saved));
newer.meta.plugins.by['test-crates'].schema = 3;
newer.elements[crate.id] = { ...newer.elements[crate.id], lid: 'hinged' }; // something this version knows nothing of
migrated.length = 0;
const d = new Doc(newer, { clientId: 'sch002', user: 'Older' });
const refused = [];
d.bus.on('refused', (e) => refused.push(e.reason));
ok(migrated.length === 0 && d.newerPlugins.has('test-crates') && d.el(crate.id).lid === 'hinged' && !d.canEdit('elements', crate.id) && /newer version of test-crates/.test(d.whyNotEdit('elements', crate.id))
  && d.canEdit('elements', wall.id), 'a newer project: its plugin\'s records are read-only, and the reason says which plugin; other records are not');
d.run('widen', () => d.setEl(crate.id, { width: 900 }));
d.run('remove', () => d.delEl(crate.id));
d.run('another', () => d.addEl({ cat: 'crate', levelId: L1.id, p: [5000, 0], width: 500 }));
ok(refused.length === 3 && d.el(crate.id)?.width === 800 && d.byCat('crate').length === 1, 'changing, deleting or adding such a record is refused, and everything is as it was');
d.run('lengthen', () => d.setEl(wall.id, { b: [6000, 5000] }));
ok(refused.length === 3 && d.el(wall.id).b[0] === 6000, 'records of other plugins are edited as usual');
// what someone with the newer plugin changes still arrives
const other = new Doc(JSON.parse(JSON.stringify(saved)), { clientId: 'sch003', user: 'Newer' });
const sets = [];
other.bus.on('commit', (s) => sets.push(wireSet(s)));
other.run('widen', () => other.setEl(crate.id, { width: 1200 }));
d.applyRemote(sets[0]);
ok(sets.length === 1 && d.el(crate.id).width === 1200 && d.el(crate.id).lid === 'hinged' && refused.length === 3, 'a change someone else makes to such a record arrives and is applied');
// saved from here, the file still says the schema its records are at (this version did not write them),
// keeps what this version does not know, and still names a plugin that is not loaded here
ok(d.toJSON().meta.plugins.by['test-crates'].schema === 3 && d.toJSON().elements[crate.id].lid === 'hinged' && d.toJSON().meta.plugins.by['arch-stairs'].schema === 1,
  'saving a newer project keeps its plugin at the schema the records are at, and the records untouched');
const foreign = JSON.parse(JSON.stringify(saved));
foreign.meta.plugins.by['not-here'] = { version: '1.4.0', schema: 4 };
const f = new Doc(foreign);
ok(f.toJSON().meta.plugins.by['not-here']?.schema === 4 && f.newerPlugins.size === 0, 'a plugin the file names that is not loaded here is still named when the project is saved');

await plugins.deactivate('test-crates');
console.log(fails ? `\n${fails} FAILED` : '\nALL PASS');
process.exit(fails ? 1 : 0);
