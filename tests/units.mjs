// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Lengths shown and typed in a unit (fmtLen, parseLen in src/core/units.js), a decimal comma read as a point:
// node tests/units.mjs
//
// The unit asked for, else the project's; a unit that is not one of LENGTH_UNITS counts as not asked
// for, as setUnits leaves the project's unit as it is for one.
import './harness.mjs';

const { setUnits, getUnits, fmtLen, parseLen } = await import('../src/core/units.js');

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

console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
