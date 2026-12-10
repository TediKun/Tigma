import React, { useRef, useState } from 'react';
import { toPng, toSvg } from 'html-to-image';
import {
  Check,
  Code2,
  Copy,
  Download,
  FileJson,
  Globe,
  Image as ImageIcon,
  Loader2,
  Upload,
  X,
} from 'lucide-react';
import { useCanvasStore } from '../../store/useCanvasStore';
import {
  buildShareablePrototypeHtml,
  generateTailwindConfig,
  htmlToReactJsx,
  wrapStandaloneHtml,
} from '../../services/domEditor';
import type { Project } from '../../types';

function triggerDownload(filename: string, contentUrlOrBlob: string | Blob) {
  const link = document.createElement('a');
  if (typeof contentUrlOrBlob === 'string') {
    link.href = contentUrlOrBlob;
  } else {
    link.href = URL.createObjectURL(contentUrlOrBlob);
  }
  link.download = filename;
  link.click();
  if (typeof contentUrlOrBlob !== 'string') {
    setTimeout(() => URL.revokeObjectURL(link.href), 2000);
  }
}

export const ExportModal: React.FC = () => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [scale, setScale] = useState<1 | 2 | 3>(2);
  const [busy, setBusy] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const exportModalOpen = useCanvasStore((s) => s.exportModalOpen);
  const setExportModalOpen = useCanvasStore((s) => s.setExportModalOpen);
  const projects = useCanvasStore((s) => s.projects);
  const activeProjectId = useCanvasStore((s) => s.activeProjectId);
  const selectedArtboardId = useCanvasStore((s) => s.selectedArtboardId);
  const importProject = useCanvasStore((s) => s.importProject);

  if (!exportModalOpen) return null;

  const activeProject = projects.find((p) => p.id === activeProjectId);
  const targetArtboard =
    activeProject?.artboards.find((a) => a.id === selectedArtboardId) ||
    activeProject?.artboards[0] ||
    null;

  const findArtboardBody = (): HTMLElement | null => {
    if (!targetArtboard) return null;
    const iframes = Array.from(document.querySelectorAll('iframe'));
    for (const iframe of iframes) {
      const body = iframe.contentDocument?.body;
      if (body?.getAttribute('data-tigma-artboard') === targetArtboard.id) {
        return body;
      }
    }
    return null;
  };

  const handleExportPng = async () => {
    if (!targetArtboard) return;
    const body = findArtboardBody();
    if (!body) {
      setStatusMsg('Artboard iframe tidak ditemukan.');
      return;
    }
    setBusy('png');
    setStatusMsg(null);
    try {
      const dataUrl = await toPng(body, {
        pixelRatio: scale,
        width: targetArtboard.width,
        height: targetArtboard.height,
        cacheBust: true,
      });
      triggerDownload(`${targetArtboard.name.replace(/\s+/g, '_')}_${scale}x.png`, dataUrl);
      setStatusMsg(`PNG ${scale}x berhasil diunduh!`);
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Gagal export PNG.');
    } finally {
      setBusy(null);
    }
  };

  const handleExportSvg = async () => {
    if (!targetArtboard) return;
    const body = findArtboardBody();
    if (!body) return;
    setBusy('svg');
    setStatusMsg(null);
    try {
      const dataUrl = await toSvg(body, {
        width: targetArtboard.width,
        height: targetArtboard.height,
      });
      triggerDownload(`${targetArtboard.name.replace(/\s+/g, '_')}.svg`, dataUrl);
      setStatusMsg('SVG berhasil diunduh (siap di-import ke Figma).');
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Gagal export SVG.');
    } finally {
      setBusy(null);
    }
  };

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1500);
  };

  const handleExportHtml = () => {
    if (!targetArtboard || !activeProject) return;
    const full = wrapStandaloneHtml(
      targetArtboard.htmlContent,
      activeProject.designTokens,
      targetArtboard.name
    );
    triggerDownload(
      `${targetArtboard.name.replace(/\s+/g, '_')}.html`,
      new Blob([full], { type: 'text/html' })
    );
  };

  const handleExportJsx = () => {
    if (!targetArtboard) return;
    const jsx = htmlToReactJsx(targetArtboard.htmlContent, targetArtboard.name);
    triggerDownload(
      `${targetArtboard.name.replace(/\s+/g, '_')}.jsx`,
      new Blob([jsx], { type: 'text/javascript' })
    );
  };

  const handleExportShareablePrototype = () => {
    if (!activeProject || activeProject.artboards.length === 0) return;
    const html = buildShareablePrototypeHtml(activeProject);
    triggerDownload(
      `${activeProject.name.replace(/\s+/g, '_')}_prototype.html`,
      new Blob([html], { type: 'text/html' })
    );
    setStatusMsg('Prototype interaktif (.html) berhasil diunduh — siap dikirim ke klien!');
  };

  const handleExportProjectJson = () => {
    if (!activeProject) return;
    // Note: API keys live in db.agents, NEVER in Project object
    const json = JSON.stringify(activeProject, null, 2);
    triggerDownload(
      `${activeProject.name.replace(/\s+/g, '_')}.tigma.json`,
      new Blob([json], { type: 'application/json' })
    );
    setStatusMsg('Backup .tigma.json berhasil diunduh (tanpa API Key).');
  };

  const handleImportProjectJson = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result)) as Project;
        if (!parsed.name || !Array.isArray(parsed.artboards)) {
          throw new Error('Format .tigma.json tidak valid.');
        }
        importProject(parsed);
        setStatusMsg(`Proyek "${parsed.name}" berhasil diimpor!`);
      } catch (err) {
        setStatusMsg(err instanceof Error ? err.message : 'Gagal impor file.');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-black/60 backdrop-blur-sm">
      <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Download className="w-4 h-4 text-blue-500" />
            <h2 className="text-sm font-bold">Export &amp; Local Backup</h2>
          </div>
          <button
            type="button"
            onClick={() => setExportModalOpen(false)}
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {/* Selected Artboard Info */}
          <div className="p-3 rounded-xl bg-slate-100 dark:bg-slate-800/70 text-xs flex items-center justify-between">
            <span className="text-slate-500">Target Artboard:</span>
            <span className="font-semibold text-slate-800 dark:text-slate-100">
              {targetArtboard ? `${targetArtboard.name} (${targetArtboard.width}×${targetArtboard.height})` : 'None'}
            </span>
          </div>

          {/* Image Export (PNG & SVG) */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                <ImageIcon className="w-3.5 h-3.5" /> Image &amp; Vector
              </span>
              <div className="flex items-center gap-1">
                {([1, 2, 3] as const).map((s) => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setScale(s)}
                    className={`px-2 py-0.5 rounded text-[11px] font-semibold ${
                      scale === s
                        ? 'bg-blue-600 text-white'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-500'
                    }`}
                  >
                    {s}x
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={!targetArtboard || busy !== null}
                onClick={() => void handleExportPng()}
                className="flex items-center justify-center gap-1.5 py-2.5 rounded-xl text-xs font-semibold bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white"
              >
                {busy === 'png' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
                <span>Export PNG ({scale}x)</span>
              </button>
              <button
                type="button"
                disabled={!targetArtboard || busy !== null}
                onClick={() => void handleExportSvg()}
                className="flex items-center justify-center gap-1.5 py-2.5 rounded-xl text-xs font-semibold bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100"
              >
                {busy === 'svg' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
                <span>Export SVG</span>
              </button>
            </div>
          </div>

          {/* Code Export (HTML & React JSX) */}
          <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-800">
            <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              <Code2 className="w-3.5 h-3.5" /> Code Export
            </span>
            <div className="grid grid-cols-2 gap-2">
              <div className="flex gap-1">
                <button
                  type="button"
                  disabled={!targetArtboard}
                  onClick={handleExportHtml}
                  className="flex-1 py-2 px-2.5 rounded-xl text-xs font-semibold bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700"
                >
                  Download .html
                </button>
                <button
                  type="button"
                  disabled={!targetArtboard || !activeProject}
                  onClick={() =>
                    targetArtboard &&
                    activeProject &&
                    void copyText(
                      'html',
                      wrapStandaloneHtml(
                        targetArtboard.htmlContent,
                        activeProject.designTokens,
                        targetArtboard.name
                      )
                    )
                  }
                  className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700"
                  title="Copy HTML"
                >
                  {copiedKey === 'html' ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                </button>
              </div>
              <div className="flex gap-1">
                <button
                  type="button"
                  disabled={!targetArtboard}
                  onClick={handleExportJsx}
                  className="flex-1 py-2 px-2.5 rounded-xl text-xs font-semibold bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700"
                >
                  Download .jsx
                </button>
                <button
                  type="button"
                  disabled={!targetArtboard}
                  onClick={() =>
                    targetArtboard &&
                    void copyText(
                      'jsx',
                      htmlToReactJsx(targetArtboard.htmlContent, targetArtboard.name)
                    )
                  }
                  className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700"
                  title="Copy React JSX"
                >
                  {copiedKey === 'jsx' ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                </button>
              </div>
            </div>

            {/* Export tailwind.config.js + CSS Tokens (#6) */}
            {activeProject && (
              <div className="flex gap-1 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    const cfg = generateTailwindConfig(activeProject.designTokens);
                    triggerDownload(
                      'tailwind.config.js',
                      new Blob([cfg], { type: 'text/javascript' })
                    );
                    setStatusMsg('tailwind.config.js + CSS Variables berhasil diunduh!');
                  }}
                  className="flex-1 py-2 px-2.5 rounded-xl text-xs font-semibold bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700"
                >
                  Download tailwind.config.js (Design Tokens)
                </button>
                <button
                  type="button"
                  onClick={() =>
                    void copyText('tw', generateTailwindConfig(activeProject.designTokens))
                  }
                  className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700"
                  title="Copy tailwind.config.js"
                >
                  {copiedKey === 'tw' ? (
                    <Check className="w-3.5 h-3.5 text-emerald-500" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
            )}
          </div>

          {/* Shareable Offline Interactive Prototype */}
          <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-800">
            <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              <Globe className="w-3.5 h-3.5 text-indigo-500" /> Shareable Interactive Prototype
            </span>
            <button
              type="button"
              disabled={!activeProject || activeProject.artboards.length === 0}
              onClick={handleExportShareablePrototype}
              className="w-full flex items-center justify-center gap-1.5 py-2.5 rounded-xl text-xs font-semibold bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 text-white"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export Offline Prototype (.html · Semua Layar + Links)</span>
            </button>
          </div>

          {/* Local Project Backup (.tigma.json) */}
          <div className="space-y-2 pt-2 border-t border-slate-200 dark:border-slate-800">
            <span className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              <FileJson className="w-3.5 h-3.5" /> Project Backup (.tigma.json)
            </span>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={handleExportProjectJson}
                className="flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export Project</span>
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex items-center justify-center gap-1.5 py-2 rounded-xl text-xs font-semibold bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Import Project</span>
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,.tigma.json"
                onChange={handleImportProjectJson}
                className="hidden"
              />
            </div>
          </div>

          {statusMsg && (
            <p className="text-xs text-center text-blue-600 dark:text-blue-400 font-medium">
              {statusMsg}
            </p>
          )}
        </div>
      </div>
    </div>
  );
};
