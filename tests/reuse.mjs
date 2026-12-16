// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// REUSE.toml and LICENSES/, tools/reuse.mjs: node tests/reuse.mjs
//
//   annotations   the company's licence for every file first, then the marks, the files that quote others'
//                 notices, and each component of vendor/manifest.json from its folders to its files, so the
//                 more particular wins; a file two components share is under both (AND), with both
//                 copyrights; others' files in vendor/ are only what the manifest says, one elsewhere is that
//                 and its own header
//   the repo      REUSE.toml is what the manifest gives, LICENSES/ holds the text of each licence named and
//                 no other, and LICENSES/AGPL-3.0-only.txt is LICENSE; a stale REUSE.toml, a missing text
//                 and a text no file is under are each found
//   quoted        the code of conduct is the Contributor Covenant's text under CC-BY-4.0, with its authors'
//                 copyright and the company's, and says so in its Attribution section
//   claimed       a file of the company's that REUSE reads as someone else's is found; one in vendor/ or
//                 one the manifest names is not
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const { annotations, reuseToml, named, problems, claimed, QUOTING, QUOTED, MARKS } = await import('../tools/reuse.mjs');
const { LICENCE, HOLDER } = await import('../tools/licence-headers.mjs');
let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };

const manifest = { components: [
  { id: 'lib', files: ['vendor/lib/'], licenceFile: 'vendor/licences/lib.txt', spdx: 'MIT', copyright: 'Copyright 2020 Lib' },
  { id: 'inner', files: ['vendor/lib/lib.wasm', 'src/geo/x.ts'], licenceFile: 'vendor/licences/inner.txt', spdx: 'Apache-2.0 WITH LLVM-exception', copyright: 'Copyright 2021 Inner' },
  { id: 'fonts', files: ['vendor/fonts/A*'], licenceFile: 'vendor/licences/lib.txt', spdx: 'OFL-1.1', copyright: 'Copyright 2022 Fonts' },
] };
const list = annotations(manifest);
const at = (p) => list.findLastIndex((a) => a.paths.includes(p));
const wasm = list[at('vendor/lib/lib.wasm')], x = list[at('src/geo/x.ts')], shared = list[at('vendor/licences/lib.txt')];
ok(list[0].paths[0] === '**' && list[0].precedence === 'closest' && list[0].licence === LICENCE && list[0].copyright[0].includes(HOLDER)
  && list[1].licence === MARKS && list[2].paths === QUOTING && list[2].precedence === 'override',
  'annotations: the company\'s licence for every file first, then the marks and the files that quote others\' notices');
ok(at('vendor/lib/**') < at('vendor/fonts/A*') && at('vendor/fonts/A*') < at('vendor/lib/lib.wasm') && wasm.licence === 'MIT AND (Apache-2.0 WITH LLVM-exception)'
  && wasm.copyright.length === 2 && wasm.precedence === 'override',
  `a component's folder comes before what is in it, and a file two share is under both, with both copyrights (${wasm.licence})`);
ok(x.precedence === 'aggregate' && x.licence === 'Apache-2.0 WITH LLVM-exception' && shared.licence === 'MIT AND OFL-1.1',
  'others\' work outside vendor/ is that and its own header; a licence text two components carry is under both');
ok(named('MIT AND (Apache-2.0 WITH LLVM-exception)').join() === 'MIT,Apache-2.0,LLVM-exception', 'named: the licences and exceptions an expression names');
const toml = reuseToml(list);
ok(toml.startsWith('# The licence') && /\nversion = 1\n/.test(toml) && toml.includes('path = "vendor/fonts/A*"') && toml.includes('SPDX-License-Identifier = "MIT AND (Apache-2.0 WITH LLVM-exception)"'),
  'reuseToml: version 1, one [[annotations]] table each, paths and licences as written');

// others' text the company publishes: the code of conduct
const coc = list[at('CODE_OF_CONDUCT.md')];
ok(QUOTED.some((q) => q.paths.includes('CODE_OF_CONDUCT.md')) && coc && coc.licence === 'CC-BY-4.0' && coc.precedence === 'override' && at('CODE_OF_CONDUCT.md') > 2
  && coc.copyright.some((c) => c.includes('Contributor Covenant')) && coc.copyright.some((c) => c.includes(HOLDER)) && !QUOTING.includes('CODE_OF_CONDUCT.md'),
  `CODE_OF_CONDUCT.md is under the Contributor Covenant's licence (${coc?.licence}), with its authors' copyright and the company's for the contact details`);
const cocText = fs.readFileSync(path.join(ROOT, 'CODE_OF_CONDUCT.md'), 'utf8');
ok(/Contributor Covenant/.test(cocText) && cocText.includes('https://creativecommons.org/licenses/by/4.0/') && /Attribution 4\.0 International/.test(cocText),
  'CODE_OF_CONDUCT.md names CC BY 4.0, with its link, in its Attribution section');

// the repository, and a copy with each fault
ok(!problems(ROOT).length, `REUSE.toml is what vendor/manifest.json gives, and LICENSES/ holds each licence named and no other${problems(ROOT).length ? `: ${problems(ROOT).join('; ')}` : ''}`);
ok(fs.readFileSync(path.join(ROOT, 'LICENSES', `${LICENCE}.txt`), 'utf8') === fs.readFileSync(path.join(ROOT, 'LICENSE'), 'utf8'), `LICENSES/${LICENCE}.txt is LICENSE`);
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'reuse-'));
fs.mkdirSync(path.join(dir, 'vendor')); fs.cpSync(path.join(ROOT, 'LICENSES'), path.join(dir, 'LICENSES'), { recursive: true });
fs.copyFileSync(path.join(ROOT, 'vendor', 'manifest.json'), path.join(dir, 'vendor', 'manifest.json'));
fs.writeFileSync(path.join(dir, 'REUSE.toml'), `${fs.readFileSync(path.join(ROOT, 'REUSE.toml'), 'utf8')}\n# by hand\n`);
fs.rmSync(path.join(dir, 'LICENSES', 'MIT.txt')); fs.writeFileSync(path.join(dir, 'LICENSES', 'GPL-2.0-only.txt'), 'x');
const found = problems(dir);
ok(found.some((p) => p.startsWith('REUSE.toml is not')) && found.includes('LICENSES/MIT.txt is missing') && found.some((p) => p.startsWith('LICENSES/GPL-2.0-only.txt names')) && found.length === 3,
  `a REUSE.toml changed by hand, a missing licence text and one no file is under are each found (${found.length})`);
fs.rmSync(dir, { recursive: true, force: true });

// what REUSE reads as a file's copyright
const spdx = [
  'FileName: ./docs/a.md', 'FileCopyrightText: <text>2026 CDBE Technologies Private Limited', 'Copyright 2019 Someone</text>',
  'FileName: ./docs/b.md', 'FileCopyrightText: <text>2026 CDBE Technologies Private Limited</text>',
  'FileName: ./CODE_OF_CONDUCT.md', 'FileCopyrightText: <text>Contributor Covenant contributors (https://www.contributor-covenant.org)', '2026 CDBE Technologies Private Limited</text>',
  'FileName: ./vendor/lib/z.js', 'FileCopyrightText: <text>Copyright 2020 Lib</text>',
  'FileName: ./src/geo/x.ts', 'FileCopyrightText: <text>Copyright (C) 2026 CDBE Technologies Private Limited', 'Copyright 2021 Inner</text>',
].join('\n');
const c = claimed(spdx, manifest);
ok(c.length === 1 && c[0] === 'docs/a.md: Copyright 2019 Someone', `claimed: a file of the company's read as someone else's is found, not one in vendor/, one the manifest names nor one QUOTED (${c.join('; ')})`);

console.log(fails ? `${fails} failed` : 'all passed');
process.exit(fails ? 1 : 0);
