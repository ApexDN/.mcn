import { describe, expect, it } from 'vitest';
import { lex } from '../lexer';
import { parse } from '../parser';
import { runProgram } from '../interpreter';
import { PRESETS } from '../presets';
import { McnError } from '../tokens';

function run(code: string) {
  return runProgram(parse(lex(code)));
}

describe('lexer', () => {
  it('tokenizes a simple declaration', () => {
    const toks = lex('let count = 2 + 3').filter((t) => t.type !== 'EOF');
    expect(toks.map((t) => `${t.type}(${t.value})`)).toEqual([
      'KEYWORD(let)',
      'IDENT(count)',
      'ASSIGN(=)',
      'NUMBER(2)',
      'PLUS(+)',
      'NUMBER(3)',
    ]);
  });

  it('handles two-char operators before one-char', () => {
    const toks = lex('i <= 5 && i != 0').filter((t) => t.type !== 'EOF');
    expect(toks.map((t) => t.type)).toEqual(['IDENT', 'LTE', 'NUMBER', 'AND', 'IDENT', 'NEQ', 'NUMBER']);
  });

  it('tracks line numbers and skips comments', () => {
    const toks = lex('// hi\nlet x = 1 # set x\n/* multi\nline */\nlet y = 2');
    const ys = toks.filter((t) => t.value === 'y');
    expect(ys).toHaveLength(1);
    // y declaration statement starts on line 5
    expect(toks.find((t) => t.value === 'let' && t.line === 5)).toBeTruthy();
  });

  it('throws McnError with position on bad character', () => {
    expect(() => lex('let x = @')).toThrowError(McnError);
    try {
      lex('let x = @');
    } catch (e) {
      expect((e as McnError).line).toBe(1);
    }
  });

  it('throws on unterminated string', () => {
    expect(() => lex('print("oops)')).toThrowError(/Unterminated string/);
  });
});

describe('parser + interpreter', () => {
  it('respects operator precedence', () => {
    const r = run('print(2 + 3 * 4)');
    expect(r.error).toBeNull();
    expect(r.output).toEqual(['14']);
  });

  it('respects parentheses', () => {
    expect(run('print((2 + 3) * 4)').output).toEqual(['20']);
  });

  it('runs loops and assignment', () => {
    const r = run(`
      let total = 0
      let i = 1
      while (i <= 4) {
        total = total + i
        i = i + 1
      }
      print(total)
    `);
    expect(r.output).toEqual(['10']);
  });

  it('supports compound assignment and ++/--', () => {
    const r = run(`
      let x = 10
      x += 5
      x *= 2
      x++
      x--
      print(x)
    `);
    expect(r.output).toEqual(['30']);
  });

  it('supports if / else if / else', () => {
    const r = run(`
      let n = 15
      if (n % 15 == 0) { print("FizzBuzz") } else if (n % 3 == 0) { print("Fizz") } else { print("other") }
    `);
    expect(r.output).toEqual(['FizzBuzz']);
  });

  it('supports for loops with break and continue', () => {
    const r = run(`
      for (let i = 0; i < 10; i++) {
        if (i == 2) { continue }
        if (i == 4) { break }
        print(i)
      }
    `);
    expect(r.output).toEqual(['0', '1', '3']);
  });

  it('supports functions, recursion and return', () => {
    const r = run(`
      fn fib(n) {
        if (n < 2) { return n }
        return fib(n - 1) + fib(n - 2)
      }
      print(fib(6))
    `);
    expect(r.output).toEqual(['8']);
  });

  it('supports strings, bools and logical operators', () => {
    const r = run(`
      let name = "world"
      let ok = name == "world" && true
      print("hello " + name)
      print(ok)
      print(!ok)
    `);
    expect(r.output).toEqual(['hello world', 'true', 'false']);
  });

  it('block scope shadows outer variable', () => {
    const r = run(`
      let x = 1
      if (true) {
        let x = 2
        print(x)
      }
      print(x)
    `);
    expect(r.output).toEqual(['2', '1']);
  });

  it('records a time-travel snapshot per statement with cloned vars', () => {
    const r = run('let a = 1\na = a + 1\nprint(a)');
    expect(r.snapshots.length).toBeGreaterThanOrEqual(3);
    expect(r.snapshots[0].variables).toEqual({ a: 1 });
    const last = r.snapshots[r.snapshots.length - 1];
    expect(last.variables).toEqual({ a: 2 });
    expect(last.output).toEqual(['2']);
    expect(r.snapshots[1].changedVars).toContain('a');
    expect(last.changedVars).toEqual([]);
  });

  it('reports undefined variable as a runtime error, keeping snapshots', () => {
    const r = run('let a = 1\nprint(nope)');
    expect(r.error).toBeInstanceOf(McnError);
    expect(r.error?.message).toMatch(/Undefined variable 'nope'/);
    expect(r.snapshots.length).toBeGreaterThanOrEqual(1);
  });

  it('reports division by zero', () => {
    expect(run('print(1 / 0)').error?.message).toMatch(/Division by zero/);
  });

  it('stops possible infinite loops at the step limit', () => {
    const r = run('while (true) { let x = 1 }');
    expect(r.error?.message).toMatch(/Step limit/);
  });

  it('rejects assigning to an undeclared variable', () => {
    expect(run('x = 5').error?.message).toMatch(/undeclared variable 'x'/);
  });
});

describe('presets', () => {
  const expected: Record<string, string[]> = {
    fibonacci: ['0', '1', '1', '2', '3'],
    'fibonacci-recursive': ['0', '1', '1', '2', '3', '5', '8'],
    countdown: ['3', '2', '1', 'Lift off!'],
    swap: ['42', '14'],
    factorial: ['24'],
    fizzbuzz: ['1', '2', 'Fizz', '4', 'Buzz', 'Fizz', '7', '8', 'Fizz', 'Buzz', '11', 'Fizz', '13', '14', 'FizzBuzz'],
  };

  for (const preset of PRESETS) {
    it(`runs preset '${preset.key}'`, () => {
      const r = run(preset.code);
      expect(r.error).toBeNull();
      expect(r.output).toEqual(expected[preset.key]);
      expect(r.snapshots.length).toBeGreaterThan(0);
    });
  }
});
