import React, { useEffect, useState } from 'react';
import { BookmarkPlus, Copy, Sparkles, Trash2 } from 'lucide-react';
import { useCanvasStore } from '../../store/useCanvasStore';
import {
  deleteNodeInArtboard,
  duplicateNodeInArtboard,
} from '../../services/domEditor';

export const QuickActionPill: React.FC = () => {
  const [dims, setDims] = useState<{ w: number; h: number } | null>(null);

  const selectedNode = useCanvasStore((s) => s.selectedNode);
  const projects = useCanvasStore((s) => s.projects);
  const activeProjectId = useCanvasStore((s) => s.activeProjectId);
  const contextualPromptOpen = useCanvasStore((s) => s.contextualPromptOpen);
  const setContextualPromptOpen = useCanvasStore((s) => s.setContextualPromptOpen);
  const updateArtboardHtml = useCanvasStore((s) => s.updateArtboardHtml);
  const pushHistory = useCanvasStore((s) => s.pushHistory);
  const selectNode = useCanvasStore((s) => s.selectNode);
  const saveSelectedAsComponent = useCanvasStore((s) => s.saveSelectedAsComponent);

  useEffect(() => {
    if (!selectedNode) {
      setDims(null);
      return;
    }
    try {
      const iframes = Array.from(document.querySelectorAll('iframe'));
      for (const iframe of iframes) {
        const doc = iframe.contentDocument;
        if (doc?.body?.getAttribute('data-tigma-artboard') === selectedNode.artboardId) {
          const el = doc.querySelector(
            `[data-node-id="${CSS.escape(selectedNode.nodeId)}"]`
          ) as HTMLElement | null;
          if (el) {
            const rect = el.getBoundingClientRect();
            setDims({ w: Math.round(rect.width), h: Math.round(rect.height) });
          }
          break;
        }
      }
    } catch {
      setDims(null);
    }
  }, [selectedNode]);

  if (!selectedNode || contextualPromptOpen) return null;

  const activeProject = projects.find((p) => p.id === activeProjectId);
  const activeArtboard = activeProject?.artboards.find(
    (a) => a.id === selectedNode.artboardId
  );
  if (!activeArtboard) return null;

  const handleDuplicate = () => {
    pushHistory();
    const { html } = duplicateNodeInArtboard(
      activeArtboard.htmlContent,
      selectedNode.nodeId
    );
    updateArtboardHtml(activeArtboard.id, html);
  };

  const handleDelete = () => {
    pushHistory();
    const nextHtml = deleteNodeInArtboard(
      activeArtboard.htmlContent,
      selectedNode.nodeId
    );
    updateArtboardHtml(activeArtboard.id, nextHtml);
    selectNode(null);
  };

  return (
    <div
      onPointerDown={(e) => e.stopPropagation()}
      className="absolute bottom-20 left-1/2 -translate-x-1/2 z-30 flex items-center gap-1 px-2 py-1 rounded-2xl bg-slate-900/95 text-white border border-slate-700/90 shadow-2xl backdrop-blur-md max-w-[94vw] overflow-x-auto"
    >
      <span className="px-2 py-0.5 rounded-lg bg-blue-600/30 text-blue-300 font-mono text-[10px] shrink-0">
        {selectedNode.nodeId}
      </span>

      {dims && (
        <span className="px-1.5 py-0.5 rounded bg-white/10 font-mono text-[10px] text-slate-300 shrink-0">
          {dims.w}×{dims.h}
        </span>
      )}

      <div className="w-px h-4 bg-slate-700 mx-0.5 shrink-0" />

      <button
        type="button"
        onClick={() => setContextualPromptOpen(true)}
        className="flex items-center gap-1 px-2 py-1 rounded-xl text-[11px] font-semibold bg-blue-600 hover:bg-blue-500 text-white shrink-0"
      >
        <Sparkles className="w-3 h-3" />
        <span>AI Revise</span>
      </button>

      <button
        type="button"
        onClick={handleDuplicate}
        title="Duplicate Element"
        className="p-1.5 rounded-xl text-slate-300 hover:bg-white/10 hover:text-white shrink-0"
      >
        <Copy className="w-3.5 h-3.5" />
      </button>

      <button
        type="button"
        onClick={() => {
          const name = window.prompt('Save as Component:', selectedNode.nodeId);
          if (name) void saveSelectedAsComponent(name);
        }}
        title="Save to Component Library"
        className="p-1.5 rounded-xl text-indigo-300 hover:bg-indigo-500/20 shrink-0"
      >
        <BookmarkPlus className="w-3.5 h-3.5" />
      </button>

      <button
        type="button"
        onClick={handleDelete}
        title="Delete Element"
        className="p-1.5 rounded-xl text-rose-400 hover:bg-rose-500/20 shrink-0"
      >
        <Trash2 className="w-3.5 h-3.5" />
      </button>
    </div>
  );
};
