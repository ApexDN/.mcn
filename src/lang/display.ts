import type { DisplayNode, Expr, Program, Stmt } from './ast';

/** Convert the real AST into the labelled tree drawn by the visual AST graph. */

function exprLabel(e: Expr): string {
  switch (e.kind) {
    case 'NumberLiteral':
      return String(e.value);
    case 'StringLiteral':
      return `"${e.value}"`;
    case 'BoolLiteral':
      return String(e.value);
    case 'Identifier':
      return e.name;
    case 'BinaryExpr':
      return `${exprLabel(e.left)} ${e.op} ${exprLabel(e.right)}`;
    case 'UnaryExpr':
      return `${e.op}${exprLabel(e.expr)}`;
    case 'UpdateExpr':
      return e.prefix ? `${e.op}${e.name}` : `${e.name}${e.op}`;
    case 'CallExpr':
      return `${e.callee}(${e.args.map(exprLabel).join(', ')})`;
  }
}

function stmtToDisplay(s: Stmt): DisplayNode {
  const base = { id: s.id, line: s.line };
  switch (s.kind) {
    case 'LetStmt':
      return { ...base, type: 'LetStmt', label: `let ${s.name} = ${exprLabel(s.value)}`, children: exprToDisplay(s.value) };
    case 'AssignStmt':
      return { ...base, type: 'AssignStmt', label: `${s.name} ${s.op} ${exprLabel(s.value)}`, children: exprToDisplay(s.value) };
    case 'ExprStmt':
      return { ...base, type: 'ExprStmt', label: exprLabel(s.expr), children: exprToDisplay(s.expr) };
    case 'PrintStmt':
      return { ...base, type: 'PrintStmt', label: `print(${s.args.map(exprLabel).join(', ')})`, children: s.args.flatMap(exprToDisplay) };
    case 'IfStmt':
      return {
        ...base,
        type: 'IfStmt',
        label: `if (${exprLabel(s.cond)})`,
        children: [
          ...exprToDisplay(s.cond),
          ...s.thenBranch.map(stmtToDisplay),
          ...(s.elseBranch ?? []).map(stmtToDisplay),
        ],
      };
    case 'WhileStmt':
      return {
        ...base,
        type: 'WhileStmt',
        label: `while (${exprLabel(s.cond)})`,
        children: [...exprToDisplay(s.cond), ...s.body.map(stmtToDisplay)],
      };
    case 'ForStmt': {
      const children: DisplayNode[] = [];
      if (s.init) children.push(stmtToDisplay(s.init));
      if (s.cond) children.push(...exprToDisplay(s.cond));
      if (s.update) children.push(...exprToDisplay(s.update));
      children.push(...s.body.map(stmtToDisplay));
      return { ...base, type: 'ForStmt', label: 'for (…)', children };
    }
    case 'BlockStmt':
      return { ...base, type: 'BlockStmt', label: '{ … }', children: s.body.map(stmtToDisplay) };
    case 'FnDefStmt':
      return { ...base, type: 'FnDefStmt', label: `fn ${s.name}(${s.params.join(', ')})`, children: s.body.map(stmtToDisplay) };
    case 'ReturnStmt':
      return { ...base, type: 'ReturnStmt', label: s.value ? `return ${exprLabel(s.value)}` : 'return', children: s.value ? exprToDisplay(s.value) : [] };
    case 'BreakStmt':
      return { ...base, type: 'BreakStmt', label: 'break', children: [] };
    case 'ContinueStmt':
      return { ...base, type: 'ContinueStmt', label: 'continue', children: [] };
  }
}

function exprToDisplay(e: Expr): DisplayNode[] {
  const base = { id: e.id, line: e.line };
  switch (e.kind) {
    case 'BinaryExpr':
      return [{
        ...base,
        type: 'BinaryExpr',
        label: `${exprLabel(e.left)} ${e.op} ${exprLabel(e.right)}`,
        children: [...exprToDisplay(e.left), ...exprToDisplay(e.right)],
      }];
    case 'UnaryExpr':
      return [{ ...base, type: 'UnaryExpr', label: `${e.op}${exprLabel(e.expr)}`, children: exprToDisplay(e.expr) }];
    case 'CallExpr':
      return [{ ...base, type: 'CallExpr', label: `${e.callee}(…)`, children: e.args.flatMap(exprToDisplay) }];
    case 'UpdateExpr':
      return [{ ...base, type: 'UpdateExpr', label: exprLabel(e), children: [] }];
    default:
      return [];
  }
}

export function toDisplayTree(program: Program, filename: string): DisplayNode {
  return {
    id: program.id,
    type: 'Program',
    label: filename,
    line: program.line,
    children: program.body.map(stmtToDisplay),
  };
}
