import React, { useEffect, useState } from 'react';
import {
  Bot,
  CheckCircle2,
  Download,
  GitBranch,
  Globe,
  Loader2,
  Moon,
  PanelLeft,
  PanelRight,
  Play,
  Search,
  Server,
  Sun,
} from 'lucide-react';
import { useCanvasStore } from './store/useCanvasStore';
import { useAgentStore } from './store/useAgentStore';
import { t } from './i18n/translations';
import { ProjectSwitcher } from './components/ProjectSwitcher';
import { InfiniteCanvas } from './components/canvas/InfiniteCanvas';
import { VisualInspector } from './components/inspector/VisualInspector';
import { CommandPanel } from './components/ai/CommandPanel';
import { AgentSquadModal } from './components/ai/AgentSquadModal';
import { ContextualPrompt } from './components/ai/ContextualPrompt';
import { ExportModal } from './components/export/ExportModal';
import { PrototypePlayerModal } from './components/prototype/PrototypePlayerModal';
import { CommandPaletteModal } from './components/CommandPaletteModal';

export const App: React.FC = () => {
  const [mobileInspectorOpen, setMobileInspectorOpen] = useState(false);
  const [mobileCommandOpen, setMobileCommandOpen] = useState(false);

  const isHydrated = useCanvasStore((s) => s.isHydrated);
  const saveStatus = useCanvasStore((s) => s.saveStatus);
  const proxyOnline = useCanvasStore((s) => s.proxyOnline);
  const theme = useCanvasStore((s) => s.theme);
  const language = useCanvasStore((s) => s.language);
  const projects = useCanvasStore((s) => s.projects);
  const activeProjectId = useCanvasStore((s) => s.activeProjectId);
  const activeProject = projects.find((p) => p.id === activeProjectId);
  const hasArtboards = (activeProject?.artboards.length || 0) > 0;

  const selectedNode = useCanvasStore((s) => s.selectedNode);
  const hydrate = useCanvasStore((s) => s.hydrate);
  const checkProxyHealth = useCanvasStore((s) => s.checkProxyHealth);
  const toggleTheme = useCanvasStore((s) => s.toggleTheme);
  const toggleLanguage = useCanvasStore((s) => s.toggleLanguage);
  const setExportModalOpen = useCanvasStore((s) => s.setExportModalOpen);
  const prototypeMode = useCanvasStore((s) => s.prototypeMode);
  const setPrototypeMode = useCanvasStore((s) => s.setPrototypeMode);
  const setPreviewOpen = useCanvasStore((s) => s.setPreviewOpen);
  const setCommandPaletteOpen = useCanvasStore((s) => s.setCommandPaletteOpen);

  const hydrateAgents = useAgentStore((s) => s.hydrateAgents);
  const setSquadModalOpen = useAgentStore((s) => s.setSquadModalOpen);
  const demoMode = useAgentStore((s) => s.demoMode);
  const agents = useAgentStore((s) => s.agents);

  useEffect(() => {
    void hydrate();
    void hydrateAgents();
    void checkProxyHealth();
    const interval = setInterval(() => {
      void checkProxyHealth();
    }, 15000);
    return () => clearInterval(interval);
  }, [hydrate, hydrateAgents, checkProxyHealth]);

  // Auto-open inspector drawer on mobile when user taps a node
  useEffect(() => {
    if (selectedNode && window.innerWidth < 1024) {
      setMobileInspectorOpen(true);
    }
  }, [selectedNode]);

  if (!isHydrated) {
    return (
      <div className="w-full h-full flex items-center justify-center bg-slate-950 text-slate-200 gap-2 text-sm">
        <Loader2 className="w-4 h-4 animate-spin text-blue-500" />
        <span>Loading Tigma...</span>
      </div>
    );
  }

  return (
    <div className="w-full h-full flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Top Header */}
      <header className="h-12 px-2.5 sm:px-4 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md flex items-center justify-between gap-2 z-30 shrink-0">
        {/* Left: Mobile AI Toggle + Brand + Multi-Project Switcher */}
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={() => setMobileCommandOpen((v) => !v)}
            className="lg:hidden p-1.5 rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
            title="AI Command Center"
          >
            <PanelLeft className="w-4 h-4" />
          </button>

          <div className="flex items-center gap-2 shrink-0">
            <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-blue-600 to-indigo-600 text-white font-bold text-sm flex items-center justify-center shadow-sm">
              T
            </div>
            <span className="font-bold text-sm tracking-tight hidden sm:inline">Tigma</span>
          </div>

          <span className="text-slate-300 dark:text-slate-700 hidden sm:inline">/</span>
          <ProjectSwitcher />
        </div>

        {/* Right: Command Palette, AI Squad, Flow, Play, Export, Status, Lang, Theme */}
        <div className="flex items-center gap-1.5 shrink-0">
          {/* Command Palette Trigger (Ctrl+K) */}
          <button
            type="button"
            onClick={() => setCommandPaletteOpen(true)}
            title="Command Palette (Ctrl+K)"
            className="flex items-center gap-1 px-2 py-1.5 rounded-xl text-xs font-medium bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 transition-colors"
          >
            <Search className="w-3.5 h-3.5" />
            <span className="hidden md:inline text-[10px] font-mono opacity-70">⌘K</span>
          </button>

          {/* AI Squad Button */}
          <button
            type="button"
            onClick={() => setSquadModalOpen(true)}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white shadow-sm transition-colors"
          >
            <Bot className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">AI Squad</span>
            <span className="px-1.5 py-0.2 rounded-md bg-white/20 text-[10px]">
              {demoMode ? 'Demo' : agents.filter((a) => a.isEnabled).length}
            </span>
          </button>

          {/* Prototype Flow Toggle & Play Button */}
          <button
            type="button"
            onClick={() => setPrototypeMode(!prototypeMode)}
            title="Toggle Prototype Flow Arrows"
            className={`hidden sm:flex items-center gap-1 px-2 py-1.5 rounded-xl text-xs font-semibold transition-colors ${
              prototypeMode
                ? 'bg-blue-600/15 text-blue-600 dark:text-blue-400 border border-blue-500/30'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700'
            }`}
          >
            <GitBranch className="w-3.5 h-3.5" />
            <span className="hidden md:inline">Flow</span>
          </button>

          <button
            type="button"
            disabled={!hasArtboards}
            onClick={() => setPreviewOpen(true)}
            title="Play Interactive Prototype"
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 text-white shadow-sm transition-colors"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            <span className="hidden sm:inline">Play</span>
          </button>

          {/* Export Button */}
          <button
            type="button"
            onClick={() => setExportModalOpen(true)}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-semibold bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 transition-colors"
          >
            <Download className="w-3.5 h-3.5 text-emerald-500" />
            <span className="hidden sm:inline">Export</span>
          </button>

          {/* Save Status */}
          <div
            className="hidden xl:flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-slate-800/70"
            title={saveStatus === 'saving' ? t(language, 'saving') : t(language, 'saved')}
          >
            {saveStatus === 'saving' ? (
              <Loader2 className="w-3 h-3 animate-spin text-blue-500" />
            ) : (
              <CheckCircle2 className="w-3 h-3 text-emerald-500" />
            )}
            <span>{saveStatus === 'saving' ? t(language, 'saving') : t(language, 'saved')}</span>
          </div>

          {/* Local Proxy Status */}
          <div
            className={`hidden md:flex items-center gap-1.5 px-2 py-1 rounded-lg text-[11px] font-medium ${
              proxyOnline
                ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                : 'bg-amber-500/10 text-amber-600 dark:text-amber-400'
            }`}
            title={proxyOnline ? t(language, 'proxyOnline') : t(language, 'proxyOffline')}
          >
            <Server className="w-3 h-3" />
            <span className="hidden lg:inline">
              {proxyOnline ? t(language, 'proxyOnline') : t(language, 'proxyOffline')}
            </span>
          </div>

          {/* Language Toggle */}
          <button
            type="button"
            onClick={toggleLanguage}
            className="flex items-center gap-1 px-2 py-1.5 rounded-lg text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            title="Switch Language (ID / EN)"
          >
            <Globe className="w-3.5 h-3.5 text-blue-500" />
            <span className="hidden sm:inline">{language.toUpperCase()}</span>
          </button>

          {/* Theme Toggle */}
          <button
            type="button"
            onClick={toggleTheme}
            className="p-1.5 rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            title={theme === 'dark' ? 'Light Mode' : 'Dark Mode'}
          >
            {theme === 'dark' ? (
              <Sun className="w-4 h-4 text-amber-400" />
            ) : (
              <Moon className="w-4 h-4 text-slate-700" />
            )}
          </button>

          {/* Mobile / Tablet Inspector Drawer Toggle */}
          <button
            type="button"
            onClick={() => setMobileInspectorOpen((v) => !v)}
            className="lg:hidden p-1.5 rounded-lg text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            title={t(language, 'inspector')}
          >
            <PanelRight className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Main Workspace */}
      <div className="flex-1 flex min-h-0 relative overflow-hidden">
        {/* Desktop Left AI Command Center */}
        <div className="hidden lg:block h-full shrink-0">
          <CommandPanel />
        </div>

        {/* Mobile / Tablet Left Slide-over AI Command Center */}
        {mobileCommandOpen && (
          <div className="lg:hidden fixed inset-0 z-40 flex justify-start">
            <div className="h-full shadow-2xl">
              <CommandPanel onCloseMobile={() => setMobileCommandOpen(false)} />
            </div>
            <div
              className="flex-1 bg-black/40 backdrop-blur-[1px]"
              onClick={() => setMobileCommandOpen(false)}
            />
          </div>
        )}

        <InfiniteCanvas />

        {/* Desktop Right Inspector */}
        <div className="hidden lg:block h-full shrink-0">
          <VisualInspector />
        </div>

        {/* Mobile / Tablet Slide-over Inspector */}
        {mobileInspectorOpen && (
          <div className="lg:hidden fixed inset-0 z-40 flex justify-end">
            <div
              className="flex-1 bg-black/40 backdrop-blur-[1px]"
              onClick={() => setMobileInspectorOpen(false)}
            />
            <div className="h-full shadow-2xl">
              <VisualInspector onCloseMobile={() => setMobileInspectorOpen(false)} />
            </div>
          </div>
        )}
      </div>

      {/* Floating Contextual Revise & Modals */}
      <ContextualPrompt />
      <CommandPaletteModal />
      <AgentSquadModal />
      <ExportModal />
      <PrototypePlayerModal />
    </div>
  );
};

export default App;
