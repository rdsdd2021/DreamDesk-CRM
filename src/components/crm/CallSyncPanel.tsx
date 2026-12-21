"use client";

import React, { useCallback, useEffect, useState } from "react";
import { User } from "@/types/crm";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { StatusDotBadge, StatusDotTone } from "@/components/ui/StatusDotBadge";
import { CallSyncAutoRulesCard } from "@/components/crm/CallSyncAutoRulesCard";
import {
  PhoneCall,
  PhoneMissed,
  RefreshCw,
  Save,
  Loader2,
  UserPlus,
  Link2,
  CheckCircle2,
  Search,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  X,
  AlertTriangle,
  Smartphone,
  HardDrive,
  Cloud,
} from "lucide-react";

interface CallSyncPanelProps {
  users: User[];
  isAdmin: boolean;
  canManageTeam: boolean;
  onRefreshLeads?: () => void;
  onOpenLead?: (leadId: number) => void;
}

export function CallSyncPanel({
  users,
  isAdmin,
  canManageTeam,
  onRefreshLeads,
  onOpenLead,
}: CallSyncPanelProps) {
  const [open, setOpen] = useState(false);
  const [companyKey, setCompanyKey] = useState("");
  const [hasKey, setHasKey] = useState(false);
  const [isEnabled, setIsEnabled] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [lastSyncStatus, setLastSyncStatus] = useState<string | null>(null);

  const [callers, setCallers] = useState<any[]>([]);
  const [mobileDevices, setMobileDevices] = useState<any[]>([]);
  const [pendingDriveUploads, setPendingDriveUploads] = useState(0);
  const [storageMode, setStorageMode] = useState<"local" | "gdrive">("local");
  const [retentionDays, setRetentionDays] = useState("0");
  const [gdriveClientId, setGdriveClientId] = useState("");
  const [gdriveClientSecret, setGdriveClientSecret] = useState("");
  const [gdriveHasSecret, setGdriveHasSecret] = useState(false);
  const [gdriveConnected, setGdriveConnected] = useState(false);
  const [gdriveEmail, setGdriveEmail] = useState<string | null>(null);
  const [gdriveFolderName, setGdriveFolderName] = useState("DreamDesk Call Recordings");
  const [savingStorage, setSavingStorage] = useState(false);
  const [connectingDrive, setConnectingDrive] = useState(false);
  const [retryingDrive, setRetryingDrive] = useState(false);
  const [unmatched, setUnmatched] = useState<any[]>([]);
  const [unloggedCalls, setUnloggedCalls] = useState<any[]>([]);
  const [unverifiedDisps, setUnverifiedDisps] = useState<any[]>([]);
  const [mismatchedDisps, setMismatchedDisps] = useState<any[]>([]);
  const [missedInbound, setMissedInbound] = useState<any[]>([]);
  const [reconTab, setReconTab] = useState<"unmatched" | "unlogged" | "unverified" | "missed_inbound">("unmatched");
  const [loading, setLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [savingKey, setSavingKey] = useState(false);
  const [savingMap, setSavingMap] = useState(false);
  const [resolvingKey, setResolvingKey] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // Inline Re-link to Call picker state (for Unverified / Mismatched Dispositions)
  const [relinkDispId, setRelinkDispId] = useState<number | null>(null);
  const [relinkCalls, setRelinkCalls] = useState<any[]>([]);
  const [loadingRelinkCalls, setLoadingRelinkCalls] = useState(false);

  // Historical Backfill range
  const [backfillFrom, setBackfillFrom] = useState(() => {
    const d = new Date(Date.now() - 7 * 86400 * 1000);
    return d.toISOString().slice(0, 10);
  });
  const [backfillTo, setBackfillTo] = useState(() => new Date().toISOString().slice(0, 10));

  // Link-to-lead inline state
  const [loadingCallers, setLoadingCallers] = useState(false);
  const [showAuditTabs, setShowAuditTabs] = useState(false);
  const [showLegacyApi, setShowLegacyApi] = useState(false);
  const [linkingCallId, setLinkingCallId] = useState<number | null>(null);
  const [leadQuery, setLeadQuery] = useState("");
  const [leadResults, setLeadResults] = useState<any[]>([]);
  const [linkLabel, setLinkLabel] = useState("Guardian");
  const [searchingLeads, setSearchingLeads] = useState(false);

  const showNotice = (type: "success" | "error", text: string) => {
    setNotice({ type, text });
    setTimeout(() => setNotice((p) => (p?.text === text ? null : p)), 4000);
  };

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const promises: Promise<any>[] = [fetch("/api/callsync/reconciliation", { cache: "no-store" })];
      if (canManageTeam) {
        promises.push(fetch("/api/callsync/settings", { cache: "no-store" }));
        promises.push(fetch("/api/callsync/callers", { cache: "no-store" }));
        promises.push(fetch("/api/callsync/devices", { cache: "no-store" }));
      }
      if (isAdmin) {
        promises.push(fetch("/api/callsync/gdrive/auth", { cache: "no-store" }));
      }
      const [recRes, setRes, callersRes, devicesRes, gdriveRes] = await Promise.all(promises);
      if (recRes?.ok) {
        const rData = await recRes.json();
        setUnmatched(rData.unmatchedCalls || []);
        setUnloggedCalls(rData.unloggedCalls || []);
        setUnverifiedDisps(rData.unverifiedDispositions || []);
        setMismatchedDisps(rData.mismatchedDispositions || []);
        setMissedInbound(rData.missedInboundCalls || []);
      }
      if (setRes?.ok) {
        const sData = await setRes.json();
        if (sData?.settings) {
          setHasKey(Boolean(sData.settings.has_company_key));
          setIsEnabled(Boolean(sData.settings.is_enabled));
          setLastSyncedAt(sData.settings.last_synced_at || null);
          setLastSyncStatus(sData.settings.last_sync_status || null);
        }
      }
      if (callersRes?.ok) {
        const cData = await callersRes.json();
        if (Array.isArray(cData?.callers)) {
          setCallers(cData.callers);
        }
      }
      if (devicesRes?.ok) {
        const dData = await devicesRes.json();
        if (Array.isArray(dData?.devices)) {
          setMobileDevices(dData.devices);
        }
        setPendingDriveUploads(Number(dData?.pending_drive_uploads || 0));
      }
      if (gdriveRes?.ok) {
        const gData = await gdriveRes.json();
        const cfg = gData?.config;
        if (cfg) {
          setStorageMode(cfg.recording_storage_mode === "gdrive" ? "gdrive" : "local");
          setRetentionDays(String(cfg.recording_retention_days ?? 0));
          setGdriveClientId(cfg.gdrive_client_id || "");
          setGdriveHasSecret(Boolean(cfg.has_client_secret));
          setGdriveConnected(Boolean(cfg.gdrive_connected));
          setGdriveEmail(cfg.gdrive_account_email || null);
          setGdriveFolderName(cfg.gdrive_root_folder_name || "DreamDesk Call Recordings");
        }
      }
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, [canManageTeam, isAdmin]);

  useEffect(() => {
    loadData();
  }, [loadData, open]);

  const handleSaveStorageSettings = async () => {
    setSavingStorage(true);
    try {
      const res = await fetch("/api/callsync/gdrive/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "save",
          recording_storage_mode: storageMode,
          recording_retention_days: Number(retentionDays) || 0,
          gdrive_client_id: gdriveClientId.trim(),
          ...(gdriveClientSecret.trim() ? { gdrive_client_secret: gdriveClientSecret.trim() } : {}),
          gdrive_root_folder_name: gdriveFolderName.trim() || "DreamDesk Call Recordings",
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save recording storage settings");
      setGdriveClientSecret("");
      setGdriveHasSecret(Boolean(data.config?.has_client_secret));
      showNotice("success", "Recording storage settings saved.");
    } catch (err: any) {
      showNotice("error", err?.message || "Failed to save recording storage settings");
    } finally {
      setSavingStorage(false);
    }
  };

  const handleConnectGoogleDrive = async () => {
    setConnectingDrive(true);
    try {
      const res = await fetch("/api/callsync/gdrive/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "connect",
          recording_storage_mode: storageMode,
          recording_retention_days: Number(retentionDays) || 0,
          gdrive_client_id: gdriveClientId.trim(),
          ...(gdriveClientSecret.trim() ? { gdrive_client_secret: gdriveClientSecret.trim() } : {}),
          gdrive_root_folder_name: gdriveFolderName.trim() || "DreamDesk Call Recordings",
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.authUrl) throw new Error(data.error || "Could not start Google Drive OAuth");
      window.location.href = data.authUrl;
    } catch (err: any) {
      showNotice("error", err?.message || "Failed to connect Google Drive");
      setConnectingDrive(false);
    }
  };

  const handleDisconnectGoogleDrive = async () => {
    try {
      const res = await fetch("/api/callsync/gdrive/auth", { method: "DELETE" });
      if (!res.ok) throw new Error("Failed to disconnect Google Drive");
      setGdriveConnected(false);
      setGdriveEmail(null);
      showNotice("success", "Google Drive disconnected. Recordings will fall back to local storage.");
    } catch (err: any) {
      showNotice("error", err?.message || "Failed to disconnect Google Drive");
    }
  };

  const handleRetryDriveUploads = async () => {
    setRetryingDrive(true);
    try {
      const res = await fetch("/api/callsync/gdrive/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "retry_uploads" }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Retry failed");
      showNotice("success", `Uploaded ${data.uploaded} pending recording(s) to Google Drive (${data.failed} failed).`);
      await loadData();
    } catch (err: any) {
      showNotice("error", err?.message || "Retry failed");
    } finally {
      setRetryingDrive(false);
    }
  };

  const handleSaveAndTest = async () => {
    setSavingKey(true);
    try {
      const saveRes = await fetch("/api/callsync/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(companyKey.trim() ? { company_key: companyKey.trim() } : {}),
          is_enabled: isEnabled,
          sync_interval_seconds: 30,
        }),
      });
      const saveData = await saveRes.json();
      if (!saveRes.ok) throw new Error(saveData.error || "Failed to save settings");
      setCompanyKey("");
      setHasKey(Boolean(saveData.settings?.has_company_key));

      const testRes = await fetch("/api/callsync/settings", { method: "PUT" });
      const testData = await testRes.json();
      if (!testRes.ok || !testData.ok) throw new Error(testData.message || "Connection test failed");
      setCallers(testData.callers || []);
      showNotice("success", testData.message);
    } catch (err: any) {
      showNotice("error", err?.message || "Failed to connect to legacy Linkmy API");
    } finally {
      setSavingKey(false);
    }
  };

  const handleRefreshCallers = async () => {
    setLoadingCallers(true);
    try {
      const res = await fetch("/api/callsync/callers?refresh=1", { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to fetch CallSync callers");
      setCallers(data.callers || []);
      showNotice("success", `Loaded ${(data.callers || []).length} CallSync caller(s).`);
    } catch (err: any) {
      showNotice("error", err?.message || "Failed to load CallSync callers");
    } finally {
      setLoadingCallers(false);
    }
  };

  const handleSaveMappings = async () => {
    setSavingMap(true);
    try {
      const res = await fetch("/api/callsync/callers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mappings: callers.map((c) => ({
            caller_id: c.caller_id,
            caller_name: c.name,
            employee_id: c.employee_id,
            user_id: c.user_id || null,
          })),
        }),
      });
      if (!res.ok) throw new Error("Failed to save caller mappings");
      showNotice("success", "Caller mappings saved.");
    } catch (err: any) {
      showNotice("error", err?.message || "Save failed");
    } finally {
      setSavingMap(false);
    }
  };

  const handleSyncNow = async (customFrom?: string, customTo?: string) => {
    setSyncing(true);
    try {
      const res = await fetch("/api/callsync/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(customFrom && customTo ? { from: customFrom, to: customTo } : {}),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Sync failed");
      if (data.mode === "inbuilt_mobile") {
        showNotice("success", "Reconciled pending dispositions and relinked unmatched mobile calls.");
      } else {
        showNotice(
          "success",
          `Synced ${data.synced || 0} new call(s) (${data.matched || 0} matched, ${data.unmatched || 0} unmatched).`
        );
      }
      await loadData();
      onRefreshLeads?.();
    } catch (err: any) {
      showNotice("error", err?.message || "Sync failed");
    } finally {
      setSyncing(false);
    }
  };

  const searchLeadsForLink = async (q: string) => {
    setLeadQuery(q);
    if (q.trim().length < 2) {
      setLeadResults([]);
      return;
    }
    setSearchingLeads(true);
    try {
      const res = await fetch(`/api/leads?search=${encodeURIComponent(q.trim())}&limit=6&skipFacets=1`);
      if (res.ok) {
        const data = await res.json();
        setLeadResults(data.leads || []);
      }
    } finally {
      setSearchingLeads(false);
    }
  };

  const handleLinkToLead = async (callId: number, leadId: number) => {
    try {
      const res = await fetch("/api/callsync/unmatched", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ callId, leadId, label: linkLabel }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Link failed");
      showNotice("success", `Linked ${data.linkedCalls} call(s) & saved as ${linkLabel} number.`);
      setLinkingCallId(null);
      setLeadQuery("");
      setLeadResults([]);
      await loadData();
      onRefreshLeads?.();
    } catch (err: any) {
      showNotice("error", err?.message || "Failed to link call");
    }
  };

  const handleCreateLead = async (callId: number) => {
    try {
      const res = await fetch("/api/callsync/unmatched", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ callId, action: "create_lead" }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to create lead");
      showNotice("success", `Created Lead ${data.leadCode} (${data.linkedCalls} call(s) linked).`);
      await loadData();
      onRefreshLeads?.();
    } catch (err: any) {
      showNotice("error", err?.message || "Failed to create lead");
    }
  };

  const handleOpenLead = (leadId: number) => {
    if (!leadId) return;
    if (onOpenLead) {
      onOpenLead(leadId);
      return;
    }
    if (typeof window !== "undefined") {
      sessionStorage.setItem("dreamdesk_active_lead_id", String(leadId));
      window.location.href = "/";
    }
  };

  const handleResolve = async (
    key: string,
    payload: {
      action:
        | "mark_unlogged_rnr"
        | "dismiss_unlogged_call"
        | "confirm_other_phone"
        | "convert_to_rnr"
        | "relink_call";
      callLogId?: number;
      activityId?: number;
    },
    successMsg: string
  ) => {
    setResolvingKey(key);
    try {
      const res = await fetch("/api/callsync/reconcile/resolve", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to resolve item");
      showNotice("success", successMsg);
      if (payload.action === "relink_call") {
        setRelinkDispId(null);
        setRelinkCalls([]);
      }
      await loadData();
      onRefreshLeads?.();
    } catch (err: any) {
      showNotice("error", err?.message || "Action failed");
    } finally {
      setResolvingKey(null);
    }
  };

  const toggleRelinkPicker = async (dispId: number, leadId: number) => {
    if (relinkDispId === dispId) {
      setRelinkDispId(null);
      setRelinkCalls([]);
      return;
    }
    setRelinkDispId(dispId);
    setRelinkCalls([]);
    setLoadingRelinkCalls(true);
    try {
      const res = await fetch(`/api/leads/${leadId}/calls`, { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setRelinkCalls(data.calls || []);
      }
    } catch {
      // ignore
    } finally {
      setLoadingRelinkCalls(false);
    }
  };

  const getDispReasonMeta = (d: any): { label: string; tone: StatusDotTone } => {
    const flag = d.verification_flag || d.call_mismatch;
    if (flag === "mismatch_unanswered" || flag === "no_answer_connected_outcome") {
      return {
        label: "Call Not Answered",
        tone: "danger",
      };
    }
    if (flag === "mismatch_short_call") {
      return {
        label: "Short Call",
        tone: "warning",
      };
    }
    if (flag === "mismatch_connected_rnr" || flag === "answered_unreachable_outcome") {
      return {
        label: "Call Connected",
        tone: "warning",
      };
    }
    return {
      label: d.reason || "No Call in ±20m",
      tone: "danger",
    };
  };

  // Merge unverifiedDisps and mismatchedDisps, deduplicated by activity id
  const combinedUnverified = React.useMemo(() => {
    const map = new Map<number, any>();
    for (const d of mismatchedDisps) map.set(Number(d.id), d);
    for (const d of unverifiedDisps) {
      if (!map.has(Number(d.id))) map.set(Number(d.id), d);
    }
    return Array.from(map.values());
  }, [unverifiedDisps, mismatchedDisps]);

  const onlineDevicesCount = mobileDevices.filter((d) => d.is_online).length;
  const needsFixDevicesCount = mobileDevices.filter((d) => d.needs_fix).length;
  const totalActionable =
    unmatched.length + unloggedCalls.length + combinedUnverified.length + missedInbound.length;

  return (
    <div className="bg-card border border-border rounded-lg shadow-none overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full px-4 py-2.5 flex items-center justify-between gap-3 hover:bg-muted/30 transition-colors cursor-pointer"
      >
        <div className="flex items-center gap-2.5 flex-wrap">
          <div className="h-7 w-7 rounded-md bg-primary/10 border border-primary/20 text-primary flex items-center justify-center">
            <Smartphone className="w-3.5 h-3.5" />
          </div>
          <span className="text-xs sm:text-sm font-semibold text-foreground">
            Inbuilt CallSync (Mobile Devices, Recordings &amp; Reconciliation)
          </span>
          {canManageTeam && mobileDevices.length > 0 && (
            <StatusDotBadge tone={onlineDevicesCount > 0 ? "positive" : "neutral"} className="text-[10px]">
              {onlineDevicesCount}/{mobileDevices.length} Online
            </StatusDotBadge>
          )}
          {canManageTeam && storageMode === "gdrive" && gdriveConnected && (
            <StatusDotBadge tone="positive" className="text-[10px]">
              Drive Connected
            </StatusDotBadge>
          )}
          {needsFixDevicesCount > 0 && (
            <StatusDotBadge tone="warning" className="text-[10px]">
              {needsFixDevicesCount} Device Alert{needsFixDevicesCount === 1 ? "" : "s"}
            </StatusDotBadge>
          )}
          {totalActionable > 0 && (
            <StatusDotBadge tone="warning" className="text-[10px]">
              {totalActionable} Needs Review
            </StatusDotBadge>
          )}
        </div>
        {open ? <ChevronUp className="w-4 h-4 text-muted-foreground" /> : <ChevronDown className="w-4 h-4 text-muted-foreground" />}
      </button>

      {open && (
        <div className="p-4 border-t border-border/60 space-y-4 text-xs">
          {notice && (
            <div
              className={`rounded-lg border px-3 py-2 font-medium ${
                notice.type === "error"
                  ? "border-destructive/40 bg-destructive/10 text-destructive"
                  : "border-border/80 bg-muted/60 text-foreground"
              }`}
            >
              {notice.text}
            </div>
          )}

          {/* Inbuilt Mobile CallSync Devices, Storage & Rules */}
          {canManageTeam && (
            <div className="rounded-lg border border-border bg-muted/20 p-3 space-y-3">
              {/* Mobile App Sync Devices Health */}
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <Smartphone className="w-3.5 h-3.5 text-primary" />
                    <span className="font-semibold text-foreground">Connected Android Devices</span>
                    <Badge variant="outline" className="text-[10px] font-mono h-5 px-1.5">
                      {onlineDevicesCount}/{mobileDevices.length} online
                    </Badge>
                    {lastSyncedAt && (
                      <span className="text-[10px] text-muted-foreground">
                        Last sync {new Date(lastSyncedAt).toLocaleTimeString()}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {pendingDriveUploads > 0 && isAdmin && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={handleRetryDriveUploads}
                        disabled={retryingDrive}
                        className="h-7 text-[11px] gap-1"
                      >
                        <RefreshCw className={`w-3 h-3 ${retryingDrive ? "animate-spin" : ""}`} />
                        <span>Upload {pendingDriveUploads} staged to Drive</span>
                      </Button>
                    )}
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={syncing}
                      onClick={() => handleSyncNow()}
                      className="h-7 rounded-md border-border text-[11px] gap-1"
                    >
                      <RefreshCw className={`w-3 h-3 ${syncing ? "animate-spin" : ""}`} />
                      <span>{syncing ? "Reconciling..." : "Reconcile Now"}</span>
                    </Button>
                  </div>
                </div>
                {mobileDevices.length === 0 ? (
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground py-3 px-3 rounded-md border border-dashed border-border bg-background/60">
                    <span>
                      No DreamDesk Mobile Android devices have synced yet. Install the DreamDesk APK and finish the 6-step CallSync setup to stream Work-SIM call logs &amp; recordings directly to this CRM.
                    </span>
                    <a
                      href="/download"
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-primary text-primary-foreground font-semibold text-[11px] hover:opacity-90 shrink-0"
                    >
                      <ExternalLink className="w-3 h-3" />
                      Download APK
                    </a>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                    {mobileDevices.map((d) => (
                      <div
                        key={`${d.user_id}-${d.device_id}`}
                        className={`bg-background border rounded-lg p-2.5 space-y-1.5 ${
                          d.needs_fix ? "border-amber-500/40" : "border-border/60"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="font-semibold truncate">{d.user_name || d.user_email || d.user_id}</div>
                          <StatusDotBadge tone={d.is_online ? "positive" : "neutral"}>
                            {d.is_online ? "Online" : "Idle"}
                          </StatusDotBadge>
                        </div>
                        <div className="text-[10px] text-muted-foreground truncate">
                          {d.device_model || "Android"}
                          {d.android_version ? ` · A${d.android_version}` : ""}
                          {d.app_version ? ` · v${d.app_version}` : ""}
                          {d.work_sim_label ? ` · ${d.work_sim_label}` : ""}
                        </div>
                        <div className="flex flex-wrap gap-1 pt-0.5">
                          <Badge
                            variant="outline"
                            className={`text-[10px] h-4 px-1.5 ${
                              d.recording_folder_configured
                                ? "text-emerald-600 border-emerald-500/30"
                                : "text-amber-600 border-amber-500/30"
                            }`}
                          >
                            {d.recording_folder_configured ? "Rec Ready" : "No Rec Folder"}
                          </Badge>
                          <Badge
                            variant="outline"
                            className={`text-[10px] h-4 px-1.5 ${
                              d.battery_exempt
                                ? "text-emerald-600 border-emerald-500/30"
                                : "text-amber-600 border-amber-500/30"
                            }`}
                          >
                            {d.battery_exempt ? "Bat Exempt" : "Bat Restricted"}
                          </Badge>
                          {d.backfill_status === "syncing" || d.backfill_status === "scanning" ? (
                            <Badge variant="outline" className="text-[10px] h-4 px-1.5 text-primary border-primary/40">
                              History: {d.backfill_done || 0}/{d.backfill_total || "?"}
                            </Badge>
                          ) : d.backfill_oldest_at ? (
                            <Badge variant="outline" className="text-[10px] h-4 px-1.5 text-emerald-600 border-emerald-500/30">
                              Since {new Date(d.backfill_oldest_at).toLocaleDateString([], { day: "numeric", month: "short", year: "2-digit" })}
                            </Badge>
                          ) : null}
                          {(d.pending_calls_count > 0 || d.pending_recordings_count > 0) && (
                            <Badge variant="outline" className="text-[10px] h-4 px-1.5 text-amber-600 border-amber-500/40">
                              Q: {d.pending_calls_count}c / {d.pending_recordings_count}r
                            </Badge>
                          )}
                        </div>
                        {d.last_error && (
                          <div className="text-[10px] text-destructive truncate" title={d.last_error}>
                            {d.last_error}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Recording Storage & Google Drive Settings (Admin) */}
              {isAdmin && (
                <div className="space-y-2.5 pt-2 border-t border-border/50">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      {storageMode === "gdrive" ? (
                        <Cloud className="w-3.5 h-3.5 text-muted-foreground" />
                      ) : (
                        <HardDrive className="w-3.5 h-3.5 text-muted-foreground" />
                      )}
                      <span className="font-semibold text-foreground">
                        Recording Storage &amp; Google Drive
                      </span>
                      {gdriveConnected && (
                        <Badge variant="outline" className="text-[10px] h-5 px-1.5 text-emerald-600 border-emerald-500/40">
                          Connected{gdriveEmail ? `: ${gdriveEmail}` : ""}
                        </Badge>
                      )}
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={handleSaveStorageSettings}
                      disabled={savingStorage}
                      className="h-7 text-[11px] gap-1"
                    >
                      {savingStorage ? <Loader2 className="w-3 h-3 animate-spin" /> : <Save className="w-3 h-3" />}
                      <span>Save Storage</span>
                    </Button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <div className="space-y-1">
                      <label className="text-[11px] font-medium text-muted-foreground">Storage Mode</label>
                      <select
                        value={storageMode}
                        onChange={(e) => setStorageMode(e.target.value === "gdrive" ? "gdrive" : "local")}
                        className="h-8 w-full rounded-md border border-border bg-background px-2 text-xs"
                      >
                        <option value="local">Local Server Disk (/app/data)</option>
                        <option value="gdrive">Google Drive (Company Account)</option>
                      </select>
                    </div>
                    <div className="space-y-1">
                      <label className="text-[11px] font-medium text-muted-foreground">
                        Retention Days (0 = keep forever)
                      </label>
                      <Input
                        type="number"
                        min={0}
                        max={3650}
                        value={retentionDays}
                        onChange={(e) => setRetentionDays(e.target.value)}
                        className="h-8 rounded-md border-border text-xs"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[11px] font-medium text-muted-foreground">Drive Folder Name</label>
                      <Input
                        value={gdriveFolderName}
                        onChange={(e) => setGdriveFolderName(e.target.value)}
                        placeholder="DreamDesk Call Recordings"
                        className="h-8 rounded-md border-border text-xs"
                      />
                    </div>
                  </div>

                  {storageMode === "gdrive" && (
                    <div className="space-y-2 rounded-lg border border-border/60 bg-background p-2.5">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <div className="space-y-1">
                          <label className="text-[11px] font-medium text-muted-foreground">Google OAuth Client ID</label>
                          <Input
                            value={gdriveClientId}
                            onChange={(e) => setGdriveClientId(e.target.value)}
                            placeholder="xxxx.apps.googleusercontent.com"
                            className="h-8 rounded-md border-border text-xs font-mono"
                          />
                        </div>
                        <div className="space-y-1">
                          <label className="text-[11px] font-medium text-muted-foreground">Google OAuth Client Secret</label>
                          <Input
                            type="password"
                            value={gdriveClientSecret}
                            onChange={(e) => setGdriveClientSecret(e.target.value)}
                            placeholder={gdriveHasSecret ? "Leave blank to keep existing secret" : "Paste OAuth Client Secret"}
                            className="h-8 rounded-md border-border text-xs font-mono"
                          />
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <div className="text-[10px] text-muted-foreground font-mono break-all">
                          Redirect URI:{" "}
                          {typeof window !== "undefined"
                            ? `${window.location.origin}/api/callsync/gdrive/callback`
                            : "/api/callsync/gdrive/callback"}
                        </div>
                        <div className="flex items-center gap-1.5">
                          {gdriveConnected ? (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={handleDisconnectGoogleDrive}
                              className="h-7 text-[11px] text-rose-600"
                            >
                              Disconnect
                            </Button>
                          ) : null}
                          <Button
                            type="button"
                            size="sm"
                            disabled={connectingDrive}
                            onClick={handleConnectGoogleDrive}
                            className="h-7 text-[11px] gap-1"
                          >
                            {connectingDrive ? <Loader2 className="w-3 h-3 animate-spin" /> : <Cloud className="w-3 h-3" />}
                            <span>{gdriveConnected ? "Reconnect Drive" : "Connect Google Drive"}</span>
                          </Button>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}

              <CallSyncAutoRulesCard />

              {/* Optional Legacy Linkmy Cloud API (Collapsed by default) */}
              {isAdmin && (
                <div className="pt-2 border-t border-border/50">
                  <button
                    type="button"
                    onClick={() => setShowLegacyApi((v) => !v)}
                    className="w-full flex items-center justify-between gap-2 py-1.5 px-2 rounded-md hover:bg-muted/60 text-left cursor-pointer"
                  >
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-[11px] font-semibold text-muted-foreground">
                        Legacy Linkmy Cloud API (Optional Historical Import)
                      </span>
                      {hasKey && isEnabled && (
                        <Badge variant="outline" className="text-[10px] h-4 px-1.5 text-emerald-600 border-emerald-500/30">
                          Active
                        </Badge>
                      )}
                      {hasKey && !isEnabled && (
                        <Badge variant="outline" className="text-[10px] h-4 px-1.5">
                          Key Saved
                        </Badge>
                      )}
                    </div>
                    {showLegacyApi ? (
                      <ChevronUp className="w-3.5 h-3.5 text-muted-foreground" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5 text-muted-foreground" />
                    )}
                  </button>

                  {showLegacyApi && (
                    <div className="mt-2 rounded-lg border border-border/70 bg-background p-3 space-y-3">
                      <div className="text-[11px] text-muted-foreground">
                        DreamDesk now uses inbuilt Android CallSync above. Keep this optional section only if you need to pull historical records from an existing Linkmy account.
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 items-end">
                        <div className="space-y-1 sm:col-span-2">
                          <label className="text-[11px] font-medium text-muted-foreground">
                            Linkmy Report Key (X-Company-Key)
                          </label>
                          <Input
                            type="password"
                            value={companyKey}
                            onChange={(e) => setCompanyKey(e.target.value)}
                            placeholder={hasKey ? "Leave blank to keep existing key" : "Paste X-Company-Key (optional)"}
                            className="h-8 rounded-md border-border text-xs font-mono"
                          />
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <label className="flex items-center gap-1.5 text-[11px] font-medium cursor-pointer">
                            <input
                              type="checkbox"
                              checked={isEnabled}
                              onChange={async (e) => {
                                const nextVal = e.target.checked;
                                setIsEnabled(nextVal);
                                try {
                                  const res = await fetch("/api/callsync/settings", {
                                    method: "POST",
                                    headers: { "Content-Type": "application/json" },
                                    body: JSON.stringify({
                                      is_enabled: nextVal,
                                      sync_interval_seconds: 30,
                                    }),
                                  });
                                  if (!res.ok) {
                                    const d = await res.json().catch(() => ({}));
                                    throw new Error(d.error || "Failed to save Auto-sync setting");
                                  }
                                  showNotice("success", `Legacy Auto-sync (30s) ${nextVal ? "enabled" : "disabled"}.`);
                                } catch (err: any) {
                                  setIsEnabled(!nextVal);
                                  showNotice("error", err?.message || "Failed to update Auto-sync");
                                }
                              }}
                            />
                            Auto-sync (30s)
                          </label>
                          <Button
                            type="button"
                            size="sm"
                            disabled={savingKey}
                            onClick={handleSaveAndTest}
                            className="h-8 rounded-md text-xs gap-1"
                          >
                            {savingKey ? <Loader2 className="w-3 h-3 animate-spin" /> : <CheckCircle2 className="w-3 h-3" />}
                            <span>Save &amp; Test</span>
                          </Button>
                        </div>
                      </div>

                      {hasKey && (
                        <>
                          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-border/50">
                            <span className="text-[11px] font-medium text-muted-foreground">Historical Backfill:</span>
                            {[7, 30, 90].map((days) => (
                              <Button
                                key={days}
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={syncing}
                                onClick={() => {
                                  const to = new Date().toISOString().slice(0, 10);
                                  const from = new Date(Date.now() - days * 86400 * 1000).toISOString().slice(0, 10);
                                  setBackfillFrom(from);
                                  setBackfillTo(to);
                                  handleSyncNow(from, to);
                                }}
                                className="h-7 rounded-md border-border text-[11px] px-2"
                              >
                                Last {days}d
                              </Button>
                            ))}
                            <div className="flex items-center gap-1.5 ml-auto">
                              <Input
                                type="date"
                                value={backfillFrom}
                                onChange={(e) => setBackfillFrom(e.target.value)}
                                className="h-7 rounded-md border-border text-[11px] w-32"
                              />
                              <span className="text-[11px] text-muted-foreground">→</span>
                              <Input
                                type="date"
                                value={backfillTo}
                                onChange={(e) => setBackfillTo(e.target.value)}
                                className="h-7 rounded-md border-border text-[11px] w-32"
                              />
                              <Button
                                type="button"
                                size="sm"
                                variant="secondary"
                                disabled={syncing}
                                onClick={() => handleSyncNow(backfillFrom, backfillTo)}
                                className="h-7 rounded-md text-[11px]"
                              >
                                Sync Range
                              </Button>
                            </div>
                          </div>

                          <div className="space-y-2 pt-2 border-t border-border/50">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-2">
                                <span className="font-semibold text-foreground">
                                  Legacy User Mapping (Caller → CRM User)
                                </span>
                                {callers.length > 0 && (
                                  <Badge variant="outline" className="text-[10px] font-mono h-5 px-1.5">
                                    {callers.filter((c) => c.user_id).length}/{callers.length} mapped
                                  </Badge>
                                )}
                              </div>
                              <div className="flex items-center gap-1.5">
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  onClick={handleRefreshCallers}
                                  disabled={loadingCallers}
                                  className="h-7 text-[11px] gap-1"
                                >
                                  <RefreshCw className={`w-3 h-3 ${loadingCallers ? "animate-spin" : ""}`} />
                                  <span>Fetch Callers</span>
                                </Button>
                                {callers.length > 0 && (
                                  <Button
                                    type="button"
                                    size="sm"
                                    onClick={handleSaveMappings}
                                    disabled={savingMap}
                                    className="h-7 text-[11px] gap-1"
                                  >
                                    <Save className="w-3 h-3" />
                                    <span>{savingMap ? "Saving..." : "Save Mappings"}</span>
                                  </Button>
                                )}
                              </div>
                            </div>
                            {callers.length === 0 ? (
                              <div className="text-[11px] text-muted-foreground py-2 px-3 rounded-md border border-dashed border-border">
                                Click &quot;Fetch Callers&quot; above to load legacy users.
                              </div>
                            ) : (
                              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                                {callers.map((c) => (
                                  <div
                                    key={c.caller_id}
                                    className="flex items-center justify-between gap-2 bg-muted/20 border border-border/60 rounded-lg p-2"
                                  >
                                    <div className="min-w-0">
                                      <div className="font-semibold truncate">{c.name}</div>
                                      <div className="text-[10px] text-muted-foreground">
                                        ID #{c.caller_id} {c.employee_id ? `· ${c.employee_id}` : ""} {c.is_online ? "· Online" : ""}
                                      </div>
                                    </div>
                                    <select
                                      value={c.user_id || ""}
                                      onChange={(e) =>
                                        setCallers((prev) =>
                                          prev.map((x) => (x.caller_id === c.caller_id ? { ...x, user_id: e.target.value || null } : x))
                                        )
                                      }
                                      aria-label={`Map ${c.name} to CRM user`}
                                      className="h-7 rounded-md border border-border bg-background px-2 text-[11px] max-w-[150px]"
                                    >
                                      <option value="">Unmapped</option>
                                      {users.map((u) => (
                                        <option key={u.id} value={u.id}>
                                          {u.name}
                                        </option>
                                      ))}
                                    </select>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        </>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Call Log Linking & Optional Audit Checks */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setReconTab("unmatched")}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                    reconTab === "unmatched"
                      ? "bg-primary text-primary-foreground"
                      : "bg-muted text-muted-foreground hover:text-foreground"
                  }`}
                >
                  Unmatched Call Logs ({unmatched.length})
                </button>
                {showAuditTabs &&
                  [
                    { id: "unlogged", label: `Unlogged Calls (${unloggedCalls.length})` },
                    { id: "unverified", label: `Unverified / Mismatched (${combinedUnverified.length})` },
                    { id: "missed_inbound", label: `Missed Inbound (${missedInbound.length})` },
                  ].map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setReconTab(t.id as any)}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                        reconTab === t.id
                          ? "bg-primary text-primary-foreground"
                          : "bg-muted text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setShowAuditTabs((prev) => {
                      if (prev) setReconTab("unmatched");
                      return !prev;
                    });
                  }}
                  className="px-2 py-1 rounded-md text-[11px] text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
                >
                  {showAuditTabs ? "Hide Audit Tabs" : `Audit Checks (${unloggedCalls.length + combinedUnverified.length + missedInbound.length})`}
                </button>
                <Button type="button" size="sm" variant="ghost" onClick={loadData} disabled={loading} className="h-7 text-[11px] gap-1">
                  <RefreshCw className={`w-3 h-3 ${loading ? "animate-spin" : ""}`} />
                  <span>Refresh</span>
                </Button>
              </div>
            </div>

            {reconTab === "unlogged" && (
              unloggedCalls.length === 0 ? (
                <div className="text-[11px] text-muted-foreground py-3 text-center border border-dashed border-border/70 rounded-lg">
                  All synced calls have matching dispositions within ±20 minutes.
                </div>
              ) : (
                <div className="space-y-1.5 max-h-72 overflow-y-auto pr-1">
                  {unloggedCalls.map((c) => {
                    const busyRnr = resolvingKey === `unlogged_rnr_${c.id}`;
                    const busyDismiss = resolvingKey === `unlogged_dismiss_${c.id}`;
                    const busyAny = busyRnr || busyDismiss;
                    return (
                      <div key={c.id} className="rounded-lg border border-border bg-muted/20 px-3 py-2 flex flex-wrap items-center justify-between gap-2">
                        <div className="space-y-0.5">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-bold text-foreground">{c.lead_code} · {c.lead_name || "Unnamed"}</span>
                            <Badge variant="outline" className="text-[10px] capitalize">{c.call_type}</Badge>
                            <Badge variant="outline" className="text-[10px] font-mono">{c.duration_sec}s</Badge>
                            {c.matched_label && <Badge variant="secondary" className="text-[10px]">{c.matched_label}</Badge>}
                          </div>
                          <div className="text-[10px] text-muted-foreground">
                            {c.contact_number} · Caller: {c.mapped_user_name || c.caller_name} · {c.call_time_ist}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={busyAny}
                            onClick={() =>
                              handleResolve(
                                `unlogged_rnr_${c.id}`,
                                { action: "mark_unlogged_rnr", callLogId: c.id },
                                `Marked call on ${c.lead_code} as RNR.`
                              )
                            }
                            className="h-7 text-[11px] gap-1"
                          >
                            {busyRnr ? <Loader2 className="w-3 h-3 animate-spin" /> : <PhoneMissed className="w-3 h-3" />}
                            <span>Mark as RNR</span>
                          </Button>
                          {c.lead_id && (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => handleOpenLead(Number(c.lead_id))}
                              className="h-7 text-[11px] gap-1"
                            >
                              <ExternalLink className="w-3 h-3" />
                              <span>Open Lead</span>
                            </Button>
                          )}
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            disabled={busyAny}
                            onClick={() =>
                              handleResolve(
                                `unlogged_dismiss_${c.id}`,
                                { action: "dismiss_unlogged_call", callLogId: c.id },
                                `Dismissed unlogged call on ${c.lead_code}.`
                              )
                            }
                            className="h-7 text-[11px] gap-1 text-muted-foreground hover:text-foreground"
                          >
                            {busyDismiss ? <Loader2 className="w-3 h-3 animate-spin" /> : <X className="w-3 h-3" />}
                            <span>Dismiss</span>
                          </Button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )
            )}

            {reconTab === "unverified" && (
              combinedUnverified.length === 0 ? (
                <div className="text-[11px] text-muted-foreground py-3 text-center border border-dashed border-border/70 rounded-lg">
                  No unverified or mismatched dispositions right now.
                </div>
              ) : (
                <div className="space-y-1.5 max-h-80 overflow-y-auto pr-1">
                  {combinedUnverified.map((d) => {
                    const reasonMeta = getDispReasonMeta(d);
                    const busyValid = resolvingKey === `disp_valid_${d.id}`;
                    const busyRnr = resolvingKey === `disp_rnr_${d.id}`;
                    const busyRelink = resolvingKey?.startsWith(`disp_relink_${d.id}_`);
                    const busyAny = busyValid || busyRnr || Boolean(busyRelink);
                    const isPickerOpen = relinkDispId === d.id;

                    return (
                      <div key={d.id} className="rounded-lg border border-border bg-muted/20 px-3 py-2 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="space-y-0.5">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="font-bold text-foreground">{d.lead_code} · {d.lead_name || "Unnamed"}</span>
                              {d.new_value && <Badge variant="outline" className="text-[10px]">{d.new_value}</Badge>}
                              <StatusDotBadge tone={reasonMeta.tone} className="text-[10px]">
                                {reasonMeta.label}
                              </StatusDotBadge>
                            </div>
                            <div className="text-[10px] text-muted-foreground">
                              Logged by {d.performed_by_name} · {new Date(d.created_at).toLocaleString()}
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 flex-wrap">
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={busyAny}
                              onClick={() =>
                                handleResolve(
                                  `disp_valid_${d.id}`,
                                  { action: "confirm_other_phone", activityId: d.id },
                                  `Confirmed ${d.lead_code} disposition as valid.`
                                )
                              }
                              className="h-7 text-[11px] gap-1"
                            >
                              {busyValid ? <Loader2 className="w-3 h-3 animate-spin" /> : <CheckCircle2 className="w-3 h-3" />}
                              <span>Confirm Valid</span>
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={busyAny}
                              onClick={() =>
                                handleResolve(
                                  `disp_rnr_${d.id}`,
                                  { action: "convert_to_rnr", activityId: d.id },
                                  `Converted ${d.lead_code} disposition to RNR.`
                                )
                              }
                              className="h-7 text-[11px] gap-1"
                            >
                              {busyRnr ? <Loader2 className="w-3 h-3 animate-spin" /> : <PhoneMissed className="w-3 h-3" />}
                              <span>Mark as RNR</span>
                            </Button>
                            {d.lead_id && (
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={busyAny}
                                onClick={() => toggleRelinkPicker(d.id, Number(d.lead_id))}
                                className="h-7 text-[11px] gap-1"
                              >
                                <Link2 className="w-3 h-3" />
                                <span>Re-link to Call</span>
                              </Button>
                            )}
                            {d.lead_id && (
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                onClick={() => handleOpenLead(Number(d.lead_id))}
                                className="h-7 text-[11px] gap-1 px-2"
                                title="Open Lead"
                              >
                                <ExternalLink className="w-3 h-3" />
                              </Button>
                            )}
                          </div>
                        </div>

                        {isPickerOpen && (
                          <div className="rounded-md bg-background/90 border border-border/70 p-2 space-y-1.5">
                            <div className="flex items-center justify-between text-[10px] font-semibold text-muted-foreground">
                              <span>Select a synced call on {d.lead_code} to re-link:</span>
                              <button
                                type="button"
                                onClick={() => setRelinkDispId(null)}
                                className="hover:text-foreground cursor-pointer"
                              >
                                Close
                              </button>
                            </div>
                            {loadingRelinkCalls ? (
                              <div className="text-[10px] text-muted-foreground flex items-center gap-1 py-1">
                                <Loader2 className="w-3 h-3 animate-spin" />
                                <span>Loading recent calls...</span>
                              </div>
                            ) : relinkCalls.length === 0 ? (
                              <div className="text-[10px] text-muted-foreground py-1">
                                No recent synced calls found for this lead.
                              </div>
                            ) : (
                              <div className="space-y-1 max-h-40 overflow-y-auto">
                                {relinkCalls.map((call) => {
                                  const key = `disp_relink_${d.id}_${call.id}`;
                                  return (
                                    <div
                                      key={call.id}
                                      className="flex items-center justify-between gap-2 rounded border border-border/60 bg-muted/20 px-2 py-1 text-[11px]"
                                    >
                                      <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                                        <Badge variant="outline" className="text-[10px] capitalize">{call.call_type}</Badge>
                                        <span className="font-mono font-semibold">{call.duration_sec}s</span>
                                        <span className="text-muted-foreground truncate">
                                          {call.caller_name} · {call.call_time_ist || new Date(call.call_timestamp).toLocaleString()}
                                        </span>
                                      </div>
                                      <Button
                                        type="button"
                                        size="sm"
                                        disabled={resolvingKey === key}
                                        onClick={() =>
                                          handleResolve(
                                            key,
                                            { action: "relink_call", activityId: d.id, callLogId: call.id },
                                            `Re-linked ${d.lead_code} disposition to ${call.duration_sec}s call.`
                                          )
                                        }
                                        className="h-6 text-[10px] px-2 shrink-0"
                                      >
                                        {resolvingKey === key ? <Loader2 className="w-3 h-3 animate-spin" /> : "Link"}
                                      </Button>
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )
            )}

            {reconTab === "missed_inbound" && (
              missedInbound.length === 0 ? (
                <div className="text-[11px] text-muted-foreground py-3 text-center border border-dashed border-border/70 rounded-lg">
                  No missed inbound calls needing follow-up.
                </div>
              ) : (
                <div className="space-y-1.5 max-h-72 overflow-y-auto pr-1">
                  {missedInbound.map((c) => {
                    const busyRnr = resolvingKey === `missed_rnr_${c.id}`;
                    const busyDismiss = resolvingKey === `missed_dismiss_${c.id}`;
                    const busyAny = busyRnr || busyDismiss;
                    return (
                      <div key={c.id} className="rounded-lg border border-border bg-muted/20 px-3 py-2 flex flex-wrap items-center justify-between gap-2">
                        <div className="space-y-0.5">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-bold text-foreground">
                              {c.lead_code ? `${c.lead_code} · ${c.lead_name || "Unnamed"}` : c.contact_number}
                            </span>
                            <StatusDotBadge tone="warning" className="text-[10px] capitalize">
                              {c.call_type || "Inbound Missed"}
                            </StatusDotBadge>
                            <Badge variant="outline" className="text-[10px] font-mono">{c.duration_sec}s</Badge>
                            {c.ring_sec !== null && c.ring_sec !== undefined && (
                              <Badge variant="outline" className="text-[10px]">Ring {c.ring_sec}s</Badge>
                            )}
                          </div>
                          <div className="text-[10px] text-muted-foreground">
                            {c.contact_number} · Caller: {c.mapped_user_name || c.caller_name || `#${c.caller_id}`} · {c.call_time_ist}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 flex-wrap">
                          {c.lead_id && (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              disabled={busyAny}
                              onClick={() =>
                                handleResolve(
                                  `missed_rnr_${c.id}`,
                                  { action: "mark_unlogged_rnr", callLogId: c.id },
                                  `Marked missed inbound call on ${c.lead_code} as RNR.`
                                )
                              }
                              className="h-7 text-[11px] gap-1"
                            >
                              {busyRnr ? <Loader2 className="w-3 h-3 animate-spin" /> : <PhoneMissed className="w-3 h-3" />}
                              <span>Mark as RNR</span>
                            </Button>
                          )}
                          {c.lead_id && (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => handleOpenLead(Number(c.lead_id))}
                              className="h-7 text-[11px] gap-1"
                            >
                              <ExternalLink className="w-3 h-3" />
                              <span>Open Lead</span>
                            </Button>
                          )}
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            disabled={busyAny}
                            onClick={() =>
                              handleResolve(
                                `missed_dismiss_${c.id}`,
                                { action: "dismiss_unlogged_call", callLogId: c.id },
                                "Dismissed missed inbound call."
                              )
                            }
                            className="h-7 text-[11px] gap-1 text-muted-foreground hover:text-foreground"
                          >
                            {busyDismiss ? <Loader2 className="w-3 h-3 animate-spin" /> : <X className="w-3 h-3" />}
                            <span>Dismiss</span>
                          </Button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )
            )}

            {reconTab === "unmatched" && (unmatched.length === 0 ? (
              <div className="text-[11px] text-muted-foreground py-3 text-center border border-dashed border-border/70 rounded-lg">
                No unmatched calls right now.
              </div>
            ) : (
              <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                {unmatched.map((c) => (
                  <div key={c.id} className="rounded-lg border border-border/70 bg-background p-2.5 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="space-y-0.5">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-mono font-bold text-foreground">{c.contact_number}</span>
                          <Badge variant="outline" className="text-[10px] capitalize">
                            {c.call_type}
                          </Badge>
                          <Badge variant="outline" className="text-[10px]">
                            {c.duration_sec}s
                          </Badge>
                          {c.ring_sec !== null && c.ring_sec !== undefined && (
                            <Badge variant="outline" className="text-[10px]">
                              Ring {c.ring_sec}s
                            </Badge>
                          )}
                        </div>
                        <div className="text-[10px] text-muted-foreground">
                          Caller: {c.mapped_user_name || c.caller_name || `#${c.caller_id}`} · {c.call_time_ist}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => setLinkingCallId(linkingCallId === c.id ? null : c.id)}
                          className="h-7 text-[11px] gap-1"
                        >
                          <Link2 className="w-3 h-3" />
                          <span>Link to Lead</span>
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => handleCreateLead(c.id)}
                          className="h-7 text-[11px] gap-1"
                        >
                          <UserPlus className="w-3 h-3" />
                          <span>Create Lead</span>
                        </Button>
                      </div>
                    </div>

                    {linkingCallId === c.id && (
                      <div className="rounded-md bg-muted/30 border border-border/60 p-2 space-y-2">
                        <div className="flex gap-2">
                          <div className="relative flex-1">
                            <Search className="w-3 h-3 absolute left-2 top-2 text-muted-foreground" />
                            <Input
                              value={leadQuery}
                              onChange={(e) => searchLeadsForLink(e.target.value)}
                              placeholder="Search lead by name, code, or phone..."
                              className="h-7 pl-6 text-[11px]"
                            />
                          </div>
                          <select
                            value={linkLabel}
                            onChange={(e) => setLinkLabel(e.target.value)}
                            className="h-7 rounded-md border border-border bg-background px-2 text-[11px]"
                          >
                            <option value="Guardian">Guardian</option>
                            <option value="Father">Father</option>
                            <option value="Mother">Mother</option>
                            <option value="Alternate">Alternate</option>
                          </select>
                        </div>
                        {searchingLeads && <div className="text-[10px] text-muted-foreground">Searching...</div>}
                        {leadResults.length > 0 && (
                          <div className="space-y-1">
                            {leadResults.map((l) => (
                              <div
                                key={l.id}
                                className="flex items-center justify-between gap-2 bg-background border border-border/50 rounded px-2 py-1 text-[11px]"
                              >
                                <span className="truncate">
                                  <strong>{l.lead_code}</strong> · {l.name || "Unnamed"} ({l.phone})
                                </span>
                                <Button
                                  type="button"
                                  size="sm"
                                  onClick={() => handleLinkToLead(c.id, l.id)}
                                  className="h-6 text-[10px] px-2"
                                >
                                  Save as {linkLabel}
                                </Button>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
