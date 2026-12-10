import React, { useState } from 'react';
import {
  Bot,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
  Wifi,
  X,
  XCircle,
  Zap,
} from 'lucide-react';
import type { AgentProfile, AgentRole, LLMProvider } from '../../types';
import { DEMO_AGENTS, useAgentStore } from '../../store/useAgentStore';
import { testAgentConnection } from '../../services/llmClient';

const PRESET_COLORS = ['#EF4444', '#10B981', '#F59E0B', '#3B82F6', '#8B5CF6', '#EC4899'];

const DEFAULT_MODEL_BY_PROVIDER: Record<LLMProvider, string> = {
  gemini: 'gemini-2.5-flash',
  openrouter: 'google/gemma-3-27b-it:free',
  openai_compatible: 'llama-3.3-70b-versatile',
};

export const AgentSquadModal: React.FC = () => {
  const squadModalOpen = useAgentStore((s) => s.squadModalOpen);
  const setSquadModalOpen = useAgentStore((s) => s.setSquadModalOpen);
  const agents = useAgentStore((s) => s.agents);
  const demoMode = useAgentStore((s) => s.demoMode);
  const simulateRateLimit = useAgentStore((s) => s.simulateRateLimit);
  const setDemoMode = useAgentStore((s) => s.setDemoMode);
  const setSimulateRateLimit = useAgentStore((s) => s.setSimulateRateLimit);
  const addAgent = useAgentStore((s) => s.addAgent);
  const updateAgent = useAgentStore((s) => s.updateAgent);
  const deleteAgent = useAgentStore((s) => s.deleteAgent);

  const [showForm, setShowForm] = useState(false);
  const [editingAgentId, setEditingAgentId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [cursorColor, setCursorColor] = useState('#3B82F6');
  const [provider, setProvider] = useState<LLMProvider>('gemini');
  const [apiKey, setApiKey] = useState('');
  const [showKey, setShowKey] = useState(false);
  const [baseUrl, setBaseUrl] = useState('https://api.groq.com/openai/v1');
  const [modelId, setModelId] = useState(DEFAULT_MODEL_BY_PROVIDER.gemini);
  const [role, setRole] = useState<AgentRole>('any');
  const [supportsVision, setSupportsVision] = useState(true);
  const [priority, setPriority] = useState(1);

  const [testingId, setTestingId] = useState<string | null>(null);
  const [testResults, setTestResults] = useState<
    Record<string, { ok: boolean; message: string }>
  >({});

  if (!squadModalOpen) return null;

  const handleProviderChange = (next: LLMProvider) => {
    setProvider(next);
    setModelId(DEFAULT_MODEL_BY_PROVIDER[next]);
  };

  const resetForm = () => {
    setEditingAgentId(null);
    setName('');
    setCursorColor('#3B82F6');
    setProvider('gemini');
    setApiKey('');
    setBaseUrl('https://api.groq.com/openai/v1');
    setModelId(DEFAULT_MODEL_BY_PROVIDER.gemini);
    setRole('any');
    setSupportsVision(true);
    setPriority(agents.length + 1);
  };

  const openEditForm = (agent: AgentProfile) => {
    setEditingAgentId(agent.id);
    setName(agent.name);
    setCursorColor(agent.cursorColor);
    setProvider(agent.provider);
    setApiKey(agent.apiKey);
    setBaseUrl(agent.baseUrl || 'https://api.groq.com/openai/v1');
    setModelId(agent.modelId);
    setRole(agent.role);
    setSupportsVision(agent.supportsVision);
    setPriority(agent.priority);
    setShowForm(true);
  };

  const handleAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !modelId.trim()) return;
    const payload = {
      name: name.trim(),
      cursorColor,
      provider,
      apiKey: apiKey.trim(),
      baseUrl: provider === 'openai_compatible' ? baseUrl.trim() : undefined,
      modelId: modelId.trim(),
      role,
      supportsVision,
      priority: Number(priority) || 1,
    };
    if (editingAgentId) {
      await updateAgent(editingAgentId, payload);
    } else {
      await addAgent({ ...payload, isEnabled: true });
    }
    resetForm();
    setShowForm(false);
  };

  const handleTest = async (agent: AgentProfile) => {
    setTestingId(agent.id);
    const res = await testAgentConnection(agent);
    setTestResults((prev) => ({ ...prev, [agent.id]: res }));
    setTestingId(null);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/60 backdrop-blur-sm">
      <div className="w-full max-w-2xl max-h-[90vh] rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-blue-600 text-white flex items-center justify-center">
              <Bot className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                AI Squad Manager (BYOK)
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Multi-Agent API Keys · Named Live Cursors · Auto-Fallback 429
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setSquadModalOpen(false)}
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {/* Demo Mode Banner */}
          <div className="p-3.5 rounded-xl bg-indigo-50 dark:bg-indigo-500/10 border border-indigo-200/80 dark:border-indigo-500/25 space-y-2.5">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
                <div>
                  <p className="text-xs font-semibold text-indigo-950 dark:text-indigo-200">
                    Demo / Mock Squad Mode
                  </p>
                  <p className="text-[11px] text-indigo-700/80 dark:text-indigo-300/80">
                    Uji Plan Card, multi-cursor paralel, dan estafet 429 tanpa kuota API Key.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDemoMode(!demoMode)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors shrink-0 ${
                  demoMode
                    ? 'bg-indigo-600 text-white'
                    : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-300 dark:border-slate-700'
                }`}
              >
                {demoMode ? 'ON' : 'OFF'}
              </button>
            </div>

            {demoMode && (
              <label className="flex items-center gap-2 text-[11px] text-indigo-800 dark:text-indigo-300 cursor-pointer pt-1 border-t border-indigo-200/60 dark:border-indigo-500/20">
                <input
                  type="checkbox"
                  checked={simulateRateLimit}
                  onChange={(e) => setSimulateRateLimit(e.target.checked)}
                  className="rounded accent-indigo-600"
                />
                <Zap className="w-3.5 h-3.5 text-amber-500" />
                <span>
                  Simulasikan error <strong>429 Rate Limit</strong> pada artboard pertama (uji auto-fallback ke Budi)
                </span>
              </label>
            )}
          </div>

          {/* Demo Agents Preview when Demo Mode ON */}
          {demoMode && (
            <div className="space-y-1.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Active Demo Squad ({DEMO_AGENTS.length})
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {DEMO_AGENTS.map((a) => (
                  <div
                    key={a.id}
                    className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700/70 flex items-center gap-2"
                  >
                    <span
                      style={{ backgroundColor: a.cursorColor }}
                      className="w-3 h-3 rounded-full shrink-0"
                    />
                    <div className="min-w-0">
                      <p className="text-xs font-semibold truncate">{a.name}</p>
                      <p className="text-[10px] text-slate-500 truncate">
                        P{a.priority} · {a.provider}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* User's BYOK Agents */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Your BYOK Agents ({agents.length})
              </p>
              <button
                type="button"
                onClick={() => {
                  if (showForm) {
                    setShowForm(false);
                    resetForm();
                  } else {
                    resetForm();
                    setShowForm(true);
                  }
                }}
                className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-blue-600 text-white hover:bg-blue-700"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Agent</span>
              </button>
            </div>

            {showForm && (
              <form
                onSubmit={handleAddSubmit}
                className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-3"
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-500 mb-1">
                      Agent Name
                    </label>
                    <input
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="e.g. Raka, Sinta"
                      className="w-full px-3 py-1.5 rounded-lg text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-500 mb-1">
                      Cursor Color
                    </label>
                    <div className="flex items-center gap-1.5">
                      {PRESET_COLORS.map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={() => setCursorColor(c)}
                          style={{ backgroundColor: c }}
                          className={`w-6 h-6 rounded-full ${
                            cursorColor === c ? 'ring-2 ring-offset-2 ring-blue-500' : ''
                          }`}
                        />
                      ))}
                      <input
                        type="color"
                        value={cursorColor}
                        onChange={(e) => setCursorColor(e.target.value)}
                        className="w-6 h-6 rounded cursor-pointer border-0 bg-transparent"
                      />
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-500 mb-1">
                      Provider
                    </label>
                    <select
                      value={provider}
                      onChange={(e) => handleProviderChange(e.target.value as LLMProvider)}
                      className="w-full px-3 py-1.5 rounded-lg text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700"
                    >
                      <option value="gemini">Google Gemini</option>
                      <option value="openrouter">OpenRouter</option>
                      <option value="openai_compatible">OpenAI-Compatible (Groq/Ollama/etc)</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-500 mb-1">
                      Model ID
                    </label>
                    <input
                      type="text"
                      required
                      value={modelId}
                      onChange={(e) => setModelId(e.target.value)}
                      placeholder="gemini-2.5-flash"
                      className="w-full px-3 py-1.5 rounded-lg text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 font-mono"
                    />
                  </div>
                </div>

                {provider === 'openai_compatible' && (
                  <div>
                    <label className="block text-[11px] font-medium text-slate-500 mb-1">
                      Base URL
                    </label>
                    <input
                      type="url"
                      required
                      value={baseUrl}
                      onChange={(e) => setBaseUrl(e.target.value)}
                      placeholder="https://api.groq.com/openai/v1"
                      className="w-full px-3 py-1.5 rounded-lg text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 font-mono"
                    />
                  </div>
                )}

                <div>
                  <label className="block text-[11px] font-medium text-slate-500 mb-1">
                    API Key (disimpan lokal di IndexedDB)
                  </label>
                  <div className="relative">
                    <input
                      type={showKey ? 'text' : 'password'}
                      value={apiKey}
                      onChange={(e) => setApiKey(e.target.value)}
                      placeholder="AIza... / sk-or-... / gsk_..."
                      className="w-full pl-3 pr-9 py-1.5 rounded-lg text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 font-mono"
                    />
                    <button
                      type="button"
                      onClick={() => setShowKey((v) => !v)}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                    >
                      {showKey ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 items-center">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-500 mb-1">
                      Role
                    </label>
                    <select
                      value={role}
                      onChange={(e) => setRole(e.target.value as AgentRole)}
                      className="w-full px-3 py-1.5 rounded-lg text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700"
                    >
                      <option value="any">Any (All)</option>
                      <option value="planner">Planner</option>
                      <option value="builder">Builder</option>
                      <option value="editor">Editor</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-500 mb-1">
                      Priority (1 = top)
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={99}
                      value={priority}
                      onChange={(e) => setPriority(Number(e.target.value))}
                      className="w-full px-3 py-1.5 rounded-lg text-xs bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700"
                    />
                  </div>
                  <label className="flex items-center gap-2 text-xs pt-4 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={supportsVision}
                      onChange={(e) => setSupportsVision(e.target.checked)}
                      className="rounded accent-blue-600"
                    />
                    <span>Supports Vision</span>
                  </label>
                </div>

                <div className="flex justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setShowForm(false);
                      resetForm();
                    }}
                    className="px-3 py-1.5 rounded-lg text-xs text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-4 py-1.5 rounded-lg text-xs font-semibold bg-blue-600 text-white hover:bg-blue-700"
                  >
                    {editingAgentId ? 'Update Agent' : 'Save Agent'}
                  </button>
                </div>
              </form>
            )}

            {agents.length === 0 ? (
              <div className="p-4 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 text-center text-xs text-slate-500">
                Belum ada BYOK Agent. Klik <strong>Add Agent</strong> untuk mendaftarkan API Key Gemini / OpenRouter / Groq Anda.
              </div>
            ) : (
              <div className="space-y-2">
                {agents.map((agent) => {
                  const testRes = testResults[agent.id];
                  return (
                    <div
                      key={agent.id}
                      className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/80 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span
                            style={{ backgroundColor: agent.cursorColor }}
                            className="w-3.5 h-3.5 rounded-full shrink-0"
                          />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="text-xs font-bold truncate">{agent.name}</span>
                              <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-200 dark:bg-slate-700 font-mono">
                                P{agent.priority}
                              </span>
                              <span className="text-[10px] px-1.5 py-0.5 rounded bg-blue-500/10 text-blue-600 dark:text-blue-400">
                                {agent.role}
                              </span>
                            </div>
                            <p className="text-[11px] text-slate-500 font-mono truncate">
                              {agent.provider} · {agent.modelId}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            disabled={testingId === agent.id}
                            onClick={() => void handleTest(agent)}
                            className="flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                          >
                            {testingId === agent.id ? (
                              <Loader2 className="w-3 h-3 animate-spin" />
                            ) : (
                              <Wifi className="w-3 h-3 text-emerald-500" />
                            )}
                            <span>Test</span>
                          </button>

                          <button
                            type="button"
                            onClick={() =>
                              void updateAgent(agent.id, { isEnabled: !agent.isEnabled })
                            }
                            className={`px-2 py-1 rounded-lg text-[11px] font-semibold ${
                              agent.isEnabled
                                ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                                : 'bg-slate-200 dark:bg-slate-700 text-slate-500'
                            }`}
                          >
                            {agent.isEnabled ? 'Active' : 'Off'}
                          </button>

                          <button
                            type="button"
                            title="Edit Agent"
                            onClick={() => openEditForm(agent)}
                            className="p-1 rounded-lg text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-700"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>

                          <button
                            type="button"
                            title="Delete Agent"
                            onClick={() => void deleteAgent(agent.id)}
                            className="p-1 rounded-lg text-red-500 hover:bg-red-500/10"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {testRes && (
                        <div
                          className={`flex items-center gap-1.5 text-[11px] px-2.5 py-1.5 rounded-lg ${
                            testRes.ok
                              ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                              : 'bg-red-500/10 text-red-600 dark:text-red-400'
                          }`}
                        >
                          {testRes.ok ? (
                            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                          ) : (
                            <XCircle className="w-3.5 h-3.5 shrink-0" />
                          )}
                          <span className="truncate">{testRes.message}</span>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
