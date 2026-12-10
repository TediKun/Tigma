import React, { useEffect, useRef, useState } from 'react';
import {
  Bot,
  Box,
  ImagePlus,
  Layers,
  Loader2,
  Plus,
  Send,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { useAgentStore } from '../../store/useAgentStore';
import { useCanvasStore } from '../../store/useCanvasStore';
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

interface UiChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  images?: string[];
  agentName?: string;
  agentColor?: string;
}

export const CommandPanel: React.FC<CommandPanelProps> = ({ onCloseMobile }) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  const [activeTab, setActiveTab] = useState<'ai' | 'components'>('ai');
  const [messages, setMessages] = useState<UiChatMessage[]>([]);
  const [input, setInput] = useState('');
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

  const savedComponents = useCanvasStore((s) => s.savedComponents);
  const insertSavedComponent = useCanvasStore((s) => s.insertSavedComponent);
  const deleteSavedComponent = useCanvasStore((s) => s.deleteSavedComponent);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, plan, logs, isChatting]);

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

  // Conversational chat (pen.dev style discussion before building UI)
  const handleSendChat = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const trimmed = input.trim();
    if ((!trimmed && images.length === 0) || isChatting || isPlanning || isBuilding) return;

    setError(null);
    const userMsg: UiChatMessage = {
      id: `msg_${Date.now()}_u`,
      role: 'user',
      content: trimmed || '(Mengirim gambar referensi)',
      images: images.length > 0 ? [...images] : undefined,
    };

    const nextMessages = [...messages, userMsg];
    setMessages(nextMessages);
    setInput('');
    setImages([]);
    setIsChatting(true);

    try {
      const turns: ChatTurn[] = nextMessages.map((m) => ({
        role: m.role,
        content: m.content,
        imagesBase64: m.images,
      }));
      const res = await chatWithDesignAgent(turns);
      setMessages((prev) => [
        ...prev,
        {
          id: `msg_${Date.now()}_a`,
          role: 'assistant',
          content: res.reply,
          agentName: res.agentName,
          agentColor: res.agentColor,
        },
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menghubungi AI Agent.');
    } finally {
      setIsChatting(false);
    }
  };

  // Turn the chat discussion (or current input) into an actionable UI Plan Card
  const handlePlanFromChat = async () => {
    if (isChatting || isPlanning || isBuilding) return;
    const trimmed = input.trim();

    const conversationParts: string[] = messages.map(
      (m) => `${m.role === 'user' ? 'User' : 'Designer AI'}: ${m.content}`
    );
    if (trimmed) {
      conversationParts.push(`User: ${trimmed}`);
    }

    const fullBrief = conversationParts.join('\n\n').trim();
    if (!fullBrief) {
      setError('Tulis ide desain atau diskusi dulu sebelum membuat Plan UI.');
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
      const proposal = await generatePlan(fullBrief, allImages);
      setPlan(proposal);
      if (trimmed) {
        setMessages((prev) => [
          ...prev,
          { id: `msg_${Date.now()}_p`, role: 'user', content: trimmed },
        ]);
        setInput('');
      }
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
    setLogs([`🚀 Memulai build paralel ${plan.artboards.length} artboard...`]);
    onCloseMobile?.();
    try {
      await executeParallelBuild(plan, (msg) => {
        setLogs((prev) => [...prev, msg]);
      });
      setMessages((prev) => [
        ...prev,
        {
          id: `msg_${Date.now()}_done`,
          role: 'assistant',
          content: `Selesai membangun ${plan.artboards.length} artboard di canvas! Klik elemen mana pun untuk edit manual atau AI Revise.`,
          agentName: plan.plannerAgentName,
        },
      ]);
      setPlan(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Build gagal.');
    } finally {
      setIsBuilding(false);
    }
  };

  return (
    <aside className="w-80 h-full bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 flex flex-col overflow-hidden">
      {/* Header */}
      <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-blue-500" />
          <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-200">
            AI Studio Chat
          </h2>
        </div>
        <div className="flex items-center gap-1">
          {messages.length > 0 && activeTab === 'ai' && (
            <button
              type="button"
              onClick={() => {
                setMessages([]);
                setPlan(null);
                setLogs([]);
                setError(null);
              }}
              title="Clear Chat"
              className="p-1 rounded-lg text-slate-400 hover:text-red-500 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <Trash2 className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={() => setSquadModalOpen(true)}
            className="flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold bg-blue-500/10 text-blue-600 dark:text-blue-400 hover:bg-blue-500/20"
          >
            <Bot className="w-3.5 h-3.5" />
            <span>{activeAgents.length}</span>
          </button>
          {onCloseMobile && (
            <button
              type="button"
              onClick={onCloseMobile}
              className="lg:hidden p-1 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Tabs: Chat | Components */}
      <div className="px-3 pt-2 pb-1.5 flex gap-1 border-b border-slate-200 dark:border-slate-800 shrink-0">
        <button
          type="button"
          onClick={() => setActiveTab('ai')}
          className={`flex-1 flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
            activeTab === 'ai'
              ? 'bg-blue-600/15 text-blue-600 dark:text-blue-400'
              : 'text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          <Sparkles className="w-3.5 h-3.5" />
          <span>Chat &amp; Build</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('components')}
          className={`flex-1 flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
            activeTab === 'components'
              ? 'bg-blue-600/15 text-blue-600 dark:text-blue-400'
              : 'text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800'
          }`}
        >
          <Box className="w-3.5 h-3.5" />
          <span>Components ({savedComponents.length})</span>
        </button>
      </div>

      {activeTab === 'components' ? (
        <div className="flex-1 overflow-y-auto p-3.5 space-y-2.5">
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Pilih elemen di canvas lalu klik <strong>Save to Components</strong> di Visual Inspector untuk menyimpannya di sini.
          </p>
          {savedComponents.length === 0 ? (
            <div className="p-4 rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 text-center text-xs text-slate-500">
              Library komponen masih kosong.
            </div>
          ) : (
            <div className="space-y-2">
              {savedComponents.map((comp) => (
                <div
                  key={comp.id}
                  className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold truncate">{comp.name}</p>
                    <p className="text-[10px] text-slate-400 font-mono truncate">
                      {comp.html.slice(0, 40)}...
                    </p>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => insertSavedComponent(comp.id)}
                      className="flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold bg-blue-600 text-white hover:bg-blue-700"
                    >
                      <Plus className="w-3 h-3" />
                      <span>Insert</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void deleteSavedComponent(comp.id)}
                      className="p-1 rounded-lg text-red-500 hover:bg-red-500/10"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <>
          {/* Scrollable Chat History + Plan Card */}
          <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
            {activeAgents.length === 0 && (
              <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/25 space-y-2">
                <p className="text-[11px] text-amber-700 dark:text-amber-300 leading-relaxed">
                  Belum ada API Key AI yang aktif. Tambahkan minimal 1 Agent (Gemini / OpenRouter / Groq) di <strong>AI Squad</strong> untuk mulai chat &amp; generate UI.
                </p>
                <button
                  type="button"
                  onClick={() => setSquadModalOpen(true)}
                  className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-amber-600 hover:bg-amber-700 text-white"
                >
                  Buka AI Squad
                </button>
              </div>
            )}

            {messages.length === 0 && !plan && (
              <div className="p-4 rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 text-center space-y-1.5">
                <Sparkles className="w-5 h-5 text-blue-500 mx-auto" />
                <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                  Diskusi &amp; Bangun UI/UX
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                  Ngobrol santai dulu soal konsep, warna, dan halaman yang diinginkan. Kalau sudah cocok, klik <strong>Build UI</strong> untuk langsung membuat Artboard di canvas!
                </p>
              </div>
            )}

            {messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex flex-col gap-1 ${
                  msg.role === 'user' ? 'items-end' : 'items-start'
                }`}
              >
                {msg.role === 'assistant' && msg.agentName && (
                  <div className="flex items-center gap-1.5 px-1">
                    <span
                      style={{ backgroundColor: msg.agentColor || '#3B82F6' }}
                      className="w-2 h-2 rounded-full"
                    />
                    <span className="text-[10px] font-semibold text-slate-400">
                      {msg.agentName}
                    </span>
                  </div>
                )}

                <div
                  className={`max-w-[92%] rounded-2xl px-3 py-2 text-xs leading-relaxed whitespace-pre-wrap break-words ${
                    msg.role === 'user'
                      ? 'bg-blue-600 text-white rounded-br-sm'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100 rounded-bl-sm'
                  }`}
                >
                  {msg.images && msg.images.length > 0 && (
                    <div className="flex gap-1.5 mb-2 flex-wrap">
                      {msg.images.map((src, i) => (
                        <img
                          key={i}
                          src={src}
                          alt="ref"
                          className="w-12 h-12 rounded-lg object-cover border border-white/20"
                        />
                      ))}
                    </div>
                  )}
                  {msg.content}
                </div>
              </div>
            ))}

            {isChatting && (
              <div className="flex items-center gap-2 text-xs text-slate-400 px-1">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-500" />
                <span>AI sedang mengetik...</span>
              </div>
            )}

            {/* Error Banner */}
            {error && (
              <div className="p-2.5 rounded-xl bg-red-500/10 border border-red-500/25 text-[11px] text-red-600 dark:text-red-400 space-y-1.5">
                <p className="break-words">{error}</p>
                <button
                  type="button"
                  onClick={() => setSquadModalOpen(true)}
                  className="text-[10px] font-semibold underline hover:opacity-80"
                >
                  Cek konfigurasi AI Squad →
                </button>
              </div>
            )}

            {/* Interactive Plan Card */}
            {plan && (
              <PlanCard
                plan={plan}
                isBuilding={isBuilding}
                onChangeAssignment={(tempId, agentId) => {
                  setPlan((prev) =>
                    prev
                      ? {
                          ...prev,
                          artboards: prev.artboards.map((ab) =>
                            ab.tempId === tempId ? { ...ab, assignedAgentId: agentId } : ab
                          ),
                        }
                      : null
                  );
                }}
                onApprove={() => void handleApproveBuild()}
                onCancel={() => setPlan(null)}
              />
            )}

            {/* Activity Logs */}
            {logs.length > 0 && (
              <div className="space-y-1 pt-2 border-t border-slate-200 dark:border-slate-800">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Squad Activity
                </p>
                <div className="space-y-1">
                  {logs.map((line, i) => (
                    <p
                      key={i}
                      className="text-[11px] text-slate-600 dark:text-slate-300 leading-snug"
                    >
                      {line}
                    </p>
                  ))}
                </div>
              </div>
            )}
            <div ref={chatEndRef} />
          </div>

          {/* Bottom Composer */}
          <div className="p-3 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2 shrink-0">
            {/* Uploaded Reference Images + 1-Click Screenshot-to-UI Cloner */}
            {images.length > 0 && (
              <div className="space-y-2 p-2 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                <div className="flex items-center gap-2 flex-wrap">
                  {images.map((src, idx) => (
                    <div
                      key={idx}
                      className="relative w-12 h-12 rounded-lg overflow-hidden border border-slate-300 dark:border-slate-700"
                    >
                      <img src={src} alt="ref" className="w-full h-full object-cover" />
                      <button
                        type="button"
                        onClick={() => setImages((prev) => prev.filter((_, i) => i !== idx))}
                        className="absolute top-0.5 right-0.5 p-0.5 rounded-full bg-black/70 text-white"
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
                    className="px-2 py-1 rounded-lg text-[11px] bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700"
                  >
                    <option value="mobile">Mobile</option>
                    <option value="desktop">Desktop</option>
                  </select>
                  <button
                    type="button"
                    disabled={isCloningShot || isBuilding}
                    onClick={async () => {
                      setIsCloningShot(true);
                      setError(null);
                      try {
                        await cloneScreenshotToArtboard(images[0], cloneDevice, input.trim());
                        setLogs((prev) => [
                          ...prev,
                          `📸 Screenshot di-clone menjadi editable Artboard (${cloneDevice})`,
                        ]);
                        setImages([]);
                        onCloseMobile?.();
                      } catch (err) {
                        setError(
                          err instanceof Error ? err.message : 'Gagal clone screenshot.'
                        );
                      } finally {
                        setIsCloningShot(false);
                      }
                    }}
                    className="flex-1 flex items-center justify-center gap-1 py-1 px-2 rounded-lg text-[11px] font-semibold bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white"
                  >
                    {isCloningShot ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : (
                      <Sparkles className="w-3 h-3" />
                    )}
                    <span>Clone Screenshot</span>
                  </button>
                </div>
              </div>
            )}

            <form onSubmit={handleSendChat} className="space-y-2">
              <textarea
                rows={2}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void handleSendChat();
                  }
                }}
                placeholder="Ngobrol / diskusikan ide UI-UX Anda di sini... (Enter untuk kirim)"
                className="w-full p-2.5 rounded-xl text-xs bg-slate-100 dark:bg-slate-800/80 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
              />

              <div className="flex items-center justify-between gap-1.5">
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
                  disabled={images.length >= 3}
                  onClick={() => fileInputRef.current?.click()}
                  title="Upload gambar referensi (maks 3)"
                  className="flex items-center gap-1 px-2 py-1.5 rounded-lg text-[11px] font-medium text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-40"
                >
                  <ImagePlus className="w-3.5 h-3.5" />
                  <span>{images.length}/3</span>
                </button>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={
                      (messages.length === 0 && !input.trim()) ||
                      isPlanning ||
                      isBuilding ||
                      isChatting
                    }
                    onClick={() => void handlePlanFromChat()}
                    title="Buat Plan Card & bangun Artboard dari hasil diskusi"
                    className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-[11px] font-semibold bg-emerald-600 hover:bg-emerald-700 disabled:opacity-45 text-white shadow-sm"
                  >
                    {isPlanning ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Layers className="w-3.5 h-3.5" />
                    )}
                    <span>{isPlanning ? 'Planning...' : 'Build UI'}</span>
                  </button>

                  <button
                    type="submit"
                    disabled={
                      (!input.trim() && images.length === 0) ||
                      isChatting ||
                      isPlanning ||
                      isBuilding
                    }
                    title="Kirim pesan diskusi"
                    className="flex items-center gap-1 px-3 py-1.5 rounded-xl text-[11px] font-semibold bg-blue-600 hover:bg-blue-700 disabled:opacity-45 text-white shadow-sm"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>Chat</span>
                  </button>
                </div>
              </div>
            </form>
          </div>
        </>
      )}
    </aside>
  );
};
