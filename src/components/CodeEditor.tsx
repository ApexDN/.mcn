import { useEffect, useRef } from 'react';
import { EditorState, StateEffect, StateField, RangeSetBuilder, type Extension } from '@codemirror/state';
import { EditorView, Decoration, lineNumbers, highlightActiveLine, keymap, type DecorationSet } from '@codemirror/view';
import { StreamLanguage, HighlightStyle, syntaxHighlighting } from '@codemirror/language';
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';
import { tags } from '@lezer/highlight';

// --- .mcn syntax highlighting -------------------------------------------
const KEYWORDS = new Set(['let', 'if', 'else', 'while', 'for', 'fn', 'return', 'break', 'continue', 'print', 'true', 'false']);

const mcnLanguage = StreamLanguage.define<{ string: boolean }>({
  startState: () => ({ string: false }),
  token(stream, state) {
    if (state.string) {
      if (stream.eat('"')) state.string = false;
      else if (stream.eat('\\')) stream.next();
      else stream.next();
      return 'string';
    }
    if (stream.match('//') || stream.peek() === '#') {
      stream.skipToEnd();
      return 'comment';
    }
    if (stream.match('/*')) {
      while (!stream.eol()) {
        if (stream.match('*/')) break;
        stream.next();
      }
      return 'comment';
    }
    const ch = stream.peek() ?? '';
    if (!ch) return null;
    if (ch === '"') {
      stream.next();
      state.string = true;
      return 'string';
    }
    if (/[0-9]/.test(ch)) {
      stream.eatWhile(/[0-9.]/);
      return 'number';
    }
    if (/[A-Za-z_]/.test(ch)) {
      stream.eatWhile(/[A-Za-z0-9_]/);
      return KEYWORDS.has(stream.current()) ? 'keyword' : 'variableName';
    }
    if ('=<>!+-*/%&|'.includes(ch)) {
      stream.eatWhile(/[<>=!+\-*/%&|]/);
      return 'operator';
    }
    if ('(){};,'.includes(ch)) {
      stream.next();
      return 'punctuation';
    }
    stream.next();
    return null;
  },
});

const highlightStyle = HighlightStyle.define([
  { tag: tags.keyword, color: '#7C4DFF', fontWeight: 'bold' },
  { tag: tags.string, color: '#0E9F6E' },
  { tag: tags.number, color: '#E02424', fontWeight: 'bold' },
  { tag: tags.variableName, color: '#111111' },
  { tag: tags.operator, color: '#111111', fontWeight: 'bold' },
  { tag: tags.punctuation, color: '#111111' },
  { tag: tags.comment, color: '#8a8a8a', fontStyle: 'italic' },
]);

// --- active / error line decorations driven by an effect ---------------
interface LineMarks { active: number | null; error: number | null }
const setMarks = StateEffect.define<LineMarks>();

const lineDeco = Decoration.line({ attributes: { class: 'mcn-active-line' } });
const errorDeco = Decoration.line({ attributes: { class: 'mcn-error-line' } });

function buildDeco(state: EditorState, marks: LineMarks): DecorationSet {
  const builder = new RangeSetBuilder<Decoration>();
  const apply = (ln: number | null, deco: Decoration) => {
    if (!ln || ln < 1 || ln > state.doc.lines) return;
    const pos = state.doc.line(ln).from;
    builder.add(pos, pos, deco);
  };
  apply(marks.error, errorDeco);
  apply(marks.active, lineDeco);
  return builder.finish();
}

const marksField = StateField.define<DecorationSet>({
  create: (state) => buildDeco(state, { active: null, error: null }),
  update(deco, tr) {
    let marks: LineMarks | null = null;
    for (const e of tr.effects) if (e.is(setMarks)) marks = e.value;
    if (marks) return buildDeco(tr.state, marks);
    if (tr.docChanged) return deco.map(tr.changes);
    return deco;
  },
  provide: (f) => EditorView.decorations.from(f),
});

interface Props {
  value: string;
  onChange: (value: string) => void;
  activeLine: number | null;
  errorLine: number | null;
}

export default function CodeEditor({ value, onChange, activeLine, errorLine }: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  // True while applying an external value (preset/upload) so the doc-sync
  // dispatch does not echo back as a user edit and clear the trace.
  const suppressRef = useRef(false);

  useEffect(() => {
    if (!hostRef.current) return;
    const extensions: Extension[] = [
      lineNumbers(),
      highlightActiveLine(),
      history(),
      keymap.of([...defaultKeymap, ...historyKeymap]),
      syntaxHighlighting(highlightStyle),
      mcnLanguage,
      EditorView.lineWrapping,
      marksField,
      EditorView.updateListener.of((update) => {
        if (update.docChanged && !suppressRef.current) onChangeRef.current(update.state.doc.toString());
      }),
      EditorView.theme({
        '&': { backgroundColor: '#F7F7F3', height: '100%' },
        '.cm-content': { fontFamily: '"JetBrains Mono", monospace', fontSize: '13px', padding: '12px 4px' },
        '.cm-line': { padding: '1px 6px' },
        '.cm-gutters': { backgroundColor: '#FFFFFF', borderRight: '2px solid #111111', color: '#4B4B4B' },
        '.cm-activeLineGutter': { backgroundColor: '#B8F22E', color: '#111111', fontWeight: 'bold' },
      }),
    ];
    const view = new EditorView({ state: EditorState.create({ doc: value, extensions }), parent: hostRef.current });
    viewRef.current = view;
    return () => {
      view.destroy();
      viewRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Sync external value (preset / upload / shared link)
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const current = view.state.doc.toString();
    if (current !== value) {
      const sel = view.state.selection.main;
      suppressRef.current = true;
      try {
        view.dispatch({ changes: { from: 0, to: current.length, insert: value }, selection: { anchor: Math.min(sel.anchor, value.length) } });
      } finally {
        suppressRef.current = false;
      }
    }
  }, [value]);

  // Active / error line
  useEffect(() => {
    viewRef.current?.dispatch({ effects: setMarks.of({ active: activeLine, error: errorLine }) });
  }, [activeLine, errorLine]);

  // Scroll active line into view during playback
  useEffect(() => {
    const view = viewRef.current;
    if (!view || !activeLine || activeLine < 1 || activeLine > view.state.doc.lines) return;
    const pos = view.state.doc.line(activeLine).from;
    view.dispatch({ scrollIntoView: true, selection: { anchor: pos } });
  }, [activeLine]);

  return <div ref={hostRef} className="h-full w-full overflow-auto bg-paper" aria-label="Code editor for .mcn programs" />;
}
