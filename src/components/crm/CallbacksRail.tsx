"use client";

import React from "react";
import { PhoneCall, Check, ExternalLink, Clock } from "lucide-react";
import { cn } from "@/lib/utils";
import type { UnifiedTaskItem } from "@/components/crm/TasksWorkspace";
import { useRealtimeEvent } from "@/hooks/useRealtimeEvent";

interface CallbacksRailProps {
  overdue: UnifiedTaskItem[];
  today: UnifiedTaskItem[];
  upcoming: UnifiedTaskItem[];
  onCallLead: (leadId: number, taskId: number) => void;
  onOpenLead: (leadId: number) => void;
  onCompleteTask: (taskId: number) => void;
  onRefresh?: () => void;
  completingTaskId?: number | null;
  dialingTaskId?: number | null;
}

function formatSlotTime(raw?: string) {
  if (!raw) return "Anytime";
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return "Scheduled";
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function getInitials(name?: string | null) {
  if (!name) return "?";
  const parts = name.trim().split(/\s+/);
  return (parts[0]?.[0] || "") + (parts[1]?.[0] || "");
}

export function CallbacksRail({
  overdue,
  today,
  upcoming,
  onCallLead,
  onOpenLead,
  onCompleteTask,
  onRefresh,
  completingTaskId,
  dialingTaskId,
}: CallbacksRailProps) {
  useRealtimeEvent(
    ["task_updated", "lead_updated"],
    () => onRefresh?.(),
    { debounceMs: 300, enabled: Boolean(onRefresh) }
  );
  const now = new Date();
  const monthLabel = now.toLocaleDateString(undefined, {
    month: "long",
    year: "numeric",
  });

  // 7-day strip centered near today
  const days = Array.from({ length: 6 }).map((_, idx) => {
    const d = new Date(now);
    d.setDate(now.getDate() - 2 + idx);
    const isToday = idx === 2;
    return {
      key: d.toISOString().slice(0, 10),
      dayName: d.toLocaleDateString(undefined, { weekday: "short" }),
      dayNum: d.getDate(),
      isToday,
    };
  });

  const combined = [
    ...overdue.map((item) => ({ item, isOverdue: true })),
    ...today.map((item) => ({ item, isOverdue: false })),
    ...(overdue.length + today.length < 4
      ? upcoming.slice(0, 4 - (overdue.length + today.length)).map((item) => ({
          item,
          isOverdue: false,
        }))
      : []),
  ].slice(0, 8);

  const actionCount = overdue.length + today.length;

  return (
    <aside className="curanet-rail-bg rounded-[24px] p-5 text-white shadow-lg flex flex-col gap-4 lg:sticky lg:top-4 max-h-[calc(100vh-7rem)] overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between gap-2 shrink-0">
        <div>
          <h3 className="text-lg font-bold tracking-tight leading-none">
            Callbacks
          </h3>
          <p className="text-[11px] text-white/80 mt-1 font-medium">
            {monthLabel}
          </p>
        </div>
        <span className="px-2.5 py-1 rounded-full bg-white/20 border border-white/25 text-[11px] font-semibold backdrop-blur-sm tabular-nums">
          {actionCount} Due
        </span>
      </div>

      {/* 6-Day Date Strip */}
      <div className="grid grid-cols-6 gap-1 shrink-0">
        {days.map((d) => (
          <div
            key={d.key}
            className={cn(
              "flex flex-col items-center py-2 rounded-2xl text-center transition-colors",
              d.isToday
                ? "bg-white text-[#1a1d21] shadow-sm"
                : "text-white/80"
            )}
          >
            <span className="text-[10px] font-medium leading-none opacity-85">
              {d.dayName}
            </span>
            <span className="text-sm font-bold mt-1 leading-none tabular-nums">
              {d.dayNum}
            </span>
          </div>
        ))}
      </div>

      {/* Frosted Glass Callback Cards */}
      <div className="space-y-2.5 overflow-y-auto pr-1 flex-1 min-h-0">
        {combined.length === 0 ? (
          <div className="rounded-2xl bg-white/15 backdrop-blur-md border border-white/20 p-5 text-center">
            <Clock className="w-6 h-6 mx-auto text-white/80 mb-2" />
            <div className="text-sm font-semibold">All caught up!</div>
            <div className="text-xs text-white/80 mt-0.5">
              No overdue or due callbacks right now.
            </div>
          </div>
        ) : (
          combined.map(({ item, isOverdue }) => {
            const displayName =
              item.lead_name || item.name || `Lead #${item.lead_id}`;
            const timeLabel = formatSlotTime(item.callback_at || item.due_date);

            return (
              <div
                key={`rail-${item.id}`}
                className="rounded-2xl bg-white/15 hover:bg-white/22 backdrop-blur-md border border-white/25 p-3 transition-colors group"
              >
                <div className="flex items-start justify-between gap-2.5">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-9 h-9 rounded-full bg-white text-[#1a1d21] text-xs font-bold flex items-center justify-center shrink-0 uppercase shadow-xs">
                      {getInitials(displayName)}
                    </div>
                    <div className="min-w-0">
                      <button
                        type="button"
                        onClick={() => onOpenLead(item.lead_id)}
                        className="text-[13px] font-semibold text-white truncate block hover:underline text-left cursor-pointer max-w-full"
                      >
                        {displayName}
                      </button>
                      <div className="text-[11px] text-white/80 truncate">
                        {item.title || item.notes || "Follow-up call"}
                      </div>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-[11px] font-mono font-semibold tabular-nums text-white/95">
                      {timeLabel}
                    </div>
                    {isOverdue && (
                      <span className="inline-block mt-0.5 px-1.5 py-0.2 rounded-full bg-rose-500/80 text-[9px] font-bold uppercase tracking-wide">
                        Overdue
                      </span>
                    )}
                  </div>
                </div>

                <div className="mt-2.5 pt-2 border-t border-white/15 flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onCallLead(item.lead_id, item.id)}
                    disabled={dialingTaskId === item.id}
                    className="flex-1 h-7 rounded-xl bg-white text-[#1a1d21] hover:bg-white/90 text-[11px] font-semibold flex items-center justify-center gap-1 cursor-pointer transition-colors disabled:opacity-60"
                  >
                    <PhoneCall className="w-3 h-3" />
                    <span>Call</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenLead(item.lead_id)}
                    title="Open lead"
                    className="h-7 w-7 rounded-xl bg-white/15 hover:bg-white/30 text-white flex items-center justify-center cursor-pointer transition-colors"
                  >
                    <ExternalLink className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onCompleteTask(item.id)}
                    disabled={completingTaskId === item.id}
                    title="Mark complete"
                    className="h-7 w-7 rounded-xl bg-emerald-400/30 hover:bg-emerald-400/50 text-white flex items-center justify-center cursor-pointer transition-colors disabled:opacity-60"
                  >
                    <Check className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </aside>
  );
}

