import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import CodeEditor from './components/CodeEditor';
import AstGraph from './components/AstGraph';
import {
  lex,
  parse,
  runProgram,
  toDisplayTree,
  formatValue,
  typeName,
  McnError,
  type Token,
  type Program,
  type RunResult,
} from './lang';
import { PRESETS, type Preset } from './lang/presets';

const LS_KEY = '.mcn-source';

function decodeHashCode(): string | null {
  const m = window.location.hash.match(/code=([^&]+)/);
  if (!m) return null;
  try {
    const b64 = m[1].replace(/-/g, '+').replace(/_/g, '/');
    return decodeURIComponent(escape(atob(b64)));
  } catch {
    return null;
  }
}

function encodeHashCode(code: string): string {
  return btoa(unescape(encodeURIComponent(code))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function initialSource(): { code: string; filename: string } {
  const fromHash = decodeHashCode();
  if (fromHash) return { code: fromHash, filename: 'shared.mcn' };
  try {
    const saved = localStorage.getItem(LS_KEY);
    if (saved) return { code: saved, filename: 'program.mcn' };
  } catch {
    /* ignore */
  }
  return { code: PRESETS[0].code, filename: PRESETS[0].filename };
}

function tryParse(code: string): { tokens: Token[]; program: Program | null; error: McnError | null } {
  let tokens: Token[] = [];
  try {
    tokens = lex(code);
    const program = parse(tokens);
    return { tokens, program, error: null };
  } catch (e) {
    const error = e instanceof McnError ? e : new McnError(String(e), 1, 1);
    return { tokens, program: null, error };
  }
}

export default function App() {
  const [initial] = useState(initialSource);
  const [source, setSource] = useState(initial.code);
  const [filename, setFilename] = useState(initial.filename);
  const [activePreset, setActivePreset] = useState<string | null>(null);
  const [runResult, setRunResult] = useState<RunResult | null>(null);
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(700);
  const [tab, setTab] = useState<'ast' | 'tokens'>('ast');
  const [copied, setCopied] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const parsed = useMemo(() => tryParse(source), [source]);
  const snapshots = runResult?.snapshots ?? [];
  const current = snapshots[Math.min(step, Math.max(0, snapshots.length - 1))] ?? null;

  const displayTree = useMemo(
    () => (parsed.program ? toDisplayTree(parsed.program, filename) : null),
    [parsed.program, filename],
  );

  const nodeTypeById = useMemo(() => {
    const map = new Map<string, string>();
    const walk = (n: import('./lang').DisplayNode) => {
      map.set(n.id, n.type);
      n.children.forEach(walk);
    };
    if (displayTree) walk(displayTree);
    return map;
  }, [displayTree]);

  const runTrace = useCallback(
    (code: string, autoplay = true) => {
      const p = tryParse(code);
      if (!p.program) {
        setRunResult(null);
        setStep(0);
        setPlaying(false);
        return;
      }
      const result = runProgram(p.program);
      setRunResult(result);
      setStep(0);
      setPlaying(autoplay && result.snapshots.length > 1);
    },
    [],
  );

  // Auto-run once on mount so the studio opens mid-story (like the prototype).
  useEffect(() => {
    runTrace(initial.code, false);
    setStep(5);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Autosave
  useEffect(() => {
    const t = setTimeout(() => {
      try {
        localStorage.setItem(LS_KEY, source);
      } catch {
        /* ignore */
      }
    }, 400);
    return () => clearTimeout(t);
  }, [source]);

  // Playback
  useEffect(() => {
    if (!playing) return;
    if (snapshots.length === 0) {
      setPlaying(false);
      return;
    }
    const id = setInterval(() => {
      setStep((s) => {
        if (s >= snapshots.length - 1) {
          setPlaying(false);
          return s;
        }
        return s + 1;
      });
    }, speed);
    return () => clearInterval(id);
  }, [playing, speed, snapshots.length]);

  const handleSourceChange = (code: string) => {
    setSource(code);
    setActivePreset(null);
    setFilename('program.mcn');
    // Stale trace: require a fresh Run
    setPlaying(false);
    setStep(0);
    setRunResult(null);
  };

  const loadPreset = (preset: Preset) => {
    setActivePreset(preset.key);
    setFilename(preset.filename);
    setSource(preset.code);
    runTrace(preset.code, true);
  };

  const onNodeClick = (nodeId: string) => {
    const hits = snapshots.map((s, i) => (s.nodeId === nodeId ? i : -1)).filter((i) => i >= 0);
    if (hits.length === 0) return;
    setPlaying(false);
    const currentHitIdx = hits.indexOf(step);
    const next = currentHitIdx >= 0 ? hits[(currentHitIdx + 1) % hits.length] : hits[0];
    setStep(next);
  };

  const shareLink = async () => {
    const url = `${window.location.origin}${window.location.pathname}#code=${encodeHashCode(source)}`;
    window.history.replaceState(null, '', `#code=${encodeHashCode(source)}`);
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      /* clipboard unavailable — hash is still in the address bar */
    }
  };

  const download = () => {
    const blob = new Blob([source], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename.endsWith('.mcn') ? filename : `${filename}.mcn`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const upload = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result ?? '');
      setFilename(file.name || 'program.mcn');
      setActivePreset(null);
      setSource(text);
      runTrace(text, true);
    };
    reader.readAsText(file);
  };

  // Keyboard transport (ignored while typing in the editor / inputs)
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inEditor = target?.closest('.cm-editor,input,textarea,select');
      if (e.code === 'Space' && !inEditor && snapshots.length > 0) {
        e.preventDefault();
        if (!playing && step >= snapshots.length - 1) setStep(0);
        setPlaying((p) => !p);
      } else if (!inEditor && e.key === 'ArrowRight' && snapshots.length > 0) {
        setPlaying(false);
        setStep((s) => Math.min(snapshots.length - 1, s + 1));
      } else if (!inEditor && e.key === 'ArrowLeft' && snapshots.length > 0) {
        setPlaying(false);
        setStep((s) => Math.max(0, s - 1));
      } else if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
        e.preventDefault();
        runTrace(source, true);
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [playing, step, snapshots.length, runTrace, source]);

  const parseError = parsed.error;
  const runError = runResult?.error ?? null;
  const errorLine = parseError?.line ?? null;
  const activeLine = current?.line ?? null;
  const vars = current?.variables ?? {};
  const varNames = Object.keys(vars);
  const logs = current?.output ?? [];
  const displayTokens = parsed.tokens.filter((t) => t.type !== 'EOF');

  return (
    <div className="flex min-h-screen flex-col border-2 border-ink bg-paper font-body text-ink antialiased selection:bg-lime lg:h-screen lg:overflow-hidden">
      {/* ---------- Header ---------- */}
      <header className="flex flex-wrap items-stretch justify-between border-b-2 border-ink bg-surface-card">
        <div className="flex items-center gap-3 border-b-2 border-ink bg-lime px-4 py-3 lg:border-b-0 lg:border-r-2">
          <div className="flex h-10 w-10 items-center justify-center overflow-hidden border-2 border-ink bg-surface-card shadow-brutal-sm">
            <img src="./logo.jpg" alt=".mcn logo" className="h-full w-full object-cover" />
          </div>
          <div className="flex items-center gap-2">
            <h1 className="font-display text-xl tracking-tight">.mcn</h1>
            <span className="border-2 border-ink bg-surface-card px-2 py-0.5 font-code text-[11px] font-bold uppercase">v1.0</span>
          </div>
        </div>

        <nav aria-label="Preset example programs" className="flex flex-1 flex-wrap items-center justify-center gap-2 bg-surface-card px-4 py-2.5">
          {PRESETS.map((p) => (
            <button
              key={p.key}
              type="button"
              onClick={() => loadPreset(p)}
              className={`border-2 border-ink px-3 py-1.5 font-code text-[12px] font-bold uppercase transition-colors ${
                activePreset === p.key
                  ? 'bg-violet text-on-violet shadow-brutal-sm'
                  : 'bg-surface-card hover:bg-lime'
              }`}
            >
              {p.label}
            </button>
          ))}
        </nav>

        <div className="flex items-stretch border-t-2 border-ink lg:border-l-2 lg:border-t-0">
          <button
            type="button"
            onClick={shareLink}
            className="flex items-center gap-1.5 border-r-2 border-ink bg-surface-card px-3 py-3 font-code text-[12px] font-bold uppercase hover:bg-paper"
            title="Copy a shareable link encoding this program in the URL"
          >
            <span className="material-symbols-outlined text-base">link</span>
            <span className="hidden xl:inline">{copied ? 'Copied!' : 'Share'}</span>
          </button>
          <button
            type="button"
            onClick={download}
            className="flex items-center gap-1.5 border-r-2 border-ink bg-surface-card px-3 py-3 font-code text-[12px] font-bold uppercase hover:bg-paper"
            title="Download as a .mcn file"
          >
            <span className="material-symbols-outlined text-base">download</span>
            <span className="hidden xl:inline">.mcn</span>
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="flex items-center gap-1.5 border-r-2 border-ink bg-surface-card px-3 py-3 font-code text-[12px] font-bold uppercase hover:bg-paper"
            title="Open a .mcn file"
          >
            <span className="material-symbols-outlined text-base">folder_open</span>
            <span className="hidden xl:inline">Open</span>
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".mcn,.txt,text/plain"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) upload(f);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            onClick={() => {
              setRunResult(null);
              setStep(0);
              setPlaying(false);
              runTrace(source, false);
            }}
            className="flex items-center gap-1.5 border-r-2 border-ink bg-surface-card px-4 py-3 font-code text-[12px] font-bold uppercase hover:bg-paper"
          >
            <span className="material-symbols-outlined text-base">restart_alt</span>
            Reset
          </button>
          <button
            type="button"
            onClick={() => runTrace(source, true)}
            className="flex items-center gap-1.5 bg-violet px-5 py-3 font-code text-[12px] font-bold uppercase text-on-violet transition-colors hover:bg-ink hover:text-lime"
          >
            Run &amp; Trace
            <span className="material-symbols-outlined text-base">arrow_forward</span>
          </button>
        </div>
      </header>

      {/* ---------- Error banner ---------- */}
      {(parseError || runError) && (
        <div
          role="alert"
          className={`flex flex-wrap items-center gap-2 border-b-2 border-ink px-4 py-2 font-code text-xs font-bold ${
            parseError ? 'bg-error text-white' : 'bg-pink text-on-pink'
          }`}
        >
          <span className="material-symbols-outlined text-base">{parseError ? 'error' : 'warning'}</span>
          <span>
            {parseError
              ? `Syntax error at line ${parseError.line}, col ${parseError.col}: ${parseError.message}`
              : `Runtime error at line ${runError!.line}: ${runError!.message} — trace halted at step ${snapshots.length}.`}
          </span>
        </div>
      )}

      {/* ---------- Main 3-pane workspace ---------- */}
      <main className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-12">
        {/* Left: editor */}
        <section aria-label="Code Editor" className="flex min-h-[340px] flex-col border-b-2 border-ink bg-surface-card lg:col-span-4 lg:border-b-0 lg:border-r-2">
          <div className="flex items-center justify-between gap-2 border-b-2 border-ink bg-lime px-4 py-2.5">
            <div className="flex items-center gap-2">
              <span className="material-symbols-outlined text-base">code</span>
              <h2 className="font-display text-[13px] uppercase tracking-wide">{filename}</h2>
            </div>
            <span className="border-2 border-ink bg-surface-card px-2.5 py-0.5 font-code text-[11px] font-bold uppercase shadow-brutal-sm tabular-nums">
              {activeLine ? `Line ${activeLine}` : '—'}
            </span>
          </div>
          <div className="min-h-0 flex-1">
            <CodeEditor value={source} onChange={handleSourceChange} activeLine={activeLine} errorLine={errorLine} />
          </div>
          <div className="flex items-center justify-between gap-2 border-t-2 border-ink bg-surface-card px-4 py-2.5">
            <span className="font-code text-xs font-bold uppercase text-ink-muted">Lexer + Parser · live</span>
            <span className="border-2 border-ink bg-paper px-2 py-0.5 font-code text-xs tabular-nums">
              {displayTokens.length} TOKENS
            </span>
          </div>
        </section>

        {/* Center: AST / tokens */}
        <section aria-label="Visual AST Graph" className="flex min-h-[420px] flex-col border-b-2 border-ink bg-surface-card lg:col-span-5 lg:border-b-0 lg:border-r-2">
          <div className="flex items-center gap-2 border-b-2 border-ink px-4 py-2">
            <div role="tablist" aria-label="Visualization mode" className="inline-flex items-center gap-2">
              <button
                role="tab"
                aria-selected={tab === 'ast'}
                onClick={() => setTab('ast')}
                className={`inline-flex items-center gap-1.5 border-2 border-ink px-3 py-1 font-code text-[12px] font-bold uppercase ${
                  tab === 'ast' ? 'bg-ink text-lime shadow-brutal-sm' : 'bg-surface-card hover:bg-lime'
                }`}
              >
                <span className="material-symbols-outlined text-base">account_tree</span> AST Tree
              </button>
              <button
                role="tab"
                aria-selected={tab === 'tokens'}
                onClick={() => setTab('tokens')}
                className={`inline-flex items-center gap-1.5 border-2 border-ink px-3 py-1 font-code text-[12px] font-bold uppercase ${
                  tab === 'tokens' ? 'bg-ink text-lime shadow-brutal-sm' : 'bg-surface-card hover:bg-lime'
                }`}
              >
                <span className="material-symbols-outlined text-base">data_array</span> Tokens
              </button>
            </div>
            <span className="ml-auto hidden font-code text-[11px] uppercase text-ink-muted md:inline">
              Click a node to jump in time
            </span>
          </div>

          <div className="flex min-h-0 flex-1 flex-col">
            {tab === 'ast' ? (
              <AstGraph tree={displayTree} activeNodeId={current?.nodeId ?? null} onNodeClick={onNodeClick} />
            ) : (
              <div className="graph-paper flex-1 overflow-auto p-4" role="tabpanel" aria-label="Token stream">
                {displayTokens.length === 0 ? (
                  <p className="font-code text-sm text-ink-muted">No tokens yet — write some .mcn code.</p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {displayTokens.map((t, i) => (
                      <span
                        key={i}
                        className={`inline-flex items-center gap-1.5 border-2 border-ink bg-surface-card px-2.5 py-1 font-code text-xs shadow-brutal-sm ${
                          current?.line === t.line ? 'outline outline-2 outline-violet' : ''
                        }`}
                        title={`line ${t.line}, col ${t.col}`}
                      >
                        <span className="font-bold text-violet">{t.type}</span>
                        <span>&quot;{t.value}&quot;</span>
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </section>

        {/* Right: inspector */}
        <section aria-label="Execution State Inspector" className="flex flex-col bg-surface-card lg:col-span-3">
          <div className="flex min-h-[220px] flex-1 flex-col border-b-2 border-ink">
            <div className="flex items-center justify-between gap-2 border-b-2 border-ink bg-violet px-4 py-2.5 text-on-violet">
              <div className="flex items-center gap-2">
                <span className="material-symbols-outlined text-base">memory</span>
                <h2 className="font-display text-[13px] uppercase tracking-wide">Variable Scope</h2>
              </div>
              <span className="border-2 border-ink bg-surface-card px-2 py-0.5 font-code text-[11px] font-bold text-ink tabular-nums">
                {varNames.length}
              </span>
            </div>
            <div className="flex-1 overflow-auto p-3">
              {varNames.length === 0 ? (
                <p className="font-code text-sm text-ink-muted">
                  {snapshots.length === 0 ? 'Press “Run & Trace” to execute.' : 'No variables in scope at this step.'}
                </p>
              ) : (
                <ul className="space-y-2">
                  {varNames.map((name) => {
                    const changed = current?.changedVars.includes(name);
                    return (
                      <li
                        key={name}
                        className={`flex items-center justify-between gap-2 border-2 border-ink px-3 py-2 font-code text-sm ${
                          changed ? 'bg-lime shadow-brutal-sm' : 'bg-paper'
                        }`}
                      >
                        <span className="font-bold">{name}</span>
                        <span className="flex items-center gap-2">
                          <span className="tabular-nums">{formatValue(vars[name])}</span>
                          <span className="border border-ink bg-surface-card px-1.5 py-0.5 text-[10px] font-bold uppercase text-ink-muted">
                            {typeName(vars[name])}
                          </span>
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>

          <div className="flex min-h-[180px] flex-1 flex-col">
            <div className="flex items-center justify-between gap-2 border-b-2 border-ink bg-ink px-4 py-2.5 text-lime">
              <div className="flex items-center gap-2">
                <span className="material-symbols-outlined text-base">terminal</span>
                <h2 className="font-display text-[13px] uppercase tracking-wide">Console</h2>
              </div>
              <span className="border-2 border-lime px-2 py-0.5 font-code text-[11px] font-bold tabular-nums">{logs.length}</span>
            </div>
            <div className="flex-1 overflow-auto bg-ink p-3 font-code text-sm text-lime">
              {logs.length === 0 ? (
                <p className="text-on-ink/60">{runError ? '— halted by an error —' : '// output appears here'}</p>
              ) : (
                logs.map((line, i) => (
                  <p key={i} className="whitespace-pre-wrap break-words py-0.5">
                    <span className="mr-2 text-on-ink/50">{String(i + 1).padStart(2, '0')}</span>
                    {line}
                  </p>
                ))
              )}
              {runError && <p className="pt-1 font-bold text-pink">✕ {runError.message}</p>}
            </div>
          </div>
        </section>
      </main>

      {/* ---------- Time-travel timeline ---------- */}
      <footer className="border-t-2 border-ink bg-surface-card px-4 py-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <button
              type="button"
              aria-label="Step back"
              disabled={snapshots.length === 0 || step === 0}
              onClick={() => {
                setPlaying(false);
                setStep((s) => Math.max(0, s - 1));
              }}
              className="flex h-10 w-10 items-center justify-center border-2 border-ink bg-surface-card shadow-brutal-sm hover:bg-lime disabled:opacity-40"
            >
              <span className="material-symbols-outlined">skip_previous</span>
            </button>
            <button
              type="button"
              aria-label={playing ? 'Pause playback' : 'Play playback'}
              disabled={snapshots.length === 0}
              onClick={() => {
                if (!playing && step >= snapshots.length - 1) setStep(0);
                setPlaying((p) => !p);
              }}
              className="flex h-10 items-center gap-1 border-2 border-ink bg-lime px-4 font-code text-xs font-bold uppercase shadow-brutal-sm hover:bg-violet hover:text-on-violet disabled:opacity-40"
            >
              <span className="material-symbols-outlined">{playing ? 'pause' : 'play_arrow'}</span>
              {playing ? 'Pause' : 'Play'}
            </button>
            <button
              type="button"
              aria-label="Step forward"
              disabled={snapshots.length === 0 || step >= snapshots.length - 1}
              onClick={() => {
                setPlaying(false);
                setStep((s) => Math.min(snapshots.length - 1, s + 1));
              }}
              className="flex h-10 w-10 items-center justify-center border-2 border-ink bg-surface-card shadow-brutal-sm hover:bg-lime disabled:opacity-40"
            >
              <span className="material-symbols-outlined">skip_next</span>
            </button>
          </div>

          <input
            type="range"
            className="timeline-slider min-w-[180px] flex-1"
            min={0}
            max={Math.max(0, snapshots.length - 1)}
            value={snapshots.length === 0 ? 0 : step}
            disabled={snapshots.length === 0}
            onChange={(e) => {
              setPlaying(false);
              setStep(Number(e.target.value));
            }}
            aria-label="Time-travel timeline — drag to scrub execution history"
          />

          <div className="flex items-center gap-2">
            <label className="flex items-center gap-1.5 font-code text-[11px] font-bold uppercase">
              Speed
              <select
                value={speed}
                onChange={(e) => setSpeed(Number(e.target.value))}
                className="border-2 border-ink bg-paper px-1.5 py-1 font-code text-xs shadow-brutal-sm"
                aria-label="Playback speed"
              >
                <option value={1400}>0.5×</option>
                <option value={700}>1×</option>
                <option value={320}>2×</option>
                <option value={120}>4×</option>
              </select>
            </label>
            <span className="border-2 border-ink bg-paper px-2.5 py-1 font-code text-xs font-bold tabular-nums">
              STEP {snapshots.length === 0 ? 0 : step + 1} / {snapshots.length}
            </span>
            {current && (
              <span className="hidden border-2 border-ink bg-pink px-2.5 py-1 font-code text-xs font-bold uppercase md:inline">
                L{current.line} · {nodeTypeById.get(current.nodeId) ?? current.nodeId}
              </span>
            )}
            {!runResult && !parseError && (
              <span className="font-code text-[11px] uppercase text-ink-muted">Press Run &amp; Trace</span>
            )}
          </div>
        </div>
        <p className="mt-2 font-code text-[11px] uppercase text-ink-muted">
          Time-travel: every statement is snapshotted — drag the slider, use ←/→ or Space (outside the editor), or click an AST node.
        </p>
      </footer>
    </div>
  );
}
