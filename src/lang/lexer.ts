import { KEYWORDS, McnError, type Token, type TokenType } from './tokens';

const TWO_CHAR: Record<string, TokenType> = {
  '+=': 'PLUS_ASSIGN',
  '-=': 'MINUS_ASSIGN',
  '*=': 'MUL_ASSIGN',
  '/=': 'DIV_ASSIGN',
  '%=': 'MOD_ASSIGN',
  '++': 'INCREMENT',
  '--': 'DECREMENT',
  '<=': 'LTE',
  '>=': 'GTE',
  '==': 'EQ',
  '!=': 'NEQ',
  '&&': 'AND',
  '||': 'OR',
};

const ONE_CHAR: Record<string, TokenType> = {
  '=': 'ASSIGN',
  '+': 'PLUS',
  '-': 'MINUS',
  '*': 'MUL',
  '/': 'DIV',
  '%': 'MOD',
  '<': 'LT',
  '>': 'GT',
  '!': 'NOT',
  '(': 'LPAREN',
  ')': 'RPAREN',
  '{': 'LBRACE',
  '}': 'RBRACE',
  ',': 'COMMA',
  ';': 'SEMICOLON',
};

/** Tokenize .mcn source. Throws McnError with line/col on the first bad character/string. */
export function lex(source: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  let line = 1;
  let col = 1;

  const advance = () => {
    if (source[i] === '\n') {
      line += 1;
      col = 1;
    } else {
      col += 1;
    }
    i += 1;
  };

  while (i < source.length) {
    const ch = source[i];

    // Whitespace
    if (ch === ' ' || ch === '\t' || ch === '\r' || ch === '\n') {
      advance();
      continue;
    }

    // Line comments: // and #
    if ((ch === '/' && source[i + 1] === '/') || ch === '#') {
      while (i < source.length && source[i] !== '\n') advance();
      continue;
    }

    // Block comments
    if (ch === '/' && source[i + 1] === '*') {
      const startLine = line;
      const startCol = col;
      advance();
      advance();
      let closed = false;
      while (i < source.length) {
        if (source[i] === '*' && source[i + 1] === '/') {
          advance();
          advance();
          closed = true;
          break;
        }
        advance();
      }
      if (!closed) throw new McnError('Unterminated block comment', startLine, startCol);
      continue;
    }

    const startLine = line;
    const startCol = col;

    // Strings
    if (ch === '"') {
      advance();
      let value = '';
      let closed = false;
      while (i < source.length) {
        const c = source[i];
        if (c === '"') {
          advance();
          closed = true;
          break;
        }
        if (c === '\n') break;
        if (c === '\\') {
          const nxt = source[i + 1];
          if (nxt === 'n') value += '\n';
          else if (nxt === 't') value += '\t';
          else if (nxt === '\\') value += '\\';
          else if (nxt === '"') value += '"';
          else if (nxt !== undefined) value += nxt;
          advance();
          if (i < source.length) advance();
          continue;
        }
        value += c;
        advance();
      }
      if (!closed) throw new McnError('Unterminated string', startLine, startCol);
      tokens.push({ type: 'STRING', value, line: startLine, col: startCol });
      continue;
    }

    // Numbers (integers and decimals)
    if (/[0-9]/.test(ch)) {
      let text = '';
      while (i < source.length && /[0-9.]/.test(source[i])) {
        // Stop at a second dot
        if (source[i] === '.' && text.includes('.')) break;
        text += source[i];
        advance();
      }
      tokens.push({ type: 'NUMBER', value: text, line: startLine, col: startCol });
      continue;
    }

    // Identifiers & keywords
    if (/[A-Za-z_]/.test(ch)) {
      let text = '';
      while (i < source.length && /[A-Za-z0-9_]/.test(source[i])) {
        text += source[i];
        advance();
      }
      tokens.push({
        type: KEYWORDS.has(text) ? 'KEYWORD' : 'IDENT',
        value: text,
        line: startLine,
        col: startCol,
      });
      continue;
    }

    // Two-character operators (check before one-char so <= isn't < then =)
    const two = source.slice(i, i + 2);
    if (TWO_CHAR[two]) {
      advance();
      advance();
      tokens.push({ type: TWO_CHAR[two], value: two, line: startLine, col: startCol });
      continue;
    }

    if (ONE_CHAR[ch]) {
      advance();
      tokens.push({ type: ONE_CHAR[ch], value: ch, line: startLine, col: startCol });
      continue;
    }

    throw new McnError(`Unexpected character '${ch}'`, startLine, startCol);
  }

  tokens.push({ type: 'EOF', value: '', line, col });
  return tokens;
}
