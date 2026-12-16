"use client";

import React, { useMemo, useState } from "react";
import { Disposition, Lead, LeadActivity, LeadScoringPolicyConfig, User } from "@/types/crm";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { StatusDotBadge, StatusDotTone } from "@/components/ui/StatusDotBadge";
import { InfoTip } from "@/components/ui/InfoTip";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import {
  PhoneIncoming,
  PhoneOutgoing,
  PhoneMissed,
  MessageSquare,
  FileText,
  CalendarClock,
  ArrowRight,
  CheckCircle2,
  Clock,
  AlertTriangle,
  RotateCw,
  Search,
  Send,
  ChevronDown,
  ChevronUp,
  Layers,
  UserCheck,
  Tag,
  Sparkles,
  Play,
  Smartphone,
  Plus,
  X,
  Check,
  Radio,
  GitBranch,
  Loader2,
  PhoneOff,
} from "lucide-react";

interface LeadTimelineProps {
  lead: Lead;
  activities: LeadActivity[];
  loading: boolean;
  onRefresh: () => void;
  onAddNote: (noteText: string) => Promise<void>;
  currentUser?: User | null;
  dispositions?: Disposition[];
  onDispositionAttached?: (updatedLead?: Lead) => void;
  scoringConfig?: LeadScoringPolicyConfig | null;
}

type TabFilter = "all" | "calls" | "whatsapp" | "notes" | "system";

type SessionEntry =
  | {
      kind: "call_session";
      key: string;
      callAct: LeadActivity;
      dispAct?: LeadActivity;
      stageAct?: LeadActivity;
      callbackAct?: LeadActivity;
      timestamp: string;
    }
  | {
      kind: "outcome_session";
      key: string;
      dispAct: LeadActivity;
      stageAct?: LeadActivity;
      callbackAct?: LeadActivity;
      timestamp: string;
    }
  | {
      kind: "system_stack";
      key: string;
      items: LeadActivity[];
      timestamp: string;
    }
  | {
      kind: "unanswered_group";
      key: string;
      items: SessionEntry[];
      timestamp: string;
    }
  | {
      kind: "single";
      key: string;
      item: LeadActivity;
      dispAct?: LeadActivity;
      stageAct?: LeadActivity;
      callbackAct?: LeadActivity;
      timestamp: string;
    };

const ATTACHABLE_TYPES = new Set(["call", "whatsapp", "communication", "voice_broadcast"]);

function parseMeta(raw: any): Record<string, any> | null {
  if (!raw) return null;
  try {
    return typeof raw === "string" ? JSON.parse(raw) : raw;
  } catch {
    return null;
  }
}

function toUtcDate(iso: string): Date {
  const s = String(iso || "").trim();
  if (!s) return new Date(NaN);
  // SQLite CURRENT_TIMESTAMP "YYYY-MM-DD HH:MM:SS" is UTC without 'Z'
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(\.\d+)?$/.test(s)) {
    return new Date(s.replace(" ", "T") + "Z");
  }
  return new Date(s);
}

function toUtcMs(iso: string): number {
  return toUtcDate(iso).getTime();
}

function formatClock(iso: string): string {
  const d = toUtcDate(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function formatDateLabel(iso: string): string {
  const d = toUtcDate(iso);
  if (Number.isNaN(d.getTime())) return "Earlier";
  const today = new Date();
  const yesterday = new Date(Date.now() - 86400000);
  if (d.toDateString() === today.toDateString()) return "Today";
  if (d.toDateString() === yesterday.toDateString()) return "Yesterday";
  return d.toLocaleDateString([], { day: "2-digit", month: "short", year: "numeric" });
}

function formatDur(sec: number): string {
  const s = Math.max(0, Math.floor(sec || 0));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  const r = s % 60;
  return r > 0 ? `${m}m ${r}s` : `${m}m`;
}

function getCallTypeVisual(callTypeRaw: string, durationSec: number, isVoiceBroadcast = false) {
  if (isVoiceBroadcast) {
    return {
      Icon: Radio,
      label: "Voice Broadcast",
      pillClass: "bg-muted/50 text-foreground border-border/80",
      iconClass: "text-foreground/75",
    };
  }
  const ct = String(callTypeRaw || "outgoing").trim().toLowerCase();
  if (ct.includes("reject")) {
    return {
      Icon: PhoneMissed,
      label: "Rejected",
      pillClass: "bg-muted/50 text-muted-foreground border-border/80",
      iconClass: "text-muted-foreground",
    };
  }
  if (ct.includes("miss")) {
    return {
      Icon: PhoneMissed,
      label: "Missed",
      pillClass: "bg-muted/50 text-muted-foreground border-border/80",
      iconClass: "text-muted-foreground",
    };
  }
  if (ct === "incoming" || ct === "inbound" || ct === "in" || ct.includes("incoming") || ct.includes("inbound")) {
    if (durationSec >= 5) {
      return {
        Icon: PhoneIncoming,
        label: "Incoming",
        pillClass: "bg-emerald-500/[0.06] text-emerald-700 dark:text-emerald-400 border-emerald-500/25",
        iconClass: "text-emerald-600 dark:text-emerald-400",
      };
    }
    return {
      Icon: PhoneIncoming,
      label: "Incoming",
      pillClass: "bg-muted/50 text-muted-foreground border-border/80",
      iconClass: "text-muted-foreground",
    };
  }
  if (durationSec >= 5) {
    return {
      Icon: PhoneOutgoing,
      label: "Outgoing",
      pillClass: "bg-emerald-500/[0.06] text-emerald-700 dark:text-emerald-400 border-emerald-500/25",
      iconClass: "text-emerald-600 dark:text-emerald-400",
    };
  }
  if (durationSec >= 1 && durationSec < 5) {
    return {
      Icon: PhoneOutgoing,
      label: "Short Drop",
      pillClass: "bg-muted/50 text-foreground/80 border-border/80",
      iconClass: "text-amber-600/80 dark:text-amber-400/80",
    };
  }
  return {
    Icon: PhoneOutgoing,
    label: "Not Picked",
    pillClass: "bg-muted/50 text-muted-foreground border-border/80",
    iconClass: "text-muted-foreground",
  };
}

function getActivityValueLabel(act: LeadActivity): string | null {
  if (act.new_value) {
    return act.old_value ? `${act.old_value} → ${act.new_value}` : act.new_value;
  }
  const t = String(act.activity_type || "").toLowerCase();
  if (t === "note") return "Note";
  if (t === "whatsapp") return "WhatsApp";
  if (t === "voice_broadcast") return "Broadcast";
  if (t === "callback_scheduled") return "Scheduled";
  if (t === "assigned") return "Assigned";
  if (t === "created") return "New";
  if (t === "stage_change") return "Stage";
  if (t === "call_attempt") return "Attempt";
  if (t === "disposition") return "Outcome";
  if (t === "field_update") return "Updated";
  return t ? t.replace(/_/g, " ") : null;
}

function isSystemNoise(act: LeadActivity): boolean {
  const t = String(act.activity_type || "");
  if (t === "field_update" || t === "field_edit" || t === "tag") return true;
  if (String(act.title || "").startsWith("Outbound Call Initiated")) return true;
  return false;
}

function isOutcomeActivity(act: LeadActivity): boolean {
  if (isSystemNoise(act)) return false;
  const t = String(act.activity_type || "");
  return t === "disposition" || t === "call_attempt";
}

function isUnreachableOutcome(act: LeadActivity, meta?: Record<string, any> | null): boolean {
  if (String(act.activity_type) === "call_attempt") return true;
  if (meta?.is_unreachable === true) return true;
  const val = String(act.new_value || act.title || "").toLowerCase();
  return (
    val.includes("rnr") ||
    val.includes("unreachable") ||
    val.includes("not reachable") ||
    val.includes("switched off") ||
    val.includes("busy") ||
    val.includes("no answer")
  );
}

function extractAttemptCount(act: LeadActivity, meta?: Record<string, any> | null): number | null {
  const raw = meta?.attempt_number ?? meta?.attempt_count ?? meta?.attempts;
  if (typeof raw === "number" && raw > 0) return raw;
  const text = `${act.title || ""} ${act.description || ""}`;
  const m = text.match(/attempt\s*#?\s*(\d+)\s*(?:\/\s*(\d+))?/i);
  if (m) return Number(m[1]);
  return null;
}

function pairIntoSessions(items: LeadActivity[]): SessionEntry[] {
  const usedIds = new Set<number>();
  const sessionByFirstId = new Map<number, SessionEntry>();
  const windowMs = 2 * 60 * 60 * 1000; // ±2 hours fallback
  const foldMs = 30 * 1000; // ±30 seconds for stage_change & callback_scheduled

  const collectDispSideEffects = (dispAct: LeadActivity) => {
    let stageAct: LeadActivity | undefined;
    let callbackAct: LeadActivity | undefined;
    const dispMs = toUtcMs(dispAct.created_at);
    if (!Number.isNaN(dispMs)) {
      for (let j = 0; j < items.length; j++) {
        const cand = items[j];
        if (usedIds.has(cand.id)) continue;
        if (cand.activity_type !== "stage_change" && cand.activity_type !== "callback_scheduled") {
          continue;
        }
        const candMs = toUtcMs(cand.created_at);
        if (Number.isNaN(candMs) || Math.abs(candMs - dispMs) > foldMs) continue;
        if (cand.activity_type === "stage_change" && !stageAct) {
          stageAct = cand;
          usedIds.add(cand.id);
        } else if (cand.activity_type === "callback_scheduled" && !callbackAct) {
          callbackAct = cand;
          usedIds.add(cand.id);
        }
      }
    }
    return { stageAct, callbackAct };
  };

  // PASS 1: Pair every CallSync call with its matching Outcome (disposition/call_attempt) + side-effects
  for (let i = 0; i < items.length; i++) {
    const act = items[i];
    if (usedIds.has(act.id) || act.activity_type !== "call") continue;

    const cMeta = parseMeta(act.metadata);
    const callLogId = cMeta?.call_log_id ? Number(cMeta.call_log_id) : null;
    const actMs = toUtcMs(act.created_at);
    const callConnected = Number(cMeta?.duration_sec || 0) > 0;

    let matchedDisp: LeadActivity | undefined;

    // 1. Exact linked_activity_id or call_log_id match
    for (let j = 0; j < items.length; j++) {
      const cand = items[j];
      if (usedIds.has(cand.id) || !isOutcomeActivity(cand)) continue;
      const dMeta = parseMeta(cand.metadata);
      if (dMeta?.linked_activity_id && Number(dMeta.linked_activity_id) === act.id) {
        matchedDisp = cand;
        break;
      }
      if (callLogId && dMeta?.call_log_id && Number(dMeta.call_log_id) === callLogId) {
        matchedDisp = cand;
        break;
      }
    }

    // 2. Smart scoring fallback within ±2h (allows matching when call_log_id is missing on callAct)
    if (!matchedDisp && !Number.isNaN(actMs)) {
      let bestScore = -Infinity;
      for (let j = 0; j < items.length; j++) {
        const cand = items[j];
        if (usedIds.has(cand.id) || !isOutcomeActivity(cand)) continue;
        const dMeta = parseMeta(cand.metadata);
        if (dMeta?.linked_activity_id && Number(dMeta.linked_activity_id) !== act.id) continue;
        if (dMeta?.call_log_id && callLogId && Number(dMeta.call_log_id) !== callLogId) continue;
        // Never pair "Other Phone" (exempt) dispositions onto CallSync calls
        if (dMeta?.call_verified === "exempt") continue;
        const isUnreach = String(cand.activity_type) === "call_attempt" || dMeta?.is_unreachable === true;
        // Never pair an Unreachable attempt onto a connected (>= 5s) CallSync call
        if (isUnreach && Number(cMeta?.duration_sec || 0) >= 5) continue;
        const candMs = toUtcMs(cand.created_at);
        if (Number.isNaN(candMs)) continue;
        const diffMs = Math.abs(candMs - actMs);
        if (diffMs > windowMs) continue;

        let score = -(diffMs / 60000);
        if (act.performed_by_id && cand.performed_by_id && act.performed_by_id === cand.performed_by_id) {
          score += 50;
        }
        if ((isUnreach && !callConnected) || (!isUnreach && callConnected)) {
          score += 30;
        }
        if (actMs <= candMs + 2 * 60 * 1000) {
          score += 15;
        }
        if (score > bestScore) {
          bestScore = score;
          matchedDisp = cand;
        }
      }
    }

    let stageAct: LeadActivity | undefined;
    let callbackAct: LeadActivity | undefined;
    if (matchedDisp) {
      usedIds.add(matchedDisp.id);
      const side = collectDispSideEffects(matchedDisp);
      stageAct = side.stageAct;
      callbackAct = side.callbackAct;
    }

    usedIds.add(act.id);
    sessionByFirstId.set(act.id, {
      kind: "call_session",
      key: `cs_${act.id}`,
      callAct: act,
      dispAct: matchedDisp,
      stageAct,
      callbackAct,
      timestamp: act.created_at,
    });
  }

  // PASS 1B: Pair standalone activities (whatsapp, note, voice_broadcast, etc.) with outcomes linked via linked_activity_id
  for (let i = 0; i < items.length; i++) {
    const act = items[i];
    if (usedIds.has(act.id) || isOutcomeActivity(act) || isSystemNoise(act)) continue;

    let matchedDisp: LeadActivity | undefined;
    for (let j = 0; j < items.length; j++) {
      const cand = items[j];
      if (usedIds.has(cand.id) || !isOutcomeActivity(cand)) continue;
      const dMeta = parseMeta(cand.metadata);
      if (dMeta?.linked_activity_id && Number(dMeta.linked_activity_id) === act.id) {
        matchedDisp = cand;
        break;
      }
    }

    if (matchedDisp) {
      usedIds.add(matchedDisp.id);
      const { stageAct, callbackAct } = collectDispSideEffects(matchedDisp);
      usedIds.add(act.id);
      sessionByFirstId.set(act.id, {
        kind: "single",
        key: `s_${act.id}`,
        item: act,
        dispAct: matchedDisp,
        stageAct,
        callbackAct,
        timestamp: act.created_at,
      });
    }
  }

  // PASS 2: Standalone outcomes (disposition / call_attempt) claim their stage_change & callback_scheduled
  for (let i = 0; i < items.length; i++) {
    const act = items[i];
    if (usedIds.has(act.id) || !isOutcomeActivity(act)) continue;
    usedIds.add(act.id);
    const { stageAct, callbackAct } = collectDispSideEffects(act);
    sessionByFirstId.set(act.id, {
      kind: "outcome_session",
      key: `os_${act.id}`,
      dispAct: act,
      stageAct,
      callbackAct,
      timestamp: act.created_at,
    });
  }

  // PASS 3: Emit in original chronological order, collapsing consecutive system noise
  const entries: SessionEntry[] = [];
  for (let i = 0; i < items.length; i++) {
    const act = items[i];
    const built = sessionByFirstId.get(act.id);
    if (built) {
      entries.push(built);
      continue;
    }
    if (usedIds.has(act.id)) continue;

    if (isSystemNoise(act)) {
      const stack: LeadActivity[] = [act];
      usedIds.add(act.id);
      let k = i + 1;
      while (k < items.length) {
        if (sessionByFirstId.has(items[k].id)) break;
        if (!usedIds.has(items[k].id) && isSystemNoise(items[k])) {
          stack.push(items[k]);
          usedIds.add(items[k].id);
          k++;
        } else {
          break;
        }
      }
      if (stack.length > 1) {
        entries.push({
          kind: "system_stack",
          key: `stk_${act.id}`,
          items: stack,
          timestamp: act.created_at,
        });
      } else {
        entries.push({
          kind: "single",
          key: `s_${act.id}`,
          item: act,
          timestamp: act.created_at,
        });
      }
      continue;
    }

    usedIds.add(act.id);
    entries.push({
      kind: "single",
      key: `s_${act.id}`,
      item: act,
      timestamp: act.created_at,
    });
  }

  return entries;
}

function getVerificationState(status: any, meta?: Record<string, any> | null): {
  key: string;
  label: string;
  tone: StatusDotTone;
  dotClass: string;
  Icon: typeof AlertTriangle;
} | null {
  const flag = meta?.verification_flag;
  const legacyMismatch = meta?.call_mismatch;
  const isAutoRnr = meta?.auto_rnr === true || meta?.auto_logged === true;
  const isOtherPhone =
    status === "exempt" ||
    (Boolean(meta?.call_source) && meta?.call_source !== "callsync" && meta?.call_source !== "activity");

  if (flag === "mismatch_unanswered" || legacyMismatch === "no_answer_connected_outcome") {
    return {
      key: "mismatch_unanswered",
      label: "Mismatch: Call Not Answered",
      tone: "danger",
      dotClass: "bg-rose-500",
      Icon: AlertTriangle,
    };
  }
  if (flag === "mismatch_short_call") {
    return {
      key: "mismatch_short_call",
      label: "Mismatch: Short Call",
      tone: "warning",
      dotClass: "bg-amber-500",
      Icon: AlertTriangle,
    };
  }
  if (flag === "mismatch_connected_rnr" || legacyMismatch === "answered_unreachable_outcome") {
    return {
      key: "mismatch_connected_rnr",
      label: "Mismatch: Call Connected",
      tone: "warning",
      dotClass: "bg-amber-500",
      Icon: AlertTriangle,
    };
  }
  if (isAutoRnr) {
    return {
      key: "auto_rnr",
      label: "Auto-Synced RNR",
      tone: "warning",
      dotClass: "bg-amber-500",
      Icon: PhoneMissed,
    };
  }
  if (isOtherPhone) {
    return {
      key: "other_phone",
      label: "Other Phone",
      tone: "neutral",
      dotClass: "bg-slate-400 dark:bg-slate-500",
      Icon: Smartphone,
    };
  }
  if (status === true) {
    return {
      key: "verified",
      label: "Verified",
      tone: "positive",
      dotClass: "bg-emerald-500",
      Icon: CheckCircle2,
    };
  }
  if (status === "pending") {
    return {
      key: "pending",
      label: "Verifying (5m)",
      tone: "info",
      dotClass: "bg-blue-500",
      Icon: Clock,
    };
  }
  if (status === false) {
    return {
      key: "unverified",
      label: "Unverified — No Call Log",
      tone: "danger",
      dotClass: "bg-rose-500",
      Icon: AlertTriangle,
    };
  }
  return null;
}

const VERIFICATION_DESCRIPTIONS: Record<string, string> = {
  verified: "Verified: Matched a CallSync phone record whose duration agrees with the logged outcome.",
  pending: "Verifying (5m): Waiting up to 5 minutes for CallSync to sync the phone call record.",
  unverified: "Unverified — No Call Log: No matching CallSync record was found within the 5-minute window.",
  mismatch_unanswered: "Mismatch: Call Not Answered (0s) in CallSync, but a connected outcome was logged.",
  mismatch_short_call: "Mismatch: Short Drop (1–4s) in CallSync, but a connected outcome was logged.",
  mismatch_connected_rnr: "Mismatch: Call Connected (>=5s) in CallSync, but an unreachable/RNR outcome was logged.",
  other_phone: "Other Phone: Logged using an alternate/unlinked phone number outside the primary CallSync match.",
  auto_rnr: "Auto-Synced RNR: Automatically logged from an unanswered CallSync call attempt.",
};

function VerificationPill({ status, meta }: { status: any; meta?: Record<string, any> | null }) {
  const state = getVerificationState(status, meta);
  if (!state) return null;
  return (
    <span className="inline-flex items-center gap-1">
      <StatusDotBadge tone={state.tone} className="text-[10px] h-4 px-1.5 py-0">
        <span>{state.label}</span>
      </StatusDotBadge>
      <InfoTip
        label={state.label}
        description={
          VERIFICATION_DESCRIPTIONS[state.key] ||
          "CallSync verification status: Verified, Verifying (5m), Unverified — No Call Log, Mismatch, or Other Phone."
        }
      />
    </span>
  );
}

function AttemptProgressDots({ current, total = 3 }: { current: number; total?: number }) {
  const clamped = Math.max(0, Math.min(total, current));
  return (
    <span
      className="inline-flex items-center gap-1 px-1.5 h-5 rounded-md border border-border/70 bg-muted/40 text-muted-foreground text-[10px] font-medium tabular-nums"
      title={`Unreachable attempt ${clamped} of ${total}`}
    >
      <span className="inline-flex items-center gap-0.5">
        {Array.from({ length: total }).map((_, idx) => (
          <span
            key={idx}
            className={cn(
              "w-1.5 h-1.5 rounded-full",
              idx < clamped ? "bg-foreground/65" : "bg-muted-foreground/25"
            )}
          />
        ))}
      </span>
      <span>
        {clamped}/{total}
      </span>
    </span>
  );
}

function getSingleNodeStyle(act: LeadActivity, meta: Record<string, any> | null) {
  const t = String(act.activity_type || "").toLowerCase();
  if (t === "voice_broadcast" || meta?.source === "voice_broadcast") {
    return { Icon: Radio, iconClass: "text-foreground/75" };
  }
  if (t === "whatsapp" || t === "communication") {
    return { Icon: MessageSquare, iconClass: "text-emerald-600/80 dark:text-emerald-400/80" };
  }
  if (t === "note") {
    return { Icon: FileText, iconClass: "text-amber-600/80 dark:text-amber-400/80" };
  }
  if (t === "stage_change") {
    return { Icon: GitBranch, iconClass: "text-muted-foreground" };
  }
  if (t === "assigned") {
    return { Icon: UserCheck, iconClass: "text-muted-foreground" };
  }
  if (t === "callback_scheduled") {
    return { Icon: CalendarClock, iconClass: "text-muted-foreground" };
  }
  if (t === "created") {
    return { Icon: Sparkles, iconClass: "text-muted-foreground" };
  }
  if (t === "tag") {
    return { Icon: Tag, iconClass: "text-muted-foreground" };
  }
  return { Icon: Layers, iconClass: "text-muted-foreground" };
}

interface ScoreDeltaResult {
  delta: number;
  parts: string[];
}

interface ActivityScoreDeltaOpts {
  scoringConfig?: LeadScoringPolicyConfig | null;
  kind: "call_session" | "outcome_session" | "single";
  callAct?: LeadActivity;
  dispAct?: LeadActivity;
  act?: LeadActivity;
  dispositions?: Disposition[];
}

function getActivityScoreDelta(opts: ActivityScoreDeltaOpts): ScoreDeltaResult {
  const { scoringConfig, kind, callAct, dispAct, act, dispositions } = opts;

  let delta = 0;
  const parts: string[] = [];

  const getMetaScoreDelta = (m?: Record<string, any> | null): number | null => {
    if (!m || m.score_delta === undefined || m.score_delta === null) return null;
    const n = Number(m.score_delta);
    return Number.isFinite(n) && n !== 0 ? n : null;
  };

  const getDispScore = (dAct?: LeadActivity): { name: string; score: number } | null => {
    if (!dAct || !dispositions || dispositions.length === 0) return null;
    const dMeta = parseMeta(dAct.metadata);
    const dId = dMeta?.disposition_id ? String(dMeta.disposition_id) : null;
    const dCode = dMeta?.disposition_code ? String(dMeta.disposition_code).toLowerCase() : null;
    const dName = dAct.new_value ? String(dAct.new_value).trim().toLowerCase() : null;
    const matched = dispositions.find(
      (d) =>
        (dId && d.id === dId) ||
        (dCode && d.code?.toLowerCase() === dCode) ||
        (dName && d.name.trim().toLowerCase() === dName)
    );
    if (!matched) return null;
    const score = Number(matched.score || 0);
    return score !== 0 ? { name: matched.name, score } : null;
  };

  if (kind === "call_session" && callAct) {
    const cMeta = parseMeta(callAct.metadata) || {};
    const dur = Number(cMeta.duration_sec || 0);
    const ct = String(cMeta.call_type || "outgoing").trim().toLowerCase();
    const isInbound =
      ct === "incoming" ||
      ct === "inbound" ||
      ct === "in" ||
      ct.includes("incoming") ||
      ct.includes("inbound");

    if (scoringConfig) {
      if (dur >= 5) {
        const connPts = Number(scoringConfig.points_per_connected_call || 0);
        if (connPts !== 0) {
          delta += connPts;
          parts.push(`${connPts > 0 ? "+" : ""}${connPts} connected call`);
        }

        const talkMins = Math.floor(dur / 60);
        const talkRate = Number(scoringConfig.points_per_talk_minute || 0);
        const talkPts = talkMins * talkRate;
        if (talkPts !== 0) {
          delta += talkPts;
          parts.push(`${talkPts > 0 ? "+" : ""}${talkPts} talk time (${talkMins}m)`);
        }

        const inbPts = isInbound ? Number(scoringConfig.points_per_inbound_callback || 0) : 0;
        if (inbPts !== 0) {
          delta += inbPts;
          parts.push(`${inbPts > 0 ? "+" : ""}${inbPts} inbound callback`);
        }
      } else {
        const notRecPen = Number(scoringConfig.penalty_per_not_received || 0);
        if (notRecPen > 0) {
          delta -= notRecPen;
          parts.push(`-${notRecPen} not received`);
        }
      }
    }

    const dispInfo = getDispScore(dispAct);
    if (dispInfo) {
      delta += dispInfo.score;
      parts.push(`${dispInfo.score > 0 ? "+" : ""}${dispInfo.score} ${dispInfo.name}`);
    }

    if (delta === 0) {
      const cExplicit = getMetaScoreDelta(cMeta);
      if (cExplicit !== null) {
        delta += cExplicit;
        parts.push(`${cExplicit > 0 ? "+" : ""}${cExplicit} call`);
      } else {
        const dExplicit = getMetaScoreDelta(parseMeta(dispAct?.metadata));
        if (dExplicit !== null) {
          delta += dExplicit;
          parts.push(`${dExplicit > 0 ? "+" : ""}${dExplicit} outcome`);
        }
      }
    }
    return { delta, parts };
  }

  if (kind === "outcome_session" && dispAct) {
    const dMeta = parseMeta(dispAct.metadata);
    const isUnreach = isUnreachableOutcome(dispAct, dMeta);
    if (isUnreach) {
      const attemptPen = scoringConfig ? Number(scoringConfig.attempt_penalty || 0) : 0;
      if (attemptPen > 0) {
        delta -= attemptPen;
        parts.push(`-${attemptPen} unreachable attempt`);
      }
    } else {
      const dispInfo = getDispScore(dispAct);
      if (dispInfo) {
        delta += dispInfo.score;
        parts.push(`${dispInfo.score > 0 ? "+" : ""}${dispInfo.score} ${dispInfo.name}`);
      }
    }
    if (delta === 0) {
      const dExplicit = getMetaScoreDelta(dMeta);
      if (dExplicit !== null) {
        delta += dExplicit;
        parts.push(`${dExplicit > 0 ? "+" : ""}${dExplicit} outcome`);
      }
    }
    return { delta, parts };
  }

  if (kind === "single" && act) {
    const t = String(act.activity_type || "").toLowerCase();
    const meta = parseMeta(act.metadata);
    const explicitDelta = getMetaScoreDelta(meta);

    if (t === "whatsapp" || t === "communication") {
      if (explicitDelta !== null) {
        delta += explicitDelta;
        parts.push(`${explicitDelta > 0 ? "+" : ""}${explicitDelta} WhatsApp`);
      } else if (scoringConfig) {
        const dir = String(
          meta?.direction || meta?.msg_direction || meta?.message_direction || ""
        ).toLowerCase();
        const isInboundWa =
          dir === "inbound" ||
          dir === "incoming" ||
          dir === "reply" ||
          meta?.is_reply === true ||
          meta?.inbound === true ||
          Number(meta?.message_count_in || 0) > 0;
        if (isInboundWa) {
          const waPts = Number(scoringConfig.points_per_whatsapp_reply || 0);
          if (waPts !== 0) {
            delta += waPts;
            parts.push(`${waPts > 0 ? "+" : ""}${waPts} WhatsApp reply`);
          }
        }
      }
    } else if (explicitDelta !== null) {
      delta += explicitDelta;
      parts.push(`${explicitDelta > 0 ? "+" : ""}${explicitDelta} ${act.title || "activity"}`);
    }

    const dispInfo = getDispScore(dispAct);
    if (dispInfo) {
      delta += dispInfo.score;
      parts.push(`${dispInfo.score > 0 ? "+" : ""}${dispInfo.score} ${dispInfo.name}`);
    } else {
      const dExplicit = getMetaScoreDelta(parseMeta(dispAct?.metadata));
      if (dExplicit !== null) {
        delta += dExplicit;
        parts.push(`${dExplicit > 0 ? "+" : ""}${dExplicit} outcome`);
      }
    }
    return { delta, parts };
  }

  return { delta: 0, parts: [] };
}

function ScoreDeltaPill({
  result,
  compact = false,
}: {
  result: ScoreDeltaResult;
  compact?: boolean;
}) {
  if (result.delta === 0) return null;
  const isPositive = result.delta > 0;
  const label = `${isPositive ? "+" : ""}${result.delta} pts`;
  const tooltip =
    result.parts.length > 0
      ? `Score impact: ${result.parts.join(", ")}`
      : `Score impact: ${label}`;

  return (
    <span
      title={tooltip}
      className={cn(
        "inline-flex items-center rounded-md border font-semibold tabular-nums shrink-0",
        compact ? "h-4 px-1.5 text-[10px]" : "h-5 px-1.5 text-[11px]",
        isPositive
          ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/25"
          : "bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-500/25"
      )}
    >
      {label}
    </span>
  );
}

function isUnansweredSession(entry: SessionEntry): boolean {
  if (entry.kind === "call_session") {
    const cMeta = parseMeta(entry.callAct.metadata);
    const dur = Number(cMeta?.duration_sec || 0);
    if (dur >= 5) return false;
    if (entry.dispAct) {
      const dMeta = parseMeta(entry.dispAct.metadata);
      return isUnreachableOutcome(entry.dispAct, dMeta);
    }
    return true;
  }
  if (entry.kind === "outcome_session") {
    const dMeta = parseMeta(entry.dispAct.metadata);
    return isUnreachableOutcome(entry.dispAct, dMeta);
  }
  return false;
}

export function LeadTimeline({
  lead,
  activities,
  loading,
  onRefresh,
  onAddNote,
  dispositions,
  onDispositionAttached,
  scoringConfig,
}: LeadTimelineProps) {
  const [filter, setFilter] = useState<TabFilter>("all");
  const [search, setSearch] = useState("");
  const [noteInput, setNoteInput] = useState("");
  const [savingNote, setSavingNote] = useState(false);
  const [expandedKeys, setExpandedKeys] = useState<Set<string>>(new Set());
  const [audioOpenKeys, setAudioOpenKeys] = useState<Set<string>>(new Set());

  // Inline "Attach Disposition" composer state
  const [composerKey, setComposerKey] = useState<string | null>(null);
  const [selectedDispId, setSelectedDispId] = useState<string>("");
  const [selectedSubDispId, setSelectedSubDispId] = useState<string>("");
  const [dispNote, setDispNote] = useState<string>("");
  const [dispCallbackAt, setDispCallbackAt] = useState<string>("");
  const [savingDisp, setSavingDisp] = useState(false);
  const [dispError, setDispError] = useState<string | null>(null);
  const [localDispositions, setLocalDispositions] = useState<Disposition[]>([]);
  const [loadingDispositions, setLoadingDispositions] = useState(false);
  const [endingSessionId, setEndingSessionId] = useState<number | null>(null);
  const [sessionEndError, setSessionEndError] = useState<string | null>(null);

  const handleEndWaSession = async (conversationId: number, sessionId?: number) => {
    const keyId = sessionId || conversationId;
    setEndingSessionId(keyId);
    setSessionEndError(null);
    try {
      const res = await fetch(`/api/whatsapp/conversations/${conversationId}/end-session`, {
        method: "POST",
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || "Failed to end & summarize session");
      }
      onRefresh();
      if (onDispositionAttached && data.lead) {
        onDispositionAttached(data.lead);
      }
    } catch (err: any) {
      setSessionEndError(err?.message || "Failed to end session");
    } finally {
      setEndingSessionId(null);
    }
  };

  const effectiveDispositions = useMemo(() => {
    const raw = dispositions && dispositions.length > 0 ? dispositions : localDispositions;
    return raw.filter((d) => d.is_active !== 0);
  }, [dispositions, localDispositions]);

  const groupedDispositions = useMemo(() => {
    const map = new Map<string, { label: string; color: string; items: Disposition[] }>();
    for (const d of effectiveDispositions) {
      const catKey = d.category_label || d.category || "Other";
      const existing = map.get(catKey);
      if (existing) {
        existing.items.push(d);
      } else {
        map.set(catKey, {
          label: catKey,
          color: d.category_color || d.color || "#64748b",
          items: [d],
        });
      }
    }
    return Array.from(map.values());
  }, [effectiveDispositions]);

  const selectedDispObj = useMemo(
    () => effectiveDispositions.find((d) => d.id === selectedDispId) || null,
    [effectiveDispositions, selectedDispId]
  );

  const activeSubDisps = useMemo(
    () => (selectedDispObj?.sub_dispositions || []).filter((s) => s.is_active !== 0),
    [selectedDispObj]
  );

  const openComposer = async (key: string) => {
    if (composerKey === key) {
      setComposerKey(null);
      return;
    }
    setComposerKey(key);
    setSelectedDispId("");
    setSelectedSubDispId("");
    setDispNote("");
    setDispCallbackAt("");
    setDispError(null);

    if ((!dispositions || dispositions.length === 0) && localDispositions.length === 0) {
      setLoadingDispositions(true);
      try {
        const url = lead.campaign_id
          ? `/api/dispositions?campaign_id=${encodeURIComponent(lead.campaign_id)}`
          : "/api/dispositions";
        const res = await fetch(url);
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data)) {
            setLocalDispositions(data);
          }
        }
      } catch {
        // Non-blocking; user sees empty state or error if needed
      } finally {
        setLoadingDispositions(false);
      }
    }
  };

  const handleAttachDisposition = async (targetActivityId: number, callLogId?: number | null) => {
    if (!selectedDispObj) {
      setDispError("Please select a disposition.");
      return;
    }
    if (activeSubDisps.length > 0 && !selectedSubDispId) {
      setDispError("Please select a sub-disposition.");
      return;
    }
    if (selectedDispObj.requires_callback && !dispCallbackAt) {
      setDispError("Callback date & time is required for this disposition.");
      return;
    }

    const targetBehavior = selectedDispObj.category_behavior || selectedDispObj.category;
    const isUnreach =
      targetBehavior === "unreachable" ||
      ["RNR", "BUSY", "SWITCH_OFF", "INVALID_NUM"].includes(selectedDispObj.code);

    let notesToSave = dispNote.trim();
    if (selectedSubDispId) {
      const sub = activeSubDisps.find((s) => s.id === selectedSubDispId);
      if (sub) {
        notesToSave = notesToSave ? `[${sub.name}] ${notesToSave}` : `Reason: ${sub.name}`;
      }
    }

    setSavingDisp(true);
    setDispError(null);
    try {
      const res = await fetch(`/api/leads/${lead.id}/disposition`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          disposition_id: selectedDispObj.id,
          sub_disposition_id: selectedSubDispId || undefined,
          call_outcome: isUnreach ? "unreachable" : "connected",
          notes: notesToSave || undefined,
          callback_at: dispCallbackAt || undefined,
          linked_activity_id: targetActivityId,
          ...(callLogId ? { call_log_id: Number(callLogId) } : {}),
          call_source: callLogId ? "callsync" : "activity",
        }),
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.error || "Failed to attach disposition");
      }

      const data = await res.json().catch(() => ({}));
      const updatedLead = data?.lead || (data?.id ? data : undefined);

      setComposerKey(null);
      setSelectedDispId("");
      setSelectedSubDispId("");
      setDispNote("");
      setDispCallbackAt("");

      if (onDispositionAttached) {
        onDispositionAttached(updatedLead);
      } else {
        onRefresh();
      }
    } catch (err: any) {
      setDispError(err?.message || "Failed to attach disposition");
    } finally {
      setSavingDisp(false);
    }
  };

  const renderInlineComposer = (targetActivityId: number, callLogId?: number | null) => {
    return (
      <div
        onClick={(e) => e.stopPropagation()}
        className="mt-2 rounded-lg border border-border bg-muted/40 dark:bg-muted/25 p-2.5 space-y-2 animate-in fade-in slide-in-from-top-1 duration-150"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-semibold text-foreground flex items-center gap-1.5">
            <Sparkles className="w-3 h-3 text-primary" />
            <span>Attach Disposition</span>
          </span>
          <button
            type="button"
            onClick={() => setComposerKey(null)}
            className="p-0.5 rounded hover:bg-muted text-muted-foreground hover:text-foreground cursor-pointer"
            title="Cancel"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>

        {loadingDispositions ? (
          <div className="flex items-center gap-1.5 text-xs text-muted-foreground py-1">
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
            <span>Loading dispositions...</span>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
            {/* Disposition Selector (color-coded by category) */}
            <div className="flex items-center gap-1.5">
              <span
                className="w-2.5 h-2.5 rounded-full shrink-0 border border-black/10 dark:border-white/15"
                style={{
                  backgroundColor:
                    selectedDispObj?.category_color || selectedDispObj?.color || "#94a3b8",
                }}
                title={selectedDispObj?.category_label || selectedDispObj?.category || "Category"}
              />
              <select
                value={selectedDispId}
                onChange={(e) => {
                  setSelectedDispId(e.target.value);
                  setSelectedSubDispId("");
                  setDispError(null);
                }}
                className="h-7 w-full rounded-md border border-border bg-background px-2 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-ring"
              >
                <option value="">Select disposition...</option>
                {groupedDispositions.map((grp) => (
                  <optgroup key={grp.label} label={grp.label}>
                    {grp.items.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </div>

            {/* Sub-disposition Selector (if available) */}
            {activeSubDisps.length > 0 && (
              <select
                value={selectedSubDispId}
                onChange={(e) => {
                  setSelectedSubDispId(e.target.value);
                  setDispError(null);
                }}
                className="h-7 w-full rounded-md border border-border bg-background px-2 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-ring"
              >
                <option value="">Select sub-disposition...</option>
                {activeSubDisps.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            )}

            {/* Note Input */}
            <Input
              value={dispNote}
              onChange={(e) => setDispNote(e.target.value)}
              placeholder="Note / remarks (optional)..."
              className="h-7 text-xs rounded-md border-border bg-background shadow-none"
            />

            {/* Optional Callback Datetime */}
            <div className="flex items-center gap-1.5">
              <CalendarClock className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
              <Input
                type="datetime-local"
                value={dispCallbackAt}
                onChange={(e) => setDispCallbackAt(e.target.value)}
                title={
                  selectedDispObj?.requires_callback
                    ? "Callback date & time (required)"
                    : "Optional callback date & time"
                }
                className="h-7 text-xs rounded-md border-border bg-background shadow-none"
              />
            </div>
          </div>
        )}

        {dispError && (
          <div className="text-[11px] text-rose-600 dark:text-rose-400 font-medium">
            {dispError}
          </div>
        )}

        <div className="flex items-center justify-end gap-1.5 pt-0.5">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setComposerKey(null)}
            disabled={savingDisp}
            className="h-6 px-2 text-[11px] rounded-md"
          >
            Cancel
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={() => handleAttachDisposition(targetActivityId, callLogId)}
            disabled={savingDisp || !selectedDispId}
            className="h-6 px-2.5 text-[11px] rounded-md gap-1"
          >
            {savingDisp ? (
              <Loader2 className="w-3 h-3 animate-spin" />
            ) : (
              <Check className="w-3 h-3" />
            )}
            <span>{savingDisp ? "Saving..." : "Save"}</span>
          </Button>
        </div>
      </div>
    );
  };

  const toggleExpand = (k: string) => {
    setExpandedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(k)) next.delete(k);
      else next.add(k);
      return next;
    });
  };

  const toggleAudio = (k: string) => {
    setAudioOpenKeys((prev) => {
      const next = new Set(prev);
      if (next.has(k)) next.delete(k);
      else next.add(k);
      return next;
    });
  };

  const stats = useMemo(() => {
    let calls = 0;
    let connected = 0;
    let whatsapp = 0;
    let notes = 0;
    let system = 0;
    for (const a of activities) {
      if (a.activity_type === "call") {
        calls++;
        const m = parseMeta(a.metadata);
        if ((m?.duration_sec || 0) > 0) connected++;
      } else if (a.activity_type === "whatsapp" || a.activity_type === "communication") {
        whatsapp++;
      } else if (a.activity_type === "note") {
        notes++;
      } else if (isSystemNoise(a) || ["assigned", "stage_change", "created"].includes(a.activity_type)) {
        system++;
      }
    }
    return { calls, connected, whatsapp, notes, system };
  }, [activities]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return activities
      .filter((a) => {
        if (filter === "calls" && !["call", "disposition", "call_attempt", "callback_scheduled"].includes(String(a.activity_type))) {
          return false;
        }
        if (filter === "whatsapp" && !["whatsapp", "communication"].includes(a.activity_type)) {
          return false;
        }
        if (filter === "notes" && a.activity_type !== "note") {
          return false;
        }
        if (filter === "system" && !isSystemNoise(a) && !["assigned", "stage_change", "created"].includes(a.activity_type)) {
          return false;
        }
        if (q) {
          const hay = `${a.title} ${a.description || ""} ${a.new_value || ""} ${a.performed_by_name || ""}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => toUtcMs(b.created_at) - toUtcMs(a.created_at));
  }, [activities, filter, search]);

  const groupedByDate = useMemo(() => {
    const sessions = pairIntoSessions(filtered);
    const map = new Map<string, SessionEntry[]>();
    for (const s of sessions) {
      const label = formatDateLabel(s.timestamp);
      const list = map.get(label) || [];
      list.push(s);
      map.set(label, list);
    }

    const result: [string, SessionEntry[]][] = [];
    for (const [label, list] of map.entries()) {
      const grouped: SessionEntry[] = [];
      let i = 0;
      while (i < list.length) {
        if (isUnansweredSession(list[i])) {
          const run: SessionEntry[] = [list[i]];
          while (i + run.length < list.length && isUnansweredSession(list[i + run.length])) {
            run.push(list[i + run.length]);
          }
          if (run.length >= 2) {
            grouped.push({
              kind: "unanswered_group",
              key: `ug_${run[0].key}`,
              items: run,
              timestamp: run[0].timestamp,
            });
          } else {
            grouped.push(run[0]);
          }
          i += run.length;
        } else {
          grouped.push(list[i]);
          i++;
        }
      }
      result.push([label, grouped]);
    }
    return result;
  }, [filtered]);

  const handleNoteSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noteInput.trim()) return;
    setSavingNote(true);
    try {
      await onAddNote(noteInput.trim());
      setNoteInput("");
    } finally {
      setSavingNote(false);
    }
  };

  const filterTabs: { key: TabFilter; label: string; count?: number }[] = [
    { key: "all", label: "All", count: activities.length },
    { key: "calls", label: "Calls", count: stats.calls },
    { key: "whatsapp", label: "WhatsApp", count: stats.whatsapp },
    { key: "notes", label: "Notes", count: stats.notes },
    { key: "system", label: "System", count: stats.system },
  ];

  return (
    <div className="space-y-3">
      {/* Compact Search + Quick Note + Filter Strip */}
      <div className="rounded-lg border border-border bg-card shadow-none px-3 py-2 space-y-2">
        <div className="flex flex-wrap sm:flex-nowrap items-center gap-1.5">
          <div className="relative w-full sm:w-[170px] shrink-0">
            <Search className="w-3 h-3 absolute left-2 top-2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search timeline..."
              className="h-7 pl-6 text-xs rounded-md border-border shadow-none"
            />
          </div>
          <form onSubmit={handleNoteSubmit} className="flex gap-1.5 flex-1 min-w-[180px]">
            <Input
              value={noteInput}
              onChange={(e) => setNoteInput(e.target.value)}
              placeholder="Add a quick note to timeline..."
              className="h-7 text-xs rounded-md border-border shadow-none"
            />
            <Button type="submit" size="sm" disabled={savingNote || !noteInput.trim()} className="h-7 px-2.5 text-xs rounded-md gap-1">
              <Send className="w-3 h-3" />
              <span>Save</span>
            </Button>
          </form>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onRefresh}
            disabled={loading}
            className="h-7 px-2 text-xs rounded-md text-muted-foreground hover:text-foreground shrink-0"
            title="Refresh timeline"
          >
            <RotateCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
          </Button>
        </div>

        {/* Filter Pills */}
        <div className="flex items-center gap-1 flex-wrap">
          {filterTabs.map((tab) => {
            const active = filter === tab.key;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setFilter(tab.key)}
                className={cn(
                  "inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium transition-colors cursor-pointer border",
                  active
                    ? "bg-foreground text-background border-foreground"
                    : "bg-muted/40 text-muted-foreground border-border/70 hover:bg-muted hover:text-foreground"
                )}
              >
                <span>{tab.label}</span>
                {typeof tab.count === "number" && (
                  <span
                    className={cn(
                      "text-[10px] tabular-nums px-1 rounded-full",
                      active ? "bg-background/20 text-background" : "bg-background/80 text-muted-foreground"
                    )}
                  >
                    {tab.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Subtle Theme-Matched Visual Timeline */}
      {loading && activities.length === 0 ? (
        <div className="py-8 text-center text-xs text-muted-foreground">Loading timeline...</div>
      ) : groupedByDate.length === 0 ? (
        <div className="py-8 text-center text-xs text-muted-foreground border border-dashed border-border rounded-lg">
          No matching timeline events.
        </div>
      ) : (
        <div className="space-y-4">
          {groupedByDate.map(([dateLabel, entries]) => (
            <div key={dateLabel} className="space-y-2.5">
              {/* Subtle Pill Date Header */}
              <div className="sticky top-0 z-10 flex items-center gap-2.5 py-1">
                <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border border-border/80 bg-background/95 backdrop-blur-sm text-[11px] font-medium text-foreground">
                  <span>{dateLabel}</span>
                  <span className="px-1.5 py-0 rounded-full bg-muted text-muted-foreground text-[10px] font-normal tabular-nums">
                    {entries.length}
                  </span>
                </div>
                <div className="flex-1 h-px bg-border/50" />
              </div>

              {/* Vertical Timeline Rail + Clean Cards */}
              <div className="relative space-y-3">
                <div
                  aria-hidden="true"
                  className="absolute left-[17px] top-4 bottom-4 w-px bg-border/60"
                />

                {entries.map((entry) => {
                  if (entry.kind === "unanswered_group") {
                    const isGroupExpanded = expandedKeys.has(entry.key);
                    const newest = entry.items[0];
                    const oldest = entry.items[entry.items.length - 1];
                    const timeRange = `${formatClock(oldest.timestamp)} – ${formatClock(newest.timestamp)}`;
                    const latestMeta =
                      newest.kind === "call_session"
                        ? parseMeta(newest.callAct.metadata)
                        : newest.kind === "outcome_session"
                        ? parseMeta(newest.dispAct.metadata)
                        : null;
                    const latestDisp =
                      newest.kind === "call_session"
                        ? newest.dispAct
                        : newest.kind === "outcome_session"
                        ? newest.dispAct
                        : undefined;
                    const latestDispMeta = latestDisp ? parseMeta(latestDisp.metadata) : null;
                    const latestAttemptNum = latestDisp ? extractAttemptCount(latestDisp, latestDispMeta) : null;
                    const latestRing = Number(latestMeta?.ring_sec || 0);

                    const allDispositions =
                      dispositions && dispositions.length > 0 ? dispositions : localDispositions;
                    const groupDelta = entry.items.reduce(
                      (acc, sub) => {
                        const r =
                          sub.kind === "call_session"
                            ? getActivityScoreDelta({
                                scoringConfig,
                                kind: "call_session",
                                callAct: sub.callAct,
                                dispAct: sub.dispAct,
                                dispositions: allDispositions,
                              })
                            : sub.kind === "outcome_session"
                            ? getActivityScoreDelta({
                                scoringConfig,
                                kind: "outcome_session",
                                dispAct: sub.dispAct,
                                dispositions: allDispositions,
                              })
                            : { delta: 0, parts: [] };
                        return {
                          delta: acc.delta + r.delta,
                          parts: acc.parts.concat(r.parts),
                        };
                      },
                      { delta: 0, parts: [] as string[] }
                    );

                    return (
                      <div key={entry.key} className="relative flex items-start gap-3">
                        <div className="w-9 shrink-0 flex justify-center pt-1.5 relative z-10">
                          <div className="w-9 h-9 rounded-xl border border-border/80 bg-card text-muted-foreground flex items-center justify-center shadow-2xs">
                            <PhoneOff className="w-[18px] h-[18px]" />
                          </div>
                        </div>

                        <div className="flex-1 min-w-0 rounded-lg border border-border/80 bg-card px-4 py-3 space-y-2 transition-colors hover:border-border">
                          <button
                            type="button"
                            onClick={() => toggleExpand(entry.key)}
                            className="w-full text-left flex items-center justify-between gap-2 cursor-pointer"
                          >
                            <div className="flex items-center gap-2 flex-wrap min-w-0">
                              <span className="text-[13px] font-medium text-foreground">
                                {entry.items.length} Unanswered Attempts
                              </span>
                              {latestDisp?.new_value && (
                                <Badge variant="outline" className="text-[11px] h-5 px-2 py-0 rounded-md bg-muted/40 text-muted-foreground border-border/70 font-normal">
                                  {latestDisp.new_value}
                                </Badge>
                              )}
                              {latestAttemptNum && <AttemptProgressDots current={latestAttemptNum} total={3} />}
                              {latestRing > 0 && (
                                <span className="text-[11px] text-muted-foreground tabular-nums">
                                  Latest Ring {latestRing}s
                                </span>
                              )}
                              <ScoreDeltaPill result={groupDelta} />
                            </div>
                            <span className="flex items-center gap-1.5 text-[11px] text-muted-foreground tabular-nums shrink-0">
                              <span>{timeRange}</span>
                              {isGroupExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                            </span>
                          </button>

                          {isGroupExpanded && (
                            <div className="pt-2 border-t border-border/60 space-y-2">
                              {entry.items.map((sub) => {
                                if (sub.kind === "call_session") {
                                  const scMeta = parseMeta(sub.callAct.metadata) || {};
                                  const sdMeta = sub.dispAct ? parseMeta(sub.dispAct.metadata) || {} : null;
                                  const sDur = Number(scMeta.duration_sec || 0);
                                  const sRing = Number(scMeta.ring_sec || 0);
                                  const sCallVisual = getCallTypeVisual(String(scMeta.call_type || "outgoing"), sDur);
                                  const sCallLogId = scMeta.call_log_id ? Number(scMeta.call_log_id) : null;
                                  const sScoreDelta = getActivityScoreDelta({
                                    scoringConfig,
                                    kind: "call_session",
                                    callAct: sub.callAct,
                                    dispAct: sub.dispAct,
                                    dispositions: allDispositions,
                                  });
                                  return (
                                    <div key={sub.key} className="rounded-md border border-border/60 bg-muted/15 px-3 py-2 space-y-1.5">
                                      <div className="flex items-center justify-between gap-2 flex-wrap">
                                        <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                                          <span className="text-xs font-medium text-foreground">{sCallVisual.label}</span>
                                          <span className="text-[11px] text-muted-foreground tabular-nums">
                                            · {sDur > 0 ? `Talk ${formatDur(sDur)}` : "No Answer"}{sRing > 0 ? ` · Ring ${sRing}s` : ""}
                                          </span>
                                          {sub.dispAct?.new_value && (
                                            <Badge variant="outline" className="text-[10px] h-4 px-1.5 py-0 rounded border-border/70 text-muted-foreground font-normal">
                                              {sub.dispAct.new_value}
                                            </Badge>
                                          )}
                                          {sdMeta && <VerificationPill status={sdMeta.call_verified} meta={sdMeta} />}
                                          <ScoreDeltaPill result={sScoreDelta} compact />
                                        </div>
                                        <div className="flex items-center gap-1.5 shrink-0">
                                          {!sub.dispAct && (
                                            <button
                                              type="button"
                                              onClick={() => openComposer(sub.key)}
                                              className="inline-flex items-center gap-1 px-1.5 h-5 rounded border border-border bg-background hover:bg-muted text-[11px] font-medium text-foreground cursor-pointer"
                                            >
                                              <Plus className="w-3 h-3 text-muted-foreground" />
                                              <span>Attach Disposition</span>
                                            </button>
                                          )}
                                          <span className="text-[11px] text-muted-foreground tabular-nums">
                                            {formatClock(sub.timestamp)}
                                          </span>
                                        </div>
                                      </div>
                                      <div className="text-[11px] text-muted-foreground">
                                        {sub.callAct.performed_by_name || "Caller"}
                                        {scMeta.contact_number ? ` · ${scMeta.contact_number}` : ""}
                                        {sub.dispAct?.description ? ` — ${sub.dispAct.description}` : ""}
                                      </div>
                                      {composerKey === sub.key && renderInlineComposer(sub.callAct.id, sCallLogId)}
                                    </div>
                                  );
                                }
                                if (sub.kind === "outcome_session") {
                                  const sdMeta = parseMeta(sub.dispAct.metadata);
                                  const sScoreDelta = getActivityScoreDelta({
                                    scoringConfig,
                                    kind: "outcome_session",
                                    dispAct: sub.dispAct,
                                    dispositions: allDispositions,
                                  });
                                  return (
                                    <div key={sub.key} className="rounded-md border border-border/60 bg-muted/15 px-3 py-2 space-y-1">
                                      <div className="flex items-center justify-between gap-2">
                                        <div className="flex items-center gap-1.5 flex-wrap">
                                          <span className="text-xs font-medium text-foreground">{sub.dispAct.title}</span>
                                          {sdMeta && <VerificationPill status={sdMeta.call_verified} meta={sdMeta} />}
                                          <ScoreDeltaPill result={sScoreDelta} compact />
                                        </div>
                                        <span className="text-[11px] text-muted-foreground tabular-nums">
                                          {formatClock(sub.timestamp)}
                                        </span>
                                      </div>
                                      {sub.dispAct.description && (
                                        <div className="text-[11px] text-muted-foreground">{sub.dispAct.description}</div>
                                      )}
                                    </div>
                                  );
                                }
                                return null;
                              })}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  }

                  if (entry.kind === "call_session") {
                    const { callAct, dispAct, stageAct, callbackAct } = entry;
                    const cMeta = parseMeta(callAct.metadata) || {};
                    const dMeta = dispAct ? parseMeta(dispAct.metadata) || {} : null;
                    const callType = String(cMeta.call_type || "outgoing").toLowerCase();
                    const dur = Number(cMeta.duration_sec || 0);
                    const ring = Number(cMeta.ring_sec || 0);
                    const isVoiceBroadcast = cMeta.source === "voice_broadcast";
                    const isExpanded = expandedKeys.has(entry.key);
                    const callLogId = cMeta.call_log_id ? Number(cMeta.call_log_id) : null;

                    const callVisual = getCallTypeVisual(callType, dur, isVoiceBroadcast);
                    const isUnreachDisp = dispAct ? isUnreachableOutcome(dispAct, dMeta) : false;
                    const attemptNum = dispAct ? extractAttemptCount(dispAct, dMeta) : null;

                    const CallIcon = isUnreachDisp ? PhoneOff : callVisual.Icon;
                    const iconClass = isUnreachDisp ? "text-muted-foreground" : callVisual.iconClass;

                    const isCrossCaller = Boolean(cMeta.cross_caller || dMeta?.cross_caller);
                    const allDispositions =
                      dispositions && dispositions.length > 0 ? dispositions : localDispositions;
                    const scoreDelta = getActivityScoreDelta({
                      scoringConfig,
                      kind: "call_session",
                      callAct,
                      dispAct,
                      dispositions: allDispositions,
                    });

                    return (
                      <div key={entry.key} className="relative flex items-start gap-3">
                        {/* Clean Larger Left Rail Node */}
                        <div className="w-9 shrink-0 flex justify-center pt-1.5 relative z-10">
                          <div className="w-9 h-9 rounded-xl border border-border/80 bg-card flex items-center justify-center shadow-2xs">
                            <CallIcon className={cn("w-[18px] h-[18px]", iconClass)} />
                          </div>
                        </div>

                        {/* Clean Neutral Event Card */}
                        <div className="flex-1 min-w-0 rounded-lg border border-border/80 bg-card px-4 py-3 space-y-2 transition-colors hover:border-border">
                          {/* Tier 1: Primary Call & Outcome Signal */}
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                              <span
                                className={`inline-flex items-center gap-1 px-2 h-5 rounded-md border text-[11px] font-medium shrink-0 ${callVisual.pillClass}`}
                              >
                                <span>{callVisual.label}</span>
                              </span>
                              <Badge
                                variant="outline"
                                className="text-[11px] h-5 px-1.5 py-0 rounded-md border-border/70 tabular-nums font-normal text-muted-foreground"
                              >
                                {dur > 0 ? `Talk ${formatDur(dur)}` : "No Answer"}
                                {ring > 0 ? ` · Ring ${ring}s` : ""}
                              </Badge>
                              {cMeta.matched_label && (
                                <span className="inline-flex items-center gap-1">
                                  <Badge variant="secondary" className="text-[11px] h-5 px-1.5 py-0 rounded-md font-normal">
                                    {cMeta.matched_label} #
                                  </Badge>
                                  <InfoTip
                                    label="Matched Phone Number"
                                    description="Indicates which phone number on this lead (Primary, WhatsApp, or Alternate) matched the synced CallSync call."
                                  />
                                </span>
                              )}
                              {dispAct?.new_value && (
                                <Badge
                                  variant="outline"
                                  className="text-[11px] h-5 px-2 py-0 rounded-md bg-muted/50 text-foreground border-border/80 font-medium"
                                >
                                  {dispAct.new_value}
                                </Badge>
                              )}
                              {isUnreachDisp && attemptNum && (
                                <AttemptProgressDots current={attemptNum} total={3} />
                              )}
                              {isCrossCaller && (
                                <Badge
                                  variant="outline"
                                  className="text-[11px] h-5 px-1.5 py-0 gap-1 rounded-md border-border/70 bg-muted/30 text-muted-foreground font-normal"
                                >
                                  <UserCheck className="w-2.5 h-2.5" />
                                  <span>
                                    Called by {callAct.performed_by_name || cMeta.caller_name || dMeta?.caller_name || "Colleague"}
                                    {(cMeta.assigned_to_name || dMeta?.assigned_to_name)
                                      ? ` · Assigned to ${cMeta.assigned_to_name || dMeta?.assigned_to_name}`
                                      : ""}
                                  </span>
                                </Badge>
                              )}
                              {dMeta && <VerificationPill status={dMeta.call_verified} meta={dMeta} />}
                              {cMeta.never_attended === 1 && (
                                <Badge
                                  variant="outline"
                                  className="text-[10px] h-5 px-1.5 py-0 rounded-md border-border/70 bg-muted/40 text-muted-foreground font-medium"
                                >
                                  Never Attended
                                </Badge>
                              )}
                              <ScoreDeltaPill result={scoreDelta} />
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              {!dispAct && (
                                <button
                                  type="button"
                                  onClick={() => openComposer(entry.key)}
                                  className="inline-flex items-center gap-1 px-2 h-6 rounded-md border border-border/80 bg-background hover:bg-muted/60 text-[11px] font-medium text-foreground cursor-pointer transition-colors"
                                  title="Attach a disposition to this call"
                                >
                                  <Plus className="w-3 h-3 text-muted-foreground" />
                                  <span>Attach Disposition</span>
                                </button>
                              )}
                              <span className="text-[11px] text-muted-foreground tabular-nums">
                                {formatClock(entry.timestamp)}
                              </span>
                              {cMeta.attempt_summary && (
                                <button
                                  type="button"
                                  onClick={() => toggleExpand(entry.key)}
                                  className="p-0.5 rounded hover:bg-muted text-muted-foreground cursor-pointer"
                                  title="More call stats"
                                >
                                  {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                                </button>
                              )}
                            </div>
                          </div>

                          {/* Tier 2: Actors, Voice Broadcast Details, Stage Transition, Callback & Recording */}
                          <div className="text-xs text-muted-foreground flex items-center gap-1.5 flex-wrap">
                            <span className="font-medium text-foreground/80">
                              {callAct.performed_by_name || "Caller"}
                            </span>
                            {isVoiceBroadcast && (
                              <>
                                {cMeta.dtmf !== undefined && cMeta.dtmf !== null && String(cMeta.dtmf).trim() !== "" && (
                                  <Badge
                                    variant="outline"
                                    className="text-[10px] h-4 px-1.5 py-0 rounded-md border-indigo-500/30 bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 font-semibold tabular-nums"
                                  >
                                    DTMF: Key {String(cMeta.dtmf)}
                                  </Badge>
                                )}
                                {cMeta.ivr_name && (
                                  <Badge
                                    variant="outline"
                                    className="text-[10px] h-4 px-1.5 py-0 rounded-md border-border bg-muted/40 text-foreground font-normal"
                                  >
                                    IVR: {String(cMeta.ivr_name)}
                                  </Badge>
                                )}
                                {cMeta.campaign_name && (
                                  <span className="text-[11px] text-muted-foreground">
                                    · Campaign: <span className="text-foreground/80 font-medium">{String(cMeta.campaign_name)}</span>
                                  </span>
                                )}
                                {cMeta.did_used && (
                                  <span className="text-[11px] font-mono text-muted-foreground">
                                    · DID: {String(cMeta.did_used)}
                                  </span>
                                )}
                                {cMeta.hangup_cause && (
                                  <span className="text-[11px] text-muted-foreground">
                                    · {String(cMeta.hangup_cause)}
                                  </span>
                                )}
                              </>
                            )}
                            {cMeta.contact_number && (
                              <span className="tabular-nums text-[11px]">· {cMeta.contact_number}</span>
                            )}
                            {cMeta.contact_name && (
                              <span className="text-[11px] text-muted-foreground">({cMeta.contact_name})</span>
                            )}
                            {cMeta.sim_label && (
                              <Badge
                                variant="outline"
                                className="text-[10px] h-4 px-1.5 py-0 rounded-md border-border bg-muted/30 text-muted-foreground font-normal"
                              >
                                {cMeta.sim_label}
                              </Badge>
                            )}
                            {Number(cMeta.callback_after_sec) > 0 && (
                              <Badge
                                variant="outline"
                                className="text-[10px] h-4 px-1.5 py-0 rounded-md border-emerald-500/20 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 font-normal tabular-nums"
                              >
                                Callback in {formatDur(Number(cMeta.callback_after_sec))}
                              </Badge>
                            )}
                            {Number(cMeta.attempts_after_missed) > 0 && (
                              <Badge
                                variant="outline"
                                className="text-[10px] h-4 px-1.5 py-0 rounded-md border-amber-500/20 bg-amber-500/10 text-amber-700 dark:text-amber-400 font-normal tabular-nums"
                              >
                                {cMeta.attempts_after_missed}x retry
                              </Badge>
                            )}
                            {dispAct?.performed_by_name &&
                              dispAct.performed_by_name !== callAct.performed_by_name && (
                                <span className="text-[11px]">
                                  · Outcome by <span className="font-medium text-foreground/80">{dispAct.performed_by_name}</span>
                                </span>
                              )}
                            {stageAct?.new_value && (
                              <Badge variant="outline" className="text-[11px] h-4 px-1.5 py-0 gap-0.5 rounded-md border-border bg-muted/40 text-foreground font-normal">
                                <ArrowRight className="w-2.5 h-2.5 text-muted-foreground" />
                                <span>
                                  {stageAct.old_value ? `${stageAct.old_value} → ${stageAct.new_value}` : stageAct.new_value}
                                </span>
                              </Badge>
                            )}
                            {callbackAct?.new_value && (
                              <Badge variant="outline" className="text-[11px] h-4 px-1.5 py-0 gap-0.5 rounded-md border-border bg-muted/40 text-foreground font-normal tabular-nums">
                                <CalendarClock className="w-2.5 h-2.5 text-muted-foreground" />
                                <span>
                                  Callback:{" "}
                                  {new Date(callbackAct.new_value).toLocaleString("en-IN", {
                                    day: "2-digit",
                                    month: "short",
                                    hour: "2-digit",
                                    minute: "2-digit",
                                  })}
                                </span>
                              </Badge>
                            )}
                            {cMeta.recording_url && (
                              <button
                                type="button"
                                onClick={() => toggleAudio(entry.key)}
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-border bg-background text-foreground text-[11px] font-medium hover:bg-muted cursor-pointer"
                              >
                                <Play className="w-2.5 h-2.5 text-muted-foreground" />
                                <span>{audioOpenKeys.has(entry.key) ? "Hide Recording" : "Play Recording"}</span>
                              </button>
                            )}
                          </div>

                          {cMeta.recording_url && audioOpenKeys.has(entry.key) && (
                            <div className="pt-1">
                              <audio
                                controls
                                autoPlay
                                preload="none"
                                src={cMeta.recording_url}
                                className="w-full h-8"
                              />
                            </div>
                          )}

                          {/* Tier 3: Outcome Notes & Remarks */}
                          {(dispAct?.description || cMeta.note) && (
                            <div className="border-l-2 border-border pl-2.5 py-0.5 text-xs text-foreground/90 whitespace-pre-wrap space-y-0.5">
                              {dispAct?.description && <div>{dispAct.description}</div>}
                              {cMeta.note && <div className="text-muted-foreground">Phone Note: {cMeta.note}</div>}
                            </div>
                          )}

                          {isExpanded && cMeta.attempt_summary && (
                            <div className="text-[11px] text-muted-foreground tabular-nums pt-0.5">
                              {cMeta.attempt_summary}
                            </div>
                          )}

                          {composerKey === entry.key && renderInlineComposer(callAct.id, callLogId)}
                        </div>
                      </div>
                    );
                  }

                  if (entry.kind === "outcome_session") {
                    const { dispAct, stageAct, callbackAct } = entry;
                    const dMeta = parseMeta(dispAct.metadata);
                    const isCrossCaller = Boolean(dMeta?.cross_caller);
                    const isUnreach = isUnreachableOutcome(dispAct, dMeta);
                    const attemptNum = extractAttemptCount(dispAct, dMeta);

                    const NodeIcon = isUnreach ? PhoneOff : Sparkles;
                    const iconClass = isUnreach ? "text-muted-foreground" : "text-emerald-600 dark:text-emerald-400";
                    const allDispositions =
                      dispositions && dispositions.length > 0 ? dispositions : localDispositions;
                    const scoreDelta = getActivityScoreDelta({
                      scoringConfig,
                      kind: "outcome_session",
                      dispAct,
                      dispositions: allDispositions,
                    });

                    return (
                      <div key={entry.key} className="relative flex items-start gap-3">
                        <div className="w-9 shrink-0 flex justify-center pt-1.5 relative z-10">
                          <div className="w-9 h-9 rounded-xl border border-border/80 bg-card flex items-center justify-center shadow-2xs">
                            <NodeIcon className={cn("w-[18px] h-[18px]", iconClass)} />
                          </div>
                        </div>

                        <div className="flex-1 min-w-0 rounded-lg border border-border/80 bg-card px-4 py-3 space-y-2 transition-colors hover:border-border">
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                              <span className="text-[13px] font-medium text-foreground">{dispAct.title}</span>
                              {dispAct.new_value && (
                                <Badge variant="outline" className="text-[11px] h-5 px-2 py-0 rounded-md bg-muted/60 text-foreground border-border font-medium">
                                  {dispAct.new_value}
                                </Badge>
                              )}
                              {isUnreach && attemptNum && (
                                <AttemptProgressDots current={attemptNum} total={3} />
                              )}
                              {isCrossCaller && (
                                <Badge
                                  variant="outline"
                                  className="text-[11px] h-5 px-1.5 py-0 gap-1 rounded-md border-border bg-muted/40 text-foreground font-normal"
                                >
                                  <UserCheck className="w-2.5 h-2.5 text-muted-foreground" />
                                  <span>
                                    Called by {dMeta?.caller_name || dispAct.performed_by_name || "Colleague"}
                                    {dMeta?.assigned_to_name ? ` · Assigned to ${dMeta.assigned_to_name}` : ""}
                                  </span>
                                </Badge>
                              )}
                              {dMeta && <VerificationPill status={dMeta.call_verified} meta={dMeta} />}
                              <ScoreDeltaPill result={scoreDelta} />
                            </div>
                            <span className="text-[11px] text-muted-foreground tabular-nums shrink-0">
                              {formatClock(entry.timestamp)}
                            </span>
                          </div>
                          <div className="text-xs text-muted-foreground flex items-center gap-1.5 flex-wrap">
                            {dispAct.performed_by_name && (
                              <span className="font-medium text-foreground/80">{dispAct.performed_by_name}</span>
                            )}
                            {stageAct?.new_value && (
                              <Badge variant="outline" className="text-[11px] h-4 px-1.5 py-0 gap-0.5 rounded-md border-border bg-muted/40 text-foreground font-normal">
                                <ArrowRight className="w-2.5 h-2.5 text-muted-foreground" />
                                <span>
                                  {stageAct.old_value ? `${stageAct.old_value} → ${stageAct.new_value}` : stageAct.new_value}
                                </span>
                              </Badge>
                            )}
                            {callbackAct?.new_value && (
                              <Badge variant="outline" className="text-[11px] h-4 px-1.5 py-0 gap-0.5 rounded-md border-border bg-muted/40 text-foreground font-normal tabular-nums">
                                <CalendarClock className="w-2.5 h-2.5 text-muted-foreground" />
                                <span>
                                  Callback:{" "}
                                  {new Date(callbackAct.new_value).toLocaleString("en-IN", {
                                    day: "2-digit",
                                    month: "short",
                                    hour: "2-digit",
                                    minute: "2-digit",
                                  })}
                                </span>
                              </Badge>
                            )}
                          </div>
                          {dispAct.description && (
                            <div className="border-l-2 border-border pl-2.5 py-0.5 text-xs text-foreground/90 whitespace-pre-wrap">
                              {dispAct.description}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  }

                  if (entry.kind === "system_stack") {
                    const isExpanded = expandedKeys.has(entry.key);
                    return (
                      <div key={entry.key} className="relative flex items-start gap-3">
                        <div className="w-9 shrink-0 flex justify-center pt-1 relative z-10">
                          <div className="w-9 h-9 rounded-xl border border-border/80 bg-card text-muted-foreground flex items-center justify-center shadow-2xs">
                            <Layers className="w-[18px] h-[18px]" />
                          </div>
                        </div>

                        <div className="flex-1 min-w-0 rounded-lg border border-border/80 bg-card px-4 py-2.5 transition-colors hover:border-border">
                          <button
                            type="button"
                            onClick={() => toggleExpand(entry.key)}
                            className="w-full text-left flex items-center justify-between gap-2 text-xs text-muted-foreground cursor-pointer"
                          >
                            <span className="font-medium">{entry.items.length} system / field updates</span>
                            <span className="flex items-center gap-1.5 text-[11px] text-muted-foreground tabular-nums">
                              {formatClock(entry.timestamp)}
                              {isExpanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                            </span>
                          </button>
                          {isExpanded && (
                            <div className="mt-1.5 divide-y divide-border border-t border-border">
                              {entry.items.map((it) => (
                                <div key={it.id} className="text-[11px] text-muted-foreground flex justify-between gap-2 py-1">
                                  <span className="truncate">{it.title} {it.new_value ? `→ ${it.new_value}` : ""}</span>
                                  <span className="tabular-nums shrink-0">{formatClock(it.created_at)}</span>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  }

                  const act = entry.item;
                  const dispAct = entry.dispAct;
                  const stageAct = entry.stageAct;
                  const callbackAct = entry.callbackAct;
                  const meta = parseMeta(act.metadata);
                  const dMeta = dispAct ? parseMeta(dispAct.metadata) : null;
                  const isExpanded = expandedKeys.has(entry.key);
                  const hasDetails = Boolean(act.description || act.old_value || act.new_value);
                  const actValueLabel = getActivityValueLabel(act);
                  const isAttachable =
                    !dispAct &&
                    !isSystemNoise(act) &&
                    ATTACHABLE_TYPES.has(String(act.activity_type || "").toLowerCase());

                  const singleVisual = getSingleNodeStyle(act, meta);
                  const NodeIcon = singleVisual.Icon;
                  const isVoiceBroadcast =
                    String(act.activity_type) === "voice_broadcast" || meta?.source === "voice_broadcast";
                  const isWaSession =
                    String(act.activity_type || "").toLowerCase() === "whatsapp" && Boolean(meta?.session_id);
                  const waStatusRaw = String(meta?.status || "").toLowerCase();
                  const waSessionStatus: "active" | "resumed" | "completed" =
                    waStatusRaw === "ended" || waStatusRaw === "completed"
                      ? "completed"
                      : meta?.resumed || waStatusRaw === "resumed"
                      ? "resumed"
                      : "active";
                  const waSentCount = Number(meta?.message_count_out ?? 0);
                  const waRecvCount = Number(meta?.message_count_in ?? 0);
                  const waActionKey = Number(meta?.session_id) || Number(meta?.conversation_id) || act.id;
                  const allDispositions =
                    dispositions && dispositions.length > 0 ? dispositions : localDispositions;
                  const scoreDelta = getActivityScoreDelta({
                    scoringConfig,
                    kind: "single",
                    act,
                    dispAct,
                    dispositions: allDispositions,
                  });

                  return (
                    <div key={entry.key} className="relative flex items-start gap-3">
                      <div className="w-9 shrink-0 flex justify-center pt-1.5 relative z-10">
                        <div className="w-9 h-9 rounded-xl border border-border/80 bg-card flex items-center justify-center shadow-2xs">
                          <NodeIcon className={cn("w-[18px] h-[18px]", singleVisual.iconClass)} />
                        </div>
                      </div>

                      <div
                        onClick={() => hasDetails && toggleExpand(entry.key)}
                        className={cn(
                          "flex-1 min-w-0 rounded-lg border border-border/80 bg-card px-4 py-3 space-y-1.5 transition-colors",
                          hasDetails ? "cursor-pointer hover:border-border" : ""
                        )}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                            <span className="text-[13px] font-medium text-foreground truncate">{act.title}</span>
                            {actValueLabel && !isWaSession && (
                              <Badge variant="outline" className="text-[11px] h-4 px-1.5 py-0 rounded-md border-border font-normal tabular-nums capitalize">
                                {actValueLabel}
                              </Badge>
                            )}
                            {isWaSession && (
                              <>
                                <StatusDotBadge
                                  tone={
                                    waSessionStatus === "completed"
                                      ? "neutral"
                                      : waSessionStatus === "resumed"
                                      ? "info"
                                      : "positive"
                                  }
                                  className="text-[10px] h-4 px-1.5 py-0"
                                >
                                  <span>
                                    {waSessionStatus === "completed"
                                      ? "Completed"
                                      : waSessionStatus === "resumed"
                                      ? "Resumed"
                                      : "Active"}
                                  </span>
                                </StatusDotBadge>
                                <Badge
                                  variant="outline"
                                  className="text-[10px] h-4 px-1.5 py-0 rounded-md border-border bg-muted/40 text-muted-foreground font-normal tabular-nums"
                                >
                                  {waSentCount} sent · {waRecvCount} received
                                </Badge>
                              </>
                            )}
                            {isVoiceBroadcast && meta?.dtmf !== undefined && meta?.dtmf !== null && String(meta.dtmf).trim() !== "" && (
                              <Badge
                                variant="outline"
                                className="text-[10px] h-4 px-1.5 py-0 rounded-md border-indigo-500/30 bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 font-semibold tabular-nums"
                              >
                                DTMF: Key {String(meta.dtmf)}
                              </Badge>
                            )}
                            {dispAct?.new_value && (
                              <Badge
                                variant="outline"
                                className="text-[11px] h-5 px-2 py-0 rounded-md bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/25 font-medium"
                              >
                                {dispAct.new_value}
                              </Badge>
                            )}
                            {dMeta && <VerificationPill status={dMeta.call_verified} meta={dMeta} />}
                            {(act.activity_type === "disposition" || String(act.activity_type) === "call_attempt") && meta && (
                              <VerificationPill status={meta.call_verified} meta={meta} />
                            )}
                            <ScoreDeltaPill result={scoreDelta} />
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {isWaSession && waStatusRaw === "active" && meta?.conversation_id && (
                              <button
                                type="button"
                                disabled={endingSessionId === waActionKey}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleEndWaSession(Number(meta.conversation_id), Number(meta.session_id));
                                }}
                                className="inline-flex items-center gap-1 px-2 h-5 rounded-md border border-primary/30 bg-primary/10 hover:bg-primary/15 text-[11px] font-medium text-primary cursor-pointer transition-colors disabled:opacity-50"
                                title="End this WhatsApp session and generate AI summary"
                              >
                                {endingSessionId === waActionKey ? (
                                  <Loader2 className="w-3 h-3 animate-spin" />
                                ) : (
                                  <Sparkles className="w-3 h-3" />
                                )}
                                <span>
                                  {endingSessionId === waActionKey ? "Summarizing..." : "Finish & Summarize"}
                                </span>
                              </button>
                            )}
                            {isAttachable && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  openComposer(entry.key);
                                }}
                                className="inline-flex items-center gap-1 px-1.5 h-5 rounded-md border border-border bg-background hover:bg-muted text-[11px] font-medium text-foreground cursor-pointer transition-colors"
                                title="Attach a disposition to this activity"
                              >
                                <Plus className="w-3 h-3 text-primary" />
                                <span>Attach Disposition</span>
                              </button>
                            )}
                            <span className="text-[11px] text-muted-foreground tabular-nums">
                              {formatClock(act.created_at)}
                            </span>
                          </div>
                        </div>

                        {isWaSession && meta?.ai_summary && (
                          <div className="border-l-2 border-primary/40 bg-muted/30 rounded-r-md px-2.5 py-1.5 text-xs text-foreground/90 whitespace-pre-wrap flex items-start gap-1.5">
                            <Sparkles className="w-3.5 h-3.5 text-primary shrink-0 mt-0.5" />
                            <span>{String(meta.ai_summary)}</span>
                          </div>
                        )}

                        {isWaSession && sessionEndError && endingSessionId === null && (
                          <div className="text-[11px] text-rose-600 dark:text-rose-400">
                            {sessionEndError}
                          </div>
                        )}

                        {!isExpanded && act.description && (
                          <div className="text-xs text-muted-foreground truncate">
                            {act.performed_by_name ? `${act.performed_by_name} · ` : ""}
                            {act.description}
                          </div>
                        )}

                        {isExpanded && act.description && (
                          <div className="border-l-2 border-border pl-2.5 py-0.5 text-xs text-foreground/90 whitespace-pre-wrap">
                            {act.description}
                            {act.performed_by_name && (
                              <div className="text-[11px] text-muted-foreground mt-1">
                                By {act.performed_by_name}
                              </div>
                            )}
                          </div>
                        )}

                        {/* Attached Disposition Side-Effects & Note */}
                        {dispAct && (stageAct?.new_value || callbackAct?.new_value || dispAct.description) && (
                          <div className="pt-1 space-y-1">
                            {(stageAct?.new_value || callbackAct?.new_value) && (
                              <div className="flex items-center gap-1.5 flex-wrap">
                                {stageAct?.new_value && (
                                  <Badge variant="outline" className="text-[11px] h-4 px-1.5 py-0 gap-0.5 rounded-md border-border bg-muted/40 text-foreground font-normal">
                                    <ArrowRight className="w-2.5 h-2.5 text-muted-foreground" />
                                    <span>
                                      {stageAct.old_value ? `${stageAct.old_value} → ${stageAct.new_value}` : stageAct.new_value}
                                    </span>
                                  </Badge>
                                )}
                                {callbackAct?.new_value && (
                                  <Badge variant="outline" className="text-[11px] h-4 px-1.5 py-0 gap-0.5 rounded-md border-border bg-muted/40 text-foreground font-normal tabular-nums">
                                    <CalendarClock className="w-2.5 h-2.5 text-muted-foreground" />
                                    <span>
                                      Callback:{" "}
                                      {new Date(callbackAct.new_value).toLocaleString("en-IN", {
                                        day: "2-digit",
                                        month: "short",
                                        hour: "2-digit",
                                        minute: "2-digit",
                                      })}
                                    </span>
                                  </Badge>
                                )}
                              </div>
                            )}
                            {dispAct.description && (
                              <div className="border-l-2 border-emerald-500/40 pl-2.5 py-0.5 text-xs text-foreground/90 whitespace-pre-wrap">
                                {dispAct.description}
                              </div>
                            )}
                          </div>
                        )}

                        {composerKey === entry.key && renderInlineComposer(act.id, meta?.call_log_id ? Number(meta.call_log_id) : null)}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
