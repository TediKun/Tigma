import { create } from 'zustand';
import type { ChatMessageRecord, ChatThread } from '../types';
import {
  deleteChatThreadFromDb,
  getSetting,
  loadAllChatThreads,
  saveChatThreadToDb,
  setSetting,
} from '../services/db';

interface ChatState {
  threads: ChatThread[];
  activeThreadId: string | null;
  draftInput: string;
  isHydrated: boolean;

  hydrateChat: () => Promise<void>;
  setDraftInput: (val: string) => void;
  selectThread: (threadId: string) => void;
  createNewThread: (projectId: string) => Promise<ChatThread>;
  appendMessage: (
    projectId: string,
    msg: Omit<ChatMessageRecord, 'id' | 'createdAt'>
  ) => Promise<ChatThread>;
  deleteThread: (threadId: string) => Promise<void>;
}

function buildThreadTitle(text: string): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return 'Diskusi Baru';
  return clean.length > 42 ? `${clean.slice(0, 42)}...` : clean;
}

export const useChatStore = create<ChatState>((set, get) => ({
  threads: [],
  activeThreadId: null,
  draftInput: '',
  isHydrated: false,

  hydrateChat: async () => {
    try {
      const threads = await loadAllChatThreads();
      const savedActiveId = await getSetting('activeChatThreadId');
      const activeThreadId =
        savedActiveId && threads.some((t) => t.id === savedActiveId)
          ? savedActiveId
          : threads[0]?.id ?? null;
      set({ threads, activeThreadId, isHydrated: true });
    } catch (err) {
      console.error('[Tigma] Failed to hydrate chat threads:', err);
      set({ isHydrated: true });
    }
  },

  setDraftInput: (val) => set({ draftInput: val }),

  selectThread: (threadId) => {
    set({ activeThreadId: threadId });
    void setSetting('activeChatThreadId', threadId);
  },

  createNewThread: async (projectId) => {
    const now = Date.now();
    const newThread: ChatThread = {
      id: `chat_${now}_${Math.random().toString(36).slice(2, 6)}`,
      projectId,
      title: 'Diskusi Baru',
      messages: [],
      createdAt: now,
      updatedAt: now,
    };
    await saveChatThreadToDb(newThread);
    set((s) => ({
      threads: [newThread, ...s.threads],
      activeThreadId: newThread.id,
    }));
    void setSetting('activeChatThreadId', newThread.id);
    return newThread;
  },

  appendMessage: async (projectId, msg) => {
    const state = get();
    let target = state.threads.find((t) => t.id === state.activeThreadId);

    if (!target) {
      target = await get().createNewThread(projectId);
    }

    const now = Date.now();
    const record: ChatMessageRecord = {
      ...msg,
      id: `msg_${now}_${Math.random().toString(36).slice(2, 6)}`,
      createdAt: now,
    };

    const isFirstUserMsg =
      msg.role === 'user' &&
      target.messages.every((m) => m.role !== 'user') &&
      target.title === 'Diskusi Baru';

    const updated: ChatThread = {
      ...target,
      title: isFirstUserMsg ? buildThreadTitle(msg.content) : target.title,
      messages: [...target.messages, record],
      updatedAt: now,
    };

    await saveChatThreadToDb(updated);
    set((s) => ({
      threads: [updated, ...s.threads.filter((t) => t.id !== updated.id)],
      activeThreadId: updated.id,
    }));
    void setSetting('activeChatThreadId', updated.id);
    return updated;
  },

  deleteThread: async (threadId) => {
    await deleteChatThreadFromDb(threadId);
    set((s) => {
      const remaining = s.threads.filter((t) => t.id !== threadId);
      const nextActive =
        s.activeThreadId === threadId ? (remaining[0]?.id ?? null) : s.activeThreadId;
      if (nextActive) {
        void setSetting('activeChatThreadId', nextActive);
      }
      return { threads: remaining, activeThreadId: nextActive };
    });
  },
}));
