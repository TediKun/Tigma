import React, { useEffect, useMemo, useRef, useState } from 'react';
import { GripVertical, Lock, Trash2 } from 'lucide-react';
import type { Artboard, DesignTokens } from '../../types';
import { useCanvasStore } from '../../store/useCanvasStore';
import { sanitizeArtboardHtml } from '../../services/domEditor';

export interface SnapGuideLine {
  orientation: 'vertical' | 'horizontal';
  position: number;
}

interface ArtboardFrameProps {
  artboard: Artboard;
  otherArtboards: Artboard[];
  designTokens: DesignTokens;
  zoom: number;
  isPanMode: boolean;
  onForwardWheel: (deltaY: number, clientX: number, clientY: number) => void;
  onSnapGuidesChange?: (guides: SnapGuideLine[]) => void;
}

function extractPrimaryFontName(fontFamily: string): string | null {
  const first = fontFamily.split(',')[0]?.replace(/['"]/g, '').trim();
  if (!first || ['sans-serif', 'serif', 'monospace', 'system-ui'].includes(first.toLowerCase())) {
    return null;
  }
  return first;
}

function buildTokenCss(designTokens: DesignTokens): string {
  return `
      :root {
        --tigma-primary: ${designTokens.primaryColor};
        --tigma-secondary: ${designTokens.secondaryColor};
        --tigma-bg: ${designTokens.backgroundColor};
        --tigma-surface: ${designTokens.surfaceColor};
        --tigma-text: ${designTokens.textColor};
      }
      html, body {
        margin: 0;
        padding: 0;
        width: 100%;
        min-height: 100%;
        font-family: ${designTokens.fontFamily};
        background-color: ${designTokens.backgroundColor};
        color: ${designTokens.textColor};
        overflow-x: hidden;
        -webkit-font-smoothing: antialiased;
      }
      [data-tigma-hover="true"] {
        outline: 1.5px solid #3b82f6 !important;
        outline-offset: -1px !important;
        cursor: pointer !important;
      }
      [data-tigma-selected="true"] {
        outline: 2px solid #2563eb !important;
        outline-offset: -1px !important;
      }
      [data-tigma-editing="true"] {
        outline: 2px solid #10b981 !important;
        outline-offset: 1px !important;
        cursor: text !important;
        user-select: text !important;
      }
  `;
}

function buildInitialIframeDocument(
  htmlContent: string,
  designTokens: DesignTokens,
  artboardId: string
): string {
  const fontName = extractPrimaryFontName(designTokens.fontFamily);
  const fontHref = fontName
    ? `https://fonts.googleapis.com/css2?family=${encodeURIComponent(fontName)}:wght@400;500;600;700&display=swap`
    : '';

  return `<!doctype html>
<html>
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <link id="tigma-font" rel="stylesheet" href="${fontHref}" />
    <script src="https://cdn.jsdelivr.net/npm/@tailwindcss/browser@4"></script>
    <style id="tigma-tokens">${buildTokenCss(designTokens)}</style>
  </head>
  <body data-tigma-artboard="${artboardId}">
    ${sanitizeArtboardHtml(htmlContent)}
  </body>
</html>`;
}

export const ArtboardFrame: React.FC<ArtboardFrameProps> = ({
  artboard,
  otherArtboards,
  designTokens,
  zoom,
  isPanMode,
  onForwardWheel,
  onSnapGuidesChange,
}) => {
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const isIframeReadyRef = useRef(false);
  const isInlineEditingRef = useRef(false);
  const lastAppliedHtmlRef = useRef(artboard.htmlContent);

  // Refs to prevent stale closures inside iframe DOM event listeners
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;
  const wheelRef = useRef(onForwardWheel);
  wheelRef.current = onForwardWheel;

  const [isDragging, setIsDragging] = useState(false);
  const [isResizing, setIsResizing] = useState(false);

  const selectedArtboardId = useCanvasStore((s) => s.selectedArtboardId);
  const selectedNode = useCanvasStore((s) => s.selectedNode);
  const selectArtboard = useCanvasStore((s) => s.selectArtboard);
  const selectNode = useCanvasStore((s) => s.selectNode);
  const moveArtboard = useCanvasStore((s) => s.moveArtboard);
  const updateArtboardMeta = useCanvasStore((s) => s.updateArtboardMeta);
  const deleteArtboard = useCanvasStore((s) => s.deleteArtboard);
  const updateArtboardHtml = useCanvasStore((s) => s.updateArtboardHtml);
  const pushHistory = useCanvasStore((s) => s.pushHistory);

  const isSelected = selectedArtboardId === artboard.id;
  const performanceMode = useCanvasStore((s) => s.performanceMode);
  const selectedNodeIdInThisArtboard =
    selectedNode?.artboardId === artboard.id ? selectedNode.nodeId : null;
  const selectedNodeIdRef = useRef(selectedNodeIdInThisArtboard);
  selectedNodeIdRef.current = selectedNodeIdInThisArtboard;

  // Initialize srcDoc ONCE per artboard.id to eliminate white-flash iframe reloads
  const initialSrcDoc = useMemo(
    () => buildInitialIframeDocument(artboard.htmlContent, designTokens, artboard.id),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [artboard.id]
  );

  // Sync HTML updates IN-PLACE (zero flicker, preserves Tailwind CDN runtime & scroll!)
  useEffect(() => {
    if (!isIframeReadyRef.current || isInlineEditingRef.current) return;
    if (lastAppliedHtmlRef.current === artboard.htmlContent) return;
    const doc = iframeRef.current?.contentDocument;
    if (!doc?.body) return;

    lastAppliedHtmlRef.current = artboard.htmlContent;
    doc.body.innerHTML = sanitizeArtboardHtml(artboard.htmlContent);

    const activeNodeId = selectedNodeIdRef.current;
    if (activeNodeId) {
      const target = doc.querySelector(`[data-node-id="${CSS.escape(activeNodeId)}"]`);
      if (target) target.setAttribute('data-tigma-selected', 'true');
    }
  }, [artboard.htmlContent]);

  // Sync Design Tokens updates IN-PLACE without reloading the iframe
  useEffect(() => {
    if (!isIframeReadyRef.current) return;
    const doc = iframeRef.current?.contentDocument;
    if (!doc) return;

    const styleEl = doc.getElementById('tigma-tokens');
    if (styleEl) {
      styleEl.textContent = buildTokenCss(designTokens);
    }

    const fontEl = doc.getElementById('tigma-font') as HTMLLinkElement | null;
    if (fontEl) {
      const fontName = extractPrimaryFontName(designTokens.fontFamily);
      const nextHref = fontName
        ? `https://fonts.googleapis.com/css2?family=${encodeURIComponent(fontName)}:wght@400;500;600;700&display=swap`
        : '';
      if (fontEl.getAttribute('href') !== nextHref) {
        fontEl.setAttribute('href', nextHref);
      }
    }
  }, [designTokens]);

  // Sync selected outline inside iframe whenever selectedNode changes
  useEffect(() => {
    const doc = iframeRef.current?.contentDocument;
    if (!doc) return;
    doc.querySelectorAll('[data-tigma-selected="true"]').forEach((el) => {
      el.removeAttribute('data-tigma-selected');
    });
    if (selectedNodeIdInThisArtboard) {
      const target = doc.querySelector(
        `[data-node-id="${CSS.escape(selectedNodeIdInThisArtboard)}"]`
      );
      if (target) {
        target.setAttribute('data-tigma-selected', 'true');
      }
    }
  }, [selectedNodeIdInThisArtboard]);

  const attachIframeListeners = () => {
    const iframe = iframeRef.current;
    const doc = iframe?.contentDocument;
    if (!iframe || !doc) return;

    isIframeReadyRef.current = true;

    // Ensure latest HTML is applied if it changed before iframe finished initial load
    if (lastAppliedHtmlRef.current !== artboard.htmlContent && doc.body) {
      lastAppliedHtmlRef.current = artboard.htmlContent;
      doc.body.innerHTML = sanitizeArtboardHtml(artboard.htmlContent);
    }

    let currentHover: Element | null = null;

    const findNodeEl = (target: EventTarget | null): HTMLElement | null => {
      const ElementCtor = doc.defaultView?.Element;
      if (!ElementCtor || !(target instanceof ElementCtor)) return null;
      return target.closest('[data-node-id]') as HTMLElement | null;
    };

    const handleMouseMove = (e: MouseEvent) => {
      const nodeEl = findNodeEl(e.target);
      if (currentHover && currentHover !== nodeEl) {
        currentHover.removeAttribute('data-tigma-hover');
      }
      if (nodeEl) {
        nodeEl.setAttribute('data-tigma-hover', 'true');
      }
      currentHover = nodeEl;
    };

    const handleMouseLeave = () => {
      if (currentHover) {
        currentHover.removeAttribute('data-tigma-hover');
        currentHover = null;
      }
    };

    const handleClick = (e: MouseEvent) => {
      if (isInlineEditingRef.current) return;
      e.preventDefault();
      e.stopPropagation();
      const nodeEl = findNodeEl(e.target);
      if (!nodeEl) {
        selectArtboard(artboard.id);
        return;
      }
      const nodeId = nodeEl.getAttribute('data-node-id') || '';
      const clone = nodeEl.cloneNode(true) as HTMLElement;
      clone.removeAttribute('data-tigma-hover');
      clone.removeAttribute('data-tigma-selected');
      clone.removeAttribute('data-tigma-editing');
      clone.removeAttribute('contenteditable');

      selectNode({
        artboardId: artboard.id,
        nodeId,
        tagName: nodeEl.tagName.toLowerCase(),
        textContent: (nodeEl.textContent || '').trim().slice(0, 200),
        className: typeof nodeEl.className === 'string' ? nodeEl.className : '',
        outerHTML: clone.outerHTML,
        hasChildElements: nodeEl.children.length > 0,
      });
    };

    const commitBodyHtml = () => {
      const cloneBody = doc.body.cloneNode(true) as HTMLElement;
      cloneBody
        .querySelectorAll('[data-tigma-hover], [data-tigma-selected], [data-tigma-editing], [contenteditable]')
        .forEach((el) => {
          el.removeAttribute('data-tigma-hover');
          el.removeAttribute('data-tigma-selected');
          el.removeAttribute('data-tigma-editing');
          el.removeAttribute('contenteditable');
        });
      const nextHtml = cloneBody.innerHTML.trim();
      lastAppliedHtmlRef.current = nextHtml;
      pushHistory();
      updateArtboardHtml(artboard.id, nextHtml);
    };

    const handleDoubleClick = (e: MouseEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const nodeEl = findNodeEl(e.target);
      // Only allow inline text editing on leaf elements (never wipe nested containers!)
      if (!nodeEl || nodeEl.children.length > 0 || nodeEl.tagName === 'IMG') return;

      isInlineEditingRef.current = true;
      const originalText = nodeEl.textContent || '';
      nodeEl.setAttribute('contenteditable', 'true');
      nodeEl.setAttribute('data-tigma-editing', 'true');
      nodeEl.focus();

      const range = doc.createRange();
      range.selectNodeContents(nodeEl);
      const sel = doc.getSelection();
      sel?.removeAllRanges();
      sel?.addRange(range);

      const finish = (save: boolean) => {
        nodeEl.removeEventListener('blur', onBlur);
        nodeEl.removeEventListener('keydown', onKeyDown);
        nodeEl.removeAttribute('contenteditable');
        nodeEl.removeAttribute('data-tigma-editing');
        isInlineEditingRef.current = false;
        if (!save) {
          nodeEl.textContent = originalText;
          return;
        }
        if ((nodeEl.textContent || '') !== originalText) {
          commitBodyHtml();
        }
      };

      const onBlur = () => finish(true);
      const onKeyDown = (ev: KeyboardEvent) => {
        if (ev.key === 'Enter' && !ev.shiftKey) {
          ev.preventDefault();
          nodeEl.blur();
        } else if (ev.key === 'Escape') {
          ev.preventDefault();
          finish(false);
        }
      };

      nodeEl.addEventListener('blur', onBlur);
      nodeEl.addEventListener('keydown', onKeyDown);
    };

    const handlePointerDownInside = (e: PointerEvent) => {
      if (e.button !== 0 || isInlineEditingRef.current) return;
      const nodeEl = findNodeEl(e.target);
      if (!nodeEl || nodeEl.getAttribute('data-tigma-editing') === 'true') return;

      const computedPos = doc.defaultView?.getComputedStyle(nodeEl).position;
      if (computedPos !== 'absolute') return;

      e.preventDefault();
      e.stopPropagation();

      const startX = e.clientX;
      const startY = e.clientY;
      const initialLeft = parseFloat(nodeEl.style.left || '0') || nodeEl.offsetLeft;
      const initialTop = parseFloat(nodeEl.style.top || '0') || nodeEl.offsetTop;
      let moved = false;

      try {
        nodeEl.setPointerCapture(e.pointerId);
      } catch {
        // Ignore if unsupported
      }

      const onMove = (ev: PointerEvent) => {
        const dx = ev.clientX - startX;
        const dy = ev.clientY - startY;
        if (Math.abs(dx) > 2 || Math.abs(dy) > 2) moved = true;
        nodeEl.style.left = `${Math.round(initialLeft + dx)}px`;
        nodeEl.style.top = `${Math.round(initialTop + dy)}px`;
      };

      const onUp = (ev: PointerEvent) => {
        doc.removeEventListener('pointermove', onMove);
        doc.removeEventListener('pointerup', onUp);
        doc.removeEventListener('pointercancel', onUp);
        try {
          if (nodeEl.hasPointerCapture(ev.pointerId)) {
            nodeEl.releasePointerCapture(ev.pointerId);
          }
        } catch {
          // Ignore
        }
        if (moved) {
          commitBodyHtml();
        }
      };

      doc.addEventListener('pointermove', onMove);
      doc.addEventListener('pointerup', onUp);
      doc.addEventListener('pointercancel', onUp);
    };

    const handleWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = iframe.getBoundingClientRect();
      wheelRef.current(
        e.deltaY,
        rect.left + e.clientX * zoomRef.current,
        rect.top + e.clientY * zoomRef.current
      );
    };

    doc.addEventListener('mousemove', handleMouseMove);
    doc.addEventListener('mouseleave', handleMouseLeave);
    doc.addEventListener('click', handleClick);
    doc.addEventListener('dblclick', handleDoubleClick);
    doc.addEventListener('pointerdown', handlePointerDownInside);
    doc.addEventListener('wheel', handleWheel, { passive: false });

    const activeNodeId = selectedNodeIdRef.current;
    if (activeNodeId) {
      const target = doc.querySelector(`[data-node-id="${CSS.escape(activeNodeId)}"]`);
      if (target) target.setAttribute('data-tigma-selected', 'true');
    }
  };

  const handleHeaderPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isPanMode || e.button !== 0) return;
    e.stopPropagation();
    selectArtboard(artboard.id);

    const startClientX = e.clientX;
    const startClientY = e.clientY;
    const startX = artboard.x;
    const startY = artboard.y;
    setIsDragging(true);

    const onPointerMove = (ev: PointerEvent) => {
      const dx = (ev.clientX - startClientX) / zoomRef.current;
      const dy = (ev.clientY - startClientY) / zoomRef.current;
      let nextX = startX + dx;
      let nextY = startY + dy;

      const SNAP = 10;
      const guides: SnapGuideLine[] = [];

      for (const other of otherArtboards) {
        if (other.id === artboard.id) continue;
        const xPairs: Array<[number, number, number]> = [
          [nextX, other.x, other.x],
          [
            nextX + artboard.width / 2,
            other.x + other.width / 2,
            other.x + other.width / 2 - artboard.width / 2,
          ],
          [
            nextX + artboard.width,
            other.x + other.width,
            other.x + other.width - artboard.width,
          ],
        ];
        for (const [mine, target, snapped] of xPairs) {
          if (Math.abs(mine - target) <= SNAP) {
            nextX = snapped;
            guides.push({ orientation: 'vertical', position: target });
            break;
          }
        }

        const yPairs: Array<[number, number, number]> = [
          [nextY, other.y, other.y],
          [
            nextY + artboard.height / 2,
            other.y + other.height / 2,
            other.y + other.height / 2 - artboard.height / 2,
          ],
          [
            nextY + artboard.height,
            other.y + other.height,
            other.y + other.height - artboard.height,
          ],
        ];
        for (const [mine, target, snapped] of yPairs) {
          if (Math.abs(mine - target) <= SNAP) {
            nextY = snapped;
            guides.push({ orientation: 'horizontal', position: target });
            break;
          }
        }
      }

      onSnapGuidesChange?.(guides);
      moveArtboard(artboard.id, nextX, nextY);
    };

    const onPointerUp = () => {
      setIsDragging(false);
      onSnapGuidesChange?.([]);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
  };

  const handleResizePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (isPanMode || e.button !== 0) return;
    e.stopPropagation();
    selectArtboard(artboard.id);

    const startClientX = e.clientX;
    const startClientY = e.clientY;
    const startW = artboard.width;
    const startH = artboard.height;
    setIsResizing(true);

    const onMove = (ev: PointerEvent) => {
      const dw = (ev.clientX - startClientX) / zoomRef.current;
      const dh = (ev.clientY - startClientY) / zoomRef.current;
      updateArtboardMeta(artboard.id, {
        width: Math.max(240, Math.round(startW + dw)),
        height: Math.max(240, Math.round(startH + dh)),
      });
    };

    const onUp = () => {
      setIsResizing(false);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  return (
    <div
      style={{
        position: 'absolute',
        left: 0,
        top: 0,
        transform: `translate3d(${artboard.x}px, ${artboard.y}px, 0)`,
        width: artboard.width,
        contain: 'layout style',
      }}
      className="select-none"
      onPointerDown={(e) => {
        if (!isPanMode) {
          e.stopPropagation();
        }
      }}
    >
      {/* Artboard Header Bar */}
      <div
        onPointerDown={handleHeaderPointerDown}
        className={`flex items-center justify-between gap-2 mb-2 px-2 py-1 rounded-lg text-xs transition-colors ${
          isPanMode ? 'cursor-grab' : isDragging ? 'cursor-grabbing' : 'cursor-move'
        } ${
          isSelected
            ? 'bg-blue-600 text-white shadow-sm'
            : 'bg-slate-800/80 dark:bg-slate-800/90 text-slate-200 hover:bg-slate-700/90'
        }`}
      >
        <div className="flex items-center gap-1.5 min-w-0">
          <GripVertical className="w-3.5 h-3.5 opacity-70 shrink-0" />
          <span className="font-medium truncate">{artboard.name}</span>
          <span className="opacity-70 text-[11px] shrink-0">
            {artboard.width}×{artboard.height}
          </span>
          {artboard.lockedByAgentId && (
            <Lock className="w-3 h-3 text-amber-300 shrink-0" />
          )}
        </div>
        <button
          type="button"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            deleteArtboard(artboard.id);
          }}
          title="Delete Artboard"
          className="p-0.5 rounded hover:bg-black/20 opacity-80 hover:opacity-100 transition-opacity"
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Sandboxed Iframe Container */}
      <div
        style={{
          width: artboard.width,
          height: artboard.height,
          contain: 'layout style paint',
        }}
        className={`relative rounded-xl overflow-hidden bg-white transition-shadow ${
          artboard.lockedByAgentId
            ? 'ring-2 ring-amber-400 shadow-2xl shadow-amber-500/25 animate-pulse'
            : isSelected
              ? performanceMode
                ? 'ring-2 ring-blue-500'
                : 'ring-2 ring-blue-500 shadow-2xl shadow-blue-500/20'
              : performanceMode
                ? 'ring-1 ring-slate-300 dark:ring-slate-700'
                : 'ring-1 ring-slate-300 dark:ring-slate-700 shadow-xl shadow-black/25'
        }`}
      >
        <iframe
          ref={iframeRef}
          title={artboard.name}
          srcDoc={initialSrcDoc}
          onLoad={attachIframeListeners}
          sandbox="allow-scripts allow-same-origin"
          style={{
            width: artboard.width,
            height: artboard.height,
            border: 'none',
            display: 'block',
            pointerEvents: isPanMode || isDragging || isResizing ? 'none' : 'auto',
          }}
        />

        {/* Bottom-Right Artboard Resize Handle */}
        {isSelected && !isPanMode && (
          <div
            onPointerDown={handleResizePointerDown}
            title="Drag to resize Artboard"
            className="absolute right-0 bottom-0 w-5 h-5 cursor-nwse-resize z-20 flex items-end justify-end p-1 bg-blue-600/90 rounded-tl-lg text-white shadow-md hover:bg-blue-500"
          >
            <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
              <path
                d="M9 1L1 9M9 5L5 9"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
              />
            </svg>
          </div>
        )}
      </div>
    </div>
  );
};
