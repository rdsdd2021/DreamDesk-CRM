"use client";

import React, { useMemo, useState } from "react";
import { Loader2, PhoneOutgoing, Plus, Search, Trash2, Volume2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { StatusDotBadge } from "@/components/ui/StatusDotBadge";
import { CAMPAIGN_STATUS_TONE, VbCampaign, formatStatusLabel } from "./types";

export interface CampaignListSidebarProps {
  campaigns: VbCampaign[];
  selectedCampaignId: string | null;
  loadingInitial: boolean;
  deletingId: string | null;
  onSelect: (campaignId: string) => void;
  onCreate: () => void;
  onDelete: (campaign: VbCampaign, e: React.MouseEvent) => void;
}

type StatusFilter = "all" | "running" | "completed" | "draft";

const STATUS_FILTERS: StatusFilter[] = ["all", "running", "completed", "draft"];

export function CampaignListSidebar({
  campaigns,
  selectedCampaignId,
  loadingInitial,
  deletingId,
  onSelect,
  onCreate,
  onDelete,
}: CampaignListSidebarProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");

  const filteredCampaigns = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return campaigns.filter((camp) => {
      if (statusFilter !== "all" && camp.status !== statusFilter) {
        return false;
      }
      if (q) {
        const nameMatch = camp.name.toLowerCase().includes(q);
        const ivrMatch = (camp.ivr_name || camp.ivr_id || "").toLowerCase().includes(q);
        return nameMatch || ivrMatch;
      }
      return true;
    });
  }, [campaigns, searchQuery, statusFilter]);

  return (
    <div className="lg:col-span-4 rounded-lg border border-border bg-card overflow-hidden">
      <div className="flex items-center justify-between px-3 py-2 border-b border-border bg-muted/30">
        <span className="text-xs font-medium text-muted-foreground tabular-nums">
          Voice Campaigns ({campaigns.length})
        </span>
      </div>

      {/* Quick Search + Status Filter Pills */}
      {!loadingInitial && campaigns.length > 0 && (
        <div className="p-2.5 border-b border-border bg-muted/10 space-y-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search campaigns..."
              className="h-7 pl-8 pr-7 text-xs bg-background"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                aria-label="Clear campaign search"
                className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-0.5 bg-muted/40 p-0.5 rounded-md border border-border">
            {STATUS_FILTERS.map((filter) => {
              const active = statusFilter === filter;
              return (
                <button
                  key={filter}
                  type="button"
                  onClick={() => setStatusFilter(filter)}
                  className={`flex-1 h-6 px-2 rounded text-[11px] font-medium capitalize transition-colors cursor-pointer ${
                    active
                      ? "bg-background text-foreground shadow-xs"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {filter}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {loadingInitial ? (
        <div className="p-6 flex items-center justify-center gap-2 text-xs text-muted-foreground">
          <Loader2 className="w-3.5 h-3.5 animate-spin" />
          <span>Loading campaigns...</span>
        </div>
      ) : campaigns.length === 0 ? (
        <div className="p-6 text-center space-y-2">
          <PhoneOutgoing className="w-7 h-7 text-muted-foreground/30 mx-auto" />
          <div className="text-xs font-medium text-foreground">No voice broadcasts yet</div>
          <p className="text-[11px] text-muted-foreground">
            Create a campaign, select an IVR flow, and enroll numbers to start dialing.
          </p>
          <Button size="sm" onClick={onCreate} className="h-7 text-xs gap-1 cursor-pointer">
            <Plus className="w-3.5 h-3.5" />
            <span>New Voice Broadcast</span>
          </Button>
        </div>
      ) : filteredCampaigns.length === 0 ? (
        <div className="p-6 text-center space-y-1.5">
          <div className="text-xs font-medium text-foreground">No matching campaigns</div>
          <p className="text-[11px] text-muted-foreground">
            Try clearing your search or switching the status filter.
          </p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              setSearchQuery("");
              setStatusFilter("all");
            }}
            className="h-7 text-xs cursor-pointer mt-1"
          >
            Reset Filters
          </Button>
        </div>
      ) : (
        <div className="divide-y divide-border max-h-[620px] overflow-y-auto">
          {filteredCampaigns.map((camp) => {
            const isSelected = String(camp.id) === String(selectedCampaignId);
            const tone = CAMPAIGN_STATUS_TONE[camp.status] || "neutral";
            return (
              <div
                key={camp.id}
                onClick={() => onSelect(String(camp.id))}
                className={`p-3 cursor-pointer transition-colors border-l-2 ${
                  isSelected
                    ? "bg-blue-50/70 dark:bg-blue-950/30 border-l-primary"
                    : "border-l-transparent hover:bg-muted/30"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[13px] font-medium text-foreground truncate">
                        {camp.name}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <StatusDotBadge tone={tone} className="capitalize py-0 text-[10px]">
                        {formatStatusLabel(camp.status)}
                      </StatusDotBadge>
                      <span className="text-[11px] text-muted-foreground truncate flex items-center gap-1">
                        <Volume2 className="w-3 h-3 shrink-0" />
                        {camp.ivr_name || camp.ivr_id}
                      </span>
                    </div>
                  </div>

                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    disabled={camp.status === "running" || deletingId === String(camp.id)}
                    onClick={(e) => onDelete(camp, e)}
                    className="h-6 w-6 text-muted-foreground hover:text-destructive shrink-0 cursor-pointer"
                    title={
                      camp.status === "running"
                        ? "Stop campaign before deleting"
                        : "Delete campaign"
                    }
                  >
                    {deletingId === String(camp.id) ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : (
                      <Trash2 className="w-3 h-3" />
                    )}
                  </Button>
                </div>

                <div className="mt-2 flex items-center justify-between text-[11px] text-muted-foreground tabular-nums">
                  <span>
                    {camp.answered_count ?? 0}/{camp.total_leads ?? 0} answered
                  </span>
                  <span>{camp.concurrency} ch</span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
