// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The repository's own files: node tests/repo_docs.mjs
//
// README.md, docs/ACTIONS.md and CHANGELOG.md are what tools/readme.mjs writes from editions/open.json, the
// plugins' descriptions, their actions and What's new, by release, and the releases and the version are
// MAJOR.MINOR.PATCH, newest first, the newest the app's version; THIRD-PARTY-NOTICES.md is what tools/notices.mjs writes from
// vendor/manifest.json, and every file in vendor/ and types/vendor/ is as the manifest's SHA-256 records it; LICENSE is the GNU AGPL-3.0's text as the FSF publishes it (agpl-3.0.txt).
// CONTRIBUTING.md says how to run the app and the tests, where the plugin docs are, how comments and
// commit messages are written and that a pull request needs the contributor licence agreement;
// SECURITY.md says to report a vulnerability privately, and when it is answered; the code of conduct, the contributor
// licence agreements, the maintainers and code owners, where questions go and the trademark policy are there; the workflow runs the tests with Node 22,
// Python 3, Playwright's Chromium and ifcopenshell, and requires the IFC validation; .gitignore keeps out what runs write; start.command is executable;
// every Markdown code block ends on a fence of its own line.
// The open edition's own files are read where they are kept: at the root here, or in OWN_DIR where the
// edition is kept beside others (tools/readme.mjs).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const { openDocs, ownPath, README, ACTIONS, CHANGELOG, listWhatsNew, releaseProblems, changelogText } = await import('../tools/readme.mjs');
const { components, noticesText, sbomText, upstreamOf, tarballOf, checkAdvisories, checkLicenceTexts, ADVISORIES, latestOf, NOTICES, SBOM, MANIFEST, VENDORED, filesUnder, hashesOf } = await import('../tools/notices.mjs');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };
// (a file of the open tree, where this folder keeps it)
const read = (f) => (fs.existsSync(path.join(ROOT, ownPath(f))) ? fs.readFileSync(path.join(ROOT, ownPath(f)), 'utf8') : null);

const want = openDocs(ROOT);
for (const f of [README, ACTIONS, CHANGELOG]) ok(read(f) === want[f], `${f} is current (node tools/readme.mjs --write writes it)`);
{
  const { releases, version, summaries: real } = listWhatsNew(ROOT, 'open');
  const wrong = releaseProblems(releases, version);
  ok(!wrong.length, `the releases (RELEASES in src/ui/whatsnew.ts: ${releases.map((r) => r.version).join(', ') || 'none yet'}) and the version (${version}) are in order${wrong.length ? `: ${wrong.join('; ')}` : ''}`);
  const bad = releaseProblems([{ version: '0.2.0', date: '2026-12-01' }, { version: '0.2.0', date: '2027-01-01' }, { version: '1.0', date: '2026' }], '0.1.0');
  ok(bad.length === 4 && bad.some((t) => /0\.2\.0 is not newer than 0\.2\.0/.test(t)) && bad.some((t) => /not the newest release/.test(t)) && bad.some((t) => /1\.0 is not MAJOR/.test(t)) && bad.some((t) => /not YYYY-MM-DD/.test(t)),
    `releases out of order, a version that is not MAJOR.MINOR.PATCH, a date that is not a day and a version that is not the newest release are each found (${bad.length})`);
  const e = (date, title) => ({ id: `${date}-${title}`, date, title, items: [`about ${title}`] });
  const text = changelogText({ entries: [e('2026-12-20', 'c'), e('2026-12-10', 'b'), e('2026-12-01', 'a')], releases: [{ version: '0.2.0', date: '2026-12-10' }, { version: '0.1.0', date: '2026-12-05' }] }, { branding: { name: 'X' } });
  const at = (t) => text.indexOf(t);
  ok(at('## Unreleased') < at('### 2026-12-20: c') && at('### 2026-12-20: c') < at('## 0.2.0 (2026-12-10)') && at('## 0.2.0 (2026-12-10)') < at('### 2026-12-10: b')
    && at('### 2026-12-10: b') < at('## 0.1.0 (2026-12-05)') && at('## 0.1.0 (2026-12-05)') < at('### 2026-12-01: a') && text.includes('- about b'),
    'the changelog puts each entry under the first release made on or after its day, and those after the newest under Unreleased');
  // what a release is goes under its heading, above its entries; the entries not released yet are under the
  // app's version while no release has it, with what that release is to be
  const summaries = { '0.3.0': ['what 0.3.0 is'], '0.2.0': ['what 0.2.0 is'] };
  const ahead = changelogText({ entries: [e('2026-12-20', 'c'), e('2026-12-10', 'b')], releases: [{ version: '0.2.0', date: '2026-12-10' }], summaries, version: '0.3.0' }, { branding: { name: 'X' } });
  const at2 = (t) => ahead.indexOf(t);
  ok(!ahead.includes('## Unreleased') && at2('## 0.3.0 (unreleased)') >= 0 && at2('## 0.3.0 (unreleased)') < at2('what 0.3.0 is') && at2('what 0.3.0 is') < at2('### 2026-12-20: c')
    && at2('### 2026-12-20: c') < at2('## 0.2.0 (2026-12-10)') && at2('## 0.2.0 (2026-12-10)') < at2('what 0.2.0 is') && at2('what 0.2.0 is') < at2('### 2026-12-10: b'),
    'each release\'s summary is under its heading, above its entries, and the entries not released yet are under the version they are on the way to');
  const released = changelogText({ entries: [e('2026-12-20', 'c')], releases: [{ version: '0.2.0', date: '2026-12-10' }], summaries, version: '0.2.0' }, { branding: { name: 'X' } });
  ok(released.includes('## Unreleased') && !released.includes('what 0.3.0 is'), 'once the version is released, what comes after it is under Unreleased');
  const changelog = read(CHANGELOG) || '';
  ok((real?.[version] || []).length > 0 && changelog.indexOf((real?.[version] || [''])[0]) > changelog.indexOf(`## ${version} `) && changelog.indexOf(`## ${version} `) > 0,
    `CHANGELOG.md says what ${version}, the app's version, is, under its heading (RELEASE_SUMMARIES in src/ui/whatsnew.ts)`);
}
const actions = Number((want[ACTIONS].match(/\((\d+) in all\)/) || [])[1]);
ok(actions > 20 && want[README].includes(`(${actions} in this edition)`) && ['## Licence', 'GNU Affero General Public License', '`LICENSE`', '`THIRD-PARTY-NOTICES.md`', '`CONTRIBUTING.md`', '`TRADEMARKS.md`'].every((t) => want[README].includes(t)),
  `the README says how many actions there are (${actions}), and has a section on the licence that points to LICENSE, the notices, CONTRIBUTING.md and TRADEMARKS.md`);
ok(['`SECURITY.md`', '`SUPPORT.md`', '`CODE_OF_CONDUCT.md`', '`MAINTAINERS.md`'].every((t) => want[README].includes(t)),
  'the README points to the security policy, where questions go, the code of conduct and the maintainers');
ok(/interface is in English only/.test(want[README]), 'the README says the interface is in English only, for now');
ok(read(NOTICES) === noticesText(components()), `${NOTICES} is current (node tools/notices.mjs --write writes it from vendor/manifest.json)`);
ok(read(SBOM) === sbomText(components()), `${SBOM}, the software bill of materials, is current (node tools/notices.mjs --write writes it too)`);
{
  const app = JSON.parse(read(SBOM) || '{}').metadata?.component || {};
  const version = /export const VERSION = '([^']+)'/.exec(fs.readFileSync(path.join(ROOT, 'src/ui/brand.ts'), 'utf8'))?.[1];
  ok(app.licenses?.[0]?.license?.id === 'AGPL-3.0-only' && app.version === version && app.supplier?.name === 'CDBE Technologies Private Limited',
    `and gives the app's own licence by its SPDX id, its version and its supplier (${app.licenses?.[0]?.license?.id}, ${app.version}, ${app.supplier?.name})`);
}

// every file in vendor/ and types/vendor/ is a component's (or its licence text), at the SHA-256 the manifest records for it; each
// component's licence text is there, and what it says of its version is in the file it names (versionIn)
{
  const list = components();
  const recorded = new Set(list.flatMap((c) => Object.keys(c.sha256 || {})));
  const wrong = list.flatMap((c) => {
    const want = hashesOf(c), got = c.sha256 || {};
    return [...new Set([...Object.keys(want), ...Object.keys(got)])].filter((f) => want[f] !== got[f])
      .map((f) => `${c.id}: ${f} ${!(f in got) ? 'has no SHA-256' : !(f in want) ? 'is not one of its files' : 'is not the file recorded'}`);
  });
  ok(!wrong.length, `vendor/manifest.json records the SHA-256 of each component's files in vendor/ and types/vendor/ and of its licence text, and every one is the file recorded (${recorded.size} files; node tools/notices.mjs --hashes after replacing one on purpose)${wrong.length ? `: ${wrong.slice(0, 5).join('; ')}` : ''}`);
  const loose = VENDORED.flatMap((d) => filesUnder(d)).filter((f) => f !== MANIFEST && !recorded.has(f));
  ok(!loose.length, `every file in vendor/ and types/vendor/ is one of a component's, or its licence text${loose.length ? `; not: ${loose.slice(0, 5).join(', ')}` : ''}`);
  const text = (f) => (fs.existsSync(path.join(ROOT, f)) ? fs.readFileSync(path.join(ROOT, f), 'utf8') : null);
  const noLicence = list.filter((c) => text(c.licenceFile) === null).map((c) => `${c.id} (${c.licenceFile})`);
  const unsaid = list.filter((c) => !text(c.versionIn.file)?.includes(c.versionIn.text)).map((c) => `${c.id} (${c.versionIn.file})`);
  ok(!noLicence.length && !unsaid.length, `each component's licence text is in this tree, and its version is written where the manifest says${noLicence.length || unsaid.length ? `; not: ${[...noLicence, ...unsaid].slice(0, 5).join(', ')}` : ''}`);
}

// each component's licence as an SPDX expression; and for what was taken from npm, the package and its tarball, the integrity
// npm published it with, and which of the package's files each of its files is (node tools/notices.mjs --upstream, which needs the
// network, downloads the packages and checks every such file against them: the tests on GitHub run it)
{
  const list = components();
  const SPDX_IDS = new Set(['Apache-2.0', 'BSD-2-Clause', 'BSD-3-Clause', 'BSL-1.0', 'CC0-1.0', 'ISC', 'MIT', 'MPL-2.0', 'NCSA', 'OFL-1.1', 'LLVM-exception']);
  const badSpdx = list.filter((c) => !c.spdx || c.spdx.replace(/[()]/g, ' ').split(/\s+/).filter((t) => t && !['AND', 'OR', 'WITH'].includes(t))
    .some((t) => !SPDX_IDS.has(t) && !/^LicenseRef-[A-Za-z0-9.-]+$/.test(t))).map((c) => `${c.id} (${c.spdx})`);
  ok(!badSpdx.length, `each component gives its licence as an SPDX expression${badSpdx.length ? `; not: ${badSpdx.join(', ')}` : ''}`);
  const fromNpm = list.filter((c) => c.npm);
  const badNpm = fromNpm.flatMap((c) => {
    const { package: pkg, tarball, integrity, files } = c.npm;
    const why = [];
    if (tarball !== tarballOf(pkg || '')) why.push(`its tarball is not ${tarballOf(pkg || '')}`);
    if (!/^sha512-[A-Za-z0-9+/]{86}==$/.test(integrity || '')) why.push('it has no sha512 integrity');
    const mine = Object.keys(c.sha256 || {});
    const unused = Object.keys(files || {}).filter((k) => !mine.some((f) => (/[/*]$/.test(k) ? f.startsWith(k.replace(/\*$/, '')) : f === k)));
    if (unused.length) why.push(`${unused.join(', ')} is none of its files`);
    if (!Object.keys(upstreamOf(c).from).length) why.push('none of its files is said to be the package\'s');
    return why.map((w) => `${c.id}: ${w}`);
  });
  // a source the manifest names by its SHA-256 (one a licence asks to go with what it builds) is one this tree carries
  const named = list.flatMap((c) => [...c.source.matchAll(/SHA-256 ([0-9a-f]{64})/g)].map((m) => [c, m[1]]));
  const notHere = named.filter(([c, h]) => !Object.values(c.sha256 || {}).includes(h)).map(([c, h]) => `${c.id} (${h.slice(0, 12)})`);
  ok(!notHere.length, `the sources the manifest names by their SHA-256 are in this tree, as published (${named.length})${notHere.length ? `; not: ${notHere.join(', ')}` : ''}`);
  ok(fromNpm.length >= 9 && !badNpm.length, `the ${fromNpm.length} components taken from npm say from which package, its tarball and integrity, and which of its files each is${badNpm.length ? `: ${badNpm.join('; ')}` : ''}`);
}

// a licence text taken from a project's repository names where it is there, at the release the component is
// (licenceUpstream), and node tools/notices.mjs --upstream checks this tree's copy against it (here with answers of the
// tests' own: CI downloads the real ones). Emscripten's copy of a licence can change between its releases (musl's did),
// so each component that came with an Emscripten release names that release's copy.
{
  const list = components();
  const tag = (u) => /\/emscripten\/(?:tree\/)?([0-9][^/ ]*)/.exec(u || '')?.[1];
  const fromEmscripten = list.filter((c) => /github\.com\/emscripten-core\/emscripten\/tree\//.test(c.source));
  const unnamed = fromEmscripten.filter((c) => !c.licenceUpstream || tag(c.licenceUpstream) !== tag(c.source)).map((c) => `${c.id} (${tag(c.source)})`);
  ok(fromEmscripten.length >= 10 && !unnamed.length, `the ${fromEmscripten.length} components that came with an Emscripten release name its copy of their licence text, at that release${unnamed.length ? `; not: ${unnamed.join(', ')}` : ''}`);
  const bytes = (b) => ({ ok: true, arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.length) });
  const mine = (u) => fs.readFileSync(path.join(ROOT, list.find((c) => c.licenceUpstream === u).licenceFile));
  const same = await checkLicenceTexts(list, ROOT, async (u) => bytes(mine(u)));
  const musl6 = list.find((c) => c.id === 'pdfjs-wasm-musl')?.licenceUpstream;
  const other = await checkLicenceTexts(list, ROOT, async (u) => (u === musl6 ? bytes(Buffer.from('another text\n')) : u.includes('/4.0.23/') ? { ok: false } : bytes(mine(u))));
  ok(!same.problems.length && same.checked.length === list.filter((c) => c.licenceUpstream).length
    && other.problems.length === list.filter((c) => c.licenceUpstream?.includes('/4.0.23/')).length + 1 && other.problems.some((p) => p.startsWith('pdfjs-wasm-musl: ') && p.includes('is not the text at')),
  `the licence-text check passes where each text is its project's, and finds one that is not and one it could not download (${other.problems.length})`);
}

// node tools/notices.mjs --advisories sends npm's advisory database each package the vendored code was taken from, at the
// version this tree carries, fails on what it answers, and says which are behind their latest release (here with answers
// of the tests' own, as the database would give them; .github/workflows/advisories.yml asks the real one each week)
{
  const list = components();
  let sent = null;
  const answer = (body) => ({ ok: true, json: async () => body });
  const get = async (url, init) => {
    if (url === ADVISORIES) { sent = JSON.parse(init.body); return answer({ 'pdfjs-dist': [{ title: 'A probe ', severity: 'high', url: 'https://github.com/advisories/GHSA-test', vulnerable_versions: '<=99' }] }); }
    const name = Object.keys(sent).find((n) => latestOf(n) === url);
    return answer({ version: name === 'web-ifc' ? sent[name][0] : '999.0.0' });
  };
  const r = await checkAdvisories(list, get);
  const pdfjs = list.find((c) => c.id === 'pdfjs').npm.package;
  ok(sent && Object.keys(sent).length === new Set(list.filter((c) => c.npm).map((c) => c.npm.package.replace(/@[^@]*$/, ''))).size
    && sent['pdfjs-dist'][0] === pdfjs.slice(pdfjs.lastIndexOf('@') + 1),
  `the advisory check asks about each package the vendored code was taken from, at the version here (${JSON.stringify(sent)})`);
  ok(r.advisories.length === 1 && r.advisories[0].package === pdfjs && r.advisories[0].title === 'A probe' && r.current.length === 1 && r.current[0].startsWith('web-ifc@')
    && r.behind.length === Object.keys(sent).length - 1 && r.unchecked.includes('clipper') && !r.unchecked.includes('pdfjs'),
  'and reports what affects them, which are behind their latest release, and what was not taken from npm, so not asked about');
}

// every source file of this repository starts with the licence header, and NOTICE says the same of the whole
{
  const { withoutHeader, sourceFiles, withHeader, headerOf, LICENCE, HOLDER, YEAR } = await import('../tools/licence-headers.mjs');
  const older = '#!/usr/bin/env node\n// SPDX-License-Identifier: AGPL-3.0\n// Copyright (C) 2025 Someone Else\n\n// what it is\nrun();\n';
  const want = ['#!/usr/bin/env node', ...headerOf('.mjs'), '', '// what it is', 'run();', ''].join('\n');
  ok(withHeader(older, '.mjs') === want && withHeader('a {}\n', '.css') === [...headerOf('.css'), '', 'a {}', ''].join('\n'),
    'tools/licence-headers.mjs --write puts the header after a #! line, replaces one of another holder or licence, and adds one where there is none');
  const missing = withoutHeader(ROOT);
  ok(sourceFiles(ROOT).length > 600 && !missing.length, `every source file starts with its licence header, ${LICENCE} and the copyright of ${HOLDER}${missing.length ? `; not: ${missing.slice(0, 8).join(', ')} (node tools/licence-headers.mjs --write)` : ''}`);
  const notice = read('NOTICE') || '';
  ok(notice.includes(`Copyright (C) ${YEAR} ${HOLDER}`) && notice.includes(`SPDX-License-Identifier: ${LICENCE}`) && /version 3 of the License only/.test(notice.replace(/\s+/g, ' ')),
    'NOTICE names the copyright holder and the licence, version 3 only, as the headers do');
}

const licence = fs.readFileSync(path.join(ROOT, ownPath('LICENSE')));
ok(crypto.createHash('sha256').update(licence).digest('hex') === '9a32109537554d51dd83792f3e9d6999376e0974d1d309cb1f922acad3946d1c' && licence.toString().split('\n').length === 663,
  'LICENSE is the GNU AGPL-3.0, the text as the FSF publishes it (662 lines)');

// ---------------------------------------------------------------- the public repository's own files
const has = (f, ...texts) => { const t = read(f) || ''; return texts.every((x) => (x instanceof RegExp ? x.test(t) : t.includes(x))); };
ok(has('CONTRIBUTING.md', 'python3 serve.py', 'node tools/run-tests.mjs', 'docs/PLUGINS.md', '## How comments and commit messages are written', 'contributor licence agreement', /bot asks for it on your\s+first pull request/, 'node tools/readme.mjs --write', 'node tools/notices.mjs --write'),
  'CONTRIBUTING.md says how to run the app and the tests, where the plugin docs are, how comments and commit messages are written, how to keep the written files current, and that the first pull request is asked for the contributor licence agreement');
// no file cites a finding or ticket of a private tracker by its number (F, a dash and three digits): a comment says the reason itself
{
  const tracked = (await import('node:child_process')).spawnSync('git', ['ls-files', '-z'], { cwd: ROOT, encoding: 'utf8' }).stdout.split('\0').filter((f) => f && !f.startsWith('vendor/') && !f.startsWith('types/vendor/'));
  const cites = tracked.filter((f) => { try { const t = fs.readFileSync(path.join(ROOT, f), 'utf8'); return !t.slice(0, 8000).includes('\0') && /\bF-\d{3}\b/.test(t); } catch { return false; } });
  ok(!cites.length, `no file cites a private tracker's finding by its number (${cites.slice(0, 6).join(', ') || 'none'})`);
  // nor names another of the maker's products: "CUBE" and a name, but openCUBE's own
  const named = tracked.filter((f) => { try { const t = fs.readFileSync(path.join(ROOT, f), 'utf8'); return !t.slice(0, 8000).includes('\0') && /(?<!open)CUBE [A-Z]/.test(t); } catch { return false; } });
  ok(!named.length, `no file names another of the maker's products ("CUBE" and a name: ${named.slice(0, 6).join(', ') || 'none'})`);
}
// the community's files (contributor agreements, trademarks, code of conduct, maintainers, security, support): one address, open@cube.ms, for what is not said in public
const CONTACT = 'open@cube.ms';
const addresses = (f) => [...new Set(((read(f) || '').match(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g) || []))];
ok(has('SECURITY.md', 'private vulnerability reporting', 'Report a vulnerability', '5 business days', 'within 90 days', 'latest release', '## Safe harbour')
    && addresses('SECURITY.md').join() === CONTACT,
  `SECURITY.md says to report a vulnerability privately through GitHub or to ${CONTACT} (its only address), when it is acknowledged and fixed, which versions are supported, and the safe harbour`);
ok(has('CODE_OF_CONDUCT.md', 'Contributor Covenant', 'version 2.1', `reported to the community leaders responsible for enforcement at\n${CONTACT}.`) && !/\[INSERT/.test(read('CODE_OF_CONDUCT.md') || ''),
  `CODE_OF_CONDUCT.md is the Contributor Covenant 2.1, with reports to ${CONTACT}`);
for (const f of ['docs/cla/individual.md', 'docs/cla/entity.md'])
  ok(has(f, 'CDBE Technologies Private Limited', '## 2. Grant of copyright licence', '## 3. Grant of patent licence', 'licences other than the one under which the Work is published'),
    `${f}, the contributor licence agreement, grants the Company a copyright and a patent licence, under other licences too`);
// the CLA workflow names the agreement contributors sign by its own title and version: both sentences it takes as a
// signature are "I have read the <title>, version <n>, and I hereby sign it.", the signatures are kept per version,
// and the link it gives is to the agreement at a fixed commit or tag, so the text signed is the text linked
{
  const cla = read('.github/workflows/cla.yml') || '', agreement = read('docs/cla/individual.md') || '';
  const title = (/^# (.+)$/m.exec(agreement) || [])[1], version = (/^Version: (\d+)$/m.exec(agreement) || [])[1];
  const sentence = `I have read the ${title}, version ${version}, and I hereby sign it.`;
  const said = [...cla.matchAll(/github\.event\.comment\.body == '((?!recheck)[^']+)'/g)].map((m) => m[1]);
  const given = (/^\s+custom-pr-sign-comment:\s*(.+?)\s*$/m.exec(cla) || [])[1];
  ok(!!title && !!version && said.length === 1 && said[0] === sentence && given === sentence,
    `cla.yml's two signing sentences are "I have read the <title>, version <n>, and I hereby sign it." for docs/cla/individual.md (${title}, version ${version})${said[0] === sentence && given === sentence ? '' : `; not: ${[said[0], given].filter((x) => x !== sentence).join(' | ')}`}`);
  const sigs = (/^\s+path-to-signatures:\s*(\S+)/m.exec(cla) || [])[1];
  ok(sigs === `signatures/individual-v${version}.json`, `cla.yml keeps the signatures of version ${version} in a file of their own (${sigs})`);
  const doc = (/^\s+path-to-document:\s*(\S+)/m.exec(cla) || [])[1] || '';
  const pinned = /^https:\/\/github\.com\/cube-ms-Technologies\/opencube-bim\/blob\/([0-9a-f]{40}|cla-individual-v\d+)\/docs\/cla\/individual\.md$/.exec(doc);
  ok(!!pinned, `cla.yml links to the agreement at a fixed commit or tag, not at a branch (${doc})`);
  // (where the clone has that commit, the agreement there is the same version)
  const there = pinned ? (await import('node:child_process')).spawnSync('git', ['show', `${pinned[1]}:docs/cla/individual.md`], { cwd: ROOT, encoding: 'utf8' }) : null;
  if (there?.status === 0) ok(there.stdout.includes(`\nVersion: ${version}\n`), `the agreement at ${pinned?.[1].slice(0, 12)} is version ${version}`);
}
ok(has('CONTRIBUTING.md', '`docs/cla/individual.md`', '`docs/cla/entity.md`', '`CODE_OF_CONDUCT.md`', '`SUPPORT.md`', '`MAINTAINERS.md`'),
  'CONTRIBUTING.md points to the agreements, the code of conduct, where questions go and who maintains the project');
{
  const team = (read('MAINTAINERS.md') || '').match(/@[\w-]+\/[\w-]+/)?.[0];
  ok(!!team && (read('.github/CODEOWNERS') || '').split('\n').some((l) => l.trim() === `* ${team}`),
    `MAINTAINERS.md names the maintainers' team (${team}), and .github/CODEOWNERS asks it to review every file`);
}
ok(has('SUPPORT.md', '**Question** form', '`question`', 'SECURITY.md', CONTACT) && /^labels: \[question\]$/m.test(read('.github/ISSUE_TEMPLATE/question.yml') || ''),
  'SUPPORT.md sends questions to an issue, which the Question form labels question, vulnerabilities to SECURITY.md and conduct to the address');
ok(has('TRADEMARKS.md', 'based on openCUBE BIM', 'section 7(e)', '`mark` to `""`'),
  'TRADEMARKS.md says the names are not licensed with the code, that a fork may say it is based on openCUBE BIM, and how a fork drops the name and the mark');
for (const f of ['CODE_OF_CONDUCT.md', 'SUPPORT.md', 'MAINTAINERS.md', 'TRADEMARKS.md', 'docs/cla/individual.md', 'docs/cla/entity.md'])
  ok(addresses(f).every((a) => a === CONTACT), `${f} gives no address but ${CONTACT}`);
ok(has('.github/workflows/tests.yml', /node-version-file:\s*\.nvmrc\b/, /python-version:\s*'3/, 'npx playwright install --with-deps chromium', /run:\s*(xvfb-run -a )?node tools\/run-tests\.mjs( --verbose)?\s*$/m, 'pull_request:'),
  'the workflow runs node tools/run-tests.mjs on every pull request, with the Node .nvmrc names, Python 3 and Playwright\'s Chromium');
ok(fs.readdirSync(path.join(ROOT, '.github', 'workflows')).every((f) => !/node-version:/.test(read(`.github/workflows/${f}`) || '')),
  'every workflow takes its Node from .nvmrc, so that CI and contributors use the same one');
ok(has('.github/workflows/tests.yml', /pip install --require-hashes --only-binary=:all: -r tests\/requirements\.txt/, /IFC_VALIDATE:\s*'1'/) && /^ifcopenshell==0\.9\.\d+(?:\.post\d+)? \\$/m.test(read('tests/requirements.txt') || '')
  && (read('tests/requirements.txt') || '').split(/\n(?=[a-z])/).slice(1).every((p) => /==[^\s]+ \\\n(\s+--hash=sha256:[0-9a-f]{64}( \\)?\n)+/.test(`${p}\n`)),
  'and installs ifcopenshell 0.9, every Python package at one version and by the hashes of its files (tests/requirements.txt), and sets IFC_VALIDATE=1, so the IFC files the tests write are validated, and a run without a validator fails');
// every action a workflow uses is named by the commit of a release, with the release in a comment, so a tag moved
// by someone else changes nothing here (.github/dependabot.yml moves them to new releases); code scanning runs
{
  const flows = fs.readdirSync(path.join(ROOT, '.github', 'workflows')).filter((f) => /\.ya?ml$/.test(f)).map((f) => `.github/workflows/${f}`);
  const loose = flows.flatMap((f) => [...(read(f) || '').matchAll(/^\s*-?\s*uses:\s*(\S+)(.*)$/gm)]
    .filter((m) => !m[1].startsWith('./') && !(/@[0-9a-f]{40}$/.test(m[1]) && /^\s*#\s*v\d+(\.\d+)*\s*$/.test(m[2])))
    .map((m) => `${f}: ${m[1]}`));
  ok(flows.length >= 3 && !loose.length, `every action the workflows use is named by a commit, with its release in a comment${loose.length ? `; not: ${loose.join(', ')}` : ''}`);
  // each kind of update is proposed a week after its release, minor and patch ones together and a major on its own
  const bot = read('.github/dependabot.yml') || '';
  const kinds = bot.split(/\n {2}- package-ecosystem: /).slice(1);
  ok(['github-actions', 'npm', 'pip'].every((k) => kinds.some((x) => x.startsWith(k))) && kinds.every((x) => /cooldown:\s*\n\s+default-days: 7/.test(x) && /update-types: \[minor, patch\]/.test(x))
    && /dependency-name: typescript\s*\n\s+update-types: \['version-update:semver-major'\]/.test(bot) && /package-ecosystem: pip\s*\n\s+directory: \/tests/.test(bot),
    `Dependabot proposes Actions, the test tools and the Python packages a week after a release, minor and patch updates together and majors each on their own (${kinds.length} kinds)`);
  ok(has('.github/dependabot.yml', 'package-ecosystem: github-actions') && has('.github/workflows/codeql.yml', 'github/codeql-action/analyze', 'javascript-typescript', 'security-events: write'),
    'Dependabot keeps the actions current, and CodeQL scans the code');
  // a weekly run too, which is not told whether the repository is public, so a first job asks GitHub
  ok(has('.github/workflows/codeql.yml', /schedule:\s*\n\s*- cron:/, /gh api "repos\/\$GITHUB_REPOSITORY" --jq '\.private == false'/, "needs.visibility.outputs.public == 'true'"),
    'CodeQL also runs each week, and in a public repository only, which a first job asks GitHub about');
  // gitleaks reads every commit, from a release whose download is checked against its published SHA-256
  ok(has('.github/workflows/secrets.yml', /schedule:\s*\n\s*- cron:/, 'pull_request:', 'fetch-depth: 0', /GITLEAKS_SHA256: [0-9a-f]{64}\n/, 'sha256sum -c -',
    /gitleaks" git --config \.gitleaks\.toml --redact --verbose --no-banner --exit-code 1 \.$/m),
    'a workflow scans every commit for secrets with gitleaks (a pinned release, its SHA-256 checked) on each pull request and each week');
  // its one exception is the manifest's file hashes, which the check of vendor/manifest.json above holds to the files
  {
    const rules = (read('.gitleaks.toml') || '').split('\n').filter((l) => l.trim() && !l.startsWith('#')).join('\n');
    ok(rules === ["[extend]", 'useDefault = true', '[[allowlists]]', 'description = "The SHA-256 of each vendored file, in vendor/manifest.json"', 'condition = "AND"',
      "paths = ['''^vendor/manifest\\.json$''']", 'regexTarget = "secret"', "regexes = ['''^[0-9a-f]{64}$''']"].join('\n'),
      "the secret scan keeps gitleaks' own rules, and its only exception is a SHA-256 in vendor/manifest.json");
  }
  // a plain value holding ': ' (as pip's --only-binary=:all: does) is not valid YAML, and GitHub rejects the whole workflow
  const colons = [...flows, '.github/dependabot.yml'].flatMap((f) => (read(f) || '').split('\n').map((l, i) => [f, i + 1, l]))
    .filter(([, , l]) => { const m = /^\s*(?:- )?[\w-]+:\s+([^|>'"\s#].*)$/.exec(l); return m && /:\s|:$/.test(m[1].replace(/\s+#.*$/, '')); })
    .map(([f, n]) => `${f}:${n}`);
  ok(!colons.length, `no plain value in a workflow holds ': ', which would make it invalid YAML${colons.length ? `; not: ${colons.join(', ')}` : ''}`);
  // no checkout leaves the workflow's token in the clone, where a later step could read it
  const keeps = flows.filter((f) => (read(f) || '').split(/\n\s*- uses: /).slice(1).some((x) => x.startsWith('actions/checkout@') && !/^\S+[^\n]*\n\s+with:(\n\s{10,}\S[^\n]*)*?\n\s{10,}persist-credentials: false/.test(x)));
  ok(!keeps.length, `every checkout leaves the token out of the clone (persist-credentials: false)${keeps.length ? `; not: ${keeps.join(', ')}` : ''}`);
  ok(has('.github/workflows/advisories.yml', /schedule:\s*\n\s*- cron:/, 'workflow_dispatch:', /run:\s*node tools\/notices\.mjs --advisories\s*$/m),
    'and a workflow asks the advisory database each week about the vendored packages (node tools/notices.mjs --advisories)');
  // the forbidden-names check reads the history of whatever is pushed, and each week and by hand every branch and tag
  ok(has('.github/workflows/names.yml', /^ {2}push:\n {4}branches: \['\*\*'\]\n {4}tags: \['\*\*'\]$/m, /^ {2}pull_request:$/m, /^ {2}schedule:\s*\n\s*- cron:/m, /^ {2}workflow_dispatch:$/m, 'fetch-depth: 0',
    /^\s+FORBIDDEN_NAMES: \$\{\{ secrets\.FORBIDDEN_NAMES \}\}$/m, /^\s+ALL: \$\{\{ github\.event_name == 'schedule' \|\| github\.event_name == 'workflow_dispatch' \}\}$/m,
    /^\s+if \[ "\$ALL" = true \]; then node tools\/names-check\.mjs --all; else node tools\/names-check\.mjs HEAD; fi$/m),
    'a workflow checks the whole history for forbidden names on a push to any branch or tag and on each pull request, and each week and by hand that of every branch and tag');
  // the tests' run counts what of the app it runs, and a part that runs less than its floor fails it
  ok(has('.github/workflows/tests.yml', /^\s+NODE_V8_COVERAGE: \$\{\{ runner\.temp \}\}\/coverage$/m, /^\s+run: node tools\/coverage\.mjs --dir "\$RUNNER_TEMP\/coverage" --summary "\$RUNNER_TEMP\/coverage-summary\.json" --check$/m)
    && !/- name: Check that the tests run no less[^\n]*\n\s+(?:if|continue-on-error):/.test(read('.github/workflows/tests.yml') || ''),
    'and the tests\' workflow fails when a part of the app runs less of its code than its floor (node tools/coverage.mjs --check)');
  // every file says its licence and copyright as REUSE reads them, with the REUSE tool the requirements pin
  ok(has('.github/workflows/tests.yml', /run:\s*node tools\/reuse\.mjs --lint\s*$/m) && /^reuse==\d+\.\d+\.\d+ \\$/m.test(read('tests/requirements.txt') || ''),
    'and CI checks that every file says its licence and copyright, as the REUSE specification asks (node tools/reuse.mjs --lint, with reuse pinned by its hashes)');
  // the release a pin's comment names is the commit it pins, checked against the action's repository
  ok(['.github/workflows/tests.yml', '.github/workflows/advisories.yml'].every((f) => has(f, /run:\s*node tools\/action-pins\.mjs\s*$/m)),
    'each pull request and each week, every pinned action is checked to be the commit of the release its comment names (node tools/action-pins.mjs)');
}
const ignored = (read('.gitignore') || '').split('\n');
ok(['tests/out/', 'node_modules/', '__pycache__/', '*.pyc', '.venv/'].every((l) => ignored.includes(l)), '.gitignore keeps out what the tests and Python write, and installed packages (node_modules, .venv)');

// the tools the tests use are the versions package.json pins, which the workflow and CONTRIBUTING.md install;
// .nvmrc names Node 22, and .editorconfig says how files here are written
{
  const pkg = JSON.parse(read('package.json') || '{}'), lock = JSON.parse(read('package-lock.json') || '{}');
  const dev = pkg.devDependencies || {};
  // (every tool the tests use, each pinned to one version, and the lock file holding that version)
  const exact = ['playwright', 'typescript', 'axe-core'].every((n) => n in dev) && Object.keys(dev).every((n) => /^\d+\.\d+\.\d+$/.test(dev[n] || '') && lock.packages?.[`node_modules/${n}`]?.version === dev[n]);
  ok(pkg.private === true && exact && /npm ci\b/.test(read('.github/workflows/tests.yml') || '') && /^npm ci\b/m.test(read('CONTRIBUTING.md') || '') && !/(playwright|typescript)@\d/.test((read('.github/workflows/tests.yml') || '') + (read('CONTRIBUTING.md') || '')),
    `package.json pins each tool the tests use, Playwright, TypeScript and axe-core among them, to one version (${Object.entries(dev).map(([n, v]) => `${n} ${v}`).join(', ')}), package-lock.json holds the same, and the workflow and CONTRIBUTING.md install them from it (npm ci)`);
  // the tools never ship, so the SBOM leaves them out and says so; each is under a licence that asks nothing of the app
  const ALLOWED = ['MIT', 'Apache-2.0', 'BSD-2-Clause', 'BSD-3-Clause', 'ISC', 'MPL-2.0'];
  // (of a choice of licences one allowed is enough; of several that all hold, each must be)
  const allowed = (spdx) => typeof spdx === 'string' && spdx.replace(/^\((.*)\)$/, '$1').split(' OR ').some((one) => one.split(' AND ').every((l) => ALLOWED.includes(l)));
  const not = (packages) => Object.entries(packages || {}).filter(([k, p]) => k && !allowed(p.license)).map(([k, p]) => `${k} (${p.license || 'no licence given'})`);
  const made = not({ '': { license: 'AGPL-3.0-only' }, a: { license: 'MIT' }, b: { license: '(GPL-3.0-only OR ISC)' }, c: { license: 'MIT AND GPL-3.0-only' }, d: {}, e: { license: 'GPL-3.0-only' } });
  ok(made.join() === 'c (MIT AND GPL-3.0-only),d (no licence given),e (GPL-3.0-only)', `a package under another licence, or that gives none, is found (${made.join(', ')})`);
  const others = not(lock.packages);
  ok(Object.keys(lock.packages || {}).length > 1 && !others.length, `every package in package-lock.json is under ${ALLOWED.join(', ')}${others.length ? `; not: ${others.join(', ')}` : ''}`);
  const about = JSON.parse(read(SBOM) || '{}').metadata?.properties?.find((p) => p.name === 'opencube:about')?.value || '';
  ok(/package-lock\.json\) are outside it, as they never ship/.test(about) && has('CONTRIBUTING.md', /These tools never ship with the app, so `sbom\.cdx\.json`/, 'axe-core is under MPL-2.0'),
    `${SBOM} and CONTRIBUTING.md say that the tools the tests use are not listed there, as they never ship`);
  ok(pkg.engines?.node === '>=22.18' && pkg.scripts?.test === 'node tools/run-tests.mjs', 'package.json asks for Node 22.18 or later, and npm test runs the suite');
  ok(/^22\s*$/.test(read('.nvmrc') || '') && has('.editorconfig', 'root = true', 'end_of_line = lf'), '.nvmrc names Node 22, and .editorconfig says how files here are written');
}

// start.command is what macOS runs on a double-click, so it must be executable: as git records it
// (where this is a checkout), else as the file system says (not on Windows, which keeps no such bit)
{
  const { spawnSync } = await import('node:child_process');
  const staged = spawnSync('git', ['ls-files', '--stage', '--', 'start.command'], { cwd: ROOT, encoding: 'utf8' });
  const mode = staged.status === 0 && staged.stdout.trim() ? staged.stdout.trim().split(/\s+/)[0] : null;
  const exec = mode ? mode === '100755' : process.platform === 'win32' || (fs.statSync(path.join(ROOT, 'start.command')).mode & 0o111) !== 0;
  ok(exec && /^#!\/bin\/sh\n/.test(read('start.command') || ''), `start.command is a shell script that is executable (${mode ? `git records it ${mode}` : 'as the file system says'}), so a double-click on macOS runs it`);
}
// and each start script refuses a Node too old to strip the app's types (as serve.py asks it to), saying so, rather
// than starting a server that cannot serve the app: start.command run with a Node 18 and a Python that do nothing
{
  const { spawnSync } = await import('node:child_process');
  const os = await import('node:os');
  const bin = fs.mkdtempSync(path.join(os.tmpdir(), 'old-node-'));
  fs.writeFileSync(path.join(bin, 'node'), '#!/bin/sh\nif [ "$1" = "--version" ]; then echo v18.19.0; exit 0; fi\necho undefined\n', { mode: 0o755 });
  fs.writeFileSync(path.join(bin, 'python3'), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
  const r = process.platform === 'win32' ? null : spawnSync('sh', [path.join(ROOT, 'start.command')], { encoding: 'utf8', env: { ...process.env, PATH: `${bin}:/usr/bin:/bin` } });
  fs.rmSync(bin, { recursive: true, force: true });
  const bat = read('start.bat') || '';
  ok((!r || (r.status === 1 && /Node\.js v18\.19\.0 is here, but 22\.18 or later is needed/.test(r.stdout))) && /stripTypeScriptTypes === 'function'/.test(bat) && /22\.18 or later is needed: the one here is too old/.test(bat),
    `the start scripts refuse a Node too old to strip the app's types, and say so (start.command with Node 18: ${r ? `exit ${r.status}` : 'not run on Windows'})`);
}

// a code block in Markdown ends at a fence on a line of its own: on GitHub a fence with text after it
// does not end the block, and all that follows shows as code (the Markdown files git has, but those of
// vendor/, which are as their makers wrote them)
{
  const { spawnSync } = await import('node:child_process');
  const tracked = spawnSync('git', ['ls-files', '-z', '--', '*.md'], { cwd: ROOT, encoding: 'utf8' });
  const mds = (tracked.status === 0 ? tracked.stdout.split('\0').filter(Boolean) : [README, 'CONTRIBUTING.md', 'SECURITY.md'])
    .filter((f) => !/^(types\/)?vendor\//.test(f) && fs.existsSync(path.join(ROOT, f)));
  const bad = [];
  for (const f of mds) {
    let open = null; // (the fence that opened the block: its backticks or tildes, at least three)
    fs.readFileSync(path.join(ROOT, f), 'utf8').split('\n').forEach((line, i) => {
      const m = line.match(/^ {0,3}(`{3,}|~{3,})(.*)$/);
      if (!m) return;
      if (!open) { open = m[1]; return; }
      if (m[1][0] !== open[0] || m[1].length < open.length) return; // (a shorter fence, or the other kind, is the block's text)
      if (m[2].trim()) bad.push(`${f}:${i + 1}`); // (text after it: the block goes on)
      else open = null;
    });
    if (open) bad.push(`${f}: a code block is never closed`);
  }
  ok(mds.length > 5 && !bad.length, `every code block in the ${mds.length} Markdown files ends on a fence of its own line${bad.length ? `; not: ${bad.join(', ')}` : ''}`);
}

console.log(fails ? `\n${fails} FAILING` : '\nALL PASS');
process.exit(fails ? 1 : 0);
