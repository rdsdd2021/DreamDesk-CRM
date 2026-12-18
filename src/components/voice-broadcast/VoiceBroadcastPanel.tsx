"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { AlertCircle, Plus, RefreshCw } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { StatusDotBadge } from "@/components/ui/StatusDotBadge";
import { CampaignDetailView } from "./CampaignDetailView";
import { CampaignFormModal } from "./CampaignFormModal";
import { CampaignListSidebar } from "./CampaignListSidebar";
import { EnrollNumbersDialog } from "./EnrollNumbersDialog";
import { LiveTrunkMonitor } from "./LiveTrunkMonitor";
import { VoiceSettingsView } from "./VoiceSettingsView";
import {
  IvrItem,
  TrunkStatus,
  VbCampaign,
  VoiceBroadcastPanelProps,
  VoiceBroadcastSettings,
} from "./types";

const INITIAL_TRUNK_STATUS: TrunkStatus = {
  total_capacity: 15,
  active_channels: 0,
  available_channels: 15,
  running_campaigns_count: 0,
  slotsByCampaign: {},
};

export function VoiceBroadcastPanel({ currentUser, onShowToast }: VoiceBroadcastPanelProps) {
  void currentUser;

  const [activeSubTab, setActiveSubTab] = useState<"campaigns" | "settings">("campaigns");
  const [settings, setSettings] = useState<VoiceBroadcastSettings | null>(null);
  const [ivrs, setIvrs] = useState<IvrItem[]>([]);
  const [ivrsLoading, setIvrsLoading] = useState(false);
  const [trunkStatus, setTrunkStatus] = useState<TrunkStatus>(INITIAL_TRUNK_STATUS);
  const [campaigns, setCampaigns] = useState<VbCampaign[]>([]);
  const [selectedCampaignId, setSelectedCampaignId] = useState<string | null>(null);
  const [loadingInitial, setLoadingInitial] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [editingCampaign, setEditingCampaign] = useState<VbCampaign | null>(null);
  const [enrollOpen, setEnrollOpen] = useState(false);
  const [detailRefreshKey, setDetailRefreshKey] = useState(0);

  const selectedCampaign = useMemo(
    () => campaigns.find((c) => String(c.id) === String(selectedCampaignId)) || null,
    [campaigns, selectedCampaignId]
  );

  const fetchSettings = useCallback(async () => {
    try {
      const res = await fetch("/api/voice-broadcast/settings", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      if (data.settings) setSettings(data.settings);
    } catch {
      // ignore transient network errors
    }
  }, []);

  const fetchIvrs = useCallback(async () => {
    setIvrsLoading(true);
    try {
      const res = await fetch("/api/voice-broadcast/ivrs", { cache: "no-store" });
      const data = await res.json().catch(() => ({}));
      if (Array.isArray(data.ivrs)) {
        setIvrs(data.ivrs);
      } else if (!res.ok) {
        throw new Error(data.error || "Failed to load IVRs");
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to load IVRs";
      onShowToast?.(msg, "error");
    } finally {
      setIvrsLoading(false);
    }
  }, [onShowToast]);

  const fetchTrunkStatus = useCallback(async () => {
    try {
      const res = await fetch("/api/voice-broadcast/trunk-status", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      setTrunkStatus({
        total_capacity: data.total_capacity ?? 15,
        active_channels: data.active_channels ?? 0,
        available_channels: data.available_channels ?? 15,
        running_campaigns_count: data.running_campaigns_count ?? 0,
        slotsByCampaign: data.slotsByCampaign || {},
      });
    } catch {
      // ignore transient network errors
    }
  }, []);

  const fetchCampaigns = useCallback(async () => {
    try {
      const res = await fetch("/api/voice-broadcast/campaigns", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      const list: VbCampaign[] = data.campaigns || [];
      setCampaigns(list);
      setSelectedCampaignId((prev) => {
        if (prev && list.some((c) => String(c.id) === String(prev))) return prev;
        return list.length > 0 ? String(list[0].id) : null;
      });
    } catch {
      // ignore transient network errors
    }
  }, []);

  const loadAll = useCallback(async () => {
    setRefreshing(true);
    await Promise.all([fetchSettings(), fetchTrunkStatus(), fetchCampaigns()]);
    setDetailRefreshKey((k) => k + 1);
    setRefreshing(false);
    setLoadingInitial(false);
  }, [fetchSettings, fetchTrunkStatus, fetchCampaigns]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleRealtimeRefresh = useCallback(() => {
    fetchTrunkStatus();
    fetchCampaigns();
    setDetailRefreshKey((k) => k + 1);
  }, [fetchTrunkStatus, fetchCampaigns]);

  useEffect(() => {
    const onVbSync = () => {
      handleRealtimeRefresh();
    };
    window.addEventListener("dreamdesk-vb-sync", onVbSync);
    return () => window.removeEventListener("dreamdesk-vb-sync", onVbSync);
  }, [handleRealtimeRefresh]);

  const hasRunningCampaign = useMemo(
    () =>
      trunkStatus.running_campaigns_count > 0 ||
      trunkStatus.active_channels > 0 ||
      campaigns.some((c) => c.status === "running"),
    [trunkStatus, campaigns]
  );

  useEffect(() => {
    if (!hasRunningCampaign) return;
    const interval = setInterval(() => {
      if (document.visibilityState === "visible") {
        handleRealtimeRefresh();
      }
    }, 4000);
    return () => clearInterval(interval);
  }, [hasRunningCampaign, handleRealtimeRefresh]);

  const openSettingsTab = useCallback(() => {
    setActiveSubTab("settings");
    fetchIvrs();
  }, [fetchIvrs]);

  const openCreateModal = useCallback(() => {
    setEditingCampaign(null);
    setCreateOpen(true);
    fetchIvrs();
  }, [fetchIvrs]);

  const openEditModal = useCallback(
    (campaign: VbCampaign) => {
      setEditingCampaign(campaign);
      setCreateOpen(true);
      fetchIvrs();
    },
    [fetchIvrs]
  );

  const handleDeleteCampaign = useCallback(
    async (campaign: VbCampaign, e: React.MouseEvent) => {
      e.stopPropagation();
      if (campaign.status === "running") {
        onShowToast?.("Stop the running campaign before deleting it", "error");
        return;
      }
      setDeletingId(String(campaign.id));
      try {
        const res = await fetch(`/api/voice-broadcast/campaigns/${campaign.id}`, {
          method: "DELETE",
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || "Failed to delete campaign");

        if (String(selectedCampaignId) === String(campaign.id)) {
          setSelectedCampaignId(null);
        }
        await fetchCampaigns();
        onShowToast?.(`Deleted "${campaign.name}"`, "success");
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : "Failed to delete campaign";
        onShowToast?.(msg, "error");
      } finally {
        setDeletingId(null);
      }
    },
    [selectedCampaignId, fetchCampaigns, onShowToast]
  );

  const needsConfig = !settings?.is_enabled || !settings?.has_token;

  return (
    <div className="space-y-3">
      {/* Compact Sub-Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 min-h-11 sm:h-11 pb-2 border-b border-border">
        <div className="flex items-center gap-2 min-w-0 flex-wrap">
          <div className="inline-flex items-center rounded-md border border-border bg-muted/40 p-0.5">
            <button
              type="button"
              onClick={() => setActiveSubTab("campaigns")}
              className={`px-2.5 py-1 text-xs font-medium rounded-sm transition-colors cursor-pointer ${
                activeSubTab === "campaigns"
                  ? "bg-background text-foreground shadow-2xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              Campaigns
            </button>
            <button
              type="button"
              onClick={openSettingsTab}
              className={`px-2.5 py-1 text-xs font-medium rounded-sm transition-colors cursor-pointer ${
                activeSubTab === "settings"
                  ? "bg-background text-foreground shadow-2xs"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              Settings
            </button>
          </div>

          <StatusDotBadge
            tone={trunkStatus.active_channels > 0 ? "positive" : "neutral"}
            dotClassName={trunkStatus.active_channels > 0 ? "animate-pulse" : undefined}
            className="tabular-nums"
          >
            Trunk {trunkStatus.active_channels}/{trunkStatus.total_capacity} ch
          </StatusDotBadge>

          {trunkStatus.running_campaigns_count > 0 && (
            <Badge
              variant="outline"
              className="text-[11px] font-medium bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/20 tabular-nums"
            >
              {trunkStatus.running_campaigns_count} running
            </Badge>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <Button
            variant="outline"
            size="sm"
            onClick={loadAll}
            disabled={refreshing}
            className="h-7 px-2.5 text-xs gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? "animate-spin" : ""}`} />
            <span className="hidden sm:inline">Refresh</span>
          </Button>
          <Button
            size="sm"
            onClick={openCreateModal}
            className="h-7 px-2.5 text-xs gap-1.5 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>New Broadcast</span>
          </Button>
        </div>
      </div>

      {/* Configuration Warning Banner */}
      {!loadingInitial && needsConfig && activeSubTab !== "settings" && (
        <div className="flex items-center justify-between gap-3 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3.5 py-2 text-xs">
          <div className="flex items-center gap-2 text-amber-800 dark:text-amber-300">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>
              {!settings?.is_enabled
                ? "Voice Broadcasting is currently disabled."
                : "Smartflo credentials are not configured yet."}
            </span>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={openSettingsTab}
            className="h-7 text-xs shrink-0 bg-background cursor-pointer"
          >
            Open Settings
          </Button>
        </div>
      )}

      {activeSubTab === "settings" ? (
        <VoiceSettingsView
          settings={settings}
          ivrs={ivrs}
          ivrsLoading={ivrsLoading}
          onRefreshIvrs={fetchIvrs}
          onSettingsSaved={async (updated) => {
            setSettings(updated);
            await fetchTrunkStatus();
          }}
          onShowToast={onShowToast}
        />
      ) : (
        <div className="space-y-3">
          <LiveTrunkMonitor trunkStatus={trunkStatus} campaigns={campaigns} />

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <CampaignListSidebar
              campaigns={campaigns}
              selectedCampaignId={selectedCampaignId}
              loadingInitial={loadingInitial}
              deletingId={deletingId}
              onSelect={setSelectedCampaignId}
              onCreate={openCreateModal}
              onDelete={handleDeleteCampaign}
            />

            <CampaignDetailView
              campaign={selectedCampaign}
              onEdit={openEditModal}
              onOpenEnroll={() => setEnrollOpen(true)}
              onRefreshCampaigns={fetchCampaigns}
              onRefreshTrunk={fetchTrunkStatus}
              onShowToast={onShowToast}
              refreshKey={detailRefreshKey}
            />
          </div>
        </div>
      )}

      <CampaignFormModal
        open={createOpen}
        onOpenChange={setCreateOpen}
        editingCampaign={editingCampaign}
        ivrs={ivrs}
        ivrsLoading={ivrsLoading}
        settings={settings}
        trunkCapacity={trunkStatus.total_capacity || 15}
        onSaved={async (saved) => {
          await fetchCampaigns();
          if (!editingCampaign && saved?.id) {
            setSelectedCampaignId(String(saved.id));
          }
          setActiveSubTab("campaigns");
        }}
        onShowToast={onShowToast}
      />

      <EnrollNumbersDialog
        open={enrollOpen}
        onOpenChange={setEnrollOpen}
        campaign={selectedCampaign}
        onEnrolled={async () => {
          await fetchCampaigns();
          setDetailRefreshKey((k) => k + 1);
        }}
        onShowToast={onShowToast}
      />
    </div>
  );
}
