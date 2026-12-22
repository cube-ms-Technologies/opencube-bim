// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// The two shapes every contribution point is made of. Whatever is registered comes with a function
// that takes it back out again, so a plugin can be unloaded cleanly.
                                                      
import { entryIn } from '../core/lists.js';

/** A point with one value per key (keyed): what is registered under each key, and who hears of changes. */
                           
                                                
                        
                                                                         
                                            
                                                                 
                                                     
                            
                   
                
                           
                        
                                                   
                                                     
 

/** A point of any number of values, in the order they were added (listed). */
                            
                          
                        
                          
             
                        
                                                
                                          
 

/** A point of several values per key, in the order they were added (grouped). */
                             
                          
                        
                                       
                                                                        
                       
                   
                        
                                                                   
                                                     
 

/** One value per key: register(key, value) -> disposer; get, has, keys, values, entries, size. */
export function keyed   (name        )           {
  const map                 = new Map();
  const listeners                             = new Set();
  const changed = (key        ) => { for (const fn of [...listeners]) fn(key); };
  return {
    name,
    register(key, value) {
      if (key === undefined || key === null || key === '') throw new TypeError(`${name}.register: a key is needed`);
      if (map.has(key)) throw new Error(`${name}: '${key}' is already registered`);
      map.set(key, value);
      changed(key);
      return () => { if (map.get(key) === value) { map.delete(key); changed(key); } };
    },
    get: (key) => map.get(key          ),
    has: (key) => map.has(key),
    keys: () => [...map.keys()],
    values: () => [...map.values()],
    entries: () => [...map.entries()],
    get size() { return map.size; },
    /** Hear of every key registered or taken out: onChange(fn(key)) -> disposer. */
    onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  };
}

/** Any number of values, in the order they were added: add(value) -> disposer; all(), size. */
export function listed   (name        )            {
  const list      = [];
  const listeners                  = new Set();
  const changed = () => { for (const fn of [...listeners]) fn(); };
  return {
    name,
    add(value) {
      list.push(value);
      changed();
      return () => { const i = list.indexOf(value); if (i >= 0) { list.splice(i, 1); changed(); } };
    },
    all: () => [...list],
    get size() { return list.length; },
    onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  };
}

/** Several values per key, in the order they were added: add(key, value) -> disposer; of(key). */
export function grouped   (name        )             {
  const map                   = new Map();
  const listeners                             = new Set();
  const changed = (key        ) => { for (const fn of [...listeners]) fn(key); };
  return {
    name,
    add(key, value) {
      entryIn(map, key, () => []).push(value);
      changed(key);
      return () => { const l = map.get(key); const i = l ? l.indexOf(value) : -1; if (l && i >= 0) { l.splice(i, 1); if (!l.length) map.delete(key); changed(key); } };
    },
    of: (key) => [...(map.get(key) || [])],
    keys: () => [...map.keys()],
    get size() { return map.size; },
    onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  };
}

/**
 * Keep a plain object in step with a keyed registry: target[key] = pick(value, key) for every key
 * where pick gives something. For code that looks things up in a table by key.
 */
                                                                                        
                                                                                                                                                      
export function mirror(reg                , target                          = {}, pick                                           = (v) => v) {
  const set = (key        ) => {
    const v = reg.has(key) ? pick(reg.get(key), key) : undefined;
    if (v === undefined) delete target[key]; else target[key] = v;
  };
  for (const key of reg.keys()) set(key);
  reg.onChange(set);
  return target;
}
