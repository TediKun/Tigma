export interface DesignTokens {
  primaryColor: string;
  secondaryColor: string;
  backgroundColor: string;
  surfaceColor: string;
  textColor: string;
  fontFamily: string;
  borderRadius: 'none' | 'sm' | 'md' | 'lg' | 'full';
  styleVibe: string;
}

export interface Artboard {
  id: string;
  name: string;
  x: number;
  y: number;
  width: number;
  height: number;
  htmlContent: string;
  lockedByAgentId?: string | null;
}

export interface PrototypeLink {
  id: string;
  sourceArtboardId: string;
  sourceNodeId: string;
  targetArtboardId: string;
  transition: 'instant' | 'fade' | 'slide';
}

export interface ProjectCheckpoint {
  id: string;
  name: string;
  createdAt: number;
  designTokens: DesignTokens;
  artboards: Artboard[];
}

export interface CanvasComment {
  id: string;
  artboardId: string | null;
  nodeId?: string | null;
  x: number;
  y: number;
  text: string;
  resolved: boolean;
  createdAt: number;
}

export interface Project {
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
  designTokens: DesignTokens;
  artboards: Artboard[];
  prototypeLinks?: PrototypeLink[];
  checkpoints?: ProjectCheckpoint[];
  comments?: CanvasComment[];
}

export type LLMProvider = 'gemini' | 'openrouter' | 'openai_compatible';
export type AgentRole = 'planner' | 'builder' | 'editor' | 'any';

export interface AgentProfile {
  id: string;
  name: string;
  cursorColor: string;
  provider: LLMProvider;
  apiKey: string;
  baseUrl?: string;
  modelId: string;
  role: AgentRole;
  supportsVision: boolean;
  priority: number;
  isEnabled: boolean;
  status: 'idle' | 'working' | 'rate_limited' | 'error';
  cooldownUntil?: number;
}

export interface LiveCursor {
  agentId: string;
  agentName: string;
  color: string;
  x: number;
  y: number;
  statusText: string;
  isVisible: boolean;
}

export type ThemeMode = 'dark' | 'light';
export type Language = 'id' | 'en';
export type CanvasTool = 'select' | 'hand' | 'comment';

export interface SelectedNodeInfo {
  artboardId: string;
  nodeId: string;
  tagName: string;
  textContent: string;
  className: string;
  outerHTML: string;
  hasChildElements?: boolean;
}

export interface SavedComponent {
  id: string;
  name: string;
  html: string;
  createdAt: number;
}

export interface ChatMessageRecord {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  images?: string[];
  agentName?: string;
  agentColor?: string;
  createdAt: number;
}

export interface ChatThread {
  id: string;
  projectId: string;
  title: string;
  messages: ChatMessageRecord[];
  createdAt: number;
  updatedAt: number;
}

export interface ProxyRequestPayload {
  provider: LLMProvider;
  apiKey: string;
  baseUrl?: string;
  model: string;
  stream?: boolean;
  timeoutMs?: number;
  payload: Record<string, unknown>;
}
