// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Property sheets (src/ui/propsheet.js), as Properties and Type Settings show them: a card per group
// with its count, folding (one or all), a find box that filters by name or value, chips that jump to
// a group, read-only rows marked; and the identity card over them.
//    node tests/propsheet.mjs
import './harness.mjs';

// just enough of a DOM for the sheet
class El {
  constructor(tag) { this.tagName = tag.toUpperCase(); this.children = []; this.attrs = {}; this.dataset = {}; this.hidden = false; this.cls = new Set(); this.textContent = ''; this.style = {}; this.value = ''; }
  get className() { return [...this.cls].join(' '); }
  set className(v) { this.cls = new Set(String(v).split(/\s+/).filter(Boolean)); }
  get classList() {
    const s = this.cls;
    return { add: (...c) => c.forEach((x) => { s.add(x); }), remove: (...c) => c.forEach((x) => { s.delete(x); }), contains: (c) => s.has(c), toggle: (c, on) => { const v = on === undefined ? !s.has(c) : !!on; if (v) s.add(c); else s.delete(c); return v; } };
  }
  append(...kids) { for (const c of kids) if (c && typeof c === 'object') { c.parentNode = this; this.children.push(c); } }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  getAttribute(k) { return this.attrs[k] ?? null; }
  querySelectorAll(sel) { const cls = sel.replace(/^\./, ''); const out = []; const walk = (e) => { for (const c of e.children) { if (c.cls.has(cls)) out.push(c); walk(c); } }; walk(this); return out; }
  querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
  scrollIntoView() { this.scrolled = (this.scrolled || 0) + 1; }
  get offsetWidth() { return 0; }
  click() { this.onclick?.({}); }
  set innerHTML(v) { this.html = v; }
  get innerHTML() { return this.html || ''; }
}
globalThis.document = { createElement: (t) => new El(t) };

const { propSheet, idCard, valueText, catIcon } = await import('../src/ui/propsheet.js');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };

const text = (v) => { const s = new El('span'); s.className = 'ro'; s.textContent = v; return s; };
const field = (v) => { const i = new El('input'); i.type = 'text'; i.value = v; return i; };
const choice = (v) => { const s = new El('select'); s.selectedOptions = [{ textContent: v }]; return s; };
const sw = (on) => { const i = new El('input'); i.type = 'checkbox'; i.checked = on; return i; };
const rows = [
  { group: 'Placement', label: 'Base Storey', input: choice('Level 4 - Terrace') },
  { group: 'Placement', label: 'Base Offset', input: field('0') },
  { group: 'Placement', label: 'Top Storey', input: choice('Level 16 - Sky Garden') },
  { group: 'Placement', label: 'Bounds Rooms', input: sw(true) },
  { group: 'Dimensions', label: 'Height', input: text('43200'), ro: true },
  { group: 'Dimensions', label: 'Length', input: text('15100'), ro: true },
  { group: 'Identification', label: 'Mark', input: field('W-12') },
  { group: 'Identification', label: 'Comments', input: field('') },
];
const closed = new Set(['Identification']);
const toggled = [];
let found = null;
const ps = propSheet(rows, { closed, onToggle: (g, on) => toggled.push(`${g}:${on}`), find: '', onFind: (q) => { found = q; } });
const secs = ps.querySelectorAll('.ps-sec');
const counts = secs.map((s) => s.querySelector('.ps-count').textContent);
ok(secs.length === 3 && secs.map((s) => s.dataset.group).join() === 'Placement,Dimensions,Identification' && counts.join() === '4,2,2', 'a card per group, in order, each with how many properties it holds');
ok(ps.querySelectorAll('.ps-chip').length === 3 && ps.querySelector('.ps-find') && ps.querySelector('.ps-fold'), 'with a find box, a fold button and a chip per group');
ok(secs[2].classList.contains('closed') && !secs[0].classList.contains('closed'), 'a group folded before stays folded');
ok(ps.querySelectorAll('.ps-row').filter((r) => r.classList.contains('ro')).length === 2, 'read-only rows are marked (a lock shows on them)');
secs[0].querySelector('.ps-head').click();
ok(secs[0].classList.contains('closed') && closed.has('Placement') && toggled.pop() === 'Placement:true', 'clicking a heading folds the group, and the caller keeps it');
ps.querySelector('.ps-chip').click();
ok(!secs[0].classList.contains('closed') && secs[0].scrolled === 1 && secs[0].classList.contains('flash'), 'a chip opens its group and jumps to it');
const fold = ps.querySelector('.ps-fold');
fold.click();
ok(secs.every((s) => s.classList.contains('closed')) && fold.classList.contains('all'), 'the fold button folds every group');
fold.click();
ok(secs.every((s) => !s.classList.contains('closed')), 'and opens them all again');
// find: by name, by value, folded groups open while finding, chips step aside
const find = ps.querySelector('.ps-find');
secs[2].classList.add('closed');
find.value = 'storey'; find.oninput();
const shown = () => ps.querySelectorAll('.ps-row').filter((r) => !r.hidden).map((r) => r.querySelector('.ps-label').textContent);
ok(shown().join() === 'Base Storey,Top Storey' && secs[1].hidden && !secs[0].hidden && secs[0].querySelector('.ps-count').textContent === '2 of 4' && found === 'storey', 'finding "storey" keeps the two storeys and hides the groups with none');
find.value = 'w-12'; find.oninput();
ok(shown().join() === 'Mark' && secs[2].classList.contains('finding') && ps.querySelector('.ps-chips').hidden, 'finding by value ("W-12"): its folded group shows while finding, and the chips step aside');
find.value = 'sky garden'; find.oninput();
ok(shown().join() === 'Top Storey', 'a list\'s chosen value is found too');
find.value = 'zzz'; find.oninput();
ok(!shown().length && !ps.querySelector('.ps-none').hidden, 'nothing found: a note says so');
let prevented = 0;
find.onkeydown({ key: 'Escape', stopPropagation() {}, preventDefault() { prevented++; } });
ok(find.value === '' && shown().length === 8 && prevented === 1 && found === '', 'Esc empties the find box and every property is back');
// a short sheet: no tools, no chips; a sheet opened finding
const small = propSheet(rows.slice(0, 3), {});
ok(!small.querySelector('.ps-find') && !small.querySelector('.ps-chips'), 'a short sheet has no find box and no chips');
const pre = propSheet(rows, { find: 'offset' });
ok(pre.querySelectorAll('.ps-row').filter((r) => !r.hidden).length === 1 && pre.querySelector('.ps-find').value === 'offset', 'a sheet drawn again keeps what was being found');
ok(valueText(sw(false)) === 'no' && valueText(choice('A')) === 'A' && valueText(field('3')) === '3' && valueText(text('x')) === 'x', 'what each kind of control shows, as text');
// the identity card
const one = idCard('wall', 'Wall', 'Exterior - GFRC on Concrete 200');
const many = idCard('wall', 'Wall', 'Exterior', 3);
ok(one.classList.contains('static') && /type-fam">Wall</.test(one.innerHTML) && /Exterior - GFRC on Concrete 200/.test(one.innerHTML) && !/pp-count/.test(one.innerHTML) && /pp-count[^>]*>3</.test(many.innerHTML), 'the identity card: the class over the name, and how many when there are several');
ok(catIcon('wall') === 'wall' && catIcon('nothing') === 'family', 'each class has its icon, and anything else the object icon');
// the panel and the dialog use it
const fs = await import('node:fs');
// (the module props.js is written as props.ts)
const src = (p) => fs.readFileSync(new URL(`../src/ui/${p.replace(/\.js$/, '.ts')}`, import.meta.url), 'utf8');
ok(/propSheet\(rows/.test(src('props.js')) && /propSheet\(rows/.test(src('dialogs.js')) && !/class: 'grid' }, h\('tr', {}, h\('th', {}, 'Property'\)/.test(src('dialogs.js')), 'Properties and Type Settings both show property sheets (no Property / Value table)');
ok(/ts-rail/.test(src('dialogs.js')) && /ts-layers/.test(src('dialogs.js')) && /countUses/.test(src('dialogs.js')), 'Type Settings lists the types down the side with how many use each, and draws a build-up to scale');

console.log(fails ? `\n${fails} FAILED` : '\nALL PASS');
process.exit(fails ? 1 : 0);
