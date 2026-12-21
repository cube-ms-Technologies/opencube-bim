// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The open edition on its own: it starts with the plugins its manifest lists and no others,
// builds the sample project, works out its geometry and drawings, saves it as its project file
// (IFC) and opens that again, and writes a plain IFC export and imports it; its ribbon shows no tab or
// mode with nothing on it and names no command it lacks, and nothing it shows (commands, properties,
// settings, notes) names a feature only other editions have.  node tests/edition_open.mjs
//
// (The harness loads the edition OPENCUBE_TEST_EDITION names, as the app loads the one its address names.
// The project file, every class coming back, is tests/ifc_project_roundtrip.mjs in full; a plain
// IFC export read back is the import: the classes the importer knows come back as themselves.)
process.env.OPENCUBE_TEST_EDITION = 'open';
const { ROOT, EDITION } = await import('./harness.mjs');
const { createRequire } = await import('node:module');
const { fileURLToPath } = await import('node:url');
const fs = await import('node:fs');
const path = await import('node:path');

const { plugins } = await import('../src/kernel/plugins.js');
const { edition } = await import('../src/kernel/editions.js');
const { commands } = await import('../src/ui/commands.js'); // (the app's own commands register as this loads)
const { categories } = await import('../src/kernel/api.js');
const brand = await import('../src/ui/brand.js');
const { app } = await import('../src/ctx.js');
const { newProject } = await import('../src/model/template.js');
const { Doc } = await import('../src/model/doc.js');
const { Regen } = await import('../src/geometry/regen.js');
const { partsFor } = await import('../src/geometry/solids.js');
const { buildPlan, sectionGeometry } = await import('../src/views/display.js');
const { TABS } = await import('../src/ui/ribbon.js');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };
const root = fileURLToPath(ROOT);
const who = { clientId: 'open01', user: 'Open Test' };
// what is said on the console while something is worked out (a drawing that fails says so there)
const noise = [];
const quiet = async (fn) => { const { warn, error } = console; console.warn = console.error = (...a) => noise.push(a.map(String).join(' ')); try { return await fn(); } finally { console.warn = warn; console.error = error; } };

// words for features only other editions have (reinforcement, clash detection, the sun and wind, kerbs and roads, sheets and their title blocks...)
const OTHERS = /reinforc|rebar|clash|\bsun\b|daylight|\bwind\b|\benergy\b|\bkerbs?\b|\broads?\b|design options|Structure, Steel|\bassistant\b|weather|\bsheets?\b|title ?blocks?/i;

// ---------------------------------------------------------------- it starts with what its manifest lists
const listed = EDITION.plugins;
{
  const active = plugins.active().map((p) => p.id);
  ok(EDITION.id === 'open' && edition().id === 'open' && active[0] === 'kernel' && active.length === listed.length + 1 && listed.every((id) => plugins.isActive(id)),
    `the open edition starts: the kernel's own part and the ${listed.length} plugins of its manifest, and no other`);
  const { list, locate } = await import('../tools/overlay.mjs'); // (an overlay's plugins and editions count as this repository's)
  const folders = list('plugins').filter((id) => fs.statSync(locate(`plugins/${id}`)).isDirectory());
  const absent = folders.filter((id) => !listed.includes(id));
  // (this repository's plugins folder has the plugins it lists, and examples for plugin authors,
  // plugins/example-*, which no edition lists and their own tests start; an overlay's own plugins are not loaded)
  const own = folders.filter((id) => fs.existsSync(path.join(root, 'plugins', id)));
  const examples = own.filter((id) => id.startsWith('example-'));
  ok(own.every((id) => listed.includes(id) || examples.includes(id)) && examples.every((id) => !listed.includes(id)) && absent.every((id) => !plugins.isActive(id) && !plugins.get(id)),
    `its tree has the plugins it lists, and ${examples.length} example${examples.length === 1 ? '' : 's'} it does not load (${examples.join(', ') || 'none'})${absent.length > examples.length ? `; the ${absent.length - examples.length} an overlay adds are not loaded` : ''}`);
  ok(brand.branding().maker === '' && brand.themeNames().light === 'Light' && brand.themeNames().dark === 'Dark', 'it names no maker: its themes are "Light" and "Dark"');
  const ocMark = brand.openCubeMark(20);
  const ocIcon = decodeURIComponent(brand.pageIcon().replace('data:image/svg+xml,', ''));
  const page = fs.readFileSync(locate('index.html'), 'utf8');
  ok(brand.branding().mark === 'opencube' && (ocMark.match(/<path /g) || []).length === 6 && /viewBox="0 0 1000 698.52"/.test(ocMark) && /aria-label="openCUBE"/.test(ocMark)
    && (ocIcon.match(/<path /g) || []).length === 6 && page.includes(brand.pageIcon()),
    'it shows the openCUBE mark: six pieces in the portal bar, and as the page\'s icon from the start (index.html carries it)');
  ok(brand.APP_NAME === EDITION.branding.name && brand.branding().about === EDITION.branding.about && brand.branding().links.length === EDITION.branding.links.length, `it is called what its manifest says: "${brand.APP_NAME}"`);
  // its terms: the AGPL-3.0 asks a program people use over a network to offer them its source (section 13)
  const B = brand.branding();
  const src = EDITION.branding.sourceUrl;
  ok(typeof src === 'string' && /^https:\/\/\S+$/.test(src) && B.sourceUrl === src, `its manifest says where its source code is (branding.sourceUrl: ${src || 'missing'}), as the AGPL-3.0 asks of a program people use over a network`);
  const { legalLines } = await import('../src/ui/dialogs.js');
  const { esc } = await import('../src/ui/shell.js');
  const legal = legalLines(B);
  const linked = (url, label) => legal.includes(`<a href="${esc(url)}" target="_blank" rel="noopener">${esc(label)}</a>`);
  ok(B.licence?.label === 'AGPL-3.0-only' && linked(B.licence.url, 'AGPL-3.0-only') && !!src && linked(src, 'Source code') && linked(brand.NOTICES_PAGE, 'Third-party notices')
    && fs.existsSync(path.join(root, brand.NOTICES_PAGE)) && /^Copyright © \d{4}/.test(B.copyright) && legal.includes(esc(B.copyright)),
    `About shows its copyright line and "Licence: AGPL-3.0-only · Source code · Third-party notices", each linked (the notices beside the page)`);
  // the appropriate legal notices of the AGPL-3.0 (section 5d) say there is no warranty; a build stamped with its commit
  // (tools/build.mjs) links its source at that commit, so what is offered is what runs
  const sha = '0123456789abcdef0123456789abcdef01234567';
  ok(/no warranty/.test(legal) && legalLines(B, sha).includes(`<a href="${esc(src.replace(/\/$/, ''))}/tree/${sha}" target="_blank" rel="noopener">Source code</a>`),
    'About says it comes with no warranty, and a build stamped with its commit links its source at that commit');
  const { checkSchema } = await import('../src/kernel/actions.js');
  const schema = JSON.parse(fs.readFileSync(path.join(root, 'types', 'plugin.schema.json'), 'utf8'));
  const unfit = checkSchema(schema.$defs.edition, EDITION, 'editions/open.json');
  ok(!unfit && checkSchema(schema.$defs.edition, { ...EDITION, branding: { ...EDITION.branding, sourceURL: src } }, 'editions/open.json'), `its manifest fits the edition's shape in types/plugin.schema.json ($defs.edition)${unfit ? `: ${unfit}` : ''}`);
  // the ribbon names the commands of this edition's kernel and plugins, and buttons of its own that are not commands (Glazed Facade)
  const named = [...new Set(TABS.flatMap(([, , panels]) => panels.flatMap(([, items]) => items.flat())).filter((id) => typeof id === 'string'))];
  const here = named.filter((id) => commands.get(id));
  ok(commands.get('wall') && commands.get('about')?.label === `About ${brand.APP_NAME}` && here.length > 60 && here.length < named.length,
    `its commands are there: ${here.length} of the ${named.length} the ribbon names (the others are the ribbon's own buttons, not commands: ${named.filter((id) => !commands.get(id)).join(', ')})`);
  // and no other: each is registered by the kernel or a plugin here, on a tab, on the tab of a selection and on the
  // quick access bar (Glazed Facade is a button the ribbon makes itself: button() in src/ui/ribbon.js)
  const { contextPanels, quickItems } = await import('../src/ui/ribbon.js');
  const { ribbonContextual, settingsDialogs } = await import('../src/kernel/api.js');
  const idsOf = (it) => (typeof it === 'string' ? [it] : Array.isArray(it) ? it.flatMap(idsOf) : it?.split ? idsOf(it.split) : []);
  const kinds = [...new Set(ribbonContextual.all().map((c) => c.kind))];
  const places = [
    ...TABS.flatMap(([id, , panels]) => panels.flatMap(([, items]) => idsOf(items).map((c) => [`tab ${id}`, c]))),
    ...kinds.flatMap((k) => contextPanels(k).flatMap(([, items]) => idsOf(items).map((c) => [`a selected ${k}`, c]))),
    ...quickItems().filter((c) => c !== '|').map((c) => ['the quick access bar', c]),
    ...settingsDialogs.all().map((d) => ['the Settings tab', d.command]),
  ];
  const lacking = places.filter(([, c]) => c !== 'curtainWall' && !commands.get(c));
  ok(places.length > 200 && kinds.length > 15 && !lacking.length,
    `every command its ribbon names is there (${places.length} places on ${TABS.length} tabs, the tabs of ${kinds.length} kinds of selection and the quick access bar)${lacking.length ? `; not: ${lacking.map(([w, c]) => `${c} (${w})`).join(', ')}` : ''}`);
  // a tab with nothing on it but Select is not shown, nor a mode with no tab that is, and each mode says
  // what it is for from the tabs it shows: the edition promises nothing it does not have
  const { MODES } = await import('../src/ui/modes.js');
  const { shownModes, shownTabs, modeHint, tabHasCommands } = await import('../src/ui/ribbon.js');
  const empty = MODES.flatMap((m) => m.tabs).filter((id) => !tabHasCommands(id));
  const shown = shownModes(), hints = shown.map((m) => `${m.label}: ${modeHint(m)}`);
  ok(shown.length >= 4 && shown.every((m) => shownTabs(m).length && shownTabs(m).every(tabHasCommands)) && !shown.some((m) => shownTabs(m).some((id) => empty.includes(id)))
    && !/sun|daylight|wind|energy|clash|design options|steel|revision/i.test(hints.join(' ')),
    `no tab with nothing on it but Select is shown (here ${empty.join(', ') || 'none'}), and each mode says what it is for from the tabs it shows (${hints.join('; ')})`);
}

// What's new: the core's notes and those of its plugins; an entry missing some takes a plain title, one with none is left out
{
  const { entries, WHATS_NEW } = await import('../src/ui/whatsnew.js');
  const { whatsNewNotes } = await import('../src/kernel/api.js');
  const shown = entries();
  ok(shown.length > 10 && shown.length <= WHATS_NEW.length && whatsNewNotes.all().every((n) => listed.includes(n.plugin)) && shown.filter((e) => !e.whole).every((e) => e.title === 'Changes in this update') && shown.some((e) => e.whole),
    `What's new shows ${shown.length} of the ${WHATS_NEW.length} entries, with the notes of its own plugins; ${shown.filter((e) => !e.whole).length} that lack some take a plain title`);
  const { APP_NAME } = await import('../src/ui/brand.js');
  // every entry and note in the source, shown here or not, names no product of the maker's but this one ("CUBE" and a name)
  const said = (t) => (typeof t === 'function' ? t() : t);
  const all = [...WHATS_NEW.flatMap((e) => [said(e.title), ...e.notes.map((n) => said(n[1]))]), ...whatsNewNotes.all().map((n) => n.text)];
  const named = all.filter((t) => /(?<!open)CUBE [A-Z]/.test(t));
  ok(!named.length && shown.some((e) => e.items.some((t) => t.includes(APP_NAME))), `and names the edition (${APP_NAME}); no entry of the ${WHATS_NEW.length}, shown or not, names another product${named.length ? `: ${named.slice(0, 2).map((t) => t.slice(0, 80)).join(' | ')}` : ''}`);
  // and no note here, shown or not, names a feature only other editions have (reinforcement, clash detection, the
  // analyses, roads and kerbs, design options, a Steel tab): a note on one is the note of the plugin that brings it, in
  // that edition's repository, so the open edition says nothing of what it does not have. (An entry's title is in this
  // repository too, and where a note is not there the entry takes a plain title: no title, shown or not, names one either.)
  const notes = [...WHATS_NEW.flatMap((e) => e.notes.map((n) => said(n[1]))), ...whatsNewNotes.all().map((n) => n.text)];
  const theirs = [...notes, ...WHATS_NEW.map((e) => said(e.title)), ...shown.map((e) => e.title)].filter((t) => OTHERS.test(t));
  // (nor do the entries' ids, or those of the ribbon's tabs, speak of them, or of who asked for a change)
  const ids = [...WHATS_NEW.map((e) => e.id), ...TABS.map(([id]) => id)].filter((id) => OTHERS.test(id) || /tester|feedback/.test(id));
  ok(!ids.length, `no id of an entry of What's new, or of a tab, names such a feature or who asked for a change${ids.length ? `: ${ids.join(', ')}` : ''}`);
  ok(!theirs.length && notes.length > 100, `no note of What's new here (${notes.length}), shown or not, nor a title, names a feature only other editions have${theirs.length ? `: ${theirs.map((t) => `${t.match(OTHERS)[0]} in "${t.slice(0, 60)}..."`).join('; ')}` : ''}`);
}

// nor does what it shows elsewhere: its commands' names and where they are, the tabs it shows and their panels, and its actions
{
  const { actions } = await import('../src/kernel/actions.js');
  const words = [
    ...commands.all().flatMap((c) => [[`command ${c.id}`, c.label], [`command ${c.id}'s path`, c.path]]),
    // (every tab, the ones it does not show for having nothing on them too)
    ...TABS.flatMap(([id, label, panels]) => [[`tab ${id}`, label], ...panels.filter(Boolean).map(([p]) => [`a panel of ${id}`, p])]),
    ...actions.list().flatMap((a) => [[`action ${a.id}`, a.title], [`action ${a.id}'s description`, a.description]]),
  ].filter(([, t]) => typeof t === 'string');
  const theirs = words.filter(([, t]) => OTHERS.test(t));
  ok(words.length > 300 && !theirs.length, `no command, path, tab (shown or not), panel or action of the ${words.length} names it has names a feature only other editions have${theirs.length ? `: ${theirs.map(([w, t]) => `${w} ("${t.match(OTHERS)[0]}")`).join('; ')}` : ''}`);
}

// nor do the notes and messages in its source: a text with a space in it, in quotes, that speaks of such a feature
// (What's new is checked above). Left as they are: the legend of symbols draws the marker's split bubble, view number
// over sheet number, and sheet metal and reinforced concrete are materials.
{
  const KEEP = new Set(['Section marker: view / sheet', 'Elevation marker: view / sheet', 'Galvanised Steel Sheet', 'Reinforced concrete frame']);
  const files = [];
  const walk = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) { if (e.name !== 'tests') walk(p); } else if (/\.ts$/.test(e.name) && !e.name.endsWith('.d.ts')) files.push(p);
    }
  };
  walk(path.join(root, 'src'));
  for (const id of listed) if (fs.existsSync(path.join(root, 'plugins', id))) walk(path.join(root, 'plugins', id));
  const said = [];
  for (const f of files) {
    if (f.endsWith(path.join('src', 'ui', 'whatsnew.ts'))) continue;
    fs.readFileSync(f, 'utf8').split('\n').forEach((line, i) => {
      if (/^\s*(\/\/|\*|\/\*)/.test(line)) return;
      for (const m of line.matchAll(/'((?:[^'\\]|\\.)*)'|`([^`]*)`/g)) {
        const t = m[1] ?? m[2];
        if (t.includes(' ') && OTHERS.test(t) && !KEEP.has(t)) said.push(`${path.relative(root, f)}:${i + 1} "${t.slice(0, 60)}"`);
      }
    });
  }
  ok(files.length > 300 && !said.length, `no note or message in the ${files.length} source files of the kernel and its plugins names a feature only other editions have${said.length ? `: ${said.join('; ')}` : ''}`);
}

// ---------------------------------------------------------------- the sample project
const { buildSampleProject } = await import('../plugins/sample-project/sample.js');
const doc = await quiet(() => buildSampleProject(who));
const regen = new Regen(doc);
app.doc = doc; app.regen = regen;
{
  const cats = [...new Set([...doc.elements()].map((e) => e.cat))];
  const unknown = cats.filter((c) => !categories.get(c));
  ok(doc.c.elements.size > 150 && !unknown.length, `the sample project is built: ${doc.c.elements.size} elements of ${cats.length} classes, each a class of this edition${unknown.length ? `; not: ${unknown.join(', ')}` : ''}`);
  const by = doc.toJSON().meta?.plugins?.by || {};
  ok(Object.keys(by).length === listed.length && listed.every((id) => by[id]) && !by.kernel, 'the project says which plugins wrote it: the edition\'s');
  const bad = [];
  let parts = 0;
  await quiet(() => {
    for (const e of doc.elements()) {
      if (e.viewId || ['level', 'grid', 'room'].includes(e.cat)) continue;
      let g = null;
      try { g = regen.get(e.id); parts += (partsFor(e, g, 'medium') || []).length; } catch (err) { bad.push(`${e.cat}: ${err.message}`); continue; }
      if (!g) bad.push(`${e.cat}:${e.id}`);
    }
  });
  ok(!bad.length && parts > 200, `every element's geometry is worked out (${parts} parts)${bad.length ? `; not: ${bad.slice(0, 5).join(', ')}` : ''}`);
  // the properties of its elements, types and views, and their schedule fields (shown now or not), and Massing Settings'
  // tabs with what is on them, name no feature only other editions have either
  const { params, paramsForAll } = await import('../src/kernel/api.js');
  const { viewParams } = await import('../src/model/params.js');
  const { settingsTabs, settingsRows } = await import('../plugins/massing-modelling/settings.js');
  const { massingSettings } = await import('../plugins/massing-modelling/catalog.js');
  const types = [...doc.c.types.values()];
  const labels = (of, list) => (list || []).flatMap((p) => [[of, p.label], [of, p.group], [of, p.button]]);
  const fields = (of, f) => Object.values(f || {}).map((d) => [of, d.label]);
  const rows = [
    ...params.entries().flatMap(([cat, d]) => [...labels(cat, d.instance), ...fields(`${cat}'s fields`, d.fields)]),
    ...paramsForAll.all().flatMap((d) => [...cats.flatMap((c) => labels(c, d.instance?.(c))), ...fields('fields', d.fields)]),
    ...types.flatMap((t) => [...labels(`type ${t.id}`, params.get(t.cat)?.type?.(t, doc)), ...paramsForAll.all().flatMap((d) => labels(`type ${t.id}`, d.type?.(t, doc)))]),
    ...[...doc.c.views.values()].flatMap((v) => labels(`${v.kind} view`, viewParams(v))),
  ];
  const settings = settingsTabs.all().map((t) => [`settings tab ${t.id}`, t.label]);
  // (just enough of a document for the rows: every text put on an element)
  globalThis.document = { createElement: () => ({
    style: { setProperty() {} }, setAttribute(_k, v) { settings.push(['settings', v]); }, addEventListener() {}, append(...kids) { for (const k of kids) if (typeof k === 'string') settings.push(['settings', k]); },
  }) };
  const body = document.createElement('div');
  for (const s of [{}, { lat: 45, lon: 9 }]) {
    const S = massingSettings({ settings: { massing: s } });
    for (const r of settingsRows.all()) r.build({ body, s: structuredClone(s), S, cur: (k) => s[k] ?? S[k], set: () => () => {}, render() {}, doc });
  }
  delete globalThis.document;
  const shown = [...rows, ...settings].filter(([, t]) => typeof t === 'string' && t);
  const theirs = shown.filter(([, t]) => OTHERS.test(t));
  ok(rows.length > 500 && settings.some(([, t]) => /^Not set: .*IFC/.test(t)) && settings.some(([, t]) => t === 'Location') && !theirs.length,
    `no property, schedule field, settings tab or note of the ${shown.length} texts they show names such a feature${theirs.length ? `: ${[...new Set(theirs.map(([w, t]) => `${w}: "${t}"`))].join('; ')}` : ''}`);
  const { buildSection } = await import('../plugins/views-sections/sectionView.js');
  const { scheduleRows } = await import('../plugins/schedules/scheduleView.js');
  let plans = 0, sections = 0, schedules = 0, items = 0;
  const failed = [];
  await quiet(() => {
    for (const v of doc.c.views.values()) {
      try {
        if (v.kind === 'plan') { items += buildPlan(doc, regen, v).items.length; plans++; }
        else if (v.kind === 'section') { const geo = sectionGeometry(doc, regen, v); if (geo) { items += buildSection(doc, regen, v, geo).items.length; sections++; } }
        else if (v.kind === 'schedule') { scheduleRows(doc, regen, v); schedules++; }
      } catch (err) { failed.push(`${v.name}: ${err.message}`); }
    }
  });
  const kinds = [...new Set([...doc.c.views.values()].map((v) => v.kind))];
  ok(!failed.length && !noise.length && plans > 3 && sections > 0 && schedules > 0 && items > 1000,
    `its views are drawn: ${plans} plans, ${sections} sections and elevations, ${schedules} schedules (kinds of view: ${kinds.join(', ')})${failed.length || noise.length ? `; ${[...failed, ...noise].slice(0, 3).join(' | ')}` : ''}`);
  const again = new Doc(JSON.parse(JSON.stringify(doc.toJSON())));
  ok(again.c.elements.size === doc.c.elements.size && again.c.views.size === doc.c.views.size, 'it is saved and opened with everything in it');
}

// ---------------------------------------------------------------- saved as IFC, and opened again
{
  const { projectFormats } = await import('../src/kernel/api.js');
  const { projectFile } = await import('../src/io/save.js');
  const { saveShapes } = await import('../src/model/shapes.js');
  const { readProjectFile } = await import('../plugins/io-ifc-import/ifcImport.js');
  const json = doc.toJSON({ shapes: saveShapes(doc, regen) });
  const fmt = projectFormats.get(projectFile());
  const text = fmt ? await quiet(() => fmt.write(doc, regen, { json, extras: {} })) : '';
  ok(projectFile() === 'ifc' && fmt?.ext === '.ifc' && /^ISO-10303-21;/.test(text) && /FILE_SCHEMA\(\('IFC4'\)\)/.test(text), `Save writes the project as IFC4 (${Math.round(text.length / 1024)} KB)`);
  // About says what Save writes: the edition's format (as files.saveFormat does); with none named, no file format at all
  const { projectLine } = await import('../src/ui/dialogs.js');
  const { setProjectFile, projectFormat } = await import('../src/io/save.js');
  const said = projectLine();
  setProjectFile(null);
  const none = projectLine();
  const noFormat = projectFormat();
  setProjectFile('ifc');
  const words = (h) => h.split(/<[^>]+>/).join(''); // (the words of the line, for the message)
  ok(projectFormat() === fmt && /saved as IFC project files \(<code>\.ifc<\/code>\)/.test(said) && (said.match(/<code>/g) || []).length === 1
    && noFormat === null && !/<code>|saved as/.test(none),
    `and About says so: "${words(said)}" (with no format named: "${words(none)}")`);
  const appLine = (text.match(/IFCAPPLICATION\([^;]*\);/) || [''])[0];
  ok(appLine.includes(`'${EDITION.branding.name}'`), `naming the edition as the application that wrote it (${appLine.replace(/^[^(]*\(/, '').slice(0, 60)})`);
  const back = await readProjectFile(new TextEncoder().encode(text));
  const again = back && new Doc(back.json, who);
  ok(again && JSON.stringify(back.json) === JSON.stringify(json) && again.c.elements.size === doc.c.elements.size, `and Open reads it back as the same project (${again?.c.elements.size} elements, every record as it was)`);
}

// ---------------------------------------------------------------- as a plain IFC export, and imported
{
  const { exportIFC } = await import('../plugins/io-ifc-export/ifc.js');
  const { importIFC } = await import('../plugins/io-ifc-import/ifcImport.js');
  const require = createRequire(import.meta.url);
  const W = require('../vendor/web-ifc/node/web-ifc-api-node.js');
  const api = new W.IfcAPI();
  api.SetWasmPath(fileURLToPath(new URL('vendor/web-ifc/node/', ROOT)), true);
  await api.Init();
  const text = await quiet(() => exportIFC(doc, regen, {}));
  ok(/^ISO-10303-21;/.test(text) && /IFCWALL/.test(text) && /IFCSLAB/.test(text) && /IFCBUILDINGSTOREY/.test(text) && !noise.length, `it is written as IFC (${Math.round(text.length / 1024)} KB)`);
  const back = newProject(who, { name: 'Read back', levels: [] });
  const res = await quiet(() => importIFC(new TextEncoder().encode(text), back, { api, W }));
  const count = (d, c) => d.byCat(c).length;
  const same = ['level', 'grid', 'wall', 'door', 'window', 'opening', 'floor', 'roof', 'column', 'beam', 'footing', 'room'].filter((c) => categories.get(c));
  const differ = same.filter((c) => count(doc, c) !== count(back, c)).map((c) => `${c} ${count(doc, c)} -> ${count(back, c)}`);
  ok(res && !differ.length, `read back, its storeys, grids, walls, doors, windows, slabs, roofs, columns, beams, footings and rooms are there as themselves (${same.map((c) => `${c} ${count(back, c)}`).join(', ')})${differ.length ? `; differ: ${differ.join(', ')}` : ''}`);
  const r2 = new Regen(back);
  const bad = [...back.elements()].filter((e) => !e.viewId && !['level', 'grid', 'room'].includes(e.cat) && !r2.get(e.id));
  ok(!bad.length, `and every element read back has its geometry${bad.length ? `; not: ${bad.slice(0, 5).map((e) => `${e.cat}:${e.id}`).join(', ')}` : ''}`);
}

console.log(fails ? `\n${fails} FAILING` : '\nALL PASS');
process.exit(fails ? 1 : 0);
