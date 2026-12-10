import React from 'react';
import { useCanvasStore } from '../../store/useCanvasStore';

export const PrototypeFlowLayer: React.FC = () => {
  const projects = useCanvasStore((s) => s.projects);
  const activeProjectId = useCanvasStore((s) => s.activeProjectId);
  const prototypeMode = useCanvasStore((s) => s.prototypeMode);

  const activeProject = projects.find((p) => p.id === activeProjectId);
  const links = activeProject?.prototypeLinks || [];

  if (!activeProject || links.length === 0) return null;

  return (
    <svg
      className="pointer-events-none absolute inset-0 overflow-visible z-40"
      style={{ width: 1, height: 1 }}
    >
      <defs>
        <marker
          id="tigma-arrow"
          viewBox="0 0 10 10"
          refX="8"
          refY="5"
          markerWidth="7"
          markerHeight="7"
          orient="auto-start-reverse"
        >
          <path d="M 0 1 L 10 5 L 0 9 z" fill="#3B82F6" />
        </marker>
      </defs>

      {links.map((link, idx) => {
        const src = activeProject.artboards.find((a) => a.id === link.sourceArtboardId);
        const dst = activeProject.artboards.find((a) => a.id === link.targetArtboardId);
        if (!src || !dst) return null;

        const srcCenterX = src.x + src.width / 2;
        const dstCenterX = dst.x + dst.width / 2;
        const goingRight = dstCenterX >= srcCenterX;

        const x1 = goingRight ? src.x + src.width : src.x;
        const y1 = src.y + 120 + (idx % 5) * 48;
        const x2 = goingRight ? dst.x : dst.x + dst.width;
        const y2 = dst.y + 120 + (idx % 5) * 48;

        const dx = Math.max(80, Math.abs(x2 - x1) * 0.45);
        const cx1 = goingRight ? x1 + dx : x1 - dx;
        const cx2 = goingRight ? x2 - dx : x2 + dx;
        const pathD = `M ${x1} ${y1} C ${cx1} ${y1}, ${cx2} ${y2}, ${x2} ${y2}`;

        const midX = (x1 + x2) / 2;
        const midY = (y1 + y2) / 2 - 12;

        return (
          <g key={link.id} opacity={prototypeMode ? 1 : 0.45}>
            <circle cx={x1} cy={y1} r={5} fill="#3B82F6" stroke="#FFFFFF" strokeWidth={2} />
            <path
              d={pathD}
              fill="none"
              stroke="#3B82F6"
              strokeWidth={prototypeMode ? 2.5 : 1.75}
              strokeDasharray={prototypeMode ? undefined : '6 4'}
              markerEnd="url(#tigma-arrow)"
            />
            {prototypeMode && (
              <g transform={`translate(${midX}, ${midY})`}>
                <rect
                  x={-54}
                  y={-11}
                  width={108}
                  height={22}
                  rx={11}
                  fill="#2563EB"
                />
                <text
                  x={0}
                  y={4}
                  textAnchor="middle"
                  fill="#FFFFFF"
                  fontSize="10"
                  fontFamily="Inter, sans-serif"
                  fontWeight="600"
                >
                  {link.sourceNodeId.slice(0, 12)} · {link.transition}
                </text>
              </g>
            )}
          </g>
        );
      })}
    </svg>
  );
};
