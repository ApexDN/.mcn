import type { Expr, McnValue, Program, Stmt } from './ast';
import { McnError } from './tokens';

export interface Snapshot {
  stepIndex: number;
  line: number;
  nodeId: string;
  /** Flattened visible variables at this moment (outer scopes first). */
  variables: Record<string, McnValue>;
  output: string[];
  changedVars: string[];
}

export interface RunResult {
  snapshots: Snapshot[];
  output: string[];
  error: McnError | null;
}

export const MAX_STEPS = 10000;

interface FnValue {
  name: string;
  params: string[];
  body: Stmt[];
  line: number;
}

type StmtSignal =
  | { type: 'normal' }
  | { type: 'break' }
  | { type: 'continue' }
  | { type: 'return'; value: McnValue | null };

const NORMAL: StmtSignal = { type: 'normal' };

class Environment {
  vars = new Map<string, McnValue>();
  parent: Environment | null;
  constructor(parent: Environment | null = null) {
    this.parent = parent;
  }
  declare(name: string, value: McnValue) {
    this.vars.set(name, value);
  }
  get(name: string, line: number, col: number): McnValue {
    let env: Environment | null = this;
    while (env) {
      if (env.vars.has(name)) return env.vars.get(name)!;
      env = env.parent;
    }
    throw new McnError(`Undefined variable '${name}'`, line, col);
  }
  assign(name: string, value: McnValue, line: number, col: number) {
    let env: Environment | null = this;
    while (env) {
      if (env.vars.has(name)) {
        env.vars.set(name, value);
        return;
      }
      env = env.parent;
    }
    throw new McnError(`Cannot assign to undeclared variable '${name}' (use 'let ${name} = ...')`, line, col);
  }
  flatten(): Record<string, McnValue> {
    const chain: Environment[] = [];
    let env: Environment | null = this;
    while (env) {
      chain.unshift(env);
      env = env.parent;
    }
    const out: Record<string, McnValue> = {};
    for (const e of chain) for (const [k, v] of e.vars) out[k] = v;
    return out;
  }
}

class Interpreter {
  private snapshots: Snapshot[] = [];
  private output: string[] = [];
  private steps = 0;
  private functions = new Map<string, FnValue>();
  private globals = new Environment();
  private prevVars: Record<string, McnValue> = {};

  run(program: Program): RunResult {
    let error: McnError | null = null;
    try {
      this.execBlock(program.body, this.globals, false);
    } catch (e) {
      error =
        e instanceof McnError
          ? e
          : new McnError(e instanceof Error ? e.message : String(e), 1, 1);
    }
    return { snapshots: this.snapshots, output: this.output, error };
  }

  private snapshot(line: number, nodeId: string, env: Environment) {
    const variables = structuredClone(env.flatten());
    const changedVars = Object.keys(variables).filter(
      (k) => !(k in this.prevVars) || this.prevVars[k] !== variables[k],
    );
    this.snapshots.push({
      stepIndex: this.snapshots.length,
      line,
      nodeId,
      variables,
      output: [...this.output],
      changedVars,
    });
    this.prevVars = variables;
  }

  private tick(line: number, col: number) {
    this.steps += 1;
    if (this.steps > MAX_STEPS) {
      throw new McnError(
        `Step limit (${MAX_STEPS}) exceeded — possible infinite loop. Execution stopped.`,
        line,
        col,
      );
    }
  }

  private execBlock(stmts: Stmt[], env: Environment, newScope: boolean): StmtSignal {
    const scope = newScope ? new Environment(env) : env;
    for (const stmt of stmts) {
      const signal = this.execStmt(stmt, scope);
      if (signal.type !== 'normal') return signal;
    }
    return NORMAL;
  }

  private execStmt(stmt: Stmt, env: Environment): StmtSignal {
    this.tick(stmt.line, stmt.col);

    switch (stmt.kind) {
      case 'LetStmt': {
        const value = this.evalExpr(stmt.value, env);
        env.declare(stmt.name, value);
        this.snapshot(stmt.line, stmt.id, env);
        return NORMAL;
      }
      case 'AssignStmt': {
        const rhs = this.evalExpr(stmt.value, env);
        let value = rhs;
        if (stmt.op !== '=') {
          const current = env.get(stmt.name, stmt.line, stmt.col);
          const opMap: Record<string, string> = {
            '+=': '+',
            '-=': '-',
            '*=': '*',
            '/=': '/',
            '%=': '%',
          };
          value = this.applyBinary(opMap[stmt.op], current, rhs, stmt.line, stmt.col);
        }
        env.assign(stmt.name, value, stmt.line, stmt.col);
        this.snapshot(stmt.line, stmt.id, env);
        return NORMAL;
      }
      case 'ExprStmt': {
        this.evalExpr(stmt.expr, env);
        this.snapshot(stmt.line, stmt.id, env);
        return NORMAL;
      }
      case 'PrintStmt': {
        const parts = stmt.args.map((a) => formatValue(this.evalExpr(a, env)));
        this.output.push(parts.join(' '));
        this.snapshot(stmt.line, stmt.id, env);
        return NORMAL;
      }
      case 'BlockStmt': {
        return this.execBlock(stmt.body, env, true);
      }
      case 'IfStmt': {
        const cond = this.evalExpr(stmt.cond, env);
        this.snapshot(stmt.line, stmt.id, env);
        if (truthy(cond)) return this.execBlock(stmt.thenBranch, env, true);
        if (stmt.elseBranch) return this.execBlock(stmt.elseBranch, env, true);
        return NORMAL;
      }
      case 'WhileStmt': {
        while (true) {
          this.tick(stmt.line, stmt.col);
          const cond = this.evalExpr(stmt.cond, env);
          this.snapshot(stmt.line, stmt.id, env);
          if (!truthy(cond)) break;
          const signal = this.execBlock(stmt.body, env, true);
          if (signal.type === 'break') break;
          if (signal.type === 'return') return signal;
          // 'continue' and 'normal' both re-check the condition
        }
        return NORMAL;
      }
      case 'ForStmt': {
        const loopEnv = new Environment(env);
        if (stmt.init) {
          const s = this.execStmt(stmt.init, loopEnv);
          if (s.type === 'return') return s;
        }
        while (true) {
          this.tick(stmt.line, stmt.col);
          if (stmt.cond && !truthy(this.evalExpr(stmt.cond, loopEnv))) break;
          const signal = this.execBlock(stmt.body, loopEnv, true);
          if (signal.type === 'break') break;
          if (signal.type === 'return') return signal;
          if (stmt.update) this.evalExpr(stmt.update, loopEnv);
        }
        return NORMAL;
      }
      case 'FnDefStmt': {
        this.functions.set(stmt.name, {
          name: stmt.name,
          params: stmt.params,
          body: stmt.body,
          line: stmt.line,
        });
        this.snapshot(stmt.line, stmt.id, env);
        return NORMAL;
      }
      case 'ReturnStmt': {
        const value = stmt.value ? this.evalExpr(stmt.value, env) : null;
        this.snapshot(stmt.line, stmt.id, env);
        return { type: 'return', value };
      }
      case 'BreakStmt':
        this.snapshot(stmt.line, stmt.id, env);
        return { type: 'break' };
      case 'ContinueStmt':
        this.snapshot(stmt.line, stmt.id, env);
        return { type: 'continue' };
    }
  }

  private callFunction(fn: FnValue, args: McnValue[], line: number, col: number): McnValue {
    if (args.length !== fn.params.length) {
      throw new McnError(
        `Function '${fn.name}' expects ${fn.params.length} argument(s) but got ${args.length}`,
        line,
        col,
      );
    }
    // Function scope's parent is globals so functions can read global vars,
    // but locals/params shadow them.
    const env = new Environment(this.globals);
    fn.params.forEach((p, i) => env.declare(p, args[i]));
    const signal = this.execBlock(fn.body, env, false);
    if (signal.type === 'return') return signal.value ?? 0;
    if (signal.type === 'break' || signal.type === 'continue') {
      throw new McnError(`'${signal.type}' used outside a loop in function '${fn.name}'`, fn.line, 1);
    }
    return 0;
  }

  private evalExpr(expr: Expr, env: Environment): McnValue {
    switch (expr.kind) {
      case 'NumberLiteral':
        return expr.value;
      case 'StringLiteral':
        return expr.value;
      case 'BoolLiteral':
        return expr.value;
      case 'Identifier':
        return env.get(expr.name, expr.line, expr.col);
      case 'UpdateExpr': {
        const current = env.get(expr.name, expr.line, expr.col);
        if (typeof current !== 'number') {
          throw new McnError(`'${expr.op}' requires a number variable, '${expr.name}' is ${typeName(current)}`, expr.line, expr.col);
        }
        const next = expr.op === '++' ? current + 1 : current - 1;
        env.assign(expr.name, next, expr.line, expr.col);
        return expr.prefix ? next : current;
      }
      case 'UnaryExpr': {
        const v = this.evalExpr(expr.expr, env);
        if (expr.op === '-') {
          if (typeof v !== 'number') throw new McnError(`Unary '-' requires a number, got ${typeName(v)}`, expr.line, expr.col);
          return -v;
        }
        return !truthy(v);
      }
      case 'CallExpr': {
        const fn = this.functions.get(expr.callee);
        if (!fn) throw new McnError(`Undefined function '${expr.callee}' (declare it with 'fn ${expr.callee}(...)')`, expr.line, expr.col);
        const args = expr.args.map((a) => this.evalExpr(a, env));
        return this.callFunction(fn, args, expr.line, expr.col);
      }
      case 'BinaryExpr':
        return this.evalBinary(expr, env);
    }
  }

  private evalBinary(expr: Extract<Expr, { kind: 'BinaryExpr' }>, env: Environment): McnValue {
    const { op, left, right, line, col } = expr;

    // Short-circuit logical operators
    if (op === '&&') {
      const l = this.evalExpr(left, env);
      return truthy(l) ? truthy(this.evalExpr(right, env)) : false;
    }
    if (op === '||') {
      const l = this.evalExpr(left, env);
      return truthy(l) ? true : truthy(this.evalExpr(right, env));
    }
    if (op === '=') {
      // Used only for-loop update sugar: left is an Identifier
      if (left.kind !== 'Identifier') throw new McnError('Invalid assignment target', line, col);
      const value = this.evalExpr(right, env);
      env.assign(left.name, value, line, col);
      return value;
    }

    const l = this.evalExpr(left, env);
    const r = this.evalExpr(right, env);
    return this.applyBinary(op, l, r, line, col);
  }

  private applyBinary(op: string, l: McnValue, r: McnValue, line: number, col: number): McnValue {
    switch (op) {
      case '+':
        if (typeof l === 'string' || typeof r === 'string') return formatValue(l) + formatValue(r);
        if (typeof l === 'number' && typeof r === 'number') return l + r;
        break;
      case '-':
        if (typeof l === 'number' && typeof r === 'number') return l - r;
        break;
      case '*':
        if (typeof l === 'number' && typeof r === 'number') return l * r;
        break;
      case '/':
        if (typeof l === 'number' && typeof r === 'number') {
          if (r === 0) throw new McnError('Division by zero', line, col);
          return l / r;
        }
        break;
      case '%':
        if (typeof l === 'number' && typeof r === 'number') {
          if (r === 0) throw new McnError('Modulo by zero', line, col);
          return l % r;
        }
        break;
      case '==':
        return l === r;
      case '!=':
        return l !== r;
      case '<':
      case '<=':
      case '>':
      case '>=':
        if (typeof l === 'number' && typeof r === 'number') {
          if (op === '<') return l < r;
          if (op === '<=') return l <= r;
          if (op === '>') return l > r;
          return l >= r;
        }
        break;
    }
    throw new McnError(
      `Operator '${op}' cannot be applied to ${typeName(l)} and ${typeName(r)}`,
      line,
      col,
    );
  }
}

export function formatValue(v: McnValue): string {
  if (typeof v === 'string') return v;
  if (typeof v === 'boolean') return v ? 'true' : 'false';
  // Trim float noise: 0.1 + 0.2 -> 0.3
  return String(Math.round(v * 1e10) / 1e10);
}

export function typeName(v: McnValue): string {
  return typeof v === 'number' ? 'number' : typeof v === 'string' ? 'string' : 'boolean';
}

export function truthy(v: McnValue): boolean {
  if (typeof v === 'boolean') return v;
  if (typeof v === 'number') return v !== 0;
  return v.length > 0;
}

/** Run a parsed program and record a snapshot after every executed statement. */
export function runProgram(program: Program): RunResult {
  return new Interpreter().run(program);
}
