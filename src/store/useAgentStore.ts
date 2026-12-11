import { create } from 'zustand';
import type { AgentProfile, LiveCursor } from '../types';
import { db } from '../services/db';

interface AgentState {
  agents: AgentProfile[];
  liveCursors: Record<string, LiveCursor>;
  squadModalOpen: boolean;

  hydrateAgents: () => Promise<void>;
  setSquadModalOpen: (open: boolean) => void;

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

const DEPRECATED_GEMINI_MODELS = new Set([
  'gemini-2.5-flash',
  'models/gemini-2.5-flash',
  'gemini-2.0-flash',
  'models/gemini-2.0-flash',
  'gemini-1.5-flash',
  'models/gemini-1.5-flash',
  'gemini-1.5-pro',
  'models/gemini-1.5-pro',
]);

const RECOMMENDED_GEMINI_MODEL = 'gemini-3.5-flash-lite';

export const useAgentStore = create<AgentState>((set, get) => ({
  agents: [],
  liveCursors: {},
  squadModalOpen: false,

  hydrateAgents: async () => {
    try {
      const storedAgents = await db.agents.orderBy('priority').toArray();
      const cleaned = await Promise.all(
        storedAgents.map(async (a) => {
          const normalized = a.modelId.trim();
          const shouldMigrate =
            a.provider === 'gemini' && DEPRECATED_GEMINI_MODELS.has(normalized);
          const nextAgent: AgentProfile = {
            ...a,
            modelId: shouldMigrate ? RECOMMENDED_GEMINI_MODEL : a.modelId,
            status: 'idle' as const,
            cooldownUntil: undefined,
          };
          if (shouldMigrate) {
            await db.agents.put(nextAgent);
          }
          return nextAgent;
        })
      );
      set({ agents: cleaned });
    } catch (err) {
      console.error('[Tigma] Failed to hydrate agents:', err);
    }
  },

  setSquadModalOpen: (open) => set({ squadModalOpen: open }),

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
    }));
  },

  refreshCooldowns: () => {
    const now = Date.now();
    set((s) => ({
      agents: s.agents.map((a) =>
        a.status === 'rate_limited' && a.cooldownUntil && a.cooldownUntil <= now
          ? { ...a, status: 'idle' as const, cooldownUntil: undefined }
          : a
      ),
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
    return get()
      .agents.filter((a) => a.isEnabled)
      .sort((a, b) => a.priority - b.priority);
  },
}));
