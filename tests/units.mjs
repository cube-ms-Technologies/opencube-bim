// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Lengths shown and typed in a unit (fmtLen, parseLen in src/core/units.js), a decimal comma read as a point,
// and a comma before three digits (1,500: 1500 or 1.5?) read as neither, with lengthProblem saying why:
// node tests/units.mjs
//
// The unit asked for, else the project's; a unit that is not one of LENGTH_UNITS counts as not asked
// for, as setUnits leaves the project's unit as it is for one.
import './harness.mjs';

const { setUnits, getUnits, fmtLen, parseLen, lengthProblem } = await import('../src/core/units.js');

let fails = 0;
const ok = (c, msg) => { if (c) console.log('PASS', msg); else { fails++; console.log('FAIL', msg); } };
const tried = (fn) => { try { return fn(); } catch (e) { return e; } };

setUnits({ length: 'cm' });
ok(fmtLen(1234) === '123.4' && fmtLen(1234, { unit: 'm' }) === '1.234' && parseLen('2', { unit: 'm' }) === 2000 && parseLen('2') === 20, 'a length is shown and read in the unit asked for, else the project\'s');
setUnits({ length: 'yd' });
ok(getUnits().length === 'cm', 'a project unit that is not one is not taken');
const shown = tried(() => fmtLen(1234, { unit: 'yd' })), read = tried(() => parseLen('2', { unit: 'yd' }));
ok(shown === '123.4' && read === 20, `nor is one asked for: the project's is used (${shown}, ${read})`);

setUnits({ length: 'mm' });
const commas = ['2,5', '2,5 m', '-0,75 m', '1,5cm', "2,5'", '6,5"', '1,250.5', '1.250,5', '1,2,5', ','].map((x) => parseLen(x));
ok(commas[0] === 2.5 && commas[1] === 2500 && commas[2] === -750 && commas[3] === 15 && Math.abs(commas[4] - 762) < 1e-9 && Math.abs(commas[5] - 165.1) < 1e-9
  && commas.slice(6).every(Number.isNaN), `a decimal comma is read as a point where it is the only separator, and not beside a point or another comma (${commas.join(', ')})`);

// a comma before exactly three digits could be a thousands separator or a decimal comma: neither is read,
// in a project in millimetres or in metres, and lengthProblem says to type the one meant
for (const unit of ['mm', 'm']) {
  setUnits({ length: unit });
  const refused = ['1,500', '1,000', '12,345', '1,500 mm', '-2,500', "1,500'", '1,500+200', '2*1,500', '(1,500)', `1,500'6"`].map((x) => [x, parseLen(x)]);
  ok(refused.every(([, v]) => Number.isNaN(v)), `in ${unit}, a number with a comma before three digits is not read (${refused.map(([x, v]) => `${x}: ${v}`).join(', ')})`);
  const read = ['1,5', '0,25', '2,5 m', '1,50', '1,5000', '0,500', '-0,125'].map((x) => parseLen(x));
  const f = unit === 'm' ? 1000 : 1;
  ok(read[0] === 1.5 * f && read[1] === 0.25 * f && read[2] === 2500 && read[3] === 1.5 * f && read[4] === 1.5 * f && read[5] === 0.5 * f && read[6] === -0.125 * f,
    `in ${unit}, a decimal comma before any other number of digits, or after a 0, is still read (${read.join(', ')})`);
  const still = ['12,345,678', '1,234.5'].map((x) => parseLen(x));
  ok(still.every(Number.isNaN), `in ${unit}, 12,345,678 and 1,234.5 are still not read (${still.join(', ')})`);
}
setUnits({ length: 'mm' });
const why = ['1,500', '1,500 mm', '12,345,678', '1,500+200', '1,5', '2,5 m', '0,500', 'abc'].map((x) => lengthProblem(x));
ok(why[0] === '"1,500" could mean 1500 or 1.5: type the one you mean, without the comma.'
  && why[1] === '"1,500 mm" could mean 1500 mm or 1.5 mm: type the one you mean, without the comma.'
  && /type 12345678/.test(why[2]) && /without the comma/.test(why[3]) && why.slice(4).every((x) => x === null),
  `the reason says to type the number meant (${why.map((x) => JSON.stringify(x)).join(' | ')})`);

console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
