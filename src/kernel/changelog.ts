// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Change log: who changed what, and when.
//
// Every change set a document commits or receives carries its author, the time, a name people
// can read, its id and, once the server has confirmed it, its sequence number. The log keeps
// those headers with the records each one touched, so "who changed this element last?" and a
// list of recent activity can be answered without keeping the changes themselves.
import { targetsOf } from './changes.js';
import type { ChangeSet } from './changes.js';
import type { Doc } from '../model/doc.js';

/** A change set as the log keeps it: its header, whether it came from someone else, and the records it touched ('coll/id'). */
export interface LogEntry {
  txId: string;
  user: string;
  clientId: string;
  origin: string;
  time: number;
  name: string;
  kind: string | undefined;
  /** Its sequence number, once the server has confirmed it. */
  seq: number | null;
  remote: boolean;
  targets: string[];
}

export class ChangeLog {
  declare byTx: Map<string, LogEntry>;
  declare doc: Doc;
  declare entries: LogEntry[];
  declare last: Map<string, LogEntry>;
  declare max: number;
  declare offs: (() => unknown)[];
  constructor(doc: Doc, { max = 2000 }: { max?: number } = {}) {
    this.doc = doc;
    this.max = max;
    this.entries = [];        // oldest first
    this.byTx = new Map();
    this.last = new Map();    // 'coll/id' -> entry
    this.offs = [
      doc.bus.on('commit', (set: ChangeSet) => this.add(set, false)),
      doc.bus.on('remote', (set: ChangeSet) => this.add(set, true)),
      doc.bus.on('ack', ({ txId, seq }: { txId: string; seq: number }) => { const e = this.byTx.get(txId); if (e) e.seq = seq; }),
      doc.bus.on('rejected', ({ txId }: { txId: string }) => this.drop(txId)),
    ];
  }

  add(set: ChangeSet, remote: boolean) {
    const entry: LogEntry = {
      txId: set.txId, user: set.user, clientId: set.clientId, origin: set.origin, time: set.time, name: set.name, kind: set.kind,
      seq: set.seq ?? null, remote, targets: targetsOf(set),
    };
    this.entries.push(entry);
    this.byTx.set(entry.txId, entry);
    for (const t of entry.targets) this.last.set(t, entry);
    while (this.entries.length > this.max) { const e = this.entries.shift(); if (e) this.byTx.delete(e.txId); }
    return entry;
  }

  drop(txId: string) {
    const e = this.byTx.get(txId);
    if (!e) return;
    this.byTx.delete(txId);
    this.entries.splice(this.entries.indexOf(e), 1);
    for (const t of e.targets) if (this.last.get(t) === e) this.last.delete(t);
  }

  /** The newest change sets, newest first: [{ txId, user, time, name, kind, seq, remote, targets }]. */
  recent(n = 50) { return this.entries.slice(-n).reverse(); }

  /** The last change set that touched this record ({ user, time, name, ... }), or null. */
  whoChanged(coll: string, id: string) { return this.last.get(`${coll}/${id}`) || null; }

  dispose() { for (const off of this.offs.splice(0)) off(); }
}
