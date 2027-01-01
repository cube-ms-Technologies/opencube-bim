// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Walls that join, in an IFC file: an IfcRelConnectsPathElements for each two walls, which says at
// which end of its axis each meets the other: a corner, a tee (along the wall it butts into), three
// walls at a point, curved walls that meet at both ends, and none where a join is not allowed, for a
// wall on another storey or for a glazed facade.
// node tests/ifc_wall_joins.mjs
import './harness.mjs';

const { newProject } = await import('../src/model/template.js');
const { Regen } = await import('../src/geometry/regen.js');
const { exportIFC } = await import('../plugins/io-ifc-export/ifc.js');

let fails = 0;
const ok = (c, m) => { console.log(`${c ? 'PASS' : 'FAIL'} ${m}`); if (!c) fails++; };

// A project with these walls, { name: { a, b, ... } }, and its connections as 'related END > relating END', sorted.
function connections(walls) {
  const doc = newProject({ clientId: 'joins1', user: 'Test' });
  const [L1, L2, L3] = doc.levels();
  const names = new Map();
  doc.run('Walls', () => {
    for (const [name, { upper, facade, ...w }] of Object.entries(walls)) {
      const typeId = doc.typesOf('wall').find((t) => !!t.curtain === !!facade).id;
      const base = upper ? L2 : L1, top = upper ? L3 : L2;
      const el = doc.addEl({ cat: 'wall', typeId, baseLevel: base.id, baseOffset: 0, topLevel: top?.id || null, height: 3000, topOffset: 0, loc: 'center', mark: name, ...w });
      names.set(el.id, name);
    }
  });
  const text = exportIFC(doc, new Regen(doc), {});
  // (the Tag of a wall is its mark)
  const tag = new Map([...text.matchAll(/^#(\d+)=IFC(?:WALL|CURTAINWALL)\(.*,'([^']*)',\.\w+\.\);$/gm)].map((m) => [m[1], m[2]]));
  ok(tag.size === names.size, `every wall is written (${tag.size})`);
  const rels = [...text.matchAll(/^#\d+=IFCRELCONNECTSPATHELEMENTS\('([^']+)',#\d+,\$,\$,\$,#(\d+),#(\d+),\(\),\(\),\.(\w+)\.,\.(\w+)\.\);$/gm)];
  ok(rels.length === (text.match(/=IFCRELCONNECTSPATHELEMENTS\(/g) || []).length, 'every connection has its attributes in the order of IFC4');
  // either wall of two that end at one point may be the relating one
  return rels.map(([, , relating, related, relatedAt, relatingAt]) => [`${tag.get(related)} ${relatedAt}`, `${tag.get(relating)} ${relatingAt}`].sort().join(' + ')).sort();
}
const same = (got, want, m) => ok(JSON.stringify(got) === JSON.stringify(want), `${m} (${got.join('; ') || 'none'})`);

same(connections({ A: { a: [0, 0], b: [6000, 0] }, B: { a: [6000, 0], b: [6000, 4000] } }),
  ['A ATEND + B ATSTART'], 'a corner is one connection, at the end of one wall and the start of the other');
same(connections({ A: { a: [0, 0], b: [6000, 0] }, B: { a: [3000, 4000], b: [3000, 0] } }),
  ['A ATPATH + B ATEND'], 'a wall that butts into another meets it along its path');
same(connections({ A: { a: [0, 0], b: [6000, 0] }, B: { a: [6000, 0], b: [12000, 0] }, C: { a: [6000, 5000], b: [6000, 0] } }),
  ['A ATEND + B ATSTART', 'A ATEND + C ATEND', 'B ATSTART + C ATEND'], 'three walls at a point: each two of them');
same(connections({ A: { a: [0, 0], b: [6000, 0], bulge: 1 }, B: { a: [6000, 0], b: [0, 0], bulge: 1 } }),
  ['A ATEND + B ATSTART', 'A ATSTART + B ATEND'], 'two curved walls that meet at both ends: one at each');
same(connections({ A: { a: [0, 0], b: [6000, 0], noJoinB: true }, B: { a: [6000, 0], b: [6000, 4000] } }),
  [], 'no connection at an end that may not join');
same(connections({ A: { a: [0, 0], b: [6000, 0] }, B: { a: [6000, 0], b: [6000, 4000], upper: true } }),
  [], 'none with a wall on the storey above');
same(connections({ A: { a: [0, 0], b: [6000, 0] }, B: { a: [6000, 0], b: [6000, 4000], facade: true } }),
  [], 'none with a glazed facade');

console.log(fails ? `\n${fails} FAILING` : '\nALL PASS');
process.exit(fails ? 1 : 0);
