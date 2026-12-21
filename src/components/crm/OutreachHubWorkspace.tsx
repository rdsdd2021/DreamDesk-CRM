"use client";

import React, { useState, useEffect } from "react";
import { User } from "@/types/crm";
import { CampaignsWorkspace } from "@/components/crm/CampaignsWorkspace";
import { BroadcastsWorkspace } from "@/components/crm/BroadcastsWorkspace";
import { Target, Megaphone } from "lucide-react";
import { cn } from "@/lib/utils";

export type OutreachTab = "campaigns" | "broadcasts";

interface OutreachHubWorkspaceProps {
  initialTab?: OutreachTab;
  canAccessCampaigns: boolean;
  canAccessBroadcasts: boolean;
  onFilterByCampaign: (campaignId: string, campaignName: string) => void;
  totalLeadsCount: number;
  currentUser: User | null;
  onShowToast: (text: string, type?: "success" | "error") => void;
  onTabChange?: (tab: OutreachTab) => void;
}

export function OutreachHubWorkspace({
  initialTab = "campaigns",
  canAccessCampaigns,
  canAccessBroadcasts,
  onFilterByCampaign,
  totalLeadsCount,
  currentUser,
  onShowToast,
  onTabChange,
}: OutreachHubWorkspaceProps) {
  const defaultTab: OutreachTab =
    initialTab === "broadcasts" && canAccessBroadcasts
      ? "broadcasts"
      : canAccessCampaigns
      ? "campaigns"
      : "broadcasts";

  const [activeTab, setActiveTab] = useState<OutreachTab>(defaultTab);

  useEffect(() => {
    if (initialTab === "broadcasts" && canAccessBroadcasts) {
      setActiveTab("broadcasts");
    } else if (initialTab === "campaigns" && canAccessCampaigns) {
      setActiveTab("campaigns");
    }
  }, [initialTab, canAccessBroadcasts, canAccessCampaigns]);

  const handleTab = (tab: OutreachTab) => {
    setActiveTab(tab);
    onTabChange?.(tab);
  };

  const tabs: Array<{ id: OutreachTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [];
  if (canAccessCampaigns) {
    tabs.push({ id: "campaigns", label: "Campaigns", icon: Target });
  }
  if (canAccessBroadcasts) {
    tabs.push({ id: "broadcasts", label: "Voice & Alerts", icon: Megaphone });
  }

  return (
    <div className="space-y-4">
      {tabs.length > 1 && (
        <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-muted/70 border border-border">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => handleTab(tab.id)}
                className={cn(
                  "flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer",
                  isActive
                    ? "bg-card text-foreground shadow-sm border border-border/70"
                    : "text-muted-foreground hover:text-foreground border border-transparent"
                )}
              >
                <Icon
                  className={cn(
                    "w-3.5 h-3.5",
                    isActive ? "text-[var(--brand-orange)]" : "text-muted-foreground"
                  )}
                />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      )}

      {activeTab === "campaigns" && canAccessCampaigns && (
        <CampaignsWorkspace
          onFilterByCampaign={onFilterByCampaign}
          totalLeadsCount={totalLeadsCount}
        />
      )}

      {activeTab === "broadcasts" && canAccessBroadcasts && (
        <BroadcastsWorkspace currentUser={currentUser} onShowToast={onShowToast} />
      )}
    </div>
  );
}

