"use client";

import { appToast } from "@/components/ui/FeedbackProvider";
import React, { useState, useEffect } from "react";
import { Lead, Disposition, User, SchemaMeta, LeadActivity } from "@/types/crm";
import { Badge } from "@/components/ui/badge";
import { StatusDotBadge } from "@/components/ui/StatusDotBadge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { LeadAiCopilotBar } from "@/components/crm/LeadAiCopilotBar";
import { formatPhoneDisplay } from "@/lib/utils/phoneNormalizer";
import {
  Phone,
  MessageSquare,
  Clock,
  Sparkles,
  ChevronLeft,
  ChevronRight,
  ShieldCheck,
  ShieldAlert,
  Send,
  Calendar,
  CheckCircle2,
  AlertCircle,
  GraduationCap,
  School,
  MapPin,
  Tag,
  BookOpen,
  ArrowRight,
  PhoneCall,
  PhoneOff,
  User as UserIcon,
  Headphones,
  Timer,
  RotateCcw,
  CalendarClock,
  CornerDownRight,
  Loader2,
} from "lucide-react";
import { ApiClient } from "@/lib/api/apiClient";

interface SpeedDialerWorkspaceProps {
  leads: Lead[];
  activeLead: Lead | null;
  onSelectLead: (lead: Lead) => void;
  dispositions: Disposition[];
  users: User[];
  schemaMeta: SchemaMeta[];
  onQuickDispositionChange: (
    leadId: number,
    dispositionId: string,
    extra?: { call_outcome?: string; callback_at?: string; notes?: string; sub_disposition_id?: string }
  ) => void;
  onOpenWhatsApp: (lead: Lead) => void;
  onNextLead: () => void;
  onPrevLead: () => void;
  hasNextLead: boolean;
  hasPrevLead: boolean;
  onLeadUpdated?: (lead: Lead) => void;
}

const PRESET_NOTE_CHIPS = [
  "Parent will visit campus Saturday",
  "Fee structure & scholarship shared",
  "Interested in B.Tech Computer Science",
  "Requested evening callback at 6 PM",
  "Considering multiple colleges",
  "Documents pending for eligibility",
];

export function SpeedDialerWorkspace({
  leads,
  activeLead,
  onSelectLead,
  dispositions,
  users,
  schemaMeta,
  onQuickDispositionChange,
  onOpenWhatsApp,
  onNextLead,
  onPrevLead,
  hasNextLead,
  hasPrevLead,
  onLeadUpdated,
}: SpeedDialerWorkspaceProps) {
  const [remarkText, setRemarkText] = useState("");
  const [savingRemark, setSavingRemark] = useState(false);
  const [activities, setActivities] = useState<LeadActivity[]>([]);
  const [loadingActivities, setLoadingActivities] = useState(false);
  const [mobileTab, setMobileTab] = useState<"queue" | "desk">("queue");

  // Call outcome & retry states
  const [selectedConnectedDispId, setSelectedConnectedDispId] = useState<string>("");
  const [selectedSubDispId, setSelectedSubDispId] = useState<string>("");
  const [callbackDate, setCallbackDate] = useState<string>("");
  const [autoAdvance, setAutoAdvance] = useState<boolean>(true);
  const [savingOutcome, setSavingOutcome] = useState<boolean>(false);
  const [dialingLeadId, setDialingLeadId] = useState<number | null>(null);

  const handleTriggerDial = async (leadId: number, e?: React.MouseEvent) => {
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
      console.error("Dial failed:", err);
      appToast.error(err.message || "Failed to trigger call dialer");
    } finally {
      setDialingLeadId(null);
    }
  };

  const setCallbackInHours = (hours: number) => {
    const d = new Date();
    d.setHours(d.getHours() + hours);
    const iso = new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
    setCallbackDate(iso);
  };

  const setCallbackTomorrow = (hour: number) => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    d.setHours(hour, 0, 0, 0);
    const iso = new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
    setCallbackDate(iso);
  };

  // Fetch recent activities whenever active lead changes
  useEffect(() => {
    if (!activeLead) {
      setActivities([]);
      return;
    }
    setRemarkText("");
    setLoadingActivities(true);
    fetch(`/api/leads/${activeLead.id}/activities`)
      .then((r) => r.json())
      .then((data) => {
        if (Array.isArray(data)) setActivities(data);
      })
      .catch(console.error)
      .finally(() => setLoadingActivities(false));
  }, [activeLead?.id]);

  const handleAddRemark = async (textToAdd?: string) => {
    const content = textToAdd || remarkText.trim();
    if (!content || !activeLead) return;

    setSavingRemark(true);
    try {
      const res = await fetch(`/api/leads/${activeLead.id}/activities`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          activity_type: "note",
          title: "Counselor Consultation Note",
          description: content,
          performed_by_name: activeLead.assigned_user_name || "Counselor",
        }),
      });
      if (!res.ok) throw new Error("Failed to post note");

      // Refetch activities
      const actRes = await fetch(`/api/leads/${activeLead.id}/activities`);
      const actData = await actRes.json();
      if (Array.isArray(actData)) setActivities(actData);
      setRemarkText("");
    } catch (err: any) {
      console.error(err);
    } finally {
      setSavingRemark(false);
    }
  };

  if (!leads || leads.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center p-6 bg-card rounded-lg border border-border shadow-none text-center min-h-[220px]">
        <div className="w-10 h-10 rounded-md bg-muted border border-border flex items-center justify-center text-muted-foreground mb-2">
          <PhoneCall className="w-5 h-5" />
        </div>
        <h3 className="text-[13px] font-medium text-foreground">No students in this dialer queue</h3>
        <p className="text-xs text-muted-foreground max-w-sm mt-1">
          Select another queue or clear your search/filters to populate the dialer with candidates.
        </p>
      </div>
    );
  }

  const currentLead = activeLead || leads[0];
  const currentIndex = leads.findIndex((l) => l.id === currentLead.id);

  // Latest remark from activities
  const latestRemark = activities.find(
    (a) => a.activity_type === "note" || a.activity_type === "call"
  );

  return (
    <div className="space-y-2.5">
      {/* Mobile-Only Segmented Navigation Control */}
      <div className="flex lg:hidden items-center p-1 rounded-md bg-muted/50 border border-border gap-1 text-xs">
        <button
          onClick={() => setMobileTab("queue")}
          className={`flex-1 flex items-center justify-center gap-1.5 h-8 px-3 rounded-md font-medium transition-colors cursor-pointer ${
            mobileTab === "queue"
              ? "bg-card text-foreground border border-border"
              : "text-muted-foreground hover:text-foreground border border-transparent"
          }`}
        >
          <PhoneCall className="w-3.5 h-3.5" />
          <span className="tabular-nums">Queue ({leads.length})</span>
        </button>
        <button
          onClick={() => setMobileTab("desk")}
          className={`flex-1 flex items-center justify-center gap-1.5 h-8 px-3 rounded-md font-medium transition-colors cursor-pointer truncate ${
            mobileTab === "desk"
              ? "bg-card text-foreground border border-border"
              : "text-muted-foreground hover:text-foreground border border-transparent"
          }`}
        >
          <Headphones className="w-3.5 h-3.5 text-muted-foreground" />
          <span className="truncate">Desk: {currentLead.name || "Student"}</span>
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 min-h-[500px] lg:h-[calc(100vh-210px)] lg:max-h-[850px]">
        {/* LEFT COLUMN (4 Cols / 35%): Interactive Dialing Queue */}
        <div className={`lg:col-span-5 xl:col-span-4 flex flex-col bg-card rounded-lg border border-border shadow-none overflow-hidden ${
          mobileTab === "desk" ? "hidden lg:flex" : "flex"
        }`}>
        {/* Queue Header */}
        <div className="px-3 py-2 bg-muted/30 border-b border-border flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <span className="w-1.5 h-1.5 rounded-full bg-foreground/60" />
            <span className="text-xs font-medium text-muted-foreground">
              Queue Roster
            </span>
          </div>
          <Badge variant="outline" className="text-[11px] font-medium tabular-nums border-border bg-background px-1.5 py-0 rounded-md text-muted-foreground">
            {currentIndex + 1} of {leads.length} leads
          </Badge>
        </div>

        {/* Scrollable Queue Lead Cards */}
        <div className="flex-1 overflow-y-auto divide-y divide-border">
          {leads.map((l, idx) => {
            const isSelected = l.id === currentLead.id;
            return (
              <div
                key={l.id}
                onClick={() => {
                  onSelectLead(l);
                  setMobileTab("desk");
                }}
                className={`px-3 py-2 transition-colors cursor-pointer text-xs relative ${
                  isSelected
                    ? "bg-muted/70 border-l-2 border-l-foreground"
                    : "hover:bg-muted/30 border-l-2 border-l-transparent"
                }`}
              >
                <div className="flex items-start justify-between gap-1.5">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="font-medium text-foreground text-[13px] truncate">
                        {l.name || "Unnamed Student"}
                      </span>
                      <span className="text-[11px] tabular-nums text-muted-foreground">
                        {l.lead_code}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5 mt-0.5 text-xs text-muted-foreground">
                      <span className="tabular-nums text-foreground font-medium">{l.phone}</span>
                      {l.raw_attributes?.stream && (
                        <span className="truncate max-w-[120px]">• {String(l.raw_attributes.stream)}</span>
                      )}
                    </div>
                  </div>

                  {/* Actions & Status Badge */}
                  <div className="flex flex-col items-end gap-1 shrink-0">
                    <div className="flex items-center gap-1 flex-wrap">
                      <span
                        className="text-[11px] font-medium px-1.5 py-0.5 rounded-md leading-none"
                        style={{
                          backgroundColor: (l.disposition_color || "#3b82f6") + "18",
                          color: l.disposition_color || "#3b82f6",
                        }}
                      >
                        {l.disposition_name || l.status}
                      </span>
                      {l.attempt_count !== undefined && l.attempt_count > 0 && (
                        <StatusDotBadge tone={l.attempt_count >= 3 ? "danger" : "warning"} className="tabular-nums text-[11px] py-0 px-1.5">
                          Att #{l.attempt_count}/3
                        </StatusDotBadge>
                      )}
                      {l.cooldown_until && new Date(l.cooldown_until) > new Date() && (
                        <StatusDotBadge tone="info" className="text-[11px] py-0 px-1.5">
                          Cool
                        </StatusDotBadge>
                      )}
                    </div>

                    {/* Quick Dial Button */}
                    <div className="flex items-center gap-1 mt-0.5">
                      {l.phone && (
                        <button
                          onClick={(e) => handleTriggerDial(l.id, e)}
                          disabled={dialingLeadId === l.id}
                          className="w-7 h-7 rounded-md bg-background hover:bg-muted text-foreground border border-border flex items-center justify-center transition-colors cursor-pointer"
                          title="Dial softphone via secure intent (C)"
                        >
                          {dialingLeadId === l.id ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            <Phone className="w-3 h-3" />
                          )}
                        </button>
                      )}
                      {l.phone && (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpenWhatsApp(l);
                          }}
                          className="w-7 h-7 rounded-md bg-background hover:bg-muted text-muted-foreground hover:text-foreground border border-border flex items-center justify-center transition-colors cursor-pointer"
                          title="WhatsApp template (W)"
                        >
                          <MessageSquare className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {/* Scheduled Callback indicator if present */}
                {l.callback_at && (
                  <div className="mt-1 flex items-center gap-1 text-[11px] text-muted-foreground bg-muted/40 border border-border px-1.5 py-0.5 rounded-md w-fit tabular-nums">
                    <Clock className="w-2.5 h-2.5" />
                    <span>Callback: {new Date(l.callback_at).toLocaleString([], { dateStyle: "short", timeStyle: "short" })}</span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* RIGHT COLUMN (8 Cols / 65%): Active Consultation Desk */}
      <div className={`lg:col-span-7 xl:col-span-8 flex flex-col bg-card rounded-lg border border-border shadow-none overflow-hidden ${
        mobileTab === "queue" ? "hidden lg:flex" : "flex"
      }`}>
        {/* Desk Top Navigation Bar */}
        <div className="px-3 py-2 bg-card border-b border-border flex items-center justify-between gap-2 sm:gap-2.5">
          {/* Mobile Back Button to Queue */}
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setMobileTab("queue")}
            className="lg:hidden h-8 px-2 text-xs font-medium text-muted-foreground hover:text-foreground gap-1 rounded-md shrink-0 cursor-pointer"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
            <span>Queue</span>
          </Button>

          {/* Student Identity */}
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <div className="w-8 h-8 rounded-md bg-muted text-foreground flex items-center justify-center font-semibold text-xs shrink-0 border border-border">
              {(currentLead.name || "S").charAt(0).toUpperCase()}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 flex-wrap">
                <h3 className="font-semibold text-sm text-foreground truncate">
                  {currentLead.name || "Unnamed Student"}
                </h3>
                <Badge variant="outline" className="tabular-nums text-[11px] text-muted-foreground px-1.5 py-0 rounded-md border-border font-normal">
                  {currentLead.lead_code}
                </Badge>
                {currentLead.attempt_count !== undefined && currentLead.attempt_count > 0 && (
                  <StatusDotBadge tone={currentLead.attempt_count >= 3 ? "danger" : "warning"} className="tabular-nums text-[11px] py-0 px-1.5">
                    Attempt {currentLead.attempt_count}/3
                  </StatusDotBadge>
                )}
                {currentLead.cooldown_until && new Date(currentLead.cooldown_until) > new Date() && (
                  <StatusDotBadge tone="info" className="text-[11px] py-0 px-1.5">
                    Cooldown Active
                  </StatusDotBadge>
                )}
              </div>
              <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <span className="tabular-nums font-medium text-foreground">{formatPhoneDisplay(currentLead.phone)}</span>
                {currentLead.email && <span className="hidden sm:inline truncate max-w-[150px]">• {currentLead.email}</span>}
              </div>
            </div>
          </div>

          {/* Stepper & Dial Controls */}
          <div className="flex items-center gap-1.5 shrink-0">
            {/* Direct Dial Primary CTA */}
            {currentLead.phone && (
              <button
                onClick={(e) => handleTriggerDial(currentLead.id, e)}
                disabled={dialingLeadId === currentLead.id}
                className="h-8 px-2.5 sm:px-3 rounded-md bg-foreground hover:bg-foreground/90 text-background font-medium text-xs flex items-center gap-1.5 transition-colors cursor-pointer"
                title="Dial Phone via secure intent (C)"
              >
                {dialingLeadId === currentLead.id ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Phone className="w-3.5 h-3.5" />
                )}
                <span className="hidden sm:inline">{dialingLeadId === currentLead.id ? "Calling..." : "Call (C)"}</span>
              </button>
            )}

            {/* WhatsApp Template CTA */}
            {currentLead.phone && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => onOpenWhatsApp(currentLead)}
                className="h-8 px-2 sm:px-2.5 text-xs font-medium gap-1.5 rounded-md border-border text-foreground bg-background hover:bg-muted cursor-pointer shadow-none"
                title="Open WhatsApp Template Composer (W)"
              >
                <MessageSquare className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">WhatsApp (W)</span>
              </Button>
            )}

            {/* Next / Previous Lead Stepper */}
            <div className="flex items-center border border-border rounded-md overflow-hidden bg-background">
              <Button
                variant="ghost"
                size="icon"
                disabled={!hasPrevLead}
                onClick={onPrevLead}
                className="h-8 w-8 rounded-none cursor-pointer"
                title="Previous Candidate ([)"
               aria-label="Previous Candidate ([)">
                <ChevronLeft className="w-4 h-4" />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                disabled={!hasNextLead}
                onClick={onNextLead}
                className="h-8 w-8 rounded-none border-l border-border cursor-pointer"
                title="Next Candidate (])"
               aria-label="Next Candidate (])">
                <ChevronRight className="w-4 h-4" />
              </Button>
            </div>
          </div>
        </div>

        {/* Consultation Desk Body */}
        <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
          {/* 4-Card Mini Briefing Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
            <div className="px-3 py-2 rounded-lg border border-border bg-card shadow-none space-y-0.5">
              <span className="text-xs text-muted-foreground">Stream &amp; School</span>
              <p className="font-medium text-foreground truncate text-[13px]" title={currentLead.raw_attributes?.school ? String(currentLead.raw_attributes.school) : undefined}>
                {String(currentLead.raw_attributes?.stream || "Unspecified")}
              </p>
              {currentLead.raw_attributes?.school && (
                <p className="text-[11px] text-muted-foreground truncate" title={String(currentLead.raw_attributes.school)}>
                  {String(currentLead.raw_attributes.school)}
                </p>
              )}
            </div>
            <div className="px-3 py-2 rounded-lg border border-border bg-card shadow-none space-y-0.5">
              <span className="text-xs text-muted-foreground">City / Location</span>
              <p className="font-medium text-foreground truncate text-[13px]">
                {String(currentLead.raw_attributes?.city || "Unknown")}
              </p>
            </div>
            <div className="px-3 py-2 rounded-lg border border-border bg-card shadow-none space-y-0.5">
              <span className="text-xs text-muted-foreground">Lead Score / Marks</span>
              <p className="font-medium text-foreground tabular-nums text-[13px]">
                {currentLead.raw_attributes?.score || "N/A"}%
              </p>
            </div>
            <div className="px-3 py-2 rounded-lg border border-border bg-card shadow-none space-y-0.5">
              <span className="text-xs text-muted-foreground">Assigned Counselor</span>
              <p className="font-medium text-foreground truncate flex items-center gap-1.5 text-[13px]">
                <span
                  className="w-1.5 h-1.5 rounded-full inline-block shrink-0"
                  style={{ backgroundColor: currentLead.assigned_user_color || "#3b82f6" }}
                />
                {currentLead.assigned_user_name || "Unassigned"}
              </p>
            </div>
          </div>

          {/* Pinned Latest Remark Banner */}
          {latestRemark ? (
            <div className="px-3 py-2 rounded-lg bg-muted/30 border border-border text-xs space-y-0.5">
              <div className="flex items-center justify-between text-muted-foreground text-xs">
                <span className="flex items-center gap-1.5 font-medium">
                  <Clock className="w-3.5 h-3.5" />
                  Latest Remark ({latestRemark.performed_by_name || "Counselor"})
                </span>
                <span className="tabular-nums text-[11px]">
                  {new Date(latestRemark.created_at).toLocaleDateString([], { month: "short", day: "numeric" })}
                </span>
              </div>
              <p className="text-foreground leading-snug text-[13px]">
                {latestRemark.description}
              </p>
            </div>
          ) : (
            <div className="px-3 py-1.5 rounded-lg bg-muted/20 border border-border text-xs text-muted-foreground text-center">
              No previous notes logged yet.
            </div>
          )}

          {/* 2-ZONE CALL OUTCOME & DISPOSITION CONTROLLER */}
          <div className="space-y-2.5">
            {/* ZONE 1: UNREACHABLE / MISSED CALL (1-CLICK RETRY LOGGING) */}
            <div className="p-3 rounded-lg bg-card border border-border shadow-none space-y-2">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div
                  className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground"
                  title="Clicking logs an outreach attempt, applies a 3h cooldown, and keeps the lead in the retry queue"
                >
                  <PhoneOff className="w-3.5 h-3.5 text-muted-foreground" />
                  <span>Unreachable (1-Click Attempt + 3h Cooldown)</span>
                </div>
                <label className="flex items-center gap-1.5 text-xs text-muted-foreground cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={autoAdvance}
                    onChange={(e) => setAutoAdvance(e.target.checked)}
                    className="rounded text-foreground focus:ring-ring w-3.5 h-3.5 cursor-pointer"
                  />
                  <span>Auto-next lead</span>
                </label>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                {(dispositions.filter((d) => (d.category_behavior || d.category) === "unreachable" || ["RNR", "BUSY", "SWITCH_OFF", "INVALID_NUM"].includes(d.code)).length > 0
                  ? dispositions.filter((d) => (d.category_behavior || d.category) === "unreachable" || ["RNR", "BUSY", "SWITCH_OFF", "INVALID_NUM"].includes(d.code))
                  : [
                      { id: "disp_rnr", name: "Ringing - No Answer", color: "#f97316" },
                      { id: "disp_busy", name: "Busy / Call Cut", color: "#ea580c" },
                      { id: "disp_switched_off", name: "Switched Off", color: "#fb923c" },
                      { id: "disp_invalid_num", name: "Wrong Number", color: "#94a3b8" },
                    ]
                ).map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => {
                      onQuickDispositionChange(currentLead.id, d.id, { call_outcome: "unreachable" });
                      if (autoAdvance && hasNextLead) {
                        setTimeout(() => onNextLead(), 250);
                      }
                    }}
                    className="h-8 px-2.5 rounded-md text-xs font-medium bg-background hover:bg-muted border border-border text-foreground transition-colors cursor-pointer flex items-center justify-between text-left"
                    title={`Log ${d.name} & advance`}
                  >
                    <span className="truncate">{d.name}</span>
                    <PhoneOff className="w-3 h-3 text-muted-foreground shrink-0 ml-1" />
                  </button>
                ))}
              </div>
            </div>

            {/* ZONE 2: CALL CONNECTED (CONVERSATION OUTCOMES & DISPOSITIONS) */}
            <div className="p-3 rounded-lg bg-card border border-border shadow-none space-y-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                  <PhoneCall className="w-3.5 h-3.5 text-muted-foreground" />
                  <span>Call Connected (Student Conversation)</span>
                </div>
                <span className="text-[11px] text-muted-foreground">Sets stage to Contacted / Progressed</span>
              </div>

              {/* Connected Business Outcomes Chips */}
              <div className="flex flex-wrap gap-1.5">
                {dispositions
                  .filter((d) => d.category !== "unreachable" && !["RNR", "BUSY", "SWITCH_OFF", "INVALID_NUM"].includes(d.code))
                  .slice(0, 8)
                  .map((d) => {
                    const isSelected = selectedConnectedDispId === d.id || (!selectedConnectedDispId && currentLead.disposition_id === d.id);
                    return (
                      <button
                        key={d.id}
                        type="button"
                        onClick={() => {
                          setSelectedConnectedDispId(selectedConnectedDispId === d.id ? "" : d.id);
                          setSelectedSubDispId("");
                        }}
                        className={`h-8 px-2.5 rounded-md text-xs font-medium transition-colors border cursor-pointer flex items-center gap-1.5 ${
                          isSelected
                            ? "border-foreground bg-foreground text-background"
                            : "border-border bg-background hover:bg-muted text-foreground"
                        }`}
                      >
                        <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: isSelected ? "currentColor" : d.color }} />
                        <span>{d.name}</span>
                      </button>
                    );
                  })}
              </div>

              {/* Conditional Sub-disposition chip choices */}
              {(() => {
                const activeObj = dispositions.find((d) => d.id === (selectedConnectedDispId || currentLead.disposition_id));
                if (!activeObj?.sub_dispositions || activeObj.sub_dispositions.length === 0) return null;
                return (
                  <div className="p-2.5 rounded-lg bg-muted/30 border border-border space-y-1.5 animate-in fade-in-50 duration-150">
                    <span className="text-xs font-medium text-muted-foreground flex items-center gap-1">
                      <CornerDownRight className="w-3 h-3" /> Specific Reason / Sub-Outcome
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {activeObj.sub_dispositions.map((sub) => {
                        const isSubSelected = selectedSubDispId === sub.id;
                        return (
                          <button
                            key={sub.id}
                            type="button"
                            onClick={() => setSelectedSubDispId(isSubSelected ? "" : sub.id)}
                            className={`h-7 px-2.5 rounded-md text-xs font-medium border cursor-pointer transition-colors ${
                              isSubSelected
                                ? "bg-foreground text-background border-foreground"
                                : "bg-background border-border text-muted-foreground hover:text-foreground"
                            }`}
                          >
                            {sub.name}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })()}

              {/* Conditional Callback Picker */}
              {(() => {
                const activeObj = dispositions.find((d) => d.id === (selectedConnectedDispId || currentLead.disposition_id));
                if (!activeObj || activeObj.requires_callback !== 1) return null;
                return (
                  <div className="p-2.5 rounded-lg bg-muted/30 border border-border space-y-2 animate-in fade-in-50 duration-150">
                    <div className="flex items-center justify-between text-xs font-medium text-foreground">
                      <span className="flex items-center gap-1 text-muted-foreground">
                        <Clock className="w-3.5 h-3.5" /> Callback Scheduled For
                      </span>
                      {callbackDate && (
                        <span className="tabular-nums text-[11px] text-foreground">{new Date(callbackDate).toLocaleString([], { dateStyle: "short", timeStyle: "short" })}</span>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <button
                        type="button"
                        onClick={() => setCallbackInHours(2)}
                        className="h-7 text-xs px-2.5 rounded-md bg-background hover:bg-muted border border-border text-foreground font-medium cursor-pointer"
                      >
                        +2 Hours
                      </button>
                      <button
                        type="button"
                        onClick={() => setCallbackTomorrow(11)}
                        className="h-7 text-xs px-2.5 rounded-md bg-background hover:bg-muted border border-border text-foreground font-medium cursor-pointer"
                      >
                        Tomorrow 11 AM
                      </button>
                      <button
                        type="button"
                        onClick={() => setCallbackTomorrow(16)}
                        className="h-7 text-xs px-2.5 rounded-md bg-background hover:bg-muted border border-border text-foreground font-medium cursor-pointer"
                      >
                        Tomorrow 4 PM
                      </button>
                      <input
                        type="datetime-local"
                        value={callbackDate}
                        onChange={(e) => setCallbackDate(e.target.value)}
                        className="h-7 text-xs tabular-nums rounded-md border border-border bg-background px-2"
                      />
                    </div>
                  </div>
                );
              })()}

              {/* Consultation Notes adjacent to Connected Outcomes */}
              <div className="pt-2 border-t border-border space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-medium text-muted-foreground">
                    Consultation Notes
                  </label>
                  <span className="text-[11px] text-muted-foreground">Included when saving outcome</span>
                </div>
                <div className="flex flex-wrap gap-1">
                  {PRESET_NOTE_CHIPS.map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      onClick={() => handleAddRemark(chip)}
                      className="text-[11px] px-2 py-0.5 rounded-md bg-muted/40 hover:bg-muted border border-border transition-colors cursor-pointer text-muted-foreground hover:text-foreground font-medium"
                    >
                      + {chip}
                    </button>
                  ))}
                </div>
                <div className="relative">
                  <Textarea
                    placeholder="Type specific discussion notes, scholarship questions, or objections..."
                    value={remarkText}
                    onChange={(e) => setRemarkText(e.target.value)}
                    rows={2}
                    className="text-[13px] rounded-md bg-background border-border resize-none pr-16 shadow-none"
                  />
                  <Button
                    type="button"
                    size="sm"
                    disabled={!remarkText.trim() || savingRemark}
                    onClick={() => handleAddRemark()}
                    className="absolute right-2 bottom-2 h-7 px-2.5 text-xs rounded-md bg-foreground text-background font-medium cursor-pointer"
                  >
                    <Send className="w-3 h-3 mr-1" /> Note
                  </Button>
                </div>
              </div>
            </div>
          </div>

          {/* AI Pre-Call Brief & Notes Parser */}
          <LeadAiCopilotBar
            leadId={currentLead.id}
            notesText={remarkText}
            onApplyParsedNotes={(parsed) => {
              if (parsed.disposition_id) setSelectedConnectedDispId(parsed.disposition_id);
              if (parsed.sub_disposition_id) setSelectedSubDispId(parsed.sub_disposition_id);
              if (parsed.callback_at) setCallbackDate(parsed.callback_at);
              if (parsed.clean_notes) setRemarkText(parsed.clean_notes);
            }}
          />

          {/* Compact Activity History Stream */}
          <div className="space-y-2 pt-2 border-t border-border">
            <span className="text-xs font-medium text-muted-foreground tabular-nums">
              Previous Interactions ({activities.length})
            </span>
            <div className="rounded-lg border border-border bg-card divide-y divide-border max-h-48 overflow-y-auto">
              {activities.length === 0 ? (
                <p className="text-xs text-muted-foreground p-3">No prior history.</p>
              ) : (
                activities.map((act) => (
                  <div
                    key={act.id}
                    className="px-3 py-2 text-xs space-y-0.5 hover:bg-muted/20"
                  >
                    <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                      <span className="font-medium text-foreground text-[13px]">{act.title}</span>
                      <span className="tabular-nums">{new Date(act.created_at).toLocaleString([], { dateStyle: "short", timeStyle: "short" })}</span>
                    </div>
                    {act.description && (
                      <p className="text-muted-foreground text-xs">{act.description}</p>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        {/* Sticky Bottom Save Call Outcome & Advance Bar */}
        {selectedConnectedDispId && (
          <div className="p-2.5 bg-card border-t border-border shrink-0">
            <Button
              size="sm"
              disabled={savingOutcome}
              onClick={() => {
                const targetId = selectedConnectedDispId;
                setSavingOutcome(true);
                onQuickDispositionChange(currentLead.id, targetId, {
                  call_outcome: "answered",
                  callback_at: callbackDate || undefined,
                  sub_disposition_id: selectedSubDispId || undefined,
                  notes: remarkText.trim() || undefined,
                });
                setSelectedConnectedDispId("");
                setSelectedSubDispId("");
                setCallbackDate("");
                setRemarkText("");
                setSavingOutcome(false);
                if (autoAdvance && hasNextLead) {
                  setTimeout(() => onNextLead(), 250);
                }
              }}
              className="w-full h-8 rounded-md font-medium text-xs bg-foreground hover:bg-foreground/90 text-background cursor-pointer shadow-none gap-1.5"
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>Save Call Outcome &amp; Advance</span>
            </Button>
          </div>
        )}

        {/* Mobile Fixed Bottom Calling & Stepper Toolbar */}
        <div className="lg:hidden p-2.5 bg-card border-t border-border flex items-center justify-between gap-2 shrink-0">
          <Button
            variant="outline"
            size="sm"
            disabled={!hasPrevLead}
            onClick={onPrevLead}
            className="h-9 px-3 text-xs font-medium rounded-md border-border cursor-pointer shadow-none"
            title="Previous Student ([)"
          >
            <ChevronLeft className="w-4 h-4 mr-1" />
            <span>Prev</span>
          </Button>

          <div className="flex items-center gap-1.5 flex-1 justify-center">
            {currentLead.phone && (
              <button
                onClick={(e) => handleTriggerDial(currentLead.id, e)}
                disabled={dialingLeadId === currentLead.id}
                className="h-9 px-4 rounded-md bg-foreground active:bg-foreground/90 text-background font-medium text-xs flex items-center justify-center gap-1.5 flex-1 max-w-[140px] cursor-pointer"
                title="Dial Call via secure intent (C)"
              >
                {dialingLeadId === currentLead.id ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Phone className="w-4 h-4" />
                )}
                <span>{dialingLeadId === currentLead.id ? "Calling..." : "Call (C)"}</span>
              </button>
            )}
            {currentLead.phone && (
              <Button
                size="sm"
                variant="outline"
                onClick={() => onOpenWhatsApp(currentLead)}
                className="h-9 px-3 text-xs font-medium gap-1.5 border-border text-foreground bg-background hover:bg-muted rounded-md cursor-pointer shadow-none"
                title="WhatsApp (W)"
              >
                <MessageSquare className="w-4 h-4" />
                <span className="hidden xs:inline">WA</span>
              </Button>
            )}
          </div>

          <Button
            variant="outline"
            size="sm"
            disabled={!hasNextLead}
            onClick={onNextLead}
            className="h-9 px-3 text-xs font-medium rounded-md border-border cursor-pointer shadow-none"
            title="Next Student (])"
          >
            <span>Next</span>
            <ChevronRight className="w-4 h-4 ml-1" />
          </Button>
        </div>
      </div>
    </div>
  </div>
);
}
