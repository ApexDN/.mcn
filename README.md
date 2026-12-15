<div align="center">

<img src="public/logo.jpg" alt=".mcn logo" width="160" />

# `.mcn`

**A tiny programming language with a live visual AST and a time-travel debugger — entirely in your browser.**

Write `.mcn` code on the left, watch the lexer tokens and the real abstract syntax tree update live in the centre, then press **Run & Trace** and scrub backwards and forwards through every variable state with the timeline slider.

### 🔴 Live demo: [apexdn.github.io/.mcn](https://apexdn.github.io/.mcn/)

![.mcn Studio — code on the left, live visual AST in the centre, variable scope + console on the right, time-travel timeline at the bottom](media/mcn-studio.png)

![License](https://img.shields.io/badge/license-MIT-blue.svg)
![Build](https://github.com/ApexDN/.mcn/actions/workflows/deploy.yml/badge.svg)
![TypeScript](https://img.shields.io/badge/TypeScript-5.8-blue)
![Tests](https://img.shields.io/badge/tests-25%20passing-brightgreen)

</div>

---

## Why `.mcn`?

Most student projects are CRUD apps and API wrappers. `.mcn` is a **from-scratch programming language**: a hand-written lexer, a recursive-descent parser, a tree-walking interpreter — plus a visual AST graph and a step-by-step time-travel debugger, all running 100% client-side.

| Layer | Tech |
|---|---|
| Language engine | Hand-written TypeScript (lexer → parser → interpreter, no parser generators) |
| Editor | CodeMirror 6 with custom `.mcn` highlighting |
| Visual AST | Custom tidy-tree layout + SVG edges, pan/zoom, click-node-to-jump-in-time |
| UI | React 19 + Vite + Tailwind CSS (neo-brutalist Stitch design) |
| Tests | Vitest (lexer, parser, interpreter, all presets) |
| Hosting | GitHub Pages |

## Features

- **Real language pipeline** — edit code and the token stream + AST tree re-derive instantly (no hard-coded demo data).
- **Time-travel debugger** — a snapshot is recorded after *every* executed statement (variables + console output). Drag the slider, step ←/→, press Space to play, or click any AST node to jump to that moment.
- **Advanced v1 language** — `let`, assignment & compound assignment (`+=`, …), `++`/`--`, `if / else if / else`, `while`, `for`, `break`/`continue`, user-defined `fn` with `return` and recursion, numbers/strings/booleans, string concatenation, `%`, comparisons, `&&`/`||`/`!`, comments (`//`, `#`, `/* */`), block scoping with shadowing.
- **Safety rails** — helpful syntax & runtime errors with line/column (click-free, shown in the editor gutter/banner), division-by-zero protection, and a 10,000-step limit so infinite loops stop instead of hanging the tab.
- **Presets** — Fibonacci (iterative + recursive), Countdown, Var Swap, Factorial, FizzBuzz.
- **Share / save** — encode a program into a shareable URL, download/upload `.mcn` files, autosave to localStorage.

## The language

```
let total = 0
fn fib(n) {
  if (n < 2) { return n }
  return fib(n - 1) + fib(n - 2)
}

for (let i = 1; i <= 10; i++) {
  total += fib(i)
}
print("fib sum:", total)   // fib sum: 143
print("done ✓")
```

### Grammar (informal BNF)

```
program     := stmt*
stmt        := "let" IDENT "=" expr
             | IDENT ("="|"+="|"-="|"*="|"/="|"%=") expr
             | "print" "(" [expr ("," expr)*] ")"
             | "if" "(" expr ")" block ["else" (block | ifStmt)]
             | "while" "(" expr ")" block
             | "for" "(" init? ";" cond? ";" update? ")" block
             | "fn" IDENT "(" [IDENT ("," IDENT)*] ")" block
             | "return" [expr] | "break" | "continue" | block | expr
block       := "{" stmt* "}"
expr        := orExpr
orExpr      := andExpr ("||" andExpr)*
andExpr     := comparison ("&&" comparison)*
comparison  := term (("=="|"!="|"<"|"<="|">"|">=") term)*
term        := factor (("+"|"-") factor)*
factor      := unary (("*"|"/"|"%") unary)*
unary       := ("-"|"!"|"++"|"--") unary | postfix
postfix     := primary ("++"|"--")?
primary     := NUMBER | STRING | "true" | "false"
             | IDENT ["(" [expr ("," expr)*] ")"] | "(" expr ")"
```

## How it works

```
source ──▶ Lexer ──▶ tokens ──▶ Parser ──▶ AST ──▶ Interpreter ──▶ snapshots[]
                                                            │
                                        timeline slider ◀───┘  (time-travel debugger)
```

### Time-travel snapshots

After every executed statement the interpreter pushes a cloned snapshot:

```ts
snapshots.push({
  stepIndex,
  line: node.line,
  nodeId: node.id,
  variables: structuredClone(currentScope),
  output: [...logs],
  changedVars, // diff vs. previous snapshot — highlighted lime in the UI
});
```

The debugger UI is then just: *given a step index, show that line, that AST node, those variables, that output.*

## Run it locally

```bash
npm install
npm run dev      # dev server
npm test         # 25 Vitest tests (lexer / parser / interpreter / presets)
npm run build    # production build into dist/
```

## Project structure

```
src/
  lang/
    tokens.ts        token types + McnError
    lexer.ts         source → tokens (line/col, comments, strings)
    ast.ts           typed AST nodes with stable ids
    parser.ts        recursive descent + precedence climbing
    interpreter.ts   tree-walking evaluator + snapshot recorder
    display.ts       AST → labelled tree for the visual graph
    presets.ts       example programs
    __tests__/       Vitest suites
  components/
    CodeEditor.tsx   CodeMirror 6 editor (custom highlighting, active-line marks)
    AstGraph.tsx     tidy-tree AST layout, SVG edges, zoom
  App.tsx            studio layout, timeline transport, inspector, share/save
examples/            the preset programs as standalone .mcn files
```

## Roadmap

- [ ] Arrays & indexing, string methods
- [ ] Breakpoints & variable watch exports
- [ ] Export trace as JSON / share snapshot links
- [ ] Playground gallery of community programs

## Credits

UI concept generated with Google Stitch (neo-brutalist edition), rebuilt as a real React app. Logo: project artwork.

## License

MIT
