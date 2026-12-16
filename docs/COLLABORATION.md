# Editing a project together

Several people can edit the same model, its views and its drawings at the same time. This page describes
what the app provides for that: the change set format, how concurrent edits merge, the interfaces
for storage, sync, presence, permissions, blobs and history, and the rules every plugin follows so
that all of it keeps working.

Everything here is an API anyone can implement. The app itself ships with a store that keeps
projects in the browser, a sync provider that connects to nobody, and a presence provider with
nobody in it.

- [The document](#the-document)
- [Change sets](#change-sets)
- [How edits merge](#how-edits-merge)
- [Sync](#sync)
- [Storage](#storage)
- [Presence](#presence)
- [Permissions](#permissions)
- [Blobs](#blobs)
- [History](#history)
- [The plugin contract](#the-plugin-contract)
- [Testing](#testing)

## The document

A project is plain JSON records in a few collections (`src/model/doc.js`): `elements`, `types`,
`materials`, `views`, `meta`, `families`, `files` and `assets`. Every record has an `id`. Records
are only changed inside a transaction:

```js
doc.run('Raise Wall', () => {
  doc.setEl(wallId, { height: 4200 });   // patch: only the fields given
});
```

`doc.add(coll, record)`, `doc.patch(coll, id, fields)` and `doc.remove(coll, id)` are the three
writes; `addEl`, `setEl` and `delEl` are the same for elements. A field set to `undefined` is
removed. Records are never changed in place: a patch makes a new record. `doc.put(coll, record)`
writes a record whole and as it is given, in place of the one with its id or as a new one: it is
for putting back a record that was (a version restored), and nothing is added to the record as it
is to an element a person makes.

A transaction run inside another is part of it: one undo step, sent as one change set. If the inner
one fails (its function throws) or is rolled back, what it did is taken back and only that; the
outer one goes on, and commits what it did before and after.

**Ids** are globally unique. `doc.newId(prefix)` gives the prefix, the whole client id, a tag for
this open document (the same person in two tabs is two sessions) and a counter that never wraps.

**Settings** are separate `meta` records, one per namespace: `project.units`, `project.defaults`,
`project.marks`, `project.settings`, and one per plugin (`massing.settings`, ...). A plugin keeps its
settings in its own record:

```js
doc.patchMeta('massing.settings', { north: 12 });   // makes the record if it is not there
doc.meta('massing.settings')?.north
```

`doc.settings` reads the built-in ones together as one object. A project saved with a single
settings record is taken apart when it is opened (file format version 2).

## Change sets

Every committed transaction is emitted as a change set (`doc.bus.on('commit', fn)`):

```js
{
  txId: 'ab12cd.t1k2m3xy9z.4',     // unique
  origin: 'ab12cd.t1k2m3xy9z',     // the open document that made it (client id . session)
  clientId: 'ab12cd',
  user: 'Asha',
  time: 1794634096383,
  name: 'Raise Wall',              // what people read in a history
  kind: 'edit',                    // 'edit' | 'undo' | 'redo'
  seq: 57,                         // the server's sequence number, once it has confirmed it
  ops: [
    { op: 'set', coll: 'elements', id: 'e…', field: 'height', value: 4200, prev: 3000 },
  ],
}
```

An operation writes one top-level field of one record (`src/kernel/changes.js`):

| op | fields | meaning |
|---|---|---|
| `add` | `coll, id, value` | a new record |
| `remove` | `coll, id, prev` | the record is removed; `prev` is the record it was |
| `set` | `coll, id, field, value, prev` | one field written; `prev` is its value before (absent when the field did not exist) |
| `unset` | `coll, id, field, prev` | one field removed |

A change set never carries bulky data: that goes to the blob store and the change set carries its
hash (see [Blobs](#blobs)).

## How edits merge

A server puts everybody's change sets in one order. Every copy of the project ends up as if the
change sets had been applied in that order.

- **The unit of merge is a top-level field of a record.** Objects and arrays inside a field are
  replaced as a whole.
- **Different fields of the same record: both survive.** One person changes a wall's height while
  another changes its type; the wall ends with both.
- **The same field: the later one in the server's order stands.**
- **Edit versus delete: delete wins.** A change to a record that is gone when the server places
  the change does nothing, and its author is told (`doc.bus.on('dropped', fn)` gives the name of
  their change, the record, and who deleted it).
- **Two people making the same record** (a settings record both needed, say): the first makes it,
  the second writes its fields onto it.
- **Undo and redo are change sets too.** Undo restores only the fields this user changed, and only
  where nobody has written since; what it skipped is reported in the `change` event
  (`skipped`, `skippedFields`). A record this user made is taken out again only if nobody else has
  changed it.
- There is no CRDT library. The model is the server's order and field-level last-writer-wins.

Locally an edit is applied at once. Until the server confirms it, the change set is *pending*;
change sets from others that arrive meanwhile were placed before it, so they are applied
underneath it and the pending ones are replayed on top. Whatever arrives during an open
transaction waits for the transaction to end. Records keep the order the server's sequence gives
them, so iterating a collection gives the same order on every copy.

## Sync

A sync provider carries change sets between a copy and the server (`src/kernel/sync.js`):

```js
connect(docId, { since }) -> Promise   // join; hand over, in order, everything sequenced after `since`
send(changeSet)                        // one of this copy's change sets, to be sequenced
onRemote(fn(changeSet))                // a sequenced change set (changeSet.seq) from anyone
onAck(fn(txId, seq))                   // one of this copy's change sets was sequenced
onReject(fn(txId, reason))             // one of this copy's change sets was refused
onState(fn(state))                     // 'offline' | 'connecting' | 'connected'
disconnect()
```

Each `on…` returns a function that stops the listening. A provider may deliver out of order, but
must keep one copy's own change sets in the order they were sent, and must sequence a change set
sent twice (same `txId`) only once.

`SyncClient` connects a document to a provider:

```js
import { SyncClient } from './src/kernel/sync.js';
const client = await new SyncClient(doc, provider, { docId }).start();
```

It sends what is committed, hands what arrives to the document strictly in sequence order, and
after a lost connection catches up from the last sequence number applied and sends again whatever
was never confirmed. When the server refuses a change set the document takes it back out, replays
what was done after it, and emits `rejected`.

The app ships with `NoopSyncProvider`: a document nobody else is editing.

## Storage

A document store keeps a project's snapshots and named versions (`src/kernel/store.js`). All calls
return Promises:

```js
load(docId, { afterSeq })            // -> { snapshot, seq, changes, ...info } | null
saveSnapshot(docId, snapshot, info)  // info: { seq, name, user, time, ... } -> version
listVersions(docId)                  // -> [{ id, name, user, time, seq, size }], newest first
loadVersion(docId, versionId)        // -> { snapshot, seq, ...info } | null
deleteVersion(docId, versionId)
appendChanges(docId, changeSets)     // change sets made after the latest snapshot
```

`saveSnapshot` with a `name` keeps the snapshot as a named version; without one it replaces the
latest snapshot. `load` returns the latest snapshot and the change sets sequenced after it.

`LocalDocumentStore` keeps everything in a key-value store: the browser's IndexedDB in the app
(`app.store`; the autosave is its latest snapshot), a Map in tests. A store on a server offers the
same calls.

## Presence

Presence says what each person is doing right now (`src/kernel/presence.js`): the view they have in
front, their selection, where their pointer is in that view, their tool, and the view they are
editing. It is never written to the document, saved or undone.

```js
app.presence.set({ view, selection, cursor: { view, x, y }, tool, editing });
app.presence.peers            // Map: id -> { user, colour, view, selection, cursor, tool, editing }
app.presence.inView(viewId)   // everyone else looking at this view
app.presence.selectedBy(id)   // who else has this element selected
```

A presence provider carries it:

```js
send(state)                    // this person's state (null: gone)
onPeer(fn(id, state | null))   // someone else's state changed (null: they left)
close()
```

Plan and section views draw other people's selections in their colour and their pointers
with their names whenever a provider supplies them. The app ships with `NoopPresenceProvider`.

## Permissions

Two hooks, both allowing everything until something is registered:

```js
// refuse a whole change set, before it is committed here and before one from someone else is applied
const off = doc.validators.register((changeSet, user, { doc, remote }) => {
  if (touchesLockedSheet(changeSet)) return 'Sheet A-101 is locked';
});

// say what may be edited, so the interface can show it before anyone tries
doc.editRules.register((coll, id, field, user, doc, draft) => {
  // id: the record, or null for a record about to be made (then `draft` is e.g. { cat: 'wall' })
  if (coll === 'elements' && (id ? doc.el(id) : draft)?.cat === 'column') return 'Columns belong to the structural team';
});
doc.permissionsChanged();   // when the answers change
```

`doc.canEdit(coll, id, field?, user?)`, `doc.whyNotEdit(...)` and `doc.canCreate(coll, draft)` ask
the edit rules. Properties makes a field read-only when it may not be edited, a tool that makes a
class of element the user may not edit does not start, and its command is switched off with the
reason as its tooltip (`src/kernel/permissions.js`). A transaction a validator refuses is taken
back completely and `refused` is emitted with the reason.

Borrowing an element, edit rights per discipline, locked views and read-only reviewers are all
rules of this kind.

These checks run in each person's copy of the app, so they are advice to an honest client, not
security: someone can change their own copy, or send change sets without it, and a validator there
never runs. A server that keeps a project must enforce the same rules itself on every change set it
receives, before it gives it a place in the order, and refuse what breaks them. Each copy also treats
what arrives as data: a change set that names a collection the project does not have is refused
whole (`tests/collab_merge.mjs`).

The `user` a validator is given is the change set's own `user`: for one from someone else, whatever
their copy put there. Only a server knows who sent a change set, so it must set `user` itself, from
the identity of the connection the change set came on, before it sequences it, and never keep the
one the change set arrived with. Presence is the same: a peer's name and colour are what that peer's
copy says they are. They label pointers and selections on screen; nothing may decide who someone is,
or what they may do, from them.

Commands can also be hidden or switched off directly, by anything:
`const undo = app.commands.setState(id, { hidden, disabled, reason })`.

## Blobs

Bulky or binary data (the contents of a linked drawing, imported geometry, object files, images
placed in views) is kept in a blob store under the SHA-256 of its content (`src/kernel/blobs.js`). The
document holds one small record per blob in `assets`, and other records refer to it by hash:

```js
doc.run('Link Drawing', () => {
  const hash = doc.addAsset(text, { name: 'site.dxf', type: 'dxf' });
  doc.addEl({ cat: 'cadLink', asset: hash, ... });
});
doc.asset(hash)               // the data, when it is here
await doc.blobs.load(hash)    // the data, fetched if it is kept somewhere else
```

A blob store offers `put(data) -> hash`, `has`, `get`, `load` (async), `delete` and `entries`.
`MemoryBlobStore` keeps blobs in the page, and a saved project carries its blobs with it.

## History

Every change set carries who made it, when, its id, a name people can read and, once confirmed,
its sequence number. `ChangeLog` (`src/kernel/changelog.js`, `app.changelog`) keeps those headers
with the records each one touched:

```js
app.changelog.recent(50)                  // newest first: { txId, user, time, name, kind, seq, remote, targets }
app.changelog.whoChanged('elements', id)  // the last change set that touched a record
```

Named versions are snapshots in the document store (`saveSnapshot` with a name, who and when kept
with it). A store that a server keeps can offer them to everyone working on a project; restoring
one is then best made one change set that puts back, adds or takes out the records that differ, so
that it is undone as a whole, relayed like any other and recorded in the change log.

## The plugin contract

Every plugin follows these rules. They are what makes a plugin work when several people edit at
once, and the tests check them.

**1. All persistent state lives in document records.** No model data in module-level variables,
`localStorage` or closures. Settings are records in the plugin's own `meta` namespace.

```js
// wrong: lost on reload, invisible to everyone else
let projectNorth = 12;
// right
doc.patchMeta('massing.settings', { north: 12 });
```

**2. All writes go through transactions.** Never change a record you were handed. In tests (and
with `?strict` in the address) records are frozen, so this throws where it happens.

```js
// wrong
doc.el(id).height = 4200;
view.cam = camera;
// right
doc.run('Raise Wall', () => doc.setEl(id, { height: 4200 }));
```

**3. Derived data is never stored or synced.** Geometry, solids, plan graphics, fittings, trims,
analysis results and the computed values of schedules are worked out locally from the records.

**4. Regeneration and display are deterministic and free of side effects.** The same records give
the same result on every copy: no `Math.random`, no `Date.now`, no dependence on the order things
arrived in. Randomness with a seed is fine inside a user's action, with the seed stored beside
what it produced.

**5. Never write in response to a change.** A `change` listener may only invalidate and recompute
derived data. A follow-on edit (deleting what is hosted with its host, renumbering, updating
instances) belongs inside the transaction of the user who caused it, so it is applied once and
synced, not repeated on every copy.

```js
// wrong: runs on every copy, for every remote change, and each makes a new change set
doc.bus.on('change', (e) => { for (const c of e.changes) if (!c.after) removeHosted(c.id); });
// right: part of the delete itself
ops.onDelete('wall', (wall, doc) => { for (const d of hostedOn(wall.id)) doc.delEl(d.id); });
```

**6. Tolerate what a concurrent edit can break.** A reference by id may point at a record someone
just deleted: a door whose wall is gone, a viewport whose view is gone, a tag whose host is gone.
Never crash and never delete silently. Draw nothing, or a warning marker, and report it through
`integrity.check()`, which lists dangling references for the user to resolve. The core checks
every element's host, type, storeys and view, and the fields a class names in its definition
(`refs: ['target']`: the view a viewport shows, the element a tag points at); a plugin adds what only it knows how to find with
`integrity.register`.

**7. Allow duplicate names and numbers.** Two people can make "Storey 3" or view "A-101" at the
same moment. Never rename in response to a remote change; flag duplicates as warnings.

**8. Things people edit independently are separate records.** Each annotation, tag and dimension,
and each view placed on another view, is its own record, not an entry in an array on another
record: an array is one field, and two people editing it would overwrite each other.

```js
// wrong: two people placing views on one sheet, and one placement is lost
doc.patch('views', sheetId, { viewports: [...sheet.viewports, vp] });
// right
doc.addEl({ cat: 'viewport', viewId: sheetId, target: viewId, x, y });   // an element of the sheet
```

**9. Shared view definitions and per-user view state are different things.** View range,
visibility and graphics, crop, scale, sheet layout and schedule definitions are records. The
camera while orbiting, zoom and pan, temporary hide and isolate, the active view, open tabs and
the selection belong to one person and never go in the document.

**10. Version your schema.** A plugin declares `schemaVersion` and provides `migrate(json, from)`.
A saved project records which plugins wrote it and at which version (`meta.plugins`). Opening an
older project runs the migration before the project is loaded. Where a project's records are
newer than the plugin that is loaded, they are read-only: `doc.canEdit` says no and gives the
reason, a change set that touches them is refused, and what others change in them is still
applied. Saving such a project keeps the version its records are at.

**11. User operations are actions** (see `docs/ACTIONS.md`), so the same operation can be
validated or run somewhere else later.

**12. An element's host is in `hostId`.** One id, or a list where an element has several hosts.
Every class uses the same field, so the core can carry hosted elements with their host and
report a host that is gone without knowing the class. A reference that is not a host (a pipe
between two structures, the view a marker opens) keeps a name of its own and is declared in
the class's `refs`.

## Testing

`tests/collab/` holds a harness that is not part of any edition: `FakeServer` orders change sets,
`LoopbackProvider` reaches it through a simulated network with latency, reordering and lost
connections, and `openRoom(n, project)` opens n copies of a project on it.

```
node tests/collab_interface.mjs     # the plugin contract with the views and panels open, in Chromium (Playwright)
node tests/collab_merge.mjs         # how concurrent edits merge, field by field
node tests/kernel_services.mjs      # presence, the document store, the change log, ordering
node tools/run-tests.mjs            # every test
```
