// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Presence: what each person is doing right now, kept apart from the document.
//
// It says which view someone has in front, what they have selected, where their pointer is in
// that view, the tool they are using and the sheet or view they are editing. None of it is ever
// written to the document, saved or undone: it lives only while people are connected.
//
// A presence provider carries it between people; anything with these calls:
//
//   send(state)                    this person's state (null: gone)
//   onPeer(fn(id, state | null))   someone else's state changed (null: they left)
//   close()
//
// The app ships with NoopPresenceProvider: nobody else is there. Views draw other people's
// selections and pointers from `presence.peers` whenever a provider supplies them.
import { Emitter } from '../core/events.js';

/** One person's state: their name and colour, the view in front, the selection, the pointer in that view, the tool, the sheet or view they edit. */
                                
               
                 
                      
                      
                                                        
                      
                         
 
/** Someone else's state, as a provider hands it over (their colour picked here when it says none). */
                                                                    
/** What carries presence between people (the calls this file's header lists). */
                                   
                                          
                                          
                                                                                                 
                                                                                     
                 
 
/** What a Presence tells its listeners: 'peers' when someone else's state changed (id null: all of them), 'local' when this person's did. */
                                 
                                                                     
                       
 

export class NoopPresenceProvider                             {
  send() {}
  onPeer() { return () => {}; }
  close() {}
}

// One colour per person, told apart at a glance and the same on every screen (picked from the id).
const COLOURS = ['#e5484d', '#f76b15', '#ffb224', '#30a46c', '#12a594', '#0091ff', '#6e56cf', '#d6409f', '#978365', '#3e63dd'];
export function colourOf(id         ) {
  let h = 0;
  for (const ch of String(id)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return COLOURS[h % COLOURS.length];
}

export class Presence {
                                       
                                 
                               
                                        
                                        
                                     
  /** id: this open document (doc.origin); user: the person's name. */
  constructor({ id, user = '', provider = new NoopPresenceProvider() }                                                              = {}) {
    this.id = id;
    this.bus = new Emitter();
    this.peers = new Map(); // id -> { user, colour, view, selection, cursor, tool, editing }
    this.local = { user, colour: colourOf(id), view: null, selection: [], cursor: null, tool: null, editing: null };
    this.setProvider(provider);
  }

  setProvider(provider                  ) {
    this.off?.();
    this.provider?.close?.();
    this.provider = provider;
    this.peers.clear();
    this.off = provider.onPeer((id, state) => {
      if (id === this.id) return;
      if (state) this.peers.set(id, { colour: colourOf(id), ...state });
      else this.peers.delete(id);
      this.bus.emit('peers', { id, state });
    });
    provider.send(this.local);
    this.bus.emit('peers', { id: null, state: null });
  }

  /** Change part of this person's state: { view, selection, cursor: { view, x, y }, tool, editing }. */
  set(patch                        ) {
    let changed = false;
    for (const [k, v] of Object.entries(patch)) {
      if (JSON.stringify(this.local[k                       ]) === JSON.stringify(v)) continue;
      this.local = { ...this.local, [k]: v };
      changed = true;
    }
    if (changed) { this.provider.send(this.local); this.bus.emit('local', this.local); }
  }

  /** Everyone else looking at `viewId`: [{ id, user, colour, selection, cursor, tool }]. */
  inView(viewId        ) {
    const out                                 = [];
    for (const [id, s] of this.peers) if (s.view === viewId) out.push({ id, ...s });
    return out;
  }

  /** Who else has this element selected: [{ id, user, colour }]. */
  selectedBy(elId        ) {
    const out                                                             = [];
    for (const [id, s] of this.peers) if (s.selection?.includes(elId)) out.push({ id, user: s.user, colour: s.colour });
    return out;
  }

  on(fn                                          ) { const a = this.bus.on('peers', fn); return a; }

  close() {
    this.provider.send(null);
    this.off?.();
    this.provider.close?.();
  }
}
