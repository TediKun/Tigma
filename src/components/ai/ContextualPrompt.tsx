import React, { useState } from 'react';
import { Loader2, Sparkles, X } from 'lucide-react';
import { useCanvasStore } from '../../store/useCanvasStore';
import { reviseSelectedNode } from '../../services/orchestrator';

export const ContextualPrompt: React.FC = () => {
  const [instruction, setInstruction] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectedNode = useCanvasStore((s) => s.selectedNode);
  const contextualPromptOpen = useCanvasStore((s) => s.contextualPromptOpen);
  const setContextualPromptOpen = useCanvasStore((s) => s.setContextualPromptOpen);

  if (!contextualPromptOpen || !selectedNode) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!instruction.trim() || loading) return;
    setLoading(true);
    setError(null);
    try {
      await reviseSelectedNode(
        selectedNode.artboardId,
        selectedNode.nodeId,
        selectedNode.outerHTML,
        instruction.trim()
      );
      setInstruction('');
      setContextualPromptOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal merevisi elemen.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed bottom-20 left-1/2 -translate-x-1/2 z-40 w-[92vw] max-w-md rounded-2xl bg-white dark:bg-slate-900 border border-blue-500/40 shadow-2xl p-3 space-y-2">
      <div className="flex items-center justify-between text-xs">
        <div className="flex items-center gap-1.5">
          <Sparkles className="w-3.5 h-3.5 text-blue-500" />
          <span className="font-semibold text-slate-800 dark:text-slate-100">
            AI Contextual Revise
          </span>
          <code className="px-1.5 py-0.5 rounded bg-blue-500/10 text-blue-600 dark:text-blue-400 font-mono text-[10px]">
            {selectedNode.nodeId}
          </code>
        </div>
        <button
          type="button"
          onClick={() => setContextualPromptOpen(false)}
          className="p-1 rounded-lg text-slate-400 hover:text-slate-600"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      <form onSubmit={handleSubmit} className="flex gap-2">
        <input
          type="text"
          autoFocus
          value={instruction}
          onChange={(e) => setInstruction(e.target.value)}
          placeholder="Contoh: Ubah card ini jadi dark mode + tambah badge Diskon 20%"
          className="flex-1 px-3 py-2 rounded-xl text-xs bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500"
        />
        <button
          type="submit"
          disabled={!instruction.trim() || loading}
          className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white flex items-center gap-1.5 shrink-0"
        >
          {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
          <span>Apply</span>
        </button>
      </form>

      {error && (
        <p className="text-[11px] text-red-500">{error}</p>
      )}
    </div>
  );
};
