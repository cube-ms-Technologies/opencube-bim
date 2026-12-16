// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Lengths shown and typed in a unit (fmtLen, parseLen in src/core/units.js): node tests/units.mjs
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

console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
