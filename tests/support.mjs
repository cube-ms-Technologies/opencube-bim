// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// What the tests share besides the harness (tests/harness.mjs loads the app; this loads nothing of it, so
// a test that opens the app in a browser can import it too). Not a test: tools/run-tests.mjs leaves it out.
//
//   skip(why)     a test that cannot run here (a tool that is not installed, a feature this edition
//                 does not have) says why and exits with SKIPPED, which tools/run-tests.mjs counts as
//                 skipped, not passed. A test that runs some of its checks and leaves others out
//                 passes, with a line starting "SKIP " for each part it left out.
//   ifcPython()   the Python that validates the IFC files the tests write (tests/validate_ifc.py, with
//                 ifcopenshell 0.9): IFC_PYTHON, which tools/run-tests.mjs sets to one it finds where
//                 none is given; null where there is none, or IFC_VALIDATE=0 leaves the validation out.
//                 IFC_VALIDATE=1 requires it, so a test with no Python to validate with fails instead
//                 of saying it skipped the validation (the workflow sets it).
//   pageCoverage(browser)  where NODE_V8_COVERAGE names a folder (tools/coverage.mjs --run), what of the
//                 app's modules runs in each page the browser opens is written there, as each Node process
//                 writes its own, when the page, its context or the browser is closed (Chromium only: the
//                 others keep no such count). Returns the browser; elsewhere it does nothing.
import fs from 'node:fs';
import path from 'node:path';

/** The exit code of a test that skipped itself as a whole (the one Automake and others use). */
export const SKIPPED = 77;

/** Say why this test cannot run here, and exit as skipped. */
export function skip(why) {
  console.log(`SKIP ${why}`);
  process.exit(SKIPPED);
}

/** The Python to validate IFC files with, or null where the validation is left out. */
export function ifcPython() {
  if (process.env.IFC_VALIDATE === '0') return null;
  const py = process.env.IFC_PYTHON || null;
  if (!py && process.env.IFC_VALIDATE === '1') {
    console.log('FAIL IFC_VALIDATE=1 requires the IFC files to be validated, and IFC_PYTHON names no Python with ifcopenshell (pip install "ifcopenshell==0.9.*")');
    process.exit(1);
  }
  return py;
}

/** Write what of the app runs in each page this browser opens, where NODE_V8_COVERAGE names a folder. */
export function pageCoverage(browser) {
  const dir = process.env.NODE_V8_COVERAGE;
  if (!dir || browser.browserType().name() !== 'chromium') return browser;
  const open = new Set();
  let n = 0;
  // (Playwright resumes a page that pauses while coverage is on, and where the page has gone, its resume
  // is refused with no one to hear it; that alone is not the test's failure)
  process.on('unhandledRejection', (e) => { if (e?.method !== 'Debugger.resume') throw e; });
  const write = async (page) => {
    if (!open.delete(page)) return;
    try {
      // a page that does not answer within 10 s (one a test stops on purpose: tests/ifc_background.mjs) gives
      // none, says so, and is closed all the same; one that answers is waited for, however long its coverage
      // takes to gather (seconds, on a slow machine)
      let timer;
      const answers = await Promise.race([page.evaluate(() => true).catch(() => false), new Promise((r) => { timer = setTimeout(() => r(false), 10000); })]);
      clearTimeout(timer);
      if (!answers) { console.error(`(no coverage of ${page.url()}: the page did not answer)`); return; }
      const ran = (await page.coverage.stopJSCoverage()).filter((s) => /^https?:/.test(s.url));
      const file = path.join(dir, `coverage-page-${process.pid}-${n++}.json`);
      fs.writeFileSync(file, JSON.stringify({ result: ran.map(({ url, functions }) => ({ url, functions })) }));
    } catch { /* (the page had already closed) */ }
  };
  const watch = async (page) => {
    if (open.has(page)) return page; // (browser.newPage opens its page through newContext, watched there)
    open.add(page);
    await page.coverage.startJSCoverage({ resetOnNavigation: false });
    const close = page.close.bind(page);
    page.close = async (o) => { await write(page); return close(o); };
    return page;
  };
  const newContext = browser.newContext.bind(browser);
  browser.newContext = async (o) => {
    const ctx = await newContext(o);
    const newPage = ctx.newPage.bind(ctx), close = ctx.close.bind(ctx);
    ctx.newPage = async () => watch(await newPage());
    ctx.close = async (c) => { for (const p of ctx.pages()) await write(p); return close(c); };
    return ctx;
  };
  const newPage = browser.newPage.bind(browser), close = browser.close.bind(browser);
  browser.newPage = async (o) => watch(await newPage(o));
  browser.close = async (c) => { for (const p of [...open]) await write(p); return close(c); };
  return browser;
}
