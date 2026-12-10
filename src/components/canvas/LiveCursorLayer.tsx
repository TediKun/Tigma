import React from 'react';
import { useAgentStore } from '../../store/useAgentStore';

export const LiveCursorLayer: React.FC = () => {
  const liveCursors = useAgentStore((s) => s.liveCursors);
  const cursors = Object.values(liveCursors);

  if (cursors.length === 0) return null;

  return (
    <div className="pointer-events-none absolute inset-0 z-50 overflow-visible">
      {cursors.map((cursor) => (
        <div
          key={cursor.agentId}
          style={{
            position: 'absolute',
            left: 0,
            top: 0,
            transform: `translate3d(${cursor.x}px, ${cursor.y}px, 0)`,
            opacity: cursor.isVisible ? 1 : 0,
            transition:
              'transform 420ms cubic-bezier(0.22, 1, 0.36, 1), opacity 350ms ease',
          }}
          className="flex flex-col items-start"
        >
          {/* SVG Pointer Arrow */}
          <svg
            width="22"
            height="22"
            viewBox="0 0 24 24"
            fill="none"
            className="drop-shadow-md -ml-0.5 -mt-0.5"
          >
            <path
              d="M4 3L20 11L12.5 13.5L9.5 21L4 3Z"
              fill={cursor.color}
              stroke="#FFFFFF"
              strokeWidth="1.75"
              strokeLinejoin="round"
            />
          </svg>

          {/* Agent Name + Status Pill */}
          <div
            style={{ backgroundColor: cursor.color }}
            className="ml-4 -mt-1 px-2.5 py-1 rounded-xl text-white shadow-lg flex flex-col gap-0.5 max-w-[220px]"
          >
            <span className="text-[11px] font-bold leading-tight whitespace-nowrap">
              {cursor.agentName}
            </span>
            {cursor.statusText && (
              <span className="text-[10px] opacity-90 leading-tight truncate">
                {cursor.statusText}
              </span>
            )}
          </div>
        </div>
      ))}
    </div>
  );
};
