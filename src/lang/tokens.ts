export type TokenType =
  | 'KEYWORD'
  | 'IDENT'
  | 'NUMBER'
  | 'STRING'
  | 'ASSIGN'
  | 'PLUS'
  | 'MINUS'
  | 'MUL'
  | 'DIV'
  | 'MOD'
  | 'LT'
  | 'GT'
  | 'LTE'
  | 'GTE'
  | 'EQ'
  | 'NEQ'
  | 'AND'
  | 'OR'
  | 'NOT'
  | 'LPAREN'
  | 'RPAREN'
  | 'LBRACE'
  | 'RBRACE'
  | 'COMMA'
  | 'SEMICOLON'
  | 'PLUS_ASSIGN'
  | 'MINUS_ASSIGN'
  | 'MUL_ASSIGN'
  | 'DIV_ASSIGN'
  | 'MOD_ASSIGN'
  | 'INCREMENT'
  | 'DECREMENT'
  | 'EOF';

export interface Token {
  type: Exclude<TokenType, 'EOF'> | 'EOF';
  /** Raw source text for the token. */
  value: string;
  line: number;
  col: number;
}

export const KEYWORDS = new Set([
  'let',
  'if',
  'else',
  'while',
  'for',
  'fn',
  'return',
  'break',
  'continue',
  'print',
  'true',
  'false',
]);

export class McnError extends Error {
  line: number;
  col: number;
  constructor(message: string, line: number, col: number) {
    super(message);
    this.name = 'McnError';
    this.line = line;
    this.col = col;
  }
}
