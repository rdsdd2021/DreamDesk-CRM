"use client";

import React, { useMemo, useState } from "react";
import { ChevronDown, ChevronUp, Radio } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ChannelSlot, TrunkStatus, VbCampaign, formatDuration } from "./types";

export interface LiveTrunkMonitorProps {
  trunkStatus: TrunkStatus;
  campaigns: VbCampaign[];
}

export function LiveTrunkMonitor({ trunkStatus, campaigns }: LiveTrunkMonitorProps) {
  const [expanded, setExpanded] = useState(false);

  const channelSlots = useMemo(() => {
    const cap = Math.max(1, trunkStatus.total_capacity || 15);
    const activeSlots: ChannelSlot[] = [];

    Object.entries(trunkStatus.slotsByCampaign || {}).forEach(([campId, slots]) => {
      const campName = campaigns.find((c) => String(c.id) === String(campId))?.name;
      (slots || []).forEach((s) => {
        activeSlots.push({
          ...s,
          campaign_id: s.campaign_id ?? campId,
          campaign_name: s.campaign_name ?? campName,
        });
      });
    });

    return Array.from({ length: cap }, (_, idx) => {
      const channelNum = idx + 1;
      const matched =
        activeSlots.find((s) => (s.channel ?? s.slot) === channelNum) || activeSlots[idx] || null;
      return {
        channelNum,
        slot: matched,
      };
    });
  }, [trunkStatus, campaigns]);

  const activeCallSlots = useMemo(
    () =>
      channelSlots.filter(({ slot }) =>
        Boolean(slot && slot.status && slot.status !== "idle")
      ),
    [channelSlots]
  );

  const hasActiveCalls = trunkStatus.active_channels > 0 || activeCallSlots.length > 0;

  return (
    <div className="rounded-lg border border-border bg-card overflow-hidden">
      {/* Sleek 1-row (h-9) Trunk Utilization Bar */}
      <div className="h-9 px-3 flex items-center justify-between gap-2.5">
        <div className="flex items-center gap-2 shrink-0">
          <Radio
            className={`w-3.5 h-3.5 ${
              hasActiveCalls ? "text-emerald-500 animate-pulse" : "text-muted-foreground"
            }`}
          />
          <span className="text-xs font-medium text-foreground tabular-nums">
            {trunkStatus.active_channels} / {trunkStatus.total_capacity} active
          </span>
        </div>

        {/* Live Active Call Pills */}
        <div className="flex-1 min-w-0 flex items-center gap-1.5 overflow-x-auto">
          {activeCallSlots.length > 0 ? (
            activeCallSlots.map(({ channelNum, slot }) => {
              const phoneOrName = slot?.phone || slot?.lead_name || slot?.name || "Active Call";
              const dur = formatDuration(slot?.duration_sec);
              return (
                <span
                  key={channelNum}
                  className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border border-emerald-500/20 bg-emerald-500/10 text-[11px] font-mono text-emerald-700 dark:text-emerald-400 tabular-nums whitespace-nowrap shrink-0"
                  title={slot?.campaign_name ? `${slot.campaign_name} · ${phoneOrName}` : phoneOrName}
                >
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  <span>
                    CH {String(channelNum).padStart(2, "0")} · {phoneOrName} · {dur}
                  </span>
                </span>
              );
            })
          ) : (
            <span className="text-[11px] text-muted-foreground truncate">
              All {trunkStatus.total_capacity} trunk channels idle
            </span>
          )}
        </div>

        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => setExpanded((prev) => !prev)}
          className="h-6 px-2 text-[11px] gap-1 text-muted-foreground hover:text-foreground shrink-0 cursor-pointer"
          aria-expanded={expanded}
        >
          <span>{expanded ? "Collapse" : "Expand"}</span>
          {expanded ? (
            <ChevronUp className="w-3.5 h-3.5" />
          ) : (
            <ChevronDown className="w-3.5 h-3.5" />
          )}
        </Button>
      </div>

      {/* On-demand Full 15-Slot Grid */}
      {expanded && (
        <div className="p-3 border-t border-border bg-muted/10">
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-1.5">
            {channelSlots.map(({ channelNum, slot }) => {
              const isActive = Boolean(slot && slot.status && slot.status !== "idle");
              const label = slot?.lead_name || slot?.name || slot?.phone || "Active Call";
              const did = slot?.did || slot?.did_used;
              return (
                <div
                  key={channelNum}
                  className={`rounded-md border px-2.5 py-1.5 text-[11px] transition-colors ${
                    isActive
                      ? "border-emerald-500/30 bg-emerald-500/5"
                      : "border-border/70 bg-muted/20 text-muted-foreground"
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-mono text-[10px] font-medium text-muted-foreground tabular-nums">
                      CH {String(channelNum).padStart(2, "0")}
                    </span>
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${
                        isActive ? "bg-emerald-500 animate-pulse" : "bg-slate-300 dark:bg-slate-600"
                      }`}
                    />
                  </div>
                  {isActive ? (
                    <div className="mt-1 space-y-0.5">
                      <div className="font-medium text-foreground truncate">{label}</div>
                      <div className="flex items-center justify-between text-[10px] text-muted-foreground tabular-nums">
                        <span className="truncate font-mono">{slot?.phone || "—"}</span>
                        <span className="font-mono shrink-0 ml-1">
                          {slot?.duration_sec != null
                            ? formatDuration(slot.duration_sec)
                            : did || "—"}
                        </span>
                      </div>
                    </div>
                  ) : (
                    <div className="mt-1 text-[10px] text-muted-foreground/70">Idle</div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
