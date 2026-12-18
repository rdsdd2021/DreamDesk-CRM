"use client";

import React from "react";
import { Lead, User, Campaign } from "@/types/crm";
import { SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { Badge } from "@/components/ui/badge";
import { StatusDotBadge } from "@/components/ui/StatusDotBadge";
import { InfoTip } from "@/components/ui/InfoTip";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { appToast } from "@/components/ui/FeedbackProvider";
import { LeadImpactPreview } from "@/components/crm/ChangeImpactWarningModal";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Phone,
  Mail,
  Calendar,
  UserCheck,
  Tag,
  Clock,
  MessageSquare,
  PhoneCall,
  Target,
  CheckCircle2,
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  Copy,
  Check,
  RotateCw,
  Bookmark,
  Plus,
  Lock,
  ShieldAlert,
  Eye,
  Loader2,
} from "lucide-react";

export interface LeadDrawerHeaderProps {
  lead: Lead;
  users: User[];
  campaigns: Campaign[];
  currentUser?: User | null;
  isExemptRole: boolean;
  isNavigationLocked: boolean;
  hasPrevLead: boolean;
  hasNextLead: boolean;
  onPrevLead?: () => void;
  onNextLead?: () => void;
  setSlideDirection: (dir: "next" | "prev" | "none") => void;
  displayIndex: string;
  displayTotal: string;
  initials: string;
  stageOptions: string[];
  getStatusTone: (status?: string | null) => "positive" | "warning" | "info" | "danger" | "neutral";
  getDispTone: () => "positive" | "warning" | "info" | "danger" | "neutral";
  onUpdateLeadStatus: (leadId: number, status: string) => void;
  onAssignLead: (leadId: number, userId: string) => void;
  handleCampaignChange: (val: string) => void;
  updatingCampaign: boolean;
  fetchActivities: (leadId: number) => void;
  fetchLockStatus: () => void;
  setPendingImpact: React.Dispatch<
    React.SetStateAction<{
      action: "campaign_change" | "assign_change";
      targetLabel: string;
      preview: LeadImpactPreview;
      onConfirm: () => Promise<void>;
    } | null>
  >;
  isDialing: boolean;
  handleStartCall: (contactId?: string) => void;
  handleWhatsAppContact: (phone?: string) => void;
  onOpenWhatsAppPrimary: () => void;
  onToggleAddContact: () => void;
  successToast: boolean;
  toastMessage: string;
  onViewCallback: () => void;
  unmaskedPhone: string | null;
  isUnmasking: boolean;
  handleUnmaskPhone: () => void;
  copiedField: string | null;
  handleCopyText: (text: string, fieldName: string) => void;
  leadLockInfo: {
    isLocked: boolean;
    daysRemaining?: number;
    counselorName?: string;
  } | null;
  leadTags: string[];
  switchingContactId: string | null;
  handlePromoteContact: (contactId: string) => void;
  handleSetWhatsAppContact: (contactId: string) => void;
}

export function LeadDrawerHeader({
  lead,
  users,
  campaigns,
  currentUser,
  isExemptRole,
  isNavigationLocked,
  hasPrevLead,
  hasNextLead,
  onPrevLead,
  onNextLead,
  setSlideDirection,
  displayIndex,
  displayTotal,
  initials,
  stageOptions,
  getStatusTone,
  getDispTone,
  onUpdateLeadStatus,
  onAssignLead,
  handleCampaignChange,
  updatingCampaign,
  fetchActivities,
  fetchLockStatus,
  setPendingImpact,
  isDialing,
  handleStartCall,
  handleWhatsAppContact,
  onOpenWhatsAppPrimary,
  onToggleAddContact,
  successToast,
  toastMessage,
  onViewCallback,
  unmaskedPhone,
  isUnmasking,
  handleUnmaskPhone,
  copiedField,
  handleCopyText,
  leadLockInfo,
  leadTags,
  switchingContactId,
  handlePromoteContact,
  handleSetWhatsAppContact,
}: LeadDrawerHeaderProps) {
  return (
    <aside className="w-full md:w-[300px] lg:w-[320px] shrink-0 max-h-[42vh] md:max-h-none border-b md:border-b-0 md:border-r border-border bg-muted/20 overflow-y-auto p-3.5 space-y-3">
      {/* Top Metadata & Lead Stepper Row */}
      <div className="flex items-center justify-between gap-2 pr-9 md:pr-0">
        <span className="font-mono text-[11px] font-medium text-foreground bg-background border border-border px-1.5 py-0.5 rounded-md shrink-0 select-all tabular-nums">
          {lead.lead_code}
        </span>

        {onPrevLead && onNextLead && (
          <div
            className={cn(
              "flex items-center gap-0.5 rounded-md border bg-background px-0.5 py-0.5 shrink-0 whitespace-nowrap transition-colors",
              isNavigationLocked ? "border-foreground/40 ring-1 ring-foreground/15" : "border-border"
            )}
          >
            <Button
              variant="ghost"
              size="icon"
              className="h-6 w-6 rounded-md hover:bg-muted shrink-0 text-muted-foreground hover:text-foreground cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed transition-all duration-150 active:scale-[0.97]"
              disabled={!hasPrevLead || isNavigationLocked}
              onClick={() => {
                if (isNavigationLocked) {
                  appToast.error("Please save or log the call outcome before navigating.");
                  return;
                }
                setSlideDirection("prev");
                onPrevLead();
              }}
              title={
                isNavigationLocked
                  ? "Save outcome to unlock navigation"
                  : "Previous Lead (Shortcut: [ or Alt+Left)"
              }
              aria-label="Previous Lead"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </Button>
            <span className="text-[11px] text-muted-foreground px-1.5 tabular-nums font-medium select-none whitespace-nowrap">
              {displayIndex} / {displayTotal}
            </span>
            <Button
              variant="ghost"
              size="icon"
              className="h-6 w-6 rounded-md hover:bg-muted shrink-0 text-muted-foreground hover:text-foreground cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed transition-all duration-150 active:scale-[0.97]"
              disabled={!hasNextLead || isNavigationLocked}
              onClick={() => {
                if (isNavigationLocked) {
                  appToast.error("Please save or log the call outcome before navigating.");
                  return;
                }
                setSlideDirection("next");
                onNextLead();
              }}
              title={
                isNavigationLocked
                  ? "Save outcome to unlock navigation"
                  : "Next Lead (Shortcut: ] or Alt+Right)"
              }
              aria-label="Next Lead"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </Button>
          </div>
        )}
      </div>

      {/* Compact Identity Header */}
      <div
        key={lead.id}
        className="flex items-start justify-between gap-2.5 animate-in fade-in duration-150"
      >
        <div className="flex items-start gap-2.5 min-w-0 flex-1">
          <div className="w-11 h-11 md:w-9 md:h-9 rounded-lg bg-background text-foreground font-semibold text-sm md:text-xs flex items-center justify-center border border-border shrink-0">
            {initials}
          </div>
          <div className="min-w-0 flex-1 space-y-1">
            <SheetTitle className="text-base md:text-[15px] font-semibold tracking-tight text-foreground leading-snug truncate">
              {lead.name || "Student Profile"}
            </SheetTitle>
            <SheetDescription className="sr-only">
              Lead record details, call outcome logger, timeline, and attributes for{" "}
              {lead.name || lead.lead_code}.
            </SheetDescription>
            <div className="flex items-center gap-1.5 flex-wrap">
              <StatusDotBadge
                tone={getStatusTone(lead.status)}
                className="h-6 md:h-5 px-2 md:px-1.5 text-xs md:text-[11px]"
              >
                <span>{lead.status || "New"}</span>
              </StatusDotBadge>
              {(lead.attempt_count || 0) > 0 && (
                <StatusDotBadge
                  tone={(lead.attempt_count || 0) >= 3 ? "danger" : "warning"}
                  className="h-6 md:h-5 px-2 md:px-1.5 text-xs md:text-[11px] tabular-nums"
                  title={`${lead.attempt_count} dial attempt(s)`}
                >
                  <span>Att {lead.attempt_count || 0}/3</span>
                </StatusDotBadge>
              )}
            </div>
          </div>
        </div>

        {/* Mobile Stage & Campaign beside Candidate Name */}
        <div className="flex md:hidden flex-col items-end gap-1 shrink-0 max-w-[44%]">
          {isExemptRole ? (
            <Select
              value={lead.status || "New"}
              onValueChange={(val) => {
                if (val) {
                  onUpdateLeadStatus(lead.id, val);
                  setTimeout(() => fetchActivities(lead.id), 350);
                }
              }}
            >
              <SelectTrigger className="h-7 px-2 text-[11px] font-medium rounded-md border-border bg-background max-w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {stageOptions.map((s) => (
                  <SelectItem key={s} value={s} className="text-xs">
                    {s}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : (
            <Badge
              variant="outline"
              className="h-6 px-2 text-[11px] font-medium border-border bg-background truncate max-w-full"
            >
              <Tag className="w-3 h-3 mr-1 text-muted-foreground shrink-0" />
              <span className="truncate">{lead.status || "New"}</span>
            </Badge>
          )}
          {isExemptRole ? (
            <Select
              value={lead.campaign_id || "unassigned"}
              onValueChange={(val) => {
                if (val !== null) handleCampaignChange(val);
              }}
              disabled={updatingCampaign}
            >
              <SelectTrigger className="h-7 px-2 text-[11px] font-medium rounded-md border-border bg-background max-w-full">
                <SelectValue placeholder="Campaign" className="min-w-0 overflow-hidden">
                  <span className="truncate">
                    {campaigns.find((c) => c.id === lead.campaign_id)?.name ||
                      (lead as any).campaign_name ||
                      "No Campaign"}
                  </span>
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="unassigned" className="text-xs text-muted-foreground">
                  None (Unattributed)
                </SelectItem>
                {campaigns.map((c) => (
                  <SelectItem key={c.id} value={c.id} className="text-xs">
                    {c.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : (
            <Badge
              variant="secondary"
              className="h-6 px-2 text-[11px] font-normal truncate max-w-full"
            >
              <Target className="w-3 h-3 mr-1 text-muted-foreground shrink-0" />
              <span className="truncate">
                {campaigns.find((c) => c.id === lead.campaign_id)?.name ||
                  (lead as any).campaign_name ||
                  "Unattributed"}
              </span>
            </Badge>
          )}
        </div>
      </div>

      {/* Compact 4-Button Quick Action Strip */}
      <div className="grid grid-cols-4 gap-2 md:gap-1.5">
        <Button
          type="button"
          size="sm"
          onClick={() => handleStartCall()}
          disabled={isDialing || !lead.phone}
          aria-label="Call student"
          title="Call Student"
          className="h-10 md:h-7 px-2 rounded-md bg-foreground hover:bg-foreground/90 text-background shadow-none gap-1.5 md:gap-1 text-xs md:text-[11px] font-medium cursor-pointer transition-all duration-150 active:scale-[0.97]"
        >
          {isDialing ? (
            <Loader2 className="w-3.5 h-3.5 md:w-3 md:h-3 animate-spin" />
          ) : (
            <PhoneCall className="w-3.5 h-3.5 md:w-3 md:h-3" />
          )}
          <span>Call</span>
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={!lead.phone}
          onClick={onOpenWhatsAppPrimary}
          aria-label="WhatsApp student"
          title="WhatsApp Student"
          className="h-10 md:h-7 px-2 rounded-md border-border text-foreground bg-background hover:bg-muted shadow-none gap-1.5 md:gap-1 text-xs md:text-[11px] font-medium cursor-pointer transition-all duration-150 active:scale-[0.97]"
        >
          <MessageSquare className="w-3.5 h-3.5 md:w-3 md:h-3" />
          <span>WA</span>
        </Button>
        {lead.email ? (
          <a
            href={`mailto:${lead.email}`}
            className="inline-flex items-center justify-center gap-1.5 md:gap-1 h-10 md:h-7 px-2 rounded-md text-xs md:text-[11px] font-medium border border-border bg-background hover:bg-muted text-foreground transition-all duration-150 active:scale-[0.97]"
            title={`Email ${lead.email}`}
          >
            <Mail className="w-3.5 h-3.5 md:w-3 md:h-3 text-muted-foreground" />
            <span>Email</span>
          </a>
        ) : (
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled
            className="h-10 md:h-7 px-2 rounded-md border-border bg-background text-muted-foreground shadow-none gap-1.5 md:gap-1 text-xs md:text-[11px] font-medium"
          >
            <Mail className="w-3.5 h-3.5 md:w-3 md:h-3" />
            <span>Email</span>
          </Button>
        )}
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={onToggleAddContact}
          className="h-10 md:h-7 px-2 rounded-md border-border text-foreground bg-background hover:bg-muted shadow-none gap-1.5 md:gap-1 text-xs md:text-[11px] font-medium cursor-pointer transition-all duration-150 active:scale-[0.97]"
          title="Add alternate phone number"
        >
          <Plus className="w-3.5 h-3.5 md:w-3 md:h-3" />
          <span>Add #</span>
        </Button>
      </div>

      {/* Inline Confirmation Toast & Status Banners */}
      {successToast && (
        <div className="px-2.5 py-2 rounded-md bg-background border border-border text-foreground text-xs font-medium flex items-center gap-2 animate-in fade-in slide-in-from-top-1 duration-150">
          <CheckCircle2 className="w-3.5 h-3.5 text-foreground shrink-0" />
          <span className="leading-snug">{toastMessage}</span>
        </div>
      )}

      {isNavigationLocked && (
        <div className="px-2.5 py-1.5 rounded-md bg-background border border-foreground/30 text-foreground text-[11px] flex items-center gap-1.5">
          <Lock className="w-3 h-3 text-muted-foreground shrink-0" />
          <span className="font-medium">Outcome required to unlock navigation</span>
        </div>
      )}

      {lead.is_reassigned && (
        <div className="px-2.5 py-2 rounded-md bg-background border border-border text-foreground text-[11px] space-y-1">
          <div className="flex items-center justify-between gap-1.5 flex-wrap">
            <span className="font-medium flex items-center gap-1">
              <RotateCw className="w-3 h-3 text-muted-foreground shrink-0" />
              <span>Reassigned (Uncalled)</span>
            </span>
            {lead.previous_disposition_name && (
              <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-muted text-foreground">
                Prev: {lead.previous_disposition_name}
              </span>
            )}
          </div>
          {lead.previous_counselor_name && (
            <div className="text-muted-foreground">From {lead.previous_counselor_name}</div>
          )}
          {lead.previous_notes && (
            <p className="text-muted-foreground line-clamp-2 leading-snug">
              Last note: {lead.previous_notes}
            </p>
          )}
        </div>
      )}

      {lead.callback_at && (
        <div className="px-2.5 py-2 rounded-md bg-background border border-border text-foreground text-[11px] flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0 tabular-nums">
            <Clock className="w-3 h-3 text-muted-foreground shrink-0" />
            <span className="truncate">
              Callback:{" "}
              <strong className="font-medium">
                {new Date(lead.callback_at).toLocaleString([], {
                  dateStyle: "medium",
                  timeStyle: "short",
                })}
              </strong>
            </span>
          </div>
          <button
            type="button"
            onClick={onViewCallback}
            className="text-[11px] font-medium text-muted-foreground hover:text-foreground cursor-pointer shrink-0"
          >
            View
          </button>
        </div>
      )}

      {lead.pending_call_disposition && (
        <div className="px-2.5 py-2 rounded-md bg-background border border-border text-foreground text-[11px] flex items-start gap-1.5 leading-snug">
          <AlertCircle className="w-3.5 h-3.5 shrink-0 text-muted-foreground mt-0.5" />
          <span>
            <strong>Pending Disposition:</strong> {lead.pending_call_disposition.call_type} call (
            {lead.pending_call_disposition.duration_sec}s on{" "}
            {lead.pending_call_disposition.matched_label || "Primary"}) has no saved outcome.
          </span>
        </div>
      )}

      {/* Pinned Attribute Rows (icon | label | value) */}
      <div className="pt-1 border-t border-border divide-y divide-border/60">
        {/* Disposition */}
        <div className="py-3 md:py-2 grid grid-cols-[100px_1fr] items-start gap-2 text-sm md:text-xs">
          <span className="flex items-center gap-1.5 text-muted-foreground pt-0.5">
            <CheckCircle2 className="w-4 h-4 md:w-3.5 md:h-3.5 text-muted-foreground/80 shrink-0" />
            <span>Disposition</span>
          </span>
          <div className="min-w-0 space-y-1">
            {lead.disposition_name ? (
              <StatusDotBadge
                tone={getDispTone()}
                className="max-w-full h-7 md:h-5 text-xs md:text-[11px]"
              >
                <span className="truncate">{lead.disposition_name}</span>
              </StatusDotBadge>
            ) : (
              <span className="text-sm md:text-[13px] text-muted-foreground">—</span>
            )}
            {lead.sub_disposition_name && (
              <div
                className="text-xs md:text-[11px] text-muted-foreground truncate"
                title={lead.sub_disposition_name}
              >
                {lead.sub_disposition_name}
              </div>
            )}
          </div>
        </div>

        {/* Primary Phone */}
        <div className="py-3 md:py-2 grid grid-cols-[100px_1fr] items-start gap-2 text-sm md:text-xs">
          <span className="flex items-center gap-1.5 text-muted-foreground pt-0.5">
            <Phone className="w-4 h-4 md:w-3.5 md:h-3.5 text-muted-foreground/80 shrink-0" />
            <span className="truncate">{lead.phone_label || "Phone"}</span>
          </span>
          <div className="min-w-0 space-y-1">
            <div className="flex items-center justify-between gap-1">
              <span className="text-sm md:text-[13px] font-medium text-foreground tabular-nums truncate">
                {unmaskedPhone || lead.phone || "—"}
              </span>
              <div className="flex items-center gap-0.5 shrink-0">
                {(currentUser?.role === "admin" || currentUser?.role === "team_lead") &&
                  !unmaskedPhone &&
                  lead.phone && (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={handleUnmaskPhone}
                      disabled={isUnmasking}
                      className="h-8 md:h-6 px-2 md:px-1.5 text-xs md:text-[11px] font-medium text-muted-foreground hover:text-foreground gap-1 cursor-pointer"
                      title="Unmask raw phone for compliance"
                    >
                      {isUnmasking ? (
                        <Loader2 className="w-3.5 h-3.5 md:w-3 md:h-3 animate-spin" />
                      ) : (
                        <Eye className="w-3.5 h-3.5 md:w-3 md:h-3" />
                      )}
                      <span>Reveal</span>
                    </Button>
                  )}
                {(currentUser?.role === "admin" || unmaskedPhone) && lead.phone && (
                  <Button
                    size="icon"
                    variant="ghost"
                    onClick={() => handleCopyText(unmaskedPhone || lead.phone!, "phone")}
                    className="h-8 w-8 md:h-6 md:w-6 cursor-pointer text-muted-foreground hover:text-foreground"
                    title="Copy Phone"
                    aria-label="Copy Phone"
                  >
                    {copiedField === "phone" ? (
                      <Check className="w-3.5 h-3.5 md:w-3 md:h-3 text-foreground animate-action-pop" />
                    ) : (
                      <Copy className="w-3.5 h-3.5 md:w-3 md:h-3" />
                    )}
                  </Button>
                )}
              </div>
            </div>
            <span className="inline-block text-[10px] text-muted-foreground bg-background border border-border rounded px-1 py-0">
              Primary
            </span>
          </div>
        </div>

        {/* Email (hidden on mobile when empty) */}
        <div
          className={cn(
            "py-3 md:py-2 grid grid-cols-[100px_1fr] items-center gap-2 text-sm md:text-xs",
            !lead.email && "hidden md:grid"
          )}
        >
          <span className="flex items-center gap-1.5 text-muted-foreground">
            <Mail className="w-4 h-4 md:w-3.5 md:h-3.5 text-muted-foreground/80 shrink-0" />
            <span>Email</span>
          </span>
          <div className="min-w-0 flex items-center justify-between gap-1">
            <span
              className="text-sm md:text-[13px] text-foreground truncate"
              title={lead.email || undefined}
            >
              {lead.email || "—"}
            </span>
            {lead.email && (
              <Button
                size="icon"
                variant="ghost"
                onClick={() => handleCopyText(lead.email!, "email")}
                className="h-8 w-8 md:h-6 md:w-6 shrink-0 cursor-pointer text-muted-foreground hover:text-foreground"
                title="Copy Email"
                aria-label="Copy Email"
              >
                {copiedField === "email" ? (
                  <Check className="w-3.5 h-3.5 md:w-3 md:h-3 text-foreground animate-action-pop" />
                ) : (
                  <Copy className="w-3.5 h-3.5 md:w-3 md:h-3" />
                )}
              </Button>
            )}
          </div>
        </div>

        {/* Assigned Counselor (hidden on mobile for counselors) */}
        <div
          className={cn(
            "py-3 md:py-2 grid grid-cols-[100px_1fr] items-start gap-2 text-sm md:text-xs",
            !isExemptRole && "hidden md:grid"
          )}
        >
          <span className="flex items-center gap-1.5 text-muted-foreground pt-1.5">
            <UserCheck className="w-3.5 h-3.5 text-muted-foreground/80 shrink-0" />
            <span>Counselor</span>
          </span>
          <div className="min-w-0 space-y-1">
            <Select
              value={lead.assigned_to || "unassigned"}
              disabled={!isExemptRole && Boolean(leadLockInfo?.isLocked)}
              onValueChange={async (val) => {
                if (val !== null && isExemptRole) {
                  const targetUserId = val === "unassigned" ? null : val;
                  const assignArg = val === "unassigned" ? "" : val;
                  const targetLabel =
                    val === "unassigned"
                      ? "Unassigned Pool"
                      : users.find((u) => u.id === val)?.name || "Selected Counselor";

                  const applyAssign = async () => {
                    onAssignLead(lead.id, assignArg);
                    setTimeout(() => {
                      fetchActivities(lead.id);
                      fetchLockStatus();
                    }, 400);
                  };

                  try {
                    const res = await fetch("/api/leads/impact-preview", {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({
                        action: "assign_change",
                        lead_ids: [lead.id],
                        target_user_id: targetUserId,
                      }),
                    });
                    if (res.ok) {
                      const preview: LeadImpactPreview = await res.json();
                      if (preview.has_clashes) {
                        setPendingImpact({
                          action: "assign_change",
                          targetLabel,
                          preview,
                          onConfirm: applyAssign,
                        });
                        return;
                      }
                    }
                  } catch (err) {
                    console.error("Impact preview failed, proceeding:", err);
                  }

                  await applyAssign();
                }
              }}
            >
              <SelectTrigger
                className={cn(
                  "w-full max-w-full min-w-0 overflow-hidden h-7 text-xs rounded-md border-border bg-background font-medium px-2",
                  (!isExemptRole || leadLockInfo?.isLocked) &&
                    !isExemptRole &&
                    "opacity-75 cursor-not-allowed bg-muted/30"
                )}
              >
                <SelectValue className="min-w-0 overflow-hidden">
                  <span className="truncate">
                    {users.find((u) => u.id === lead.assigned_to)?.name || "Unassigned Pool"}
                  </span>
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="unassigned" className="text-xs">
                  Unassigned Pool
                </SelectItem>
                {users.map((u) => (
                  <SelectItem key={u.id} value={u.id} className="text-xs">
                    {u.name} ({u.role.replace("_", " ")})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {leadLockInfo?.isLocked && (
              <p className="text-[11px] text-muted-foreground leading-snug flex items-start gap-1">
                {isExemptRole ? (
                  <ShieldAlert className="w-3 h-3 shrink-0 mt-0.5" />
                ) : (
                  <Lock className="w-3 h-3 shrink-0 mt-0.5" />
                )}
                <span className="inline-flex items-center gap-1 flex-wrap">
                  <span>
                    {isExemptRole
                      ? `Locked ${leadLockInfo.daysRemaining}d (${leadLockInfo.counselorName}) — override active.`
                      : `Locked ${leadLockInfo.daysRemaining}d under 7-day policy (${leadLockInfo.counselorName}).`}
                  </span>
                  <InfoTip
                    label="7-Day Ownership Lock"
                    description="Locks this lead to its assigned counselor for 7 days after activity so other counselors cannot reassign it. Supervisors and admins can override the lock."
                  />
                </span>
              </p>
            )}
          </div>
        </div>

        {/* Admission Stage (moved to header on mobile) */}
        <div className="hidden md:grid py-2 grid-cols-[100px_1fr] items-start gap-2 text-xs">
          <span className="flex items-center gap-1.5 text-muted-foreground pt-1.5">
            <Tag className="w-3.5 h-3.5 text-muted-foreground/80 shrink-0" />
            <span>Stage</span>
          </span>
          <div className="min-w-0 space-y-1">
            <Select
              value={lead.status || "New"}
              disabled={!isExemptRole}
              onValueChange={(val) => {
                if (val) {
                  onUpdateLeadStatus(lead.id, val);
                  setTimeout(() => fetchActivities(lead.id), 350);
                }
              }}
            >
              <SelectTrigger
                className={cn(
                  "h-7 text-xs rounded-md border-border bg-background font-medium px-2",
                  !isExemptRole && "opacity-75 cursor-not-allowed bg-muted/30"
                )}
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {stageOptions.map((s) => (
                  <SelectItem key={s} value={s} className="text-xs">
                    {s}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-[11px] text-muted-foreground leading-snug">
              {isExemptRole ? "Supervisor override logged." : "Auto-calculated from call outcomes."}
            </p>
          </div>
        </div>

        {/* Attributed Campaign (moved to header on mobile) */}
        <div className="hidden md:grid py-2 grid-cols-[100px_1fr] items-center gap-2 text-xs">
          <span className="flex items-center gap-1.5 text-muted-foreground">
            <Target className="w-3.5 h-3.5 text-muted-foreground/80 shrink-0" />
            <span>Campaign</span>
          </span>
          <div className="min-w-0">
            <Select
              value={lead.campaign_id || "unassigned"}
              onValueChange={(val) => {
                if (val !== null) handleCampaignChange(val);
              }}
              disabled={updatingCampaign || !isExemptRole}
            >
              <SelectTrigger className="w-full max-w-full min-w-0 overflow-hidden h-7 text-xs rounded-md border-border bg-background font-medium px-2">
                <SelectValue placeholder="Select campaign..." className="min-w-0 overflow-hidden">
                  <span className="truncate">
                    {campaigns.find((c) => c.id === lead.campaign_id)?.name ||
                      (lead as any).campaign_name ||
                      "None (Unattributed)"}
                  </span>
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="unassigned" className="text-xs text-muted-foreground">
                  None (Unattributed)
                </SelectItem>
                {campaigns.map((c) => (
                  <SelectItem key={c.id} value={c.id} className="text-xs">
                    {c.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        {/* Enrolled Date (desktop only) */}
        <div className="hidden md:grid py-2 grid-cols-[100px_1fr] items-center gap-2 text-xs">
          <span className="flex items-center gap-1.5 text-muted-foreground">
            <Calendar className="w-3.5 h-3.5 text-muted-foreground/80 shrink-0" />
            <span>Enrolled</span>
          </span>
          <span className="text-[13px] text-foreground tabular-nums">
            {new Date(lead.created_at).toLocaleDateString()}
          </span>
        </div>

        {/* Tags */}
        <div className="py-2 grid grid-cols-[100px_1fr] items-start gap-2 text-xs">
          <span className="flex items-center gap-1.5 text-muted-foreground pt-0.5">
            <Bookmark className="w-3.5 h-3.5 text-muted-foreground/80 shrink-0" />
            <span>Tags</span>
          </span>
          <div className="flex items-center gap-1 flex-wrap min-w-0">
            {leadTags && leadTags.length > 0 ? (
              leadTags.map((t) => (
                <span
                  key={t}
                  className="inline-flex items-center px-1.5 py-0.5 rounded-md text-[11px] font-medium bg-background text-foreground border border-border animate-action-pop"
                >
                  #{t}
                </span>
              ))
            ) : (
              <span className="text-[13px] text-muted-foreground">—</span>
            )}
          </div>
        </div>
      </div>

      {/* Saved Alternate / Guardian Numbers */}
      {lead.alternate_contacts && lead.alternate_contacts.length > 0 && (
        <div className="pt-2 border-t border-border space-y-2">
          <div className="text-xs font-medium text-muted-foreground flex items-center justify-between">
            <span>Alternate Contacts</span>
            <span className="tabular-nums text-[11px]">{lead.alternate_contacts.length}</span>
          </div>
          <div className="space-y-1.5">
            {lead.alternate_contacts.map((cnt) => (
              <div
                key={cnt.id}
                className="p-2 rounded-md border border-border bg-background space-y-1.5"
              >
                <div className="flex items-center justify-between gap-1.5">
                  <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                    <span className="text-[11px] font-medium px-1.5 py-0 rounded bg-muted text-foreground border border-border">
                      {cnt.label}
                    </span>
                    {(cnt.is_whatsapp ||
                      (lead.whatsapp_phone && lead.whatsapp_phone === cnt.phone)) && (
                      <span className="text-[10px] font-medium text-muted-foreground">
                        WA Default
                      </span>
                    )}
                  </div>
                  {cnt.added_by_name && (
                    <span className="text-[10px] text-muted-foreground truncate">
                      by {cnt.added_by_name}
                    </span>
                  )}
                </div>
                <div className="font-mono text-[13px] font-medium text-foreground tabular-nums">
                  {cnt.phone}
                </div>
                <div className="flex items-center gap-1 flex-wrap">
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => handleStartCall(cnt.id)}
                    disabled={isDialing}
                    className="h-6 px-2 text-[11px] font-medium gap-1 bg-foreground hover:bg-foreground/90 text-background rounded-md cursor-pointer"
                  >
                    <PhoneCall className="w-3 h-3" />
                    <span>Call</span>
                  </Button>
                  {cnt.whatsapp_status !== "invalid" ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => handleWhatsAppContact(cnt.phone)}
                      className="h-6 px-2 text-[11px] font-medium gap-1 border-border text-foreground hover:bg-muted rounded-md cursor-pointer"
                    >
                      <MessageSquare className="w-3 h-3" />
                      <span>WA</span>
                    </Button>
                  ) : (
                    <span className="text-[10px] text-muted-foreground px-1.5">No WA</span>
                  )}
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    disabled={switchingContactId === cnt.id}
                    onClick={() => handlePromoteContact(cnt.id)}
                    className="h-6 px-1.5 text-[11px] font-medium text-muted-foreground hover:text-foreground hover:bg-muted rounded-md cursor-pointer"
                  >
                    {switchingContactId === cnt.id ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : (
                      <span>Primary</span>
                    )}
                  </Button>
                  {!(
                    cnt.is_whatsapp ||
                    (lead.whatsapp_phone && lead.whatsapp_phone === cnt.phone)
                  ) && (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={switchingContactId === cnt.id}
                      onClick={() => handleSetWhatsAppContact(cnt.id)}
                      className="h-6 px-1.5 text-[11px] font-medium text-muted-foreground hover:text-foreground hover:bg-muted rounded-md cursor-pointer"
                    >
                      <span>Set WA</span>
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </aside>
  );
}
