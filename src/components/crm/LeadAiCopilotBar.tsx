"use client";

import React, { useEffect, useState } from "react";
import { LeadAiBriefResult, LeadAiParseNotesResult } from "@/types/crm";
import { Button } from "@/components/ui/button";
import { AlertTriangle, Check, Loader2, Sparkles, Wand2, X } from "lucide-react";

interface LeadAiCopilotBarProps {
  leadId: number;
  notesText: string;
  onApplyParsedNotes: (parsed: LeadAiParseNotesResult) => void;
  onFieldApplied?: (field: string, label: string, value: string) => void;
}

export function LeadAiCopilotBar({
  leadId,
  notesText,
  onApplyParsedNotes,
  onFieldApplied,
}: LeadAiCopilotBarProps) {
  const [brief, setBrief] = useState<LeadAiBriefResult | null>(null);
  const [loadingBrief, setLoadingBrief] = useState(false);
  const [parsingNotes, setParsingNotes] = useState(false);
  const [parsedResult, setParsedResult] = useState<LeadAiParseNotesResult | null>(null);
  const [appliedFields, setAppliedFields] = useState<Record<string, boolean>>({});
  const [applyingField, setApplyingField] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setBrief(null);
    setParsedResult(null);
    setAppliedFields({});
    setError(null);
  }, [leadId]);

  const handleLoadBrief = async () => {
    setLoadingBrief(true);
    setError(null);
    try {
      const res = await fetch("/api/ai/lead-assist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ lead_id: leadId, mode: "brief" }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to generate pre-call brief");
      setBrief(data.result);
    } catch (err: any) {
      setError(err?.message || "Pre-call brief failed");
    } finally {
      setLoadingBrief(false);
    }
  };

  const handleParseNotes = async () => {
    if (!notesText.trim()) {
      setError("Type rough call notes first, then click AI Parse Notes.");
      return;
    }
    setParsingNotes(true);
    setError(null);
    try {
      const res = await fetch("/api/ai/lead-assist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          lead_id: leadId,
          mode: "parse_notes",
          notes: notesText.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to parse notes");
      setParsedResult(data.result);
      onApplyParsedNotes(data.result);
    } catch (err: any) {
      setError(err?.message || "Notes parsing failed");
    } finally {
      setParsingNotes(false);
    }
  };

  const handleApplyField = async (field: string, label: string, value: string) => {
    setApplyingField(field);
    try {
      const res = await fetch(`/api/leads/${leadId}/field`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ field, value }),
      });
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d.error || "Failed to update field");
      }
      setAppliedFields((prev) => ({ ...prev, [field]: true }));
      onFieldApplied?.(field, label, value);
    } catch (err: any) {
      setError(err?.message || "Failed to apply field");
    } finally {
      setApplyingField(null);
    }
  };

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center gap-1.5">
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={loadingBrief}
          onClick={handleLoadBrief}
          className="h-7 px-2.5 text-[11px] font-medium gap-1 rounded-md border-border bg-muted/30 hover:bg-muted text-foreground cursor-pointer"
        >
          {loadingBrief ? <Loader2 className="w-3 h-3 animate-spin" /> : <Sparkles className="w-3 h-3 text-muted-foreground" />}
          <span>Pre-Call AI Brief</span>
        </Button>

        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={parsingNotes}
          onClick={handleParseNotes}
          title="Auto-select disposition, callback & clean notes from your rough notes"
          className="h-7 px-2.5 text-[11px] font-medium gap-1 rounded-md border-border bg-muted/30 hover:bg-muted text-foreground cursor-pointer"
        >
          {parsingNotes ? <Loader2 className="w-3 h-3 animate-spin" /> : <Wand2 className="w-3 h-3 text-muted-foreground" />}
          <span>AI Parse Notes → Outcome</span>
        </Button>
      </div>

      {error && (
        <div className="rounded-lg border border-border bg-muted/30 px-2.5 py-1.5 text-[11px] text-destructive flex items-center justify-between gap-2">
          <span>{error}</span>
          <button type="button" onClick={() => setError(null)} className="text-muted-foreground hover:text-foreground cursor-pointer">
            <X className="w-3 h-3" />
          </button>
        </div>
      )}

      {brief && (
        <div className="rounded-lg border border-border bg-muted/30 p-2 space-y-1 text-xs">
          <div className="flex items-center justify-between">
            <span className="font-medium text-[11px] text-foreground flex items-center gap-1">
              <Sparkles className="w-3 h-3 text-muted-foreground" /> Pre-Call AI Brief
            </span>
            <button type="button" onClick={() => setBrief(null)} className="text-muted-foreground hover:text-foreground cursor-pointer">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <p className="text-[11px] text-foreground/90 leading-snug">{brief.summary}</p>
          {brief.talkingPoints.length > 0 && (
            <ul className="list-disc pl-4 space-y-0.5 text-[11px] text-muted-foreground">
              {brief.talkingPoints.map((tp, idx) => (
                <li key={idx}>{tp}</li>
              ))}
            </ul>
          )}
          <div className="text-[11px] font-medium text-foreground">
            Goal: {brief.recommendedAction}
          </div>
          {brief.riskOrObjection && (
            <div className="flex items-center gap-1.5 text-[10px] text-muted-foreground bg-background border border-border rounded-md px-2 py-1">
              <AlertTriangle className="w-3 h-3 shrink-0" />
              <span>{brief.riskOrObjection}</span>
            </div>
          )}
        </div>
      )}

      {parsedResult && (
        <div className="rounded-lg border border-border bg-muted/30 p-2 space-y-1 text-[11px]">
          <div className="flex items-center justify-between">
            <span className="font-medium text-foreground">
              AI Matched: {parsedResult.disposition_name || "No exact disposition"}
              {parsedResult.sub_disposition_name ? ` → ${parsedResult.sub_disposition_name}` : ""}
              {parsedResult.callback_at ? ` · Callback ${parsedResult.callback_at.replace("T", " ")}` : ""}
            </span>
            <button type="button" onClick={() => setParsedResult(null)} className="text-muted-foreground hover:text-foreground cursor-pointer">
              <X className="w-3 h-3" />
            </button>
          </div>
          {parsedResult.extracted_fields.length > 0 && (
            <div className="flex flex-wrap gap-1">
              {parsedResult.extracted_fields.map((ef) => {
                const done = appliedFields[ef.field];
                const busy = applyingField === ef.field;
                return (
                  <button
                    key={ef.field}
                    type="button"
                    disabled={done || busy}
                    onClick={() => handleApplyField(ef.field, ef.label, ef.value)}
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-medium cursor-pointer transition-colors ${
                      done
                        ? "bg-muted border-border text-muted-foreground"
                        : "bg-card border-border hover:bg-muted/60 text-foreground"
                    }`}
                  >
                    {busy ? <Loader2 className="w-2.5 h-2.5 animate-spin" /> : done ? <Check className="w-2.5 h-2.5 text-foreground" /> : <span className="text-muted-foreground font-semibold">+</span>}
                    <span>{ef.label}: <strong>{ef.value}</strong></span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
