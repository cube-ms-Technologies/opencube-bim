// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Actions: every meaningful operation of the app as a named function with a described input and
// a plain result, independent of the interface. Commands, scripts, tests and automation all run
// the same actions.
//
//   actions.register('steel.exportNC1', {
//     title: 'Export DSTV NC1',
//     description: 'One NC1 file per steel member.',        // optional
//     input: { type: 'object', properties: { ids: { type: 'array', items: { type: 'string' } } } },
//     run: async (input, ctx) => ({ files: [...] }),         // ctx: { doc, regen, app, ... }
//     example: (ctx) => ({ ids: [] }),                       // an input it runs with (tests run each action with it; may be async)
//   });
//   await actions.run('steel.exportNC1', { ids })           // -> the result
//   actions.list()                                          // -> [{ id, title, description, plugin, input }]
//   actions.guards.register((id, input, ctx) => 'reason' | undefined)
//   app.bus 'actionRefused' { id, input, reason }           // a guard refused an action that was run
//
// Ids are namespaced by plugin (io.exportIFC, schedules.new, massing.setSettings). `input` is a
// JSON Schema checked before the action runs. A guard sees every action about to run and may refuse
// it with a reason. why() asks the guards too but runs nothing, so a guard should only answer; what
// follows a refusal (telling the user more) listens for 'actionRefused'.
import { registry } from './registry.js';
import { app } from '../ctx.js';
import type { ActionContext, ActionDef, ActionGuard, ActionInfo, JsonSchema } from '../plugin-api/declared.js';

/** An action as the registry keeps it: its definition with its description, plugin and input filled in. */
export interface RegisteredAction {
  id: string;
  title: string;
  description: string;
  plugin: string;
  input: JsonSchema;
  output: JsonSchema | null;
  run: ActionDef['run'];
  example: ActionDef['example'] | null;
}

export class ActionError extends Error {
  declare action: string;
  /** 'unknown' (no such action), 'input' (its input is not what its schema says) or 'refused' (a guard refused it). */
  declare code: string;
  declare name: string;
  constructor(message: string, code: string, id: string) { super(message); this.name = 'ActionError'; this.code = code; this.action = id; }
}

const A: Map<string, RegisteredAction> = new Map();
const guards = registry<ActionGuard>();
let baseContext: () => { app: typeof app; doc: ActionContext['doc']; regen: ActionContext['regen'] } = () => ({ app, doc: app.doc, regen: app.regen });

const typeOf = (v: unknown) => (v === null ? 'null' : Array.isArray(v) ? 'array' : Number.isInteger(v) ? 'integer' : typeof v);
// A number in an input is a finite one, wherever it is (NaN and Infinity cannot be saved: a record holding
// one comes back as null, and plain JSON reads 1e999 as Infinity)
function nonFinite(value: unknown, at: string): string | null {
  if (typeof value === 'number') return Number.isFinite(value) ? null : `${at} must be a finite number`;
  if (Array.isArray(value)) { for (let i = 0; i < value.length; i++) { const p = nonFinite(value[i], `${at}[${i}]`); if (p) return p; } return null; }
  if (value && typeof value === 'object') { for (const [k, v] of Object.entries(value)) { const p = nonFinite(v, `${at}.${k}`); if (p) return p; } }
  return null;
}

/** Checks `value` against a JSON Schema (the part of it actions use), and that every number in it is finite. Returns the first problem, or null. */
export function checkSchema(schema: JsonSchema | boolean | null | undefined, value: unknown, at = 'input'): string | null {
  if (at === 'input') { const p = nonFinite(value, at); if (p) return p; }
  if (!schema || schema === true) return null;
  if (schema.enum && !schema.enum.some((e) => JSON.stringify(e) === JSON.stringify(value))) return `${at} must be one of ${schema.enum.map((e) => JSON.stringify(e)).join(', ')}`;
  if (schema.type) {
    const types = Array.isArray(schema.type) ? schema.type : [schema.type];
    const t = typeOf(value);
    if (!types.includes(t) && !(t === 'integer' && types.includes('number'))) return `${at} must be ${types.join(' or ')}, not ${t}`;
  }
  if (typeof value === 'string') {
    if (schema.minLength !== undefined && value.length < schema.minLength) return `${at} needs at least ${schema.minLength} character(s)`;
    if (schema.maxLength !== undefined && value.length > schema.maxLength) return `${at} can have at most ${schema.maxLength} characters`;
  }
  if (typeof value === 'number') {
    if (schema.minimum !== undefined && value < schema.minimum) return `${at} must be at least ${schema.minimum}`;
    if (schema.maximum !== undefined && value > schema.maximum) return `${at} must be at most ${schema.maximum}`;
  }
  if (Array.isArray(value)) {
    if (schema.minItems !== undefined && value.length < schema.minItems) return `${at} needs at least ${schema.minItems} items`;
    if (schema.items) for (let i = 0; i < value.length; i++) { const p = checkSchema(schema.items, value[i], `${at}[${i}]`); if (p) return p; }
  } else if (value && typeof value === 'object') {
    const fields = value as Record<string, unknown>;
    for (const k of schema.required || []) if (fields[k] === undefined) return `${at}.${k} is required`;
    for (const [k, s] of Object.entries(schema.properties || {})) if (fields[k] !== undefined) { const p = checkSchema(s, fields[k], `${at}.${k}`); if (p) return p; }
    if (schema.additionalProperties === false) for (const k of Object.keys(value)) if (!(k in (schema.properties || {}))) return `${at}.${k} is not an input of this action`;
  }
  return null;
}

export const actions = {
  /** Register an action. Returns a function that takes it back out. */
  register(id: string, def: ActionDef & { plugin?: string }) {
    if (typeof id !== 'string' || !/^[a-z][a-zA-Z0-9]*(\.[a-zA-Z][a-zA-Z0-9]*)+$/.test(id)) throw new TypeError(`actions.register: '${id}' is not an action id (plugin.name, e.g. steel.exportNC1)`);
    if (A.has(id)) throw new Error(`actions: '${id}' is already registered`);
    if (!def || typeof def.run !== 'function') throw new TypeError(`actions.register('${id}'): run(input, ctx) is needed`);
    if (!def.title) throw new TypeError(`actions.register('${id}'): a title is needed`);
    const entry: RegisteredAction = { id, title: def.title, description: def.description || '', plugin: def.plugin || id.split('.')[0], input: def.input || { type: 'object', properties: {} }, output: def.output || null, run: def.run, example: def.example || null };
    A.set(id, entry);
    return () => { if (A.get(id) === entry) A.delete(id); };
  },
  has: (id: string) => A.has(id),
  get: (id: string) => A.get(id) || null,
  /** Every action: [{ id, title, description, plugin, input }], by id. */
  list(): ActionInfo[] {
    return [...A.values()].sort((a, b) => a.id.localeCompare(b.id)).map(({ id, title, description, plugin, input, output }) => ({ id, title, description, plugin, input, ...(output ? { output } : {}) }));
  },
  /** Why this action cannot run with this input right now (unknown, bad input, or refused by a guard), or null. */
  why(id: string, input: unknown = {}, ctx: Partial<ActionContext> = {}) {
    const a = A.get(id);
    if (!a) return `There is no action '${id}'`;
    return checkSchema(a.input, input) || guards.firstReason(id, input, { ...baseContext(), ...ctx } as ActionContext);
  },
  /** Run an action. Rejects with an ActionError (code: 'unknown' | 'input' | 'refused') when it cannot run. */
  // biome-ignore lint/suspicious/noExplicitAny: an action's result is what its output schema says; the caller names the action it runs
  async run(id: string, input: unknown = {}, ctx: Partial<ActionContext> = {}): Promise<any> {
    const a = A.get(id);
    if (!a) throw new ActionError(`There is no action '${id}'`, 'unknown', id);
    const bad = checkSchema(a.input, input);
    if (bad) throw new ActionError(`${id}: ${bad}`, 'input', id);
    const full = { ...baseContext(), ...ctx } as ActionContext;
    const refused = guards.firstReason(id, input, full);
    if (refused) { app.bus?.emit('actionRefused', { id, input, reason: refused }); throw new ActionError(refused, 'refused', id); }
    return a.run(input, full);
  },
  /** guards.register(fn(actionId, input, ctx) => reason | undefined): any plugin may refuse an action. */
  guards,
  /** What every action's ctx starts from: the app's { app, doc, regen } unless this says otherwise (tests may). */
  setContext(fn: typeof baseContext) { baseContext = fn; },
};
