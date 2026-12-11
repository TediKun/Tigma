import React, { useEffect, useState } from 'react';
import {
  Bot,
  Check,
  Download,
  GitBranch,
  Globe,
  Loader2,
  Moon,
  PanelLeft,
  PanelRight,
  Play,
  Search,
  Sun,
} from 'lucide-react';
import { useCanvasStore } from './store/useCanvasStore';
import { useAgentStore } from './store/useAgentStore';
import { useChatStore } from './store/useChatStore';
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
  const agents = useAgentStore((s) => s.agents);
  const enabledAgentCount = agents.filter((a) => a.isEnabled).length;

  const hydrateChat = useChatStore((s) => s.hydrateChat);

  useEffect(() => {
    void hydrate();
    void hydrateAgents();
    void hydrateChat();
    void checkProxyHealth();
    const interval = setInterval(() => {
      void checkProxyHealth();
    }, 15000);
    return () => clearInterval(interval);
  }, [hydrate, hydrateAgents, hydrateChat, checkProxyHealth]);

  // Auto-open inspector drawer on mobile when user taps a node
  useEffect(() => {
    if (selectedNode && window.innerWidth < 1024) {
      setMobileInspectorOpen(true);
    }
  }, [selectedNode]);

  if (!isHydrated) {
    return (
      <div className="w-full h-full flex items-center justify-center bg-[#111113] text-zinc-300 gap-2 text-xs font-medium">
        <Loader2 className="w-3.5 h-3.5 animate-spin text-zinc-400" />
        <span>Memuat Tigma...</span>
      </div>
    );
  }

  return (
    <div className="w-full h-full flex flex-col bg-[#f3f3f5] dark:bg-[#111113] text-zinc-900 dark:text-zinc-100">
      {/* Studio Top Bar — Minimal, Neutral, Architectural */}
      <header className="h-11 px-2.5 sm:px-3.5 border-b border-zinc-200 dark:border-zinc-800/90 bg-white dark:bg-[#161618] flex items-center justify-between gap-2 z-30 shrink-0">
        {/* Left: Mobile Chat Toggle + Brand + Project Switcher */}
        <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
          <button
            type="button"
            onClick={() => setMobileCommandOpen((v) => !v)}
            className="lg:hidden p-1.5 rounded-md text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
            title="AI Chat"
          >
            <PanelLeft className="w-4 h-4" />
          </button>

          <div className="flex items-center gap-2 shrink-0">
            <div className="w-6 h-6 rounded-md bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 font-semibold text-xs flex items-center justify-center tracking-tight">
              T
            </div>
            <span className="font-semibold text-[13px] tracking-tight hidden sm:inline text-zinc-900 dark:text-zinc-100">
              Tigma
            </span>
          </div>

          <span className="text-zinc-300 dark:text-zinc-700 hidden sm:inline text-xs">/</span>
          <ProjectSwitcher />
        </div>

        {/* Right: Quiet Controls + Crisp Primary Actions */}
        <div className="flex items-center gap-1 shrink-0">
          {/* Save & Proxy Status (Subtle dot indicator) */}
          <div
            className="hidden xl:flex items-center gap-1.5 px-2 py-1 text-[11px] text-zinc-500 dark:text-zinc-400"
            title={
              proxyOnline
                ? `${t(language, 'saved')} · ${t(language, 'proxyOnline')}`
                : t(language, 'proxyOffline')
            }
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                proxyOnline ? 'bg-emerald-500' : 'bg-amber-500'
              }`}
            />
            {saveStatus === 'saving' ? (
              <Loader2 className="w-3 h-3 animate-spin" />
            ) : (
              <Check className="w-3 h-3 text-zinc-400" />
            )}
            <span>{saveStatus === 'saving' ? t(language, 'saving') : t(language, 'saved')}</span>
          </div>

          {/* Command Palette (Ctrl+K) */}
          <button
            type="button"
            onClick={() => setCommandPaletteOpen(true)}
            title="Command Palette (Ctrl+K)"
            className="flex items-center gap-1 px-2 py-1 rounded-md text-xs text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800/80 transition-colors"
          >
            <Search className="w-3.5 h-3.5" />
            <span className="hidden md:inline text-[10px] font-mono text-zinc-400">⌘K</span>
          </button>

          {/* AI Squad */}
          <button
            type="button"
            onClick={() => setSquadModalOpen(true)}
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium border border-zinc-200 dark:border-zinc-700/80 bg-zinc-50 dark:bg-zinc-800/60 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-800 dark:text-zinc-100 transition-colors"
          >
            <Bot className="w-3.5 h-3.5 text-zinc-500 dark:text-zinc-400" />
            <span className="hidden sm:inline">AI Squad</span>
            <span
              className={`text-[10px] font-mono px-1 rounded ${
                enabledAgentCount > 0
                  ? 'bg-zinc-200/80 dark:bg-zinc-700 text-zinc-800 dark:text-zinc-200'
                  : 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
              }`}
            >
              {enabledAgentCount}
            </span>
          </button>

          {/* Prototype Flow Toggle */}
          <button
            type="button"
            onClick={() => setPrototypeMode(!prototypeMode)}
            title="Prototype Flow"
            className={`hidden sm:flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium transition-colors ${
              prototypeMode
                ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800/80'
            }`}
          >
            <GitBranch className="w-3.5 h-3.5" />
            <span className="hidden md:inline">Flow</span>
          </button>

          {/* Play Prototype */}
          <button
            type="button"
            disabled={!hasArtboards}
            onClick={() => setPreviewOpen(true)}
            title="Preview Prototype"
            className="flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-100 dark:hover:bg-zinc-200 disabled:opacity-35 text-white dark:text-zinc-900 transition-colors"
          >
            <Play className="w-3 h-3 fill-current" />
            <span className="hidden sm:inline">Play</span>
          </button>

          {/* Export */}
          <button
            type="button"
            onClick={() => setExportModalOpen(true)}
            title="Export"
            className="flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800/80 transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            <span className="hidden md:inline">Export</span>
          </button>

          <div className="w-px h-4 bg-zinc-200 dark:bg-zinc-800 mx-0.5 hidden sm:block" />

          {/* Language Toggle */}
          <button
            type="button"
            onClick={toggleLanguage}
            className="flex items-center gap-1 px-1.5 py-1 rounded-md text-[11px] font-medium text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800/80 transition-colors"
            title="Switch Language (ID / EN)"
          >
            <Globe className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{language.toUpperCase()}</span>
          </button>

          {/* Theme Toggle */}
          <button
            type="button"
            onClick={toggleTheme}
            className="p-1.5 rounded-md text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800/80 transition-colors"
            title={theme === 'dark' ? 'Light Mode' : 'Dark Mode'}
          >
            {theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
          </button>

          {/* Mobile / Tablet Inspector Drawer Toggle */}
          <button
            type="button"
            onClick={() => setMobileInspectorOpen((v) => !v)}
            className="lg:hidden p-1.5 rounded-md text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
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
              className="flex-1 bg-black/45"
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
              className="flex-1 bg-black/45"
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
