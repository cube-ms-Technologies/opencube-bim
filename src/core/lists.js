// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Lists kept by key: listOf(lists, key) is the list under key, started where there is none yet,
// so that a list is made where its first item comes (listOf(byLevel, levelId).push(id)).

/** The list under key in lists, started (empty) when there is none yet. */
export function listOf                          (lists                    , key   )      {
  let list = lists[key];
  if (!list) {
    list = [];
    lists[key] = list;
  }
  return list;
}

/** The value under key in map, made by make() and kept there when there is none yet (entryIn(byHost, id, () => []).push(e)). */
export function entryIn      (map           , key   , make         )    {
  let value = map.get(key);
  if (value === undefined) {
    value = make();
    map.set(key, value);
  }
  return value;
}
