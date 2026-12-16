// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Where the project is (Massing Settings, Location & Climate), through IFC: Export IFC writes it (the site's
// latitude, longitude and elevation, and true north as the model's), and Import IFC reads it back into a
// project that has none of its own.
// node plugins/massing-modelling/tests/location.mjs
import { ROOT } from '../../../tests/harness.mjs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const { newProject } = await import('../../../src/model/template.js');
const { Regen } = await import('../../../src/geometry/regen.js');
const { exportIFC } = await import('../../io-ifc-export/ifc.js');
const { importIFC } = await import('../../io-ifc-import/ifcImport.js');

const require = createRequire(import.meta.url);
const W = require('../../../vendor/web-ifc/node/web-ifc-api-node.js');
const api = new W.IfcAPI();
api.SetWasmPath(fileURLToPath(new URL('vendor/web-ifc/node/', ROOT)), true);
await api.Init();

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };
const who = { clientId: 'loc001', user: 'Tester' };
const KEYS = ['lat', 'lon', 'elevation', 'north'];
const located = (massing) => { const doc = newProject(who, { name: 'Located' }); doc.run('Location', () => doc.patch('meta', 'settings', { massing })); return doc; };
const fileOf = (doc) => new TextEncoder().encode(exportIFC(doc, new Regen(doc), {}));
const whereIs = (doc) => KEYS.map((k) => `${k} ${doc.settings.massing?.[k] ?? '-'}`).join(', ');

// a project exported and imported again: where it is, and its north
{
  const src = located({ lat: 51.5, lon: -0.12, elevation: 20, north: 30 });
  const doc = newProject(who, { name: 'Back', levels: [] });
  await importIFC(fileOf(src), doc, { api, W });
  ok(whereIs(doc) === whereIs(src), `a project imported from IFC is where the file says, its north as it was (${whereIs(doc)})`);
  // a project of its own place keeps it
  const own = located({ lat: 40.7, lon: -74, elevation: 10, north: -12 });
  const before = whereIs(own);
  await importIFC(fileOf(src), own, { api, W });
  ok(whereIs(own) === before, `a project that has a place and a north of its own keeps them (${whereIs(own)})`);
}

// a north set where the site is not (no latitude and longitude, or a latitude alone, which leaves the site not
// set): the file has it, and no place
for (const [massing, says] of [[{ north: 30 }, 'without the site\'s latitude and longitude'], [{ lat: 51.5, north: 30 }, 'with a latitude but no longitude']]) {
  const src = located(massing);
  const bytes = fileOf(src), text = new TextDecoder().decode(bytes);
  const line = (re) => text.split('\n').find((l) => re.test(l)) || '';
  const north = line(new RegExp(`^${line(/=IFCGEOMETRICREPRESENTATIONCONTEXT\(/).match(/,(#\d+)\);$/)?.[1]}=`)).replace(/^#\d+=/, '');
  const site = line(/=IFCSITE\(/).replace(/^#\d+=IFCSITE\('[^']*',#\d+,/, '');
  const doc = newProject(who, { name: 'North', levels: [] });
  await importIFC(bytes, doc, { api, W });
  ok(/^IFCDIRECTION\(\(0\.5,0\.86603\)\)/.test(north) && /\.ELEMENT\.,\$,\$,\$,/.test(site) && whereIs(doc) === 'lat -, lon -, elevation -, north 30',
    `a north set ${says} is written, the site's place is not, and both come back so (${north}; ${site}; ${whereIs(doc)})`);
}

console.log(fails ? `\n${fails} FAILING` : '\nALL PASS');
process.exit(fails ? 1 : 0);
