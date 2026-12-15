/** AST node types for the .mcn language. Every node carries a stable id and source position. */

export type McnValue = number | string | boolean;

let nextId = 0;
export function makeId(): string {
  nextId += 1;
  return `n${nextId}`;
}

export interface BaseNode {
  id: string;
  line: number;
  col: number;
}

export interface Program extends BaseNode {
  kind: 'Program';
  body: Stmt[];
}

export type Stmt =
  | LetStmt
  | AssignStmt
  | ExprStmt
  | PrintStmt
  | IfStmt
  | WhileStmt
  | ForStmt
  | BlockStmt
  | FnDefStmt
  | ReturnStmt
  | BreakStmt
  | ContinueStmt;

export interface LetStmt extends BaseNode {
  kind: 'LetStmt';
  name: string;
  value: Expr;
}

export interface AssignStmt extends BaseNode {
  kind: 'AssignStmt';
  name: string;
  op: '=' | '+=' | '-=' | '*=' | '/=' | '%=';
  value: Expr;
}

export interface ExprStmt extends BaseNode {
  kind: 'ExprStmt';
  expr: Expr;
}

export interface PrintStmt extends BaseNode {
  kind: 'PrintStmt';
  args: Expr[];
}

export interface IfStmt extends BaseNode {
  kind: 'IfStmt';
  cond: Expr;
  thenBranch: Stmt[];
  elseBranch: Stmt[] | null;
}

export interface WhileStmt extends BaseNode {
  kind: 'WhileStmt';
  cond: Expr;
  body: Stmt[];
}

export interface ForStmt extends BaseNode {
  kind: 'ForStmt';
  init: Stmt | null;
  cond: Expr | null;
  update: Expr | null;
  body: Stmt[];
}

export interface BlockStmt extends BaseNode {
  kind: 'BlockStmt';
  body: Stmt[];
}

export interface FnDefStmt extends BaseNode {
  kind: 'FnDefStmt';
  name: string;
  params: string[];
  body: Stmt[];
}

export interface ReturnStmt extends BaseNode {
  kind: 'ReturnStmt';
  value: Expr | null;
}

export interface BreakStmt extends BaseNode {
  kind: 'BreakStmt';
}

export interface ContinueStmt extends BaseNode {
  kind: 'ContinueStmt';
}

export type Expr =
  | BinaryExpr
  | UnaryExpr
  | CallExpr
  | Identifier
  | NumberLiteral
  | StringLiteral
  | BoolLiteral
  | UpdateExpr;

export interface BinaryExpr extends BaseNode {
  kind: 'BinaryExpr';
  op: string;
  left: Expr;
  right: Expr;
}

export interface UnaryExpr extends BaseNode {
  kind: 'UnaryExpr';
  op: '-' | '!';
  expr: Expr;
}

export interface UpdateExpr extends BaseNode {
  kind: 'UpdateExpr';
  name: string;
  op: '++' | '--';
  prefix: boolean;
}

export interface CallExpr extends BaseNode {
  kind: 'CallExpr';
  callee: string;
  args: Expr[];
}

export interface Identifier extends BaseNode {
  kind: 'Identifier';
  name: string;
}

export interface NumberLiteral extends BaseNode {
  kind: 'NumberLiteral';
  value: number;
}

export interface StringLiteral extends BaseNode {
  kind: 'StringLiteral';
  value: string;
}

export interface BoolLiteral extends BaseNode {
  kind: 'BoolLiteral';
  value: boolean;
}

/** Node used by the visual AST graph (a flattened, labelled view of the real AST). */
export interface DisplayNode {
  id: string;
  type: string;
  label: string;
  line: number;
  children: DisplayNode[];
}
