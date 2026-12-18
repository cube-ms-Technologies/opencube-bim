// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// An IFC project file holding something another program added, opened with Open (openIFCFile): what that
// program added is read before the project is shown, so a file whose additions cannot be read (here: more
// triangles than an import builds, with the limits lowered for the test) is not opened at all. The open project
// stays as it was, and is not swapped for the file's project without those elements, which Save would then
// write back to the file without them. With the limits as they are, the same file opens with the element read
// from its geometry. The app is served from the repository (serve.py) and opened in headless Chromium.
// Run:  node plugins/io-ifc-import/tests/ifc_open_foreign.mjs
// It needs Playwright with Chromium, and Python 3; without them it says so and is skipped.
import net from 'node:net';
import { spawn, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { skip } from '../../../tests/support.mjs';

const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch { skip('Playwright is not installed'); }
const python = ['python3', 'python'].find((p) => spawnSync(p, ['--version']).status === 0);
if (!python) skip('Python 3 is not installed');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };
const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const port = await new Promise((resolve) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const { port: p } = s.address(); s.close(() => resolve(p)); }); });
const server = spawn(python, ['serve.py', String(port), '--no-browser'], { cwd: ROOT, stdio: 'ignore' });
process.on('exit', () => server.kill()); // (however the test ends: a skip, a failure, an error)
const base = `http://127.0.0.1:${port}`;
const up = async () => { try { return (await fetch(`${base}/index.html`)).ok; } catch { return false; } };
for (let i = 0; i < 100 && !(await up()); i++) await new Promise((r) => setTimeout(r, 100));

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });
  await page.route((url) => !url.href.startsWith(base), (route) => route.abort());
  await page.goto(`${base}/index.html?nostart`);
  await page.waitForFunction(() => !!window.opencubeApp?.doc, null, { timeout: 60000 });
  await page.evaluate(() => { while (document.querySelector('.modal-back')) window.opencubeApp.dialogs.closeTop(); });

  const r = await page.evaluate(async () => {
    const app = window.opencubeApp;
    app.files.confirmDiscard = async () => true; // (the project open is not asked about)
    const { openIFCFile } = await import('/plugins/io-ifc-import/ifcImportDialog.js');
    const { LIMITS } = await import('/plugins/io-ifc-import/ifcShapes.js');
    const toasts = () => [...document.querySelectorAll('.toast')].map((t) => t.textContent);
    // the project as Save writes it (an IFC project file), with one railing's sets taken out: another program's
    // element, which the import keeps as its triangles (imported geometry)
    const { text } = await app.files.projectText();
    const gidLine = text.split('\n').find((l) => /=IFCRAILING\(/.test(l));
    const wallRef = gidLine.slice(0, gidLine.indexOf('='));
    const edited = text.split('\n').flatMap((l) => {
      const objects = /IFCRELDEFINESBYPROPERTIES\(/.test(l) && l.match(/\((#\d+(?:,#\d+)*)\)/);
      if (!objects) return [l];
      const left = objects[1].split(',').filter((ref) => ref !== wallRef);
      return left.length ? [l.replace(objects[0], `(${left.join(',')})`)] : [];
    }).join('\n');
    const count = (doc) => doc.byCat('railing').length + doc.byCat('generic').length;
    const walls = count(app.doc);
    // refused: more triangles than may be built
    const was = { ...LIMITS };
    LIMITS.triangles = 1; LIMITS.modelTriangles = 1;
    const prev = app.doc, edits = prev.undoStack.length, seen = toasts().length;
    let threw = null;
    try { await openIFCFile(new File([edited], 'edited.ifc')); } catch (e) { threw = e.message; }
    const refused = { same: app.doc === prev, edits: prev.undoStack.length === edits, threw, said: toasts().slice(seen) };
    Object.assign(LIMITS, was);
    // opened, with the limits as they are
    await openIFCFile(new File([edited], 'edited.ifc'));
    const opened = { other: app.doc !== prev, walls: count(app.doc), said: toasts() };
    return { walls, refused, opened };
  });
  ok(r.refused.same && r.refused.edits && !r.refused.threw, `a file whose added railing cannot be read is not opened: the project open stays as it was${r.refused.threw ? ` (threw: ${r.refused.threw})` : ''}`);
  ok(r.refused.said.some((t) => /edited\.ifc could not be opened/.test(t) && /triangles/.test(t)), `and the user is told why (${r.refused.said.join(' | ')})`);
  ok(r.opened.other && r.opened.walls === r.walls, `with the limits as they are, it opens, the railing read from its geometry (${r.opened.walls} of ${r.walls} railings and imported shapes)`);
  ok(r.opened.said.some((t) => /1 element another program added to the file was read from its geometry/.test(t)), 'and says so');
} finally {
  await browser.close();
}

console.log(fails ? `\n${fails} FAILING` : '\nALL PASS');
process.exit(fails ? 1 : 0);
