import type { AgentProfile, Artboard, DesignTokens } from '../types';
import { DEFAULT_DESIGN_TOKENS } from './db';
import { useCanvasStore } from '../store/useCanvasStore';
import { useAgentStore } from '../store/useAgentStore';
import { callLLM, LLMHttpError } from './llmClient';
import {
  buildBuilderSystemPrompt,
  buildEditorSystemPrompt,
  extractJsonObject,
  PLANNER_SYSTEM_PROMPT,
  stripCodeFences,
} from './prompts';
import {
  escapeHtml,
  replaceNodeOuterHtml,
  sanitizeArtboardHtml,
} from './domEditor';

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
              x: artboard.x + Math.min(artboard.width - 24, Math.max(16, rect.left + rect.width / 2)),
              y: artboard.y + Math.min(artboard.height - 24, Math.max(16, rect.top + rect.height / 2)),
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
  // Prefer idle builders first, then any idle agent, then any eligible builder/agent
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
  userPrompt: string;
  imagesBase64?: string[];
  timeoutMs?: number;
}): Promise<{ text: string; agent: AgentProfile }> {
  const agentStore = useAgentStore.getState();
  agentStore.refreshCooldowns();
  const effective = agentStore.getEffectiveAgents();
  if (effective.length === 0) {
    throw new Error(
      'Belum ada AI Agent aktif. Tambahkan API Key di AI Squad atau aktifkan Demo Mode.'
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
        imagesBase64: params.imagesBase64,
        stream: false,
        timeoutMs: params.timeoutMs ?? 60000,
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

function buildDemoPlan(prompt: string, builders: AgentProfile[]): PlanProposal {
  const isDesktop = /desktop|dashboard|web|admin|saas/i.test(prompt);
  const width = isDesktop ? 1440 : 390;
  const height = isDesktop ? 900 : 844;

  const rawArtboards = [
    {
      name: isDesktop ? 'Overview Dashboard' : 'Login & Onboarding',
      width,
      height,
      promptBrief: `Halaman utama untuk: ${prompt}. Header bersih, kartu ringkasan, dan CTA utama.`,
    },
    {
      name: isDesktop ? 'Analytics & Reports' : 'Main Catalog / Home',
      width,
      height,
      promptBrief: `Daftar item utama, filter kategori, dan kartu interaktif untuk: ${prompt}.`,
    },
    {
      name: isDesktop ? 'Team & Settings' : 'Checkout & Summary',
      width,
      height,
      promptBrief: `Ringkasan transaksi / pengaturan detail dengan tombol aksi yang jelas untuk: ${prompt}.`,
    },
  ];

  return {
    prompt,
    plannerAgentName: builders[0]?.name || 'Raka (Demo)',
    designTokens: {
      primaryColor: '#2563EB',
      secondaryColor: '#0F172A',
      backgroundColor: '#F8FAFC',
      surfaceColor: '#FFFFFF',
      textColor: '#0F172A',
      fontFamily: 'Plus Jakarta Sans, Inter, sans-serif',
      borderRadius: 'lg',
      styleVibe: 'Modern Clean UI (Demo Mode)',
    },
    artboards: rawArtboards.map((ab, idx) => ({
      ...ab,
      tempId: `plan_${Date.now()}_${idx}`,
      assignedAgentId: builders[idx % builders.length]?.id || 'demo-agent-raka',
    })),
  };
}

function buildDemoHtmlSections(ab: PlannedArtboardItem, tokens: DesignTokens): string[] {
  const prefix = ab.tempId.slice(-4);
  const safeName = escapeHtml(ab.name);
  const safeBrief = escapeHtml(ab.promptBrief);
  return [
    `<header data-node-id="el-${prefix}-header" class="px-6 py-5 border-b border-slate-200/80 bg-white flex items-center justify-between">
      <div data-node-id="el-${prefix}-brand-wrap">
        <span data-node-id="el-${prefix}-badge" class="text-[11px] font-semibold uppercase tracking-wider" style="color:${tokens.primaryColor}">Tigma AI Generated</span>
        <h1 data-node-id="el-${prefix}-title" class="text-xl font-bold text-slate-900">${safeName}</h1>
      </div>
      <div data-node-id="el-${prefix}-avatar" class="w-9 h-9 rounded-full text-white text-xs font-bold flex items-center justify-center" style="background:${tokens.primaryColor}">AI</div>
    </header>`,
    `<section data-node-id="el-${prefix}-hero" class="p-6">
      <div data-node-id="el-${prefix}-hero-card" class="rounded-2xl p-5 text-white shadow-lg" style="background:linear-gradient(135deg, ${tokens.primaryColor}, ${tokens.secondaryColor})">
        <p data-node-id="el-${prefix}-hero-sub" class="text-xs opacity-80 mb-1">Active Blueprint</p>
        <h2 data-node-id="el-${prefix}-hero-heading" class="text-lg font-bold mb-2">${safeName}</h2>
        <p data-node-id="el-${prefix}-hero-brief" class="text-xs opacity-90 leading-relaxed">${safeBrief}</p>
      </div>
    </section>`,
    `<section data-node-id="el-${prefix}-grid" class="px-6 pb-6 grid grid-cols-2 gap-3">
      <div data-node-id="el-${prefix}-stat-1" class="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-sm">
        <p data-node-id="el-${prefix}-stat-1-label" class="text-xs text-slate-500">Conversion</p>
        <p data-node-id="el-${prefix}-stat-1-val" class="text-xl font-bold text-slate-900 mt-1">94.2%</p>
      </div>
      <div data-node-id="el-${prefix}-stat-2" class="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-sm">
        <p data-node-id="el-${prefix}-stat-2-label" class="text-xs text-slate-500">Active Users</p>
        <p data-node-id="el-${prefix}-stat-2-val" class="text-xl font-bold text-slate-900 mt-1">1,284</p>
      </div>
    </section>`,
    `<footer data-node-id="el-${prefix}-footer" class="mt-auto px-6 py-5 bg-white border-t border-slate-200/80 flex items-center justify-between">
      <span data-node-id="el-${prefix}-status" class="text-xs text-slate-500">Ready for polish</span>
      <button data-node-id="el-${prefix}-cta" class="px-4 py-2.5 rounded-xl text-white text-xs font-semibold shadow-sm" style="background:${tokens.primaryColor}">Continue →</button>
    </footer>`,
  ];
}

export async function generatePlan(
  prompt: string,
  imagesBase64: string[]
): Promise<PlanProposal> {
  const agentStore = useAgentStore.getState();
  agentStore.refreshCooldowns();
  const effectiveAgents = agentStore.getEffectiveAgents();
  const builders = pickBuilderAgents(effectiveAgents);

  if (agentStore.demoMode) {
    agentStore.resetDemoAgents();
    await sleep(700);
    return buildDemoPlan(prompt, useAgentStore.getState().getEffectiveAgents());
  }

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
  const agentStore = useAgentStore.getState();
  const activeProject = canvasStore.projects.find((p) => p.id === canvasStore.activeProjectId);
  if (!activeProject) return;

  // Calculate starting X so new artboards don't overlap existing ones (80px gap)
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
  if (agentStore.demoMode) {
    agentStore.resetDemoAgents();
  }
  canvasStore.addArtboardsBatch(createdArtboards, plan.designTokens);

  const effectiveAgents = useAgentStore.getState().getEffectiveAgents();

  const buildSingleArtboard = async (
    planned: PlannedArtboardItem,
    artboard: Artboard,
    index: number
  ) => {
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
        if (useAgentStore.getState().demoMode) {
          const sections = buildDemoHtmlSections(planned, plan.designTokens);
          const shouldSimulate429 =
            useAgentStore.getState().simulateRateLimit &&
            index === 0 &&
            triedAgentIds.size === 1;

          let builtSections = '';
          for (let sIdx = 0; sIdx < sections.length; sIdx++) {
            await sleep(550);
            if (shouldSimulate429 && sIdx === 1) {
              throw new LLMHttpError(429, 'Simulated Rate Limit 429');
            }
            builtSections += sections[sIdx];
            const wrapped = `<div data-node-id="el-root" class="min-h-full flex flex-col" style="background:${plan.designTokens.backgroundColor};color:${plan.designTokens.textColor}">${builtSections}</div>`;
            useCanvasStore.getState().updateArtboardHtml(artboard.id, wrapped);
            moveCursor(
              60 + ((sIdx * 65) % Math.max(120, artboard.width - 120)),
              100 + sIdx * 150,
              sIdx === 0
                ? 'Menyusun header...'
                : sIdx === 1
                  ? 'Membangun hero card...'
                  : sIdx === 2
                    ? 'Menyusun grid konten...'
                    : 'Finishing footer...',
              true
            );
          }
        } else {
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
        }

        // Success!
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

        // Unrecoverable or no fallback left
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
      buildSingleArtboard(planned, createdArtboards[idx], idx)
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
  const agentStore = useAgentStore.getState();
  const activeProject = canvasStore.projects.find((p) => p.id === canvasStore.activeProjectId);
  const artboard = activeProject?.artboards.find((a) => a.id === artboardId);
  if (!activeProject || !artboard) return;

  canvasStore.pushHistory();

  if (agentStore.demoMode) {
    await sleep(600);
    // Demo transformation: apply dark mode or badge if requested, or highlight accent
    let revised = outerHTML;
    if (/dark|gelap/i.test(instruction)) {
      revised = revised
        .replace(/bg-white/g, 'bg-slate-900')
        .replace(/text-stone-900|text-slate-900/g, 'text-white')
        .replace(/border-stone-100|border-slate-200/g, 'border-slate-700');
    }
    if (/badge|diskon|promo|tag/i.test(instruction)) {
      revised = revised.replace(
        /(<[^>]+>)/,
        `$1<span data-node-id="badge-${Date.now().toString(36)}" class="inline-block mb-1 px-2 py-0.5 rounded-full bg-rose-500 text-white text-[10px] font-bold">Diskon 20%</span>`
      );
    }
    if (revised === outerHTML) {
      revised = outerHTML.replace(
        /class="([^"]*)"/,
        `class="$1 ring-2 ring-blue-500/70 shadow-lg"`
      );
    }
    const nextHtml = replaceNodeOuterHtml(artboard.htmlContent, nodeId, revised);
    useCanvasStore.getState().updateArtboardHtml(artboardId, nextHtml);
    return;
  }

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
  const agentStore = useAgentStore.getState();
  const activeProject = canvasStore.projects.find((p) => p.id === canvasStore.activeProjectId);
  const src = activeProject?.artboards.find((a) => a.id === artboardId);
  if (!activeProject || !src) return;

  const width = targetDevice === 'desktop' ? 1440 : 390;
  const height = targetDevice === 'desktop' ? 900 : 844;
  const newName = `${src.name} (${targetDevice === 'desktop' ? 'Desktop' : 'Mobile'})`;

  let adaptedHtml = src.htmlContent;
  if (agentStore.demoMode) {
    await sleep(500);
    adaptedHtml =
      targetDevice === 'desktop'
        ? `<div data-node-id="el-resp-root" class="min-h-full p-10 max-w-6xl mx-auto flex flex-col gap-6">${src.htmlContent.replace(/grid-cols-2/g, 'grid-cols-4')}</div>`
        : `<div data-node-id="el-resp-root" class="min-h-full p-4 flex flex-col gap-4">${src.htmlContent.replace(/grid-cols-4|grid-cols-3/g, 'grid-cols-2')}</div>`;
  } else {
    const { text: raw } = await callLLMWithFallback({
      role: 'builder',
      systemPrompt: buildBuilderSystemPrompt(activeProject.designTokens),
      userPrompt: `Convert this ${src.width}x${src.height} UI HTML into a clean ${targetDevice} (${width}x${height}) layout while preserving all content and data-node-id attributes:\n\n${src.htmlContent}`,
      timeoutMs: 60000,
    });
    adaptedHtml = sanitizeArtboardHtml(stripCodeFences(raw));
  }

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
  const agentStore = useAgentStore.getState();
  const activeProject = canvasStore.projects.find((p) => p.id === canvasStore.activeProjectId);
  const ab = activeProject?.artboards.find((a) => a.id === artboardId);
  if (!activeProject || !ab) return [];

  if (agentStore.demoMode) {
    await sleep(500);
    return [
      {
        category: 'Contrast & Accessibility',
        issue: 'Beberapa teks sekunder (text-stone-400 / text-slate-400) mendekati batas kontras WCAG AA.',
        suggestion: 'Gunakan warna teks lebih gelap (slate-600/700) pada latar terang.',
      },
      {
        category: 'Visual Hierarchy',
        issue: 'CTA utama bisa dibuat lebih menonjol dengan shadow halus dan padding vertikal lebih lega.',
        suggestion: 'Tambahkan shadow-md dan py-3 pada tombol aksi utama.',
      },
      {
        category: 'Spacing Consistency',
        issue: 'Jarak antar section bervariasi antara p-4 dan p-6.',
        suggestion: 'Standarkan padding container agar ritme vertikal lebih konsisten.',
      },
    ];
  }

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
  const agentStore = useAgentStore.getState();
  const activeProject = canvasStore.projects.find((p) => p.id === canvasStore.activeProjectId);
  const ab = activeProject?.artboards.find((a) => a.id === artboardId);
  if (!activeProject || !ab) return;

  canvasStore.pushHistory();

  if (agentStore.demoMode) {
    await sleep(500);
    const polished = ab.htmlContent
      .replace(/text-stone-400/g, 'text-stone-600')
      .replace(/text-slate-400/g, 'text-slate-600')
      .replace(/shadow-sm/g, 'shadow-md');
    canvasStore.updateArtboardHtml(artboardId, polished);
    return;
  }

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
  const agentStore = useAgentStore.getState();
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

  if (agentStore.demoMode) {
    await sleep(550);
    let updatedHtml = targetAb.htmlContent;
    if (/dark|gelap/i.test(comment.text)) {
      updatedHtml = updatedHtml
        .replace(/bg-\[#FAF7F2\]|bg-white|bg-slate-50/g, 'bg-slate-900')
        .replace(/text-\[#1F2937\]|text-slate-900|text-stone-900/g, 'text-slate-100');
    } else if (/notif|bell|badge|ikon/i.test(comment.text)) {
      updatedHtml = updatedHtml.replace(
        /<\/header>/i,
        `<span data-node-id="el-notif-${Date.now().toString(36)}" class="px-2.5 py-1 rounded-full bg-rose-500 text-white text-[10px] font-bold">🔔 3</span></header>`
      );
    } else {
      updatedHtml = updatedHtml.replace(
        /(<div[^>]+data-node-id="[^"]+"[^>]*>)/i,
        `$1<div data-node-id="el-resolved-${Date.now().toString(36)}" class="mx-4 mt-3 px-3 py-2 rounded-xl bg-blue-50 border border-blue-200 text-[11px] text-blue-700 font-medium">✓ Applied: ${escapeHtml(comment.text)}</div>`
      );
    }
    canvasStore.updateArtboardHtml(targetAb.id, updatedHtml);
    if (!comment.resolved) canvasStore.toggleCommentResolved(comment.id);
    return;
  }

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
  const agentStore = useAgentStore.getState();
  const activeProject = canvasStore.projects.find((p) => p.id === canvasStore.activeProjectId);
  const src = activeProject?.artboards.find((a) => a.id === artboardId);
  if (!activeProject || !src) return;

  const labels: Record<StateVariantType, string> = {
    dark: 'Dark Mode',
    loading: 'Loading Skeleton',
    empty: 'Empty State',
    error: 'Error State',
  };

  let variantHtml = src.htmlContent;
  const uid = Date.now().toString(36);

  if (agentStore.demoMode) {
    await sleep(500);
    if (variant === 'dark') {
      variantHtml = src.htmlContent
        .replace(/bg-\[#FAF7F2\]|bg-white|bg-slate-50|bg-stone-50/g, 'bg-slate-900')
        .replace(/bg-slate-100|bg-stone-100/g, 'bg-slate-800')
        .replace(/text-\[#1F2937\]|text-\[#1E1E1E\]|text-slate-900|text-stone-900/g, 'text-slate-100')
        .replace(/text-slate-500|text-stone-500|text-stone-600/g, 'text-slate-400')
        .replace(/border-stone-100|border-stone-200|border-slate-200|border-slate-100/g, 'border-slate-700');
    } else if (variant === 'loading') {
      variantHtml = `<div data-node-id="el-skel-${uid}-root" class="min-h-full bg-slate-50 p-6 flex flex-col gap-5 animate-pulse">
  <div data-node-id="el-skel-${uid}-hdr" class="flex items-center justify-between">
    <div data-node-id="el-skel-${uid}-h1" class="space-y-2"><div class="h-3 w-24 rounded bg-slate-200"></div><div class="h-6 w-44 rounded bg-slate-300"></div></div>
    <div data-node-id="el-skel-${uid}-av" class="w-10 h-10 rounded-full bg-slate-300"></div>
  </div>
  <div data-node-id="el-skel-${uid}-bar" class="h-11 w-full rounded-2xl bg-slate-200"></div>
  <div data-node-id="el-skel-${uid}-grid" class="grid grid-cols-2 gap-3.5 flex-1">
    <div data-node-id="el-skel-${uid}-c1" class="rounded-2xl bg-white p-3 border border-slate-200 space-y-3"><div class="h-28 rounded-xl bg-slate-200"></div><div class="h-4 w-3/4 rounded bg-slate-200"></div><div class="h-3 w-1/2 rounded bg-slate-100"></div></div>
    <div data-node-id="el-skel-${uid}-c2" class="rounded-2xl bg-white p-3 border border-slate-200 space-y-3"><div class="h-28 rounded-xl bg-slate-200"></div><div class="h-4 w-3/4 rounded bg-slate-200"></div><div class="h-3 w-1/2 rounded bg-slate-100"></div></div>
    <div data-node-id="el-skel-${uid}-c3" class="rounded-2xl bg-white p-3 border border-slate-200 space-y-3"><div class="h-28 rounded-xl bg-slate-200"></div><div class="h-4 w-3/4 rounded bg-slate-200"></div><div class="h-3 w-1/2 rounded bg-slate-100"></div></div>
    <div data-node-id="el-skel-${uid}-c4" class="rounded-2xl bg-white p-3 border border-slate-200 space-y-3"><div class="h-28 rounded-xl bg-slate-200"></div><div class="h-4 w-3/4 rounded bg-slate-200"></div><div class="h-3 w-1/2 rounded bg-slate-100"></div></div>
  </div>
</div>`;
    } else if (variant === 'empty') {
      variantHtml = `<div data-node-id="el-empty-${uid}-root" class="min-h-full bg-slate-50 text-slate-900 p-8 flex flex-col items-center justify-center text-center gap-4">
  <div data-node-id="el-empty-${uid}-icon" class="w-16 h-16 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center text-3xl">📭</div>
  <h2 data-node-id="el-empty-${uid}-title" class="text-lg font-bold">Belum Ada Data di ${escapeHtml(src.name)}</h2>
  <p data-node-id="el-empty-${uid}-desc" class="text-xs text-slate-500 max-w-xs leading-relaxed">Mulai tambahkan item pertama Anda atau sesuaikan filter pencarian untuk melihat konten di sini.</p>
  <button data-node-id="el-empty-${uid}-cta" class="px-5 py-2.5 rounded-xl text-white text-xs font-semibold shadow-sm" style="background:${activeProject.designTokens.primaryColor}">+ Tambah Item Pertama</button>
</div>`;
    } else {
      variantHtml = `<div data-node-id="el-err-${uid}-root" class="min-h-full bg-slate-50 text-slate-900 p-8 flex flex-col items-center justify-center text-center gap-4">
  <div data-node-id="el-err-${uid}-icon" class="w-16 h-16 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center text-3xl">⚠️</div>
  <h2 data-node-id="el-err-${uid}-title" class="text-lg font-bold text-slate-900">Gagal Memuat ${escapeHtml(src.name)}</h2>
  <p data-node-id="el-err-${uid}-desc" class="text-xs text-slate-500 max-w-xs leading-relaxed">Koneksi terputus atau server sedang sibuk (HTTP 503). Silakan coba muat ulang beberapa saat lagi.</p>
  <div data-node-id="el-err-${uid}-actions" class="flex gap-2">
    <button data-node-id="el-err-${uid}-retry" class="px-5 py-2.5 rounded-xl bg-rose-600 text-white text-xs font-semibold shadow-sm">Coba Lagi</button>
    <button data-node-id="el-err-${uid}-back" class="px-4 py-2.5 rounded-xl bg-white border border-slate-200 text-slate-700 text-xs font-semibold">Kembali</button>
  </div>
</div>`;
    }
  } else {
    const instructions: Record<StateVariantType, string> = {
      dark: 'Convert this exact screen into a high-contrast sleek Dark Mode variant.',
      loading: 'Convert this screen into a clean Tailwind animate-pulse Loading Skeleton matching the layout.',
      empty: 'Create a friendly, clean Empty State variant for this screen with an illustration/icon and CTA.',
      error: 'Create a helpful Error State variant for this screen with clear error copy and a Retry button.',
    };
    const { text: raw } = await callLLMWithFallback({
      role: 'builder',
      systemPrompt: buildBuilderSystemPrompt(activeProject.designTokens),
      userPrompt: `${instructions[variant]}\nPreserve unique data-node-id attributes.\n\nOriginal HTML:\n${src.htmlContent}`,
      timeoutMs: 60000,
    });
    variantHtml = sanitizeArtboardHtml(stripCodeFences(raw));
  }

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
  const agentStore = useAgentStore.getState();
  const activeProject = canvasStore.projects.find((p) => p.id === canvasStore.activeProjectId);
  if (!activeProject) return;

  const width = device === 'desktop' ? 1440 : 390;
  const height = device === 'desktop' ? 900 : 844;
  const uid = Date.now().toString(36);
  let clonedHtml = '';

  if (agentStore.demoMode) {
    await sleep(650);
    clonedHtml = `<div data-node-id="clone-${uid}-root" class="min-h-full bg-white text-slate-900 flex flex-col">
  <header data-node-id="clone-${uid}-header" class="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
    <div data-node-id="clone-${uid}-brand" class="flex items-center gap-2">
      <div data-node-id="clone-${uid}-dot" class="w-7 h-7 rounded-lg text-white text-xs font-bold flex items-center justify-center" style="background:${activeProject.designTokens.primaryColor}">UI</div>
      <span data-node-id="clone-${uid}-name" class="font-bold text-sm">Cloned Screenshot UI</span>
    </div>
    <span data-node-id="clone-${uid}-pill" class="px-2.5 py-1 rounded-full bg-blue-50 text-blue-600 text-[10px] font-semibold">Editable Clone</span>
  </header>
  <main data-node-id="clone-${uid}-main" class="p-6 space-y-5 flex-1">
    <div data-node-id="clone-${uid}-hero" class="rounded-2xl overflow-hidden border border-slate-200 shadow-sm">
      <img data-node-id="clone-${uid}-ref" src="${imageBase64}" alt="Reference" class="w-full h-44 object-cover opacity-90" />
      <div data-node-id="clone-${uid}-hero-body" class="p-4 space-y-1.5">
        <h2 data-node-id="clone-${uid}-h2" class="text-base font-bold">Reconstructed Layout (${device})</h2>
        <p data-node-id="clone-${uid}-p" class="text-xs text-slate-500">${escapeHtml(notes || 'Aktifkan BYOK Vision Agent di AI Squad agar Vision LLM merekonstruksi tiap komponen screenshot secara presisi.')}</p>
      </div>
    </div>
    <div data-node-id="clone-${uid}-actions" class="grid grid-cols-2 gap-3">
      <button data-node-id="clone-${uid}-cta1" class="py-2.5 px-4 rounded-xl text-white text-xs font-semibold" style="background:${activeProject.designTokens.primaryColor}">Primary CTA</button>
      <button data-node-id="clone-${uid}-cta2" class="py-2.5 px-4 rounded-xl bg-slate-100 text-slate-700 text-xs font-semibold">Secondary</button>
    </div>
  </main>
</div>`;
  } else {
    const { text: raw } = await callLLMWithFallback({
      role: 'builder',
      needsVision: true,
      imagesBase64: [imageBase64],
      systemPrompt: buildBuilderSystemPrompt(activeProject.designTokens),
      userPrompt: `Faithfully reconstruct this UI screenshot/sketch as clean editable HTML + Tailwind CSS for a ${width}x${height} (${device}) viewport. Every element MUST have a unique data-node-id attribute.${notes ? `\nExtra user notes: ${notes}` : ''}`,
      timeoutMs: 90000,
    });
    clonedHtml = sanitizeArtboardHtml(stripCodeFences(raw));
  }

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
