import Dexie, { type Table } from 'dexie';
import type {
  AgentProfile,
  ChatThread,
  DesignTokens,
  Project,
  SavedComponent,
} from '../types';

export interface AppSettingRecord {
  key: string;
  value: string;
}

class TigmaDatabase extends Dexie {
  projects!: Table<Project, string>;
  agents!: Table<AgentProfile, string>;
  settings!: Table<AppSettingRecord, string>;
  components!: Table<SavedComponent, string>;
  chatThreads!: Table<ChatThread, string>;

  constructor() {
    super('TigmaDB');
    this.version(1).stores({
      projects: 'id, name, updatedAt, createdAt',
      agents: 'id, name, provider, priority, isEnabled',
      settings: 'key',
    });
    this.version(2).stores({
      projects: 'id, name, updatedAt, createdAt',
      agents: 'id, name, provider, priority, isEnabled',
      settings: 'key',
      components: 'id, name, createdAt',
    });
    this.version(3).stores({
      projects: 'id, name, updatedAt, createdAt',
      agents: 'id, name, provider, priority, isEnabled',
      settings: 'key',
      components: 'id, name, createdAt',
      chatThreads: 'id, projectId, updatedAt, createdAt',
    });
  }
}

export const db = new TigmaDatabase();

export const DEFAULT_DESIGN_TOKENS: DesignTokens = {
  primaryColor: '#2563EB',
  secondaryColor: '#0F172A',
  backgroundColor: '#F8FAFC',
  surfaceColor: '#FFFFFF',
  textColor: '#0F172A',
  fontFamily: 'Plus Jakarta Sans, Inter, sans-serif',
  borderRadius: 'lg',
  styleVibe: 'Clean Modern UI',
};

export function createNewProject(name: string): Project {
  const now = Date.now();
  return {
    id: `proj_${now}_${Math.random().toString(36).slice(2, 7)}`,
    name,
    createdAt: now,
    updatedAt: now,
    designTokens: { ...DEFAULT_DESIGN_TOKENS },
    artboards: [],
    prototypeLinks: [],
    checkpoints: [],
    comments: [],
  };
}

export async function loadAllProjects(): Promise<Project[]> {
  return db.projects.orderBy('updatedAt').reverse().toArray();
}

export async function saveProjectToDb(project: Project): Promise<void> {
  await db.projects.put(project);
}

export async function deleteProjectFromDb(projectId: string): Promise<void> {
  await db.projects.delete(projectId);
}

export async function getSetting(key: string): Promise<string | undefined> {
  const rec = await db.settings.get(key);
  return rec?.value;
}

export async function setSetting(key: string, value: string): Promise<void> {
  await db.settings.put({ key, value });
}

export async function loadAllComponents(): Promise<SavedComponent[]> {
  return db.components.orderBy('createdAt').reverse().toArray();
}

export async function saveComponentToDb(comp: SavedComponent): Promise<void> {
  await db.components.put(comp);
}

export async function deleteComponentFromDb(id: string): Promise<void> {
  await db.components.delete(id);
}

export async function loadAllChatThreads(): Promise<ChatThread[]> {
  return db.chatThreads.orderBy('updatedAt').reverse().toArray();
}

export async function saveChatThreadToDb(thread: ChatThread): Promise<void> {
  await db.chatThreads.put(thread);
}

export async function deleteChatThreadFromDb(id: string): Promise<void> {
  await db.chatThreads.delete(id);
}
