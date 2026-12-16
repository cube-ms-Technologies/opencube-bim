// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Sync: keeping this document in step with other people's copies of it.
//
// A server puts everybody's change sets in one order and gives each a sequence number; every
// copy applies them in that order (src/model/doc.js: receive()). What carries the change sets is
// a sync provider, anything with these calls:
//
//   connect(docId, { since }) -> Promise   join the document; the provider then hands over, in
//                                          order, everything sequenced after `since`
//   send(changeSet)                        one of this copy's change sets, to be sequenced
//   onRemote(fn(changeSet))                a sequenced change set (changeSet.seq) from anyone;
//                                          this copy's own may come back this way too
//   onAck(fn(txId, seq))                   one of this copy's change sets was sequenced
//   onReject(fn(txId, reason))             one of this copy's change sets was refused
//   onState(fn(state))                     'offline' | 'connecting' | 'connected'
//   disconnect()
//
// Each on...() returns a function that stops the listening. A provider may deliver out of order
// (the client below puts things back in order by sequence number) but must keep one copy's own
// change sets in the order they were sent. A change set sent twice (after a lost connection) is
// sequenced once: providers name it by its txId.
//
// The app ships with NoopSyncProvider only: a document nobody else is editing.
import type { ChangeSet } from './changes.js';
import type { Doc } from '../model/doc.js';

/** Where a copy stands with its provider. */
export type SyncState = 'offline' | 'connecting' | 'connected';
/** A sequenced change set: one that has its place in the server's order. */
export type SequencedSet = ChangeSet & { seq: number };
/** What carries change sets between copies of a document (the calls this file's header lists). */
export interface SyncProvider {
  connect(docId: string, opts: { since: number }): Promise<unknown>;
  send(changeSet: ChangeSet): void;
  onRemote(fn: (changeSet: SequencedSet) => void): () => void;
  onAck(fn: (txId: string, seq: number) => void): () => void;
  onReject(fn: (txId: string, reason: string) => void): () => void;
  onState(fn: (state: SyncState) => void): () => void;
  disconnect(): void;
}
/** What the document receives from the server, in the server's order (src/model/doc.js, receive). */
export type SyncMessage =
  | { type: 'remote'; set: ChangeSet }
  | { type: 'ack'; txId: string; seq: number }
  | { type: 'reject'; txId: string; reason: string };

export class NoopSyncProvider implements SyncProvider {
  declare state: SyncState;
  constructor() { this.state = 'offline'; }
  async connect() { /* nobody to connect to */ }
  send() {}
  onRemote() { return () => {}; }
  onAck() { return () => {}; }
  onReject() { return () => {}; }
  onState() { return () => {}; }
  disconnect() {}
}

/** A change set as it goes to a provider: plain data, no live objects. */
export const wireSet = (set: ChangeSet): ChangeSet => ({
  txId: set.txId, origin: set.origin, clientId: set.clientId, user: set.user, time: set.time, name: set.name, kind: set.kind,
  ops: structuredClone(set.ops),
});

/**
 * Connects a document to a sync provider: sends what is committed here, applies what arrives in
 * sequence order, and after a lost connection catches up and sends again what was never confirmed.
 */
export class SyncClient {
  declare doc: Doc;
  declare docId: string;
  declare held: Map<number, SyncMessage>;
  declare next: number;
  declare offs: (() => unknown)[];
  declare provider: SyncProvider;
  declare state: SyncState;
  constructor(doc: Doc, provider: SyncProvider, { docId = 'doc' }: { docId?: string } = {}) {
    this.doc = doc;
    this.provider = provider;
    this.docId = docId;
    this.next = doc.seq + 1;   // the sequence number expected next
    this.held = new Map();     // arrived early: seq -> message
    this.state = 'offline';
    this.offs = [];
  }

  async start() {
    const { doc, provider } = this;
    doc.tracking = true;
    this.offs.push(
      doc.bus.on('commit', (set: ChangeSet) => { if (this.state === 'connected') provider.send(wireSet(set)); }),
      provider.onRemote((set) => this.deliver(set.seq, set.origin === doc.origin ? { type: 'ack', txId: set.txId, seq: set.seq } : { type: 'remote', set })),
      provider.onAck((txId, seq) => this.deliver(seq, { type: 'ack', txId, seq })),
      provider.onReject((txId, reason) => doc.receive({ type: 'reject', txId, reason })),
      provider.onState((state) => { this.state = state; doc.bus.emit('sync', { state }); }),
    );
    await this.connect();
    return this;
  }

  /** Join (or join again): catch up from the last sequence number applied, then send what is still unconfirmed. */
  async connect() {
    this.held.clear();
    await this.provider.connect(this.docId, { since: this.next - 1 });
    this.state = 'connected';
    for (const p of [...this.doc.pending]) this.provider.send(wireSet(p.set));
  }

  disconnect() {
    this.provider.disconnect();
    this.state = 'offline';
  }

  stop() {
    this.disconnect();
    for (const off of this.offs.splice(0)) off();
    this.doc.tracking = false;
  }

  // Hands messages to the document strictly in sequence order, whatever order they arrive in.
  deliver(seq: number, msg: SyncMessage) {
    if (!(seq >= this.next)) return; // seen already (sent again after a reconnect)
    this.held.set(seq, msg);
    for (let m = this.held.get(this.next); m !== undefined; m = this.held.get(this.next)) {
      this.held.delete(this.next);
      this.next++;
      this.doc.receive(m);
    }
  }
}
