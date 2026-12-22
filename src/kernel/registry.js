// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// A list of registered functions. register() returns a disposer, so whoever registered can
// take its function back out again.

/** Registered functions of one kind (F): register(fn) returns a function that takes it out; iterate it for the functions. */
                                                                    
                              
                        
                                   
                                                                                                           
                                                     
 

export function registry                                                                         ()              {
  const list      = [];
  return {
    register(fn) {
      if (typeof fn !== 'function') throw new TypeError('register() takes a function');
      list.push(fn);
      return () => { const i = list.indexOf(fn); if (i >= 0) list.splice(i, 1); };
    },
    get size() { return list.length; },
    [Symbol.iterator]() { return [...list][Symbol.iterator](); },
    /** The first answer that is a reason (a non-empty string, or false): null when every function agrees. */
    firstReason(...args) {
      for (const fn of [...list]) {
        const r = fn(...args);
        if (r === false) return 'Not allowed';
        if (typeof r === 'string' && r) return r;
      }
      return null;
    },
  };
}
