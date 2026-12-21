// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// An IFC file that stopped the page as it opened, opened again: node tests/ifc_background.mjs
//
// web-ifc takes minutes over some files, or never returns, and the page stops responding meanwhile. Here
// SLOW is seventy proxies sharing one shape that holds two of the shape below it, sixteen deep: 65,536
// boxes each, worked out afresh for each proxy (about 30 s in web-ifc 0.0.81; before 0.0.81, a text never
// closed was enough, and it now refuses such a file at once). Its 4,587,520 boxes are more than the import
// takes from a file of 9 KB (plugins/io-ifc-import/ifcShapes.ts), so it refuses SLOW as the file is read; the background
// reader, which only opens it and works out its shapes, still takes as long. SLOW_IN_LIMITS is the same file with a long
// comment, large enough (500 KB) for its boxes to be taken. The app is served from this folder (serve.py)
// and opened in headless Chromium:
//   - the background reader (plugins/io-ifc-import/probe.js) reads a whole file, and stops one that has
//     not finished within its time limit while the page goes on responding
//   - a file whose last open did not finish is offered to be opened in the background; one that cannot be
//     read there is refused with the reason, and the project open stays
//   - a file read to the end leaves no mark, and a mark for another file offers nothing
//   - a file that stops the page as it is imported leaves its mark for the next open
// It needs Playwright with Chromium, and Python 3; without them it says so and is skipped.
import net from 'node:net';
import { spawn, spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { skip, pageCoverage } from './support.mjs';

const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch { skip('Playwright is not installed'); }
const python = ['python3', 'python'].find((p) => spawnSync(p, ['--version']).status === 0);
if (!python) skip('Python 3 is not installed');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const port = await new Promise((resolve) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const { port: p } = s.address(); s.close(() => resolve(p)); }); });
const server = spawn(python, ['serve.py', String(port), '--no-browser'], { cwd: ROOT, stdio: 'ignore' });
process.on('exit', () => server.kill()); // (however the test ends: a skip, a failure, an error)
const base = `http://127.0.0.1:${port}`;
const up = async () => { try { return (await fetch(`${base}/index.html`)).ok; } catch { return false; } };
for (let i = 0; i < 100 && !(await up()); i++) await new Promise((r) => setTimeout(r, 100));

const ifc = (body) => `ISO-10303-21;\nHEADER;\nFILE_DESCRIPTION((''),'2;1');\nFILE_NAME('x','',(''),(''),'','','');\nFILE_SCHEMA(('IFC4'));\nENDSEC;\nDATA;\n${body}ENDSEC;\nEND-ISO-10303-21;\n`;
const GOOD = ifc("#1=IFCCARTESIANPOINT((0.,0.,0.));\n");
const SLOW = (() => {
  const L = [];
  const n = (t) => { L.push(`#${L.length + 1}=${t};`); return `#${L.length}`; };
  const o = n('IFCCARTESIANPOINT((0.,0.,0.))'), z = n('IFCDIRECTION((0.,0.,1.))'), x = n('IFCDIRECTION((1.,0.,0.))');
  const ax = n(`IFCAXIS2PLACEMENT3D(${o},${z},${x})`);
  const ctx = n(`IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,${ax},$)`);
  const prof = n(`IFCRECTANGLEPROFILEDEF(.AREA.,$,${n(`IFCAXIS2PLACEMENT2D(${n('IFCCARTESIANPOINT((0.,0.))')},$)`)},1.,1.)`);
  let rep = n(`IFCSHAPEREPRESENTATION(${ctx},'Body','SweptSolid',(${n(`IFCEXTRUDEDAREASOLID(${prof},${ax},${z},1.)`)}))`);
  const op = n(`IFCCARTESIANTRANSFORMATIONOPERATOR3D($,$,${o},1.,$)`);
  for (let i = 0; i < 16; i++) {
    const map = n(`IFCREPRESENTATIONMAP(${ax},${rep})`);
    rep = n(`IFCSHAPEREPRESENTATION(${ctx},'Body','MappedRepresentation',(${n(`IFCMAPPEDITEM(${map},${op})`)},${n(`IFCMAPPEDITEM(${map},${op})`)}))`);
  }
  const shape = n(`IFCPRODUCTDEFINITIONSHAPE($,$,(${rep}))`), at = n(`IFCLOCALPLACEMENT($,${ax})`);
  for (let i = 0; i < 70; i++) n(`IFCBUILDINGELEMENTPROXY('${String(i).padStart(22, '0')}',$,'p',$,$,${at},${shape},$,$)`);
  n(`IFCPROJECT('0YvctVUKr0kugbFTf53O9L',$,'x',$,$,$,$,(${ctx}),$)`);
  return ifc(`${L.join('\n')}\n`);
})();
const SLOW_IN_LIMITS = SLOW.replace('DATA;', `/*${'x'.repeat(480 * 1024)}*/\nDATA;`);

const browser = pageCoverage(await chromium.launch());
try {
  const context = await browser.newContext({ viewport: { width: 1400, height: 900 } }); // (tabs of one browser)
  const page = await context.newPage();
  await page.route((url) => !url.href.startsWith(base), (route) => route.abort());
  await page.goto(`${base}/index.html?nostart`);
  await page.waitForFunction(() => window.opencubeApp?.doc && window.opencubeApp?.ui?.activeView, null, { timeout: 60000 });
  await page.evaluate(() => { while (document.querySelector('.modal-back')) window.opencubeApp.dialogs.closeTop(); document.querySelectorAll('.wn-toast, .toast').forEach((t) => { t.remove(); }); });
  const probe = `${base}/plugins/io-ifc-import/probe.js`;

  // ------------------------------------------------------------------ the background reader
  const good = await page.evaluate(async ([url, text]) => {
    const P = await import(url);
    try { return await P.probeIFC(new TextEncoder().encode(text), { limit: 30000 }).done; } catch (e) { return { error: e.message }; }
  }, [probe, GOOD]);
  ok(good && !good.error && good.ms >= 0, `a whole file is read in the background (${JSON.stringify(good)})`);
  const hang = await page.evaluate(async ([url, text]) => {
    const P = await import(url);
    let ticks = 0;
    const iv = setInterval(() => { ticks++; }, 100);
    const t0 = Date.now();
    try { await P.probeIFC(new TextEncoder().encode(text), { limit: 3000 }).done; return { finished: true }; } catch (e) { return { message: e.message, timedOut: !!e.timedOut, ms: Date.now() - t0, ticks }; } finally { clearInterval(iv); }
  }, [probe, SLOW]);
  ok(hang.timedOut && hang.ms >= 2900 && hang.ms < 8000 && hang.ticks >= 20, `a file web-ifc does not finish in time is stopped at the time limit (${hang.ms} ms: ${hang.message}), and the page went on responding (${hang.ticks} ticks of 100 ms)`);

  // ------------------------------------------------------------------ opened again after it did not finish
  const docBefore = await page.evaluate(() => window.opencubeApp.doc.session);
  await page.evaluate(async ([url, text]) => {
    const P = await import(url);
    P.probeSettings.limit = () => 3000;
    const file = new File([text], 'slow.ifc');
    P.markOpening(file); // (as an open that never finished leaves it)
    window.toasts = [];
    const toast = window.opencubeApp.ui.toast.bind(window.opencubeApp.ui);
    window.opencubeApp.ui.toast = (m, k) => { window.toasts.push([m, k]); return toast(m, k); };
    window.opening = window.opencubeApp.files.openFile(file);
  }, [probe, SLOW]);
  await page.waitForTimeout(400);
  const offer = await page.evaluate(() => ({ title: document.querySelector('.dialog .dialog-head span')?.textContent, text: document.querySelector('.dialog .dialog-body')?.textContent, buttons: [...document.querySelectorAll('.dialog .dialog-foot button')].map((b) => b.textContent) }));
  ok(/slow\.ifc/.test(offer.title || '') && /did not finish/.test(offer.text || '') && /takes longer/.test(offer.text || '') && offer.buttons.includes('Open in Background'),
    `a file whose last open did not finish is offered to be opened in the background, which takes longer ("${offer.title}": ${offer.buttons.join(', ')})`);
  await page.evaluate(() => [...document.querySelectorAll('.dialog .dialog-foot button')].find((b) => b.textContent === 'Open in Background').click());
  await page.waitForTimeout(800);
  const reading = await page.evaluate(() => document.querySelector('.dialog .dialog-head span')?.textContent);
  await page.evaluate(() => window.opening);
  const after = await page.evaluate(() => ({ toasts: window.toasts, session: window.opencubeApp.doc.session, mark: localStorage.getItem('ifc-opening'), dialogs: document.querySelectorAll('.modal-back').length }));
  ok(/in the background/.test(reading || '') && after.toasts.some(([m, k]) => k === 'err' && /slow\.ifc could not be opened: web-ifc did not finish/.test(m)) && after.session === docBefore && !after.mark && !after.dialogs,
    `read in the background ("${reading}"), it is refused with the reason, the project open stays, and the mark goes (${after.toasts.map(([m]) => m).join(' | ')})`);

  // ------------------------------------------------------------------ a file read to the end, and a mark for another
  await page.evaluate(async ([url, text]) => {
    const P = await import(url);
    P.markOpening(new File(['something else'], 'other.ifc'));
    window.opening = window.opencubeApp.files.openFile(new File([text], 'fine.ifc'));
  }, [probe, GOOD]);
  await page.waitForTimeout(2500);
  const fine = await page.evaluate(() => ({ title: document.querySelector('.dialog .dialog-head span')?.textContent, mark: localStorage.getItem('ifc-opening') }));
  ok(/Import IFC/.test(fine.title || '') && !fine.mark, `a mark for another file offers nothing, and a file read to the end leaves no mark (the next dialog: "${fine.title}")`);
  await page.evaluate(() => { while (document.querySelector('.modal-back')) window.opencubeApp.dialogs.closeTop(); });

  // ------------------------------------------------------------------ a file that stops the page leaves its mark
  const frozen = await context.newPage();
  await frozen.route((url) => !url.href.startsWith(base), (route) => route.abort());
  await frozen.goto(`${base}/index.html?nostart`);
  await frozen.waitForFunction(() => window.opencubeApp?.doc && window.opencubeApp?.ui?.activeView, null, { timeout: 60000 });
  await frozen.evaluate(() => { while (document.querySelector('.modal-back')) window.opencubeApp.dialogs.closeTop(); localStorage.removeItem('ifc-opening'); });
  // (web-ifc opens it at once: the time goes on its shapes, which an import converting it to native elements, the
  // first choice, works out on the page)
  frozen.evaluate((text) => { window.opencubeApp.files.openFile(new File([text], 'slow.ifc')); }, SLOW_IN_LIMITS).catch(() => {});
  await frozen.waitForFunction(() => /Import IFC: slow\.ifc/.test(document.querySelector('.dialog .dialog-head span')?.textContent || ''), null, { timeout: 30000 });
  await frozen.evaluate(() => [...document.querySelectorAll('.dialog .dialog-foot button')].find((b) => b.textContent === 'Import').click());
  await page.waitForTimeout(3000);
  const stuck = await Promise.race([frozen.evaluate(() => 'responding').catch(() => 'gone'), new Promise((r) => setTimeout(() => r('not responding'), 2000))]);
  await frozen.close().catch(() => {});
  const mark = await page.evaluate(() => JSON.parse(localStorage.getItem('ifc-opening') || 'null'));
  ok(stuck === 'not responding' && mark?.name === 'slow.ifc', `opened as usual and imported, the slow file stops the page (${stuck}); closed, it leaves its mark for the next open (${mark?.name})`);
} finally {
  await browser.close();
  server.kill();
}
console.log(fails ? `\n${fails} FAILING` : '\nALL PASS');
process.exit(fails ? 1 : 0);
