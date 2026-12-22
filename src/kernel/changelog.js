// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Change log: who changed what, and when.
//
// Every change set a document commits or receives carries its author, the time, a name people
// can read, its id and, once the server has confirmed it, its sequence number. The log keeps
// those headers with the records each one touched, so "who changed this element last?" and a
// list of recent activity can be answered without keeping the changes themselves.
import { targetsOf } from './changes.js';
                                              
                                           

/** A change set as the log keeps it: its header, whether it came from someone else, and the records it touched ('coll/id'). */
                           
               
               
                   
                 
               
               
                           
                                                               
                     
                  
                    
 

export class ChangeLog {
                                      
                   
                              
                                      
                      
                                  
  constructor(doc     , { max = 2000 }                   = {}) {
    this.doc = doc;
    this.max = max;
    this.entries = [];        // oldest first
    this.byTx = new Map();
    this.last = new Map();    // 'coll/id' -> entry
    this.offs = [
      doc.bus.on('commit', (set           ) => this.add(set, false)),
      doc.bus.on('remote', (set           ) => this.add(set, true)),
      doc.bus.on('ack', ({ txId, seq }                               ) => { const e = this.byTx.get(txId); if (e) e.seq = seq; }),
      doc.bus.on('rejected', ({ txId }                  ) => this.drop(txId)),
    ];
  }

  add(set           , remote         ) {
    const entry           = {
      txId: set.txId, user: set.user, clientId: set.clientId, origin: set.origin, time: set.time, name: set.name, kind: set.kind,
      seq: set.seq ?? null, remote, targets: targetsOf(set),
    };
    this.entries.push(entry);
    this.byTx.set(entry.txId, entry);
    for (const t of entry.targets) this.last.set(t, entry);
    while (this.entries.length > this.max) { const e = this.entries.shift(); if (e) this.byTx.delete(e.txId); }
    return entry;
  }

  drop(txId        ) {
    const e = this.byTx.get(txId);
    if (!e) return;
    this.byTx.delete(txId);
    this.entries.splice(this.entries.indexOf(e), 1);
    for (const t of e.targets) if (this.last.get(t) === e) this.last.delete(t);
  }

  /** The newest change sets, newest first: [{ txId, user, time, name, kind, seq, remote, targets }]. */
  recent(n = 50) { return this.entries.slice(-n).reverse(); }

  /** The last change set that touched this record ({ user, time, name, ... }), or null. */
  whoChanged(coll        , id        ) { return this.last.get(`${coll}/${id}`) || null; }

  dispose() { for (const off of this.offs.splice(0)) off(); }
}
