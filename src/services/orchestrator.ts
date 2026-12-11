import type { AgentProfile, Artboard, DesignTokens } from '../types';
import { DEFAULT_DESIGN_TOKENS } from './db';
import { useCanvasStore } from '../store/useCanvasStore';
import { useAgentStore } from '../store/useAgentStore';
import { callLLM, LLMHttpError, type ChatTurn } from './llmClient';
import {
  buildBuilderSystemPrompt,
  buildEditorSystemPrompt,
  CHAT_PARTNER_SYSTEM_PROMPT,
  extractJsonObject,
  PLANNER_SYSTEM_PROMPT,
  sanitizeChatReply,
  stripCodeFences,
} from './prompts';
import { replaceNodeOuterHtml, sanitizeArtboardHtml } from './domEditor';

export interface PlannedArtboardItem {
  tempId: string;
  name: string;
  width: number;
  height: number;
  promptBrief: string;
  assignedAgentId: string;
}

export interface PlanProposal {
  prompt: string;
  designTokens: DesignTokens;
  artboards: PlannedArtboardItem[];
  plannerAgentName: string;
}

interface RawPlanJson {
  designTokens: DesignTokens;
  artboards: Array<{
    name: string;
    width: number;
    height: number;
    promptBrief: string;
  }>;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getLastNodeCanvasCoords(
  artboard: Artboard,
  fallbackRelX: number,
  fallbackRelY: number
): { x: number; y: number } {
  try {
    const iframes = Array.from(document.querySelectorAll('iframe'));
    for (const iframe of iframes) {
      const body = iframe.contentDocument?.body;
      if (body?.getAttribute('data-tigma-artboard') === artboard.id) {
        const nodes = body.querySelectorAll('[data-node-id]');
        const last = nodes[nodes.length - 1] as HTMLElement | undefined;
        if (last) {
          const rect = last.getBoundingClientRect();
          if (rect.width > 0 || rect.height > 0) {
            return {
              x:
                artboard.x +
                Math.min(artboard.width - 24, Math.max(16, rect.left + rect.width / 2)),
              y:
                artboard.y +
                Math.min(artboard.height - 24, Math.max(16, rect.top + rect.height / 2)),
            };
          }
        }
      }
    }
  } catch {
    // Fallback to heuristic coordinates
  }
  return { x: artboard.x + fallbackRelX, y: artboard.y + fallbackRelY };
}

function isRetryableError(err: unknown): boolean {
  if (err instanceof LLMHttpError) {
    return err.status === 429 || err.status === 503 || err.status === 504;
  }
  return false;
}

function pickBuilderAgents(agents: AgentProfile[]): AgentProfile[] {
  const enabled = agents.filter((a) => a.isEnabled).sort((a, b) => a.priority - b.priority);
  const builders = enabled.filter((a) => a.role === 'builder' || a.role === 'any');
  return builders.length > 0 ? builders : enabled;
}

function pickFallbackAgent(excludeIds: Set<string>): AgentProfile | null {
  useAgentStore.getState().refreshCooldowns();
  const effective = useAgentStore.getState().getEffectiveAgents();
  const eligible = effective.filter(
    (a) => a.isEnabled && !excludeIds.has(a.id) && a.status !== 'rate_limited'
  );
  return (
    eligible.find((a) => a.status === 'idle' && (a.role === 'builder' || a.role === 'any')) ||
    eligible.find((a) => a.status === 'idle') ||
    eligible.find((a) => a.role === 'builder' || a.role === 'any') ||
    eligible[0] ||
    null
  );
}

async function callLLMWithFallback(params: {
  role: 'planner' | 'builder' | 'editor';
  needsVision?: boolean;
  systemPrompt: string;
  userPrompt?: string;
  messages?: ChatTurn[];
  imagesBase64?: string[];
  timeoutMs?: number;
  maxTokens?: number;
}): Promise<{ text: string; agent: AgentProfile }> {
  const agentStore = useAgentStore.getState();
  agentStore.refreshCooldowns();
  const effective = agentStore.getEffectiveAgents();
  if (effective.length === 0) {
    throw new Error(
      'Belum ada AI Agent aktif. Tambahkan API Key di menu AI Squad terlebih dahulu.'
    );
  }

  const tried = new Set<string>();
  const pickNext = (): AgentProfile | null => {
    useAgentStore.getState().refreshCooldowns();
    const list = useAgentStore
      .getState()
      .getEffectiveAgents()
      .filter((a) => a.isEnabled && !tried.has(a.id) && a.status !== 'rate_limited');
    const pool = params.needsVision
      ? list.filter((a) => a.supportsVision).length > 0
        ? list.filter((a) => a.supportsVision)
        : list
      : list;
    return (
      pool.find((a) => a.status === 'idle' && (a.role === params.role || a.role === 'any')) ||
      pool.find((a) => a.role === params.role || a.role === 'any') ||
      pool[0] ||
      null
    );
  };

  let lastErr: unknown = new Error('Tidak ada AI Agent tersedia.');
  let agent = pickNext();
  while (agent) {
    tried.add(agent.id);
    useAgentStore.getState().setAgentStatus(agent.id, 'working');
    try {
      const text = await callLLM({
        agent,
        systemPrompt: params.systemPrompt,
        userPrompt: params.userPrompt,
        messages: params.messages,
        imagesBase64: params.imagesBase64,
        stream: false,
        timeoutMs: params.timeoutMs ?? 60000,
        maxTokens: params.maxTokens,
      });
      useAgentStore.getState().setAgentStatus(agent.id, 'idle');
      return { text, agent };
    } catch (err) {
      lastErr = err;
      if (isRetryableError(err)) {
        useAgentStore
          .getState()
          .setAgentStatus(agent.id, 'rate_limited', Date.now() + 60000);
        agent = pickNext();
        continue;
      }
      useAgentStore.getState().setAgentStatus(agent.id, 'error');
      throw err;
    }
  }
  throw lastErr;
}

export async function chatWithDesignAgent(
  messages: ChatTurn[]
): Promise<{ reply: string; agentName: string; agentColor: string }> {
  // Keep only the latest 12 turns to control token usage while retaining context
  const recentMessages = messages.slice(-12);
  const hasImages = recentMessages.some((m) => (m.imagesBase64?.length || 0) > 0);
  const { text, agent } = await callLLMWithFallback({
    role: 'planner',
    needsVision: hasImages,
    systemPrompt: CHAT_PARTNER_SYSTEM_PROMPT,
    messages: recentMessages,
    timeoutMs: 60000,
    maxTokens: 420,
  });

  return {
    reply: sanitizeChatReply(text),
    agentName: agent.name,
    agentColor: agent.cursorColor,
  };
}

export async function generatePlan(
  prompt: string,
  imagesBase64: string[]
): Promise<PlanProposal> {
  const agentStore = useAgentStore.getState();
  agentStore.refreshCooldowns();
  const effectiveAgents = agentStore.getEffectiveAgents();
  const builders = pickBuilderAgents(effectiveAgents);

  const { text: raw, agent: planner } = await callLLMWithFallback({
    role: 'planner',
    needsVision: imagesBase64.length > 0,
    systemPrompt: PLANNER_SYSTEM_PROMPT,
    userPrompt: prompt,
    imagesBase64,
    timeoutMs: 60000,
  });

  const parsed = extractJsonObject<RawPlanJson>(raw);
  if (!parsed.artboards || !Array.isArray(parsed.artboards) || parsed.artboards.length === 0) {
    throw new Error('Planner tidak mengembalikan daftar artboard.');
  }

  return {
    prompt,
    plannerAgentName: planner.name,
    designTokens: { ...DEFAULT_DESIGN_TOKENS, ...(parsed.designTokens || {}) },
    artboards: parsed.artboards.map((ab, idx) => ({
      tempId: `plan_${Date.now()}_${idx}`,
      name: ab.name || `Screen ${idx + 1}`,
      width: Number(ab.width) || 390,
      height: Number(ab.height) || 844,
      promptBrief: ab.promptBrief || prompt,
      assignedAgentId: builders[idx % builders.length]?.id || planner.id,
    })),
  };
}

export async function executeParallelBuild(
  plan: PlanProposal,
  onLog?: (msg: string) => void
): Promise<void> {
  const canvasStore = useCanvasStore.getState();
  const activeProject = canvasStore.projects.find((p) => p.id === canvasStore.activeProjectId);
  if (!activeProject) return;

  const effectiveAgents = useAgentStore.getState().getEffectiveAgents();
  if (effectiveAgents.length === 0) {
    throw new Error(
      'Belum ada AI Agent aktif. Tambahkan API Key di menu AI Squad terlebih dahulu.'
    );
  }

  const rightmost = activeProject.artboards.reduce(
    (max, ab) => Math.max(max, ab.x + ab.width),
    40
  );
  let cursorX = activeProject.artboards.length === 0 ? 120 : rightmost + 80;
  const startY = activeProject.artboards.length === 0 ? 120 : activeProject.artboards[0].y;

  const createdArtboards: Artboard[] = plan.artboards.map((item, idx) => {
    const ab: Artboard = {
      id: `artboard_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 5)}`,
      name: item.name,
      x: cursorX,
      y: startY,
      width: item.width,
      height: item.height,
      lockedByAgentId: item.assignedAgentId,
      htmlContent: `<div data-node-id="el-loading" class="min-h-full flex items-center justify-center p-6 text-slate-400 text-xs">Menunggu AI Agent...</div>`,
    };
    cursorX += item.width + 80;
    return ab;
  });

  canvasStore.pushHistory();
  canvasStore.addArtboardsBatch(createdArtboards, plan.designTokens);

  const buildSingleArtboard = async (planned: PlannedArtboardItem, artboard: Artboard) => {
    const triedAgentIds = new Set<string>();
    let currentAgent =
      effectiveAgents.find((a) => a.id === planned.assignedAgentId) || effectiveAgents[0];

    if (!currentAgent) return;

    while (currentAgent) {
      triedAgentIds.add(currentAgent.id);
      useCanvasStore.getState().setArtboardLock(artboard.id, currentAgent.id);
      useAgentStore.getState().setAgentStatus(currentAgent.id, 'working');

      const moveCursor = (relX: number, relY: number, statusText: string, trackLastNode = false) => {
        const coords = trackLastNode
          ? getLastNodeCanvasCoords(artboard, relX, relY)
          : { x: artboard.x + relX, y: artboard.y + relY };
        useAgentStore.getState().setLiveCursor({
          agentId: currentAgent!.id,
          agentName: currentAgent!.name,
          color: currentAgent!.cursorColor,
          x: coords.x,
          y: coords.y,
          statusText,
          isVisible: true,
        });
      };

      moveCursor(40, 60, `Menyusun ${artboard.name}...`);

      try {
        let lastUpdate = 0;
        let stepCount = 0;
        const fullHtml = await callLLM({
          agent: currentAgent,
          systemPrompt: buildBuilderSystemPrompt(plan.designTokens),
          userPrompt: `Build the "${planned.name}" screen (${planned.width}x${planned.height}px).\nBrief: ${planned.promptBrief}\nOriginal user request: ${plan.prompt}`,
          stream: true,
          onChunk: (_delta, accumulated) => {
            const now = Date.now();
            if (now - lastUpdate > 280) {
              lastUpdate = now;
              stepCount++;
              const cleaned = sanitizeArtboardHtml(stripCodeFences(accumulated));
              useCanvasStore.getState().updateArtboardHtml(artboard.id, cleaned);
              moveCursor(
                48 + ((stepCount * 53) % Math.max(100, artboard.width - 100)),
                80 + ((stepCount * 71) % Math.max(160, artboard.height - 160)),
                `Menulis HTML (${cleaned.length} chars)...`,
                true
              );
            }
          },
        });

        useCanvasStore
          .getState()
          .updateArtboardHtml(artboard.id, sanitizeArtboardHtml(stripCodeFences(fullHtml)));

        moveCursor(artboard.width / 2, artboard.height - 60, 'Selesai ✓');
        useAgentStore.getState().setAgentStatus(currentAgent.id, 'idle');
        useCanvasStore.getState().setArtboardLock(artboard.id, null);
        await sleep(700);
        useAgentStore.getState().hideLiveCursor(currentAgent.id);
        onLog?.(`✓ ${artboard.name} selesai oleh ${currentAgent.name}`);
        return;
      } catch (err) {
        if (isRetryableError(err)) {
          const fallback = pickFallbackAgent(triedAgentIds);
          useAgentStore
            .getState()
            .setAgentStatus(currentAgent.id, 'rate_limited', Date.now() + 60000);

          if (fallback) {
            moveCursor(
              artboard.width / 2,
              140,
              `Limit tercapai — estafet ke ${fallback.name}...`
            );
            onLog?.(
              `⚡ ${currentAgent.name} kena 429 — estafet otomatis ke ${fallback.name}`
            );
            await sleep(900);
            useAgentStore.getState().hideLiveCursor(currentAgent.id);
            currentAgent = fallback;
            continue;
          }
        }

        useAgentStore.getState().setAgentStatus(currentAgent.id, 'error');
        useCanvasStore.getState().setArtboardLock(artboard.id, null);
        moveCursor(artboard.width / 2, 140, 'Gagal memuat');
        await sleep(1200);
        useAgentStore.getState().hideLiveCursor(currentAgent.id);
        const msg = err instanceof Error ? err.message : 'Unknown error';
        onLog?.(`✕ ${artboard.name} gagal: ${msg}`);
        return;
      }
    }
  };

  await Promise.all(
    plan.artboards.map((planned, idx) =>
      buildSingleArtboard(planned, createdArtboards[idx])
    )
  );
}

export async function reviseSelectedNode(
  artboardId: string,
  nodeId: string,
  outerHTML: string,
  instruction: string
): Promise<void> {
  const canvasStore = useCanvasStore.getState();
  const activeProject = canvasStore.projects.find((p) => p.id === canvasStore.activeProjectId);
  const artboard = activeProject?.artboards.find((a) => a.id === artboardId);
  if (!activeProject || !artboard) return;

  canvasStore.pushHistory();

  const { text: raw } = await callLLMWithFallback({
    role: 'editor',
    systemPrompt: buildEditorSystemPrompt(activeProject.designTokens),
    userPrompt: `Current element outerHTML:\n${outerHTML}\n\nRevision instruction:\n${instruction}`,
    timeoutMs: 45000,
  });

  const revisedOuterHtml = sanitizeArtboardHtml(stripCodeFences(raw));
  const nextHtml = replaceNodeOuterHtml(artboard.htmlContent, nodeId, revisedOuterHtml);
  useCanvasStore.getState().updateArtboardHtml(artboardId, nextHtml);
}

export async function cloneArtboardResponsive(
  artboardId: string,
  targetDevice: 'desktop' | 'mobile'
): Promise<void> {
  const canvasStore = useCanvasStore.getState();
  const activeProject = canvasStore.projects.find((p) => p.id === canvasStore.activeProjectId);
  const src = activeProject?.artboards.find((a) => a.id === artboardId);
  if (!activeProject || !src) return;

  const width = targetDevice === 'desktop' ? 1440 : 390;
  const height = targetDevice === 'desktop' ? 900 : 844;
  const newName = `${src.name} (${targetDevice === 'desktop' ? 'Desktop' : 'Mobile'})`;

  const { text: raw } = await callLLMWithFallback({
    role: 'builder',
    systemPrompt: buildBuilderSystemPrompt(activeProject.designTokens),
    userPrompt: `Convert this ${src.width}x${src.height} UI HTML into a clean ${targetDevice} (${width}x${height}) layout while preserving all content and data-node-id attributes:\n\n${src.htmlContent}`,
    timeoutMs: 60000,
  });
  const adaptedHtml = sanitizeArtboardHtml(stripCodeFences(raw));

  canvasStore.pushHistory();
  const cloned: Artboard = {
    id: `artboard_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
    name: newName,
    x: src.x + src.width + 80,
    y: src.y,
    width,
    height,
    htmlContent: adaptedHtml,
    lockedByAgentId: null,
  };
  canvasStore.addArtboardsBatch([cloned]);
  canvasStore.selectArtboard(cloned.id);
}

export interface AuditFinding {
  category: string;
  issue: string;
  suggestion: string;
}

export async function auditArtboardUi(artboardId: string): Promise<AuditFinding[]> {
  const canvasStore = useCanvasStore.getState();
  const activeProject = canvasStore.projects.find((p) => p.id === canvasStore.activeProjectId);
  const ab = activeProject?.artboards.find((a) => a.id === artboardId);
  if (!activeProject || !ab) return [];

  const { text: raw } = await callLLMWithFallback({
    role: 'editor',
    systemPrompt:
      'You are a Senior UI/UX Auditor. Return ONLY a JSON object: { "findings": [{ "category": "...", "issue": "...", "suggestion": "..." }] } with 3 concise actionable findings.',
    userPrompt: `Audit this UI HTML:\n${ab.htmlContent}`,
    timeoutMs: 45000,
  });

  const parsed = extractJsonObject<{ findings: AuditFinding[] }>(raw);
  return Array.isArray(parsed.findings) ? parsed.findings : [];
}

export async function autoFixArtboardUi(
  artboardId: string,
  findings: AuditFinding[]
): Promise<void> {
  const canvasStore = useCanvasStore.getState();
  const activeProject = canvasStore.projects.find((p) => p.id === canvasStore.activeProjectId);
  const ab = activeProject?.artboards.find((a) => a.id === artboardId);
  if (!activeProject || !ab) return;

  canvasStore.pushHistory();

  const { text: raw } = await callLLMWithFallback({
    role: 'editor',
    systemPrompt: buildBuilderSystemPrompt(activeProject.designTokens),
    userPrompt: `Apply these UI/UX audit fixes to the HTML below while preserving all data-node-id attributes:\n${JSON.stringify(findings)}\n\nHTML:\n${ab.htmlContent}`,
    timeoutMs: 60000,
  });

  canvasStore.updateArtboardHtml(artboardId, sanitizeArtboardHtml(stripCodeFences(raw)));
}

export async function resolveCommentWithAI(commentId: string): Promise<void> {
  const canvasStore = useCanvasStore.getState();
  const activeProject = canvasStore.projects.find((p) => p.id === canvasStore.activeProjectId);
  const comment = activeProject?.comments?.find((c) => c.id === commentId);
  if (!activeProject || !comment) return;

  const targetAb =
    (comment.artboardId
      ? activeProject.artboards.find((a) => a.id === comment.artboardId)
      : null) || activeProject.artboards[0];
  if (!targetAb) {
    throw new Error('Tidak ada Artboard untuk diterapkan komentar ini.');
  }

  canvasStore.pushHistory();

  const { text: raw } = await callLLMWithFallback({
    role: 'editor',
    systemPrompt: buildBuilderSystemPrompt(activeProject.designTokens),
    userPrompt: `Apply this design review comment to the screen HTML while keeping all existing data-node-id attributes:\nComment: "${comment.text}"\n\nCurrent HTML:\n${targetAb.htmlContent}`,
    timeoutMs: 60000,
  });

  canvasStore.updateArtboardHtml(targetAb.id, sanitizeArtboardHtml(stripCodeFences(raw)));
  if (!comment.resolved) canvasStore.toggleCommentResolved(comment.id);
}

export type StateVariantType = 'dark' | 'loading' | 'empty' | 'error';

export async function generateArtboardVariant(
  artboardId: string,
  variant: StateVariantType
): Promise<void> {
  const canvasStore = useCanvasStore.getState();
  const activeProject = canvasStore.projects.find((p) => p.id === canvasStore.activeProjectId);
  const src = activeProject?.artboards.find((a) => a.id === artboardId);
  if (!activeProject || !src) return;

  const labels: Record<StateVariantType, string> = {
    dark: 'Dark Mode',
    loading: 'Loading Skeleton',
    empty: 'Empty State',
    error: 'Error State',
  };

  const instructions: Record<StateVariantType, string> = {
    dark: 'Convert this exact screen into a high-contrast sleek Dark Mode variant.',
    loading:
      'Convert this screen into a clean Tailwind animate-pulse Loading Skeleton matching the layout.',
    empty:
      'Create a friendly, clean Empty State variant for this screen with an illustration/icon and CTA.',
    error:
      'Create a helpful Error State variant for this screen with clear error copy and a Retry button.',
  };

  const { text: raw } = await callLLMWithFallback({
    role: 'builder',
    systemPrompt: buildBuilderSystemPrompt(activeProject.designTokens),
    userPrompt: `${instructions[variant]}\nPreserve unique data-node-id attributes.\n\nOriginal HTML:\n${src.htmlContent}`,
    timeoutMs: 60000,
  });
  const variantHtml = sanitizeArtboardHtml(stripCodeFences(raw));

  canvasStore.pushHistory();
  const cloned: Artboard = {
    id: `artboard_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
    name: `${src.name} — ${labels[variant]}`,
    x: src.x + src.width + 80,
    y: src.y,
    width: src.width,
    height: src.height,
    htmlContent: variantHtml,
    lockedByAgentId: null,
  };
  canvasStore.addArtboardsBatch([cloned]);
  canvasStore.selectArtboard(cloned.id);
}

export async function cloneScreenshotToArtboard(
  imageBase64: string,
  device: 'mobile' | 'desktop',
  notes = ''
): Promise<void> {
  const canvasStore = useCanvasStore.getState();
  const activeProject = canvasStore.projects.find((p) => p.id === canvasStore.activeProjectId);
  if (!activeProject) return;

  const width = device === 'desktop' ? 1440 : 390;
  const height = device === 'desktop' ? 900 : 844;

  const { text: raw } = await callLLMWithFallback({
    role: 'builder',
    needsVision: true,
    imagesBase64: [imageBase64],
    systemPrompt: buildBuilderSystemPrompt(activeProject.designTokens),
    userPrompt: `Faithfully reconstruct this UI screenshot/sketch as clean editable HTML + Tailwind CSS for a ${width}x${height} (${device}) viewport. Every element MUST have a unique data-node-id attribute.${notes ? `\nExtra user notes: ${notes}` : ''}`,
    timeoutMs: 90000,
  });
  const clonedHtml = sanitizeArtboardHtml(stripCodeFences(raw));

  const rightmost = activeProject.artboards.reduce(
    (max, ab) => Math.max(max, ab.x + ab.width),
    40
  );
  const nextX = activeProject.artboards.length === 0 ? 120 : rightmost + 80;
  const nextY = activeProject.artboards.length === 0 ? 120 : activeProject.artboards[0].y;

  canvasStore.pushHistory();
  const newAb: Artboard = {
    id: `artboard_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
    name: `Screenshot Clone (${device === 'desktop' ? 'Desktop' : 'Mobile'})`,
    x: nextX,
    y: nextY,
    width,
    height,
    htmlContent: clonedHtml,
    lockedByAgentId: null,
  };
  canvasStore.addArtboardsBatch([newAb]);
  canvasStore.selectArtboard(newAb.id);
}
