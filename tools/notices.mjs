// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The third-party notices: node tools/notices.mjs [--write | --hashes | --upstream | --advisories]
//
// vendor/manifest.json lists every piece of code, font or model made by others that the open edition
// carries. This writes THIRD-PARTY-NOTICES.md and sbom.cdx.json (the same list as a CycloneDX software
// bill of materials) from it (--write), or checks that both are current.
// Each component records the SHA-256 of its files in vendor/ and types/vendor/ (the declarations that type
// the vendored code) and of its licence text there ("sha256"); --hashes writes them again from the files
// as they are, after a vendored file is added or replaced on purpose (tests/repo_docs.mjs checks them).
// A component taken from a package on npm says which ("npm": the package, the address of its tarball,
// the tarball's integrity as npm publishes it, and which of the package's files each of its files is);
// --upstream downloads each such tarball, checks it against that integrity and checks that each of those
// files is the package's, byte for byte, and downloads each licence text a component names where its project
// publishes it at the release it is ("licenceUpstream": the copy of musl's licence that the Emscripten release
// carries, say) and checks that this tree's copy is that text (it needs the network, so the tests leave it to CI). --advisories asks
// npm's advisory database (the GitHub Advisory Database's advisories for npm packages) whether any advisory
// affects the version of each such package this tree carries, and says which are behind the latest release;
// it fails only on an advisory (.github/workflows/advisories.yml runs it each week). Its "spdx"
// is its licence as an SPDX expression: where it is offered under a choice of licences, the one this tree
// takes it under, and LicenseRef- where SPDX has no id for it. The functions also give a notices file and a
// manifest for any list of components (the files of a tree that carries more, or less).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { HOLDER } from './licence-headers.mjs';

const ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
export const MANIFEST = 'vendor/manifest.json';
export const NOTICES = 'THIRD-PARTY-NOTICES.md';
export const SBOM = 'sbom.cdx.json';
/** The folders of what others made, whose files the manifest records by their SHA-256: the vendored code, and its declarations. */
export const VENDORED = ['vendor', 'types/vendor'];

/** The manifest's components. */
export function components(root = ROOT) {
  return JSON.parse(fs.readFileSync(path.join(root, MANIFEST), 'utf8')).components;
}

/** Whether a repository path is one of a component's: a folder (ends in /), a prefix (ends in *) or a file. */
export function covers(pattern, file) {
  if (pattern.endsWith('/')) return file.startsWith(pattern);
  if (pattern.endsWith('*')) return file.startsWith(pattern.slice(0, -1));
  return file === pattern;
}

/** Every file under a folder of the tree, as paths from the repository's root (with /), in order. */
export function filesUnder(dir, root = ROOT) {
  const out = [];
  const walk = (rel) => {
    for (const e of fs.readdirSync(path.join(root, rel), { withFileTypes: true })) {
      const f = `${rel}/${e.name}`;
      if (e.isDirectory()) walk(f); else if (e.isFile()) out.push(f);
    }
  };
  if (fs.existsSync(path.join(root, dir))) walk(dir);
  return out.sort();
}

/** The vendored files a component's sha256 covers: those of its files that are in vendor/ or types/vendor/, and its licence text if it is there. */
export function vendoredFiles(c, root = ROOT) {
  const files = VENDORED.flatMap((d) => filesUnder(d, root)).filter((f) => f !== MANIFEST && c.files.some((p) => covers(p, f)));
  if (VENDORED.some((d) => c.licenceFile?.startsWith(`${d}/`)) && !files.includes(c.licenceFile)) files.push(c.licenceFile);
  return files.sort();
}

/** The SHA-256 of a file's bytes, in hex. */
export const sha256 = (file, root = ROOT) => crypto.createHash('sha256').update(fs.readFileSync(path.join(root, file))).digest('hex');

/** A component's sha256 as the files are now: { path: hex } for each of its vendored files. */
export const hashesOf = (c, root = ROOT) => Object.fromEntries(vendoredFiles(c, root).map((f) => [f, sha256(f, root)]));

/** The components that have at least one of these files (paths from the repository's root). */
export function componentsIn(files, list = components()) {
  return list.filter((c) => c.files.some((p) => files.some((f) => covers(p, f))));
}

/** The notices for these components, as Markdown. */
export function noticesText(list) {
  const licences = [...new Set(list.map((c) => c.licenceFile))];
  const lines = [
    '# Third-party notices', '',
    'This software carries code, fonts and models made by others. Each is listed below with its version, where it',
    'came from, its licence and the file in this tree that holds the full text of that licence. Every licence here',
    'lets it be used, copied and passed on, on the terms in its text; none of them is changed by the licence of the',
    'rest of this software. vendor/manifest.json records the SHA-256 of each of these files in vendor/ and types/vendor/',
    '(the declarations that type the vendored code) and of each licence text there, as this tree carries them, and',
    'for what was taken from a package on npm, the package and its tarball\'s integrity. sbom.cdx.json lists the same',
    'components as a CycloneDX software bill of materials.', '',
    '| Component | Version | Licence | In this tree |',
    '| --- | --- | --- | --- |',
    ...list.map((c) => `| ${c.name} | ${c.version} | ${c.licence} | ${c.files.map((f) => `\`${f}\``).join(', ')} |`),
    '',
  ];
  for (const c of list) {
    lines.push(`## ${c.name}`, '',
      `- Version: ${c.version}`,
      `- Source: ${c.source}`,
      `- Licence: ${c.licence}, full text in \`${c.licenceFile}\` (SPDX: ${c.spdx})`,
      ...(c.npm ? [`- Package: ${c.npm.package} on npm (${c.npm.tarball})`] : []),
      `- Copyright: ${c.copyright}`,
      `- Used for: ${c.usedFor}`,
      `- Changes made to it: ${c.changes}`,
      ...(c.maintained ? [`- Maintained: ${c.maintained}`] : []), '');
  }
  lines.push('## Licence texts', '', 'Each licence above is in this tree, in full:', '', ...licences.map((f) => `- \`${f}\``), '');
  return lines.join('\n');
}

/** The manifest of a tree that carries only these components. */
export function manifestText(list) {
  return `${JSON.stringify({ about: `Every piece of code, font or model made by others that this tree carries: what it is, the version, where it came from, its licence and where that licence's text is (${NOTICES} lists the same). In "files", a path ending in / is a folder and one ending in * is every file whose path starts so. "spdx" is the licence as an SPDX expression (of a choice of licences, the one taken; LicenseRef- where SPDX has none); "npm", for what was taken from a package on npm, is the package, its tarball and that tarball's integrity as npm published it, and which of the package's files each file (or folder, or prefix) is; "licenceUpstream", where a project publishes the licence text at a release, is the address of that text there; "sha256" is the SHA-256 of each file as this tree carries it. tools/notices.mjs says how each is checked.`, components: list }, null, 2)}\n`;
}

/**
 * Which of the package's files each of a component's vendored files is, for a component taken from npm:
 * { from: { path: path in the package }, own: [the files that are not the package's: this tree's own, or a licence
 * text from the project's repository] }. Its npm.files maps a file, or a folder (ending in /) or a prefix (ending
 * in *) to the package's; the longest that covers a file is the one that says.
 */
export function upstreamOf(c, root = ROOT) {
  const from = {}, own = [];
  const keys = Object.keys(c.npm?.files || {}).sort((a, b) => b.length - a.length);
  for (const f of vendoredFiles(c, root)) {
    const k = keys.find((p) => covers(p, f));
    if (k === undefined) own.push(f);
    else from[f] = /[/*]$/.test(k) ? c.npm.files[k] + f.slice(k.length - (k.endsWith('*') ? 1 : 0)) : c.npm.files[k];
  }
  return { from, own };
}

/** The tarball address npm gives a package (name@version). */
export function tarballOf(pkg) {
  const at = pkg.lastIndexOf('@');
  const name = pkg.slice(0, at), version = pkg.slice(at + 1);
  return `https://registry.npmjs.org/${name}/-/${name.split('/').pop()}-${version}.tgz`;
}

/** The files of a .tgz, as { path: bytes } (ustar, with GNU and pax long names), without the one folder npm's hold them in (package/, or the name of the package). */
export function untgz(tgz) {
  const buf = zlib.gunzipSync(tgz), out = {};
  let o = 0, long = null;
  while (o + 512 <= buf.length) {
    const h = buf.subarray(o, o + 512);
    if (h.every((b) => b === 0)) break;
    const str = (a, b) => h.subarray(a, b).toString('utf8').replace(/\0[\s\S]*$/, '');
    const size = parseInt(str(124, 136).trim() || '0', 8), type = String.fromCharCode(h[156] || 48);
    const body = buf.subarray(o + 512, o + 512 + size);
    if (type === 'L') long = body.toString('utf8').replace(/\0[\s\S]*$/, '');
    else if (type === 'x') long = /(?:^|\n)\d+ path=([^\n]*)\n/.exec(body.toString('utf8'))?.[1] ?? null;
    else {
      if (type === '0' || type === '\0') out[long ?? (str(345, 500) ? `${str(345, 500)}/${str(0, 100)}` : str(0, 100))] = body;
      long = null;
    }
    o += 512 + Math.ceil(size / 512) * 512;
  }
  const top = new Set(Object.keys(out).map((f) => f.split('/')[0]));
  return top.size === 1 ? Object.fromEntries(Object.entries(out).map(([f, b]) => [f.slice(f.indexOf('/') + 1), b])) : out;
}

/** Download each package the components were taken from and check them against it: [problems], [what was checked]. */
export async function checkUpstream(list = components(), root = ROOT) {
  const problems = [], checked = [], tarballs = new Map();
  for (const c of list.filter((x) => x.npm)) {
    const { package: pkg, tarball, integrity } = c.npm;
    if (!tarballs.has(tarball)) {
      tarballs.set(tarball, (async () => {
        const res = await fetch(tarball);
        if (!res.ok) throw new Error(`${tarball}: ${res.status}`);
        const tgz = Buffer.from(await res.arrayBuffer());
        const [alg, want] = integrity.split('-');
        const got = crypto.createHash(alg).update(tgz).digest('base64');
        return { ok: got === want, files: untgz(tgz) };
      })());
    }
    const { ok, files } = await tarballs.get(tarball);
    if (!ok) { problems.push(`${c.id}: ${tarball} is not the tarball npm published as ${pkg} (its integrity is not ${integrity})`); continue; }
    const { from, own } = upstreamOf(c, root);
    for (const [f, p] of Object.entries(from)) {
      const theirs = files[p];
      if (!theirs) problems.push(`${c.id}: ${pkg} has no ${p} (for ${f})`);
      else if (!theirs.equals(fs.readFileSync(path.join(root, f)))) problems.push(`${c.id}: ${f} is not ${pkg}'s ${p}`);
    }
    checked.push(`${c.id}: ${Object.keys(from).length} files are ${pkg}'s${own.length ? `; not from it: ${own.join(', ')}` : ''}`);
  }
  return { problems, checked };
}

/** Download each licence text a component names where its project publishes it (licenceUpstream) and check that this
 *  tree's copy (licenceFile) is that text, byte for byte: [problems], [what was checked]. fetch is the network's. */
export async function checkLicenceTexts(list = components(), root = ROOT, get = fetch) {
  const problems = [], checked = [], texts = new Map();
  for (const c of list.filter((x) => x.licenceUpstream)) {
    const url = c.licenceUpstream;
    if (!texts.has(url)) {
      texts.set(url, (async () => {
        const res = await get(url);
        return res.ok ? Buffer.from(await res.arrayBuffer()) : null;
      })());
    }
    const theirs = await texts.get(url);
    const mine = fs.existsSync(path.join(root, c.licenceFile)) ? fs.readFileSync(path.join(root, c.licenceFile)) : null;
    if (!theirs) problems.push(`${c.id}: ${url} could not be downloaded`);
    else if (!mine || !theirs.equals(mine)) problems.push(`${c.id}: ${c.licenceFile} is not the text at ${url}`);
    else checked.push(`${c.id}: ${c.licenceFile} is the text at ${url}`);
  }
  return { problems, checked };
}

/** Where npm's advisory database answers for a list of packages and versions, and where a package's latest release is. */
export const ADVISORIES = 'https://registry.npmjs.org/-/npm/v1/security/advisories/bulk';
export const latestOf = (name) => `https://registry.npmjs.org/${name.replaceAll('/', '%2f')}/latest`;

/**
 * Ask npm's advisory database about each package the components were taken from, at the version this tree carries:
 * { advisories: [{ package, title, severity, url, vulnerable }], behind: [{ package, latest }], current: [packages],
 * unchecked: [components not taken from npm, which no database here can be asked about] }. The database answers only
 * with the advisories that affect the versions it is sent. fetch is the network's (the tests pass their own).
 */
export async function checkAdvisories(list = components(), get = fetch) {
  const packages = [...new Set(list.filter((c) => c.npm).map((c) => c.npm.package))].sort();
  const split = (pkg) => { const at = pkg.lastIndexOf('@'); return [pkg.slice(0, at), pkg.slice(at + 1)]; };
  const asked = {};
  for (const pkg of packages) { const [name, version] = split(pkg); asked[name] ||= []; asked[name].push(version); }
  const res = await get(ADVISORIES, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(asked) });
  if (!res.ok) throw new Error(`${ADVISORIES}: ${res.status}`);
  const found = await res.json();
  const advisories = Object.entries(found).flatMap(([name, list]) => list.map((a) => ({
    package: `${name}@${asked[name].join(', ')}`, title: a.title.trim(), severity: a.severity, url: a.url, vulnerable: a.vulnerable_versions,
  })));
  const behind = [], current = [];
  for (const pkg of packages) {
    const [name, version] = split(pkg);
    const r = await get(latestOf(name));
    if (!r.ok) throw new Error(`${latestOf(name)}: ${r.status}`);
    const { version: latest } = await r.json();
    if (latest === version) current.push(pkg); else behind.push({ package: pkg, latest });
  }
  return { advisories, behind, current, unchecked: list.filter((c) => !c.npm).map((c) => c.id) };
}

/**
 * The components as a CycloneDX 1.5 software bill of materials, in JSON. A component is inside another (compiled or
 * bundled into it) where all its files are the other's; of two with the same files, the later in the manifest is
 * inside the earlier (JSBN in Clipper, core-js in PDF.js).
 */
// The app's version, as src/ui/brand.ts has it (0.0.0 where it has none).
const appVersion = (root = ROOT) => {
  const brand = path.join(root, 'src/ui/brand.ts');
  return (fs.existsSync(brand) && /export const VERSION = '([^']+)'/.exec(fs.readFileSync(brand, 'utf8'))?.[1]) || '0.0.0';
};

export function sbomText(list) {
  const inside = (c, d) => c !== d && c.files.every((f) => d.files.some((p) => covers(p, f)));
  const parentOf = (c) => list.filter((d) => inside(c, d) && (!inside(d, c) || list.indexOf(d) < list.indexOf(c))).sort((a, b) => a.files.length - b.files.length)[0];
  const url = (c) => /https?:\/\/\S+?(?=[),]?(?:\s|$))/.exec(c.source)?.[0];
  const type = (c) => (c.files.every((f) => /\.(woff2|ttf|pfb|otf)$|fonts\/|Foxit\*|Liberation\*/.test(f)) ? 'file' : c.files.every((f) => /cmaps\/|iccs\//.test(f)) ? 'data' : 'library');
  const licence = (spdx) => (/ (AND|OR|WITH) /.test(spdx) ? [{ expression: spdx }] : [{ license: spdx.startsWith('LicenseRef-') ? { name: spdx } : { id: spdx } }]);
  const purl = (pkg) => { const at = pkg.lastIndexOf('@'); return `pkg:npm/${pkg.slice(0, at).replaceAll('@', '%40')}@${pkg.slice(at + 1)}`; };
  const bom = {
    bomFormat: 'CycloneDX',
    specVersion: '1.5',
    version: 1,
    metadata: {
      component: { type: 'application', 'bom-ref': 'opencube-bim', name: 'openCUBE BIM', version: appVersion(), supplier: { name: HOLDER }, licenses: [{ license: { id: 'AGPL-3.0-only' } }] },
      properties: [{ name: 'opencube:about', value: `Written by tools/notices.mjs from ${MANIFEST}, which also records the SHA-256 of each component's files as this tree carries them; ${NOTICES} says the same in prose. It lists what this tree carries and the app ships; the tools the tests and the build use (package.json, package-lock.json) are outside it, as they never ship.` }],
    },
    components: list.map((c) => ({
      type: type(c),
      'bom-ref': c.id,
      name: c.name,
      version: c.version,
      ...(c.npm ? { purl: purl(c.npm.package), hashes: [{ alg: 'SHA-512', content: Buffer.from(c.npm.integrity.replace(/^sha512-/, ''), 'base64').toString('hex') }] } : {}),
      licenses: licence(c.spdx),
      copyright: c.copyright,
      externalReferences: [
        ...(url(c) ? [{ type: /github\.com|sourceforge/.test(url(c)) ? 'vcs' : 'website', url: url(c) }] : []),
        ...(c.npm ? [{ type: 'distribution', url: c.npm.tarball }] : []),
      ],
      properties: c.files.map((f) => ({ name: 'opencube:file', value: f })),
    })),
    dependencies: [
      { ref: 'opencube-bim', dependsOn: list.filter((c) => !parentOf(c)).map((c) => c.id) },
      ...list.map((d) => ({ ref: d.id, dependsOn: list.filter((c) => parentOf(c) === d).map((c) => c.id) })).filter((x) => x.dependsOn.length),
    ],
  };
  return `${JSON.stringify(bom, null, 2)}\n`;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const written = { [NOTICES]: noticesText(components()), [SBOM]: sbomText(components()) };
  if (process.argv.includes('--hashes')) {
    const list = components().map((c) => ({ ...c, sha256: hashesOf(c) }));
    fs.writeFileSync(path.join(ROOT, MANIFEST), manifestText(list));
    console.log(`${MANIFEST}: the SHA-256 of ${new Set(list.flatMap((c) => Object.keys(c.sha256))).size} files, by component`);
  } else if (process.argv.includes('--upstream')) {
    const npm = await checkUpstream(), texts = await checkLicenceTexts();
    const problems = [...npm.problems, ...texts.problems];
    for (const line of [...npm.checked, ...texts.checked]) console.log(line);
    for (const line of problems) console.error(`FAIL ${line}`);
    if (problems.length) process.exit(1);
    console.log('every file taken from a package on npm is that package\'s, as npm published it, and every licence text named where its project publishes it is that text');
  } else if (process.argv.includes('--advisories')) {
    const { advisories, behind, current, unchecked } = await checkAdvisories();
    for (const p of current) console.log(`${p}: the latest release`);
    for (const b of behind) console.log(`${b.package}: behind; the latest release is ${b.latest}`);
    console.log(`not taken from a package on npm, so not asked about (their projects say where advisories are published): ${unchecked.join(', ')}`);
    for (const a of advisories) console.error(`FAIL ${a.package}: ${a.severity}: ${a.title} (affects ${a.vulnerable}) ${a.url}`);
    if (advisories.length) process.exit(1);
    console.log(`no advisory in npm's database affects the version this tree carries of any of the ${current.length + behind.length} packages it took from npm`);
  } else if (process.argv.includes('--write')) {
    for (const [f, text] of Object.entries(written)) fs.writeFileSync(path.join(ROOT, f), text);
    console.log(`${NOTICES} and ${SBOM}: ${components().length} components`);
  } else {
    const stale = Object.keys(written).filter((f) => !fs.existsSync(path.join(ROOT, f)) || fs.readFileSync(path.join(ROOT, f), 'utf8') !== written[f]);
    if (stale.length) { console.error(`${stale.join(' and ')} ${stale.length > 1 ? 'are' : 'is'} not current: node tools/notices.mjs --write`); process.exit(1); }
    console.log(`${NOTICES} and ${SBOM} are current`);
  }
}
