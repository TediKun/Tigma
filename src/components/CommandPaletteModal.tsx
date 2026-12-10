import React, { useEffect, useMemo, useState } from 'react';
import {
  Bot,
  Download,
  Gauge,
  Layers,
  Map as MapIcon,
  Monitor,
  Moon,
  Play,
  Redo2,
  Search,
  Smartphone,
  Sun,
  Tablet,
  Undo2,
  X,
} from 'lucide-react';
import { useCanvasStore } from '../store/useCanvasStore';
import { useAgentStore } from '../store/useAgentStore';

interface CommandItem {
  id: string;
  label: string;
  group: string;
  icon: React.ReactNode;
  run: () => void;
}

export const CommandPaletteModal: React.FC = () => {
  const [query, setQuery] = useState('');
  const [activeIdx, setActiveIdx] = useState(0);

  const open = useCanvasStore((s) => s.commandPaletteOpen);
  const setOpen = useCanvasStore((s) => s.setCommandPaletteOpen);
  const projects = useCanvasStore((s) => s.projects);
  const activeProjectId = useCanvasStore((s) => s.activeProjectId);
  const theme = useCanvasStore((s) => s.theme);
  const performanceMode = useCanvasStore((s) => s.performanceMode);
  const showMiniMap = useCanvasStore((s) => s.showMiniMap);

  const focusArtboard = useCanvasStore((s) => s.focusArtboard);
  const addArtboard = useCanvasStore((s) => s.addArtboard);
  const setPreviewOpen = useCanvasStore((s) => s.setPreviewOpen);
  const setExportModalOpen = useCanvasStore((s) => s.setExportModalOpen);
  const toggleTheme = useCanvasStore((s) => s.toggleTheme);
  const togglePerformanceMode = useCanvasStore((s) => s.togglePerformanceMode);
  const toggleMiniMap = useCanvasStore((s) => s.toggleMiniMap);
  const undo = useCanvasStore((s) => s.undo);
  const redo = useCanvasStore((s) => s.redo);
  const setSquadModalOpen = useAgentStore((s) => s.setSquadModalOpen);

  // Global Ctrl+K / Cmd+K shortcut
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen(!useCanvasStore.getState().commandPaletteOpen);
      } else if (e.key === 'Escape' && useCanvasStore.getState().commandPaletteOpen) {
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [setOpen]);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActiveIdx(0);
    }
  }, [open]);

  const activeProject = projects.find((p) => p.id === activeProjectId);

  const items = useMemo<CommandItem[]>(() => {
    const base: CommandItem[] = [
      {
        id: 'play-proto',
        label: 'Play Interactive Prototype',
        group: 'Actions',
        icon: <Play className="w-3.5 h-3.5 text-emerald-500" />,
        run: () => setPreviewOpen(true),
      },
      {
        id: 'ai-squad',
        label: 'Open AI Squad Manager (BYOK & Demo)',
        group: 'Actions',
        icon: <Bot className="w-3.5 h-3.5 text-blue-500" />,
        run: () => setSquadModalOpen(true),
      },
      {
        id: 'export',
        label: 'Export PNG / SVG / HTML / JSX / Prototype',
        group: 'Actions',
        icon: <Download className="w-3.5 h-3.5 text-indigo-500" />,
        run: () => setExportModalOpen(true),
      },
      {
        id: 'add-mobile',
        label: 'Add Mobile Frame (390×844)',
        group: 'Create',
        icon: <Smartphone className="w-3.5 h-3.5 text-blue-500" />,
        run: () => addArtboard('mobile'),
      },
      {
        id: 'add-tablet',
        label: 'Add Tablet Frame (768×1024)',
        group: 'Create',
        icon: <Tablet className="w-3.5 h-3.5 text-indigo-500" />,
        run: () => addArtboard('tablet'),
      },
      {
        id: 'add-desktop',
        label: 'Add Desktop Frame (1440×900)',
        group: 'Create',
        icon: <Monitor className="w-3.5 h-3.5 text-emerald-500" />,
        run: () => addArtboard('desktop'),
      },
      {
        id: 'toggle-minimap',
        label: `${showMiniMap ? 'Hide' : 'Show'} Canvas Mini-Map`,
        group: 'View',
        icon: <MapIcon className="w-3.5 h-3.5 text-sky-500" />,
        run: () => toggleMiniMap(),
      },
      {
        id: 'toggle-perf',
        label: `${performanceMode ? 'Disable' : 'Enable'} 60 FPS Performance Mode`,
        group: 'View',
        icon: <Gauge className="w-3.5 h-3.5 text-emerald-500" />,
        run: () => togglePerformanceMode(),
      },
      {
        id: 'toggle-theme',
        label: `Switch to ${theme === 'dark' ? 'Light' : 'Dark'} Mode`,
        group: 'View',
        icon:
          theme === 'dark' ? (
            <Sun className="w-3.5 h-3.5 text-amber-400" />
          ) : (
            <Moon className="w-3.5 h-3.5 text-slate-600" />
          ),
        run: () => toggleTheme(),
      },
      {
        id: 'undo',
        label: 'Undo Last Change (Ctrl+Z)',
        group: 'Edit',
        icon: <Undo2 className="w-3.5 h-3.5 text-slate-400" />,
        run: () => undo(),
      },
      {
        id: 'redo',
        label: 'Redo Change (Ctrl+Shift+Z)',
        group: 'Edit',
        icon: <Redo2 className="w-3.5 h-3.5 text-slate-400" />,
        run: () => redo(),
      },
    ];

    const frameItems: CommandItem[] = (activeProject?.artboards || []).map((ab) => ({
      id: `jump-${ab.id}`,
      label: `Jump to Artboard: ${ab.name} (${ab.width}×${ab.height})`,
      group: 'Artboards',
      icon: <Layers className="w-3.5 h-3.5 text-blue-400" />,
      run: () => focusArtboard(ab.id),
    }));

    return [...frameItems, ...base];
  }, [
    activeProject,
    theme,
    performanceMode,
    showMiniMap,
    focusArtboard,
    addArtboard,
    setPreviewOpen,
    setExportModalOpen,
    toggleTheme,
    togglePerformanceMode,
    toggleMiniMap,
    undo,
    redo,
    setSquadModalOpen,
  ]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (i) => i.label.toLowerCase().includes(q) || i.group.toLowerCase().includes(q)
    );
  }, [items, query]);

  if (!open) return null;

  const execute = (item: CommandItem) => {
    setOpen(false);
    item.run();
  };

  return (
    <div
      onClick={() => setOpen(false)}
      className="fixed inset-0 z-50 flex items-start justify-center pt-16 sm:pt-24 p-3 bg-black/50 backdrop-blur-sm"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden"
      >
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2.5">
          <Search className="w-4 h-4 text-slate-400 shrink-0" />
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIdx(0);
            }}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                setActiveIdx((i) => Math.min(filtered.length - 1, i + 1));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setActiveIdx((i) => Math.max(0, i - 1));
              } else if (e.key === 'Enter' && filtered[activeIdx]) {
                e.preventDefault();
                execute(filtered[activeIdx]);
              }
            }}
            placeholder="Cari Artboard atau jalankan perintah (Ctrl+K)..."
            className="flex-1 bg-transparent text-xs sm:text-sm text-slate-900 dark:text-slate-100 focus:outline-none"
          />
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="p-1 rounded-lg text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-72 overflow-y-auto p-2 space-y-0.5">
          {filtered.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-400">
              Tidak ada perintah yang cocok.
            </p>
          ) : (
            filtered.map((item, idx) => (
              <button
                key={item.id}
                type="button"
                onClick={() => execute(item)}
                onMouseEnter={() => setActiveIdx(idx)}
                className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-xs text-left transition-colors ${
                  idx === activeIdx
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="shrink-0">{item.icon}</span>
                  <span className="truncate font-medium">{item.label}</span>
                </div>
                <span
                  className={`text-[10px] shrink-0 ${
                    idx === activeIdx ? 'text-blue-100' : 'text-slate-400'
                  }`}
                >
                  {item.group}
                </span>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
