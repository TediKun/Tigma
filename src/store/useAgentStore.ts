import { create } from 'zustand';
import type { AgentProfile, LiveCursor } from '../types';
import { db, getSetting, setSetting } from '../services/db';

export const DEMO_AGENTS: AgentProfile[] = [
  {
    id: 'demo-agent-raka',
    name: 'Raka (Demo)',
    cursorColor: '#EF4444',
    provider: 'gemini',
    apiKey: 'demo-key',
    modelId: 'gemini-2.5-flash',
    role: 'any',
    supportsVision: true,
    priority: 1,
    isEnabled: true,
    status: 'idle',
  },
  {
    id: 'demo-agent-sinta',
    name: 'Sinta (Demo)',
    cursorColor: '#10B981',
    provider: 'openrouter',
    apiKey: 'demo-key',
    modelId: 'google/gemma-3-27b-it:free',
    role: 'builder',
    supportsVision: false,
    priority: 2,
    isEnabled: true,
    status: 'idle',
  },
  {
    id: 'demo-agent-budi',
    name: 'Budi (Fallback)',
    cursorColor: '#F59E0B',
    provider: 'openai_compatible',
    apiKey: 'demo-key',
    baseUrl: 'https://api.groq.com/openai/v1',
    modelId: 'llama-3.3-70b-versatile',
    role: 'builder',
    supportsVision: false,
    priority: 3,
    isEnabled: true,
    status: 'idle',
  },
];

interface AgentState {
  agents: AgentProfile[];
  demoAgents: AgentProfile[];
  demoMode: boolean;
  simulateRateLimit: boolean;
  liveCursors: Record<string, LiveCursor>;
  squadModalOpen: boolean;

  hydrateAgents: () => Promise<void>;
  setSquadModalOpen: (open: boolean) => void;
  setDemoMode: (enabled: boolean) => void;
  setSimulateRateLimit: (enabled: boolean) => void;
  resetDemoAgents: () => void;

  addAgent: (agent: Omit<AgentProfile, 'id' | 'status'>) => Promise<void>;
  updateAgent: (id: string, patch: Partial<AgentProfile>) => Promise<void>;
  deleteAgent: (id: string) => Promise<void>;

  setAgentStatus: (
    id: string,
    status: AgentProfile['status'],
    cooldownUntil?: number
  ) => void;
  refreshCooldowns: () => void;

  setLiveCursor: (cursor: LiveCursor) => void;
  hideLiveCursor: (agentId: string) => void;
  clearLiveCursors: () => void;

  getEffectiveAgents: () => AgentProfile[];
}

export const useAgentStore = create<AgentState>((set, get) => ({
  agents: [],
  demoAgents: DEMO_AGENTS.map((a) => ({ ...a })),
  demoMode: true,
  simulateRateLimit: true,
  liveCursors: {},
  squadModalOpen: false,

  hydrateAgents: async () => {
    try {
      const [storedAgents, savedDemo, savedSim] = await Promise.all([
        db.agents.orderBy('priority').toArray(),
        getSetting('demoMode'),
        getSetting('simulateRateLimit'),
      ]);

      const cleaned = storedAgents.map((a) => ({
        ...a,
        status: 'idle' as const,
        cooldownUntil: undefined,
      }));

      const demoMode =
        savedDemo !== undefined ? savedDemo === 'true' : cleaned.length === 0;
      const simulateRateLimit =
        savedSim !== undefined ? savedSim === 'true' : true;

      set({
        agents: cleaned,
        demoAgents: DEMO_AGENTS.map((a) => ({ ...a })),
        demoMode,
        simulateRateLimit,
      });
    } catch (err) {
      console.error('[Tigma] Failed to hydrate agents:', err);
    }
  },

  setSquadModalOpen: (open) => set({ squadModalOpen: open }),

  setDemoMode: (enabled) => {
    set({ demoMode: enabled });
    void setSetting('demoMode', String(enabled));
  },

  setSimulateRateLimit: (enabled) => {
    set({ simulateRateLimit: enabled });
    void setSetting('simulateRateLimit', String(enabled));
  },

  resetDemoAgents: () => {
    set({ demoAgents: DEMO_AGENTS.map((a) => ({ ...a })) });
  },

  addAgent: async (input) => {
    const newAgent: AgentProfile = {
      ...input,
      id: `agent_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      status: 'idle',
    };
    await db.agents.put(newAgent);
    const next = [...get().agents, newAgent].sort((a, b) => a.priority - b.priority);
    set({ agents: next });
  },

  updateAgent: async (id, patch) => {
    const existing = get().agents.find((a) => a.id === id);
    if (!existing) return;
    const updated: AgentProfile = { ...existing, ...patch };
    await db.agents.put(updated);
    const next = get()
      .agents.map((a) => (a.id === id ? updated : a))
      .sort((a, b) => a.priority - b.priority);
    set({ agents: next });
  },

  deleteAgent: async (id) => {
    await db.agents.delete(id);
    set({ agents: get().agents.filter((a) => a.id !== id) });
  },

  setAgentStatus: (id, status, cooldownUntil) => {
    set((s) => ({
      agents: s.agents.map((a) =>
        a.id === id ? { ...a, status, cooldownUntil } : a
      ),
      demoAgents: s.demoAgents.map((a) =>
        a.id === id ? { ...a, status, cooldownUntil } : a
      ),
    }));
  },

  refreshCooldowns: () => {
    const now = Date.now();
    const refresh = (list: AgentProfile[]) =>
      list.map((a) =>
        a.status === 'rate_limited' && a.cooldownUntil && a.cooldownUntil <= now
          ? { ...a, status: 'idle' as const, cooldownUntil: undefined }
          : a
      );
    set((s) => ({
      agents: refresh(s.agents),
      demoAgents: refresh(s.demoAgents),
    }));
  },

  setLiveCursor: (cursor) =>
    set((s) => ({
      liveCursors: { ...s.liveCursors, [cursor.agentId]: cursor },
    })),

  hideLiveCursor: (agentId) =>
    set((s) => {
      const existing = s.liveCursors[agentId];
      if (!existing) return s;
      return {
        liveCursors: {
          ...s.liveCursors,
          [agentId]: { ...existing, isVisible: false },
        },
      };
    }),

  clearLiveCursors: () => set({ liveCursors: {} }),

  getEffectiveAgents: () => {
    const { demoMode, agents, demoAgents } = get();
    if (demoMode) return demoAgents;
    return agents.filter((a) => a.isEnabled).sort((a, b) => a.priority - b.priority);
  },
}));
