// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Elements inside another (a linked model's, nested.register in src/kernel/api.js), picked one at a
// time: what Properties shows of one (src/ui/props.js), the layers Filter Selection lists
// (src/ui/selFilter.js) and what Delete says (src/ui/commands.js), with the class saying what it must
// and no more.
//    node tests/selection_nested.mjs
import './harness.mjs';

// just enough of a DOM for Properties
class El {
  constructor(tag) { this.tagName = tag.toUpperCase(); this.children = []; this.textContent = ''; this.innerHTML = ''; this.className = ''; this.style = {}; }
  append(...kids) { for (const c of kids) if (c && typeof c === 'object') this.children.push(c); }
  insertRow() { const r = new El('tr'); this.children.push(r); return r; }
  insertCell() { const c = new El('td'); this.children.push(c); return c; }
  get text() { return [this.textContent, this.innerHTML.replace(/<[^>]*>/g, ' '), ...this.children.map((c) => c.text)].join(' '); }
}
globalThis.document = { createElement: (t) => new El(t) };

const { app } = await import('../src/ctx.js');
const { nested } = await import('../src/kernel/api.js');
const { Props } = await import('../src/ui/props.js');
const { newProject } = await import('../src/model/template.js');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };

const doc = newProject({ clientId: 'nest01', user: 'Tester' }, { name: 'Nested' });
app.doc = doc;
// a class whose elements hold shelves; its elements are read-only, with no reason given (readOnly: true)
const shelf = { label: 'Shelf', type: 'Oak 600' };
nested.register('kiosk', { noun: 'Kiosk', prefix: 'Kiosk', plural: 'Kiosk shelves', source: () => 'kiosks.ifc', inner: () => shelf, card: () => null, readOnly: () => true, locked: 'A kiosk\'s shelves cannot be changed.' });
let kiosk;
doc.run('Kiosk', () => { kiosk = doc.addEl({ cat: 'kiosk', name: 'Kiosk 1' }).id; });

// one whose class says why
nested.register('booth', { noun: 'Booth', prefix: 'Booth', plural: 'Booth parts', source: () => 'booths.ifc', inner: () => shelf, card: () => null, readOnly: () => 'Linked from booths.ifc: change it there.' });
let booth;
doc.run('Booth', () => { booth = doc.addEl({ cat: 'booth', name: 'Booth 1' }).id; });

const shown = (id) => { const body = new El('div'); Object.create(Props.prototype).renderNested(body, [{ id, sub: 0 }]); return body.text.replace(/\s+/g, ' '); };
const text = shown(kiosk);
ok(/Kiosk Shelf/.test(text) && /Oak 600/.test(text), `Properties shows the shelf picked in the kiosk (${text.trim()})`);
ok(!/\btrue\b/.test(text) && /read-only/i.test(text), 'read-only with no reason given: Properties says it is read-only (not "true")');
ok(/Linked from booths\.ifc: change it there\./.test(shown(booth)), 'with a reason given, Properties says it');

// classes that say only what they must (no prefix, plural, icon or locked): what is shown has no "undefined"
const plain = (noun) => ({ noun, source: () => `${noun.toLowerCase()}s.ifc`, inner: () => shelf, card: () => null, readOnly: () => true });
nested.register('stand', plain('Stand'));
nested.register('cart', plain('Cart'));
let stand, cart;
doc.run('Stand and Cart', () => { stand = doc.addEl({ cat: 'stand', name: 'Stand 1' }).id; cart = doc.addEl({ cat: 'cart', name: 'Cart 1' }).id; });
const plainText = shown(stand);
ok(!/undefined/.test(plainText) && /Stand Shelf/.test(plainText) && /Stand element: Shelf/.test(plainText), `Properties names the shelf by the class's noun (${plainText.trim()})`);
// Filter Selection: a layer for the elements inside each class, two of them with one element each
const { selectionLayers } = await import('../src/ui/selFilter.js');
let layers = null, err = null;
try { layers = selectionLayers([`${stand}:0`, `${cart}:0`], doc); } catch (e) { err = e; }
ok(!err && layers?.length === 2 && layers.every((L) => typeof L.label === 'string' && !/undefined/.test(L.label)), `Filter Selection lists the two layers, each named (${err?.message || layers?.map((L) => L.label).join(', ')})`);
// Delete: an element inside one cannot be deleted, and the app says so
const { commands } = await import('../src/kernel/commands.js');
await import('../src/ui/commands.js');
const toasts = [];
app.ui = { toast: (t) => toasts.push(t), setPrompt() {} };
app.selection = new Set([`${stand}:0`]);
await commands.get('delete').run();
ok(toasts.length === 1 && typeof toasts[0] === 'string' && /cannot be changed/.test(toasts[0]), `Delete of a shelf in a stand: the app says it cannot be changed (${toasts[0]})`);

console.log(fails ? `\n${fails} FAILED` : '\nALL PASS');
process.exit(fails ? 1 : 0);
