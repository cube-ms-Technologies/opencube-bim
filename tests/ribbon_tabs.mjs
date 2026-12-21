// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// A plugin's own ribbon tab, and how a 3D view draws while a plugin shows something: node tests/ribbon_tabs.mjs
//
//   ribbon.addTab   a tab of a plugin's own is in the mode it names, at its place among that mode's
//                   tabs (Build, after its tabs, when it names none), and goes with the plugin
//   a selection     a plugin adds its commands to a panel another plugin shows for a selected class (a mass)
//   an old id       the tab last used in a mode, kept in the browser under the id it had before, opens
//   views.scene3d   what plugins say of how a 3D view draws, merged; nothing once the plugin is unloaded
import './harness.mjs';

const { registerPlugin, plugins } = await import('../src/kernel/plugins.js');
const { scene3dStyles } = await import('../src/kernel/api.js');
const { MODES } = await import('../src/ui/modes.js');
const { shownTabs, modeTabs, modeOf, contextPanels, Ribbon } = await import('../src/ui/ribbon.js');
let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };
const mode = (id) => MODES.find((m) => m.id === id);

const keep = new Set(['a', 'b']);
registerPlugin({
  id: 'probe-tabs',
  version: '1.0.0',
  activate(api) {
    api.commands.register('probeReview', { label: 'Probe Review', run() {} });
    api.commands.register('probeBuild', { label: 'Probe Build', run() {} });
    api.ribbon.addTab({ id: 'probeReview', label: 'Probe Review', panels: [['Select', ['select']], ['Review', ['probeReview']]], mode: 'analyze', at: 1 });
    api.ribbon.addTab({ id: 'probeBuild', label: 'Probe Build', panels: [['Build', ['probeBuild']]] });
    api.views.scene3d(() => ({ ghost: true, keepIds: keep }));
    api.views.scene3d(() => null);
  },
});

// An edition's own plugins may have tabs and say how a 3D view draws too: what the probe adds is
// measured against what was there before it.
const analyze0 = shownTabs(mode('analyze')), build0 = shownTabs(mode('build'));
const tabs0 = modeTabs(mode('analyze')), styles0 = scene3dStyles.all().length;
await plugins.activate(['probe-tabs']);
const analyze = shownTabs(mode('analyze')), build = shownTabs(mode('build')), tabs = modeTabs(mode('analyze'));
ok(tabs[0] === tabs0[0] && tabs[1] === 'probeReview' && tabs.filter((t) => t !== 'probeReview').join() === tabs0.join()
  && analyze.length === analyze0.length + 1 && modeOf('probeReview')?.id === 'analyze',
  `a tab that names its mode is in it, at its place (${tabs.join(', ')}; shown here: ${analyze.join(', ')})`);
ok(build.at(-1) === 'probeBuild' && build.length === build0.length + 1 && modeOf('probeBuild')?.id === 'build', `one that names none is in Build, after its tabs (${build.join(', ')})`);
const styled = Object.assign({}, ...scene3dStyles.all().slice(styles0).map((fn) => fn({})));
ok(styled.ghost === true && styled.keepIds === keep, 'what plugins say of how a 3D view draws is merged, a null saying nothing');
await plugins.deactivate('probe-tabs');
ok(!shownTabs(mode('analyze')).includes('probeReview') && !shownTabs(mode('build')).includes('probeBuild') && !modeOf('probeReview')
  && modeTabs(mode('analyze')).join() === tabs0.join() && scene3dStyles.all().length === styles0,
  'once the plugin is unloaded, its tabs and what it said of the 3D view are gone');

// a selected mass's tab: the massing plugin's own commands, and those another plugin adds to the same panel
{
  const panel = () => contextPanels('mass').find(([title]) => title === 'Massing')?.[1] || [];
  const own = panel(), titles = () => contextPanels('mass').map(([title]) => title).join();
  const titles0 = titles();
  registerPlugin({ id: 'probe-massing', version: '1.0.0', activate(api) {
    api.commands.register('probeMass', { label: 'Probe', run() {} });
    api.ribbon.addContextual({ kind: 'mass', at: 1, panels: [['Massing', [null, null, null, ['probeMass']]]] });
  } });
  await plugins.activate(['probe-massing']);
  const more = panel(), titles1 = titles();
  await plugins.deactivate('probe-massing');
  ok(own[0] === 'editStack' && titles0.startsWith('Mode,Massing') && titles1 === titles0 && JSON.stringify(more) === JSON.stringify([...own, ['probeMass']]) && JSON.stringify(panel()) === JSON.stringify(own),
    `a plugin adds its own commands to the Massing panel of a selected mass (${JSON.stringify(more)}), and they go with it`);
}

// the tab last used in Documentation, kept in this browser when its id was 'sheets'
{
  const { app } = await import('../src/ctx.js');
  const part = () => ({ addEventListener() {} });
  const openOn = (ribbonTabs) => { app.prefs = { ribbonMode: 'document', ribbonTabs }; return new Ribbon(part(), part()); };
  const old = openOn({ document: 'sheets', build: 'structure' }), now = openOn({ document: 'issue' }), other = openOn({ document: 'annotate' });
  ok(old.active === 'issue' && now.active === 'issue' && other.active === 'annotate' && old.tabFor('build') === 'structure' && !MODES.some((m) => m.tabs.includes('sheets')),
    `the Issue tab opens again from what a browser kept under the id it had before (${old.active}), and the other tabs as before`);
}

if (fails) { console.log(`\n${fails} check(s) failed`); process.exit(1); }
