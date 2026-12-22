// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 CDBE Technologies Private Limited

// Safe formula language for family parameters and geometry fields (no eval / Function).
//
//   numbers with optional units: 600, 0.6 m, 60cm, 2' , 6"   (lengths evaluate to millimetres)
//   + - * / ^  ( )  comparisons < > <= >= = == <> !=   and / or / not (keywords or functions)
//   if(c, a, b)  min  max  abs  sqrt  round  roundup  rounddown  sin cos tan asin acos atan (degrees)
//   exp ln log  pi   true false   "text" literals for text-parameter comparisons
//   parameter names: plain identifiers (Width), multi-word names as written ([Frame Width] or Frame Width)

/** What a formula works out to: a number (lengths in millimetres), a text, or a yes / no. */
                                              
/** A piece of a formula: a number, a name, a "text" or an operator. */
                                                                             
/** What every node of a parsed formula may carry (each kind of node says which it has). */
                                                                  
/** A parsed formula: a number, a text, a minus, a parameter, if(), a function or an operator. */
              
                                         
                                         
                                          
                                            
                                              
                                                           
                                                                   

const UNIT                         = { mm: 1, cm: 10, m: 1000, in: 25.4, ft: 304.8, "'": 304.8, '"': 25.4 };
// (evaluate() gives and, or and not the values as they are, and the others numbers)
const FUNCS                                                       = {
  min: (...a) => Math.min(...a), max: (...a) => Math.max(...a), abs: Math.abs, sqrt: Math.sqrt,
  round: (x) => Math.round(x), roundup: (x) => Math.ceil(x), rounddown: (x) => Math.floor(x),
  sin: (d) => Math.sin((d * Math.PI) / 180), cos: (d) => Math.cos((d * Math.PI) / 180), tan: (d) => Math.tan((d * Math.PI) / 180),
  asin: (x) => (Math.asin(x) * 180) / Math.PI, acos: (x) => (Math.acos(x) * 180) / Math.PI, atan: (x) => (Math.atan(x) * 180) / Math.PI,
  exp: Math.exp, ln: Math.log, log: Math.log10,
  and: (...a         ) => a.every(truthy), or: (...a         ) => a.some(truthy), not: (a       ) => !truthy(a),
};

export const truthy = (v       ) => (typeof v === 'string' ? v.length > 0 : !!v);

export class ExprError extends Error {}

const isIdStart = (c        ) => /[A-Za-z_À-￿]/.test(c);
const isIdChar = (c        ) => /[A-Za-z0-9_À-￿]/.test(c);

function tokenize(src        , names                   )          {
  const toks          = [];
  let i = 0;
  const sorted = [...names].sort((a, b) => b.length - a.length);
  while (i < src.length) {
    const c = src[i];
    if (c === ' ' || c === '\t' || c === '\n') { i++; continue; }
    if (/[0-9.]/.test(c)) {
      const m = /^(\d+\.?\d*|\.\d+)(e[-+]?\d+)?/i.exec(src.slice(i));
      if (!m) throw new ExprError(`Bad number at ${i + 1}`);
      i += m[0].length;
      let v = parseFloat(m[0]);
      // optional unit right after the number
      const rest = src.slice(i);
      const um = /^\s*(mm|cm|m|in|ft)(?![A-Za-z0-9_])/.exec(rest) || /^\s*(['"])/.exec(rest);
      if (um) { v *= UNIT[um[1]]; i += um[0].length; }
      toks.push({ t: 'num', v });
      continue;
    }
    if (c === '[') {
      const j = src.indexOf(']', i);
      if (j < 0) throw new ExprError('Missing ]');
      toks.push({ t: 'id', v: src.slice(i + 1, j).trim() });
      i = j + 1;
      continue;
    }
    if (c === '"') {
      const j = src.indexOf('"', i + 1);
      if (j < 0) throw new ExprError('Missing closing "');
      toks.push({ t: 'str', v: src.slice(i + 1, j) });
      i = j + 1;
      continue;
    }
    if (isIdStart(c)) {
      // longest parameter name (may contain spaces) that matches here
      const hit = sorted.find((n) => src.startsWith(n, i) && !isIdChar(src[i + n.length] || ''));
      if (hit) { toks.push({ t: 'id', v: hit }); i += hit.length; continue; }
      let j = i;
      while (j < src.length && isIdChar(src[j])) j++;
      toks.push({ t: 'id', v: src.slice(i, j) });
      i = j;
      continue;
    }
    const two = src.slice(i, i + 2);
    if (['<=', '>=', '==', '<>', '!='].includes(two)) { toks.push({ t: 'op', v: two }); i += 2; continue; }
    if ('+-*/^(),<>='.includes(c)) { toks.push({ t: 'op', v: c }); i++; continue; }
    throw new ExprError(`Unexpected "${c}"`);
  }
  return toks;
}

// Recursive-descent parser to a small AST.
function parse(toks         )          {
  let i = 0;
  const peek = () => toks[i];
  const isOp = (v        ) => peek() && peek().t === 'op' && peek().v === v;
  const isKw = (v        ) => peek() && peek().t === 'id' && (peek().v          ).toLowerCase() === v;
  const expect = (v        ) => { if (!isOp(v)) throw new ExprError(`Expected "${v}"`); i++; };
  function primary()          {
    const tk = peek();
    if (!tk) throw new ExprError('Unexpected end of formula');
    if (tk.t === 'num') { i++; return { k: 'num', v: tk.v }; }
    if (tk.t === 'str') { i++; return { k: 'str', v: tk.v }; }
    if (tk.t === 'op' && tk.v === '(') { i++; const e = orExpr(); expect(')'); return e; }
    if (tk.t === 'op' && tk.v === '-') { i++; return { k: 'neg', a: unary() }; }
    if (tk.t === 'op' && tk.v === '+') { i++; return unary(); }
    if (tk.t === 'id') {
      i++;
      const low = tk.v.toLowerCase();
      if (isOp('(')) {
        i++;
        const args            = [];
        if (!isOp(')')) { args.push(orExpr()); while (isOp(',')) { i++; args.push(orExpr()); } }
        expect(')');
        if (low === 'if') { if (args.length !== 3) throw new ExprError('if() needs 3 arguments'); return { k: 'if', args }; }
        if (low === 'pi') return { k: 'num', v: Math.PI };
        if (!Object.hasOwn(FUNCS, low)) throw new ExprError(`Unknown function ${tk.v}()`);
        return { k: 'call', f: low, args };
      }
      if (low === 'pi') return { k: 'num', v: Math.PI };
      if (low === 'true' || low === 'yes') return { k: 'num', v: 1 };
      if (low === 'false' || low === 'no') return { k: 'num', v: 0 };
      if (low === 'not') return { k: 'call', f: 'not', args: [unary()] };
      return { k: 'ref', name: tk.v };
    }
    throw new ExprError(`Unexpected "${tk.v}"`);
  }
  function unary()          { return primary(); }
  function power()          {
    const a = unary();
    if (isOp('^')) { i++; return { k: 'bin', op: '^', a, b: power() }; }
    return a;
  }
  function mul()          {
    let a = power();
    while (isOp('*') || isOp('/')) { const op = toks[i++].v          ; a = { k: 'bin', op, a, b: power() }; }
    return a;
  }
  function add()          {
    let a = mul();
    while (isOp('+') || isOp('-')) { const op = toks[i++].v          ; a = { k: 'bin', op, a, b: mul() }; }
    return a;
  }
  function cmp()          {
    let a = add();
    while (peek()?.t === 'op' && ['<', '>', '<=', '>=', '=', '==', '<>', '!='].includes(peek().v          )) { const op = toks[i++].v          ; a = { k: 'bin', op, a, b: add() }; }
    return a;
  }
  function andExpr()          {
    let a = cmp();
    while (isKw('and')) { i++; a = { k: 'call', f: 'and', args: [a, cmp()] }; }
    return a;
  }
  function orExpr()          {
    let a = andExpr();
    while (isKw('or')) { i++; a = { k: 'call', f: 'or', args: [a, andExpr()] }; }
    return a;
  }
  const ast = orExpr();
  if (i < toks.length) throw new ExprError(`Unexpected "${toks[i].v}"`);
  return ast;
}

const cache = new Map                 ();

// (a formula nested deeper than the stack allows is an error of the formula, like any other)
const tooDeep =    (f         )    => {
  try { return f(); } catch (e) { if (e instanceof RangeError) throw new ExprError('The formula is nested too deeply'); throw e; }
};

export function compile(src         , names                    = [])          {
  const key = `${src}\u0000${names.join('\u0001')}`;
  const hit = cache.get(key);
  if (hit !== undefined) return hit;
  const ast = tooDeep(() => parse(tokenize(String(src), names)));
  if (cache.size > 4000) cache.clear();
  cache.set(key, ast);
  return ast;
}

// Names referenced by a formula (for dependency ordering).
export function refsOf(src         , names                    = [])              {
  const out = new Set        ();
  const walk = (n                     ) => {
    if (!n) return;
    if (n.k === 'ref') out.add(n.name);
    if (n.a) walk(n.a);
    if (n.b) walk(n.b);
    if (n.args) n.args.forEach(walk);
  };
  walk(compile(src, names));
  return out;
}

// lookup(name) -> value (number | boolean | string); throws on unknown names.
export function evaluate(src         , lookup                           , names                    = [])        {
  if (typeof src === 'number') return src;
  if (typeof src === 'boolean') return src ? 1 : 0;
  const s = String(src ?? '').trim();
  if (s === '') throw new ExprError('Empty formula');
  const ast = compile(s, names);
  const run = (n         )        => {
    switch (n.k) {
      case 'num': case 'str': return n.v;
      case 'neg': return -num(run(n.a));
      case 'ref': {
        const v = lookup(n.name);
        // (only a value is a parameter: a name such as `constructor` that a lookup finds on an object's prototype is not)
        if (typeof v !== 'number' && typeof v !== 'string' && typeof v !== 'boolean') throw new ExprError(`Unknown parameter "${n.name}"`);
        return typeof v === 'boolean' ? (v ? 1 : 0) : v;
      }
      case 'if': return truthy(run(n.args[0])) ? run(n.args[1]) : run(n.args[2]);
      case 'call': return FUNCS[n.f](...(n.args.map((x) => (n.f === 'and' || n.f === 'or' || n.f === 'not' ? run(x) : num(run(x))))            ));
      case 'bin': {
        const a = run(n.a), b = run(n.b);
        switch (n.op) {
          case '+': return num(a) + num(b);
          case '-': return num(a) - num(b);
          case '*': return num(a) * num(b);
          case '/': if (num(b) === 0) throw new ExprError('Division by zero'); return num(a) / num(b);
          case '^': return num(a) ** num(b);
          case '<': return num(a) < num(b);
          case '>': return num(a) > num(b);
          case '<=': return num(a) <= num(b);
          case '>=': return num(a) >= num(b);
          case '=': case '==': return typeof a === 'string' || typeof b === 'string' ? String(a).toLowerCase() === String(b).toLowerCase() : Math.abs(num(a) - num(b)) < 1e-9;
          case '<>': case '!=': return typeof a === 'string' || typeof b === 'string' ? String(a).toLowerCase() !== String(b).toLowerCase() : Math.abs(num(a) - num(b)) >= 1e-9;
          default: throw new ExprError(`Bad operator ${n.op}`);
        }
      }
      default: throw new ExprError('Bad formula');
    }
  };
  return tooDeep(() => run(ast));
}

function num(v       )         {
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (typeof v === 'number') return v;
  const f = parseFloat(v);
  if (Number.isNaN(f)) throw new ExprError(`"${v}" is not a number`);
  return f;
}

export function toNumber(v       ) { return num(v); }

// True when a field is a literal number (so it can be dragged/edited directly).
export function isPlainNumber(src         ) {
  if (typeof src === 'number') return Number.isFinite(src);
  return /^\s*-?(\d+\.?\d*|\.\d+)\s*$/.test(String(src ?? ''));
}
