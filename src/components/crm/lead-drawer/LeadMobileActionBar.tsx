"use client";

import React from "react";
import {
  Phone,
  MessageSquare,
  Sparkles,
  ChevronLeft,
  ChevronRight,
  Loader2,
} from "lucide-react";

export interface LeadMobileActionBarProps {
  isDialing: boolean;
  hasPhone: boolean;
  hasPrevLead: boolean;
  hasNextLead: boolean;
  isNavigationLocked: boolean;
  onCall: () => void;
  onWhatsApp: () => void;
  onFocusOutcome: () => void;
  onPrevLead?: () => void;
  onNextLead?: () => void;
}

export function LeadMobileActionBar({
  isDialing,
  hasPhone,
  hasPrevLead,
  hasNextLead,
  isNavigationLocked,
  onCall,
  onWhatsApp,
  onFocusOutcome,
  onPrevLead,
  onNextLead,
}: LeadMobileActionBarProps) {
  return (
    <div className="md:hidden shrink-0 border-t border-border bg-card/95 backdrop-blur-md px-3 pt-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] flex items-center gap-2 z-20">
      <button
        type="button"
        onClick={onCall}
        disabled={isDialing || !hasPhone}
        className="flex-1 h-10 rounded-xl bg-[var(--brand-orange)] hover:bg-[var(--brand-orange-hover)] text-white text-xs font-semibold flex items-center justify-center gap-1.5 shadow-sm transition-colors cursor-pointer disabled:opacity-50"
      >
        {isDialing ? (
          <Loader2 className="w-3.5 h-3.5 animate-spin" />
        ) : (
          <Phone className="w-3.5 h-3.5" />
        )}
        <span>{isDialing ? "Dialing..." : "Call"}</span>
      </button>

      <button
        type="button"
        onClick={onWhatsApp}
        className="h-10 px-3 rounded-xl border border-border bg-card hover:bg-muted text-foreground text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer shrink-0"
        aria-label="Open WhatsApp"
      >
        <MessageSquare className="w-3.5 h-3.5 text-emerald-600" />
        <span>WA</span>
      </button>

      <button
        type="button"
        onClick={onFocusOutcome}
        className="h-10 px-3.5 rounded-xl border border-[var(--brand-orange)]/40 bg-[var(--brand-orange-soft)] hover:bg-[var(--brand-orange)]/15 text-[var(--brand-orange)] text-xs font-semibold flex items-center justify-center gap-1.5 transition-all active:scale-95 cursor-pointer shrink-0 relative"
        aria-label="Log Call Outcome"
      >
        <Sparkles className="w-3.5 h-3.5" />
        <span>Outcome</span>
        {isNavigationLocked && (
          <span className="w-1.5 h-1.5 rounded-full bg-[var(--brand-orange)] animate-pulse" />
        )}
      </button>

      {(hasPrevLead || hasNextLead) && (
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            disabled={!hasPrevLead || isNavigationLocked}
            onClick={onPrevLead}
            aria-label="Previous Lead"
            className="h-10 w-9 rounded-xl border border-border bg-card hover:bg-muted text-foreground flex items-center justify-center cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            disabled={!hasNextLead || isNavigationLocked}
            onClick={onNextLead}
            aria-label="Next Lead"
            className="h-10 w-9 rounded-xl border border-border bg-card hover:bg-muted text-foreground flex items-center justify-center cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>
  );
}
