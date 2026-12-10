import React, { useEffect, useState } from 'react';
import { Check, Code2, Sparkles, X } from 'lucide-react';
import { useCanvasStore } from '../../store/useCanvasStore';
import { replaceNodeOuterHtml, sanitizeArtboardHtml } from '../../services/domEditor';

interface CodeEditorModalProps {
  open: boolean;
  initialScope: 'node' | 'artboard';
  onClose: () => void;
}

const SNIPPET_CHIPS = [
  'flex items-center justify-between gap-3',
  'grid grid-cols-2 gap-4',
  'rounded-2xl shadow-lg border border-slate-200',
  'bg-slate-900 text-white',
];

export const CodeEditorModal: React.FC<CodeEditorModalProps> = ({
  open,
  initialScope,
  onClose,
}) => {
  const projects = useCanvasStore((s) => s.projects);
  const activeProjectId = useCanvasStore((s) => s.activeProjectId);
  const selectedArtboardId = useCanvasStore((s) => s.selectedArtboardId);
  const selectedNode = useCanvasStore((s) => s.selectedNode);
  const updateArtboardHtml = useCanvasStore((s) => s.updateArtboardHtml);
  const pushHistory = useCanvasStore((s) => s.pushHistory);

  const activeProject = projects.find((p) => p.id === activeProjectId);
  const activeArtboard =
    activeProject?.artboards.find(
      (a) => a.id === (selectedNode?.artboardId || selectedArtboardId)
    ) || activeProject?.artboards[0];

  const [scope, setScope] = useState<'node' | 'artboard'>(initialScope);
  const [code, setCode] = useState('');
  const [appliedToast, setAppliedToast] = useState(false);

  useEffect(() => {
    if (!open) return;
    const effectiveScope =
      initialScope === 'node' && selectedNode ? 'node' : 'artboard';
    setScope(effectiveScope);
    if (effectiveScope === 'node' && selectedNode) {
      setCode(selectedNode.outerHTML);
    } else if (activeArtboard) {
      setCode(activeArtboard.htmlContent);
    }
  }, [open, initialScope, selectedNode, activeArtboard]);

  if (!open || !activeArtboard) return null;

  const handleScopeSwitch = (next: 'node' | 'artboard') => {
    if (next === 'node' && !selectedNode) return;
    setScope(next);
    setCode(next === 'node' && selectedNode ? selectedNode.outerHTML : activeArtboard.htmlContent);
  };

  const handleApply = () => {
    const cleaned = sanitizeArtboardHtml(code);
    pushHistory();
    if (scope === 'node' && selectedNode) {
      const nextHtml = replaceNodeOuterHtml(
        activeArtboard.htmlContent,
        selectedNode.nodeId,
        cleaned
      );
      updateArtboardHtml(activeArtboard.id, nextHtml);
    } else {
      updateArtboardHtml(activeArtboard.id, cleaned);
    }
    setAppliedToast(true);
    setTimeout(() => setAppliedToast(false), 1200);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-2 sm:p-6 bg-black/60 backdrop-blur-sm">
      <div className="w-full max-w-3xl h-[82vh] sm:h-[75vh] rounded-2xl bg-slate-950 text-slate-100 border border-slate-700 shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-4 py-3 border-b border-slate-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Code2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <h2 className="text-xs sm:text-sm font-bold truncate">
              Live HTML / Tailwind Editor — {activeArtboard.name}
            </h2>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <div className="flex p-0.5 rounded-lg bg-slate-900 border border-slate-800 text-[11px]">
              <button
                type="button"
                disabled={!selectedNode}
                onClick={() => handleScopeSwitch('node')}
                className={`px-2 py-1 rounded-md font-semibold disabled:opacity-35 ${
                  scope === 'node' ? 'bg-blue-600 text-white' : 'text-slate-400'
                }`}
              >
                Node {selectedNode ? `(${selectedNode.nodeId})` : ''}
              </button>
              <button
                type="button"
                onClick={() => handleScopeSwitch('artboard')}
                className={`px-2 py-1 rounded-md font-semibold ${
                  scope === 'artboard' ? 'bg-blue-600 text-white' : 'text-slate-400'
                }`}
              >
                Full Frame
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-800 hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Tailwind Quick Class Chips */}
        <div className="px-4 py-2 border-b border-slate-800/80 bg-slate-900/60 flex items-center gap-1.5 overflow-x-auto">
          <span className="text-[10px] font-semibold uppercase text-slate-500 shrink-0">
            Copy class:
          </span>
          {SNIPPET_CHIPS.map((chip) => (
            <button
              key={chip}
              type="button"
              onClick={() => void navigator.clipboard?.writeText(chip)}
              title="Copy Tailwind class"
              className="px-2 py-1 rounded-md bg-slate-800 hover:bg-slate-700 text-[10px] font-mono text-sky-300 shrink-0"
            >
              {chip}
            </button>
          ))}
        </div>

        {/* Code Textarea */}
        <textarea
          value={code}
          onChange={(e) => setCode(e.target.value)}
          onKeyDown={(e) => {
            if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
              e.preventDefault();
              handleApply();
            }
          }}
          spellCheck={false}
          className="flex-1 w-full p-4 bg-slate-950 text-emerald-300 font-mono text-xs leading-relaxed resize-none focus:outline-none select-text"
        />

        {/* Footer */}
        <div className="px-4 py-3 border-t border-slate-800 bg-slate-900/70 flex items-center justify-between gap-2">
          <span className="text-[11px] text-slate-400 hidden sm:inline">
            Shortcut: <kbd className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-200">Ctrl+Enter</kbd> untuk apply langsung ke canvas (sanitized + Undo-safe).
          </span>
          <div className="flex items-center gap-2 ml-auto">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 rounded-xl text-xs text-slate-300 hover:bg-slate-800"
            >
              Close
            </button>
            <button
              type="button"
              onClick={handleApply}
              className="flex items-center gap-1.5 px-4 py-1.5 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white"
            >
              {appliedToast ? (
                <>
                  <Check className="w-3.5 h-3.5" />
                  <span>Applied!</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Apply to Canvas</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
