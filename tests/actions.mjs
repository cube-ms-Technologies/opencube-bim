// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Actions: node tests/actions.mjs
//
// Every registered action has a schema, and an example input that fits it, and runs headless from
// actions.run; its input is checked against the schema; a guard can refuse an action with a reason;
// the command line's CAD names are none of the shortcuts; commands.setState hides and switches off
// commands.
import './harness.mjs';

const { app } = await import('../src/ctx.js');
const { actions, ActionError, checkSchema } = await import('../src/kernel/actions.js');
const { commands } = await import('../src/ui/commands.js');
const { newProject } = await import('../src/model/template.js');

let fails = 0;
const ok = (c, msg) => { if (c) console.log('PASS', msg); else { fails++; console.log('FAIL', msg); } };
const fails_ = async (fn) => { try { await fn(); return null; } catch (e) { return e; } };

const doc = newProject({ clientId: 'act001', user: 'Test' });
app.doc = doc;
app.ui = { toast() {}, closeMenus() {}, setTool() {} };
actions.setContext(() => ({ doc }));

// ---------------------------------------------------------------- registering and running
const off = actions.register('demo.addLevel', {
  title: 'Add Storey',
  description: 'Adds a storey at an elevation.',
  input: { type: 'object', required: ['name', 'elevation'], additionalProperties: false, properties: { name: { type: 'string' }, elevation: { type: 'number', minimum: 0 }, kind: { enum: ['storey', 'datum'] }, tags: { type: 'array', items: { type: 'string' } } } },
  run: (input, ctx) => {
    let id;
    ctx.doc.run('Add Storey', () => { id = ctx.doc.addEl({ cat: 'level', name: input.name, elevation: input.elevation, story: input.kind !== 'datum' }).id; });
    return { id };
  },
});
const r = await actions.run('demo.addLevel', { name: 'Storey 3', elevation: 6000 });
ok(doc.el(r.id)?.name === 'Storey 3' && doc.levels().length === 3, 'an action runs headless from actions.run and returns a plain result');
ok(doc.undo() === 'Add Storey' && doc.levels().length === 2, 'what it did is one undoable step');
const listed = actions.list().find((a) => a.id === 'demo.addLevel');
ok(listed.title === 'Add Storey' && listed.plugin === 'demo' && listed.input.required.join() === 'name,elevation' && listed.description.startsWith('Adds') && !('run' in listed), 'actions.list() gives id, title, description, plugin and the input schema');

// ---------------------------------------------------------------- input is checked
const bad = [
  [{ elevation: 1 }, 'name is required'],
  [{ name: 5, elevation: 1 }, 'input.name must be string'],
  [{ name: 'x', elevation: -1 }, 'at least 0'],
  [{ name: 'x', elevation: 1, kind: 'roof' }, 'must be one of'],
  [{ name: 'x', elevation: 1, tags: ['a', 2] }, 'input.tags[1] must be string'],
  [{ name: 'x', elevation: 1, extra: true }, 'not an input of this action'],
];
let caught = 0;
for (const [input, part] of bad) {
  const e = await fails_(() => actions.run('demo.addLevel', input));
  if (e instanceof ActionError && e.code === 'input' && e.message.includes(part)) caught++; else console.log('  not refused as expected:', JSON.stringify(input), e?.message);
}
ok(caught === bad.length && doc.levels().length === 2, 'input that does not fit the schema is refused before the action runs, with what is wrong');
ok(checkSchema({ type: 'integer' }, 3) === null && checkSchema({ type: 'integer' }, 3.5) !== null && checkSchema({ type: 'number' }, 3) === null && checkSchema({ type: ['string', 'null'] }, null) === null && checkSchema({ type: 'array', minItems: 1 }, []) !== null, 'the schema check knows numbers, integers, several types and array sizes');
const unknown = await fails_(() => actions.run('demo.nothing'));
ok(unknown instanceof ActionError && unknown.code === 'unknown' && actions.why('demo.nothing') !== null, 'an action that does not exist says so');

// ---------------------------------------------------------------- guards
const seen = [];
const unguard = actions.guards.register((id, input, ctx) => {
  seen.push(id);
  if (id === 'demo.addLevel' && input.elevation > 50000) return 'Too high for this site';
  if (id.startsWith('demo.') && ctx.readOnly) return 'This project is read-only';
  return undefined;
});
const refusals = [];
const offRefused = app.bus.on('actionRefused', (e) => refusals.push(e));
const high = await fails_(() => actions.run('demo.addLevel', { name: 'Sky', elevation: 90000 }));
ok(high instanceof ActionError && high.code === 'refused' && high.message === 'Too high for this site' && high.action === 'demo.addLevel' && doc.levels().length === 2, 'a guard can refuse an action with a reason; nothing happens');
ok(actions.why('demo.addLevel', { name: 'Sky', elevation: 90000 }) === 'Too high for this site' && actions.why('demo.addLevel', { name: 'Ok', elevation: 9000 }) === null, 'actions.why() gives the reason without running anything');
ok(refusals.length === 1 && refusals[0].id === 'demo.addLevel' && refusals[0].reason === 'Too high for this site' && refusals[0].input.elevation === 90000, "an action that was run and refused is told on the bus ('actionRefused'); asking why() is not");
offRefused();
const ro = await fails_(() => actions.run('demo.addLevel', { name: 'L', elevation: 9000 }, { readOnly: true }));
ok(ro?.message === 'This project is read-only' && seen.length >= 3, 'a guard sees every action about to run, with its input and context');
unguard();
ok((await actions.run('demo.addLevel', { name: 'Sky', elevation: 90000 })).id && doc.levels().length === 3, 'with the guard taken off the action runs');

// ---------------------------------------------------------------- registering rules
ok((await fails_(() => actions.register('demo.addLevel', { title: 'Again', run() {} }))) instanceof Error, 'an id can be registered once');
ok((await fails_(() => actions.register('noDot', { title: 'x', run() {} }))) instanceof TypeError && (await fails_(() => actions.register('demo.x', { run() {} }))) instanceof TypeError && (await fails_(() => actions.register('demo.y', { title: 'y' }))) instanceof TypeError,
  'an action needs a namespaced id (plugin.name), a title and run()');
off();
ok(!actions.has('demo.addLevel') && !actions.list().some((a) => a.id === 'demo.addLevel'), 'an action can be taken back out');

// ---------------------------------------------------------------- every registered action
const all = actions.list();
const noSchema = all.filter((a) => a.input?.type !== 'object' || !a.title || !a.plugin);
ok(noSchema.length === 0, `every registered action has a title, a plugin and an input schema (${all.length} actions${noSchema.length ? `; not ${noSchema.map((a) => a.id).join(', ')}` : ''})`);

// every action says an example input (example(ctx)), and it fits the action's own schema: asked of
// the sample project, where an action finds what its example names (storeys, elements, views), with
// a document store as the app has (where versions are kept)
{
  const { buildSampleProject } = await import('../plugins/sample-project/sample.js');
  const { Regen } = await import('../src/geometry/regen.js');
  const { LocalDocumentStore, memoryKV } = await import('../src/kernel/store.js');
  const sample = buildSampleProject({ clientId: 'act002', user: 'Test' });
  const ctx = { app, doc: sample, regen: new Regen(sample), store: new LocalDocumentStore(memoryKV()) };
  const bad = [];
  for (const a of all) {
    const def = actions.get(a.id);
    if (typeof def.example !== 'function') { bad.push(`${a.id}: no example`); continue; }
    try {
      const why = checkSchema(def.input, await def.example(ctx), 'input');
      if (why) bad.push(`${a.id}: ${why}`);
    } catch (e) { bad.push(`${a.id}: example threw ${e.message}`); }
  }
  ok(all.length > 20 && !bad.length, `every action says an example input that fits its input schema (${all.length})${bad.length ? `; not: ${bad.slice(0, 5).join('; ')}` : ''}`);
}

// ---------------------------------------------------------------- the command line's CAD names
// The names common in CAD programs that the command line takes (ALIASES in src/ui/cmdline.js) are
// none of the app's own shortcuts, so both keep working.
{
  const { ALIASES } = await import('../src/ui/cmdline.js');
  const { shortcuts } = await import('../src/kernel/api.js');
  const keys = new Set([...commands.all().flatMap((c) => c.keys || []), ...shortcuts.keys()]);
  const clash = Object.keys(ALIASES).filter((a) => keys.has(a));
  ok(Object.keys(ALIASES).length > 10 && keys.size > 50 && !clash.length, `the command line's ${Object.keys(ALIASES).length} CAD names are none of the ${keys.size} shortcuts${clash.length ? `; these are: ${clash.join(', ')}` : ''}`);
}

// ---------------------------------------------------------------- model.removeUnused
// a new project's ceiling class has two types: its default and one nothing uses
const fresh = newProject({ clientId: 'act002', user: 'Test' });
app.doc = fresh;
actions.setContext(() => ({ doc: fresh }));
const ceilings = fresh.typesOf('ceiling').map((t) => t.id);
const asked = await actions.run('model.removeUnused', { check: true });
ok(ceilings.length === 2 && asked.types.includes('ct-grid') && !asked.types.includes('ct-gyp'), "Remove Unused takes a class's one unused type when another of its types stays (the default)");
await actions.run('model.removeUnused', {});
ok(fresh.typesOf('ceiling').map((t) => t.id).join() === 'ct-gyp', 'and removes it, keeping the default');
app.doc = doc;
actions.setContext(() => ({ doc }));

// ---------------------------------------------------------------- commands.setState
let ran = 0;
const first = commands.all().find((c) => c.id === 'zoomFit') || commands.all()[0];
const orig = first.run;
first.run = () => { ran++; };
commands.run(first.id);
ok(ran === 1 && !commands.stateOf(first.id).disabled && !commands.stateOf(first.id).hidden, 'a command runs and is neither hidden nor switched off to begin with');
const undoDisable = commands.setState(first.id, { disabled: true, reason: 'Not while printing' });
commands.run(first.id);
ok(ran === 1 && commands.stateOf(first.id).disabled && commands.stateOf(first.id).reason === 'Not while printing', 'commands.setState switches a command off, with a reason, and it does not run');
const undoHide = commands.setState(first.id, { hidden: true });
ok(commands.stateOf(first.id).hidden && commands.stateOf(first.id).disabled, 'and hides it; two states on one command add up');
undoDisable();
commands.run(first.id);
ok(ran === 1 && commands.stateOf(first.id).hidden && !commands.stateOf(first.id).disabled, 'taking one state off leaves the other');
undoHide();
commands.run(first.id);
ok(ran === 2 && !commands.stateOf(first.id).hidden, 'with both off the command runs again');
first.run = orig;

console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
