// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The type a download is given (src/io/save.js): node tests/download_type.mjs
//
// saveFile keeps the types of the files the app and its plugins write, and gives any other type, or none,
// as application/octet-stream, so a downloaded file never opens as a page of the site.
await import('./harness.mjs');
const { downloadType, downloadBlob } = await import('../src/io/save.js');

let fails = 0;
const ok = (c, msg) => { if (c) console.log('PASS', msg); else { fails++; console.log('FAIL', msg); } };

const kept = ['application/json', 'application/pdf', 'application/zip', 'application/x-step', 'application/octet-stream', 'text/plain;charset=utf-8', 'text/csv;charset=utf-8', 'TEXT/CSV'];
ok(kept.every((t) => downloadType(t) === t), `the types the app writes are kept (${kept.join(', ')})`);
const run = ['text/html', 'text/html;charset=utf-8', 'application/xhtml+xml', 'image/svg+xml', 'text/xml', 'application/xml', 'text/javascript', 'application/jsonp', 'text/plainx', '', ' '];
const given = run.map((t) => downloadType(t));
ok(given.every((t) => t === 'application/octet-stream'), `any other, or none, is downloaded as bytes (${run.map((t) => JSON.stringify(t)).join(', ')})`);

const page = '<script>alert(1)</script>';
const asText = downloadBlob(page, 'text/html');
ok(asText.type === 'application/octet-stream' && (await asText.text()) === page, 'text given as HTML is downloaded as bytes, unchanged');
const json = downloadBlob('{}', 'application/json');
ok(json.type === 'application/json', 'text given as JSON stays JSON');
const svg = new Blob([page], { type: 'image/svg+xml' });
const retyped = downloadBlob(svg);
ok(retyped.type === 'application/octet-stream' && (await retyped.text()) === page, 'a Blob typed as SVG is retyped, with the same bytes');
const pdf = new Blob([new Uint8Array([37, 80, 68, 70])], { type: 'application/pdf' });
ok(downloadBlob(pdf) === pdf, 'a Blob of a kept type is downloaded as it is');
ok(downloadBlob(new Uint8Array([1, 2, 3])).type === 'application/octet-stream', 'bytes with no type named are application/octet-stream');

if (fails) { console.log(`${fails} failed`); process.exit(1); }
