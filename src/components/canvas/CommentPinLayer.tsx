import React, { useState } from 'react';
import { Check, Loader2, Sparkles, Trash2, X } from 'lucide-react';
import { useCanvasStore } from '../../store/useCanvasStore';
import { resolveCommentWithAI } from '../../services/orchestrator';

interface CommentPinLayerProps {
  zoom: number;
}

export const CommentPinLayer: React.FC<CommentPinLayerProps> = ({ zoom }) => {
  const [openId, setOpenId] = useState<string | null>(null);
  const [resolvingId, setResolvingId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const projects = useCanvasStore((s) => s.projects);
  const activeProjectId = useCanvasStore((s) => s.activeProjectId);
  const toggleCommentResolved = useCanvasStore((s) => s.toggleCommentResolved);
  const deleteComment = useCanvasStore((s) => s.deleteComment);

  const activeProject = projects.find((p) => p.id === activeProjectId);
  const comments = activeProject?.comments || [];

  if (comments.length === 0) return null;

  const invScale = Math.min(1.8, Math.max(0.75, 1 / zoom));

  return (
    <div className="pointer-events-none absolute inset-0 z-40 overflow-visible">
      {comments.map((cmt, idx) => {
        const isOpen = openId === cmt.id;
        return (
          <div
            key={cmt.id}
            style={{
              position: 'absolute',
              left: 0,
              top: 0,
              transform: `translate3d(${cmt.x}px, ${cmt.y}px, 0) scale(${invScale})`,
              transformOrigin: 'top left',
            }}
            onPointerDown={(e) => e.stopPropagation()}
            className="pointer-events-auto"
          >
            {/* Pin Badge */}
            <button
              type="button"
              onClick={() => {
                setOpenId(isOpen ? null : cmt.id);
                setErrorMsg(null);
              }}
              title={cmt.text}
              className={`w-7 h-7 rounded-full rounded-tl-none flex items-center justify-center text-[11px] font-bold text-white shadow-lg border-2 border-white transition-transform hover:scale-110 ${
                cmt.resolved ? 'bg-emerald-500' : 'bg-amber-500'
              }`}
            >
              {cmt.resolved ? <Check className="w-3.5 h-3.5" /> : idx + 1}
            </button>

            {/* Popover Card */}
            {isOpen && (
              <div className="mt-2 w-64 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl p-3 space-y-2.5 text-slate-800 dark:text-slate-100">
                <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  <span>
                    Comment #{idx + 1} {cmt.resolved ? '· Resolved' : ''}
                  </span>
                  <button
                    type="button"
                    onClick={() => setOpenId(null)}
                    className="p-0.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                <p className="text-xs leading-relaxed break-words">{cmt.text}</p>

                {errorMsg && (
                  <p className="text-[11px] text-red-500">{errorMsg}</p>
                )}

                <div className="flex flex-col gap-1.5 pt-1 border-t border-slate-200 dark:border-slate-800">
                  {!cmt.resolved && (
                    <button
                      type="button"
                      disabled={resolvingId === cmt.id}
                      onClick={async () => {
                        setResolvingId(cmt.id);
                        setErrorMsg(null);
                        try {
                          await resolveCommentWithAI(cmt.id);
                        } catch (err) {
                          setErrorMsg(
                            err instanceof Error ? err.message : 'Gagal resolve dengan AI.'
                          );
                        } finally {
                          setResolvingId(null);
                        }
                      }}
                      className="w-full flex items-center justify-center gap-1.5 py-1.5 px-2.5 rounded-xl text-[11px] font-semibold bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white"
                    >
                      {resolvingId === cmt.id ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <Sparkles className="w-3 h-3" />
                      )}
                      <span>Resolve with AI</span>
                    </button>
                  )}

                  <div className="flex items-center justify-between gap-1.5">
                    <button
                      type="button"
                      onClick={() => toggleCommentResolved(cmt.id)}
                      className="flex-1 flex items-center justify-center gap-1 py-1.5 rounded-lg text-[11px] font-medium bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700"
                    >
                      <Check className="w-3 h-3 text-emerald-500" />
                      <span>{cmt.resolved ? 'Reopen' : 'Mark Done'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        deleteComment(cmt.id);
                        setOpenId(null);
                      }}
                      className="p-1.5 rounded-lg text-red-500 hover:bg-red-500/10"
                      title="Delete Comment"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
};
