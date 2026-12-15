import { makeId, type Expr, type Program, type Stmt } from './ast';
import { McnError, type Token } from './tokens';

/**
 * Recursive-descent parser with precedence climbing for expressions.
 * Grammar (informal):
 *   program     := stmt*
 *   stmt        := letStmt | assignStmt | printStmt | ifStmt | whileStmt | forStmt
 *                | fnDef | returnStmt | break | continue | block | exprStmt
 *   expr        := orExpr
 *   orExpr      := andExpr ( "||" andExpr )*
 *   comparison  := term ( (==|!=|<|<=|>|>=) term )*
 *   term        := factor ( (+|-) factor )*
 *   factor      := unary ( (*|/|%) unary )*
 *   unary       := (-|!|++|--)? postfix
 *   postfix     := primary ( ++ | -- )?
 *   primary     := NUMBER | STRING | true | false | IDENT ( "(" args? ")" | ++ | -- )? | "(" expr ")"
 */
export class Parser {
  private tokens: Token[];
  private pos = 0;

  constructor(tokens: Token[]) {
    this.tokens = tokens;
  }

  parseProgram(): Program {
    const first = this.peek();
    const body: Stmt[] = [];
    while (!this.isAtEnd()) {
      body.push(this.parseStatement());
    }
    return { kind: 'Program', id: makeId(), line: first?.line ?? 1, col: first?.col ?? 1, body };
  }

  // ---- token helpers -------------------------------------------------
  private peek(offset = 0): Token {
    return this.tokens[Math.min(this.pos + offset, this.tokens.length - 1)];
  }
  private current(): Token {
    return this.peek(0);
  }
  private advance(): Token {
    const t = this.current();
    if (this.pos < this.tokens.length - 1) this.pos += 1;
    return t;
  }
  private isAtEnd(): boolean {
    return this.current().type === 'EOF';
  }
  private check(type: Token['type'], value?: string): boolean {
    const t = this.current();
    return t.type === type && (value === undefined || t.value === value);
  }
  private match(type: Token['type'], value?: string): Token | null {
    if (this.check(type, value)) return this.advance();
    return null;
  }
  private expect(type: Token['type'], message: string, value?: string): Token {
    if (this.check(type, value)) return this.advance();
    const t = this.current();
    throw new McnError(message, t.line, t.col);
  }
  private skipSemicolons() {
    while (this.match('SEMICOLON')) {
      /* empty statement */
    }
  }

  // ---- statements ----------------------------------------------------
  parseStatement(): Stmt {
    this.skipSemicolons();
    const t = this.current();

    if (t.type === 'KEYWORD') {
      switch (t.value) {
        case 'let':
          return this.parseLet();
        case 'print':
          return this.parsePrint();
        case 'if':
          return this.parseIf();
        case 'while':
          return this.parseWhile();
        case 'for':
          return this.parseFor();
        case 'fn':
          return this.parseFnDef();
        case 'return': {
          this.advance();
          const value = this.check('RBRACE') || this.check('SEMICOLON') || this.isAtEnd() ? null : this.parseExpression();
          this.match('SEMICOLON');
          return { kind: 'ReturnStmt', id: makeId(), line: t.line, col: t.col, value };
        }
        case 'break':
          this.advance();
          this.match('SEMICOLON');
          return { kind: 'BreakStmt', id: makeId(), line: t.line, col: t.col };
        case 'continue':
          this.advance();
          this.match('SEMICOLON');
          return { kind: 'ContinueStmt', id: makeId(), line: t.line, col: t.col };
      }
    }

    if (this.check('LBRACE')) {
      const open = this.advance();
      const body = this.parseBlockBody();
      return { kind: 'BlockStmt', id: makeId(), line: open.line, col: open.col, body };
    }

    // Assignment: IDENT (=|+=|...) expr   — lookahead of 2 tokens
    if (this.check('IDENT')) {
      const next = this.peek(1);
      const assignOps = ['ASSIGN', 'PLUS_ASSIGN', 'MINUS_ASSIGN', 'MUL_ASSIGN', 'DIV_ASSIGN', 'MOD_ASSIGN'] as const;
      if ((assignOps as readonly string[]).includes(next.type)) {
        const nameTok = this.advance();
        const opTok = this.advance();
        const value = this.parseExpression();
        this.match('SEMICOLON');
        return {
          kind: 'AssignStmt',
          id: makeId(),
          line: nameTok.line,
          col: nameTok.col,
          name: nameTok.value,
          op: opTok.value as '=' | '+=' | '-=' | '*=' | '/=' | '%=',
          value,
        };
      }
    }

    // Expression statement (fx. function calls, i++)
    const expr = this.parseExpression();
    this.match('SEMICOLON');
    return { kind: 'ExprStmt', id: makeId(), line: expr.line, col: expr.col, expr };
  }

  private parseBlockBody(): Stmt[] {
    const body: Stmt[] = [];
    while (!this.check('RBRACE') && !this.isAtEnd()) {
      body.push(this.parseStatement());
    }
    this.expect('RBRACE', "Expected '}' to close block");
    return body;
  }

  private parseLet(): Stmt {
    const kw = this.advance(); // let
    const nameTok = this.expect('IDENT', "Expected a variable name after 'let'");
    this.expect('ASSIGN', `Expected '=' after '${nameTok.value}'`);
    const value = this.parseExpression();
    this.match('SEMICOLON');
    return { kind: 'LetStmt', id: makeId(), line: kw.line, col: kw.col, name: nameTok.value, value };
  }

  private parsePrint(): Stmt {
    const kw = this.advance(); // print
    this.expect('LPAREN', "Expected '(' after 'print'");
    const args: Expr[] = [];
    if (!this.check('RPAREN')) {
      args.push(this.parseExpression());
      while (this.match('COMMA')) args.push(this.parseExpression());
    }
    this.expect('RPAREN', "Expected ')' after print arguments");
    this.match('SEMICOLON');
    return { kind: 'PrintStmt', id: makeId(), line: kw.line, col: kw.col, args };
  }

  private parseIf(): Stmt {
    const kw = this.advance(); // if
    this.expect('LPAREN', "Expected '(' after 'if'");
    const cond = this.parseExpression();
    this.expect('RPAREN', "Expected ')' after if condition");
    this.expect('LBRACE', "Expected '{' after if condition");
    const thenBranch = this.parseBlockBody();
    let elseBranch: Stmt[] | null = null;
    if (this.match('KEYWORD', 'else')) {
      if (this.check('KEYWORD', 'if')) {
        elseBranch = [this.parseIf()];
      } else {
        this.expect('LBRACE', "Expected '{' after 'else'");
        elseBranch = this.parseBlockBody();
      }
    }
    return { kind: 'IfStmt', id: makeId(), line: kw.line, col: kw.col, cond, thenBranch, elseBranch };
  }

  private parseWhile(): Stmt {
    const kw = this.advance();
    this.expect('LPAREN', "Expected '(' after 'while'");
    const cond = this.parseExpression();
    this.expect('RPAREN', "Expected ')' after while condition");
    this.expect('LBRACE', "Expected '{' after while condition");
    const body = this.parseBlockBody();
    return { kind: 'WhileStmt', id: makeId(), line: kw.line, col: kw.col, cond, body };
  }

  private parseFor(): Stmt {
    const kw = this.advance(); // for
    this.expect('LPAREN', "Expected '(' after 'for'");
    // init: let / assignment / empty — terminated by ;
    let init: Stmt | null = null;
    if (!this.check('SEMICOLON')) {
      if (this.check('KEYWORD', 'let')) {
        init = this.parseLetNoSemicolon();
      } else if (this.check('IDENT') && this.peek(1).type === 'ASSIGN') {
        const nameTok = this.advance();
        this.advance(); // =
        const value = this.parseExpression();
        init = { kind: 'AssignStmt', id: makeId(), line: nameTok.line, col: nameTok.col, name: nameTok.value, op: '=', value };
      } else {
        const expr = this.parseExpression();
        init = { kind: 'ExprStmt', id: makeId(), line: expr.line, col: expr.col, expr };
      }
    }
    this.expect('SEMICOLON', "Expected ';' after for-loop initializer");
    const cond = this.check('SEMICOLON') ? null : this.parseExpression();
    this.expect('SEMICOLON', "Expected ';' after for-loop condition");
    // update: assignment or expression (i++, i = i + 1, ...)
    let update: Expr | null = null;
    if (!this.check('RPAREN')) {
      if (this.check('IDENT') && (this.peek(1).type === 'ASSIGN' || this.peek(1).type === 'PLUS_ASSIGN')) {
        const nameTok = this.advance();
        this.advance();
        const value = this.parseExpression();
        update = { kind: 'BinaryExpr', id: makeId(), line: nameTok.line, col: nameTok.col, op: '=', left: { kind: 'Identifier', id: makeId(), line: nameTok.line, col: nameTok.col, name: nameTok.value }, right: value };
      } else {
        update = this.parseExpression();
      }
    }
    this.expect('RPAREN', "Expected ')' after for-loop update");
    this.expect('LBRACE', "Expected '{' after for-loop header");
    const body = this.parseBlockBody();
    return { kind: 'ForStmt', id: makeId(), line: kw.line, col: kw.col, init, cond, update, body };
  }

  private parseLetNoSemicolon(): Stmt {
    const kw = this.advance();
    const nameTok = this.expect('IDENT', "Expected a variable name after 'let'");
    this.expect('ASSIGN', `Expected '=' after '${nameTok.value}'`);
    const value = this.parseExpression();
    return { kind: 'LetStmt', id: makeId(), line: kw.line, col: kw.col, name: nameTok.value, value };
  }

  private parseFnDef(): Stmt {
    const kw = this.advance(); // fn
    const nameTok = this.expect('IDENT', "Expected a function name after 'fn'");
    this.expect('LPAREN', "Expected '(' after function name");
    const params: string[] = [];
    if (!this.check('RPAREN')) {
      params.push(this.expect('IDENT', 'Expected parameter name').value);
      while (this.match('COMMA')) params.push(this.expect('IDENT', 'Expected parameter name').value);
    }
    this.expect('RPAREN', "Expected ')' after parameters");
    this.expect('LBRACE', "Expected '{' to open function body");
    const body = this.parseBlockBody();
    return { kind: 'FnDefStmt', id: makeId(), line: kw.line, col: kw.col, name: nameTok.value, params, body };
  }

  // ---- expressions ---------------------------------------------------
  parseExpression(): Expr {
    return this.parseOr();
  }

  private parseOr(): Expr {
    let left = this.parseAnd();
    while (this.check('OR')) {
      const op = this.advance();
      const right = this.parseAnd();
      left = { kind: 'BinaryExpr', id: makeId(), line: op.line, col: op.col, op: op.value, left, right };
    }
    return left;
  }

  private parseAnd(): Expr {
    let left = this.parseComparison();
    while (this.check('AND')) {
      const op = this.advance();
      const right = this.parseComparison();
      left = { kind: 'BinaryExpr', id: makeId(), line: op.line, col: op.col, op: op.value, left, right };
    }
    return left;
  }

  private parseComparison(): Expr {
    let left = this.parseTerm();
    while (['EQ', 'NEQ', 'LT', 'GT', 'LTE', 'GTE'].includes(this.current().type)) {
      const op = this.advance();
      const right = this.parseTerm();
      left = { kind: 'BinaryExpr', id: makeId(), line: op.line, col: op.col, op: op.value, left, right };
    }
    return left;
  }

  private parseTerm(): Expr {
    let left = this.parseFactor();
    while (this.check('PLUS') || this.check('MINUS')) {
      const op = this.advance();
      const right = this.parseFactor();
      left = { kind: 'BinaryExpr', id: makeId(), line: op.line, col: op.col, op: op.value, left, right };
    }
    return left;
  }

  private parseFactor(): Expr {
    let left = this.parseUnary();
    while (this.check('MUL') || this.check('DIV') || this.check('MOD')) {
      const op = this.advance();
      const right = this.parseUnary();
      left = { kind: 'BinaryExpr', id: makeId(), line: op.line, col: op.col, op: op.value, left, right };
    }
    return left;
  }

  private parseUnary(): Expr {
    const t = this.current();
    if (this.check('MINUS') || this.check('NOT')) {
      this.advance();
      const expr = this.parseUnary();
      return { kind: 'UnaryExpr', id: makeId(), line: t.line, col: t.col, op: t.value as '-' | '!', expr };
    }
    if (this.check('INCREMENT') || this.check('DECREMENT')) {
      const opTok = this.advance();
      const nameTok = this.expect('IDENT', `Expected a variable after '${opTok.value}'`);
      return { kind: 'UpdateExpr', id: makeId(), line: opTok.line, col: opTok.col, name: nameTok.value, op: opTok.value as '++' | '--', prefix: true };
    }
    return this.parsePostfix();
  }

  private parsePostfix(): Expr {
    const expr = this.parsePrimary();
    if ((this.check('INCREMENT') || this.check('DECREMENT')) && expr.kind === 'Identifier') {
      const opTok = this.advance();
      return { kind: 'UpdateExpr', id: makeId(), line: opTok.line, col: opTok.col, name: expr.name, op: opTok.value as '++' | '--', prefix: false };
    }
    return expr;
  }

  private parsePrimary(): Expr {
    const t = this.current();

    if (this.check('NUMBER')) {
      this.advance();
      return { kind: 'NumberLiteral', id: makeId(), line: t.line, col: t.col, value: Number(t.value) };
    }
    if (this.check('STRING')) {
      this.advance();
      return { kind: 'StringLiteral', id: makeId(), line: t.line, col: t.col, value: t.value };
    }
    if (this.check('KEYWORD', 'true') || this.check('KEYWORD', 'false')) {
      this.advance();
      return { kind: 'BoolLiteral', id: makeId(), line: t.line, col: t.col, value: t.value === 'true' };
    }
    if (this.check('IDENT')) {
      const nameTok = this.advance();
      if (this.match('LPAREN')) {
        const args: Expr[] = [];
        if (!this.check('RPAREN')) {
          args.push(this.parseExpression());
          while (this.match('COMMA')) args.push(this.parseExpression());
        }
        this.expect('RPAREN', "Expected ')' after call arguments");
        return { kind: 'CallExpr', id: makeId(), line: nameTok.line, col: nameTok.col, callee: nameTok.value, args };
      }
      return { kind: 'Identifier', id: makeId(), line: nameTok.line, col: nameTok.col, name: nameTok.value };
    }
    if (this.match('LPAREN')) {
      const inner = this.parseExpression();
      this.expect('RPAREN', "Expected ')' after expression");
      return inner;
    }

    throw new McnError(`Unexpected token '${t.value || t.type}' — expected a value`, t.line, t.col);
  }
}

export function parse(tokens: Token[]): Program {
  return new Parser(tokens).parseProgram();
}
