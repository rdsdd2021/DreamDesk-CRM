"use client";

import { appToast } from "@/components/ui/FeedbackProvider";
import React, { useState, useEffect } from "react";
import { Lead, SchemaMeta, User, Disposition } from "@/types/crm";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import { StatusDotBadge } from "@/components/ui/StatusDotBadge";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { formatPhoneDisplay } from "@/lib/utils/phoneNormalizer";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  ArrowUpDown,
  MoreHorizontal,
  Eye,
  UserCheck,
  Phone,
  Mail,
  School,
  Sparkles,
  ChevronDown,
  PhoneCall,
  PhoneIncoming,
  PhoneOutgoing,
  MessageSquare,
  Clock,
  LayoutGrid,
  Table as TableIcon,
  Loader2,
  RotateCw,
  Smartphone,
  AlertTriangle,
  Calendar,
} from "lucide-react";
import { ApiClient } from "@/lib/api/apiClient";

function InlineScoreCell({
  initialScore,
  onSave,
}: {
  initialScore: number;
  onSave: (val: number) => void;
}) {
  const [isEditing, setIsEditing] = React.useState(false);
  const [scoreVal, setScoreVal] = React.useState(String(initialScore));

  React.useEffect(() => {
    setScoreVal(String(initialScore));
  }, [initialScore]);

  const handleCommit = () => {
    setIsEditing(false);
    const parsed = parseInt(scoreVal, 10);
    if (!isNaN(parsed) && parsed !== initialScore) {
      onSave(parsed);
    } else {
      setScoreVal(String(initialScore));
    }
  };

  if (isEditing) {
    return (
      <input
        type="number"
        value={scoreVal}
        autoFocus
        onChange={(e) => setScoreVal(e.target.value)}
        onBlur={handleCommit}
        onKeyDown={(e) => {
          if (e.key === "Enter") handleCommit();
          if (e.key === "Escape") {
            setScoreVal(String(initialScore));
            setIsEditing(false);
          }
        }}
        className="w-14 h-6 px-1 text-xs font-mono font-bold rounded bg-background border border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-ring animate-in fade-in zoom-in-95 duration-100"
      />
    );
  }

  const scoreNum = initialScore || 0;
  const colorClass =
    scoreNum >= 25
      ? "text-foreground bg-muted/60 border-border/80"
      : "text-muted-foreground bg-muted/40 border-border/60";

  return (
    <button
      type="button"
      onClick={() => setIsEditing(true)}
      title="Click to edit score"
      className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-mono font-bold border transition-[color,background-color,border-color,opacity,transform] duration-150 ease-out hover:scale-105 cursor-pointer ${colorClass}`}
    >
      <span>{scoreNum}</span>
    </button>
  );
}

interface LeadsTableProps {
  leads: Lead[];
  schemaMeta: SchemaMeta[];
  visibleColumns: string[];
  selectedLeadIds: number[];
  onToggleLeadSelection: (id: number) => void;
  onToggleSelectAllPage: () => void;
  isAllPageSelected: boolean;
  totalFilteredCount: number;
  isAllFilteredSelected: boolean;
  onSelectAllFiltered: () => void;
  onClearSelection: () => void;
  onViewLeadDetails: (lead: Lead) => void;
  onQuickAssignLead: (lead: Lead) => void;
  sortBy?: string;
  sortOrder?: "asc" | "desc";
  onSortChange: (column: string) => void;
  users: User[];
  loading: boolean;
  dispositions?: Disposition[];
  stageOptions?: string[];
  onQuickDispositionChange?: (
    leadId: number,
    dispositionId: string,
    extra?: {
      call_outcome?: string;
      callback_at?: string;
      notes?: string;
      sub_disposition_id?: string;
      call_source?: "callsync" | "other_phone";
      call_log_id?: number;
      other_phone_call_id?: number;
    }
  ) => void | Promise<void>;
  density?: "compact" | "comfortable";
  activeLeadId?: number | null;
  onInlineUpdate?: (leadId: number, field: string, value: any) => void;
  isTelecaller?: boolean;
}

const COL_WIDTHS_STORAGE_KEY = "dreamdesk_leads_col_widths";
const DEFAULT_COL_WIDTHS: Record<string, number> = {
  lead_code: 112,
  name: 210,
  phone: 165,
  status: 130,
  disposition: 170,
  campaign: 150,
  assigned_to: 165,
  action: 72,
};

export function LeadsTable({
  leads,
  schemaMeta,
  visibleColumns,
  selectedLeadIds,
  onToggleLeadSelection,
  onToggleSelectAllPage,
  isAllPageSelected,
  totalFilteredCount,
  isAllFilteredSelected,
  onSelectAllFiltered,
  onClearSelection,
  onViewLeadDetails,
  onQuickAssignLead,
  sortBy,
  sortOrder,
  onSortChange,
  users,
  loading,
  dispositions = [],
  stageOptions = ["New"],
  onQuickDispositionChange,
  density = "comfortable",
  activeLeadId = null,
  onInlineUpdate,
  isTelecaller = false,
}: LeadsTableProps) {

  const [dialingLeadId, setDialingLeadId] = useState<number | null>(null);

  // Resizable Table Column Widths (persisted in localStorage)
  const [columnWidths, setColumnWidths] = useState<Record<string, number>>({});
  const [resizingCol, setResizingCol] = useState<string | null>(null);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(COL_WIDTHS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object") setColumnWidths(parsed);
      }
    } catch {
      // ignore
    }
  }, []);

  const persistColumnWidths = (next: Record<string, number>) => {
    setColumnWidths(next);
    try {
      if (Object.keys(next).length === 0) {
        localStorage.removeItem(COL_WIDTHS_STORAGE_KEY);
      } else {
        localStorage.setItem(COL_WIDTHS_STORAGE_KEY, JSON.stringify(next));
      }
    } catch {
      // ignore
    }
  };

  const startResize = (colKey: string, e: React.MouseEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    const th = e.currentTarget.parentElement;
    const tr = th?.parentElement;
    const startWidth = th ? th.getBoundingClientRect().width : (columnWidths[colKey] || DEFAULT_COL_WIDTHS[colKey] || 150);
    const startX = e.clientX;
    setResizingCol(colKey);
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";

    // Snapshot current rendered widths of all visible columns so neighboring columns stay locked
    let latestWidths: Record<string, number> = { ...columnWidths };
    if (tr) {
      Array.from(tr.children).forEach((cell) => {
        const key = (cell as HTMLElement).dataset?.colKey;
        if (key && latestWidths[key] === undefined) {
          latestWidths[key] = Math.round(cell.getBoundingClientRect().width);
        }
      });
    }

    const handleMouseMove = (moveEvent: MouseEvent) => {
      const delta = moveEvent.clientX - startX;
      const nextWidth = Math.round(Math.max(48, Math.min(900, startWidth + delta)));
      latestWidths = { ...latestWidths, [colKey]: nextWidth };
      setColumnWidths(latestWidths);
    };

    const handleMouseUp = () => {
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("mouseup", handleMouseUp);
      setResizingCol(null);
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
      persistColumnWidths(latestWidths);
    };

    window.addEventListener("mousemove", handleMouseMove);
    window.addEventListener("mouseup", handleMouseUp);
  };

  const resetSingleColumnWidth = (colKey: string, e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const next = { ...columnWidths };
    delete next[colKey];
    persistColumnWidths(next);
  };

  const getColStyle = (colKey: string): React.CSSProperties => {
    const width = columnWidths[colKey] ?? DEFAULT_COL_WIDTHS[colKey] ?? 150;
    return { width: `${width}px`, minWidth: "48px", maxWidth: `${width}px` };
  };

  const hasCustomWidths = Object.keys(columnWidths).length > 0;
  const dynamicColumns = schemaMeta.filter((m) =>
    visibleColumns.includes(m.key_name)
  );

  const totalTableWidth =
    (!isTelecaller ? 44 : 0) +
    (visibleColumns.includes("lead_code") ? (columnWidths.lead_code ?? DEFAULT_COL_WIDTHS.lead_code) : 0) +
    (visibleColumns.includes("name") ? (columnWidths.name ?? DEFAULT_COL_WIDTHS.name) : 0) +
    (visibleColumns.includes("phone") ? (columnWidths.phone ?? DEFAULT_COL_WIDTHS.phone) : 0) +
    (visibleColumns.includes("status") ? (columnWidths.status ?? DEFAULT_COL_WIDTHS.status) : 0) +
    (visibleColumns.includes("disposition") ? (columnWidths.disposition ?? DEFAULT_COL_WIDTHS.disposition) : 0) +
    (visibleColumns.includes("campaign") ? (columnWidths.campaign ?? DEFAULT_COL_WIDTHS.campaign) : 0) +
    (visibleColumns.includes("assigned_to") ? (columnWidths.assigned_to ?? DEFAULT_COL_WIDTHS.assigned_to) : 0) +
    dynamicColumns.reduce((sum, col) => sum + (columnWidths[col.key_name] ?? 150), 0) +
    (columnWidths.action ?? DEFAULT_COL_WIDTHS.action);

  const renderResizeHandle = (colKey: string) => (
    <div
      role="separator"
      aria-orientation="vertical"
      onMouseDown={(e) => startResize(colKey, e)}
      onDoubleClick={(e) => resetSingleColumnWidth(colKey, e)}
      onClick={(e) => e.stopPropagation()}
      title="Drag to resize • Double-click to reset"
      className={cn(
        "absolute top-0 right-0 h-full w-2 -mr-1 cursor-col-resize select-none touch-none z-20 flex items-center justify-center group/resize",
      )}
    >
      <span
        className={cn(
          "w-[2px] h-4/6 rounded-full transition-colors",
          resizingCol === colKey
            ? "bg-primary opacity-100"
            : "bg-primary/60 opacity-0 group-hover/resize:opacity-100"
        )}
      />
    </div>
  );

  // Quick Log Call Outcome Modal state
  const [pendingQuickDisp, setPendingQuickDisp] = useState<{
    lead: Lead;
    disp: Disposition;
    isUnreach: boolean;
  } | null>(null);
  const [recentCalls, setRecentCalls] = useState<any[]>([]);
  const [unlinkedCalls, setUnlinkedCalls] = useState<any[]>([]);
  const [refreshingCalls, setRefreshingCalls] = useState(false);
  const [callSource, setCallSource] = useState<"callsync" | "other_phone">("callsync");
  const [selectedCallLogId, setSelectedCallLogId] = useState<string>("auto");
  const [selectedUnlinkedCallId, setSelectedUnlinkedCallId] = useState<string>("");
  const [showCallSwitcher, setShowCallSwitcher] = useState(false);
  const [selectedSubDispId, setSelectedSubDispId] = useState<string>("");
  const [callbackDate, setCallbackDate] = useState<string>("");
  const [callNotes, setCallNotes] = useState<string>("");
  const [savingQuickDisp, setSavingQuickDisp] = useState(false);

  const fetchQuickCalls = async (lead: Lead) => {
    setRefreshingCalls(true);
    try {
      const targetUserParam = lead.assigned_to
        ? `&userId=${encodeURIComponent(lead.assigned_to)}`
        : "";
      const [res, unlinkedRes] = await Promise.all([
        fetch(`/api/leads/${lead.id}/calls`),
        fetch(`/api/callsync/unmatched?scope=mine_24h${targetUserParam}`),
      ]);
      if (res.ok) {
        const data = await res.json();
        setRecentCalls(Array.isArray(data.calls) ? data.calls : []);
      }
      if (unlinkedRes.ok) {
        const uData = await unlinkedRes.json();
        const uCalls = Array.isArray(uData.calls) ? uData.calls : [];
        setUnlinkedCalls(uCalls);
        if (uCalls.length === 0) {
          setCallSource("callsync");
          setSelectedUnlinkedCallId("");
        } else {
          setSelectedUnlinkedCallId((prev) =>
            prev && uCalls.some((c: any) => String(c.id) === prev) ? prev : String(uCalls[0].id)
          );
        }
      }
    } catch {
      // non-blocking
    } finally {
      setRefreshingCalls(false);
    }
  };

  const openQuickDispDialog = (lead: Lead, disp: Disposition, isUnreach: boolean) => {
    setPendingQuickDisp({ lead, disp, isUnreach });
    setRecentCalls([]);
    setUnlinkedCalls([]);
    setCallSource("callsync");
    setSelectedCallLogId("auto");
    setSelectedUnlinkedCallId("");
    setShowCallSwitcher(false);
    setSelectedSubDispId("");
    setCallbackDate("");
    setCallNotes("");
    fetchQuickCalls(lead);
  };

  const formatCallDuration = (sec: number) => {
    const s = Math.max(0, Math.round(sec));
    if (s < 60) return `${s}s`;
    const m = Math.floor(s / 60);
    const rem = s % 60;
    return rem > 0 ? `${m}m ${rem}s` : `${m}m`;
  };

  const formatCallTimeAgo = (isoString?: string | null) => {
    if (!isoString) return "—";
    try {
      const date = new Date(isoString);
      const diffSec = Math.floor((Date.now() - date.getTime()) / 1000);
      if (diffSec < 60) return `${Math.max(0, diffSec)}s ago`;
      const diffMin = Math.floor(diffSec / 60);
      if (diffMin < 60) return `${diffMin}m ago`;
      const diffHr = Math.floor(diffMin / 60);
      if (diffHr < 24) return `${diffHr}h ago`;
      return `${Math.floor(diffHr / 24)}d ago`;
    } catch {
      return "—";
    }
  };

  const isCallInbound = (c: any) => {
    const ct = String(c?.call_type || "").trim().toLowerCase();
    return ct === "incoming" || ct === "inbound" || ct === "in" || ct.includes("incoming") || ct.includes("inbound");
  };

  const getCallDurationTier = (c: any): "unanswered" | "short_drop" | "connected" => {
    if (c?.duration_tier === "unanswered" || c?.duration_tier === "short_drop" || c?.duration_tier === "connected") {
      return c.duration_tier;
    }
    const sec = Number(c?.duration_sec || 0);
    if (sec <= 0) return "unanswered";
    if (sec < 5) return "short_drop";
    return "connected";
  };

  const MATCH_WINDOW_MS = 20 * 60 * 1000;
  const unloggedRecentCallsWithin20m = recentCalls
    .filter((c) => {
      if (c.is_already_logged || !c.call_timestamp) return false;
      const ms = new Date(c.call_timestamp).getTime();
      return Number.isFinite(ms) && Date.now() - ms <= MATCH_WINDOW_MS;
    })
    .sort((a, b) => new Date(b.call_timestamp).getTime() - new Date(a.call_timestamp).getTime());

  const autoSelectedCall =
    unloggedRecentCallsWithin20m.find((c) => Number(c.duration_sec || 0) >= 5) ||
    unloggedRecentCallsWithin20m[0] ||
    null;

  const effectiveLinkedCall =
    callSource !== "callsync" || selectedCallLogId === "none"
      ? null
      : selectedCallLogId === "auto"
      ? autoSelectedCall
      : recentCalls.find((c) => String(c.id) === selectedCallLogId) || null;

  const effectiveDurationTier = effectiveLinkedCall ? getCallDurationTier(effectiveLinkedCall) : null;

  const handleSaveQuickDisp = async () => {
    if (!pendingQuickDisp || !onQuickDispositionChange) return;
    const { lead, disp, isUnreach } = pendingQuickDisp;

    if (disp.sub_dispositions && disp.sub_dispositions.length > 0 && !selectedSubDispId) {
      appToast.error("Please select a sub-reason for this disposition.");
      return;
    }
    if (disp.requires_callback && !callbackDate) {
      appToast.error("Please specify a callback date and time.");
      return;
    }
    if (callSource === "other_phone" && !selectedUnlinkedCallId) {
      appToast.error("Select an unlinked phone number from your last 24h CallSync log.");
      return;
    }

    const explicitOrAutoCallId =
      callSource === "other_phone" || selectedCallLogId === "none"
        ? undefined
        : selectedCallLogId !== "auto"
        ? Number(selectedCallLogId)
        : autoSelectedCall
        ? Number(autoSelectedCall.id)
        : undefined;

    let notesToSave = callNotes.trim();
    if (selectedSubDispId) {
      const sub = disp.sub_dispositions?.find((s) => s.id === selectedSubDispId);
      if (sub) {
        notesToSave = notesToSave ? `[${sub.name}] ${notesToSave}` : `Reason: ${sub.name}`;
      }
    }

    setSavingQuickDisp(true);
    try {
      await onQuickDispositionChange(lead.id, disp.id, {
        call_outcome: isUnreach ? "unreachable" : "connected",
        sub_disposition_id: selectedSubDispId || undefined,
        notes: notesToSave || undefined,
        callback_at: callbackDate || undefined,
        call_source: callSource,
        ...(callSource === "other_phone"
          ? { other_phone_call_id: Number(selectedUnlinkedCallId) }
          : {}),
        ...(explicitOrAutoCallId ? { call_log_id: explicitOrAutoCallId } : {}),
      });
      setPendingQuickDisp(null);
    } finally {
      setSavingQuickDisp(false);
    }
  };

  const handleTriggerCall = async (leadId: number, e?: React.MouseEvent) => {
    e?.stopPropagation();
    try {
      setDialingLeadId(leadId);
      const { data, error } = await ApiClient.fetchJson<{ success: boolean; dialUri: string }>(
        `/api/leads/${leadId}/call-intent`,
        { method: "POST" }
      );
      if (error) throw new Error(error.message);
      if (data?.dialUri) {
        window.location.href = data.dialUri;
      }
    } catch (err: any) {
      console.error("Dial intent failed:", err);
      appToast.error(err.message || "Failed to trigger call dialer");
    } finally {
      setDialingLeadId(null);
    }
  };

  const handleTriggerWhatsApp = (leadId: number, e?: React.MouseEvent) => {
    e?.stopPropagation();
    const targetLead = leads.find((l) => l.id === leadId);
    window.dispatchEvent(
      new CustomEvent("open-whatsapp", { detail: { leadId, lead: targetLead } })
    );
  };

  const getStatusBadge = (status: string) => {
    switch (status.toLowerCase()) {
      case "new":
        return <StatusDotBadge tone="info">New</StatusDotBadge>;
      case "contacted":
        return <StatusDotBadge tone="warning">Contacted</StatusDotBadge>;
      case "interested":
        return <StatusDotBadge tone="positive">Interested</StatusDotBadge>;
      case "admitted":
        return <StatusDotBadge tone="positive">Admitted</StatusDotBadge>;
      case "follow-up":
      case "follow_up":
        return <StatusDotBadge tone="info">Follow-up</StatusDotBadge>;
      case "not interested":
      case "not_interested":
        return <StatusDotBadge tone="danger">Not Interested</StatusDotBadge>;
      case "unreachable":
        return <StatusDotBadge tone="warning">Unreachable</StatusDotBadge>;
      case "converted":
        return <StatusDotBadge tone="positive">Converted</StatusDotBadge>;
      case "won":
        return <StatusDotBadge tone="positive">Won</StatusDotBadge>;
      case "closed":
        return <StatusDotBadge tone="neutral">Closed</StatusDotBadge>;
      default:
        return <StatusDotBadge tone="neutral">{status}</StatusDotBadge>;
    }
  };

  const getLeadStageOptions = (currentStatus?: string | null) => {
    const trimmed = currentStatus?.trim();
    if (!trimmed || stageOptions.includes(trimmed)) return stageOptions;
    return [...stageOptions, trimmed];
  };

  const renderAttemptPill = (lead: Lead) => {
    const attempts = lead.attempt_count || 0;
    const isCoolingDown = Boolean(lead.cooldown_until && new Date(lead.cooldown_until) > new Date());

    if (attempts === 0 && !isCoolingDown) return null;

    return (
      <div className="flex items-center gap-1 flex-wrap">
        {attempts > 0 && (
          <StatusDotBadge
            tone={attempts >= 3 ? "danger" : "warning"}
            className="font-mono text-[10px] px-1.5"
            title={`${attempts} call attempt(s) made (Max: 3)`}
          >
            <span>Att #{attempts}/3</span>
          </StatusDotBadge>
        )}
        {isCoolingDown && (
          <StatusDotBadge
            tone="info"
            className="text-[10px] px-1.5"
            title={`Retry cooldown active until ${new Date(lead.cooldown_until!).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`}
          >
            <span>Cooldown</span>
          </StatusDotBadge>
        )}
      </div>
    );
  };


  // Mobile Card View optimized for phone dialing, WhatsApp, and fast call dispositions
  const renderCardsView = () => {
    if (loading) {
      return (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 p-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={`card-skel-${i}`} className="p-4 rounded-xl border border-border/60 bg-card space-y-3 animate-pulse">
              <div className="flex items-center justify-between">
                <div className="w-28 h-4 rounded bg-muted/60" />
                <div className="w-16 h-4 rounded-full bg-muted/60" />
              </div>
              <div className="h-14 rounded-xl bg-muted/40" />
              <div className="flex gap-2">
                <div className="flex-1 h-9 rounded-xl bg-muted/60" />
                <div className="flex-1 h-9 rounded-xl bg-muted/60" />
              </div>
            </div>
          ))}
        </div>
      );
    }

    if (leads.length === 0) {
      return (
        <div className="py-20 px-4 text-center">
          <div className="flex flex-col items-center justify-center gap-2 text-muted-foreground">
            <School className="w-10 h-10 stroke-[1.25] text-muted-foreground/50 mb-1" />
            <div className="text-sm font-semibold text-foreground">No student leads found</div>
            <div className="text-xs text-muted-foreground max-w-xs mx-auto">
              Try adjusting your active filters or select a different work queue.
            </div>
          </div>
        </div>
      );
    }

    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 p-3">
        {leads.map((lead) => {
          let rawAttrs: Record<string, any> = {};
          try {
            rawAttrs = typeof lead.raw_attributes === "string" ? JSON.parse(lead.raw_attributes) : lead.raw_attributes || {};
          } catch {}

          const isSelected = selectedLeadIds.includes(lead.id) || isAllFilteredSelected;

          return (
            <div
              key={lead.id}
              className={cn(
                "bg-card border border-border/80 rounded-xl p-2.5 sm:p-3 shadow-2xs hover:shadow-xs transition-[color,background-color,border-color,opacity,transform] duration-150 ease-out active:scale-[0.99] space-y-2 relative text-xs flex flex-col justify-between",
                isSelected ? "border-primary/60 bg-primary/[0.03] ring-1 ring-primary/20" : "",
                activeLeadId === lead.id ? "ring-2 ring-primary border-transparent" : ""
              )}
            >
              {/* Header: Checkbox, Name, Lead Code, Stage Dropdown */}
              <div className="space-y-1.5">
                <div className="flex items-start justify-between gap-1.5">
                  <div className="flex items-start gap-2 min-w-0">
                    {!isTelecaller && (
                      <Checkbox
                        checked={isSelected}
                        onCheckedChange={() => onToggleLeadSelection(lead.id)}
                        className="mt-0.5"
                        aria-label={`Select ${lead.lead_code}`}
                      />
                    )}
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span
                          className="font-bold text-xs sm:text-sm text-foreground hover:text-primary transition-colors cursor-pointer truncate max-w-[170px]"
                          onClick={() => onViewLeadDetails(lead)}
                        >
                          {lead.name || "Unnamed Student"}
                        </span>
                        <Badge variant="outline" className="font-mono text-[10px] font-semibold px-1 py-0 text-muted-foreground rounded">
                          {lead.lead_code}
                        </Badge>
                        {renderAttemptPill(lead)}
                      </div>
                      <div className="text-[11px] text-muted-foreground mt-0.5 flex items-center gap-1.5 flex-wrap">
                        {rawAttrs.stream && <span className="font-medium text-foreground/90">{rawAttrs.stream}</span>}
                        {rawAttrs.city && (
                          <>
                            <span>•</span>
                            <span>{rawAttrs.city}</span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Inline Stage Dropdown */}
                  {!isTelecaller ? (
                    <DropdownMenu>
                      <DropdownMenuTrigger className="focus:outline-none cursor-pointer shrink-0 focus-visible:ring-2 focus-visible:ring-ring">
                        <span className="inline-flex items-center gap-1 hover:ring-2 hover:ring-primary/20 rounded-md transition-[color,background-color,border-color,opacity,transform] duration-150 ease-out">
                          {getStatusBadge(lead.status)}
                          <ChevronDown className="w-3 h-3 text-muted-foreground" />
                        </span>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="w-44 text-xs p-1.5 rounded-xl shadow-xl">
                        <div className="px-2 py-1 text-[10px] font-bold text-muted-foreground uppercase tracking-wider">
                          Change Stage
                        </div>
                        {getLeadStageOptions(lead.status).map((st) => (
                          <DropdownMenuItem
                            key={st}
                            onClick={() => onInlineUpdate?.(lead.id, "status", st)}
                            className={`gap-2 cursor-pointer text-xs rounded-lg py-1.5 px-2 ${lead.status === st ? "font-bold bg-primary/10 text-primary" : ""}`}
                          >
                            {getStatusBadge(st)}
                          </DropdownMenuItem>
                        ))}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  ) : (
                    <div className="shrink-0">{getStatusBadge(lead.status)}</div>
                  )}
                </div>

                {/* Academic & Score Box - Full Width for Mobile Visibility */}
                <div className="space-y-1.5 text-xs bg-muted/40 p-2 rounded-lg border border-border/70">
                  {/* Dedicated Full-Width School Row (No Truncation) */}
                  <div className="space-y-0.5">
                    <span className="text-[10px] text-muted-foreground font-bold uppercase tracking-wider flex items-center gap-1">
                      <School className="w-3 h-3 text-primary/70 shrink-0" />
                      <span>School / College</span>
                    </span>
                    <p className="font-semibold text-foreground text-xs leading-snug break-words">
                      {rawAttrs.school || <span className="text-muted-foreground/60 italic font-normal">Not specified</span>}
                    </p>
                  </div>

                  {/* Academic Stream & Score Badges */}
                  <div className="flex items-center justify-between gap-1.5 pt-1 border-t border-border/50 flex-wrap">
                    <div className="flex items-center gap-1 flex-wrap min-w-0">
                      {rawAttrs.stream && (
                        <span className="px-1.5 py-0.2 text-[10px] font-medium rounded bg-background border border-border/70 text-foreground truncate max-w-[140px]">
                          {rawAttrs.stream}
                        </span>
                      )}
                      {rawAttrs.course && (
                        <span className="px-1.5 py-0.2 text-[10px] font-medium rounded bg-background border border-border/70 text-muted-foreground truncate max-w-[140px]">
                          {rawAttrs.course}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      {rawAttrs.score ? (
                        <span className="px-1.5 py-0.2 text-[10px] font-mono font-bold rounded bg-primary/10 text-primary border border-primary/20">
                          {rawAttrs.score}%
                        </span>
                      ) : null}
                      {rawAttrs.jee_percentile && (
                        <span className="px-1.5 py-0.2 text-[10px] font-mono rounded bg-muted/60 text-foreground font-bold border border-border/80">
                          JEE {rawAttrs.jee_percentile}%
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Lead Tags Badges */}
                {lead.tags && lead.tags.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1">
                    {lead.tags.map((t) => (
                      <span
                        key={t}
                        className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-semibold bg-primary/10 text-primary border border-primary/20"
                      >
                        #{t}
                      </span>
                    ))}
                  </div>
                )}

                {/* Scheduled Callback Alert */}
                {lead.callback_at && (
                  <div className="flex items-center justify-between text-xs px-2.5 py-1.5 rounded-lg bg-muted/60 border border-border/80 text-foreground">
                    <div className="flex items-center gap-1.5 font-medium text-[11px]">
                      <Clock className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                      <span>Callback: {new Date(lead.callback_at).toLocaleString([], { dateStyle: "short", timeStyle: "short" })}</span>
                    </div>
                  </div>
                )}

                {/* Fast Call Outcome (Disposition) Selector */}
                <div className="flex items-center justify-between gap-2 pt-1 border-t border-border/60">
                  <div className="flex items-center gap-1.5 flex-1 min-w-0">
                    {!isTelecaller && dispositions.length > 0 && onQuickDispositionChange ? (
                      <DropdownMenu>
                        <DropdownMenuTrigger className="focus:outline-none max-w-full focus-visible:ring-2 focus-visible:ring-ring">
                          {lead.disposition_name ? (
                            <span
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border shadow-2xs truncate max-w-full cursor-pointer hover:ring-2 hover:ring-primary/20 transition-[color,background-color,border-color,opacity,transform] duration-150 ease-out"
                              style={{
                                backgroundColor: `${lead.disposition_color || "#3b82f6"}15`,
                                borderColor: `${lead.disposition_color || "#3b82f6"}40`,
                                color: lead.disposition_color || "#3b82f6",
                              }}
                            >
                              <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: lead.disposition_color || "#3b82f6" }} />
                              <span className="truncate">{lead.disposition_name}</span>
                              <ChevronDown className="w-3 h-3 opacity-60 ml-0.5" />
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-dashed border-border text-[11px] text-muted-foreground hover:border-primary/40 cursor-pointer">
                              <span>Set Disposition</span>
                              <ChevronDown className="w-3 h-3 opacity-60" />
                            </span>
                          )}
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="start" className="w-56 text-xs max-h-60 overflow-y-auto">
                          {dispositions.map((d) => {
                            const isUnreach =
                              (d.category_behavior || d.category) === "unreachable" ||
                              d.code === "INVALID_NUM" ||
                              ["RNR", "BUSY", "SWITCH_OFF", "INVALID_NUM"].includes(d.code);
                            return (
                              <DropdownMenuItem
                                key={d.id}
                                onClick={() => openQuickDispDialog(lead, d, isUnreach)}
                                className="gap-2 cursor-pointer text-xs"
                              >
                                <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: d.color }} />
                                <span className="truncate flex-1">{d.name}</span>
                                <span className="text-[10px] font-mono text-muted-foreground">{d.score > 0 ? `+${d.score}` : d.score}</span>
                              </DropdownMenuItem>
                            );
                          })}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    ) : lead.disposition_name ? (
                      <span
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border shadow-2xs truncate max-w-full"
                        style={{
                          backgroundColor: `${lead.disposition_color || "#3b82f6"}15`,
                          borderColor: `${lead.disposition_color || "#3b82f6"}40`,
                          color: lead.disposition_color || "#3b82f6",
                        }}
                      >
                        <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ backgroundColor: lead.disposition_color || "#3b82f6" }} />
                        <span className="truncate">{lead.disposition_name}</span>
                      </span>
                    ) : (
                      <span className="text-[11px] text-muted-foreground/60 italic">Uncontacted</span>
                    )}
                  </div>

                  {lead.assigned_user_name && (
                    <div className="flex items-center gap-1 text-[11px] text-muted-foreground font-medium shrink-0">
                      <UserCheck className="w-3 h-3 text-primary" />
                      <span className="truncate max-w-[100px]">{lead.assigned_user_name}</span>
                    </div>
                  )}
                </div>
              </div>

              {/* Action Buttons for Telecallers & Counselors */}
              <div className="grid grid-cols-3 gap-1.5 pt-0.5">
                {lead.phone ? (
                  <button
                    onClick={(e) => handleTriggerCall(lead.id, e)}
                    disabled={dialingLeadId === lead.id}
                    className="col-span-1 h-8 rounded-lg bg-primary hover:bg-primary/90 text-primary-foreground font-semibold text-xs flex items-center justify-center gap-1.5 shadow-2xs active:scale-95 transition-[color,background-color,border-color,opacity,transform] duration-150 ease-out cursor-pointer"
                    title="Direct Phone Call"
                  >
                    {dialingLeadId === lead.id ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <PhoneCall className="w-3.5 h-3.5" />
                    )}
                    <span>{dialingLeadId === lead.id ? "Calling..." : "Call"}</span>
                  </button>
                ) : (
                  <button disabled className="col-span-1 h-8 rounded-lg bg-muted text-muted-foreground text-xs flex items-center justify-center opacity-50">
                    No Phone
                  </button>
                )}

                {lead.phone && lead.whatsapp_status !== "invalid" ? (
                  <button
                    onClick={(e) => handleTriggerWhatsApp(lead.id, e)}
                    className="col-span-1 h-8 rounded-lg bg-muted/60 border border-border/80 text-foreground font-semibold text-xs flex items-center justify-center gap-1.5 active:scale-95 transition-[color,background-color,border-color,opacity,transform] duration-150 ease-out cursor-pointer hover:bg-muted"
                    title="Message on WhatsApp"
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    <span>WhatsApp</span>
                  </button>
                ) : null}

                <Button
                  variant="outline"
                  onClick={() => onViewLeadDetails(lead)}
                  className="col-span-1 h-8 rounded-lg text-xs font-semibold border-border/80 hover:bg-muted text-foreground cursor-pointer"
                >
                  <Eye className="w-3.5 h-3.5 mr-1 text-muted-foreground" />
                  <span>Details</span>
                </Button>
              </div>
            </div>
          );
        })}
      </div>
    );
  };

  return (
    <div className="rounded-md border border-border bg-card shadow-none overflow-hidden flex flex-col">
      {/* High-Volume Filtered Selection Banner */}
      {!isTelecaller && isAllPageSelected && totalFilteredCount > leads.length && (
        <div className="bg-blue-50/70 dark:bg-blue-950/30 border-b border-border px-3 py-1.5 text-xs flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Sparkles className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
            <span>
              {isAllFilteredSelected ? (
                <span>
                  All <span className="font-semibold tabular-nums">{totalFilteredCount.toLocaleString()}</span> matching leads across entire database are selected.
                </span>
              ) : (
                <span>
                  All <span className="font-semibold tabular-nums">{leads.length}</span> leads on this page are selected.
                </span>
              )}
            </span>
          </div>

          <div>
            {!isAllFilteredSelected ? (
              <Button
                variant="link"
                size="sm"
                onClick={onSelectAllFiltered}
                className="h-auto p-0 text-xs font-medium text-blue-600 dark:text-blue-400 underline"
              >
                Select all {totalFilteredCount.toLocaleString()} leads
              </Button>
            ) : (
              <Button
                variant="link"
                size="sm"
                onClick={onClearSelection}
                className="h-auto p-0 text-xs text-muted-foreground underline"
              >
                Clear selection
              </Button>
            )}
          </div>
        </div>
      )}

      {/* Top View Mode Switcher & Page Info Bar */}
      <div className="flex items-center justify-between px-3 py-1.5 bg-muted/30 border-b border-border text-xs">
        <div className="flex items-center gap-2">
          <Checkbox
            checked={isAllPageSelected || isAllFilteredSelected}
            onCheckedChange={onToggleSelectAllPage}
            aria-label="Select all on page"
          />
          <span className="text-xs text-muted-foreground font-medium tabular-nums">
            {leads.length > 0 ? (
              <span>Showing <strong className="text-foreground font-semibold">{leads.length}</strong> leads</span>
            ) : (
              <span>0 leads</span>
            )}
          </span>
        </div>
        {Object.keys(columnWidths).length > 0 && (
          <button
            type="button"
            onClick={() => persistColumnWidths({})}
            className="text-[11px] font-medium text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
          >
            Reset column widths
          </button>
        )}
      </div>

      {/* Table Container */}
      <div className="overflow-x-auto min-h-[420px]">
          <Table
            className="[&_td]:overflow-hidden [&_td]:text-ellipsis"
            style={{
              tableLayout: "fixed",
              width: hasCustomWidths ? `${totalTableWidth}px` : "100%",
            }}
          >
          <TableHeader className="bg-muted/40 sticky top-0 z-10">
            <TableRow className="hover:bg-transparent border-b border-border">
              {!isTelecaller && (
                <TableHead
                  style={{ width: "44px", minWidth: "44px" }}
                  className="h-9 py-1.5 !px-3 text-center border-b border-r border-border last:border-r-0 hidden sm:table-cell"
                >
                  <div className="flex items-center justify-center">
                    <Checkbox
                      checked={isAllPageSelected || isAllFilteredSelected}
                      onCheckedChange={onToggleSelectAllPage}
                      aria-label="Select all on page"
                    />
                  </div>
                </TableHead>
              )}

              {visibleColumns.includes("lead_code") && (
                <TableHead
                  data-col-key="lead_code"
                  style={getColStyle("lead_code")}
                  className="relative h-9 py-1.5 px-3 text-[12px] font-medium text-muted-foreground border-b border-r border-border last:border-r-0 hidden md:table-cell"
                >
                  <button
                    onClick={() => onSortChange("lead_code")}
                    className="flex items-center gap-1 hover:text-foreground transition-colors truncate max-w-full"
                  >
                    <span className="truncate">Code</span>
                    <ArrowUpDown className="w-3 h-3 opacity-60 shrink-0" />
                  </button>
                  {renderResizeHandle("lead_code")}
                </TableHead>
              )}

              {visibleColumns.includes("name") && (
                <TableHead
                  data-col-key="name"
                  style={getColStyle("name")}
                  className="relative h-9 py-1.5 px-3 text-[12px] font-medium text-muted-foreground border-b border-r border-border last:border-r-0"
                >
                  <button
                    onClick={() => onSortChange("name")}
                    className="flex items-center gap-1 hover:text-foreground transition-colors truncate max-w-full"
                  >
                    <span className="truncate">Student Name</span>
                    <ArrowUpDown className="w-3 h-3 opacity-60 shrink-0" />
                  </button>
                  {renderResizeHandle("name")}
                </TableHead>
              )}

              {visibleColumns.includes("phone") && (
                <TableHead
                  data-col-key="phone"
                  style={getColStyle("phone")}
                  className="relative h-9 py-1.5 px-3 text-[12px] font-medium text-muted-foreground border-b border-r border-border last:border-r-0"
                >
                  <span className="truncate block">Contact</span>
                  {renderResizeHandle("phone")}
                </TableHead>
              )}

              {visibleColumns.includes("status") && (
                <TableHead
                  data-col-key="status"
                  style={getColStyle("status")}
                  className="relative h-9 py-1.5 px-3 text-[12px] font-medium text-muted-foreground border-b border-r border-border last:border-r-0"
                >
                  <button
                    onClick={() => onSortChange("status")}
                    className="flex items-center gap-1 hover:text-foreground transition-colors truncate max-w-full"
                  >
                    <span className="truncate">Stage</span>
                    <ArrowUpDown className="w-3 h-3 opacity-60 shrink-0" />
                  </button>
                  {renderResizeHandle("status")}
                </TableHead>
              )}

              {visibleColumns.includes("disposition") && (
                <TableHead
                  data-col-key="disposition"
                  style={getColStyle("disposition")}
                  className="relative h-9 py-1.5 px-3 text-[12px] font-medium text-muted-foreground border-b border-r border-border last:border-r-0"
                >
                  <span className="truncate block">Call Outcome</span>
                  {renderResizeHandle("disposition")}
                </TableHead>
              )}

              {visibleColumns.includes("campaign") && (
                <TableHead
                  data-col-key="campaign"
                  style={getColStyle("campaign")}
                  className="relative h-9 py-1.5 px-3 text-[12px] font-medium text-muted-foreground border-b border-r border-border last:border-r-0 hidden md:table-cell"
                >
                  <span className="truncate block">Campaign</span>
                  {renderResizeHandle("campaign")}
                </TableHead>
              )}

              {visibleColumns.includes("assigned_to") && (
                <TableHead
                  data-col-key="assigned_to"
                  style={getColStyle("assigned_to")}
                  className="relative h-9 py-1.5 px-3 text-[12px] font-medium text-muted-foreground border-b border-r border-border last:border-r-0 hidden md:table-cell"
                >
                  <span className="truncate block">Counselor</span>
                  {renderResizeHandle("assigned_to")}
                </TableHead>
              )}

              {/* Dynamic Columns - Hidden on mobile by default to preserve compact view */}
              {dynamicColumns.map((col) => (
                <TableHead
                  key={col.key_name}
                  data-col-key={col.key_name}
                  style={getColStyle(col.key_name)}
                  className="relative h-9 py-1.5 px-3 text-[12px] font-medium text-muted-foreground border-b border-r border-border last:border-r-0 hidden md:table-cell"
                >
                  <span className="truncate block">{col.display_label}</span>
                  {renderResizeHandle(col.key_name)}
                </TableHead>
              ))}

              <TableHead
                data-col-key="action"
                style={getColStyle("action")}
                className="h-9 py-1.5 px-3 text-right text-[12px] font-medium text-muted-foreground border-b border-r border-border last:border-r-0"
              >
                Action
              </TableHead>
            </TableRow>
          </TableHeader>

          <TableBody>
            {loading ? (
              Array.from({ length: 8 }).map((_, i) => (
                <TableRow
                  key={`skeleton-${i}`}
                  className={cn("border-b border-border", density === "compact" ? "h-9" : "h-[38px]")}
                >
                  {!isTelecaller && (
                    <TableCell className="w-12 min-w-[44px] py-1.5 !px-3 text-center border-b border-r border-border last:border-r-0 hidden sm:table-cell">
                      <div className="w-3.5 h-3.5 rounded bg-muted/60 animate-pulse mx-auto" />
                    </TableCell>
                  )}
                  {visibleColumns.includes("lead_code") && (
                    <TableCell className="py-1.5 px-3 border-b border-r border-border last:border-r-0 hidden md:table-cell">
                      <div className="w-16 h-3 rounded bg-muted/60 animate-pulse" />
                    </TableCell>
                  )}
                  {visibleColumns.includes("name") && (
                    <TableCell className="py-1.5 px-3 border-b border-r border-border last:border-r-0">
                      <div className="flex items-center gap-2">
                        <div className="w-5 h-5 rounded-full bg-muted/60 animate-pulse shrink-0" />
                        <div className="w-28 h-3 rounded bg-muted/60 animate-pulse" />
                      </div>
                    </TableCell>
                  )}
                  {visibleColumns.includes("phone") && (
                    <TableCell className="py-1.5 px-3 border-b border-r border-border last:border-r-0">
                      <div className="w-24 h-3 rounded bg-muted/60 animate-pulse" />
                    </TableCell>
                  )}
                  {visibleColumns.includes("status") && (
                    <TableCell className="py-1.5 px-3 border-b border-r border-border last:border-r-0">
                      <div className="w-16 h-4 rounded-full bg-muted/60 animate-pulse" />
                    </TableCell>
                  )}
                  {visibleColumns.includes("disposition") && (
                    <TableCell className="py-1.5 px-3 border-b border-r border-border last:border-r-0">
                      <div className="w-24 h-4 rounded-full bg-muted/60 animate-pulse" />
                    </TableCell>
                  )}
                  {visibleColumns.includes("campaign") && (
                    <TableCell className="py-1.5 px-3 border-b border-r border-border last:border-r-0 hidden md:table-cell">
                      <div className="w-20 h-4 rounded bg-muted/60 animate-pulse" />
                    </TableCell>
                  )}
                  {visibleColumns.includes("assigned_to") && (
                    <TableCell className="py-1.5 px-3 border-b border-r border-border last:border-r-0 hidden md:table-cell">
                      <div className="w-20 h-3 rounded bg-muted/60 animate-pulse" />
                    </TableCell>
                  )}
                  {dynamicColumns.map((col) => (
                    <TableCell key={`dyn-skel-${col.key_name}-${i}`} className="py-1.5 px-3 border-b border-r border-border last:border-r-0 hidden md:table-cell">
                      <div className="w-16 h-3 rounded bg-muted/60 animate-pulse" />
                    </TableCell>
                  ))}
                  <TableCell className="py-1.5 px-3 text-right border-b border-r border-border last:border-r-0">
                    <div className="w-4 h-4 rounded bg-muted/60 animate-pulse ml-auto" />
                  </TableCell>
                </TableRow>
              ))
            ) : leads.length === 0 ? (
              <TableRow>
                <TableCell colSpan={(isTelecaller ? 7 : 8) + dynamicColumns.length} className="h-64 text-center border-b border-border">
                  <div className="flex flex-col items-center justify-center gap-2 text-muted-foreground">
                    <School className="w-8 h-8 stroke-[1.25] text-muted-foreground/50" />
                    <div className="text-sm font-medium text-foreground">No student leads found</div>
                    <div className="text-xs text-muted-foreground max-w-sm">
                      No student leads match your current query or filters. Import leads from CSV to get started.
                    </div>
                  </div>
                </TableCell>
              </TableRow>
            ) : (
              leads.map((lead) => {
                const isSelected = selectedLeadIds.includes(lead.id) || isAllFilteredSelected;
                return (
                  <TableRow
                    key={lead.id}
                    data-state={isSelected ? "selected" : undefined}
                    className={cn(
                      "cursor-pointer text-[13px] transition-[color,background-color,transform] duration-150 active:scale-[0.99] border-b border-border",
                      density === "compact" ? "h-9" : "h-[38px]",
                      isSelected
                        ? "bg-blue-50/70 dark:bg-blue-950/30 hover:bg-blue-50 dark:hover:bg-blue-950/40"
                        : activeLeadId === lead.id
                          ? "bg-blue-50/70 dark:bg-blue-950/30 shadow-[inset_2px_0_0_0_#2563eb] font-medium"
                          : "hover:bg-muted/40"
                    )}
                    onClick={() => onViewLeadDetails(lead)}
                  >
                    {/* Selection Checkbox */}
                    {!isTelecaller && (
                      <TableCell className="w-12 min-w-[44px] py-1.5 !px-3 text-center border-b border-r border-border last:border-r-0 hidden sm:table-cell" onClick={(e) => e.stopPropagation()}>
                        <div className="flex items-center justify-center">
                          <Checkbox
                            checked={isSelected}
                            onCheckedChange={() => onToggleLeadSelection(lead.id)}
                            aria-label={`Select lead ${lead.lead_code}`}
                          />
                        </div>
                      </TableCell>
                    )}

                    {/* Lead Code */}
                    {visibleColumns.includes("lead_code") && (
                      <TableCell className="py-1.5 px-3 font-mono text-muted-foreground text-xs tabular-nums font-normal border-b border-r border-border last:border-r-0 hidden md:table-cell">
                        {lead.lead_code}
                      </TableCell>
                    )}

                    {/* Student Name */}
                    {visibleColumns.includes("name") && (
                      <TableCell className="py-1.5 px-3 font-medium border-b border-r border-border last:border-r-0">
                        <div className="flex items-center gap-2">
                          <div className="w-5 h-5 rounded-full bg-muted text-foreground flex items-center justify-center text-[10px] font-semibold shrink-0 border border-border">
                            {(lead.name || "S").charAt(0).toUpperCase()}
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="text-[13px] font-medium text-foreground truncate max-w-full hover:text-blue-600 dark:hover:text-blue-400 transition-colors block">
                                {lead.name || "Unnamed Student"}
                              </span>
                              <span className="md:hidden font-mono text-[10px] font-semibold text-muted-foreground bg-muted/80 px-1 rounded">
                                {lead.lead_code}
                              </span>
                              {lead.is_reassigned && (
                                <StatusDotBadge
                                  tone="warning"
                                  className="text-[10px] py-0 px-1.5 shrink-0"
                                  title={`Reassigned · Prev: ${lead.previous_disposition_name || "Contacted"}${lead.previous_counselor_name ? ` by ${lead.previous_counselor_name}` : ""}`}
                                >
                                  Reassigned
                                </StatusDotBadge>
                              )}
                              {lead.pending_call_disposition && (
                                <StatusDotBadge
                                  tone="warning"
                                  className="text-[10px] py-0 px-1.5 shrink-0"
                                  title={`Synced ${lead.pending_call_disposition.call_type} call (${lead.pending_call_disposition.duration_sec}s) has no disposition saved after it`}
                                >
                                  Pending Disp
                                </StatusDotBadge>
                              )}
                            </div>
                            {/* Mobile Academic Sub-line: Stream & School */}
                            {(lead.raw_attributes?.stream || lead.raw_attributes?.school) && (
                              <div className="md:hidden text-[10px] text-muted-foreground flex items-center gap-1 mt-0.5 truncate max-w-[160px]">
                                {lead.raw_attributes?.stream && (
                                  <span className="font-semibold text-foreground/80">{String(lead.raw_attributes.stream)}</span>
                                )}
                                {lead.raw_attributes?.stream && lead.raw_attributes?.school && <span>•</span>}
                                {lead.raw_attributes?.school && (
                                  <span className="truncate">{String(lead.raw_attributes.school)}</span>
                                )}
                              </div>
                            )}
                            {lead.tags && lead.tags.length > 0 && (
                              <div className="flex flex-wrap items-center gap-1 mt-0.5">
                                {lead.tags.slice(0, 2).map((t) => (
                                  <span
                                    key={t}
                                    className="inline-flex items-center px-1.5 py-0.2 rounded text-[10px] font-semibold bg-primary/10 text-primary border border-primary/20 shrink-0"
                                  >
                                    #{t}
                                  </span>
                                ))}
                                {lead.tags.length > 2 && (
                                  <span
                                    className="text-[10px] font-mono text-muted-foreground"
                                    title={lead.tags.slice(2).map((x) => `#${x}`).join(", ")}
                                  >
                                    +{lead.tags.length - 2}
                                  </span>
                                )}
                              </div>
                            )}
                          </div>
                        </div>
                      </TableCell>
                    )}

                    {/* Phone & Email */}
                    {visibleColumns.includes("phone") && (
                      <TableCell className="py-1.5 px-3 border-b border-r border-border last:border-r-0">
                        <div className="space-y-0.5">
                          {lead.phone && (
                            <div className="flex items-center gap-2 text-[13px] font-mono tabular-nums text-foreground/90 group/phone">
                              <button
                                onClick={(e) => handleTriggerCall(lead.id, e)}
                                disabled={dialingLeadId === lead.id}
                                className="hover:text-primary hover:underline flex items-center gap-1 font-semibold text-left cursor-pointer"
                                title="Click to call via device dialer"
                              >
                                {dialingLeadId === lead.id ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin text-primary" />
                                ) : (
                                  <PhoneCall className="w-3.5 h-3.5 text-muted-foreground/70 group-hover/phone:text-primary" />
                                )}
                                <span>{formatPhoneDisplay(lead.phone)}</span>
                              </button>
                              {lead.whatsapp_status !== "invalid" && (
                                <button
                                  onClick={(e) => handleTriggerWhatsApp(lead.id, e)}
                                  className="p-1 hover:bg-muted text-muted-foreground hover:text-foreground rounded-md transition-colors inline-flex items-center cursor-pointer"
                                  title="Open WhatsApp"
                                  aria-label="Open WhatsApp"
                                >
                                  <MessageSquare className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          )}
                          {lead.email && (
                            <div className="flex items-center gap-1.5 text-xs text-muted-foreground truncate max-w-[160px]">
                              <Mail className="w-3 h-3 text-muted-foreground/60 shrink-0" />
                              <span className="truncate">{lead.email}</span>
                            </div>
                          )}
                        </div>
                      </TableCell>
                    )}

                    {/* Status Badge (Inline Editable) */}
                    {visibleColumns.includes("status") && (
                      <TableCell className="py-1.5 px-3 border-b border-r border-border last:border-r-0" onClick={(e) => e.stopPropagation()}>
                        <div className="space-y-1">
                          {!isTelecaller ? (
                            <DropdownMenu>
                              <DropdownMenuTrigger className="focus:outline-none cursor-pointer group focus-visible:ring-2 focus-visible:ring-ring">
                                <span className="inline-flex items-center gap-1 hover:ring-2 hover:ring-primary/20 rounded-md transition-[color,background-color,border-color,opacity,transform] duration-150 ease-out">
                                  {getStatusBadge(lead.status)}
                                  <ChevronDown className="w-2.5 h-2.5 opacity-0 group-hover:opacity-100 text-muted-foreground transition-opacity" />
                                </span>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="start" className="w-40 text-xs">
                                <div className="px-2 py-1 text-[10px] font-bold text-muted-foreground uppercase tracking-wider">
                                  Change Stage
                                </div>
                                {getLeadStageOptions(lead.status).map((st) => (
                                  <DropdownMenuItem
                                    key={st}
                                    onClick={() => onInlineUpdate?.(lead.id, "status", st)}
                                    className={`gap-2 cursor-pointer text-xs ${lead.status === st ? "font-bold bg-primary/10 text-primary" : ""}`}
                                  >
                                    {getStatusBadge(st)}
                                  </DropdownMenuItem>
                                ))}
                              </DropdownMenuContent>
                            </DropdownMenu>
                          ) : (
                            <div>{getStatusBadge(lead.status)}</div>
                          )}
                          {renderAttemptPill(lead)}
                        </div>
                      </TableCell>
                    )}

                    {/* Call Disposition */}
                    {visibleColumns.includes("disposition") && (
                      <TableCell className="py-1.5 px-3 border-b border-r border-border last:border-r-0" onClick={(e) => e.stopPropagation()}>
                        {!isTelecaller && dispositions.length > 0 && onQuickDispositionChange ? (
                          <DropdownMenu>
                            <DropdownMenuTrigger className="focus:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                              {lead.disposition_name ? (
                                <span
                                  className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-medium border shadow-2xs truncate max-w-[145px] hover:ring-2 hover:ring-primary/20 transition-[color,background-color,border-color,opacity,transform] duration-150 ease-out cursor-pointer group"
                                  style={{
                                    backgroundColor: `${lead.disposition_color || "#3b82f6"}12`,
                                    borderColor: `${lead.disposition_color || "#3b82f6"}40`,
                                    color: lead.disposition_color || "#3b82f6",
                                  }}
                                  title="Click to quickly log call outcome"
                                >
                                  <span
                                    className="w-1.5 h-1.5 rounded-full shrink-0"
                                    style={{ backgroundColor: lead.disposition_color || "#3b82f6" }}
                                  />
                                  <span className="truncate">{lead.disposition_name}</span>
                                  <ChevronDown className="w-2.5 h-2.5 opacity-40 group-hover:opacity-100 transition-opacity duration-150" />
                                </span>
                              ) : (
                                <span
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-dashed border-border/80 text-[10px] text-muted-foreground/70 hover:text-foreground hover:border-primary/40 cursor-pointer transition-colors"
                                  title="Click to log disposition"
                                >
                                  <span>Uncontacted</span>
                                  <ChevronDown className="w-2.5 h-2.5 opacity-60" />
                                </span>
                              )}
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="start" className="w-56 text-xs max-h-64 overflow-y-auto">
                              <div className="px-2 py-1 text-[10px] font-bold text-muted-foreground uppercase tracking-wider">
                                Fast Call Outcome
                              </div>
                              {dispositions.map((d) => {
                                const isUnreach =
                                  (d.category_behavior || d.category) === "unreachable" ||
                                  d.code === "INVALID_NUM" ||
                                  ["RNR", "BUSY", "SWITCH_OFF", "INVALID_NUM"].includes(d.code);
                                return (
                                  <DropdownMenuItem
                                    key={d.id}
                                    onClick={() => openQuickDispDialog(lead, d, isUnreach)}
                                    className="gap-2 cursor-pointer text-xs"
                                  >
                                    <span
                                      className="w-2 h-2 rounded-full shrink-0"
                                      style={{ backgroundColor: d.color }}
                                    />
                                    <span className="truncate flex-1">{d.name}</span>
                                    <span className="text-[10px] font-mono text-muted-foreground">
                                      {d.score > 0 ? `+${d.score}` : d.score}
                                    </span>
                                  </DropdownMenuItem>
                                );
                              })}
                            </DropdownMenuContent>
                          </DropdownMenu>
                        ) : lead.disposition_name ? (
                          <span
                            className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-medium border shadow-2xs truncate max-w-full"
                            style={{
                              backgroundColor: `${lead.disposition_color || "#3b82f6"}12`,
                              borderColor: `${lead.disposition_color || "#3b82f6"}40`,
                              color: lead.disposition_color || "#3b82f6",
                            }}
                          >
                            <span
                              className="w-1.5 h-1.5 rounded-full shrink-0"
                              style={{ backgroundColor: lead.disposition_color || "#3b82f6" }}
                            />
                            <span className="truncate">{lead.disposition_name}</span>
                          </span>
                        ) : (
                          <span className="text-[10px] text-muted-foreground/50 italic">
                            Uncontacted
                          </span>
                        )}
                      </TableCell>
                    )}

                    {/* Campaign */}
                    {visibleColumns.includes("campaign") && (
                      <TableCell className="py-1.5 px-3 border-b border-r border-border last:border-r-0 hidden md:table-cell">
                        {lead.campaign_name ? (
                          <Badge variant="outline" className="text-[10px] bg-muted/40 font-normal border-border/80 truncate max-w-full">
                            {lead.campaign_name}
                          </Badge>
                        ) : (
                          <span className="text-[10px] text-muted-foreground/40 italic">Direct / Organic</span>
                        )}
                      </TableCell>
                    )}

                    {/* Assigned Counselor (Inline Editable) */}
                    {visibleColumns.includes("assigned_to") && (
                      <TableCell onClick={(e) => e.stopPropagation()} className="py-1.5 px-3 border-b border-r border-border last:border-r-0 hidden md:table-cell">
                        {!isTelecaller ? (
                          <DropdownMenu>
                            <DropdownMenuTrigger className="focus:outline-none cursor-pointer group focus-visible:ring-2 focus-visible:ring-ring">
                              {lead.assigned_user_name ? (
                                <div className="flex items-center gap-1.5 p-1 rounded-md hover:bg-muted/60 transition-colors">
                                  <div
                                    className="w-4 h-4 rounded-full flex items-center justify-center text-[10px] font-bold text-white shrink-0 shadow-2xs"
                                    style={{ backgroundColor: lead.assigned_user_color || "#3b82f6" }}
                                  >
                                    {lead.assigned_user_name.charAt(0)}
                                  </div>
                                  <span className="text-[11px] font-medium text-foreground truncate max-w-full">
                                    {lead.assigned_user_name}
                                  </span>
                                  <ChevronDown className="w-2.5 h-2.5 opacity-0 group-hover:opacity-100 text-muted-foreground" />
                                </div>
                              ) : (
                                <span className="inline-flex items-center gap-1 text-[10px] text-muted-foreground/60 italic font-mono p-1 rounded hover:bg-muted/60">
                                  <span>Unallocated</span>
                                  <ChevronDown className="w-2.5 h-2.5 opacity-60" />
                                </span>
                              )}
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="start" className="w-48 text-xs max-h-56 overflow-y-auto">
                              <div className="px-2 py-1 text-[10px] font-bold text-muted-foreground uppercase tracking-wider">
                                Reassign Counselor
                              </div>
                              <DropdownMenuItem
                                onClick={() => onInlineUpdate?.(lead.id, "assigned_to", null)}
                                className="cursor-pointer text-xs text-muted-foreground italic"
                              >
                                Unallocated
                              </DropdownMenuItem>
                              {users.map((u) => (
                                <DropdownMenuItem
                                  key={u.id}
                                  onClick={() => onInlineUpdate?.(lead.id, "assigned_to", u.id)}
                                  className={`gap-2 cursor-pointer text-xs ${lead.assigned_to === u.id ? "font-bold bg-primary/10 text-primary" : ""}`}
                                >
                                  <div
                                    className="w-3.5 h-3.5 rounded-full flex items-center justify-center text-[7px] font-bold text-white shrink-0"
                                    style={{ backgroundColor: u.avatar_color }}
                                  >
                                    {u.name.charAt(0)}
                                  </div>
                                  <span className="truncate">{u.name}</span>
                                </DropdownMenuItem>
                              ))}
                            </DropdownMenuContent>
                          </DropdownMenu>
                        ) : lead.assigned_user_name ? (
                          <div className="flex items-center gap-1.5 p-1">
                            <div
                              className="w-4 h-4 rounded-full flex items-center justify-center text-[10px] font-bold text-white shrink-0 shadow-2xs"
                              style={{ backgroundColor: lead.assigned_user_color || "#3b82f6" }}
                            >
                              {lead.assigned_user_name.charAt(0)}
                            </div>
                            <span className="text-[11px] font-medium text-foreground truncate max-w-full">
                              {lead.assigned_user_name}
                            </span>
                          </div>
                        ) : (
                          <span className="text-[10px] text-muted-foreground/60 italic font-mono p-1">
                            Unallocated
                          </span>
                        )}
                      </TableCell>
                    )}

                    {/* Dynamic Columns - Hidden on mobile by default */}
                    {dynamicColumns.map((col) => {
                      const val = lead.raw_attributes[col.key_name];
                      if (col.key_name === "score") {
                        if (isTelecaller) {
                          const scoreNum = Number(val || 0);
                          const colorClass =
                            scoreNum >= 25
                              ? "text-foreground bg-muted/60 border-border/80"
                              : "text-muted-foreground bg-muted/40 border-border/60";
                          return (
                            <TableCell key={col.key_name} className="py-1.5 px-3 border-b border-r border-border last:border-r-0 hidden md:table-cell">
                              <span className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-mono font-bold border ${colorClass}`}>
                                {scoreNum}
                              </span>
                            </TableCell>
                          );
                        }
                        return (
                          <TableCell key={col.key_name} onClick={(e) => e.stopPropagation()} className="py-1.5 px-3 border-b border-r border-border last:border-r-0 hidden md:table-cell">
                            <InlineScoreCell
                              initialScore={Number(val || 0)}
                              onSave={(newScore) => onInlineUpdate?.(lead.id, "score", newScore)}
                            />
                          </TableCell>
                        );
                      }
                      return (
                        <TableCell key={col.key_name} className="py-1.5 px-3 text-muted-foreground text-[13px] tabular-nums border-b border-r border-border last:border-r-0 hidden md:table-cell">
                          {val !== undefined && val !== null && String(val) !== "" ? (
                            <span className="truncate block max-w-full" title={String(val)}>
                              {String(val)}
                            </span>
                          ) : (
                            <span className="text-muted-foreground/30">-</span>
                          )}
                        </TableCell>
                      );
                    })}

                    {/* Row Action Dropdown */}
                    <TableCell className="py-1.5 px-3 text-right border-b border-r border-border last:border-r-0" onClick={(e) => e.stopPropagation()}>
                      <DropdownMenu>
                        <DropdownMenuTrigger
                          className={cn(
                            buttonVariants({ variant: "ghost", size: "icon" }),
                            "h-6.5 w-6.5 cursor-pointer hover:bg-muted text-muted-foreground hover:text-foreground"
                          )}
                        >
                          <MoreHorizontal className="w-3.5 h-3.5" />
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-36 text-xs">
                          <DropdownMenuItem onClick={() => onViewLeadDetails(lead)}>
                            <Eye className="w-3.5 h-3.5 mr-2 text-muted-foreground" />
                            <span>View Profile</span>
                          </DropdownMenuItem>
                          {!isTelecaller && (
                            <DropdownMenuItem onClick={() => onQuickAssignLead(lead)}>
                              <UserCheck className="w-3.5 h-3.5 mr-2 text-muted-foreground" />
                              <span>Assign</span>
                            </DropdownMenuItem>
                          )}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </div>

      {/* Log Call Outcome Modal */}
      <Dialog
        open={Boolean(pendingQuickDisp)}
        onOpenChange={(open) => {
          if (!open && !savingQuickDisp) {
            setPendingQuickDisp(null);
          }
        }}
      >
        <DialogContent className="sm:max-w-md p-0">
          {pendingQuickDisp && (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2 text-sm">
                  <span>Log Call Outcome</span>
                  <span
                    className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-semibold border"
                    style={{
                      backgroundColor: `${pendingQuickDisp.disp.color || "#3b82f6"}15`,
                      borderColor: `${pendingQuickDisp.disp.color || "#3b82f6"}40`,
                      color: pendingQuickDisp.disp.color || "#3b82f6",
                    }}
                  >
                    <span
                      className="w-1.5 h-1.5 rounded-full shrink-0"
                      style={{ backgroundColor: pendingQuickDisp.disp.color || "#3b82f6" }}
                    />
                    <span>{pendingQuickDisp.disp.name}</span>
                  </span>
                </DialogTitle>
                <DialogDescription className="text-xs">
                  {pendingQuickDisp.lead.name} ({pendingQuickDisp.lead.lead_code}) · {formatPhoneDisplay(pendingQuickDisp.lead.phone)}
                </DialogDescription>
              </DialogHeader>

              <div className="p-4 space-y-4 max-h-[70vh] overflow-y-auto">
                {/* Call Verification */}
                <div className="space-y-1.5">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Call Verification
                  </div>
                  <div className="rounded-md border border-border bg-muted/30 px-2.5 py-2 space-y-2">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                        {callSource === "other_phone" ? (
                          <>
                            <Smartphone className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                            <span className="text-xs font-medium text-foreground">Other Phone (Unlinked CallSync)</span>
                            <StatusDotBadge tone="neutral" className="text-[10px] h-5 px-1.5">
                              Links on Save
                            </StatusDotBadge>
                          </>
                        ) : effectiveLinkedCall ? (
                          <>
                            {isCallInbound(effectiveLinkedCall) ? (
                              <PhoneIncoming className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                            ) : (
                              <PhoneOutgoing className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                            )}
                            <StatusDotBadge
                              tone={
                                effectiveDurationTier === "unanswered" || effectiveDurationTier === "short_drop"
                                  ? "warning"
                                  : "positive"
                              }
                              className="text-[10px] h-5 px-1.5"
                            >
                              {effectiveDurationTier === "unanswered"
                                ? "No Answer · 0s"
                                : effectiveDurationTier === "short_drop"
                                ? `Short Drop · ${effectiveLinkedCall.duration_sec}s`
                                : `Talk ${formatCallDuration(Number(effectiveLinkedCall.duration_sec || 0))}`}
                            </StatusDotBadge>
                            <span className="text-xs text-foreground truncate max-w-[120px]">
                              {effectiveLinkedCall.caller_name || "Unknown"}
                            </span>
                            <span className="text-[11px] text-muted-foreground tabular-nums">
                              {formatCallTimeAgo(effectiveLinkedCall.call_timestamp)}
                            </span>
                          </>
                        ) : (
                          <>
                            <Clock className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                            <span className="text-xs text-muted-foreground">
                              {refreshingCalls
                                ? "Checking CallSync..."
                                : recentCalls.length === 0
                                ? "Waiting for CallSync / No recent call"
                                : "Waiting for CallSync (no unlogged call)"}
                            </span>
                          </>
                        )}
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        {callSource === "callsync" && recentCalls.length > (effectiveLinkedCall ? 1 : 0) && (
                          <button
                            type="button"
                            onClick={() => setShowCallSwitcher((prev) => !prev)}
                            className="h-6 px-2 rounded-md border border-border bg-background hover:bg-muted text-[11px] font-medium text-foreground cursor-pointer transition-colors"
                          >
                            {showCallSwitcher ? "Close" : "Change"}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => fetchQuickCalls(pendingQuickDisp.lead)}
                          disabled={refreshingCalls}
                          title="Refresh recent synced calls"
                          aria-label="Refresh recent synced calls"
                          className="h-6 w-6 rounded-md border border-border bg-background hover:bg-muted flex items-center justify-center text-muted-foreground hover:text-foreground cursor-pointer transition-colors disabled:opacity-50"
                        >
                          <RotateCw className={cn("w-3 h-3", refreshingCalls && "animate-spin")} />
                        </button>
                        {unlinkedCalls.length > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              setCallSource((prev) => (prev === "other_phone" ? "callsync" : "other_phone"));
                              setShowCallSwitcher(false);
                            }}
                            className={cn(
                              "h-6 px-2 rounded-md border text-[11px] font-medium flex items-center gap-1 cursor-pointer transition-colors",
                              callSource === "other_phone"
                                ? "bg-foreground text-background border-foreground hover:bg-foreground/90"
                                : "bg-background border-border text-muted-foreground hover:text-foreground"
                            )}
                            title="Link an unlinked phone number from your last 24h CallSync log"
                          >
                            <Smartphone className="w-3 h-3" />
                            <span>Other Phone ({unlinkedCalls.length})</span>
                          </button>
                        )}
                      </div>
                    </div>

                    {callSource === "callsync" && effectiveDurationTier === "short_drop" && effectiveLinkedCall && (
                      <div className="text-[11px] text-muted-foreground flex items-center gap-1.5">
                        <AlertTriangle className="w-3 h-3 shrink-0" />
                        <span>Short connect ({effectiveLinkedCall.duration_sec}s) — accidental drop or voicemail?</span>
                      </div>
                    )}

                    {callSource === "other_phone" && unlinkedCalls.length > 0 && (
                      <div className="space-y-1 pt-0.5">
                        <select
                          value={selectedUnlinkedCallId}
                          onChange={(e) => setSelectedUnlinkedCallId(e.target.value)}
                          aria-label="Select unlinked phone number from your last 24h CallSync log"
                          className="w-full h-7 rounded-md border border-border bg-background px-2 text-[11px] text-foreground focus:outline-none focus:ring-1 focus:ring-ring"
                        >
                          {unlinkedCalls.map((uc: any) => (
                            <option key={uc.id} value={String(uc.id)}>
                              {uc.contact_number} · {uc.call_type} · {formatCallDuration(Number(uc.duration_sec || 0))} · {formatCallTimeAgo(uc.call_timestamp)}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}

                    {showCallSwitcher && callSource === "callsync" && recentCalls.length > 0 && (
                      <div className="pt-1.5 border-t border-border space-y-1 max-h-36 overflow-y-auto animate-in fade-in slide-in-from-top-1 duration-150">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedCallLogId("auto");
                            setShowCallSwitcher(false);
                          }}
                          className={cn(
                            "w-full text-left px-2 py-1 rounded text-[11px] flex items-center justify-between cursor-pointer",
                            selectedCallLogId === "auto" ? "bg-muted font-medium" : "hover:bg-muted/60"
                          )}
                        >
                          <span>Auto-select latest unlogged call</span>
                          {autoSelectedCall && (
                            <span className="text-muted-foreground">
                              {formatCallDuration(Number(autoSelectedCall.duration_sec || 0))} · {formatCallTimeAgo(autoSelectedCall.call_timestamp)}
                            </span>
                          )}
                        </button>
                        {recentCalls.map((c: any) => (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => {
                              setSelectedCallLogId(String(c.id));
                              setShowCallSwitcher(false);
                            }}
                            className={cn(
                              "w-full text-left px-2 py-1 rounded text-[11px] flex items-center justify-between gap-2 cursor-pointer",
                              selectedCallLogId === String(c.id) ? "bg-muted font-medium" : "hover:bg-muted/60"
                            )}
                          >
                            <span className="truncate">
                              {c.caller_name || "Unknown"} · {c.call_type} · {formatCallDuration(Number(c.duration_sec || 0))}
                            </span>
                            <span className="text-muted-foreground shrink-0">
                              {formatCallTimeAgo(c.call_timestamp)}
                            </span>
                          </button>
                        ))}
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedCallLogId("none");
                            setShowCallSwitcher(false);
                          }}
                          className={cn(
                            "w-full text-left px-2 py-1 rounded text-[11px] text-muted-foreground cursor-pointer",
                            selectedCallLogId === "none" ? "bg-muted font-medium text-foreground" : "hover:bg-muted/60"
                          )}
                        >
                          Do not link a CallSync record
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                {/* Sub-Reason / Sub-Disposition Chips */}
                {pendingQuickDisp.disp.sub_dispositions && pendingQuickDisp.disp.sub_dispositions.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Sub-Reason <span className="text-destructive">*</span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {pendingQuickDisp.disp.sub_dispositions.map((sub) => {
                        const isActive = selectedSubDispId === sub.id;
                        return (
                          <button
                            key={sub.id}
                            type="button"
                            onClick={() => setSelectedSubDispId(isActive ? "" : sub.id)}
                            className={cn(
                              "px-2.5 py-1 rounded-full text-xs font-medium border transition-colors cursor-pointer",
                              isActive
                                ? "bg-primary text-primary-foreground border-primary shadow-2xs"
                                : "bg-background text-foreground border-border hover:bg-muted"
                            )}
                          >
                            {sub.name}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Callback Date & Time */}
                <div className="space-y-1.5">
                  <label
                    htmlFor="quick-disp-callback"
                    className={cn(
                      "flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider",
                      pendingQuickDisp.disp.requires_callback ? "text-amber-600 dark:text-amber-400" : "text-muted-foreground"
                    )}
                  >
                    <Calendar className="w-3 h-3" />
                    <span>
                      Callback Date &amp; Time
                      {pendingQuickDisp.disp.requires_callback ? " *" : " (Optional)"}
                    </span>
                  </label>
                  <Input
                    id="quick-disp-callback"
                    type="datetime-local"
                    value={callbackDate}
                    onChange={(e) => setCallbackDate(e.target.value)}
                    required={Boolean(pendingQuickDisp.disp.requires_callback)}
                    className={cn(
                      "h-8 text-xs",
                      pendingQuickDisp.disp.requires_callback && !callbackDate
                        ? "border-amber-500/70 ring-1 ring-amber-500/30"
                        : ""
                    )}
                  />
                </div>

                {/* Call Notes */}
                <div className="space-y-1.5">
                  <label
                    htmlFor="quick-disp-notes"
                    className="block text-[11px] font-semibold uppercase tracking-wider text-muted-foreground"
                  >
                    Call Notes
                  </label>
                  <Textarea
                    id="quick-disp-notes"
                    value={callNotes}
                    onChange={(e) => setCallNotes(e.target.value)}
                    placeholder="Add context from the call..."
                    rows={3}
                    className="text-xs resize-none"
                  />
                </div>
              </div>

              <DialogFooter className="gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={savingQuickDisp}
                  onClick={() => setPendingQuickDisp(null)}
                >
                  Cancel
                </Button>
                <Button
                  type="button"
                  size="sm"
                  disabled={savingQuickDisp}
                  onClick={handleSaveQuickDisp}
                >
                  {savingQuickDisp && <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />}
                  Save Outcome
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
