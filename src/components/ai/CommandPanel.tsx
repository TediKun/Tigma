import React, { useRef, useState } from 'react';
import {
  Bot,
  Box,
  ImagePlus,
  Loader2,
  Plus,
  Send,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { useAgentStore } from '../../store/useAgentStore';
import { useCanvasStore } from '../../store/useCanvasStore';
import {
  cloneScreenshotToArtboard,
  executeParallelBuild,
  generatePlan,
  type PlanProposal,
} from '../../services/orchestrator';
import { PlanCard } from './PlanCard';

interface CommandPanelProps {
  onCloseMobile?: () => void;
}

const QUICK_PROMPTS = [
  'Buat UI aplikasi kasir kopi mobile 3 halaman: Login, Menu, Pembayaran',
  'Buat SaaS Analytics Dashboard desktop modern dengan dark sidebar',
];

export const CommandPanel: React.FC<CommandPanelProps> = ({ onCloseMobile }) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [activeTab, setActiveTab] = useState<'ai' | 'components'>('ai');
  const [prompt, setPrompt] = useState('');
  const [images, setImages] = useState<string[]>([]);
  const [isPlanning, setIsPlanning] = useState(false);
  const [isBuilding, setIsBuilding] = useState(false);
  const [isCloningShot, setIsCloningShot] = useState(false);
  const [cloneDevice, setCloneDevice] = useState<'mobile' | 'desktop'>('mobile');
  const [plan, setPlan] = useState<PlanProposal | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [logs, setLogs] = useState<string[]>([]);

  const demoMode = useAgentStore((s) => s.demoMode);
  const setSquadModalOpen = useAgentStore((s) => s.setSquadModalOpen);
  const getEffectiveAgents = useAgentStore((s) => s.getEffectiveAgents);
  const activeAgents = getEffectiveAgents();

  const savedComponents = useCanvasStore((s) => s.savedComponents);
  const insertSavedComponent = useCanvasStore((s) => s.insertSavedComponent);
  const deleteSavedComponent = useCanvasStore((s) => s.deleteSavedComponent);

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

  const handleCreatePlan = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!prompt.trim() || isPlanning || isBuilding) return;
    setError(null);
    setPlan(null);
    setIsPlanning(true);
    try {
      const proposal = await generatePlan(prompt.trim(), images);
      setPlan(proposal);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal membuat rencana.');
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
      <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-blue-500" />
          <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-200">
            AI Command Center
          </h2>
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setSquadModalOpen(true)}
            className="flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold bg-blue-500/10 text-blue-600 dark:text-blue-400 hover:bg-blue-500/20"
          >
            <Bot className="w-3.5 h-3.5" />
            <span>{demoMode ? 'Demo' : activeAgents.length}</span>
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

      {/* Tabs: AI Prompt | Components */}
      <div className="px-3 pt-2.5 pb-1 flex gap-1 border-b border-slate-200 dark:border-slate-800">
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
          <span>AI Prompt</span>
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

      {/* Scrollable Content */}
      <div className="flex-1 overflow-y-auto p-3.5 space-y-3.5">
        {activeTab === 'components' ? (
          <div className="space-y-2.5">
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
        {/* Prompt Input Form */}
        <form onSubmit={handleCreatePlan} className="space-y-2.5">
          <textarea
            rows={3}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="Deskripsikan UI yang ingin dibuat (misal: aplikasi kasir kopi mobile 3 halaman)..."
            className="w-full p-3 rounded-xl text-xs bg-slate-100 dark:bg-slate-800/80 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
          />

          {/* Uploaded Reference Images + 1-Click Screenshot-to-UI Cloner (#5) */}
          {images.length > 0 && (
            <div className="space-y-2 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
              <div className="flex items-center gap-2 flex-wrap">
                {images.map((src, idx) => (
                  <div key={idx} className="relative w-14 h-14 rounded-lg overflow-hidden border border-slate-300 dark:border-slate-700">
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
                      await cloneScreenshotToArtboard(images[0], cloneDevice, prompt.trim());
                      setLogs((prev) => [
                        ...prev,
                        `📸 Screenshot di-clone menjadi editable Artboard (${cloneDevice})`,
                      ]);
                      onCloseMobile?.();
                    } catch (err) {
                      setError(
                        err instanceof Error ? err.message : 'Gagal clone screenshot.'
                      );
                    } finally {
                      setIsCloningShot(false);
                    }
                  }}
                  className="flex-1 flex items-center justify-center gap-1 py-1.5 px-2 rounded-lg text-[11px] font-semibold bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white"
                >
                  {isCloningShot ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <Sparkles className="w-3 h-3" />
                  )}
                  <span>Clone Screenshot → UI</span>
                </button>
              </div>
            </div>
          )}

          <div className="flex items-center justify-between gap-2">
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
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-medium text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-40"
            >
              <ImagePlus className="w-3.5 h-3.5" />
              <span>Ref ({images.length}/3)</span>
            </button>

            <button
              type="submit"
              disabled={!prompt.trim() || isPlanning || isBuilding}
              className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white shadow-sm"
            >
              {isPlanning ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Send className="w-3.5 h-3.5" />
              )}
              <span>{isPlanning ? 'Planning...' : 'Plan UI'}</span>
            </button>
          </div>
        </form>

        {/* Quick Prompts */}
        {!plan && (
          <div className="space-y-1.5">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Quick Prompts
            </p>
            <div className="space-y-1.5">
              {QUICK_PROMPTS.map((qp, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => setPrompt(qp)}
                  className="w-full text-left p-2 rounded-xl text-[11px] text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/50 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200/70 dark:border-slate-700/60 transition-colors"
                >
                  {qp}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Error Banner */}
        {error && (
          <div className="p-2.5 rounded-xl bg-red-500/10 border border-red-500/20 text-[11px] text-red-600 dark:text-red-400">
            {error}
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
          </>
        )}
      </div>
    </aside>
  );
};
