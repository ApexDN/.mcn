import { useMemo, useState } from 'react';
import type { DisplayNode } from '../lang';

const NODE_W = 168;
const NODE_H = 64;
const H_GAP = 16;
const V_GAP = 56;

interface Placed extends DisplayNode {
  x: number;
  y: number;
  depth: number;
  children: Placed[];
}

/** Simple tidy-tree layout: leaves get horizontal slots, parents centre over children. */
function layout(root: DisplayNode): { nodes: Placed[]; width: number; height: number } {
  let leafCursor = 0;
  const placed: Placed[] = [];

  const walk = (node: DisplayNode, depth: number): Placed => {
    const kids = node.children.map((c) => walk(c, depth + 1));
    let x: number;
    if (kids.length === 0) {
      x = leafCursor * (NODE_W + H_GAP);
      leafCursor += 1;
    } else {
      x = (kids[0].x + kids[kids.length - 1].x) / 2;
    }
    const p: Placed = { ...node, x, y: depth * (NODE_H + V_GAP), depth, children: kids };
    placed.push(p);
    return p;
  };

  const top = walk(root, 0);
  void top;
  const width = Math.max(leafCursor, 1) * (NODE_W + H_GAP);
  const maxDepth = placed.reduce((m, n) => Math.max(m, n.depth), 0);
  const height = (maxDepth + 1) * (NODE_H + V_GAP);
  return { nodes: placed, width, height };
}

interface Props {
  tree: DisplayNode | null;
  activeNodeId: string | null;
  onNodeClick: (nodeId: string) => void;
}

export default function AstGraph({ tree, activeNodeId, onNodeClick }: Props) {
  const [zoom, setZoom] = useState(100);
  const laid = useMemo(() => (tree ? layout(tree) : null), [tree]);

  if (!tree || !laid) {
    return (
      <div className="flex h-full items-center justify-center p-6 text-center font-code text-sm text-ink-muted">
        Fix the syntax errors to see the AST tree.
      </div>
    );
  }

  const scale = zoom / 100;

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-1.5 px-3 pt-2">
        <button
          type="button"
          aria-label="Zoom out AST"
          onClick={() => setZoom((z) => Math.max(30, z - 15))}
          className="flex h-8 w-8 items-center justify-center border-2 border-ink bg-surface-card shadow-brutal-sm hover:bg-lime"
        >
          <span className="material-symbols-outlined text-base">remove</span>
        </button>
        <span className="px-1.5 font-code text-sm tabular-nums">{zoom}%</span>
        <button
          type="button"
          aria-label="Zoom in AST"
          onClick={() => setZoom((z) => Math.min(200, z + 15))}
          className="flex h-8 w-8 items-center justify-center border-2 border-ink bg-surface-card shadow-brutal-sm hover:bg-lime"
        >
          <span className="material-symbols-outlined text-base">add</span>
        </button>
        <button
          type="button"
          onClick={() => setZoom(100)}
          className="ml-1 border-2 border-ink bg-surface-card px-2 py-1 font-code text-xs uppercase shadow-brutal-sm hover:bg-lime"
        >
          Reset view
        </button>
      </div>

      <div className="pink-grid relative flex-1 overflow-auto p-4" role="tabpanel" aria-label="Visual AST graph">
        <div
          className="relative origin-top-left"
          style={{
            width: laid.width,
            height: laid.height,
            transform: `scale(${scale})`,
            marginBottom: laid.height * (scale - 1),
            marginRight: laid.width * (scale - 1),
          }}
        >
          <svg className="absolute inset-0 pointer-events-none" width={laid.width} height={laid.height} aria-hidden="true">
            {laid.nodes.flatMap((parent) =>
              parent.children.map((child) => {
                const x1 = parent.x + NODE_W / 2;
                const y1 = parent.y + NODE_H;
                const x2 = child.x + NODE_W / 2;
                const y2 = child.y;
                const midY = (y1 + y2) / 2;
                return (
                  <path
                    key={`${parent.id}-${child.id}`}
                    d={`M ${x1} ${y1} C ${x1} ${midY}, ${x2} ${midY}, ${x2} ${y2}`}
                    fill="none"
                    stroke="#111111"
                    strokeWidth="2.5"
                  />
                );
              }),
            )}
          </svg>
          {laid.nodes.map((node) => {
            const isActive = node.id === activeNodeId;
            return (
              <button
                key={node.id}
                type="button"
                data-node-id={node.id}
                onClick={() => onNodeClick(node.id)}
                style={{ position: 'absolute', left: node.x, top: node.y, width: NODE_W, height: NODE_H }}
                className={`overflow-hidden p-2 text-left border-2 border-ink transition-transform ${
                  isActive
                    ? 'bg-lime shadow-brutal-lg -translate-y-0.5'
                    : 'bg-surface-card shadow-brutal hover:bg-paper'
                }`}
                title={`${node.type} — line ${node.line}`}
              >
                <span className="mb-1 flex items-center justify-between gap-1">
                  <span className={`font-code text-[11px] uppercase ${isActive ? 'font-bold' : 'font-bold text-violet'}`}>
                    {node.type}
                  </span>
                  <span className="border border-ink bg-paper px-1 font-code text-[11px] tabular-nums">L{node.line}</span>
                </span>
                <span className="block truncate font-code text-xs">{node.label}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
