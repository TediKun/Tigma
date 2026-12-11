import React from 'react';
import { Check, Layers, Palette, Play, X } from 'lucide-react';
import type { PlanProposal } from '../../services/orchestrator';
import { useAgentStore } from '../../store/useAgentStore';

interface PlanCardProps {
  plan: PlanProposal;
  isBuilding: boolean;
  onChangeAssignment: (tempId: string, agentId: string) => void;
  onApprove: () => void;
  onCancel: () => void;
}

export const PlanCard: React.FC<PlanCardProps> = ({
  plan,
  isBuilding,
  onChangeAssignment,
  onApprove,
  onCancel,
}) => {
  const getEffectiveAgents = useAgentStore((s) => s.getEffectiveAgents);
  const agents = getEffectiveAgents();

  return (
    <div className="rounded-xl bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 p-3 space-y-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5">
          <span className="w-1.5 h-1.5 rounded-full bg-zinc-900 dark:bg-zinc-100" />
          <span className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
            Rencana UI
          </span>
          <span className="text-[10px] text-zinc-500">· {plan.plannerAgentName}</span>
        </div>
        <button
          type="button"
          disabled={isBuilding}
          onClick={onCancel}
          className="p-1 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Design Tokens */}
      <div className="space-y-1.5">
        <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
          <Palette className="w-3 h-3" />
          <span>Design Tokens · {plan.designTokens.styleVibe}</span>
        </div>
        <div className="flex items-center gap-1.5">
          {[
            plan.designTokens.primaryColor,
            plan.designTokens.secondaryColor,
            plan.designTokens.backgroundColor,
            plan.designTokens.surfaceColor,
            plan.designTokens.textColor,
          ].map((c, i) => (
            <span
              key={i}
              title={c}
              style={{ backgroundColor: c }}
              className="w-6 h-6 rounded-lg border border-slate-300 dark:border-slate-600"
            />
          ))}
          <span className="text-[10px] text-slate-500 truncate ml-1">
            {plan.designTokens.fontFamily.split(',')[0]}
          </span>
        </div>
      </div>

      {/* Planned Artboards + Agent Assignment */}
      <div className="space-y-1.5">
        <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
          <Layers className="w-3 h-3" />
          <span>Artboards ({plan.artboards.length})</span>
        </div>
        <div className="space-y-2">
          {plan.artboards.map((ab) => {
            const assigned = agents.find((a) => a.id === ab.assignedAgentId);
            return (
              <div
                key={ab.tempId}
                className="p-2.5 rounded-lg bg-white dark:bg-[#161618] border border-zinc-200 dark:border-zinc-800 space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
                    {ab.name}
                  </span>
                  <span className="text-[10px] font-mono text-slate-400 shrink-0">
                    {ab.width}×{ab.height}
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2">
                  {ab.promptBrief}
                </p>
                <div className="flex items-center gap-1.5 pt-0.5">
                  <span
                    style={{ backgroundColor: assigned?.cursorColor || '#3B82F6' }}
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                  />
                  <select
                    disabled={isBuilding}
                    value={ab.assignedAgentId}
                    onChange={(e) => onChangeAssignment(ab.tempId, e.target.value)}
                    className="flex-1 text-[11px] px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700"
                  >
                    {agents.map((ag) => (
                      <option key={ag.id} value={ag.id}>
                        {ag.name} ({ag.provider})
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Actions */}
      <div className="flex items-center gap-2 pt-1">
        <button
          type="button"
          disabled={isBuilding}
          onClick={onApprove}
          className="flex-1 flex items-center justify-center gap-1.5 py-2 px-3 rounded-lg text-xs font-medium bg-zinc-900 hover:bg-zinc-800 dark:bg-zinc-100 dark:hover:bg-zinc-200 disabled:opacity-50 text-white dark:text-zinc-900 transition-colors"
        >
          {isBuilding ? (
            <>
              <Check className="w-3.5 h-3.5" />
              <span>Building...</span>
            </>
          ) : (
            <>
              <Play className="w-3.5 h-3.5 fill-current" />
              <span>Approve &amp; Generate</span>
            </>
          )}
        </button>
      </div>
    </div>
  );
};
