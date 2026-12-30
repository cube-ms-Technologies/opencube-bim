// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The Feedback button (plugins/feedback): node plugins/feedback/tests/feedback.mjs
//
//   addresses  an email and a report hold what was written, cut short where an address cannot carry it
//   the app    in Chromium: a message goes into a report on GitHub, the main button, or an email, with the details as the
//              person left them, which name neither the project nor the person; a picture and the project are saved only
//              when asked for; nothing is asked of any other address
// Its browser part needs Python 3 and Playwright with Chromium; without them it says so and is skipped.
import fs from 'node:fs';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import '../../../tests/harness.mjs';
import { pageCoverage, skip } from '../../../tests/support.mjs';

const { fitting, mailTo, reportAt } = await import('../report.js');
let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };

// ---------------------------------------------------------------- addresses
const bodyOf = (url) => new URL(url).searchParams.get('body');
ok(bodyOf(reportAt('https://example.com/issues/new', ' A wall & a door? ', 'Version: 1')) === 'A wall & a door?\n\n----\nVersion: 1', 'a report holds the message and the details');
ok(bodyOf(mailTo('a@example.com', 'One\nTwo', '')) === 'One\r\nTwo' && mailTo('a@example.com', 'x', '').startsWith('mailto:a@example.com?subject='), 'an email holds them on lines of its own, and no more than there is');
const long = fitting('😀é'.repeat(900), 1800);
ok(encodeURIComponent(long).length <= 1800 && encodeURIComponent(long).length > 1750 && long.endsWith('(cut short)'), `a long one is cut to what an address carries, between characters, and says so (${encodeURIComponent(long).length})`);
ok(fitting('short', 1800) === 'short', 'a short one is left as it is');

// ---------------------------------------------------------------- the app
let chromium;
try { ({ chromium } = createRequire(import.meta.url)('playwright')); } catch { skip('Playwright is not installed'); }
const ROOT = fileURLToPath(new URL('../../..', import.meta.url)), port = 8700 + (process.pid % 90), base = `http://127.0.0.1:${port}`;
const server = spawn('python3', ['serve.py', String(port), '--no-browser'], { cwd: ROOT, stdio: 'ignore' });
for (let i = 0; i < 100; i++) { try { if ((await fetch(`${base}/index.html`)).ok) break; } catch { await new Promise((r) => setTimeout(r, 100)); } }
const browser = pageCoverage(await chromium.launch());
/** The app open on a new project, and every address asked for that is not its own. */
async function visit() {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
  await context.addInitScript(() => localStorage.setItem('opencube.prefs', JSON.stringify({ user: 'Priya Raman' })));
  const others = [], wrong = [];
  await context.route((u) => u.origin !== base, (route) => { others.push(route.request().url()); return route.abort(); });
  const p = await context.newPage();
  p.on('pageerror', (e) => wrong.push(String(e)));
  await p.goto(`${base}/index.html?nostart`);
  await p.waitForFunction(() => window.opencubeApp?.doc && window.opencubeApp?.ui?.activeView, null, { timeout: 60000 });
  await p.waitForSelector('#feedback-btn', { state: 'attached' });
  if (await p.$('.dialog')) await p.keyboard.press('Escape');
  return { context, p, others, wrong };
}
try {
  const { context, p, others, wrong } = await visit();
  await p.evaluate(() => {
    const app = window.opencubeApp;
    app.doc.run('Rename', () => app.doc.patch('meta', 'info', { name: 'Secret Tower' }));
    app.commands.register('test.fault', { label: 'Fault', run() { throw new Error('it broke'); } });
    app.commands.run('test.fault');
  });
  await p.click('#feedback-btn');
  await p.waitForSelector('#fb-message');
  const details = await p.inputValue('#fb-details');
  ok(/^Version: openCUBE BIM/.test(details) && /Fault: it broke/.test(details) && /Last steps: \n[\s\S]*Fault/.test(details), 'the details have the version, the error and the last steps');
  ok(!/Secret|Priya|Raman|127\.0\.0\.1/.test(details), 'and neither the project\'s name, the person\'s nor the page\'s address');
  await p.fill('#fb-message', 'Doors & windows');
  await p.fill('#fb-details', 'Only this');
  const [mail, post] = await Promise.all(['#fb-email', '#fb-github'].map((s) => p.getAttribute(s, 'href')));
  ok(mail.startsWith('mailto:open@cube.ms?') && bodyOf(mail) === 'Doors & windows\r\n\r\n----\r\nOnly this', 'an email holds the message and the details as the person left them');
  ok(/^https:\/\/github\.com\/[\w./-]+\/issues\/new\?/.test(post) && bodyOf(post) === 'Doors & windows\n\n----\nOnly this', 'and so does a report on GitHub');
  ok(await p.$eval('.fb-ways', (e) => e.firstElementChild.matches('#fb-github.primary') && e.querySelectorAll('.primary').length === 1),
    'GitHub comes first, as the main button');
  const saved = async () => { const [d] = await Promise.all([p.waitForEvent('download'), p.click('#fb-save')]); return { name: d.suggestedFilename(), data: fs.readFileSync(await d.path()) }; };
  const shot = await saved();
  ok(/\.jpg$/.test(shot.name) && shot.data[0] === 0xff && shot.data[1] === 0xd8 && shot.data.length > 2000, `a picture of the view is saved on its own (${shot.name}, ${shot.data.length} bytes)`);
  await p.check('#fb-project');
  const zip = await saved();
  ok(/\.zip$/.test(zip.name) && ['details.txt', 'view.jpg'].every((n) => zip.data.includes(n)) && /project\.(json|zip)/.test(zip.data.toString('latin1')), `and with the project only once that is ticked (${zip.name})`);
  await p.keyboard.press('Escape');
  await p.waitForSelector('.dialog', { state: 'detached' });
  ok(await p.evaluate(() => document.activeElement?.id === 'feedback-btn'), 'Escape closes it, back on the button');
  await p.click('#file-btn');
  await p.getByText('Send Feedback...').click();
  ok(!!(await p.waitForSelector('#fb-message')), 'the File menu opens it too');
  ok(!others.length && !wrong.length, `nothing was asked of another address, and nothing failed (${[...others, ...wrong].join(' ') || 'none'})`);
  await context.close();
} finally {
  await browser.close();
  server.kill();
}
console.log(fails ? `\n${fails} FAILING` : '\nALL PASS');
process.exit(fails ? 1 : 0);
