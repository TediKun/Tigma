import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Gauge,
  Hand,
  Image as ImageIcon,
  Map as MapIcon,
  Maximize2,
  MessageSquarePlus,
  Monitor,
  MousePointer2,
  Plus,
  Redo2,
  Smartphone,
  Sparkles,
  Square,
  Tablet,
  Type,
  Undo2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { useCanvasStore } from '../../store/useCanvasStore';
import { useAgentStore } from '../../store/useAgentStore';
import { t } from '../../i18n/translations';
import { ArtboardFrame, type SnapGuideLine } from './ArtboardFrame';
import { LiveCursorLayer } from './LiveCursorLayer';
import { PrototypeFlowLayer } from './PrototypeFlowLayer';
import { CommentPinLayer } from './CommentPinLayer';
import { QuickActionPill } from './QuickActionPill';
import { CanvasMiniMap } from './CanvasMiniMap';
import { insertElementIntoArtboard } from '../../services/domEditor';

interface TouchSnapshot {
  distance: number;
  midX: number;
  midY: number;
  zoom: number;
  panX: number;
  panY: number;
}

export const InfiniteCanvas: React.FC = () => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [spacePressed, setSpacePressed] = useState(false);
  const [isPanning, setIsPanning] = useState(false);
  const [showFrameMenu, setShowFrameMenu] = useState(false);
  const [snapGuides, setSnapGuides] = useState<SnapGuideLine[]>([]);
  const [isAnimatingCamera, setIsAnimatingCamera] = useState(false);
  const [draftComment, setDraftComment] = useState<{
    x: number;
    y: number;
    artboardId: string | null;
    text: string;
  } | null>(null);
  const panStartRef = useRef<{ x: number; y: number } | null>(null);
  const pinchRef = useRef<TouchSnapshot | null>(null);

  const theme = useCanvasStore((s) => s.theme);
  const language = useCanvasStore((s) => s.language);
  const projects = useCanvasStore((s) => s.projects);
  const activeProjectId = useCanvasStore((s) => s.activeProjectId);
  const panX = useCanvasStore((s) => s.panX);
  const panY = useCanvasStore((s) => s.panY);
  const zoom = useCanvasStore((s) => s.zoom);
  const activeTool = useCanvasStore((s) => s.activeTool);

  const setActiveTool = useCanvasStore((s) => s.setActiveTool);
  const panBy = useCanvasStore((s) => s.panBy);
  const zoomAt = useCanvasStore((s) => s.zoomAt);
  const setViewport = useCanvasStore((s) => s.setViewport);
  const fitToScreen = useCanvasStore((s) => s.fitToScreen);
  const addArtboard = useCanvasStore((s) => s.addArtboard);
  const selectArtboard = useCanvasStore((s) => s.selectArtboard);
  const selectNode = useCanvasStore((s) => s.selectNode);
  const selectedNode = useCanvasStore((s) => s.selectedNode);
  const updateArtboardHtml = useCanvasStore((s) => s.updateArtboardHtml);
  const pushHistory = useCanvasStore((s) => s.pushHistory);
  const undo = useCanvasStore((s) => s.undo);
  const redo = useCanvasStore((s) => s.redo);
  const historyPastCount = useCanvasStore((s) => s.historyPast.length);
  const historyFutureCount = useCanvasStore((s) => s.historyFuture.length);
  const setContextualPromptOpen = useCanvasStore((s) => s.setContextualPromptOpen);
  const addComment = useCanvasStore((s) => s.addComment);
  const performanceMode = useCanvasStore((s) => s.performanceMode);
  const togglePerformanceMode = useCanvasStore((s) => s.togglePerformanceMode);
  const showMiniMap = useCanvasStore((s) => s.showMiniMap);
  const toggleMiniMap = useCanvasStore((s) => s.toggleMiniMap);
  const cameraRequest = useCanvasStore((s) => s.cameraRequest);
  const focusArtboard = useCanvasStore((s) => s.focusArtboard);
  const liveCursors = useAgentStore((s) => s.liveCursors);
  const activeWorkingCursors = Object.values(liveCursors).filter((c) => c.isVisible);

  const activeProject = projects.find((p) => p.id === activeProjectId) || null;
  const isPanMode = activeTool === 'hand' || spacePressed;
  const isCommentMode = activeTool === 'comment' && !spacePressed;

  const handleInsertElement = useCallback(
    (kind: 'box' | 'text' | 'image') => {
      const state = useCanvasStore.getState();
      const proj = state.projects.find((p) => p.id === state.activeProjectId);
      if (!proj || proj.artboards.length === 0) return;
      const targetAb =
        proj.artboards.find((a) => a.id === (state.selectedNode?.artboardId || state.selectedArtboardId)) ||
        proj.artboards[0];
      if (!targetAb) return;
      pushHistory();
      const { html } = insertElementIntoArtboard(
        targetAb.htmlContent,
        state.selectedNode?.artboardId === targetAb.id ? state.selectedNode.nodeId : null,
        kind
      );
      updateArtboardHtml(targetAb.id, html);
    },
    [pushHistory, updateArtboardHtml]
  );

  const handleFit = useCallback(() => {
    const el = containerRef.current;
    if (!el) return;
    fitToScreen(el.clientWidth, el.clientHeight);
  }, [fitToScreen]);

  // Smooth animated camera glide when focusArtboard(id) is triggered
  useEffect(() => {
    if (!cameraRequest || !containerRef.current || !activeProject) return;
    const ab = activeProject.artboards.find((a) => a.id === cameraRequest.artboardId);
    if (!ab) return;

    const vw = containerRef.current.clientWidth;
    const vh = containerRef.current.clientHeight;
    const pad = 72;
    const targetZoom = Math.min(
      1.1,
      Math.max(0.25, Math.min((vw - pad * 2) / ab.width, (vh - pad * 2) / ab.height))
    );
    const targetPanX = (vw - ab.width * targetZoom) / 2 - ab.x * targetZoom;
    const targetPanY = (vh - ab.height * targetZoom) / 2 - ab.y * targetZoom;

    setIsAnimatingCamera(true);
    setViewport(targetPanX, targetPanY, targetZoom);
    const timer = setTimeout(() => setIsAnimatingCamera(false), 320);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cameraRequest?.nonce]);

  // Fit on initial project load
  useEffect(() => {
    if (activeProjectId) {
      const timer = setTimeout(() => handleFit(), 50);
      return () => clearTimeout(timer);
    }
  }, [activeProjectId, handleFit]);

  // Keyboard shortcuts (Space pan, V select, H hand, +/- zoom, 0 fit)
  useEffect(() => {
    const isTypingTarget = (target: EventTarget | null) => {
      if (!(target instanceof HTMLElement)) return false;
      const tag = target.tagName.toLowerCase();
      return tag === 'input' || tag === 'textarea' || target.isContentEditable;
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target)) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) {
          redo();
        } else {
          undo();
        }
        return;
      }
      if (e.code === 'Space') {
        e.preventDefault();
        setSpacePressed(true);
      } else if (e.key === 'v' || e.key === 'V') {
        setActiveTool('select');
      } else if (e.key === 'h' || e.key === 'H') {
        setActiveTool('hand');
      } else if (e.key === 'c' || e.key === 'C') {
        setActiveTool('comment');
      } else if (e.key === 'f' || e.key === 'F') {
        setShowFrameMenu((v) => !v);
      } else if (e.key === 'r' || e.key === 'R') {
        handleInsertElement('box');
      } else if (e.key === 't' || e.key === 'T') {
        handleInsertElement('text');
      } else if (e.key === 'i' || e.key === 'I') {
        handleInsertElement('image');
      } else if (e.key === 'a' || e.key === 'A') {
        if (useCanvasStore.getState().selectedNode) {
          setContextualPromptOpen(true);
        }
      } else if (e.key === '0' && (e.ctrlKey || e.metaKey || e.shiftKey)) {
        e.preventDefault();
        handleFit();
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        setSpacePressed(false);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [setActiveTool, handleFit, handleInsertElement, undo, redo, setContextualPromptOpen]);

  const applyWheelZoom = useCallback(
    (deltaY: number, clientX: number, clientY: number) => {
      const el = containerRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const focalX = clientX - rect.left;
      const focalY = clientY - rect.top;
      const factor = deltaY < 0 ? 1.1 : 0.91;
      zoomAt(useCanvasStore.getState().zoom * factor, focalX, focalY);
    },
    [zoomAt]
  );

  // Non-passive wheel listener for smooth zoom
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      applyWheelZoom(e.deltaY, e.clientX, e.clientY);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [applyWheelZoom]);

  // Pointer panning (mouse / single-finger touch on background, Hand mode, or dropping a Comment pin)
  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    setShowFrameMenu(false);

    if (isCommentMode && e.button === 0) {
      const rect = containerRef.current?.getBoundingClientRect();
      if (!rect) return;
      const canvasX = Math.round((e.clientX - rect.left - panX) / zoom);
      const canvasY = Math.round((e.clientY - rect.top - panY) / zoom);
      const hitAb = activeProject?.artboards.find(
        (ab) =>
          canvasX >= ab.x &&
          canvasX <= ab.x + ab.width &&
          canvasY >= ab.y &&
          canvasY <= ab.y + ab.height
      );
      setDraftComment({
        x: canvasX,
        y: canvasY,
        artboardId: hitAb?.id || null,
        text: '',
      });
      return;
    }

    // Middle click (1), Right click (2), Hand mode, or left click on empty canvas
    const shouldPan = e.button === 1 || e.button === 2 || isPanMode || e.button === 0;
    if (!shouldPan) return;

    if (e.button === 0 && !isPanMode) {
      selectArtboard(null);
      selectNode(null);
    }

    panStartRef.current = { x: e.clientX, y: e.clientY };
    setIsPanning(true);
    (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isPanning || !panStartRef.current || pinchRef.current) return;
    const dx = e.clientX - panStartRef.current.x;
    const dy = e.clientY - panStartRef.current.y;
    panStartRef.current = { x: e.clientX, y: e.clientY };
    panBy(dx, dy);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isPanning) {
      setIsPanning(false);
      panStartRef.current = null;
      if ((e.currentTarget as HTMLDivElement).hasPointerCapture(e.pointerId)) {
        (e.currentTarget as HTMLDivElement).releasePointerCapture(e.pointerId);
      }
    }
  };

  // Two-finger touch pinch-to-zoom & pan for mobile/tablet
  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length === 2) {
      const [t1, t2] = [e.touches[0], e.touches[1]];
      const rect = containerRef.current?.getBoundingClientRect();
      if (!rect) return;
      const dist = Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);
      const midX = (t1.clientX + t2.clientX) / 2 - rect.left;
      const midY = (t1.clientY + t2.clientY) / 2 - rect.top;
      pinchRef.current = {
        distance: Math.max(dist, 1),
        midX,
        midY,
        zoom,
        panX,
        panY,
      };
      setIsPanning(false);
      panStartRef.current = null;
    }
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length === 2 && pinchRef.current) {
      const [t1, t2] = [e.touches[0], e.touches[1]];
      const rect = containerRef.current?.getBoundingClientRect();
      if (!rect) return;
      const dist = Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);
      const midX = (t1.clientX + t2.clientX) / 2 - rect.left;
      const midY = (t1.clientY + t2.clientY) / 2 - rect.top;

      const snap = pinchRef.current;
      const scale = dist / snap.distance;
      const nextZoom = Math.min(3.0, Math.max(0.1, snap.zoom * scale));
      const ratio = nextZoom / snap.zoom;
      const nextPanX = midX - (snap.midX - snap.panX) * ratio;
      const nextPanY = midY - (snap.midY - snap.panY) * ratio;
      setViewport(nextPanX, nextPanY, nextZoom);
    }
  };

  const handleTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length < 2) {
      pinchRef.current = null;
    }
  };

  const gridSize = Math.max(12, 24 * zoom);

  return (
    <div
      ref={containerRef}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onContextMenu={(e) => e.preventDefault()}
      style={{
        backgroundSize: `${gridSize}px ${gridSize}px`,
        backgroundPosition: `${panX}px ${panY}px`,
      }}
      className={`relative flex-1 w-full h-full overflow-hidden ${
        theme === 'dark' ? 'tigma-canvas-grid-dark' : 'tigma-canvas-grid-light'
      } ${
        isCommentMode
          ? 'cursor-crosshair'
          : isPanning
            ? 'cursor-grabbing'
            : isPanMode
              ? 'cursor-grab'
              : 'cursor-default'
      }`}
    >
      {/* Transformed Canvas World */}
      <div
        style={{
          transform: `translate3d(${panX}px, ${panY}px, 0) scale(${zoom})`,
          transformOrigin: '0 0',
          willChange: 'transform',
          transition:
            isAnimatingCamera && !performanceMode
              ? 'transform 300ms cubic-bezier(0.22, 1, 0.36, 1)'
              : 'none',
        }}
        className="absolute inset-0 pointer-events-auto"
      >
        {activeProject?.artboards.map((ab) => (
          <ArtboardFrame
            key={ab.id}
            artboard={ab}
            otherArtboards={activeProject.artboards}
            designTokens={activeProject.designTokens}
            zoom={zoom}
            isPanMode={isPanMode || isCommentMode}
            onForwardWheel={applyWheelZoom}
            onSnapGuidesChange={setSnapGuides}
          />
        ))}

        {/* Smart Alignment Snap Guides */}
        {snapGuides.map((g, idx) =>
          g.orientation === 'vertical' ? (
            <div
              key={`v-${idx}`}
              style={{
                position: 'absolute',
                left: g.position,
                top: -5000,
                width: 1.5 / zoom,
                height: 10000,
                backgroundColor: '#F43F5E',
              }}
              className="pointer-events-none z-50"
            />
          ) : (
            <div
              key={`h-${idx}`}
              style={{
                position: 'absolute',
                top: g.position,
                left: -5000,
                height: 1.5 / zoom,
                width: 10000,
                backgroundColor: '#F43F5E',
              }}
              className="pointer-events-none z-50"
            />
          )
        )}

        <PrototypeFlowLayer />
        <CommentPinLayer zoom={zoom} />
        <LiveCursorLayer />

        {/* Draft Comment Input Popover */}
        {draftComment && (
          <div
            style={{
              position: 'absolute',
              left: 0,
              top: 0,
              transform: `translate3d(${draftComment.x}px, ${draftComment.y}px, 0) scale(${Math.min(1.8, Math.max(0.75, 1 / zoom))})`,
              transformOrigin: 'top left',
            }}
            onPointerDown={(e) => e.stopPropagation()}
            className="z-50 w-64 rounded-2xl bg-white dark:bg-slate-900 border border-amber-500/50 shadow-2xl p-3 space-y-2"
          >
            <p className="text-[11px] font-semibold text-amber-600 dark:text-amber-400">
              Pin Comment {draftComment.artboardId ? '(on Artboard)' : '(on Canvas)'}
            </p>
            <textarea
              autoFocus
              rows={2}
              value={draftComment.text}
              onChange={(e) => setDraftComment({ ...draftComment, text: e.target.value })}
              placeholder="Contoh: Ubah header jadi dark mode atau tambahkan ikon notifikasi..."
              className="w-full p-2 rounded-xl text-xs bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-slate-700 resize-none focus:outline-none focus:ring-2 focus:ring-amber-500"
            />
            <div className="flex justify-end gap-1.5">
              <button
                type="button"
                onClick={() => setDraftComment(null)}
                className="px-2.5 py-1 rounded-lg text-[11px] text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!draftComment.text.trim()}
                onClick={() => {
                  addComment({
                    artboardId: draftComment.artboardId,
                    x: draftComment.x,
                    y: draftComment.y,
                    text: draftComment.text,
                  });
                  setDraftComment(null);
                  setActiveTool('select');
                }}
                className="px-3 py-1 rounded-lg text-[11px] font-semibold bg-amber-500 hover:bg-amber-600 disabled:opacity-40 text-white"
              >
                Post Pin
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Active AI Agent Follow Bar (pen.dev style) or Subtle Canvas Hint */}
      {activeWorkingCursors.length > 0 ? (
        <div
          onPointerDown={(e) => e.stopPropagation()}
          className="flex items-center gap-1.5 absolute top-3 left-1/2 -translate-x-1/2 z-30 px-2.5 py-1 rounded-full bg-slate-900/90 text-white border border-slate-700 shadow-lg backdrop-blur-md max-w-[92vw] overflow-x-auto"
        >
          <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 shrink-0">
            Live Squad:
          </span>
          {activeWorkingCursors.map((cur) => {
            const targetAb = activeProject?.artboards.find(
              (a) => a.lockedByAgentId === cur.agentId
            );
            return (
              <button
                key={cur.agentId}
                type="button"
                onClick={() => {
                  if (targetAb) focusArtboard(targetAb.id);
                }}
                className="flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-medium bg-white/10 hover:bg-white/20 shrink-0 transition-colors"
                title={cur.statusText}
              >
                <span
                  style={{ backgroundColor: cur.color }}
                  className="w-2 h-2 rounded-full animate-pulse"
                />
                <span>{cur.agentName}</span>
              </button>
            );
          })}
        </div>
      ) : (
        <div className="hidden md:flex items-center gap-2 absolute top-3 left-1/2 -translate-x-1/2 px-3 py-1 rounded-full text-[11px] bg-white/80 dark:bg-slate-900/80 text-slate-600 dark:text-slate-400 border border-slate-200/80 dark:border-slate-800 backdrop-blur-md pointer-events-none">
          <span>{t(language, 'canvasHintDesktop')}</span>
        </div>
      )}

      {/* Quick Action Floating Pill on Selected Node */}
      <QuickActionPill />

      {/* Lightweight CSS Canvas Mini-Map */}
      <CanvasMiniMap
        viewportWidth={containerRef.current?.clientWidth || window.innerWidth}
        viewportHeight={containerRef.current?.clientHeight || window.innerHeight}
      />

      {/* Floating Bottom Toolbar (mobile-safe horizontal scroll + unclipped Frame dropdown) */}
      <div
        onPointerDown={(e) => e.stopPropagation()}
        className="absolute bottom-4 left-1/2 -translate-x-1/2 z-20 max-w-[96vw]"
      >
        {showFrameMenu && (
          <div className="absolute bottom-full mb-2 left-1/2 -translate-x-1/2 sm:left-16 sm:translate-x-0 w-48 p-1.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 shadow-xl flex flex-col gap-0.5 z-30">
            <button
              type="button"
              onClick={() => {
                addArtboard('mobile');
                setShowFrameMenu(false);
              }}
              className="flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs text-left text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <Smartphone className="w-3.5 h-3.5 text-blue-500" />
              <span>{t(language, 'mobilePreset')}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                addArtboard('tablet');
                setShowFrameMenu(false);
              }}
              className="flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs text-left text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <Tablet className="w-3.5 h-3.5 text-indigo-500" />
              <span>{t(language, 'tabletPreset')}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                addArtboard('desktop');
                setShowFrameMenu(false);
              }}
              className="flex items-center gap-2 px-2.5 py-2 rounded-lg text-xs text-left text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <Monitor className="w-3.5 h-3.5 text-emerald-500" />
              <span>{t(language, 'desktopPreset')}</span>
            </button>
          </div>
        )}

        <div className="flex items-center gap-0.5 sm:gap-1 p-1 rounded-xl bg-white/95 dark:bg-[#18181b]/95 border border-zinc-200 dark:border-zinc-800 shadow-lg backdrop-blur-md overflow-x-auto max-w-full">
        <button
          type="button"
          onClick={() => setActiveTool('select')}
          title={t(language, 'selectTool')}
          className={`p-1.5 rounded-lg shrink-0 transition-colors ${
            activeTool === 'select' && !spacePressed
              ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
              : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800'
          }`}
        >
          <MousePointer2 className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={() => setActiveTool('hand')}
          title={t(language, 'handTool')}
          className={`p-1.5 rounded-lg shrink-0 transition-colors ${
            isPanMode
              ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
              : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800'
          }`}
        >
          <Hand className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={() => setActiveTool(activeTool === 'comment' ? 'select' : 'comment')}
          title="Comment Pin (C)"
          className={`p-1.5 rounded-lg shrink-0 transition-colors ${
            isCommentMode
              ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
              : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-800'
          }`}
        >
          <MessageSquarePlus className="w-4 h-4" />
        </button>

        <div className="w-px h-4 bg-zinc-200 dark:bg-zinc-800 mx-0.5 shrink-0" />

        {/* Add Artboard Trigger */}
        <button
          type="button"
          onClick={() => setShowFrameMenu((v) => !v)}
          title={t(language, 'addFrame')}
          className="flex items-center gap-1 px-2 py-1.5 rounded-lg shrink-0 text-xs font-medium text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors"
        >
          <Plus className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">{t(language, 'addFrame')}</span>
        </button>

        {/* Insert Box (R), Text (T), Image (I), AI Revise (A) */}
        <button
          type="button"
          onClick={() => handleInsertElement('box')}
          title="Box / Container (R)"
          className="p-2 rounded-xl text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
        >
          <Square className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={() => handleInsertElement('text')}
          title="Text (T)"
          className="p-2 rounded-xl text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
        >
          <Type className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={() => handleInsertElement('image')}
          title="Image Placeholder (I)"
          className="p-2 rounded-xl text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
        >
          <ImageIcon className="w-4 h-4" />
        </button>

        <button
          type="button"
          disabled={!selectedNode}
          onClick={() => setContextualPromptOpen(true)}
          title="AI Revise Selected Node (A)"
          className="p-2 rounded-xl text-blue-600 dark:text-blue-400 hover:bg-blue-500/10 disabled:opacity-35"
        >
          <Sparkles className="w-4 h-4" />
        </button>

        <div className="w-px h-5 bg-slate-200 dark:bg-slate-700 mx-0.5 hidden sm:block" />

        {/* Undo / Redo */}
        <button
          type="button"
          disabled={historyPastCount === 0}
          onClick={undo}
          title="Undo (Ctrl+Z)"
          className="hidden sm:inline-flex p-2 rounded-xl text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30"
        >
          <Undo2 className="w-4 h-4" />
        </button>
        <button
          type="button"
          disabled={historyFutureCount === 0}
          onClick={redo}
          title="Redo (Ctrl+Shift+Z)"
          className="hidden sm:inline-flex p-2 rounded-xl text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30"
        >
          <Redo2 className="w-4 h-4" />
        </button>

        <div className="w-px h-5 bg-slate-200 dark:bg-slate-700 mx-0.5" />

        {/* Zoom Controls */}
        <button
          type="button"
          onClick={() => {
            const el = containerRef.current;
            if (!el) return;
            zoomAt(zoom * 0.85, el.clientWidth / 2, el.clientHeight / 2);
          }}
          title={t(language, 'zoomOut')}
          className="p-2 rounded-xl text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
        >
          <ZoomOut className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={handleFit}
          title={t(language, 'fitToScreen')}
          className="px-2 py-1 rounded-lg text-xs font-mono font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 min-w-[52px] text-center"
        >
          {Math.round(zoom * 100)}%
        </button>

        <button
          type="button"
          onClick={() => {
            const el = containerRef.current;
            if (!el) return;
            zoomAt(zoom * 1.15, el.clientWidth / 2, el.clientHeight / 2);
          }}
          title={t(language, 'zoomIn')}
          className="p-2 rounded-xl text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
        >
          <ZoomIn className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={handleFit}
          title={t(language, 'fitToScreen')}
          className="p-2 rounded-xl shrink-0 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
        >
          <Maximize2 className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={toggleMiniMap}
          title={showMiniMap ? 'Hide Mini-Map' : 'Show Mini-Map'}
          className={`hidden sm:inline-flex p-1.5 rounded-lg shrink-0 transition-colors ${
            showMiniMap
              ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
              : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800'
          }`}
        >
          <MapIcon className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={togglePerformanceMode}
          title={
            performanceMode
              ? 'Performance Mode: ON (60 FPS Lightweight)'
              : 'Performance Mode: OFF (Full Visual Effects)'
          }
          className={`p-1.5 rounded-lg shrink-0 transition-colors ${
            performanceMode
              ? 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900'
              : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800'
          }`}
        >
          <Gauge className="w-4 h-4" />
        </button>
        </div>
      </div>
    </div>
  );
};
