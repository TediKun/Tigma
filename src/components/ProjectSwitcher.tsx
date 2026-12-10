import React, { useState } from 'react';
import {
  Check,
  ChevronDown,
  Copy,
  FolderKanban,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react';
import { useCanvasStore } from '../store/useCanvasStore';
import { t } from '../i18n/translations';

export const ProjectSwitcher: React.FC = () => {
  const [open, setOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState('');
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');

  const language = useCanvasStore((s) => s.language);
  const projects = useCanvasStore((s) => s.projects);
  const activeProjectId = useCanvasStore((s) => s.activeProjectId);
  const selectProject = useCanvasStore((s) => s.selectProject);
  const createProject = useCanvasStore((s) => s.createProject);
  const renameProject = useCanvasStore((s) => s.renameProject);
  const duplicateProject = useCanvasStore((s) => s.duplicateProject);
  const deleteProject = useCanvasStore((s) => s.deleteProject);

  const activeProject = projects.find((p) => p.id === activeProjectId);

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    createProject(newName.trim());
    setNewName('');
    setCreating(false);
    setOpen(false);
  };

  const handleRenameSubmit = (e: React.FormEvent, id: string) => {
    e.preventDefault();
    if (renameValue.trim()) {
      renameProject(id, renameValue.trim());
    }
    setRenamingId(null);
  };

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex items-center gap-2 px-2.5 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800/80 hover:bg-slate-200 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 text-xs font-medium transition-colors max-w-[180px] sm:max-w-[240px]"
      >
        <FolderKanban className="w-3.5 h-3.5 text-blue-500 shrink-0" />
        <span className="truncate">{activeProject?.name || 'Tigma Project'}</span>
        <ChevronDown className="w-3.5 h-3.5 opacity-60 shrink-0" />
      </button>

      {open && (
        <>
          <div
            className="fixed inset-0 z-30"
            onClick={() => {
              setOpen(false);
              setCreating(false);
              setRenamingId(null);
            }}
          />
          <div className="absolute left-0 top-full mt-2 z-40 w-72 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl p-2 space-y-2">
            <div className="flex items-center justify-between px-2 py-1">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                {t(language, 'projects')} ({projects.length})
              </span>
              <button
                type="button"
                onClick={() => setCreating((v) => !v)}
                className="flex items-center gap-1 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{t(language, 'newProject')}</span>
              </button>
            </div>

            {creating && (
              <form onSubmit={handleCreate} className="px-1 flex gap-1.5">
                <input
                  type="text"
                  autoFocus
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder={t(language, 'projectNamePlaceholder')}
                  className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg text-xs bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-300 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
                <button
                  type="submit"
                  className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-blue-600 text-white hover:bg-blue-700"
                >
                  {t(language, 'create')}
                </button>
              </form>
            )}

            <div className="max-h-64 overflow-y-auto space-y-1">
              {projects.map((proj) => {
                const isActive = proj.id === activeProjectId;
                const isRenaming = renamingId === proj.id;

                return (
                  <div
                    key={proj.id}
                    className={`group flex items-center justify-between gap-1 px-2 py-1.5 rounded-xl text-xs transition-colors ${
                      isActive
                        ? 'bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300'
                        : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    {isRenaming ? (
                      <form
                        onSubmit={(e) => handleRenameSubmit(e, proj.id)}
                        className="flex-1 flex items-center gap-1"
                      >
                        <input
                          type="text"
                          autoFocus
                          value={renameValue}
                          onChange={(e) => setRenameValue(e.target.value)}
                          className="flex-1 min-w-0 px-2 py-1 rounded bg-white dark:bg-slate-950 border border-blue-500 text-xs focus:outline-none"
                        />
                        <button
                          type="submit"
                          className="p-1 rounded bg-blue-600 text-white"
                        >
                          <Check className="w-3 h-3" />
                        </button>
                      </form>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            selectProject(proj.id);
                            setOpen(false);
                          }}
                          className="flex-1 min-w-0 text-left truncate font-medium"
                        >
                          {proj.name}
                          <span className="block text-[10px] opacity-60 font-normal">
                            {proj.artboards.length} artboard
                            {proj.artboards.length === 1 ? '' : 's'}
                          </span>
                        </button>
                        <div className="flex items-center gap-0.5 opacity-75 group-hover:opacity-100">
                          <button
                            type="button"
                            title={t(language, 'renameProject')}
                            onClick={() => {
                              setRenamingId(proj.id);
                              setRenameValue(proj.name);
                            }}
                            className="p-1 rounded hover:bg-black/10 dark:hover:bg-white/10"
                          >
                            <Pencil className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            title={t(language, 'duplicateProject')}
                            onClick={() => duplicateProject(proj.id)}
                            className="p-1 rounded hover:bg-black/10 dark:hover:bg-white/10"
                          >
                            <Copy className="w-3 h-3" />
                          </button>
                          {projects.length > 1 && (
                            <button
                              type="button"
                              title={t(language, 'deleteProject')}
                              onClick={async () => {
                                if (window.confirm(t(language, 'confirmDeleteProject'))) {
                                  await deleteProject(proj.id);
                                }
                              }}
                              className="p-1 rounded text-red-500 hover:bg-red-500/10"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </>
      )}
    </div>
  );
};
