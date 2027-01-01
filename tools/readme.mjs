// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The README, the list of actions and the changelog: node tools/readme.mjs [--write]
//
// README.md, docs/ACTIONS.md and CHANGELOG.md are the open edition's, written from its manifest
// (editions/open.json), the description of each of its plugins (plugin.json), and the actions it has and
// the entries of What's new it shows, as the tests' harness loads them. --write writes all three; without
// it, this checks that they are current and exits 1 if not. tests/repo_docs.mjs runs the same check. The
// README and the changelog are written where the open edition's own files are kept (OWN_DIR, below).
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
export const README = 'README.md';
export const ACTIONS = 'docs/ACTIONS.md';
export const CHANGELOG = 'CHANGELOG.md';
// The open edition's own files: its README, its licence, the pages and forms of its public repository.
// They are at the root of its tree and of its public repository; a repository that builds the open
// edition beside others keeps them in OWN_DIR, as its root holds files of its own.
export const OWN_DIR = 'editions/open';
export const OWN_FILES = [README, CHANGELOG, 'LICENSE', 'CONTRIBUTING.md', 'SECURITY.md', '.github/ISSUE_TEMPLATE/bug_report.yml',
  '.github/ISSUE_TEMPLATE/feature_request.yml', '.github/ISSUE_TEMPLATE/question.yml', '.github/ISSUE_TEMPLATE/config.yml',
  '.github/pull_request_template.md', 'CODE_OF_CONDUCT.md', 'SUPPORT.md', 'MAINTAINERS.md', '.github/CODEOWNERS', 'TRADEMARKS.md',
  'docs/cla/individual.md', 'docs/cla/entity.md'];
/** Where the file at path `f` of the open tree is kept in the folder `dir`: in OWN_DIR if it is one of the edition's own and that folder is there. */
export const ownPath = (f, dir = ROOT) => (OWN_FILES.includes(f) && fs.existsSync(path.join(dir, OWN_DIR)) ? `${OWN_DIR}/${f}` : f);
// The public repository, for its badges and links; the pictures the open README shows (docs/images/): drawings of
// what it is (IMAGES), and screenshots of it, with a sample model open (SHOTS). The app loads none of them.
export const PUBLIC_REPO = 'cube-ms-Technologies/opencube-bim';
export const MAKER_SITE = 'https://cube.ms';
export const IMAGES = ['docs/images/hero.svg', 'docs/images/features.svg', 'docs/images/architecture.svg'];
const shot = (file, alt, width = '100%') => `<img src="docs/images/${file}.webp" alt="${alt}" width="${width}">`;
export const SHOTS = {
  editor: shot('screen-hospital', 'The editor with the sample hospital in four views: the building in 3D, its ducts, pipes and trays, a floor plan and a section'),
  dark: shot('screen-office-dark', 'The editor in its dark theme with the sample office: a wall selected in the plan and in 3D, its properties, and the room schedule'),
  phone: shot('screens-phone', 'The viewer on a phone: its first page, the details of the green roof, the office cut open from its side, and a walk to the clinic'),
  samples: [
    ['Office', 'about 300 elements', 'sample-office'], ['Clinic', 'about 4,000 elements', 'sample-clinic'], ['Hospital', 'about 18,000 elements', 'sample-hospital'],
    ['Structure', 'foundations, frame and helipad', 'sample-hospital-structure'], ['Services', 'air, water and power', 'sample-hospital-services'],
    ['Entrance', 'on a walk through the model', 'sample-hospital-entrance'],
  ].map(([title, about, file]) => `    <td width="33%" align="center">${shot(file, `${title}: ${about}`)}<br><b>${title}</b><br><sub>${about}</sub></td>`),
};

/** What `body` prints last, as JSON, run where the tests' harness has loaded an edition in this folder (`at(...path)` names a module there). */
function fromEdition(dir, edition, what, body) {
  const at = (...p) => JSON.stringify(pathToFileURL(path.join(dir, ...p)).href);
  const script = `await import(${at('tests', 'harness.mjs')}); ${body(at)}`;
  const env = { ...process.env };
  if (edition) env.OPENCUBE_TEST_EDITION = edition; else delete env.OPENCUBE_TEST_EDITION;
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', script], { cwd: dir, encoding: 'utf8', maxBuffer: 1 << 26, env });
  if (r.status !== 0) throw new Error(`${what} could not be listed: ${(r.stderr || '').split('\n').slice(-3).join(' ')}`);
  return JSON.parse(r.stdout.trim().split('\n').pop());
}

/** The actions of an edition, as its tests' harness loads it in this folder: [{ id, title, description, input, plugin }]. */
export const listActions = (dir, edition) => fromEdition(dir, edition, 'The actions',
  (at) => `const { actions } = await import(${at('src', 'kernel', 'actions.js')}); console.log(JSON.stringify(actions.list()));`);

/** What's new as an edition shows it, the releases made, what each release is and the app's version: { entries: [{ id, date, title, items }], releases: [{ version, date }], summaries: { version: [paragraph] }, version }. */
export const listWhatsNew = (dir, edition) => fromEdition(dir, edition, "What's new",
  (at) => `const w = await import(${at('src', 'ui', 'whatsnew.js')}); const { VERSION } = await import(${at('src', 'ui', 'brand.js')}); console.log(JSON.stringify({ entries: w.entries(), releases: w.RELEASES, summaries: w.RELEASE_SUMMARIES || {}, version: VERSION }));`);

const SEMVER = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const older = (a, b) => { const x = a.split('.').map(Number), y = b.split('.').map(Number); return x[0] - y[0] || x[1] - y[1] || x[2] - y[2]; };
/** What is wrong with the releases (RELEASES in src/ui/whatsnew.ts) and the app's version (VERSION in src/ui/brand.ts): [] when nothing. */
export function releaseProblems(releases, version) {
  const out = [];
  if (!SEMVER.test(version)) out.push(`the version ${version} is not MAJOR.MINOR.PATCH`);
  releases.forEach((r, i) => {
    if (!SEMVER.test(r.version)) out.push(`release ${r.version} is not MAJOR.MINOR.PATCH`);
    if (!DAY.test(r.date)) out.push(`release ${r.version}'s date ${r.date} is not YYYY-MM-DD`);
    const next = releases[i + 1];
    if (next && SEMVER.test(next.version) && SEMVER.test(r.version) && (older(next.version, r.version) >= 0 || next.date > r.date)) out.push(`release ${r.version} is not newer than ${next.version}, which follows it (newest first)`);
  });
  if (releases.length && SEMVER.test(version) && releases[0].version !== version) out.push(`the version ${version} is not the newest release, ${releases[0].version}`);
  return out;
}

/**
 * CHANGELOG.md of an edition: its What's new entries by release, newest first, each release with what it is
 * (`summaries`, by version) above its entries. The entries not released yet are under the app's `version` when
 * no release has it yet (the release they are on the way to), else under Unreleased.
 */
export function changelogText({ entries, releases, summaries = {}, version = null }, manifest) {
  const name = manifest.branding?.name || 'the app';
  const lines = ['# Changelog', '',
    `What has changed in ${name} that its users see, newest first and by release. It is the app's What's new (File >`,
    "What's new), with the notes this edition's plugins bring: `node tools/readme.mjs --write` writes this file from",
    "`src/ui/whatsnew.ts` and the plugins' `whatsnew.ts`, so a change is described there and not here. Versions follow",
    'semantic versioning, as `CONTRIBUTING.md` (Versions and releases) says.', ''];
  // (oldest first, each release takes the entries up to its day that the one before it did not)
  const byRelease = new Map();
  let rest = entries.slice();
  for (const r of releases.slice().reverse()) {
    byRelease.set(r, rest.filter((e) => e.date <= r.date));
    rest = rest.filter((e) => e.date > r.date);
  }
  const section = (heading, list, summary = []) => {
    lines.push(heading, '');
    for (const p of summary) lines.push(p, '');
    if (!list.length) lines.push('Nothing users see.', '');
    for (const e of list) lines.push(`### ${e.date}: ${e.title}`, '', ...e.items.map((t) => `- ${t}`), '');
  };
  const next = version && SEMVER.test(version) && (!releases.length || (SEMVER.test(releases[0].version) && older(releases[0].version, version) < 0)) ? version : null;
  if (rest.length || !releases.length || next) section(next ? `## ${next} (unreleased)` : '## Unreleased', rest, next ? summaries[next] : []);
  for (const r of releases) section(`## ${r.version} (${r.date})`, byRelease.get(r), summaries[r.version]);
  return lines.join('\n');
}

/** docs/ACTIONS.md: every action, by the plugin that registers it. `writtenBy` ends its first paragraph. */
export function actionsText(list, manifest, writtenBy) {
  const props = (input) => Object.entries(input?.properties || {}).map(([k, v]) => `\`${k}\`${(input.required || []).includes(k) ? ' (required)' : ''}: ${v.enum ? v.enum.map((e) => `\`${JSON.stringify(e)}\``).join(', ') : v.type || 'any'}`).join('; ') || 'none';
  const byPlugin = new Map();
  for (const a of list) (byPlugin.get(a.plugin) || byPlugin.set(a.plugin, []).get(a.plugin)).push(a);
  const lines = [`# Actions`, '', `Every action ${manifest.branding?.name || 'the app'} has, by the plugin that registers it (${list.length} in all). An action is run`,
    'with `actions.run(id, input)` and gives back plain data; `actions.list()` describes them all and',
    `\`docs/PLUGINS.md\` ("Actions") says how they work. ${writtenBy}`, ''];
  for (const [plugin, acts] of [...byPlugin].sort(([a], [b]) => (a === 'kernel' ? -1 : b === 'kernel' ? 1 : a.localeCompare(b)))) {
    lines.push(`## ${plugin}`, '');
    for (const a of acts) lines.push(`### \`${a.id}\`: ${a.title}`, '', a.description || '', '', `Input: ${props(a.input)}.`, '');
  }
  return lines.join('\n');
}

/**
 * README.md of an edition: what it is, how to run it, how it is made, its plugins and its tests.
 * `plugins` are their plugin.json records; `tests` is the number of test files to say, if any; `licence`
 * adds the section on the licence; `look` (the open edition's) adds the pictures, the badges, the links to
 * the website, where it is hosted and a section on contributing, and folds the list of plugins by group.
 */
export function readmeText(manifest, { plugins, actions, tests = null, licence = false, look = false }) {
  const b = manifest.branding || {};
  const name = b.name || 'BIM';
  // (a plugin's group: what its plugin.json says, else what its id starts with)
  const groups = [
    ['Architecture', /^arch-/], ['Structure', /^struct-/], ['Building services', /^mep-/], ['Site and massing', /^(civil|massing|site)-/],
    ['Documentation', /^(annotate-|datums|views-|schedules|print-)/], ['Objects', /^(families-|object-|profiles)/],
    ['Exchange', /^io-/], ['Project', /^(sample-|feedback)/],
  ];
  const groupOf = (p) => p.group || groups.find(([, re]) => re.test(p.id))?.[0] || 'Other';
  const titles = [...groups.map(([t]) => t), ...new Set(plugins.map(groupOf).filter((t) => t !== 'Other' && !groups.some(([g]) => g === t)))];
  const placed = new Set();
  const sections = [];
  for (const title of titles) {
    const ps = plugins.filter((p) => groupOf(p) === title && !placed.has(p.id));
    if (!ps.length) continue;
    ps.forEach((p) => { placed.add(p.id); });
    sections.push(...groupText(title, ps, look));
  }
  const rest = plugins.filter((p) => !placed.has(p.id));
  if (rest.length) sections.push(...groupText('Other', rest, look));
  const site = (b.links || [])[0];
  const badge = (label, value, colour) => `https://img.shields.io/badge/${encodeURIComponent(label.replace(/-/g, '--'))}-${encodeURIComponent(value.replace(/-/g, '--'))}-${colour}?style=flat-square`;
  const top = look ? [
    '<p align="center">',
    `  <a href="${site?.url || MAKER_SITE}"><img src="${IMAGES[0]}" alt="${name}: building information modelling in the browser" width="100%"></a>`,
    '</p>', '',
    '<p align="center">',
    `  <a href="https://github.com/${PUBLIC_REPO}/actions/workflows/tests.yml"><img alt="Tests" src="https://github.com/${PUBLIC_REPO}/actions/workflows/tests.yml/badge.svg"></a>`,
    `  <a href="LICENSE"><img alt="Licence: AGPL-3.0-only" src="${badge('licence', 'AGPL-3.0-only', '4794ba')}"></a>`,
    `  <a href="docs/IFC-PROJECT-FILE.md"><img alt="openBIM: IFC4" src="${badge('openBIM', 'IFC4', '2f7aa0')}"></a>`,
    `  <a href="#what-it-has"><img alt="Plugins: ${plugins.length}" src="${badge('plugins', String(plugins.length), '1f5f80')}"></a>`,
    `  <a href="#running-it"><img alt="Written in TypeScript" src="${badge('written in', 'TypeScript', '0e1e33')}"></a>`,
    '</p>', '',
    '<p align="center">',
    `  <a href="${site?.url || MAKER_SITE}"><b>Website</b></a> &nbsp;&middot;&nbsp;`,
    '  <a href="#running-it"><b>Run it</b></a> &nbsp;&middot;&nbsp;',
    '  <a href="docs/PLUGIN-TUTORIAL.md"><b>Write a plugin</b></a> &nbsp;&middot;&nbsp;',
    '  <a href="docs/ACTIONS.md"><b>Actions</b></a> &nbsp;&middot;&nbsp;',
    '  <a href="CONTRIBUTING.md"><b>Contribute</b></a>',
    '</p>', '',
  ] : [`# ${name}`, ''];
  return [
    ...top,
    `${look ? `**${name}**` : name}: ${b.about || 'building information modelling in the browser.'}`, '',
    ...(look ? [SHOTS.editor, ''] : []),
    'It works on openBIM: the model is made of IFC classes, storeys, types and properties, and is worked on in plans,',
    'sections, elevations, 3D views and schedules, side by side, with a Properties panel, a Project Explorer, temporary',
    'dimensions, grips and sketch mode. The tools are down the left, in a ribbon along the top or in one slim row, as you',
    'choose. It is written in TypeScript and runs as plain ES modules with its types stripped: no bundle, and nothing to',
    'compile while you work on it.', '',
    ...(look ? [
      '## What you can do with it', '',
      `<img src="${IMAGES[1]}" alt="What it does: model in 3D, draw from the model, openBIM exchange, schedules and print, plugins, runs in the browser" width="100%">`, '',
      '- **Model a building.** Walls, doors, windows, slabs, roofs, stairs, ramps, railings and glazed facades; columns, beams and',
      '  foundations; ducts, pipes, cable trays and the equipment they serve; terrain, parking and early massing studies.',
      '- **Draw from the model.** Plans, sections and elevations are views of the one model, so a change shows in all of them.',
      '  Dimensions, tags, text and hatches go on top, and a view prints or exports to PDF.',
      '- **Take quantities.** Schedules of doors, rooms, walls, ducts and more are worked out from the model and export to CSV.',
      '- **Exchange openBIM files.** A project is saved as an IFC4 file that other IFC tools open, and it opens here again as',
      '  the same project. IFC files from elsewhere open too, PDF and DXF drawings go under a plan, and the model exports to OBJ.',
      '- **Walk through it.** Go round the building at eye level, or cut it open with a clip zone.',
      '- **Add to it.** Every feature is a plugin, and yours can add classes, tools, views and exporters the same way.', '',
      '## Working in it', '',
      'Several views are open at once and show the same model. Pick a wall in a plan and it is picked in 3D too; its length,',
      'type and other properties are in the Properties panel, and grips and dimensions on the drawing change it in place. The',
      'Project Explorer lists every view, schedule and type. Views and panels are tabs that can be dragged side by side.', '',
      SHOTS.dark, '',
      'Your first project asks how you like to work: where the tools are, light or dark, what the mouse does, and whether',
      'shortcuts are two letters or one. File > Set Up the Interface asks again at any time, and a tour of six short steps',
      'shows someone new round the window. Shortcuts of your own can be set, exported and brought to another computer.', '',
      '## Sample models', '',
      'Three buildings to look around in and to change, each with its architecture, structure and building services, and its',
      'plans, sections and schedules. The start screen offers them, and so does File > Open Sample Model.', '',
      '<table>', '  <tr>', ...SHOTS.samples.slice(0, 3), '  </tr>', '</table>', '',
      'The office is the quickest to open and the easiest to learn on. The clinic is a good first look at dense building',
      'services. The hospital has seven levels, from a plant basement to a helipad, and shows how the app does with a large model:',
      'it takes a few seconds to appear.', '',
      'The clinic and the hospital have views set up for one trade at a time. In the hospital, one shows the concrete frame on',
      'its foundations with the steel of the entrance and the helipad, and another the ducts, pipes and cable trays of every',
      'floor. Walk takes you to the front door and in, up the stairs and through the wards.', '',
      '<table>', '  <tr>', ...SHOTS.samples.slice(3), '  </tr>', '</table>', ''] : []),
    '## Running it', '',
    '```bash', 'python3 serve.py', '```', '',
    'and open http://127.0.0.1:8790 (or double-click `start.bat` on Windows, `start.command` on macOS). It needs Python 3 and',
    'Node 22.18 or later: `serve.py` serves each TypeScript module with its types stripped, as it is asked for. Any static web',
    'server works too, once the app is built: `npm ci`, then `npm run build` (into `dist/`), which bundles and minifies what the',
    'page loads, so it opens with about a hundred files where it would ask for hundreds. Have that server send',
    'the page\'s Content Security Policy as a header too, with `frame-ancestors \'none\'`: the build writes it into',
    '`dist/_headers`, which Netlify and Cloudflare Pages read (`serve.py` sends it itself).', '',
    'It runs in a desktop browser: Chrome or Edge 111 or later, Firefox 121 or later, or Safari 16.4 or later (it needs',
    'import maps, module workers, WebGL 2, WebAssembly, IndexedDB and CSS `:has()`). The browser tests run in Chromium, and',
    '`tests/browsers.mjs` opens the app in Firefox and in WebKit (Safari\'s engine) too. Saving back to the file a project',
    'came from is Chrome\'s and Edge\'s: in Firefox and Safari, Save downloads the file.',
    'The interface is in English only, for now.', '',
    '### On a phone or a tablet', '',
    'The app is made for laptops and desktops, and says so the first time it is opened on a phone or a tablet. There it is a',
    'viewer: open a sample model or a file, turn it with one finger, move and zoom with two, and tap an element to read its',
    'sizes and properties. It cuts the building open from above, below and every side, measures between two points, walks',
    'through it, and shows its plans, sections and elevations. Nothing in it changes the project.', '',
    ...(look ? [SHOTS.phone, ''] : []),
    'The tools are in a bar along the bottom, behind one round button, or in a column at the side: Tool position, in its menu.',
    'The menu also opens the full editor on the same screen, and the main menu there goes back to the viewer. With `?viewer` at',
    'the end of the address a computer shows the viewer too, and with `?nostart` a phone opens the editor.', '',
    '## How it is made', '',
    ...(look ? [`<img src="${IMAGES[2]}" alt="How it is made: an edition names its plugins; a small kernel with contribution points; plugins by discipline" width="100%">`, ''] : []),
    'A small kernel and plugins. The kernel holds the document (records, transactions, change sets, undo), the views, the',
    'tools, the shell and the contribution points; the features (the classes of element, the exporters, the panels) are',
    'plugins that register what they add and take it back out when they are unloaded. An edition is a manifest that names',
    'the plugins it loads (`editions/`). The kernel registers a few classes of its own (`src/model/categories.ts`): storeys,',
    'groups, clip zones, view markers and colour fill legends, generic objects, and the classes a custom object can be made',
    'in that no plugin brings (built-in and system furniture, equipment, site elements, vegetation, parking, people and',
    'vehicles). It asks a class\'s definition what to do with its elements rather than naming the class: `tests/kernel_classes.mjs`',
    'fails where it names one that no plugin here brings (`tests/kernel-classes.json` lists any it still does).', '',
    ...(look ? [] : ['```', 'index.html -> src/main.js -> edition manifest -> src/kernel (document, views, tools, shell, contribution points)',
      '                                         \\-> plugins/<id> (index.ts: activate(api) registers classes, commands, actions...)', '```', '']),
    '- **Writing a plugin:** `docs/PLUGIN-TUTORIAL.md` builds a working plugin step by step, and `docs/PLUGINS.md` is the',
    '  reference: every contribution point, with an example.',
    `- **Actions:** every operation as a named function with a JSON schema for its input and a plain result (${actions} in this edition): \`docs/ACTIONS.md\`.`,
    '- **The IFC project file:** projects are saved as IFC4 files that any IFC tool opens, and that open again as the same',
    '  project; the property sets that carry it are specified in `docs/IFC-PROJECT-FILE.md`.',
    '- **Collaboration-ready document:** field-level change sets, a server-ordered merge, presence, permissions and history',
    '  interfaces anyone can implement: `docs/COLLABORATION.md`.', '',
    '## What it has', '', ...sections,
    '## Tests', '',
    `${tests != null ? `${tests} test files: the` : 'The tests cover the'} document core and its merge, every plugin on its own, every action run with its example input,`,
    'the IFC project file round trip, imports and exports, drawings and schedules. They run under Node 22.18 or later, each file',
    'its own process:', '',
    '```bash', 'node tools/run-tests.mjs', '```', '',
    'or one at a time (`node tests/edition_open.mjs`). How much of each part of the app they run is counted on every',
    'pull request, and may not go down (`node tools/coverage.mjs --run`, `tests/coverage.json`).', '',
    '## Privacy', '',
    'What you make stays on your computer: the app asks its server only for its own files, and keeps your projects,',
    'settings and autosaves in the browser.',
    ...(look ? ['A site that serves it can have it report its own errors, with no file names or contents (`hosting/README.md` says',
      'what a report holds). The app you run yourself reports nothing.',
      'Such a site can also have its page count visits with Google Analytics, without the name of any project or file',
      '(`hosting/README.md` says what Google is told); the app you run yourself counts none.'] : []),
    ...(plugins.some((p) => p.id === 'feedback') ? ['The Feedback button sends nothing by itself: you see what goes, and send it yourself, on GitHub or by email.'] : []),
    'The files you save and export carry what Project Details holds, the author (your name, when you start a project)',
    'and organization among them, also in an IFC file\'s header and a PDF\'s properties; clear them there to leave them',
    'out. The ids of the elements in a file are made afresh each time the app starts, so they do not tie files made in one',
    'browser together.', '',
    ...(look ? [
      '## Contributing', '',
      'Issues and pull requests are welcome. `CONTRIBUTING.md` says how to run the app and the tests, how code and commit',
      'messages are written here and what a pull request needs. For a new plugin, start with `docs/PLUGIN-TUTORIAL.md`, which',
      'builds a working one step by step; `docs/PLUGINS.md` is the reference.',
      'To report a vulnerability, follow `SECURITY.md` (privately, not in an issue). Questions go in an issue',
      '(`SUPPORT.md`); everyone taking part follows the code of conduct (`CODE_OF_CONDUCT.md`), and `MAINTAINERS.md`',
      'says who reviews and decides.', '',
    ] : []),
    ...(licence ? [
      '## Licence', '',
      `${name} is free software under the GNU Affero General Public License, version 3 only (AGPL-3.0-only): the`,
      'full text is in `LICENSE`, and `NOTICE` says who holds the copyright. The code, fonts and models made by others',
      'that it carries keep their own licences, listed in `THIRD-PARTY-NOTICES.md`. Contributions are made under a',
      'contributor licence agreement: see `CONTRIBUTING.md`.', '',
      `The licence covers the code, not the names: a changed version takes a name and look of its own, and may say it is`,
      `"based on ${name}". \`TRADEMARKS.md\` says what may be done with the names and the logos.`, '',
    ] : []),
    ...(look ? [
      '---', '',
      `<p align="center"><sub>${name} is made by <a href="${MAKER_SITE}">CUBE</a>${site ? ` &nbsp;&middot;&nbsp; <a href="${site.url}">${site.label}</a>` : ''}</sub></p>`, '',
    ] : []),
  ].join('\n');
}

/** A group of plugins in the README: a heading and a list, or (look) a folded list under its name and count. */
function groupText(title, ps, look) {
  const items = ps.map((p) => `- **${p.id}**: ${p.description || ''}`);
  if (!look) return [`### ${title}`, '', ...items, ''];
  return ['<details>', `<summary><b>${title}</b> (${ps.length} plugin${ps.length > 1 ? 's' : ''})</summary>`, '', ...items, '', '</details>', ''];
}

/** What README.md, docs/ACTIONS.md and CHANGELOG.md of the open edition hold, worked out from this folder. */
export function openDocs(dir = ROOT) {
  const manifest = JSON.parse(fs.readFileSync(path.join(dir, 'editions', 'open.json'), 'utf8'));
  const plugins = manifest.plugins.filter((id) => !/[/:]/.test(id)).map((id) => JSON.parse(fs.readFileSync(path.join(dir, 'plugins', id, 'plugin.json'), 'utf8')));
  const list = listActions(dir, 'open');
  return {
    [README]: readmeText(manifest, { plugins, actions: list.length, licence: true, look: true }),
    [ACTIONS]: actionsText(list, manifest, '`node tools/readme.mjs --write` writes this file.'),
    [CHANGELOG]: changelogText(listWhatsNew(dir, 'open'), manifest),
  };
}

/** The files of the three that are not what they would be written as (where they are kept in `dir`). */
export function staleDocs(dir = ROOT) {
  const want = openDocs(dir);
  return Object.keys(want).map((f) => [ownPath(f, dir), want[f]]).filter(([at, text]) => !fs.existsSync(path.join(dir, at)) || fs.readFileSync(path.join(dir, at), 'utf8') !== text).map(([at]) => at);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    if (process.argv.includes('--write')) {
      for (const [f, text] of Object.entries(openDocs())) { const at = path.join(ROOT, ownPath(f)); fs.mkdirSync(path.dirname(at), { recursive: true }); fs.writeFileSync(at, text); }
      console.log(`${ownPath(README)}, ${ACTIONS} and ${ownPath(CHANGELOG)} written`);
    } else {
      const stale = staleDocs();
      if (stale.length) { console.error(`${stale.join(' and ')} ${stale.length > 1 ? 'are' : 'is'} not current: node tools/readme.mjs --write`); process.exit(1); }
      console.log(`${ownPath(README)}, ${ACTIONS} and ${ownPath(CHANGELOG)} are current`);
    }
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
}
