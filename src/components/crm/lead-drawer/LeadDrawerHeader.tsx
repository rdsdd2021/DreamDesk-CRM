"use client";

import React, { useMemo, useState } from "react";
import { Lead, User, Campaign, SchemaMeta } from "@/types/crm";
import { SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { StatusDotBadge } from "@/components/ui/StatusDotBadge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { appToast } from "@/components/ui/FeedbackProvider";
import { LeadImpactPreview } from "@/components/crm/ChangeImpactWarningModal";
import {
  Phone,
  Mail,
  Clock,
  MessageSquare,
  PhoneCall,
  CheckCircle2,
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Copy,
  Check,
  Plus,
  Eye,
  Loader2,
  Pencil,
  X,
  Search,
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
  priorityScore?: number;
  schemaMeta?: SchemaMeta[];
  onFieldUpdated?: (field: string, value: string) => void;
}

function ScoreTicks({ score }: { score: number }) {
  const clamped = Math.max(0, Math.min(100, Math.round(score)));
  const filled = Math.round(clamped / 10);
  const barColor =
    clamped >= 70
      ? "bg-emerald-500"
      : clamped >= 40
      ? "bg-amber-400"
      : "bg-[var(--brand-orange)]";

  return (
    <span className="inline-flex items-center gap-1.5" title={`Lead Score: ${clamped}/100`}>
      <span className="inline-flex items-center gap-[2px]" aria-hidden="true">
        {Array.from({ length: 10 }).map((_, i) => (
          <span
            key={i}
            className={cn(
              "w-[3px] h-2.5 rounded-full",
              i < filled ? barColor : "bg-border"
            )}
          />
        ))}
      </span>
      <span className="text-[11px] font-mono font-bold tabular-nums text-foreground">
        {clamped}
      </span>
    </span>
  );
}

export interface LeadPropertiesSectionProps {
  lead: Lead;
  schemaMeta?: SchemaMeta[];
  onFieldUpdated?: (field: string, value: string) => void;
  successToast: boolean;
  toastMessage: string;
  onViewCallback: () => void;
  unmaskedPhone: string | null;
  isUnmasking: boolean;
  handleUnmaskPhone: () => void;
  copiedField: string | null;
  handleCopyText: (text: string, fieldName: string) => void;
  isDialing: boolean;
  handleStartCall: (contactId?: string) => void;
  handleWhatsAppContact: (phone?: string) => void;
  switchingContactId: string | null;
  handlePromoteContact: (contactId: string) => void;
  handleSetWhatsAppContact: (contactId: string) => void;
  onToggleAddContact?: () => void;
}

export function LeadPropertiesSection({
  lead,
  schemaMeta = [],
  onFieldUpdated,
  successToast,
  toastMessage,
  onViewCallback,
  unmaskedPhone,
  isUnmasking,
  handleUnmaskPhone,
  copiedField,
  handleCopyText,
  isDialing,
  handleStartCall,
  handleWhatsAppContact,
  switchingContactId,
  handlePromoteContact,
  handleSetWhatsAppContact,
}: LeadPropertiesSectionProps) {
  const [detailSearch, setDetailSearch] = useState("");
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [draftValue, setDraftValue] = useState("");
  const [savingKey, setSavingKey] = useState<string | null>(null);

  const displayPhone =
    unmaskedPhone ||
    lead.phone ||
    (lead as any).phone_masked ||
    "No phone";

  // Build ordered, compact lead detail entries from schemaMeta + raw_attributes
  // Exclude system-computed "score" since it is already displayed in the top header meter.
  const leadDetailEntries = useMemo(() => {
    const attrs = lead.raw_attributes || {};
    const seen = new Set<string>(["score"]);
    const items: Array<{ key: string; label: string; value: string; editable: boolean }> = [];

    for (const meta of schemaMeta) {
      if (meta.is_visible === 0) continue;
      if (meta.key_name.toLowerCase() === "score") continue;
      const raw = attrs[meta.key_name];
      if (raw === undefined || raw === null || String(raw).trim() === "") continue;
      seen.add(meta.key_name);
      items.push({
        key: meta.key_name,
        label: meta.display_label,
        value: String(raw).trim(),
        editable: true,
      });
    }

    for (const [k, raw] of Object.entries(attrs)) {
      if (seen.has(k) || k.startsWith("_") || k.toLowerCase() === "score") continue;
      if (raw === undefined || raw === null || String(raw).trim() === "") continue;
      const meta = schemaMeta.find((m) => m.key_name === k);
      items.push({
        key: k,
        label: meta ? meta.display_label : k.replace(/_/g, " "),
        value: String(raw).trim(),
        editable: true,
      });
    }

    if (lead.email && String(lead.email).trim() !== "") {
      items.push({
        key: "__email",
        label: "Email",
        value: String(lead.email).trim(),
        editable: false,
      });
    }

    return items;
  }, [lead.raw_attributes, lead.email, schemaMeta]);

  const filteredEntries = useMemo(() => {
    if (!detailSearch.trim()) return leadDetailEntries;
    const q = detailSearch.toLowerCase();
    return leadDetailEntries.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.value.toLowerCase().includes(q)
    );
  }, [leadDetailEntries, detailSearch]);

  const startEdit = (key: string, currentVal: string) => {
    setEditingKey(key);
    setDraftValue(currentVal);
  };

  const cancelEdit = () => {
    setEditingKey(null);
    setDraftValue("");
  };

  const saveEdit = async (key: string) => {
    try {
      setSavingKey(key);
      const res = await fetch(`/api/leads/${lead.id}/field`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ field: key, value: draftValue.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to update field");
      onFieldUpdated?.(key, draftValue.trim());
      appToast.success("Detail updated");
      setEditingKey(null);
      setDraftValue("");
    } catch (err: any) {
      appToast.error(err.message || "Could not update detail");
    } finally {
      setSavingKey(null);
    }
  };

  return (
    <div className="space-y-3.5">
      {/* Feedback Toast */}
      {successToast && (
        <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/25 px-3 py-2 text-xs font-medium text-emerald-700 dark:text-emerald-300 flex items-center gap-2">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          <span className="truncate">{toastMessage}</span>
        </div>
      )}

      {/* Callback Reminder Pill */}
      {lead.callback_at && (
        <button
          type="button"
          onClick={onViewCallback}
          className="w-full text-left rounded-xl bg-amber-500/10 hover:bg-amber-500/15 border border-amber-500/25 px-3 py-2 flex items-center justify-between gap-2 text-xs transition-colors cursor-pointer"
        >
          <span className="flex items-center gap-1.5 text-amber-800 dark:text-amber-200 font-medium truncate">
            <Clock className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">
              {new Date(lead.callback_at).toLocaleString([], {
                month: "short",
                day: "numeric",
                hour: "2-digit",
                minute: "2-digit",
              })}
            </span>
          </span>
          <span className="text-[11px] font-semibold text-amber-700 dark:text-amber-300 shrink-0">
            Callback
          </span>
        </button>
      )}

      {/* Pending CallSync Disposition Alert */}
      {lead.pending_call_disposition && (
        <div className="rounded-xl bg-rose-500/10 border border-rose-500/25 px-3 py-2 text-[11px] text-rose-700 dark:text-rose-300 flex items-start gap-2">
          <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
          <span>
            <strong>Pending outcome:</strong>{" "}
            {lead.pending_call_disposition.duration_sec}s call needs logging.
          </span>
        </div>
      )}

      {/* Slim Primary Phone Strip */}
      <div className="rounded-xl border border-border/80 bg-card px-3 py-2 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Phone className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
          <span className="font-mono text-[12px] font-semibold text-foreground tabular-nums truncate">
            {displayPhone}
          </span>
        </div>
        <div className="flex items-center gap-0.5 shrink-0">
          {!unmaskedPhone && lead.phone && (
            <button
              type="button"
              onClick={handleUnmaskPhone}
              disabled={isUnmasking}
              className="p-1 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted cursor-pointer"
              title="Reveal phone"
              aria-label="Reveal phone"
            >
              {isUnmasking ? (
                <Loader2 className="w-3 h-3 animate-spin" />
              ) : (
                <Eye className="w-3 h-3" />
              )}
            </button>
          )}
          {displayPhone !== "No phone" && (
            <button
              type="button"
              onClick={() => handleCopyText(displayPhone, "phone")}
              className="p-1 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted cursor-pointer"
              title="Copy phone"
              aria-label="Copy phone"
            >
              {copiedField === "phone" ? (
                <Check className="w-3 h-3 text-emerald-600" />
              ) : (
                <Copy className="w-3 h-3" />
              )}
            </button>
          )}
        </div>
      </div>

      {/* Compact Detailed Lead Details Grid */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-[10px] font-bold uppercase tracking-[0.08em] text-muted-foreground">
            Lead Details
          </span>
          <span className="text-[10px] font-mono text-muted-foreground/80 tabular-nums">
            {filteredEntries.length} fields
          </span>
        </div>

        {leadDetailEntries.length > 6 && (
          <div className="relative">
            <Search className="w-3 h-3 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={detailSearch}
              onChange={(e) => setDetailSearch(e.target.value)}
              placeholder="Filter details..."
              className="h-7 pl-7 text-[11px] rounded-lg"
            />
          </div>
        )}

        {filteredEntries.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border bg-card/50 p-3 text-center text-xs text-muted-foreground">
            No matching lead details.
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-1.5">
            {filteredEntries.map((item) => {
              const isWide = item.value.length > 22 || item.key === "__email";
              const isEditing = editingKey === item.key;
              const isSaving = savingKey === item.key;

              return (
                <div
                  key={item.key}
                  className={cn(
                    "group rounded-xl border border-border/75 bg-card px-2.5 py-2 transition-colors hover:border-border",
                    (isWide || isEditing) && "col-span-2"
                  )}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[10px] font-medium text-muted-foreground capitalize truncate">
                      {item.label}
                    </span>
                    {!isEditing && (
                      <div className="flex items-center gap-0.5 shrink-0 opacity-0 group-hover:opacity-100 transition-opacity">
                        {item.editable && (
                          <button
                            type="button"
                            onClick={() => startEdit(item.key, item.value)}
                            className="p-0.5 rounded text-muted-foreground hover:text-[var(--brand-orange)] cursor-pointer"
                            title={`Edit ${item.label}`}
                            aria-label={`Edit ${item.label}`}
                          >
                            <Pencil className="w-2.5 h-2.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleCopyText(item.value, item.key)}
                          className="p-0.5 rounded text-muted-foreground hover:text-foreground cursor-pointer"
                          title={`Copy ${item.label}`}
                          aria-label={`Copy ${item.label}`}
                        >
                          {copiedField === item.key ? (
                            <Check className="w-2.5 h-2.5 text-emerald-600" />
                          ) : (
                            <Copy className="w-2.5 h-2.5" />
                          )}
                        </button>
                      </div>
                    )}
                  </div>

                  {isEditing ? (
                    <div className="mt-1 flex items-center gap-1">
                      <Input
                        autoFocus
                        value={draftValue}
                        disabled={isSaving}
                        onChange={(e) => setDraftValue(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            saveEdit(item.key);
                          }
                          if (e.key === "Escape") {
                            e.preventDefault();
                            e.stopPropagation();
                            cancelEdit();
                          }
                        }}
                        className="h-7 text-xs px-2 rounded-lg"
                      />
                      <button
                        type="button"
                        disabled={isSaving}
                        onClick={() => saveEdit(item.key)}
                        className="h-7 w-7 rounded-lg bg-[var(--brand-orange)] text-white flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-60"
                        aria-label="Save"
                      >
                        {isSaving ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : (
                          <Check className="w-3 h-3" />
                        )}
                      </button>
                      <button
                        type="button"
                        disabled={isSaving}
                        onClick={cancelEdit}
                        className="h-7 w-7 rounded-lg border border-border bg-card text-muted-foreground flex items-center justify-center shrink-0 cursor-pointer"
                        aria-label="Cancel"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={!item.editable}
                      onClick={() => item.editable && startEdit(item.key, item.value)}
                      className={cn(
                        "mt-0.5 text-left text-[12px] font-semibold text-foreground leading-snug break-words w-full tabular-nums",
                        item.editable ? "cursor-pointer" : "cursor-default"
                      )}
                      title={item.editable ? `Click to edit ${item.label}` : item.value}
                    >
                      {item.value}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Alternate Contacts */}
      {lead.alternate_contacts && lead.alternate_contacts.length > 0 && (
        <div className="pt-2 border-t border-border/70 space-y-2">
          <div className="text-[10px] font-bold uppercase tracking-[0.08em] text-muted-foreground flex items-center justify-between">
            <span>Alternate Numbers</span>
            <span className="font-mono">{lead.alternate_contacts.length}</span>
          </div>
          <div className="space-y-1.5">
            {lead.alternate_contacts.map((cnt) => (
              <div
                key={cnt.id}
                className="p-2.5 rounded-xl border border-border/80 bg-card space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-md bg-muted text-foreground">
                    {cnt.label}
                  </span>
                  <span className="font-mono text-xs font-medium tabular-nums text-foreground">
                    {cnt.phone}
                  </span>
                </div>
                <div className="flex items-center gap-1 flex-wrap">
                  <Button
                    type="button"
                    size="xs"
                    variant="brand"
                    disabled={isDialing}
                    onClick={() => handleStartCall(cnt.id)}
                    className="rounded-lg h-6 px-2 text-[11px]"
                  >
                    <PhoneCall className="w-3 h-3" />
                    <span>Call</span>
                  </Button>
                  {cnt.whatsapp_status !== "invalid" && (
                    <Button
                      type="button"
                      size="xs"
                      variant="outline"
                      onClick={() => handleWhatsAppContact(cnt.phone)}
                      className="rounded-lg h-6 px-2 text-[11px]"
                    >
                      <MessageSquare className="w-3 h-3 text-emerald-600" />
                      <span>WA</span>
                    </Button>
                  )}
                  <Button
                    type="button"
                    size="xs"
                    variant="ghost"
                    disabled={switchingContactId === cnt.id}
                    onClick={() => handlePromoteContact(cnt.id)}
                    className="rounded-lg h-6 px-1.5 text-[10px] text-muted-foreground"
                  >
                    Primary
                  </Button>
                  {!(
                    cnt.is_whatsapp ||
                    (lead.whatsapp_phone && lead.whatsapp_phone === cnt.phone)
                  ) && (
                    <Button
                      type="button"
                      size="xs"
                      variant="ghost"
                      disabled={switchingContactId === cnt.id}
                      onClick={() => handleSetWhatsAppContact(cnt.id)}
                      className="rounded-lg h-6 px-1.5 text-[10px] text-muted-foreground"
                    >
                      Set WA
                    </Button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export function LeadDrawerHeader({
  lead,
  isNavigationLocked,
  hasPrevLead,
  hasNextLead,
  onPrevLead,
  onNextLead,
  setSlideDirection,
  displayIndex,
  displayTotal,
  initials,
  getStatusTone,
  getDispTone,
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
  switchingContactId,
  handlePromoteContact,
  handleSetWhatsAppContact,
  priorityScore,
  schemaMeta = [],
  onFieldUpdated,
}: LeadDrawerHeaderProps) {
  const effectiveScore =
    typeof priorityScore === "number"
      ? priorityScore
      : typeof lead.priority_score === "number"
      ? lead.priority_score
      : 0;

  const displayPhone =
    unmaskedPhone ||
    lead.phone ||
    (lead as any).phone_masked ||
    "No phone";

  return (
    <>
      {/* ── DESKTOP LEFT IDENTITY RAIL ── */}
      <aside className="hidden md:flex md:w-[300px] md:shrink-0 border-r border-border bg-muted/20 dark:bg-muted/10 flex-col overflow-y-auto p-4 gap-3.5">
        {/* Top Row: Lead Code + Prev/Next */}
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono text-[11px] font-medium px-2 py-0.5 rounded-md bg-card border border-border text-muted-foreground">
            {lead.lead_code}
          </span>

          {(hasPrevLead || hasNextLead) && (
            <div className="inline-flex items-center rounded-lg border border-border bg-card p-0.5">
              <button
                type="button"
                disabled={!hasPrevLead || isNavigationLocked}
                onClick={() => {
                  if (isNavigationLocked) {
                    appToast.error("Please save or log the call outcome before navigating.");
                    return;
                  }
                  setSlideDirection("prev");
                  onPrevLead?.();
                }}
                aria-label="Previous Lead"
                className="h-6 w-6 rounded-md hover:bg-muted flex items-center justify-center text-muted-foreground hover:text-foreground cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <span className="text-[10px] font-mono tabular-nums px-1.5 text-muted-foreground whitespace-nowrap">
                {displayIndex} / {displayTotal}
              </span>
              <button
                type="button"
                disabled={!hasNextLead || isNavigationLocked}
                onClick={() => {
                  if (isNavigationLocked) {
                    appToast.error("Please save or log the call outcome before navigating.");
                    return;
                  }
                  setSlideDirection("next");
                  onNextLead?.();
                }}
                aria-label="Next Lead"
                className="h-6 w-6 rounded-md hover:bg-muted flex items-center justify-center text-muted-foreground hover:text-foreground cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>

        {/* Identity */}
        <div key={lead.id} className="space-y-2.5 animate-in fade-in duration-150">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-2xl bg-[#1A1D21] dark:bg-white text-white dark:text-[#1A1D21] font-bold text-sm flex items-center justify-center shrink-0 shadow-xs">
              {initials}
            </div>
            <div className="min-w-0 flex-1">
              <SheetTitle className="text-[15px] font-bold tracking-tight text-foreground leading-snug truncate">
                {lead.name || "Student Profile"}
              </SheetTitle>
              <SheetDescription className="sr-only">
                Lead details, call outcome logger, timeline, and WhatsApp for{" "}
                {lead.name || lead.lead_code}.
              </SheetDescription>
              <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                <StatusDotBadge tone={getStatusTone(lead.status)} className="h-5 px-1.5 text-[10px]">
                  <span>{lead.status || "New"}</span>
                </StatusDotBadge>
                <ScoreTicks score={effectiveScore} />
              </div>
            </div>
          </div>

          {/* Current Outcome inline pill (if logged) */}
          {lead.disposition_name && (
            <div className="flex items-center gap-1.5 flex-wrap">
              <StatusDotBadge tone={getDispTone()} className="max-w-full h-5 px-2 text-[10px]">
                <span className="truncate">{lead.disposition_name}</span>
              </StatusDotBadge>
              {lead.sub_disposition_name && (
                <span className="text-[10px] text-muted-foreground truncate">
                  · {lead.sub_disposition_name}
                </span>
              )}
            </div>
          )}

          {/* Primary Actions */}
          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              variant="brand"
              size="sm"
              disabled={isDialing || !lead.phone}
              onClick={() => handleStartCall()}
              className="flex-1 h-8 rounded-xl text-xs font-semibold gap-1.5"
            >
              {isDialing ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Phone className="w-3.5 h-3.5" />
              )}
              <span>Call</span>
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onOpenWhatsAppPrimary}
              className="h-8 px-2.5 rounded-xl text-xs font-semibold gap-1"
              title="Open WhatsApp"
            >
              <MessageSquare className="w-3.5 h-3.5 text-emerald-600" />
              <span>WA</span>
            </Button>
            <Button
              type="button"
              variant="outline"
              size="icon-sm"
              disabled={!lead.email}
              onClick={() => {
                if (lead.email) window.location.href = `mailto:${lead.email}`;
              }}
              className="h-8 w-8 rounded-xl"
              title="Email lead"
              aria-label="Email lead"
            >
              <Mail className="w-3.5 h-3.5" />
            </Button>
            <Button
              type="button"
              variant="outline"
              size="icon-sm"
              onClick={onToggleAddContact}
              className="h-8 w-8 rounded-xl"
              title="Add alternate number"
              aria-label="Add alternate number"
            >
              <Plus className="w-3.5 h-3.5" />
            </Button>
          </div>
        </div>

        <LeadPropertiesSection
          lead={lead}
          schemaMeta={schemaMeta}
          onFieldUpdated={onFieldUpdated}
          successToast={successToast}
          toastMessage={toastMessage}
          onViewCallback={onViewCallback}
          unmaskedPhone={unmaskedPhone}
          isUnmasking={isUnmasking}
          handleUnmaskPhone={handleUnmaskPhone}
          copiedField={copiedField}
          handleCopyText={handleCopyText}
          isDialing={isDialing}
          handleStartCall={handleStartCall}
          handleWhatsAppContact={handleWhatsAppContact}
          switchingContactId={switchingContactId}
          handlePromoteContact={handlePromoteContact}
          handleSetWhatsAppContact={handleSetWhatsAppContact}
        />
      </aside>

      {/* ── MOBILE COMPACT 2-ROW STICKY HEADER ── */}
      <div className="flex md:hidden flex-col border-b border-border bg-card shrink-0">
        <div className="px-3.5 pt-3 pb-2 pr-12 flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-[#1A1D21] dark:bg-white text-white dark:text-[#1A1D21] font-bold text-xs flex items-center justify-center shrink-0">
            {initials}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="text-sm font-bold text-foreground truncate">
                {lead.name || "Student Profile"}
              </span>
              <span className="text-[10px] font-mono text-muted-foreground shrink-0 tabular-nums">
                {displayIndex}/{displayTotal}
              </span>
            </div>
            <div className="flex items-center gap-2 mt-0.5">
              <StatusDotBadge tone={getStatusTone(lead.status)} className="h-4.5 px-1.5 text-[10px]">
                <span>{lead.status || "New"}</span>
              </StatusDotBadge>
              <ScoreTicks score={effectiveScore} />
            </div>
          </div>
        </div>

        {/* Row 2: Phone snippet + Quick Add Contact */}
        <div className="px-3.5 pb-2.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-1 min-w-0 text-xs font-mono text-muted-foreground">
            <Phone className="w-3 h-3 shrink-0" />
            <span className="truncate tabular-nums">{displayPhone}</span>
            {displayPhone !== "No phone" && (
              <button
                type="button"
                onClick={() => handleCopyText(displayPhone, "phone")}
                className="p-1 text-muted-foreground hover:text-foreground cursor-pointer"
                aria-label="Copy phone"
              >
                {copiedField === "phone" ? (
                  <Check className="w-3 h-3 text-emerald-600" />
                ) : (
                  <Copy className="w-3 h-3" />
                )}
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onToggleAddContact}
              className="h-7 px-2.5 rounded-lg border border-border bg-card text-[11px] font-medium text-foreground flex items-center gap-1 cursor-pointer hover:bg-muted transition-colors"
            >
              <Plus className="w-3 h-3" />
              <span>Add #</span>
            </button>
          </div>
        </div>
      </div>
    </>
  );
}
