// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The Object Editor and Custom Objects. Library objects are made and changed in their own window
// (Plan, Front, Right and 3D, with a ribbon of forms), loaded from files, and the built-in doors,
// windows and furniture open as editable copies; a Custom Object is modelled in place in the
// project from the same forms and voids, on any layer. Both work on the objects' runtime
// (plugins/families-runtime), which also holds the Custom Object's class, geometry and properties.
import { app, lazy } from '../../src/plugin.js';
import WHATS_NEW_NOTES from './whatsnew.js';
import { LOAD_FAMILY } from './actions.js';
import { setObjectFileConfig } from './objectFile.js';
import { shell } from '../../src/plugin/ui.js';
import type { Plugin, PluginApi } from '../../src/plugin-api/index.js';

const editor = () => import('./editor.js');
// (the custom object tools, once loaded: while one edits, it is what runs when no tool is set)
let customTools: typeof import('./custom/tools.js') | null = null;
const custom = () => import('./custom/tools.js').then((m) => (customTools = m));
const selected = () => [...app.selection].filter((id) => app.doc.el(id));

// Edit Object: the object of the selected element's type.
async function editFamily() {
  const el = app.doc.el([...app.selection][0]);
  const t = el?.typeId && app.doc.type(el.typeId);
  if (!t) { shell().toast('Select an element to edit its object.', 'warn'); return; }
  if (el.cat === 'inplace') { app.commands.run('editInPlace'); return; } // a custom object is edited in place
  // a built-in door, window or furniture type opens as an editable copy (its forms, sizes and
  // properties); adding the copy to the project switches the selected elements to it
  if (!t.familyId && ['door', 'window', 'furniture'].includes(t.cat)) {
    const same = selected().filter((id) => app.doc.el(id)?.typeId === t.id);
    const m = await editor();
    if (m.objectEditorOpen()) { m.openFamilyEditor({ fromType: t.id }); return; } // it says which object is open
    await m.openFamilyEditor({ fromType: t.id, swap: same });
    shell().toast(`${t.family} is built in, so it opens as an editable copy. Change its forms and sizes, then Add to Project: the ${same.length === 1 ? 'selected element switches' : `${same.length} selected elements switch`} to it.`);
    return;
  }
  // other built-in types have no object to open: their type settings are what can be edited
  if (!t.familyId) { app.dialogs.typeProperties(t.id, { assignTo: selected().filter((id) => app.doc.el(id)?.typeId === t.id) }); shell().toast(`${t.family} is built in: edit its type here.`); return; }
  const m = await editor();
  m.openFamilyEditor({ familyId: t.familyId });
}

export default {
  id: 'object-editor',
  version: '1.0.0',
  schemaVersion: 1,
  requires: ['families-runtime'],
  optional: [],
  activate(api: PluginApi) {
    api.whatsNew.notes(WHATS_NEW_NOTES); // (what is new of it: ./whatsnew.js)
    setObjectFileConfig(api.config); // (the files Load Object takes: ./objectFile.js)
    api.tools.idle(() => customTools?.inPlaceIdle() ?? null);
    api.actions.register('objects.loadFamily', LOAD_FAMILY);
    api.commands.register('familyEditor', { label: 'New Object', icon: 'family', path: 'File > New', run: lazy(editor, 'openFamilyEditor', {}) });
    api.commands.register('loadFamily', { label: 'Load Object', icon: 'loadobject', path: 'Link & Import > Library', run: lazy(editor, 'loadFamilyFile') });
    api.commands.register('editFamily', { label: 'Edit Object', icon: 'family', path: 'Selected: Doors > Mode', run: editFamily });
    api.fileMenu.add({ order: 200, label: 'New Object...', command: 'familyEditor' });
    api.fileMenu.add({ order: 210, label: 'Load Object...', command: 'loadFamily' });
    // Custom Objects
    api.commands.register('modelInPlace', { label: 'Custom Object', icon: 'inplace', path: 'Architecture > Objects', run: lazy(custom, 'modelInPlace') });
    api.commands.register('editInPlace', { label: 'Edit Custom Object', icon: 'editinplace', path: 'Selected: Custom Objects > Custom Object', run: lazy(custom, 'editInPlace') });
    api.ribbon.addContextual({ kind: 'inplace', panels: [['Custom Object', ['editInPlace']]] });
    // Edit (a double-click) on a custom object: Edit Custom Object
    api.ops.onEdit('inplace', (el) => { shell().setSelection([el.id]); app.commands.run('editInPlace'); return true; });
  },
} satisfies Plugin;
