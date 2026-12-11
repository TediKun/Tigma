import React, { useEffect, useMemo, useState } from 'react';
import {
  BookmarkPlus,
  Code2,
  Copy,
  GitBranch,
  History,
  Layers,
  ListTree,
  Loader2,
  MonitorSmartphone,
  MousePointerClick,
  Move,
  Palette,
  RotateCcw,
  ShieldCheck,
  Sliders,
  Sparkles,
  Trash2,
  Wand2,
  X,
} from 'lucide-react';
import { useCanvasStore } from '../../store/useCanvasStore';
import { t } from '../../i18n/translations';
import {
  deleteNodeInArtboard,
  duplicateNodeInArtboard,
  extractLayerTree,
  generateStyleGuideArtboardHtml,
  updateNodeProperties,
  type NodeStylePatch,
} from '../../services/domEditor';
import {
  auditArtboardUi,
  autoFixArtboardUi,
  cloneArtboardResponsive,
  generateArtboardVariant,
  type AuditFinding,
  type StateVariantType,
} from '../../services/orchestrator';
import { CodeEditorModal } from '../code/CodeEditorModal';

interface VisualInspectorProps {
  onCloseMobile?: () => void;
}

export const VisualInspector: React.FC<VisualInspectorProps> = ({ onCloseMobile }) => {
  const language = useCanvasStore((s) => s.language);
  const projects = useCanvasStore((s) => s.projects);
  const activeProjectId = useCanvasStore((s) => s.activeProjectId);
  const selectedArtboardId = useCanvasStore((s) => s.selectedArtboardId);
  const selectedNode = useCanvasStore((s) => s.selectedNode);
  const selectArtboard = useCanvasStore((s) => s.selectArtboard);
  const focusArtboard = useCanvasStore((s) => s.focusArtboard);
  const selectNode = useCanvasStore((s) => s.selectNode);
  const updateArtboardHtml = useCanvasStore((s) => s.updateArtboardHtml);
  const updateArtboardMeta = useCanvasStore((s) => s.updateArtboardMeta);
  const addArtboardsBatch = useCanvasStore((s) => s.addArtboardsBatch);
  const updateDesignTokens = useCanvasStore((s) => s.updateDesignTokens);
  const setPrototypeLink = useCanvasStore((s) => s.setPrototypeLink);
  const saveSelectedAsComponent = useCanvasStore((s) => s.saveSelectedAsComponent);
  const createCheckpoint = useCanvasStore((s) => s.createCheckpoint);
  const restoreCheckpoint = useCanvasStore((s) => s.restoreCheckpoint);
  const deleteCheckpoint = useCanvasStore((s) => s.deleteCheckpoint);
  const pushHistory = useCanvasStore((s) => s.pushHistory);
  const setContextualPromptOpen = useCanvasStore((s) => s.setContextualPromptOpen);

  const [respLoading, setRespLoading] = useState(false);
  const [auditLoading, setAuditLoading] = useState(false);
  const [fixingAudit, setFixingAudit] = useState(false);
  const [auditFindings, setAuditFindings] = useState<AuditFinding[]>([]);
  const [variantLoading, setVariantLoading] = useState<StateVariantType | null>(null);
  const [codeEditorState, setCodeEditorState] = useState<{
    open: boolean;
    scope: 'node' | 'artboard';
  }>({ open: false, scope: 'node' });
  const [actionError, setActionError] = useState<string | null>(null);

  const [textVal, setTextVal] = useState('');
  const [bgColor, setBgColor] = useState('#ffffff');
  const [textColor, setTextColor] = useState('#0f172a');
  const [fontSize, setFontSize] = useState('');
  const [fontWeight, setFontWeight] = useState('');
  const [padding, setPadding] = useState('');
  const [gap, setGap] = useState('');
  const [borderRadius, setBorderRadius] = useState('');
  const [positionMode, setPositionMode] = useState<'flow' | 'free'>('flow');
  const [posLeft, setPosLeft] = useState('24px');
  const [posTop, setPosTop] = useState('24px');
  const [measureBox, setMeasureBox] = useState<{
    w: number;
    h: number;
    padding: string;
    margin: string;
  } | null>(null);

  useEffect(() => {
    if (selectedNode) {
      setTextVal(selectedNode.textContent);
      setFontSize('');
      setFontWeight('');
      setPadding('');
      setGap('');
      setBorderRadius('');
      const isAbs = selectedNode.outerHTML.includes('position: absolute');
      setPositionMode(isAbs ? 'free' : 'flow');

      // Sync actual computed colors & position from the rendered iframe element
      const rgbToHex = (rgb: string, fallback: string): string => {
        const m = rgb.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
        if (!m) return fallback;
        const hex = (n: string) => Number(n).toString(16).padStart(2, '0');
        return `#${hex(m[1])}${hex(m[2])}${hex(m[3])}`;
      };
      try {
        const iframes = Array.from(document.querySelectorAll('iframe'));
        for (const iframe of iframes) {
          const doc = iframe.contentDocument;
          if (doc?.body?.getAttribute('data-tigma-artboard') === selectedNode.artboardId) {
            const el = doc.querySelector(
              `[data-node-id="${CSS.escape(selectedNode.nodeId)}"]`
            ) as HTMLElement | null;
            if (el && doc.defaultView) {
              const cs = doc.defaultView.getComputedStyle(el);
              const rect = el.getBoundingClientRect();
              setBgColor(rgbToHex(cs.backgroundColor, '#ffffff'));
              setTextColor(rgbToHex(cs.color, '#0f172a'));
              if (el.style.left) setPosLeft(el.style.left);
              if (el.style.top) setPosTop(el.style.top);
              setMeasureBox({
                w: Math.round(rect.width),
                h: Math.round(rect.height),
                padding: cs.padding || '0px',
                margin: cs.margin || '0px',
              });
            }
            break;
          }
        }
      } catch {
        setMeasureBox(null);
      }
    } else {
      setMeasureBox(null);
    }
  }, [selectedNode]);

  const activeProject = projects.find((p) => p.id === activeProjectId);
  const activeArtboard = activeProject?.artboards.find(
    (ab) => ab.id === (selectedNode?.artboardId || selectedArtboardId)
  );

  const layerTree = useMemo(
    () => (activeArtboard ? extractLayerTree(activeArtboard.htmlContent) : []),
    [activeArtboard]
  );

  const applyPatch = (patch: NodeStylePatch) => {
    if (!selectedNode || !activeArtboard) return;
    pushHistory();
    const nextHtml = updateNodeProperties(activeArtboard.htmlContent, selectedNode.nodeId, patch);
    updateArtboardHtml(activeArtboard.id, nextHtml);
  };

  const handleDuplicate = () => {
    if (!selectedNode || !activeArtboard) return;
    pushHistory();
    const { html } = duplicateNodeInArtboard(activeArtboard.htmlContent, selectedNode.nodeId);
    updateArtboardHtml(activeArtboard.id, html);
  };

  const handleDelete = () => {
    if (!selectedNode || !activeArtboard) return;
    pushHistory();
    const nextHtml = deleteNodeInArtboard(activeArtboard.htmlContent, selectedNode.nodeId);
    updateArtboardHtml(activeArtboard.id, nextHtml);
    selectNode(null);
  };

  return (
    <aside className="w-72 lg:w-80 h-full bg-white dark:bg-[#161618] border-l border-zinc-200 dark:border-zinc-800/90 flex flex-col overflow-hidden">
      {/* Header */}
      <div className="h-11 px-3.5 border-b border-zinc-200 dark:border-zinc-800/90 flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2">
          <Sliders className="w-3.5 h-3.5 text-zinc-500" />
          <h2 className="text-[11px] font-semibold uppercase tracking-wider text-zinc-600 dark:text-zinc-300">
            Inspector
          </h2>
        </div>
        {onCloseMobile && (
          <button
            type="button"
            onClick={onCloseMobile}
            className="lg:hidden p-1 rounded-md text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      <div className="flex-1 overflow-y-auto p-3.5 space-y-4">
        {selectedNode ? (
          <div className="space-y-3.5">
            {/* Node Badge + AI Revise CTA */}
            <div className="p-2.5 rounded-lg bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <code className="px-1.5 py-0.5 rounded bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 font-mono text-[10px]">
                  {selectedNode.nodeId}
                </code>
                <code className="font-mono text-[11px] text-zinc-500 dark:text-zinc-400">
                  &lt;{selectedNode.tagName}&gt;
                </code>
              </div>

              {measureBox && (
                <div className="flex items-center flex-wrap gap-1.5 text-[10px] font-mono text-slate-600 dark:text-slate-300">
                  <span className="px-1.5 py-0.5 rounded bg-white/80 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                    {measureBox.w} × {measureBox.h} px
                  </span>
                  <span className="px-1.5 py-0.5 rounded bg-white/80 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 truncate max-w-[110px]" title={`padding: ${measureBox.padding}`}>
                    pad: {measureBox.padding}
                  </span>
                </div>
              )}

              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => setContextualPromptOpen(true)}
                  className="flex items-center justify-center gap-1 py-2 px-2 rounded-xl text-[11px] font-semibold bg-blue-600 hover:bg-blue-700 text-white shadow-sm transition-colors"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>AI Revise (A)</span>
                </button>
                <button
                  type="button"
                  onClick={() => setCodeEditorState({ open: true, scope: 'node' })}
                  className="flex items-center justify-center gap-1 py-2 px-2 rounded-xl text-[11px] font-semibold bg-slate-900 hover:bg-slate-800 dark:bg-slate-800 dark:hover:bg-slate-700 text-emerald-400 shadow-sm transition-colors"
                >
                  <Code2 className="w-3.5 h-3.5" />
                  <span>Edit Code</span>
                </button>
              </div>
            </div>

            {/* Inline Text Edit (safe leaf-only edit — prevents wiping child elements!) */}
            {!selectedNode.hasChildElements && selectedNode.tagName !== 'img' && (
              <div className="space-y-1">
                <label className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Text Content
                </label>
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={textVal}
                    onChange={(e) => setTextVal(e.target.value)}
                    onBlur={() => {
                      if (textVal !== selectedNode.textContent) {
                        applyPatch({ text: textVal });
                      }
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && textVal !== selectedNode.textContent) {
                        applyPatch({ text: textVal });
                      }
                    }}
                    className="flex-1 px-2.5 py-1.5 rounded-lg text-xs bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
                  />
                </div>
              </div>
            )}

            {/* Colors */}
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Background
                </label>
                <div className="flex items-center gap-1.5 p-1 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                  <input
                    type="color"
                    value={bgColor}
                    onChange={(e) => {
                      setBgColor(e.target.value);
                      applyPatch({ backgroundColor: e.target.value });
                    }}
                    className="w-6 h-6 rounded cursor-pointer border-0 bg-transparent"
                  />
                  <span className="text-[10px] font-mono text-slate-500">{bgColor}</span>
                </div>
              </div>
              <div className="space-y-1">
                <label className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Text Color
                </label>
                <div className="flex items-center gap-1.5 p-1 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                  <input
                    type="color"
                    value={textColor}
                    onChange={(e) => {
                      setTextColor(e.target.value);
                      applyPatch({ color: e.target.value });
                    }}
                    className="w-6 h-6 rounded cursor-pointer border-0 bg-transparent"
                  />
                  <span className="text-[10px] font-mono text-slate-500">{textColor}</span>
                </div>
              </div>
            </div>

            {/* Typography & Spacing */}
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Font Size
                </label>
                <select
                  value={fontSize}
                  onChange={(e) => {
                    setFontSize(e.target.value);
                    if (e.target.value) applyPatch({ fontSize: e.target.value });
                  }}
                  className="w-full px-2 py-1.5 rounded-lg text-xs bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
                >
                  <option value="">Default</option>
                  <option value="12px">12px (xs)</option>
                  <option value="14px">14px (sm)</option>
                  <option value="16px">16px (base)</option>
                  <option value="20px">20px (xl)</option>
                  <option value="24px">24px (2xl)</option>
                  <option value="32px">32px (3xl)</option>
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Weight
                </label>
                <select
                  value={fontWeight}
                  onChange={(e) => {
                    setFontWeight(e.target.value);
                    if (e.target.value) applyPatch({ fontWeight: e.target.value });
                  }}
                  className="w-full px-2 py-1.5 rounded-lg text-xs bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
                >
                  <option value="">Default</option>
                  <option value="400">Normal</option>
                  <option value="500">Medium</option>
                  <option value="600">Semibold</option>
                  <option value="700">Bold</option>
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Padding
                </label>
                <select
                  value={padding}
                  onChange={(e) => {
                    setPadding(e.target.value);
                    if (e.target.value) applyPatch({ padding: e.target.value });
                  }}
                  className="w-full px-2 py-1.5 rounded-lg text-xs bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
                >
                  <option value="">Default</option>
                  <option value="0px">0px</option>
                  <option value="8px">8px</option>
                  <option value="12px">12px</option>
                  <option value="16px">16px</option>
                  <option value="24px">24px</option>
                </select>
              </div>
              <div className="space-y-1">
                <label className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Radius
                </label>
                <select
                  value={borderRadius}
                  onChange={(e) => {
                    setBorderRadius(e.target.value);
                    if (e.target.value) applyPatch({ borderRadius: e.target.value });
                  }}
                  className="w-full px-2 py-1.5 rounded-lg text-xs bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
                >
                  <option value="">Default</option>
                  <option value="0px">None</option>
                  <option value="6px">sm (6px)</option>
                  <option value="12px">md (12px)</option>
                  <option value="16px">lg (16px)</option>
                  <option value="9999px">Full</option>
                </select>
              </div>
            </div>

            {/* Gap */}
            <div className="space-y-1">
              <label className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Flex Gap
              </label>
              <select
                value={gap}
                onChange={(e) => {
                  setGap(e.target.value);
                  if (e.target.value) applyPatch({ gap: e.target.value });
                }}
                className="w-full px-2 py-1.5 rounded-lg text-xs bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
              >
                <option value="">Default</option>
                <option value="4px">4px</option>
                <option value="8px">8px</option>
                <option value="12px">12px</option>
                <option value="16px">16px</option>
                <option value="24px">24px</option>
              </select>
            </div>

            {/* Hybrid Layout Mode: Flow vs Free (Absolute) */}
            <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                <Move className="w-3 h-3" />
                <span>Position Mode</span>
              </div>
              <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800">
                <button
                  type="button"
                  onClick={() => {
                    setPositionMode('flow');
                    applyPatch({ positionMode: 'flow' });
                  }}
                  className={`py-1.5 rounded-lg text-[11px] font-semibold transition-colors ${
                    positionMode === 'flow'
                      ? 'bg-white dark:bg-slate-700 text-blue-600 dark:text-blue-300 shadow-sm'
                      : 'text-slate-500'
                  }`}
                >
                  Flow (Relative)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPositionMode('free');
                    applyPatch({ positionMode: 'free', left: posLeft, top: posTop });
                  }}
                  className={`py-1.5 rounded-lg text-[11px] font-semibold transition-colors ${
                    positionMode === 'free'
                      ? 'bg-white dark:bg-slate-700 text-blue-600 dark:text-blue-300 shadow-sm'
                      : 'text-slate-500'
                  }`}
                >
                  Free (Absolute)
                </button>
              </div>
              {positionMode === 'free' && (
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={posLeft}
                    onChange={(e) => setPosLeft(e.target.value)}
                    onBlur={() => applyPatch({ left: posLeft })}
                    placeholder="Left (24px)"
                    className="px-2 py-1 rounded-lg text-xs bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono"
                  />
                  <input
                    type="text"
                    value={posTop}
                    onChange={(e) => setPosTop(e.target.value)}
                    onBlur={() => applyPatch({ top: posTop })}
                    placeholder="Top (24px)"
                    className="px-2 py-1 rounded-lg text-xs bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono"
                  />
                </div>
              )}
            </div>

            {/* Prototype Interaction Link */}
            {activeProject && activeArtboard && (
              <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  <GitBranch className="w-3 h-3 text-blue-500" />
                  <span>Prototype · On Click</span>
                </div>
                {(() => {
                  const currentLink = (activeProject.prototypeLinks || []).find(
                    (l) =>
                      l.sourceArtboardId === activeArtboard.id &&
                      l.sourceNodeId === selectedNode.nodeId
                  );
                  const otherArtboards = activeProject.artboards.filter(
                    (a) => a.id !== activeArtboard.id
                  );
                  return (
                    <div className="space-y-1.5">
                      <select
                        value={currentLink?.targetArtboardId || ''}
                        onChange={(e) =>
                          setPrototypeLink(
                            activeArtboard.id,
                            selectedNode.nodeId,
                            e.target.value || null,
                            currentLink?.transition || 'fade'
                          )
                        }
                        className="w-full px-2 py-1.5 rounded-lg text-xs bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
                      >
                        <option value="">None (No navigation)</option>
                        {otherArtboards.map((ab) => (
                          <option key={ab.id} value={ab.id}>
                            Navigate → {ab.name}
                          </option>
                        ))}
                      </select>

                      {currentLink && (
                        <select
                          value={currentLink.transition}
                          onChange={(e) =>
                            setPrototypeLink(
                              activeArtboard.id,
                              selectedNode.nodeId,
                              currentLink.targetArtboardId,
                              e.target.value as 'instant' | 'fade' | 'slide'
                            )
                          }
                          className="w-full px-2 py-1.5 rounded-lg text-[11px] bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
                        >
                          <option value="fade">Transition: Fade</option>
                          <option value="slide">Transition: Slide</option>
                          <option value="instant">Transition: Instant</option>
                        </select>
                      )}
                    </div>
                  );
                })()}
              </div>
            )}

            {/* Save as Component + Duplicate & Delete Actions */}
            <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-800">
              <button
                type="button"
                onClick={() => {
                  const compName = window.prompt(
                    'Nama komponen untuk disimpan ke Library:',
                    selectedNode.nodeId
                  );
                  if (compName) {
                    void saveSelectedAsComponent(compName);
                  }
                }}
                className="w-full flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-semibold bg-indigo-500/10 hover:bg-indigo-500/20 text-indigo-600 dark:text-indigo-400"
              >
                <BookmarkPlus className="w-3.5 h-3.5" />
                <span>Save to Components</span>
              </button>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={handleDuplicate}
                  className="flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-semibold bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>Duplicate</span>
                </button>
                <button
                  type="button"
                  onClick={handleDelete}
                  className="flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-semibold bg-red-500/10 hover:bg-red-500/20 text-red-600 dark:text-red-400"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete</span>
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="p-4 rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 text-center space-y-2">
            <MousePointerClick className="w-6 h-6 text-slate-400 mx-auto" />
            <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
              {t(language, 'noSelectionTitle')}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
              {t(language, 'noSelectionDesc')}
            </p>
          </div>
        )}

        {/* Active Artboard Rename & Resize + Layers Tree */}
        {activeArtboard && (
          <div className="space-y-2.5 pt-2 border-t border-slate-200 dark:border-slate-800">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              <Layers className="w-3.5 h-3.5" />
              <span>Frame Settings</span>
            </div>
            <input
              type="text"
              value={activeArtboard.name}
              onChange={(e) =>
                updateArtboardMeta(activeArtboard.id, { name: e.target.value })
              }
              className="w-full px-2.5 py-1.5 rounded-lg text-xs bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
            />
            <div className="grid grid-cols-2 gap-2">
              <label className="flex items-center gap-1.5 px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[11px]">
                <span className="text-slate-400">W</span>
                <input
                  type="number"
                  min={240}
                  max={2560}
                  value={activeArtboard.width}
                  onChange={(e) =>
                    updateArtboardMeta(activeArtboard.id, {
                      width: Math.max(240, Number(e.target.value) || 390),
                    })
                  }
                  className="w-full bg-transparent font-mono focus:outline-none"
                />
              </label>
              <label className="flex items-center gap-1.5 px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-[11px]">
                <span className="text-slate-400">H</span>
                <input
                  type="number"
                  min={240}
                  max={4000}
                  value={activeArtboard.height}
                  onChange={(e) =>
                    updateArtboardMeta(activeArtboard.id, {
                      height: Math.max(240, Number(e.target.value) || 844),
                    })
                  }
                  className="w-full bg-transparent font-mono focus:outline-none"
                />
              </label>
            </div>

            {/* #4 Responsive Clone & #5 AI Audit Buttons */}
            <div className="grid grid-cols-2 gap-1.5 pt-0.5">
              <button
                type="button"
                disabled={respLoading}
                onClick={async () => {
                  setRespLoading(true);
                  setActionError(null);
                  try {
                    await cloneArtboardResponsive(
                      activeArtboard.id,
                      activeArtboard.width < 768 ? 'desktop' : 'mobile'
                    );
                  } catch (err) {
                    setActionError(
                      err instanceof Error ? err.message : 'Gagal kloning responsif.'
                    );
                  } finally {
                    setRespLoading(false);
                  }
                }}
                className="flex items-center justify-center gap-1 py-1.5 px-2 rounded-lg text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 disabled:opacity-50"
              >
                {respLoading ? (
                  <Loader2 className="w-3 h-3 animate-spin" />
                ) : (
                  <MonitorSmartphone className="w-3 h-3 text-blue-500" />
                )}
                <span>{activeArtboard.width < 768 ? 'To Desktop' : 'To Mobile'}</span>
              </button>

              <button
                type="button"
                disabled={auditLoading}
                onClick={async () => {
                  setAuditLoading(true);
                  setActionError(null);
                  try {
                    const findings = await auditArtboardUi(activeArtboard.id);
                    setAuditFindings(findings);
                  } catch (err) {
                    setActionError(
                      err instanceof Error ? err.message : 'Gagal menjalankan AI Audit.'
                    );
                  } finally {
                    setAuditLoading(false);
                  }
                }}
                className="flex items-center justify-center gap-1 py-1.5 px-2 rounded-lg text-[11px] font-semibold bg-amber-500/10 hover:bg-amber-500/20 text-amber-700 dark:text-amber-400 disabled:opacity-50"
              >
                {auditLoading ? (
                  <Loader2 className="w-3 h-3 animate-spin" />
                ) : (
                  <ShieldCheck className="w-3 h-3" />
                )}
                <span>AI Audit</span>
              </button>
            </div>

            {/* Live Full-Frame Code Editor & State Variants (#3 & #4) */}
            <button
              type="button"
              onClick={() => setCodeEditorState({ open: true, scope: 'artboard' })}
              className="w-full flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-lg text-[11px] font-semibold bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 text-emerald-400"
            >
              <Code2 className="w-3.5 h-3.5" />
              <span>Edit Frame HTML / Tailwind</span>
            </button>

            <div className="space-y-1">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Generate State Variant
              </p>
              <div className="grid grid-cols-4 gap-1">
                {(
                  [
                    ['dark', 'Dark'],
                    ['loading', 'Skeleton'],
                    ['empty', 'Empty'],
                    ['error', 'Error'],
                  ] as const
                ).map(([vType, label]) => (
                  <button
                    key={vType}
                    type="button"
                    disabled={variantLoading !== null}
                    onClick={async () => {
                      setVariantLoading(vType);
                      setActionError(null);
                      try {
                        await generateArtboardVariant(activeArtboard.id, vType);
                      } catch (err) {
                        setActionError(
                          err instanceof Error ? err.message : 'Gagal membuat variant.'
                        );
                      } finally {
                        setVariantLoading(null);
                      }
                    }}
                    className="py-1 px-1 rounded-lg text-[10px] font-semibold bg-slate-100 dark:bg-slate-800 hover:bg-blue-500/15 hover:text-blue-600 dark:hover:text-blue-400 disabled:opacity-50 truncate"
                  >
                    {variantLoading === vType ? '...' : label}
                  </button>
                ))}
              </div>
            </div>

            {actionError && (
              <div className="p-2 rounded-lg bg-red-500/10 border border-red-500/25 text-[11px] text-red-600 dark:text-red-400 flex items-center justify-between gap-1">
                <span className="truncate">{actionError}</span>
                <button
                  type="button"
                  onClick={() => setActionError(null)}
                  className="shrink-0 opacity-70 hover:opacity-100"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            )}

            {auditFindings.length > 0 && (
              <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/25 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold uppercase text-amber-700 dark:text-amber-300">
                    AI Audit ({auditFindings.length})
                  </span>
                  <button
                    type="button"
                    onClick={() => setAuditFindings([])}
                    className="text-slate-400 hover:text-slate-600"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
                <div className="space-y-1.5">
                  {auditFindings.map((f, i) => (
                    <div key={i} className="text-[10px] leading-snug">
                      <p className="font-semibold text-slate-800 dark:text-slate-100">
                        {f.category}
                      </p>
                      <p className="text-slate-600 dark:text-slate-300">{f.issue}</p>
                    </div>
                  ))}
                </div>
                <button
                  type="button"
                  disabled={fixingAudit}
                  onClick={async () => {
                    setFixingAudit(true);
                    setActionError(null);
                    try {
                      await autoFixArtboardUi(activeArtboard.id, auditFindings);
                      setAuditFindings([]);
                    } catch (err) {
                      setActionError(
                        err instanceof Error ? err.message : 'Gagal menerapkan Auto-Fix.'
                      );
                    } finally {
                      setFixingAudit(false);
                    }
                  }}
                  className="w-full flex items-center justify-center gap-1.5 py-1.5 rounded-lg text-[11px] font-semibold bg-amber-600 hover:bg-amber-700 text-white disabled:opacity-50"
                >
                  {fixingAudit ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <Wand2 className="w-3 h-3" />
                  )}
                  <span>Auto-Fix Artboard</span>
                </button>
              </div>
            )}

            {/* Layers Tree */}
            <div className="space-y-1 pt-1">
              <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                <ListTree className="w-3 h-3" />
                <span>Layers ({layerTree.length})</span>
              </div>
              <div className="max-h-44 overflow-y-auto space-y-0.5 pr-1">
                {layerTree.map((item) => {
                  const isCurrent =
                    selectedNode?.artboardId === activeArtboard.id &&
                    selectedNode?.nodeId === item.nodeId;
                  return (
                    <button
                      key={item.nodeId}
                      type="button"
                      style={{ paddingLeft: `${8 + Math.min(item.depth, 5) * 10}px` }}
                      onClick={() =>
                        selectNode({
                          artboardId: activeArtboard.id,
                          nodeId: item.nodeId,
                          tagName: item.tagName,
                          textContent: item.textContent,
                          className: item.className,
                          outerHTML: item.outerHTML,
                          hasChildElements: item.hasChildElements,
                        })
                      }
                      className={`w-full flex items-center gap-1.5 py-1 pr-2 rounded-lg text-[11px] text-left transition-colors ${
                        isCurrent
                          ? 'bg-blue-600 text-white font-medium'
                          : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      <span className="font-mono text-[10px] opacity-70 shrink-0">
                        &lt;{item.tagName}&gt;
                      </span>
                      <span className="truncate">{item.nodeId}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* Artboards List */}
        {activeProject && (
          <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-800">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              <Layers className="w-3.5 h-3.5" />
              <span>
                {t(language, 'artboards')} ({activeProject.artboards.length})
              </span>
            </div>
            <div className="space-y-1">
              {activeProject.artboards.map((ab) => {
                const isSelected = ab.id === selectedArtboardId;
                return (
                  <button
                    key={ab.id}
                    type="button"
                    onClick={() => focusArtboard(ab.id)}
                    className={`w-full flex items-center justify-between px-2.5 py-2 rounded-xl text-xs transition-colors ${
                      isSelected
                        ? 'bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-blue-300 font-medium'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    <span className="truncate">{ab.name}</span>
                    <span className="text-[10px] opacity-60 shrink-0 ml-2">
                      {ab.width}×{ab.height}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Design Tokens Live Editor */}
        {activeProject && (
          <div className="space-y-2.5 pt-2 border-t border-slate-200 dark:border-slate-800">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              <Palette className="w-3.5 h-3.5" />
              <span>{t(language, 'designTokens')}</span>
            </div>

            <div className="grid grid-cols-5 gap-1.5">
              {(
                [
                  ['primaryColor', 'Primary'],
                  ['secondaryColor', 'Secondary'],
                  ['backgroundColor', 'BG'],
                  ['surfaceColor', 'Surface'],
                  ['textColor', 'Text'],
                ] as const
              ).map(([key, label]) => (
                <label
                  key={key}
                  title={`${label}: ${activeProject.designTokens[key]}`}
                  className="flex flex-col items-center gap-1 cursor-pointer"
                >
                  <input
                    type="color"
                    value={activeProject.designTokens[key]}
                    onChange={(e) => updateDesignTokens({ [key]: e.target.value })}
                    className="w-full h-7 rounded-lg cursor-pointer border border-slate-300 dark:border-slate-700 bg-transparent p-0"
                  />
                  <span className="text-[9px] text-slate-400">{label}</span>
                </label>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <select
                value={activeProject.designTokens.fontFamily}
                onChange={(e) => updateDesignTokens({ fontFamily: e.target.value })}
                className="px-2 py-1.5 rounded-lg text-[11px] bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
                title="Font Family"
              >
                <option value="Plus Jakarta Sans, Inter, sans-serif">Plus Jakarta Sans</option>
                <option value="Inter, sans-serif">Inter</option>
                <option value="Poppins, sans-serif">Poppins</option>
                <option value="DM Sans, sans-serif">DM Sans</option>
                <option value="Space Grotesk, sans-serif">Space Grotesk</option>
                <option value="Playfair Display, serif">Playfair Display</option>
                <option value="JetBrains Mono, monospace">JetBrains Mono</option>
              </select>

              <select
                value={activeProject.designTokens.borderRadius}
                onChange={(e) =>
                  updateDesignTokens({
                    borderRadius: e.target.value as typeof activeProject.designTokens.borderRadius,
                  })
                }
                className="px-2 py-1.5 rounded-lg text-[11px] bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
                title="Border Radius"
              >
                <option value="none">Radius: None</option>
                <option value="sm">Radius: SM</option>
                <option value="md">Radius: MD</option>
                <option value="lg">Radius: LG</option>
                <option value="full">Radius: Full</option>
              </select>
            </div>

            <input
              type="text"
              value={activeProject.designTokens.styleVibe}
              onChange={(e) => updateDesignTokens({ styleVibe: e.target.value })}
              placeholder="Style vibe (e.g. Clean Minimalist SaaS)"
              className="w-full px-2.5 py-1.5 rounded-lg text-[11px] bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700"
            />

            <button
              type="button"
              onClick={() => {
                const rightmost = activeProject.artboards.reduce(
                  (max, ab) => Math.max(max, ab.x + ab.width),
                  40
                );
                const nextX = activeProject.artboards.length === 0 ? 120 : rightmost + 80;
                const nextY =
                  activeProject.artboards.length === 0 ? 120 : activeProject.artboards[0].y;
                pushHistory();
                const sgAb = {
                  id: `artboard_sg_${Date.now()}`,
                  name: `${activeProject.name} — Style Guide`,
                  x: nextX,
                  y: nextY,
                  width: 1080,
                  height: 820,
                  lockedByAgentId: null,
                  htmlContent: generateStyleGuideArtboardHtml(
                    activeProject.designTokens,
                    activeProject.name
                  ),
                };
                addArtboardsBatch([sgAb]);
                selectArtboard(sgAb.id);
              }}
              className="w-full flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-lg text-[11px] font-semibold bg-indigo-500/10 hover:bg-indigo-500/20 text-indigo-600 dark:text-indigo-400"
            >
              <Palette className="w-3.5 h-3.5" />
              <span>Generate Style Guide Frame</span>
            </button>
          </div>
        )}

        {/* #6 Project Checkpoints (Version Snapshots) */}
        {activeProject && (
          <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-800">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                <History className="w-3.5 h-3.5" />
                <span>Checkpoints ({activeProject.checkpoints?.length || 0})</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  const label = window.prompt(
                    'Nama Checkpoint:',
                    `V${(activeProject.checkpoints?.length || 0) + 1}`
                  );
                  if (label) createCheckpoint(label);
                }}
                className="text-[11px] font-semibold text-blue-600 dark:text-blue-400 hover:underline"
              >
                + Save
              </button>
            </div>
            {(activeProject.checkpoints || []).length > 0 && (
              <div className="space-y-1 max-h-36 overflow-y-auto">
                {(activeProject.checkpoints || []).map((cp) => (
                  <div
                    key={cp.id}
                    className="flex items-center justify-between gap-1 px-2 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800/70 text-[11px]"
                  >
                    <span className="truncate font-medium">{cp.name}</span>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        title="Restore Checkpoint"
                        onClick={() => restoreCheckpoint(cp.id)}
                        className="p-1 rounded text-blue-600 dark:text-blue-400 hover:bg-blue-500/10"
                      >
                        <RotateCcw className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        title="Delete Checkpoint"
                        onClick={() => deleteCheckpoint(cp.id)}
                        className="p-1 rounded text-red-500 hover:bg-red-500/10"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      <CodeEditorModal
        open={codeEditorState.open}
        initialScope={codeEditorState.scope}
        onClose={() => setCodeEditorState((s) => ({ ...s, open: false }))}
      />
    </aside>
  );
};
