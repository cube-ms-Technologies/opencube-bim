// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Profiles as a plugin: what it adds (the class of types, the picker of a property of kind
// 'profile', the profiles a type uses, the commands, and the two kits of built-in types made of
// what the plugins that use profiles add), what a project keeps when it is not loaded, and that
// loading it again brings it all back.
// node plugins/profiles/tests/alone.mjs
import { requirers, dependants, EDITION } from '../../../tests/harness.mjs';

const { app } = await import('../../../src/ctx.js');
const { plugins } = await import('../../../src/kernel/plugins.js');
const { commands } = await import('../../../src/kernel/commands.js');
const reg = await import('../../../src/kernel/api.js');
const { Doc } = await import('../../../src/model/doc.js');
const { Regen } = await import('../../../src/geometry/regen.js');
const { typeParams } = await import('../../../src/model/params.js');
const { CATS, TYPE_CATS } = await import('../../../src/model/categories.js');
const { buildPlan } = await import('../../../src/views/display.js');
const { buildSampleProject } = await import('../../sample-project/sample.js');
const P = await import('../profiles.js');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };

const doc = buildSampleProject({ clientId: 'prof1', user: 'Tester' });
const regen = new Regen(doc);
app.doc = doc; app.regen = regen;
doc.bus.on('change', ({ changes }) => regen.invalidate(changes)); // (as the app does)
app.identity = { user: 'Tester' };
app.ui = { toast() {}, closeMenus() {}, setTool() {}, setSelection() {}, setPrompt() {}, refreshRibbon() {}, refreshOptions() {} };
app.selection = new Set();
const noise = [];
const quiet = (fn) => { const { warn, error } = console; console.warn = console.error = (...a) => noise.push(a.map(String).join(' ')); try { return fn(); } finally { console.warn = warn; console.error = error; } };
const plan = [...doc.c.views.values()].find((v) => v.kind === 'plan' && v.sub === 'floor');
const built = () => buildPlan(doc, regen, doc.view(plan.id));
const project = () => { const json = doc.toJSON(); delete json.meta.plugins; return JSON.stringify(json); };
const ofCat = (cat) => doc.typesOf(cat).map((t) => t.id);
const refs = (type) => reg.typeRefs.all().flatMap((fn) => fn(type) || []);

const COMMANDS = ['importProfile', 'newProfile', 'profiles'];
const all = () => !!CATS.profile && typeof CATS.profile.typeSettings === 'function' && reg.paramInputs.has('profile') && COMMANDS.every((id) => commands.get(id)) && P.profileContent.all().some((c) => c.kit === 'profiles' && c.order === 10);
const none = () => !CATS.profile && !reg.paramInputs.has('profile') && !COMMANDS.some((id) => commands.get(id)) && !P.profileContent.all().length && !refs({ cat: 'railing', topRailProfile: 'pf-x' }).length;

// ------------------------------------------------ with the plugin
let own, rail;
// (what an edition's other plugins add to the kit of profiles after the railings, with the types a project
// starts with: the open edition's plugins add nothing more)
const MORE = P.profileContent.all().filter((c) => c.kit === 'profiles' && c.order > 20).sort((a, b) => a.order - b.order);
const MORE_TYPES = MORE.flatMap((c) => c.types.map((t) => t.id));
const MORE_DEFAULTS = Object.entries(Object.assign({}, ...MORE.map((c) => c.defaults || {})));
{
  ok(all() && CATS.profile.group === 'family' && TYPE_CATS.includes('profile'), 'the class of profiles is there (types only), with the picker of a property of kind profile and the three commands');
  // the kit of profiles: the built-in ones, then what railings (and an edition's other plugins) add; once
  const before = new Set(doc.c.types.keys());
  const first = P.ensureProfiles(doc), added = [...doc.c.types.keys()].filter((k) => !before.has(k));
  const n = P.PROFILE_TYPES.length;
  ok(first === true && P.ensureProfiles(doc) === false && added.slice(0, n).join() === P.PROFILE_TYPES.map((t) => t.id).join() && added.slice(0, n).every((id) => doc.type(id).cat === 'profile')
    && added.slice(n).join() === ['rl-1100-mush', 'rl-900-tube', ...MORE_TYPES].join() && (EDITION.id !== 'open' || !MORE.length)
    && doc.c.meta.get('profiles.settings')?.profilesLoaded === true && MORE_DEFAULTS.every(([k, v]) => doc.settings.defaults[k] === v),
    `the kit of profiles is loaded once, whole: ${n} profiles, then the profile railings${MORE.length ? `, then the ${MORE_TYPES.length} types this edition's other plugins add` : ', and no more'}`);
  const mid = new Set(doc.c.types.keys());
  const kit = P.ensureEnvelopeKit(doc), more = [...doc.c.types.keys()].filter((k) => !mid.has(k));
  ok(kit === true && P.ensureEnvelopeKit(doc) === false && more.length === 15 && more.slice(0, 4).every((id) => doc.type(id).usage === 'bar') && more.slice(4, 9).every((id) => doc.type(id).usage === 'edge')
    && more.slice(9, 14).every((id) => doc.type(id).cat === 'slabEdge') && more[14] === 'wt-cw3' && doc.c.meta.get('profiles.settings')?.envelopeKit === true && doc.settings.defaults.slabEdge === 'ep-upstand',
    'the kit of facades and slab edges too: four profile bars, five edge sections, five Edge Profile types, the facade type');
  ok(P.profileContent.all().map((c) => `${c.kit}:${c.order}`).sort().join() === ['envelope:10', 'envelope:20', 'envelope:30', 'profiles:10', 'profiles:20', ...MORE.map((c) => `profiles:${c.order}`)].sort().join(),
    `each kit is made of what the plugins add: profiles, railings${MORE.length ? ' and more' : ''}; facades and slab edges`);
  // a profile of the project's own, used by a railing type
  doc.run('Profile', () => { own = P.addProfile(doc, { name: 'Flat 60 x 10', usage: 'rail', outer: [[-30, -5], [30, -5], [30, 5], [-30, 5]] }); });
  ok(own && doc.type(own.id)?.cat === 'profile' && P.profilesOf(doc, 'rail').some((t) => t.id === own.id) && !P.profilesOf(doc, 'baluster').some((t) => t.id === own.id) && P.profileShape(doc, own.id).outer.length === 4,
    'a new profile is a type of the project, offered where its usage fits');
  rail = doc.typesOf('railing')[0];
  doc.run('Top Rail', () => doc.patch('types', rail.id, { topRailProfile: own.id }));
  const row = typeParams(doc.type(rail.id), doc).find((p) => p.key === 'topRailProfile');
  ok(row?.kind === 'profile' && row.get(doc.type(rail.id)) === own.id && refs(doc.type(rail.id)).includes(own.id) && P.profileUsers(doc, own.id).some((t) => t.id === rail.id) && refs({ cat: 'wall' }).length === 0,
    'a railing type picks it with a property of kind profile; the type is known to use it (so Purge Unused keeps it)');
  ok(!P.profileNeededBy(doc, own.id).length, 'a railing type does not need its profile (it has a shape of its own): the profile can go without a replacement');

  // a plugin's usage and a preset made for it (profileUsages, profilePresets), and a built-in profile made from them
  const tee = ({ w, h }) => ({ outer: [[0, 0], [w, 0], [w, 10], [w / 2 + 5, 10], [w / 2 + 5, h], [w / 2 - 5, h], [w / 2 - 5, 10], [0, 10]] });
  const offUsage = P.profileUsages.register('test-fence', { label: 'Fence Rail', family: 'Fence Profile', anchor: 'bottomLeft', hint: ['Ground', 'Field side →'], start: ['test-tee', { w: 80 }], order: 30 });
  const offPreset = P.profilePresets.register('test-tee', { label: 'Tee', usage: 'test-fence', params: [['w', 'Width', 60], ['h', 'Height', 40]], make: tee });
  const listed = P.usageList().map(([u]) => u);
  const made = P.presetProfile('pf-test-tee', 'test-fence', 'Tee 60 x 40mm', 'test-tee');
  const box = P.shapeBox(made);
  ok(P.usageOf('test-fence')?.label === 'Fence Rail' && P.usageFamily('test-fence') === 'Fence Profile' && listed.indexOf('baluster') < listed.indexOf('test-fence') && listed.indexOf('test-fence') < listed.indexOf('bar')
    && P.presetsFor('test-fence').some(([k]) => k === 'test-tee') && P.presetsFor('generic').some(([k]) => k === 'test-tee') && !P.presetsFor('rail').some(([k]) => k === 'test-tee') && P.presetsFor('test-fence').some(([k]) => k === 'rect')
    && made.family === 'Fence Profile' && made.usage === 'test-fence' && made.preset?.kind === 'test-tee' && made.preset.w === 60 && box?.minX === 0 && box?.minY === 0 && box?.w === 60 && box?.h === 40,
    `a plugin adds a usage and a preset made for it: listed in its order, the preset offered for that usage and for generic profiles only, and a built-in profile made from them keeps the preset's origin (${listed.join()})`);
  offPreset(); offUsage();
  ok(!P.usageOf('test-fence') && !P.presetOf('test-tee') && P.usageFamily('test-fence') === 'Generic Profile' && !P.presetsFor('generic').some(([k]) => k === 'test-tee'), 'without them, neither is offered');

  // a class whose types need a profile (needsProfile), and a type whose class no loaded plugin brings
  plugins.register({ id: 'test-fences', activate(api) { api.categories.register('testFence', { label: 'Fences', one: 'Fence', group: 'model', typeProfiles: ['section'], needsProfile: true }); } });
  await plugins.activate(['test-fences']);
  let a, b;
  doc.run('Profiles', () => {
    a = P.addProfile(doc, { name: 'Flat 40 x 8', outer: [[-20, -4], [20, -4], [20, 4], [-20, 4]] });
    b = P.addProfile(doc, { name: 'Flat 50 x 8', outer: [[-25, -4], [25, -4], [25, 4], [-25, 4]] });
    doc.add('types', { id: 'tf-test', cat: 'testFence', family: 'Fence', name: 'Post and Rail', section: a.id });
    doc.add('types', { id: 'zz-test', cat: 'noSuchClass', family: 'Gate', name: 'Field Gate', frame: [{ bar: a.id }, { bar: 'none' }], note: 'not a profile' });
  });
  let refused = '';
  try { doc.run('Delete', () => P.deleteProfile(doc, a.id)); } catch (err) { refused = err.message; }
  ok(P.profileUsers(doc, a.id).map((t) => t.id).sort().join() === 'tf-test,zz-test' && P.profileNeededBy(doc, a.id).join() === 'Fence,Gate'
    && refused === 'Fence, Gate types use this profile: choose a replacement.' && doc.type(a.id),
    `a profile that a class needs, or a class no loaded plugin brings may need (any field of its types may hold one), is not deleted without a replacement (${refused})`);
  doc.run('Delete', () => P.deleteProfile(doc, a.id, b.id));
  ok(!doc.type(a.id) && doc.type('tf-test').section === b.id && doc.type('zz-test').frame[0].bar === b.id && doc.type('zz-test').frame[1].bar === 'none' && doc.type('zz-test').note === 'not a profile',
    'with one, it goes, and each of those types takes the replacement where it held the profile, and nowhere else');
  doc.run('Clean Up', () => { doc.remove('types', 'tf-test'); doc.remove('types', 'zz-test'); doc.remove('types', b.id); });
  await plugins.deactivate('test-fences');
}
const p0 = built();
const kept0 = { profiles: ofCat('profile').length, types: doc.c.types.size };

// ------------------------------------------------ without it
let refused = '';
try { await plugins.deactivate('profiles'); } catch (err) { refused = err.message; }
const NEED = requirers('profiles');
ok(/required by/.test(refused) && NEED.every((id) => refused.includes(id)) && all(), `it cannot be unloaded while plugins that require it are loaded (${refused})`);
// (the plugins that require it, and those that require them, last activated first)
const BACK = dependants('profiles');
for (const id of BACK) await plugins.deactivate(id);
const kept = project();
await plugins.deactivate('profiles');
regen.reset();
{
  ok(none() && CATS.wall && typeof P.ensureProfiles === 'function', 'without the plugin: no class of profiles, no picker, none of its commands, nothing in the kits');
  ok(project() === kept && ofCat('profile').length === kept0.profiles && doc.c.types.size === kept0.types && doc.type(own.id) && doc.type(rail.id).topRailProfile === own.id && doc.c.meta.get('profiles.settings')?.profilesLoaded === true,
    'the project is untouched: its profiles, the types that use them and what it remembers of the kits are kept');
  ok(new Doc(JSON.parse(JSON.stringify(doc.toJSON()))).type(own.id)?.outer.length === 4, 'and they are saved and opened with it');
  let threw = '', left = null;
  try { left = quiet(built); } catch (err) { threw = err.message; }
  ok(!threw && !noise.length && left.items.length > 0 && left.items.length < p0.items.length, `a plan draws what is left without noise${threw || noise.length ? ` (${threw} ${noise[0] || ''})` : ''}`);
}

// ------------------------------------------------ and back
await plugins.activate(['profiles', ...BACK]);
regen.reset();
const p1 = built();
ok(all() && p1.items.length === p0.items.length && p1.items.map((x) => x.id).join() === p0.items.map((x) => x.id).join() && P.ensureProfiles(doc) === false && P.ensureEnvelopeKit(doc) === false
  && P.profileContent.all().length === 5 + MORE.length && refs(doc.type(rail.id)).includes(own.id), 'loaded again, it is all back: the plan draws what it drew, the kits are whole and are not loaded twice');

// ------------------------------------------------ a project saved before its kit flags were this plugin's own
{
  const { Doc: D } = await import('../../../src/model/doc.js');
  const old = JSON.parse(JSON.stringify(doc.toJSON()));
  const flags = { ...old.meta['profiles.settings'] };
  delete old.meta['profiles.settings'];
  old.meta['project.settings'] = { ...old.meta['project.settings'], profilesLoaded: flags.profilesLoaded, envelopeKit: flags.envelopeKit };
  plugins.opening(old, { profiles: { schema: 1 } });
  const opened = new D(old);
  ok(opened.c.meta.get('profiles.settings')?.profilesLoaded === true && opened.c.meta.get('profiles.settings')?.envelopeKit === true && !('profilesLoaded' in opened.c.meta.get('project.settings')),
    'a project saved before is brought up to date when it is opened: which kits it has is this plugin\'s own setting');
}

console.log(fails ? `\n${fails} FAILING` : '\nALL PASS');
process.exit(fails ? 1 : 0);
