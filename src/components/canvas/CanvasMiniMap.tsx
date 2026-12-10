import React from 'react';
import { useCanvasStore } from '../../store/useCanvasStore';

interface CanvasMiniMapProps {
  viewportWidth: number;
  viewportHeight: number;
}

export const CanvasMiniMap: React.FC<CanvasMiniMapProps> = ({
  viewportWidth,
  viewportHeight,
}) => {
  const showMiniMap = useCanvasStore((s) => s.showMiniMap);
  const projects = useCanvasStore((s) => s.projects);
  const activeProjectId = useCanvasStore((s) => s.activeProjectId);
  const selectedArtboardId = useCanvasStore((s) => s.selectedArtboardId);
  const panX = useCanvasStore((s) => s.panX);
  const panY = useCanvasStore((s) => s.panY);
  const zoom = useCanvasStore((s) => s.zoom);
  const focusArtboard = useCanvasStore((s) => s.focusArtboard);

  const activeProject = projects.find((p) => p.id === activeProjectId);
  if (!showMiniMap || !activeProject || activeProject.artboards.length === 0) {
    return null;
  }

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const ab of activeProject.artboards) {
    minX = Math.min(minX, ab.x);
    minY = Math.min(minY, ab.y);
    maxX = Math.max(maxX, ab.x + ab.width);
    maxY = Math.max(maxY, ab.y + ab.height);
  }

  const pad = 120;
  minX -= pad;
  minY -= pad;
  maxX += pad;
  maxY += pad;

  const worldW = Math.max(1, maxX - minX);
  const worldH = Math.max(1, maxY - minY);
  const mapW = 152;
  const mapH = 100;
  const scale = Math.min(mapW / worldW, mapH / worldH);

  // Current viewport box in world coordinates
  const vpLeft = (-panX / zoom - minX) * scale;
  const vpTop = (-panY / zoom - minY) * scale;
  const vpW = (viewportWidth / zoom) * scale;
  const vpH = (viewportHeight / zoom) * scale;

  return (
    <div
      onPointerDown={(e) => e.stopPropagation()}
      style={{ width: mapW, height: mapH }}
      className="hidden sm:block absolute bottom-20 right-4 z-20 rounded-xl bg-white/90 dark:bg-slate-900/90 border border-slate-300 dark:border-slate-700 shadow-xl backdrop-blur-md overflow-hidden"
      title="Canvas Mini-Map (klik Artboard untuk lompat)"
    >
      {activeProject.artboards.map((ab) => (
        <button
          key={ab.id}
          type="button"
          onClick={() => focusArtboard(ab.id)}
          title={ab.name}
          style={{
            position: 'absolute',
            left: (ab.x - minX) * scale,
            top: (ab.y - minY) * scale,
            width: Math.max(8, ab.width * scale),
            height: Math.max(8, ab.height * scale),
          }}
          className={`rounded-[2px] transition-colors ${
            ab.id === selectedArtboardId
              ? 'bg-blue-500 ring-1 ring-white'
              : 'bg-slate-400/70 dark:bg-slate-500/80 hover:bg-blue-400'
          }`}
        />
      ))}

      {/* Viewport indicator */}
      <div
        style={{
          position: 'absolute',
          left: vpLeft,
          top: vpTop,
          width: Math.max(12, vpW),
          height: Math.max(10, vpH),
        }}
        className="pointer-events-none border border-blue-500 bg-blue-500/10 rounded-[2px]"
      />
    </div>
  );
};
