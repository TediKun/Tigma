import { create } from 'zustand';
import type {
  Artboard,
  CanvasComment,
  CanvasTool,
  Language,
  Project,
  ProjectCheckpoint,
  PrototypeLink,
  SavedComponent,
  SelectedNodeInfo,
  ThemeMode,
} from '../types';
import {
  createNewProject,
  deleteComponentFromDb,
  deleteProjectFromDb,
  getSetting,
  loadAllComponents,
  loadAllProjects,
  saveComponentToDb,
  saveProjectToDb,
  setSetting,
} from '../services/db';
import {
  escapeHtml,
  extractNodeInfo,
  insertRawHtmlIntoArtboard,
} from '../services/domEditor';

const MIN_ZOOM = 0.1;
const MAX_ZOOM = 3.0;

const saveTimers = new Map<string, ReturnType<typeof setTimeout>>();

function clampZoom(z: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Number(z.toFixed(4))));
}

interface CanvasState {
  // Initialization & Persistence
  isHydrated: boolean;
  saveStatus: 'saved' | 'saving';
  proxyOnline: boolean;

  // UI Preferences
  theme: ThemeMode;
  language: Language;
  performanceMode: boolean;
  showMiniMap: boolean;
  commandPaletteOpen: boolean;
  cameraRequest: { artboardId: string; nonce: number } | null;

  // Multi-Project & Component Library
  projects: Project[];
  activeProjectId: string | null;
  savedComponents: SavedComponent[];

  // Viewport & Tool
  panX: number;
  panY: number;
  zoom: number;
  activeTool: CanvasTool;

  // Selection
  selectedArtboardId: string | null;
  selectedNode: SelectedNodeInfo | null;

  // Modals & Contextual Prompt
  exportModalOpen: boolean;
  contextualPromptOpen: boolean;
  prototypeMode: boolean;
  previewOpen: boolean;

  // Undo / Redo History (max 50 snapshots of artboards)
  historyPast: Artboard[][];
  historyFuture: Artboard[][];

  // Actions
  hydrate: () => Promise<void>;
  checkProxyHealth: () => Promise<void>;
  setTheme: (theme: ThemeMode) => void;
  toggleTheme: () => void;
  setLanguage: (lang: Language) => void;
  toggleLanguage: () => void;
  togglePerformanceMode: () => void;
  toggleMiniMap: () => void;
  setCommandPaletteOpen: (open: boolean) => void;
  focusArtboard: (artboardId: string) => void;
  setExportModalOpen: (open: boolean) => void;
  setContextualPromptOpen: (open: boolean) => void;
  setPrototypeMode: (enabled: boolean) => void;
  setPreviewOpen: (open: boolean) => void;
  setPrototypeLink: (
    sourceArtboardId: string,
    sourceNodeId: string,
    targetArtboardId: string | null,
    transition?: PrototypeLink['transition']
  ) => void;
  removePrototypeLink: (linkId: string) => void;

  // Project Actions
  selectProject: (projectId: string) => void;
  createProject: (name: string) => void;
  importProject: (project: Project) => void;
  renameProject: (projectId: string, newName: string) => void;
  duplicateProject: (projectId: string) => void;
  deleteProject: (projectId: string) => Promise<boolean>;

  // History Actions
  pushHistory: () => void;
  undo: () => void;
  redo: () => void;

  // Viewport Actions
  setViewport: (panX: number, panY: number, zoom?: number) => void;
  panBy: (dx: number, dy: number) => void;
  zoomAt: (newZoom: number, focalX: number, focalY: number) => void;
  setActiveTool: (tool: CanvasTool) => void;
  fitToScreen: (viewportWidth: number, viewportHeight: number) => void;

  // Artboard & Selection Actions
  selectArtboard: (artboardId: string | null) => void;
  selectNode: (node: SelectedNodeInfo | null) => void;
  addArtboard: (preset: 'mobile' | 'tablet' | 'desktop') => void;
  addArtboardsBatch: (artboards: Artboard[], designTokens?: Project['designTokens']) => void;
  moveArtboard: (artboardId: string, x: number, y: number) => void;
  deleteArtboard: (artboardId: string) => void;
  updateArtboardHtml: (artboardId: string, htmlContent: string) => void;
  updateArtboardMeta: (
    artboardId: string,
    patch: Partial<Pick<Artboard, 'name' | 'width' | 'height'>>
  ) => void;
  setArtboardLock: (artboardId: string, agentId: string | null) => void;
  updateDesignTokens: (patch: Partial<Project['designTokens']>) => void;
  saveSelectedAsComponent: (name: string) => Promise<void>;
  insertSavedComponent: (componentId: string) => void;
  deleteSavedComponent: (componentId: string) => Promise<void>;
  createCheckpoint: (name: string) => void;
  restoreCheckpoint: (checkpointId: string) => void;
  deleteCheckpoint: (checkpointId: string) => void;
  addComment: (input: Omit<CanvasComment, 'id' | 'resolved' | 'createdAt'>) => void;
  toggleCommentResolved: (commentId: string) => void;
  deleteComment: (commentId: string) => void;
}

function scheduleProjectSave(
  get: () => CanvasState,
  set: (partial: Partial<CanvasState>) => void,
  project: Project
) {
  set({ saveStatus: 'saving' });
  const prevTimer = saveTimers.get(project.id);
  if (prevTimer) clearTimeout(prevTimer);
  const nextTimer = setTimeout(async () => {
    saveTimers.delete(project.id);
    try {
      await saveProjectToDb(project);
      if (get().activeProjectId === project.id) {
        set({ saveStatus: 'saved' });
      }
    } catch (err) {
      console.error('[Tigma] Failed to auto-save project:', err);
    }
  }, 500);
  saveTimers.set(project.id, nextTimer);
}

export const useCanvasStore = create<CanvasState>((set, get) => ({
  isHydrated: false,
  saveStatus: 'saved',
  proxyOnline: false,

  theme: 'dark',
  language: 'id',
  performanceMode: false,
  showMiniMap: false,
  commandPaletteOpen: false,
  cameraRequest: null,

  projects: [],
  activeProjectId: null,
  savedComponents: [],

  panX: 40,
  panY: 40,
  zoom: 0.72,
  activeTool: 'select',

  selectedArtboardId: null,
  selectedNode: null,

  exportModalOpen: false,
  contextualPromptOpen: false,
  prototypeMode: false,
  previewOpen: false,

  historyPast: [],
  historyFuture: [],

  hydrate: async () => {
    try {
      const [savedTheme, savedLang, savedActiveId, savedPerf, storedComponents] = await Promise.all([
        getSetting('theme'),
        getSetting('language'),
        getSetting('activeProjectId'),
        getSetting('performanceMode'),
        loadAllComponents(),
      ]);

      const theme: ThemeMode = savedTheme === 'light' ? 'light' : 'dark';
      const language: Language = savedLang === 'en' ? 'en' : 'id';
      const performanceMode = savedPerf === 'true';

      document.documentElement.classList.toggle('dark', theme === 'dark');

      let projects = await loadAllProjects();
      if (projects.length === 0) {
        const starter = createNewProject('Coffee POS Starter', true);
        await saveProjectToDb(starter);
        projects = [starter];
      }

      const activeId =
        savedActiveId && projects.some((p) => p.id === savedActiveId)
          ? savedActiveId
          : projects[0].id;

      set({
        isHydrated: true,
        theme,
        language,
        performanceMode,
        projects,
        activeProjectId: activeId,
        savedComponents: storedComponents,
        saveStatus: 'saved',
      });
    } catch (err) {
      console.error('[Tigma] Hydrate error:', err);
      const fallback = createNewProject('Coffee POS Starter', true);
      set({
        isHydrated: true,
        projects: [fallback],
        activeProjectId: fallback.id,
      });
    }
  },

  checkProxyHealth: async () => {
    try {
      const res = await fetch('/api/health', { cache: 'no-store' });
      set({ proxyOnline: res.ok });
    } catch {
      set({ proxyOnline: false });
    }
  },

  setTheme: (theme) => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    set({ theme });
    void setSetting('theme', theme);
  },

  toggleTheme: () => {
    const next: ThemeMode = get().theme === 'dark' ? 'light' : 'dark';
    get().setTheme(next);
  },

  setLanguage: (language) => {
    set({ language });
    void setSetting('language', language);
  },

  toggleLanguage: () => {
    const next: Language = get().language === 'id' ? 'en' : 'id';
    get().setLanguage(next);
  },

  togglePerformanceMode: () => {
    const next = !get().performanceMode;
    set({ performanceMode: next });
    void setSetting('performanceMode', String(next));
  },

  toggleMiniMap: () => set((s) => ({ showMiniMap: !s.showMiniMap })),
  setCommandPaletteOpen: (open) => set({ commandPaletteOpen: open }),
  focusArtboard: (artboardId) =>
    set({
      selectedArtboardId: artboardId,
      cameraRequest: { artboardId, nonce: Date.now() },
    }),

  setExportModalOpen: (open) => set({ exportModalOpen: open }),
  setContextualPromptOpen: (open) => set({ contextualPromptOpen: open }),
  setPrototypeMode: (enabled) => set({ prototypeMode: enabled }),
  setPreviewOpen: (open) => set({ previewOpen: open }),

  setPrototypeLink: (sourceArtboardId, sourceNodeId, targetArtboardId, transition = 'fade') => {
    const active = get().projects.find((p) => p.id === get().activeProjectId);
    if (!active) return;

    const existing = active.prototypeLinks || [];
    const filtered = existing.filter(
      (l) => !(l.sourceArtboardId === sourceArtboardId && l.sourceNodeId === sourceNodeId)
    );

    const nextLinks: PrototypeLink[] = targetArtboardId
      ? [
          ...filtered,
          {
            id: `link_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            sourceArtboardId,
            sourceNodeId,
            targetArtboardId,
            transition,
          },
        ]
      : filtered;

    const updated: Project = {
      ...active,
      updatedAt: Date.now(),
      prototypeLinks: nextLinks,
    };

    set({
      projects: get().projects.map((p) => (p.id === active.id ? updated : p)),
    });
    scheduleProjectSave(get, set, updated);
  },

  removePrototypeLink: (linkId) => {
    const active = get().projects.find((p) => p.id === get().activeProjectId);
    if (!active) return;

    const updated: Project = {
      ...active,
      updatedAt: Date.now(),
      prototypeLinks: (active.prototypeLinks || []).filter((l) => l.id !== linkId),
    };

    set({
      projects: get().projects.map((p) => (p.id === active.id ? updated : p)),
    });
    scheduleProjectSave(get, set, updated);
  },

  pushHistory: () => {
    const active = get().projects.find((p) => p.id === get().activeProjectId);
    if (!active) return;
    const snapshot = structuredClone(active.artboards);
    set((s) => ({
      historyPast: [...s.historyPast.slice(-49), snapshot],
      historyFuture: [],
    }));
  },

  undo: () => {
    const { historyPast, projects, activeProjectId } = get();
    if (historyPast.length === 0) return;
    const active = projects.find((p) => p.id === activeProjectId);
    if (!active) return;

    const previous = historyPast[historyPast.length - 1];
    const currentSnapshot = structuredClone(active.artboards);
    const updated: Project = {
      ...active,
      updatedAt: Date.now(),
      artboards: previous,
    };

    set((s) => ({
      projects: s.projects.map((p) => (p.id === active.id ? updated : p)),
      historyPast: s.historyPast.slice(0, -1),
      historyFuture: [currentSnapshot, ...s.historyFuture.slice(0, 49)],
      selectedNode: null,
    }));
    scheduleProjectSave(get, set, updated);
  },

  redo: () => {
    const { historyFuture, projects, activeProjectId } = get();
    if (historyFuture.length === 0) return;
    const active = projects.find((p) => p.id === activeProjectId);
    if (!active) return;

    const next = historyFuture[0];
    const currentSnapshot = structuredClone(active.artboards);
    const updated: Project = {
      ...active,
      updatedAt: Date.now(),
      artboards: next,
    };

    set((s) => ({
      projects: s.projects.map((p) => (p.id === active.id ? updated : p)),
      historyPast: [...s.historyPast.slice(-49), currentSnapshot],
      historyFuture: s.historyFuture.slice(1),
      selectedNode: null,
    }));
    scheduleProjectSave(get, set, updated);
  },

  selectProject: (projectId) => {
    set({
      activeProjectId: projectId,
      selectedArtboardId: null,
      selectedNode: null,
      historyPast: [],
      historyFuture: [],
    });
    void setSetting('activeProjectId', projectId);
  },

  importProject: (imported) => {
    const now = Date.now();
    const project: Project = {
      ...imported,
      id: `proj_${now}_${Math.random().toString(36).slice(2, 7)}`,
      updatedAt: now,
    };
    const projects = [project, ...get().projects];
    set({
      projects,
      activeProjectId: project.id,
      selectedArtboardId: null,
      selectedNode: null,
      historyPast: [],
      historyFuture: [],
    });
    void setSetting('activeProjectId', project.id);
    scheduleProjectSave(get, set, project);
  },

  createProject: (name) => {
    const trimmed = name.trim() || 'Untitled Project';
    const project = createNewProject(trimmed, false);
    // Add one clean starter frame so the canvas isn't completely blank
    project.artboards = [
      {
        id: `artboard_${Date.now()}`,
        name: 'Home Screen',
        x: 160,
        y: 120,
        width: 390,
        height: 844,
        lockedByAgentId: null,
        htmlContent: `<div data-node-id="el-root" class="min-h-full bg-white text-slate-900 p-6 flex flex-col justify-center items-center text-center gap-3">
  <span data-node-id="el-badge" class="px-3 py-1 rounded-full bg-blue-50 text-blue-600 text-xs font-semibold">New Artboard</span>
  <h1 data-node-id="el-title" class="text-2xl font-bold">${escapeHtml(trimmed)}</h1>
  <p data-node-id="el-desc" class="text-sm text-slate-500 max-w-xs">Siap diisi desain oleh AI Squad atau diedit manual.</p>
</div>`,
      },
    ];
    const projects = [project, ...get().projects];
    set({
      projects,
      activeProjectId: project.id,
      selectedArtboardId: null,
      selectedNode: null,
    });
    void setSetting('activeProjectId', project.id);
    scheduleProjectSave(get, set, project);
  },

  renameProject: (projectId, newName) => {
    const trimmed = newName.trim();
    if (!trimmed) return;
    const updatedAt = Date.now();
    let updatedProject: Project | null = null;
    const projects = get().projects.map((p) => {
      if (p.id !== projectId) return p;
      updatedProject = { ...p, name: trimmed, updatedAt };
      return updatedProject;
    });
    set({ projects });
    if (updatedProject) {
      scheduleProjectSave(get, set, updatedProject);
    }
  },

  duplicateProject: (projectId) => {
    const src = get().projects.find((p) => p.id === projectId);
    if (!src) return;
    const now = Date.now();
    const copy: Project = {
      ...structuredClone(src),
      id: `proj_${now}_${Math.random().toString(36).slice(2, 7)}`,
      name: `${src.name} (Copy)`,
      createdAt: now,
      updatedAt: now,
    };
    set({
      projects: [copy, ...get().projects],
      activeProjectId: copy.id,
      selectedArtboardId: null,
      selectedNode: null,
    });
    void setSetting('activeProjectId', copy.id);
    scheduleProjectSave(get, set, copy);
  },

  deleteProject: async (projectId) => {
    const { projects, activeProjectId } = get();
    if (projects.length <= 1) return false;
    await deleteProjectFromDb(projectId);
    const remaining = projects.filter((p) => p.id !== projectId);
    const nextActiveId =
      activeProjectId === projectId ? remaining[0]?.id ?? null : activeProjectId;
    set({
      projects: remaining,
      activeProjectId: nextActiveId,
      selectedArtboardId: null,
      selectedNode: null,
    });
    if (nextActiveId) {
      void setSetting('activeProjectId', nextActiveId);
    }
    return true;
  },

  setViewport: (panX, panY, zoom) => {
    set((s) => ({
      panX,
      panY,
      zoom: zoom !== undefined ? clampZoom(zoom) : s.zoom,
    }));
  },

  panBy: (dx, dy) => {
    set((s) => ({ panX: s.panX + dx, panY: s.panY + dy }));
  },

  zoomAt: (newZoom, focalX, focalY) => {
    const { panX, panY, zoom } = get();
    const clamped = clampZoom(newZoom);
    const ratio = clamped / zoom;
    const nextPanX = focalX - (focalX - panX) * ratio;
    const nextPanY = focalY - (focalY - panY) * ratio;
    set({ zoom: clamped, panX: nextPanX, panY: nextPanY });
  },

  setActiveTool: (tool) => set({ activeTool: tool }),

  fitToScreen: (viewportWidth, viewportHeight) => {
    const active = get().projects.find((p) => p.id === get().activeProjectId);
    if (!active || active.artboards.length === 0) {
      set({ panX: 40, panY: 40, zoom: 0.8 });
      return;
    }

    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;

    for (const ab of active.artboards) {
      minX = Math.min(minX, ab.x);
      minY = Math.min(minY, ab.y);
      maxX = Math.max(maxX, ab.x + ab.width);
      maxY = Math.max(maxY, ab.y + ab.height);
    }

    const contentW = Math.max(1, maxX - minX);
    const contentH = Math.max(1, maxY - minY);
    const pad = 80;
    const scaleX = (viewportWidth - pad * 2) / contentW;
    const scaleY = (viewportHeight - pad * 2) / contentH;
    const nextZoom = clampZoom(Math.min(scaleX, scaleY, 1));

    const nextPanX = (viewportWidth - contentW * nextZoom) / 2 - minX * nextZoom;
    const nextPanY = (viewportHeight - contentH * nextZoom) / 2 - minY * nextZoom;

    set({ zoom: nextZoom, panX: nextPanX, panY: nextPanY });
  },

  selectArtboard: (artboardId) =>
    set((s) => ({
      selectedArtboardId: artboardId,
      selectedNode:
        s.selectedNode && s.selectedNode.artboardId === artboardId ? s.selectedNode : null,
    })),

  selectNode: (node) =>
    set({
      selectedNode: node,
      selectedArtboardId: node ? node.artboardId : get().selectedArtboardId,
    }),

  addArtboard: (preset) => {
    const active = get().projects.find((p) => p.id === get().activeProjectId);
    if (!active) return;

    get().pushHistory();

    const dims =
      preset === 'mobile'
        ? { width: 390, height: 844, label: 'Mobile Frame' }
        : preset === 'tablet'
          ? { width: 768, height: 1024, label: 'Tablet Frame' }
          : { width: 1440, height: 900, label: 'Desktop Frame' };

    const rightmost = active.artboards.reduce(
      (max, ab) => Math.max(max, ab.x + ab.width),
      40
    );
    const nextX = active.artboards.length === 0 ? 120 : rightmost + 80;
    const nextY = active.artboards.length === 0 ? 120 : active.artboards[0].y;

    const newAb: Artboard = {
      id: `artboard_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: `${dims.label} ${active.artboards.length + 1}`,
      x: nextX,
      y: nextY,
      width: dims.width,
      height: dims.height,
      lockedByAgentId: null,
      htmlContent: `<div data-node-id="el-root" class="min-h-full bg-white text-slate-900 p-8 flex flex-col justify-between">
  <header data-node-id="el-header" class="flex items-center justify-between border-b border-slate-100 pb-4">
    <span data-node-id="el-brand" class="font-bold text-lg text-blue-600">Tigma Frame</span>
    <span data-node-id="el-size" class="text-xs px-2.5 py-1 rounded-full bg-slate-100 text-slate-600">${dims.width} × ${dims.height}</span>
  </header>
  <main data-node-id="el-main" class="my-auto py-10 text-center space-y-3">
    <h1 data-node-id="el-heading" class="text-2xl font-bold text-slate-900">${dims.label}</h1>
    <p data-node-id="el-sub" class="text-sm text-slate-500 max-w-md mx-auto">Klik elemen apa pun di sini untuk melihat deteksi data-node-id di Node Inspector.</p>
    <button data-node-id="el-cta" class="mt-2 px-5 py-2.5 rounded-xl bg-blue-600 text-white text-sm font-semibold">Primary Action</button>
  </main>
  <footer data-node-id="el-footer" class="text-xs text-slate-400 text-center pt-4 border-t border-slate-100">Sandboxed Tailwind Artboard</footer>
</div>`,
    };

    const updated: Project = {
      ...active,
      updatedAt: Date.now(),
      artboards: [...active.artboards, newAb],
    };

    set({
      projects: get().projects.map((p) => (p.id === active.id ? updated : p)),
      selectedArtboardId: newAb.id,
      selectedNode: null,
    });
    scheduleProjectSave(get, set, updated);
  },

  addArtboardsBatch: (newArtboards, designTokens) => {
    const active = get().projects.find((p) => p.id === get().activeProjectId);
    if (!active) return;

    const updated: Project = {
      ...active,
      updatedAt: Date.now(),
      designTokens: designTokens ? { ...active.designTokens, ...designTokens } : active.designTokens,
      artboards: [...active.artboards, ...newArtboards],
    };

    set({
      projects: get().projects.map((p) => (p.id === active.id ? updated : p)),
    });
    scheduleProjectSave(get, set, updated);
  },

  setArtboardLock: (artboardId, agentId) => {
    const active = get().projects.find((p) => p.id === get().activeProjectId);
    if (!active) return;

    const updated: Project = {
      ...active,
      artboards: active.artboards.map((ab) =>
        ab.id === artboardId ? { ...ab, lockedByAgentId: agentId } : ab
      ),
    };

    set({
      projects: get().projects.map((p) => (p.id === active.id ? updated : p)),
    });
  },

  moveArtboard: (artboardId, x, y) => {
    const active = get().projects.find((p) => p.id === get().activeProjectId);
    if (!active) return;

    const updated: Project = {
      ...active,
      updatedAt: Date.now(),
      artboards: active.artboards.map((ab) =>
        ab.id === artboardId ? { ...ab, x: Math.round(x), y: Math.round(y) } : ab
      ),
    };

    set({
      projects: get().projects.map((p) => (p.id === active.id ? updated : p)),
    });
    scheduleProjectSave(get, set, updated);
  },

  deleteArtboard: (artboardId) => {
    const active = get().projects.find((p) => p.id === get().activeProjectId);
    if (!active) return;

    get().pushHistory();

    const updated: Project = {
      ...active,
      updatedAt: Date.now(),
      artboards: active.artboards.filter((ab) => ab.id !== artboardId),
      prototypeLinks: (active.prototypeLinks || []).filter(
        (l) => l.sourceArtboardId !== artboardId && l.targetArtboardId !== artboardId
      ),
    };

    set((s) => ({
      projects: s.projects.map((p) => (p.id === active.id ? updated : p)),
      selectedArtboardId: s.selectedArtboardId === artboardId ? null : s.selectedArtboardId,
      selectedNode: s.selectedNode?.artboardId === artboardId ? null : s.selectedNode,
    }));
    scheduleProjectSave(get, set, updated);
  },

  updateArtboardHtml: (artboardId, htmlContent) => {
    const active = get().projects.find((p) => p.id === get().activeProjectId);
    if (!active) return;

    const updated: Project = {
      ...active,
      updatedAt: Date.now(),
      artboards: active.artboards.map((ab) =>
        ab.id === artboardId ? { ...ab, htmlContent } : ab
      ),
    };

    const currentSelected = get().selectedNode;
    const refreshedSelected =
      currentSelected && currentSelected.artboardId === artboardId
        ? extractNodeInfo(htmlContent, artboardId, currentSelected.nodeId)
        : currentSelected;

    set({
      projects: get().projects.map((p) => (p.id === active.id ? updated : p)),
      selectedNode: refreshedSelected,
    });
    scheduleProjectSave(get, set, updated);
  },

  updateArtboardMeta: (artboardId, patch) => {
    const active = get().projects.find((p) => p.id === get().activeProjectId);
    if (!active) return;

    const updated: Project = {
      ...active,
      updatedAt: Date.now(),
      artboards: active.artboards.map((ab) =>
        ab.id === artboardId ? { ...ab, ...patch } : ab
      ),
    };

    set({
      projects: get().projects.map((p) => (p.id === active.id ? updated : p)),
    });
    scheduleProjectSave(get, set, updated);
  },

  updateDesignTokens: (patch) => {
    const active = get().projects.find((p) => p.id === get().activeProjectId);
    if (!active) return;

    const updated: Project = {
      ...active,
      updatedAt: Date.now(),
      designTokens: { ...active.designTokens, ...patch },
    };

    set({
      projects: get().projects.map((p) => (p.id === active.id ? updated : p)),
    });
    scheduleProjectSave(get, set, updated);
  },

  saveSelectedAsComponent: async (name) => {
    const node = get().selectedNode;
    if (!node) return;
    const comp: SavedComponent = {
      id: `comp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: name.trim() || node.nodeId,
      html: node.outerHTML,
      createdAt: Date.now(),
    };
    await saveComponentToDb(comp);
    set((s) => ({ savedComponents: [comp, ...s.savedComponents] }));
  },

  insertSavedComponent: (componentId) => {
    const state = get();
    const comp = state.savedComponents.find((c) => c.id === componentId);
    const active = state.projects.find((p) => p.id === state.activeProjectId);
    if (!comp || !active || active.artboards.length === 0) return;

    const targetAb =
      active.artboards.find(
        (a) => a.id === (state.selectedNode?.artboardId || state.selectedArtboardId)
      ) || active.artboards[0];
    if (!targetAb) return;

    state.pushHistory();
    const nextHtml = insertRawHtmlIntoArtboard(
      targetAb.htmlContent,
      state.selectedNode?.artboardId === targetAb.id ? state.selectedNode.nodeId : null,
      comp.html
    );
    state.updateArtboardHtml(targetAb.id, nextHtml);
  },

  deleteSavedComponent: async (componentId) => {
    await deleteComponentFromDb(componentId);
    set((s) => ({
      savedComponents: s.savedComponents.filter((c) => c.id !== componentId),
    }));
  },

  createCheckpoint: (name) => {
    const active = get().projects.find((p) => p.id === get().activeProjectId);
    if (!active) return;

    const cp: ProjectCheckpoint = {
      id: `cp_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      name: name.trim() || `Checkpoint ${(active.checkpoints?.length || 0) + 1}`,
      createdAt: Date.now(),
      designTokens: structuredClone(active.designTokens),
      artboards: structuredClone(active.artboards),
    };

    const updated: Project = {
      ...active,
      updatedAt: Date.now(),
      checkpoints: [cp, ...(active.checkpoints || [])].slice(0, 20),
    };

    set({
      projects: get().projects.map((p) => (p.id === active.id ? updated : p)),
    });
    scheduleProjectSave(get, set, updated);
  },

  restoreCheckpoint: (checkpointId) => {
    const active = get().projects.find((p) => p.id === get().activeProjectId);
    const cp = active?.checkpoints?.find((c) => c.id === checkpointId);
    if (!active || !cp) return;

    get().pushHistory();
    const updated: Project = {
      ...active,
      updatedAt: Date.now(),
      designTokens: structuredClone(cp.designTokens),
      artboards: structuredClone(cp.artboards),
    };

    set({
      projects: get().projects.map((p) => (p.id === active.id ? updated : p)),
      selectedNode: null,
    });
    scheduleProjectSave(get, set, updated);
  },

  deleteCheckpoint: (checkpointId) => {
    const active = get().projects.find((p) => p.id === get().activeProjectId);
    if (!active) return;

    const updated: Project = {
      ...active,
      updatedAt: Date.now(),
      checkpoints: (active.checkpoints || []).filter((c) => c.id !== checkpointId),
    };

    set({
      projects: get().projects.map((p) => (p.id === active.id ? updated : p)),
    });
    scheduleProjectSave(get, set, updated);
  },

  addComment: (input) => {
    const active = get().projects.find((p) => p.id === get().activeProjectId);
    if (!active || !input.text.trim()) return;

    const comment: CanvasComment = {
      ...input,
      id: `cmt_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      text: input.text.trim(),
      resolved: false,
      createdAt: Date.now(),
    };

    const updated: Project = {
      ...active,
      updatedAt: Date.now(),
      comments: [...(active.comments || []), comment],
    };

    set({
      projects: get().projects.map((p) => (p.id === active.id ? updated : p)),
    });
    scheduleProjectSave(get, set, updated);
  },

  toggleCommentResolved: (commentId) => {
    const active = get().projects.find((p) => p.id === get().activeProjectId);
    if (!active) return;

    const updated: Project = {
      ...active,
      updatedAt: Date.now(),
      comments: (active.comments || []).map((c) =>
        c.id === commentId ? { ...c, resolved: !c.resolved } : c
      ),
    };

    set({
      projects: get().projects.map((p) => (p.id === active.id ? updated : p)),
    });
    scheduleProjectSave(get, set, updated);
  },

  deleteComment: (commentId) => {
    const active = get().projects.find((p) => p.id === get().activeProjectId);
    if (!active) return;

    const updated: Project = {
      ...active,
      updatedAt: Date.now(),
      comments: (active.comments || []).filter((c) => c.id !== commentId),
    };

    set({
      projects: get().projects.map((p) => (p.id === active.id ? updated : p)),
    });
    scheduleProjectSave(get, set, updated);
  },
}));
