// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// What the core checks in every project: references that point at nothing.
//
// When several people edit at once, one can delete what another's element points at (the wall
// under a door, the view of a viewport, the element under a tag). Nothing crashes on that and
// nothing is deleted behind anyone's back: integrity.check(doc) lists what is left pointing at
// nothing, so it can be shown and put right. Plugins add their own checks with integrity.register.
//
// An element's host is in `hostId` (one id, or several). A class says in its definition which of
// its other fields point at elements or views: `refs: ['target']`.
import { integrity, categories } from '../kernel/api.js';
                                               
                                                                  

/** A reference that points at nothing: the record and field that hold it, what it names, and what to say of it. */
                           
                   
             
             
                
              
                  
 

const list = (v         )            => (Array.isArray(v) ? v : v == null || v === '' ? [] : [v]);
const LEVELS = ['levelId', 'baseLevel', 'topLevel', 'upperLevel'];
const nameOf = (_doc     , rec     )         => {
  const one = categories.get(rec.cat          )?.one || (rec.kind ? `${rec.kind} view` : 'Record');
  const tag = rec.mark || rec.number || rec.name;
  return tag ? `${one} ${tag}` : `${one} ${rec.id}`;
};

/** Every reference in the project that points at something that is not there: [{ kind: 'dangling', coll, id, field, ref, message }]. */
export function danglingReferences(doc     )             {
  const out             = [];
  const miss = (coll      , rec     , field        , ref        , what        ) => out.push({ kind: 'dangling', coll, id: rec.id, field, ref, message: `${nameOf(doc, rec)} points at ${what} that is no longer in the project.` });
  for (const el of doc.elements()) {
    for (const ref of list(el.hostId)) if (typeof ref !== 'string' || !doc.el(ref)) miss('elements', el, 'hostId', String(ref), 'a host');
    for (const f of categories.get(el.cat)?.refs || []) for (const ref of list(el[f])) if (typeof ref === 'string' && !doc.el(ref) && !doc.view(ref)) miss('elements', el, f, ref, 'something');
    if (el.typeId && !doc.type(el.typeId)) miss('elements', el, 'typeId', el.typeId, 'a type');
    for (const f of LEVELS) if (typeof el[f] === 'string' && el[f] && !doc.level(el[f])) miss('elements', el, f, el[f], 'a storey');
    if (el.viewId && !doc.view(el.viewId)) miss('elements', el, 'viewId', el.viewId, 'a view');
  }
  for (const v of doc.c.views.values()) {
    if (typeof v.levelId === 'string' && v.levelId && !doc.level(v.levelId)) miss('views', v, 'levelId', v.levelId, 'a storey');
  }
  return out;
}

integrity.register(danglingReferences                                  );
