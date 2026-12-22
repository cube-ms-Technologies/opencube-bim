// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

/**
 * Named events and their listeners: on(name, fn) returns a function that stops listening, emit(name,
 * payload) calls each listener with the payload. `Events` maps an event's name to its payload; an
 * Emitter that names none takes any event with any payload (the app's bus: whatever its sender passed).
 */
// biome-ignore lint/suspicious/noExplicitAny: the app's bus carries whatever its sender passed; typed emitters name their events
export class Emitter                                                  {
                                                                                
  constructor() { this.handlers = new Map(); }
  on                                 (name   , fn                              ) {
    let set = this.handlers.get(name);
    if (!set) { set = new Set(); this.handlers.set(name, set); }
    const listener = fn                              ; // (emit(name) passes it name's payload)
    set.add(listener);
    const own = set;
    return () => own.delete(listener);
  }
  emit                                 (name   , payload            ) {
    const set = this.handlers.get(name);
    if (!set) return;
    for (const fn of [...set]) {
      try { fn(payload); } catch (err) { console.error(`[${name}]`, err); }
    }
  }
}
