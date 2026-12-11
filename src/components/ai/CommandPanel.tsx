import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUp,
  Box,
  Clock,
  History,
  ImagePlus,
  Layers,
  Loader2,
  MessageSquare,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { useAgentStore } from '../../store/useAgentStore';
import { useCanvasStore } from '../../store/useCanvasStore';
import { useChatStore } from '../../store/useChatStore';
import type { ChatTurn } from '../../services/llmClient';
import {
  chatWithDesignAgent,
  cloneScreenshotToArtboard,
  executeParallelBuild,
  generatePlan,
  type PlanProposal,
} from '../../services/orchestrator';
import { PlanCard } from './PlanCard';

interface CommandPanelProps {
  onCloseMobile?: () => void;
}

function formatShortTime(ts: number): string {
  const d = new Date(ts);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${hh}:${mm}`;
}

export const CommandPanel: React.FC<CommandPanelProps> = ({ onCloseMobile }) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  const [activeTab, setActiveTab] = useState<'ai' | 'components'>('ai');
  const [showHistory, setShowHistory] = useState(false);
  const [images, setImages] = useState<string[]>([]);
  const [isChatting, setIsChatting] = useState(false);
  const [isPlanning, setIsPlanning] = useState(false);
  const [isBuilding, setIsBuilding] = useState(false);
  const [isCloningShot, setIsCloningShot] = useState(false);
  const [cloneDevice, setCloneDevice] = useState<'mobile' | 'desktop'>('mobile');
  const [plan, setPlan] = useState<PlanProposal | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [logs, setLogs] = useState<string[]>([]);

  const setSquadModalOpen = useAgentStore((s) => s.setSquadModalOpen);
  const getEffectiveAgents = useAgentStore((s) => s.getEffectiveAgents);
  const activeAgents = getEffectiveAgents();

  const activeProjectId = useCanvasStore((s) => s.activeProjectId) || 'default';
  const savedComponents = useCanvasStore((s) => s.savedComponents);
  const insertSavedComponent = useCanvasStore((s) => s.insertSavedComponent);
  const deleteSavedComponent = useCanvasStore((s) => s.deleteSavedComponent);

  const threads = useChatStore((s) => s.threads);
  const activeThreadId = useChatStore((s) => s.activeThreadId);
  const draftInput = useChatStore((s) => s.draftInput);
  const setDraftInput = useChatStore((s) => s.setDraftInput);
  const selectThread = useChatStore((s) => s.selectThread);
  const createNewThread = useChatStore((s) => s.createNewThread);
  const appendMessage = useChatStore((s) => s.appendMessage);
  const deleteThread = useChatStore((s) => s.deleteThread);

  const activeThread = useMemo(
    () => threads.find((t) => t.id === activeThreadId) || null,
    [threads, activeThreadId]
  );
  const messages = activeThread?.messages || [];

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, plan, logs.length, isChatting]);

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []).slice(0, 3 - images.length);
    for (const file of files) {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          setImages((prev) => [...prev.slice(0, 2), reader.result as string]);
        }
      };
      reader.readAsDataURL(file);
    }
    e.target.value = '';
  };

  const handleNewChat = async () => {
    setError(null);
    setPlan(null);
    setLogs([]);
    await createNewThread(activeProjectId);
    setShowHistory(false);
  };

  const handleSendChat = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const trimmed = draftInput.trim();
    if ((!trimmed && images.length === 0) || isChatting || isPlanning || isBuilding) return;

    setError(null);
    const attachedImages = images.length > 0 ? [...images] : undefined;
    setDraftInput('');
    setImages([]);
    setIsChatting(true);

    try {
      const updatedThread = await appendMessage(activeProjectId, {
        role: 'user',
        content: trimmed || '(Mengirim gambar referensi)',
        images: attachedImages,
      });

      const turns: ChatTurn[] = updatedThread.messages.map((m) => ({
        role: m.role,
        content: m.content,
        imagesBase64: m.images,
      }));

      const res = await chatWithDesignAgent(turns);
      await appendMessage(activeProjectId, {
        role: 'assistant',
        content: res.reply,
        agentName: res.agentName,
        agentColor: res.agentColor,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menghubungi AI Agent.');
    } finally {
      setIsChatting(false);
    }
  };

  const handlePlanFromChat = async () => {
    if (isChatting || isPlanning || isBuilding) return;
    const trimmed = draftInput.trim();

    const conversationParts: string[] = messages.map(
      (m) => `${m.role === 'user' ? 'User' : 'Designer'}: ${m.content}`
    );
    if (trimmed) {
      conversationParts.push(`User: ${trimmed}`);
    }

    const fullBrief = conversationParts.join('\n\n').trim();
    if (!fullBrief) {
      setError('Tulis ide desain atau diskusi singkat terlebih dahulu sebelum Build UI.');
      return;
    }

    const allImages = [
      ...messages.flatMap((m) => m.images || []),
      ...images,
    ].slice(-3);

    setError(null);
    setPlan(null);
    setIsPlanning(true);
    try {
      if (trimmed) {
        await appendMessage(activeProjectId, {
          role: 'user',
          content: trimmed,
          images: images.length > 0 ? [...images] : undefined,
        });
        setDraftInput('');
        setImages([]);
      }
      const proposal = await generatePlan(fullBrief, allImages);
      setPlan(proposal);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal membuat rencana UI.');
    } finally {
      setIsPlanning(false);
    }
  };

  const handleApproveBuild = async () => {
    if (!plan || isBuilding) return;
    setIsBuilding(true);
    setError(null);
    setLogs([`Memulai build ${plan.artboards.length} artboard...`]);
    onCloseMobile?.();
    try {
      await executeParallelBuild(plan, (msg) => {
        setLogs((prev) => [...prev, msg]);
      });
      await appendMessage(activeProjectId, {
        role: 'assistant',
        content: `Selesai membangun ${plan.artboards.length} artboard di canvas. Klik elemen mana pun untuk edit manual atau revisi.`,
        agentName: plan.plannerAgentName,
      });
      setPlan(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Build gagal.');
    } finally {
      setIsBuilding(false);
    }
  };

  const handleCloneScreenshot = async () => {
    if (images.length === 0 || isCloningShot) return;
    setError(null);
    setIsCloningShot(true);
    setLogs(['Mengubah screenshot menjadi artboard...']);
    try {
      await cloneScreenshotToArtboard(images[0], cloneDevice, draftInput.trim());
      setLogs((prev) => [...prev, 'Artboard hasil kloning selesai ditambahkan.']);
      setImages([]);
      await appendMessage(activeProjectId, {
        role: 'assistant',
        content: `Screenshot berhasil diubah menjadi artboard ${cloneDevice}.`,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengkloning screenshot.');
    } finally {
      setIsCloningShot(false);
    }
  };

  return (
    <aside className="w-[310px] sm:w-80 h-full bg-white dark:bg-[#161618] border-r border-zinc-200 dark:border-zinc-800/90 flex flex-col overflow-hidden">
      {/* Header */}
      <div className="h-11 px-3 border-b border-zinc-200 dark:border-zinc-800/90 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-1 bg-zinc-100 dark:bg-zinc-900 p-0.5 rounded-md">
          <button
            type="button"
            onClick={() => setActiveTab('ai')}
            className={`flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium transition-colors ${
              activeTab === 'ai'
                ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 shadow-sm'
                : 'text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200'
            }`}
          >
            <MessageSquare className="w-3 h-3" />
            <span>Chat</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('components')}
            className={`flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium transition-colors ${
              activeTab === 'components'
                ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 shadow-sm'
                : 'text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200'
            }`}
          >
            <Box className="w-3 h-3" />
            <span>Komponen</span>
            {savedComponents.length > 0 && (
              <span className="text-[10px] text-zinc-400">{savedComponents.length}</span>
            )}
          </button>
        </div>

        <div className="flex items-center gap-0.5">
          {activeTab === 'ai' && (
            <>
              <button
                type="button"
                onClick={() => setShowHistory((v) => !v)}
                title="Riwayat Chat"
                className={`flex items-center gap-1 px-1.5 py-1 rounded-md text-[11px] font-medium transition-colors ${
                  showHistory
                    ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                    : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                }`}
              >
                <History className="w-3.5 h-3.5" />
                {threads.length > 0 && (
                  <span className="text-[10px] font-mono">{threads.length}</span>
                )}
              </button>
              <button
                type="button"
                onClick={() => void handleNewChat()}
                title="Chat Baru"
                className="p-1.5 rounded-md text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </>
          )}
          {onCloseMobile && (
            <button
              type="button"
              onClick={onCloseMobile}
              title="Tutup panel (chat tetap tersimpan)"
              className="lg:hidden p-1.5 rounded-md text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Collapsible Chat History Drawer */}
      {activeTab === 'ai' && showHistory && (
        <div className="border-b border-zinc-200 dark:border-zinc-800 bg-zinc-50/90 dark:bg-zinc-900/90 max-h-56 overflow-y-auto shrink-0">
          <div className="px-3 py-2 flex items-center justify-between border-b border-zinc-200/70 dark:border-zinc-800/70">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
              Riwayat Chat ({threads.length})
            </span>
            <button
              type="button"
              onClick={() => void handleNewChat()}
              className="text-[11px] font-medium text-zinc-700 dark:text-zinc-300 hover:underline flex items-center gap-0.5"
            >
              <Plus className="w-3 h-3" />
              <span>Baru</span>
            </button>
          </div>

          {threads.length === 0 ? (
            <p className="px-3 py-4 text-[11px] text-zinc-500 text-center">
              Belum ada riwayat chat.
            </p>
          ) : (
            <div className="p-1.5 space-y-0.5">
              {threads.map((th) => {
                const isActive = th.id === activeThreadId;
                return (
                  <div
                    key={th.id}
                    className={`group flex items-center justify-between gap-1.5 px-2 py-1.5 rounded-md cursor-pointer transition-colors ${
                      isActive
                        ? 'bg-zinc-200/80 dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100'
                        : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200/40 dark:hover:bg-zinc-800/50'
                    }`}
                    onClick={() => {
                      selectThread(th.id);
                      setShowHistory(false);
                      setPlan(null);
                      setError(null);
                    }}
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-[11px] font-medium truncate">{th.title}</p>
                      <div className="flex items-center gap-2 text-[10px] text-zinc-400">
                        <span>{th.messages.length} pesan</span>
                        <span className="flex items-center gap-0.5">
                          <Clock className="w-2.5 h-2.5" />
                          {formatShortTime(th.updatedAt)}
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void deleteThread(th.id);
                      }}
                      title="Hapus riwayat"
                      className="opacity-0 group-hover:opacity-100 p-1 rounded text-zinc-400 hover:text-red-500 transition-opacity"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 1: AI DESIGN CHAT */}
      {activeTab === 'ai' ? (
        <>
          <div className="flex-1 overflow-y-auto px-3 py-3 space-y-3">
            {activeAgents.length === 0 && (
              <div className="p-3 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/60 space-y-2">
                <p className="text-xs font-medium text-zinc-800 dark:text-zinc-200">
                  Belum ada AI Agent aktif
                </p>
                <p className="text-[11px] text-zinc-500 leading-relaxed">
                  Tambahkan API key di AI Squad terlebih dahulu untuk mulai berdiskusi dan membangun UI.
                </p>
                <button
                  type="button"
                  onClick={() => setSquadModalOpen(true)}
                  className="px-2.5 py-1 rounded-md text-[11px] font-medium bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900"
                >
                  Buka AI Squad
                </button>
              </div>
            )}

            {/* Empty State */}
            {messages.length === 0 && !plan && activeAgents.length > 0 && (
              <div className="py-6 space-y-4">
                <div className="space-y-1">
                  <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100 tracking-tight">
                    Diskusi &amp; Rancang UI
                  </h3>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
                    Jelaskan ide aplikasi atau layar yang ingin dibuat. Setelah konsep cocok, tekan Build UI.
                  </p>
                </div>

                <div className="space-y-1.5">
                  {[
                    'Bantu rancang aplikasi catatan keuangan pribadi yang simpel.',
                    'Buat konsep dashboard SaaS analitik dengan mode gelap.',
                    'Rancang tampilan e-commerce fashion minimalis untuk mobile.',
                  ].map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => setDraftInput(prompt)}
                      className="w-full text-left px-2.5 py-2 rounded-lg text-[11px] text-zinc-600 dark:text-zinc-300 border border-zinc-200 dark:border-zinc-800 hover:bg-zinc-50 dark:hover:bg-zinc-800/60 transition-colors leading-snug"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Chat Messages */}
            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
              >
                {msg.role === 'assistant' && msg.agentName && (
                  <div className="flex items-center gap-1.5 mb-1 px-0.5">
                    <span
                      className="w-1.5 h-1.5 rounded-full"
                      style={{ backgroundColor: msg.agentColor || '#71717a' }}
                    />
                    <span className="text-[10px] font-medium text-zinc-500">
                      {msg.agentName}
                    </span>
                    <span className="text-[10px] text-zinc-400">
                      {formatShortTime(msg.createdAt)}
                    </span>
                  </div>
                )}

                <div
                  className={`max-w-[92%] rounded-xl px-3 py-2 text-[12px] leading-relaxed whitespace-pre-line break-words ${
                    msg.role === 'user'
                      ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
                      : 'bg-zinc-50 dark:bg-zinc-900/80 text-zinc-800 dark:text-zinc-200 border border-zinc-200/80 dark:border-zinc-800'
                  }`}
                >
                  {msg.images && msg.images.length > 0 && (
                    <div className="flex gap-1.5 mb-2 flex-wrap">
                      {msg.images.map((src, i) => (
                        <img
                          key={i}
                          src={src}
                          alt="Referensi"
                          className="w-14 h-14 object-cover rounded-md border border-black/10"
                        />
                      ))}
                    </div>
                  )}
                  {msg.content}
                </div>
              </div>
            ))}

            {/* Typing indicator */}
            {isChatting && (
              <div className="flex items-center gap-2 text-[11px] text-zinc-500 px-1">
                <Loader2 className="w-3 h-3 animate-spin" />
                <span>Menulis balasan...</span>
              </div>
            )}

            {/* Plan Card */}
            {plan && (
              <PlanCard
                plan={plan}
                isBuilding={isBuilding}
                onChangeAssignment={(tempId, agentId) =>
                  setPlan((prev) =>
                    prev
                      ? {
                          ...prev,
                          artboards: prev.artboards.map((ab) =>
                            ab.tempId === tempId ? { ...ab, assignedAgentId: agentId } : ab
                          ),
                        }
                      : null
                  )
                }
                onApprove={handleApproveBuild}
                onCancel={() => setPlan(null)}
              />
            )}

            {/* Build Logs */}
            {logs.length > 0 && (
              <div className="rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/60 p-2.5 space-y-1">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
                    Aktivitas Build
                  </span>
                  {!isBuilding && !isCloningShot && (
                    <button
                      type="button"
                      onClick={() => setLogs([])}
                      className="text-[10px] text-zinc-400 hover:text-zinc-600"
                    >
                      Tutup
                    </button>
                  )}
                </div>
                {logs.map((l, idx) => (
                  <p key={idx} className="text-[11px] text-zinc-600 dark:text-zinc-400">
                    {l}
                  </p>
                ))}
              </div>
            )}

            {/* Error Notice */}
            {error && (
              <div className="p-2.5 rounded-lg bg-red-500/10 border border-red-500/20 text-[11px] text-red-600 dark:text-red-400 space-y-1.5">
                <p className="leading-relaxed break-words">{error}</p>
                <button
                  type="button"
                  onClick={() => setSquadModalOpen(true)}
                  className="text-[11px] font-medium underline"
                >
                  Cek konfigurasi AI Squad
                </button>
              </div>
            )}

            <div ref={chatEndRef} />
          </div>

          {/* Composer */}
          <form
            onSubmit={handleSendChat}
            className="p-2.5 border-t border-zinc-200 dark:border-zinc-800/90 bg-white dark:bg-[#161618] space-y-2 shrink-0"
          >
            {/* Attached Image Previews + Optional Clone Action */}
            {images.length > 0 && (
              <div className="space-y-1.5">
                <div className="flex items-center gap-1.5 flex-wrap">
                  {images.map((src, i) => (
                    <div key={i} className="relative group">
                      <img
                        src={src}
                        alt="Upload"
                        className="w-11 h-11 object-cover rounded-md border border-zinc-200 dark:border-zinc-700"
                      />
                      <button
                        type="button"
                        onClick={() => setImages((prev) => prev.filter((_, idx) => idx !== i))}
                        className="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full bg-zinc-900 text-white flex items-center justify-center"
                      >
                        <X className="w-2.5 h-2.5" />
                      </button>
                    </div>
                  ))}
                </div>
                <div className="flex items-center gap-1.5">
                  <select
                    value={cloneDevice}
                    onChange={(e) => setCloneDevice(e.target.value as 'mobile' | 'desktop')}
                    className="text-[11px] px-2 py-1 rounded-md border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-900 text-zinc-700 dark:text-zinc-200"
                  >
                    <option value="mobile">Mobile (390×844)</option>
                    <option value="desktop">Desktop (1440×900)</option>
                  </select>
                  <button
                    type="button"
                    disabled={isCloningShot}
                    onClick={() => void handleCloneScreenshot()}
                    className="flex-1 py-1 px-2 rounded-md text-[11px] font-medium border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-800 dark:text-zinc-200 disabled:opacity-50"
                  >
                    {isCloningShot ? 'Mengkloning...' : 'Kloning ke Artboard'}
                  </button>
                </div>
              </div>
            )}

            <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/70 focus-within:border-zinc-400 dark:focus-within:border-zinc-600 transition-colors">
              <textarea
                rows={2}
                value={draftInput}
                onChange={(e) => setDraftInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void handleSendChat();
                  }
                }}
                placeholder="Tulis pesan atau ide desain..."
                className="w-full px-3 pt-2.5 pb-1.5 bg-transparent text-xs text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 resize-none focus:outline-none"
              />

              <div className="px-2 pb-2 flex items-center justify-between gap-1.5">
                <div className="flex items-center gap-1">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    multiple
                    onChange={handleImageUpload}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={images.length >= 3}
                    title="Lampirkan gambar referensi"
                    className="p-1.5 rounded-md text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-200/60 dark:hover:bg-zinc-800 disabled:opacity-40 transition-colors"
                  >
                    <ImagePlus className="w-3.5 h-3.5" />
                  </button>

                  <button
                    type="button"
                    disabled={
                      isChatting ||
                      isPlanning ||
                      isBuilding ||
                      (messages.length === 0 && !draftInput.trim())
                    }
                    onClick={() => void handlePlanFromChat()}
                    title="Ubah hasil diskusi menjadi rencana artboard"
                    className="flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-700 text-zinc-800 dark:text-zinc-100 disabled:opacity-40 transition-colors"
                  >
                    {isPlanning ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : (
                      <Layers className="w-3 h-3" />
                    )}
                    <span>Build UI</span>
                  </button>
                </div>

                <button
                  type="submit"
                  disabled={
                    (!draftInput.trim() && images.length === 0) ||
                    isChatting ||
                    isPlanning ||
                    isBuilding
                  }
                  title="Kirim pesan"
                  className="p-1.5 rounded-md bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-100 dark:hover:bg-zinc-200 disabled:opacity-30 text-white dark:text-zinc-900 transition-colors"
                >
                  {isChatting ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <ArrowUp className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
            </div>
          </form>
        </>
      ) : (
        /* TAB 2: REUSABLE COMPONENT LIBRARY */
        <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
          <p className="text-[11px] text-zinc-500 leading-relaxed">
            Simpan elemen dari Inspector agar bisa dipakai ulang di artboard lain.
          </p>
          {savedComponents.length === 0 ? (
            <div className="py-10 text-center space-y-1.5">
              <Box className="w-6 h-6 mx-auto text-zinc-300 dark:text-zinc-700" />
              <p className="text-xs text-zinc-500">Belum ada komponen tersimpan.</p>
            </div>
          ) : (
            <div className="space-y-1.5">
              {savedComponents.map((comp) => (
                <div
                  key={comp.id}
                  className="p-2.5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50/70 dark:bg-zinc-900/50 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-zinc-800 dark:text-zinc-100 truncate">
                      {comp.name}
                    </p>
                    <p className="text-[10px] text-zinc-400">
                      {new Date(comp.createdAt).toLocaleDateString()}
                    </p>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => insertSavedComponent(comp.id)}
                      className="px-2 py-1 rounded-md text-[11px] font-medium bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900"
                    >
                      Sisipkan
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteSavedComponent(comp.id)}
                      className="p-1 rounded-md text-zinc-400 hover:text-red-500"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </aside>
  );
};
