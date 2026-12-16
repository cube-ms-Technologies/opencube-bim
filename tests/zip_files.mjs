// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// A ZIP of files (src/io/zip.js, an OBJ export's and a plugin's): its names say they are UTF-8, so a
// name with letters beyond ASCII (Erdgeschoß) opens as it was written, and each file is dated today.
// node tests/zip_files.mjs
import './harness.mjs';

const { zipFiles } = await import('../src/io/zip.js');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };

const name = 'A101 - Grundriss Erdgeschoß.pdf';
const dosDate = (t) => ((t.getFullYear() - 1980) << 9) | ((t.getMonth() + 1) << 5) | t.getDate();
const before = dosDate(new Date());
const zip = zipFiles([{ name, text: 'x' }, { name: 'b.txt', data: new Uint8Array([1, 2, 3]) }]);
const after = dosDate(new Date()); // (the day may turn while it is made)
const dv = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
// each file's own header (at 0, then after the first file) and its entry in the directory
const second = 30 + new TextEncoder().encode(name).length + 1;
const end = zip.length - 22, cen = dv.getUint32(end + 16, true);
const cen2 = cen + 46 + dv.getUint16(cen + 28, true);
const heads = [[0, 6, 10], [second, 6, 10], [cen, 8, 12], [cen2, 8, 12]].map(([at, flag, time]) => ({ flag: dv.getUint16(at + flag, true), time: dv.getUint16(at + time, true), date: dv.getUint16(at + time + 2, true) }));
ok(heads.every((x) => x.flag & 0x0800), `every name is marked UTF-8, in each file's header and in the directory (flags ${heads.map((x) => `0x${x.flag.toString(16)}`).join(', ')})`);
ok(heads.every((x) => x.date === before || x.date === after), `and dated today (${heads.map((x) => `${(x.date >> 9) + 1980}-${(x.date >> 5) & 15}-${x.date & 31}`).join(', ')}), not 1980-0-0`);
const read = new TextDecoder().decode(zip.subarray(cen + 46, cen + 46 + dv.getUint16(cen + 28, true)));
ok(read === name && dv.getUint16(end + 10, true) === 2, `the names are kept as written ("${read}"), two files`);

console.log(fails ? `\n${fails} FAILING` : '\nALL PASS');
process.exit(fails ? 1 : 0);
