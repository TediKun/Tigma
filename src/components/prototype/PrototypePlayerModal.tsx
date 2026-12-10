import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Eye, RotateCcw, X } from 'lucide-react';
import { useCanvasStore } from '../../store/useCanvasStore';
import { sanitizeArtboardHtml } from '../../services/domEditor';
import type { Artboard, DesignTokens, PrototypeLink } from '../../types';

function extractPrimaryFontName(fontFamily: string): string | null {
  const first = fontFamily.split(',')[0]?.replace(/['"]/g, '').trim();
  if (!first || ['sans-serif', 'serif', 'monospace', 'system-ui'].includes(first.toLowerCase())) {
    return null;
  }
  return first;
}

function buildPreviewDoc(
  artboard: Artboard,
  tokens: DesignTokens,
  linkedNodeIds: string[],
  showHotspots: boolean
): string {
  const fontName = extractPrimaryFontName(tokens.fontFamily);
  const fontLink = fontName
    ? `<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=${encodeURIComponent(fontName)}:wght@400;500;600;700&display=swap" />`
    : '';

  const hotspotCss = linkedNodeIds
    .map(
      (id) =>
        `[data-node-id="${id.replace(/"/g, '\\"')}"] { cursor: pointer !important; ${
          showHotspots
            ? 'outline: 2px dashed rgba(59, 130, 246, 0.85) !important; outline-offset: 2px !important;'
            : ''
        } }`
    )
    .join('\n');

  return `<!doctype html>
<html>
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    ${fontLink}
    <script src="https://cdn.jsdelivr.net/npm/@tailwindcss/browser@4"></script>
    <style>
      html, body {
        margin: 0;
        padding: 0;
        width: 100%;
        min-height: 100%;
        font-family: ${tokens.fontFamily};
        background-color: ${tokens.backgroundColor};
        color: ${tokens.textColor};
        overflow-x: hidden;
      }
    <style id="tigma-hotspots">${hotspotCss}</style>
  </head>
  <body>${sanitizeArtboardHtml(artboard.htmlContent)}</body>
</html>`;
}

export const PrototypePlayerModal: React.FC = () => {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const previewOpen = useCanvasStore((s) => s.previewOpen);
  const setPreviewOpen = useCanvasStore((s) => s.setPreviewOpen);
  const projects = useCanvasStore((s) => s.projects);
  const activeProjectId = useCanvasStore((s) => s.activeProjectId);
  const selectedArtboardId = useCanvasStore((s) => s.selectedArtboardId);

  const activeProject = projects.find((p) => p.id === activeProjectId);
  const startArtboardId =
    selectedArtboardId || activeProject?.artboards[0]?.id || null;

  const [currentId, setCurrentId] = useState<string | null>(startArtboardId);
  const [navStack, setNavStack] = useState<string[]>([]);
  const [showHotspots, setShowHotspots] = useState(true);
  const [transitionAnim, setTransitionAnim] = useState<'none' | 'fade' | 'slide'>('none');
  const [viewport, setViewport] = useState({ w: window.innerWidth, h: window.innerHeight });

  useEffect(() => {
    if (previewOpen) {
      setCurrentId(startArtboardId);
      setNavStack([]);
    }
  }, [previewOpen, startArtboardId]);

  useEffect(() => {
    const onResize = () => setViewport({ w: window.innerWidth, h: window.innerHeight });
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPreviewOpen(false);
    };
    window.addEventListener('resize', onResize);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [setPreviewOpen]);

  const currentArtboard =
    activeProject?.artboards.find((a) => a.id === currentId) ||
    activeProject?.artboards[0] ||
    null;

  const linksFromCurrent = useMemo<PrototypeLink[]>(
    () =>
      (activeProject?.prototypeLinks || []).filter(
        (l) => l.sourceArtboardId === currentArtboard?.id
      ),
    [activeProject, currentArtboard]
  );
  const linksRef = useRef(linksFromCurrent);
  linksRef.current = linksFromCurrent;

  const srcDoc = useMemo(() => {
    if (!currentArtboard || !activeProject) return '';
    return buildPreviewDoc(
      currentArtboard,
      activeProject.designTokens,
      linksFromCurrent.map((l) => l.sourceNodeId),
      showHotspots
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentArtboard?.id, activeProject?.designTokens]);

  // Toggle hotspots in-place without reloading the preview iframe
  useEffect(() => {
    const doc = iframeRef.current?.contentDocument;
    if (!doc) return;
    const styleEl = doc.getElementById('tigma-hotspots');
    if (!styleEl) return;
    styleEl.textContent = linksFromCurrent
      .map(
        (l) =>
          `[data-node-id="${l.sourceNodeId.replace(/"/g, '\\"')}"] { cursor: pointer !important; ${
            showHotspots
              ? 'outline: 2px dashed rgba(59, 130, 246, 0.85) !important; outline-offset: 2px !important;'
              : ''
          } }`
      )
      .join('\n');
  }, [showHotspots, linksFromCurrent]);

  if (!previewOpen || !activeProject || !currentArtboard) return null;

  const navigateTo = (targetId: string, transition: PrototypeLink['transition']) => {
    if (currentId) {
      setNavStack((prev) => [...prev, currentId]);
    }
    if (transition === 'fade' || transition === 'slide') {
      setTransitionAnim(transition);
      setTimeout(() => setTransitionAnim('none'), 260);
    }
    setCurrentId(targetId);
  };

  const handleBack = () => {
    if (navStack.length === 0) return;
    const prevId = navStack[navStack.length - 1];
    setNavStack((s) => s.slice(0, -1));
    setCurrentId(prevId);
  };

  const attachPreviewClicks = () => {
    const doc = iframeRef.current?.contentDocument;
    if (!doc) return;
    doc.addEventListener('click', (e) => {
      if (!(e.target instanceof doc.defaultView!.Element)) return;
      // Walk up to find any linked ancestor data-node-id
      let el: Element | null = e.target;
      while (el) {
        const nodeId = el.getAttribute('data-node-id');
        if (nodeId) {
          const match = linksRef.current.find((l) => l.sourceNodeId === nodeId);
          if (match) {
            e.preventDefault();
            navigateTo(match.targetArtboardId, match.transition);
            return;
          }
        }
        el = el.parentElement;
      }
    });
  };

  // Auto-scale device frame to fit viewport comfortably
  const availW = Math.max(280, viewport.w - 48);
  const availH = Math.max(320, viewport.h - 110);
  const scale = Math.min(1, availW / currentArtboard.width, availH / currentArtboard.height);

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/95 backdrop-blur-md flex flex-col">
      {/* Player Top Bar */}
      <div className="h-12 px-4 border-b border-slate-800 flex items-center justify-between text-slate-200 shrink-0">
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={navStack.length === 0}
            onClick={handleBack}
            className="p-1.5 rounded-lg hover:bg-slate-800 disabled:opacity-35"
            title="Back"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              setCurrentId(startArtboardId);
              setNavStack([]);
            }}
            className="p-1.5 rounded-lg hover:bg-slate-800"
            title="Restart Flow"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
          <select
            value={currentArtboard.id}
            onChange={(e) => {
              setNavStack([]);
              setCurrentId(e.target.value);
            }}
            className="px-2.5 py-1 rounded-lg text-xs bg-slate-900 border border-slate-700 text-slate-100"
          >
            {activeProject.artboards.map((ab) => (
              <option key={ab.id} value={ab.id}>
                {ab.name} ({ab.width}×{ab.height})
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowHotspots((v) => !v)}
            className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium ${
              showHotspots
                ? 'bg-blue-600/20 text-blue-400 border border-blue-500/30'
                : 'bg-slate-800 text-slate-400'
            }`}
          >
            <Eye className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Hotspots</span>
          </button>
          <button
            type="button"
            onClick={() => setPreviewOpen(false)}
            className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-300"
            title="Close (Esc)"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Centered Scaled Device Frame */}
      <div className="flex-1 flex items-center justify-center overflow-hidden p-4">
        <div
          style={{
            width: currentArtboard.width * scale,
            height: currentArtboard.height * scale,
          }}
          className="relative"
        >
          <div
            style={{
              width: currentArtboard.width,
              height: currentArtboard.height,
              transform: `scale(${scale})`,
              transformOrigin: 'top left',
            }}
            className={`rounded-2xl overflow-hidden bg-white shadow-2xl ring-4 ring-slate-800 transition-all duration-200 ${
              transitionAnim === 'fade'
                ? 'opacity-40'
                : transitionAnim === 'slide'
                  ? 'translate-x-8 opacity-60'
                  : 'opacity-100 translate-x-0'
            }`}
          >
            <iframe
              ref={iframeRef}
              key={currentArtboard.id}
              title={`Preview: ${currentArtboard.name}`}
              srcDoc={srcDoc}
              onLoad={attachPreviewClicks}
              sandbox="allow-scripts allow-same-origin"
              style={{
                width: currentArtboard.width,
                height: currentArtboard.height,
                border: 'none',
                display: 'block',
              }}
            />
          </div>
        </div>
      </div>
    </div>
  );
};
