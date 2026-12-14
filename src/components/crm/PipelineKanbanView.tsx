"use client";

import { appToast } from "@/components/ui/FeedbackProvider";
import React, { useState } from "react";
import { Lead } from "@/types/crm";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  GraduationCap,
  Phone,
  Mail,
  ArrowRight,
  School,
  Clock,
  Sparkles,
  MessageSquare,
  PhoneCall,
  Target,
  Loader2,
} from "lucide-react";
import { ApiClient } from "@/lib/api/apiClient";

interface PipelineKanbanViewProps {
  leads: Lead[];
  onViewLeadDetails: (lead: Lead) => void;
  onUpdateLeadStatus: (leadId: number, status: string) => void;
}

const DEFAULT_STAGES = [
  { id: "New", title: "New", dot: "bg-sky-500", next: "Contacted" },
  { id: "Contacted", title: "Contacted", dot: "bg-amber-500", next: "Interested" },
  { id: "Interested", title: "Qualified / Interested", dot: "bg-emerald-500", next: "Follow-up" },
  { id: "Follow-up", title: "Follow-up", dot: "bg-violet-500", next: "Admitted" },
  { id: "Admitted", title: "Won / Converted", dot: "bg-emerald-600", next: null },
  { id: "Not Interested", title: "Closed / Lost", dot: "bg-rose-400", next: null },
];

export function PipelineKanbanView({
  leads,
  onViewLeadDetails,
  onUpdateLeadStatus,
}: PipelineKanbanViewProps) {
  const [dialingLeadId, setDialingLeadId] = useState<number | null>(null);
  const [customStages, setCustomStages] = useState<Array<{ id: string; title: string; dot: string; next: string | null }>>([]);

  React.useEffect(() => {
    fetch("/api/dispositions/categories")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (Array.isArray(d?.categories)) {
          const extras = d.categories
            .filter((c: any) => !["positive", "neutral", "unreachable", "negative"].includes(c.id))
            .map((c: any) => ({
              id: c.target_status || c.label,
              title: c.label,
              dot: c.behavior === "positive" ? "bg-emerald-500" : c.behavior === "negative" ? "bg-rose-400" : "bg-amber-500",
              next: null,
            }))
            .filter((s: any) => !DEFAULT_STAGES.some((ds) => ds.id.toLowerCase() === s.id.toLowerCase()));
          setCustomStages(extras);
        }
      })
      .catch(() => {});
  }, []);

  const stages = [...DEFAULT_STAGES, ...customStages];

  const handleTriggerCall = async (leadId: number, e: React.MouseEvent) => {
    e.stopPropagation();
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

  const handleTriggerWhatsApp = (leadId: number, e: React.MouseEvent) => {
    e.stopPropagation();
    const targetLead = leads.find((l) => l.id === leadId);
    window.dispatchEvent(
      new CustomEvent("open-whatsapp", { detail: { leadId, lead: targetLead } })
    );
  };

  return (
    <div className="flex gap-3 overflow-x-auto pb-4 pt-0.5 min-h-[550px]">
      {stages.map((stage) => {
        const stageLeads = leads.filter(
          (l) => l.status.toLowerCase() === stage.id.toLowerCase()
        );

        return (
          <div
            key={stage.id}
            className="w-72 shrink-0 border border-border rounded-lg flex flex-col bg-muted/30"
          >
            {/* Column Header */}
            <div className="px-3 py-2 border-b border-border flex items-center justify-between bg-card rounded-t-lg">
              <div className="flex items-center gap-2 min-w-0">
                <span className={`w-2 h-2 rounded-full shrink-0 ${stage.dot}`} />
                <span className="font-medium text-xs text-foreground truncate">
                  {stage.title}
                </span>
                <span className="text-[11px] font-medium text-muted-foreground bg-muted px-1.5 py-0.5 rounded-md leading-none tabular-nums">
                  {stageLeads.length}
                </span>
              </div>
            </div>

            {/* Cards List */}
            <div className="p-2 space-y-2 flex-1 overflow-y-auto max-h-[calc(100vh-270px)]">
              {stageLeads.length === 0 ? (
                <div className="p-4 text-center text-xs text-muted-foreground border border-dashed border-border rounded-lg bg-card/50">
                  No leads in this stage
                </div>
              ) : (
                stageLeads.map((lead) => (
                  <Card
                    key={lead.id}
                    onClick={() => onViewLeadDetails(lead)}
                    className="rounded-lg border border-border bg-card p-3 space-y-2 shadow-none hover:border-slate-300 dark:hover:border-slate-600 cursor-pointer transition-colors"
                  >
                    {/* Top Row: Code & Counselor */}
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-mono text-muted-foreground font-medium tabular-nums">
                        {lead.lead_code}
                      </span>
                      {lead.assigned_user_name ? (
                        <div className="flex items-center gap-1.5">
                          <div
                            className="w-4 h-4 rounded-full flex items-center justify-center text-[8px] font-semibold text-white shrink-0"
                            style={{ backgroundColor: lead.assigned_user_color || "#64748b" }}
                          >
                            {lead.assigned_user_name.charAt(0)}
                          </div>
                          <span className="text-[11px] font-medium text-muted-foreground truncate max-w-[80px]">
                            {lead.assigned_user_name.split(" ")[0]}
                          </span>
                        </div>
                      ) : (
                        <span className="text-[11px] text-muted-foreground/70">
                          Unallocated
                        </span>
                      )}
                    </div>

                    {/* Student Name */}
                    <div className="font-medium text-[13px] text-foreground truncate leading-snug">
                      {lead.name || "Unnamed Student"}
                    </div>

                    {/* School & Stream */}
                    <div className="space-y-1.5 text-xs text-muted-foreground">
                      {lead.raw_attributes.school && (
                        <div className="flex items-center gap-1.5 truncate">
                          <School className="w-3.5 h-3.5 shrink-0 text-muted-foreground/70" />
                          <span className="truncate text-xs">{lead.raw_attributes.school}</span>
                        </div>
                      )}
                      {(lead.raw_attributes.stream || lead.campaign_name) && (
                        <div className="flex flex-wrap items-center gap-1">
                          {lead.raw_attributes.stream && (
                            <span className="inline-flex items-center px-1.5 py-0.5 rounded-md text-[11px] font-medium leading-none bg-muted text-muted-foreground border border-border">
                              {lead.raw_attributes.stream}
                            </span>
                          )}
                          {lead.campaign_name && (
                            <span className="inline-flex items-center px-1.5 py-0.5 rounded-md text-[11px] font-medium leading-none bg-sky-50 dark:bg-sky-950/30 text-sky-700 dark:text-sky-300 border border-sky-200/70 dark:border-sky-800/60">
                              {lead.campaign_name}
                            </span>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Disposition & Callback Badge */}
                    {(lead.disposition_name || lead.callback_at) && (
                      <div className="space-y-1 pt-0.5">
                        {lead.disposition_name && (
                          <span
                            className="inline-flex items-center gap-1.5 px-1.5 py-0.5 rounded-md text-[11px] font-medium leading-none border border-border bg-muted/40 text-foreground"
                          >
                            <span
                              className="w-1.5 h-1.5 rounded-full shrink-0"
                              style={{ backgroundColor: lead.disposition_color || "#64748b" }}
                            />
                            <span className="truncate max-w-[170px]">{lead.disposition_name}</span>
                          </span>
                        )}

                        {lead.callback_at && (
                          <div className="flex items-center gap-1.5 text-[11px] font-medium text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/30 px-2 py-0.5 rounded-md border border-amber-200/70 dark:border-amber-800/60 tabular-nums">
                            <Clock className="w-3 h-3 shrink-0" />
                            <span>
                              Callback:{" "}
                              {new Date(lead.callback_at).toLocaleString([], {
                                month: "short",
                                day: "numeric",
                                hour: "2-digit",
                                minute: "2-digit",
                              })}
                            </span>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Contacts & Quick Advance */}
                    <div className="flex items-center justify-between pt-2 border-t border-border text-[11px]">
                      <div className="flex items-center gap-1">
                        <span className="font-mono text-muted-foreground text-[11px] tabular-nums">
                          {lead.phone || "No phone"}
                        </span>
                        {lead.phone && (
                          <>
                            <button
                              onClick={(e) => handleTriggerCall(lead.id, e)}
                              disabled={dialingLeadId === lead.id}
                              className="p-1 rounded-md text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
                              title="Call Student via Secure Intent"
                            >
                              {dialingLeadId === lead.id ? (
                                <Loader2 className="w-3 h-3 animate-spin" />
                              ) : (
                                <PhoneCall className="w-3 h-3" />
                              )}
                            </button>
                            <button
                              onClick={(e) => handleTriggerWhatsApp(lead.id, e)}
                              className="p-1 rounded-md text-muted-foreground hover:text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/30 transition-colors cursor-pointer"
                              title="WhatsApp Student via Secure Intent"
                            >
                              <MessageSquare className="w-3 h-3" />
                            </button>
                          </>
                        )}
                      </div>

                      {stage.next && (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={(e) => {
                            e.stopPropagation();
                            onUpdateLeadStatus(lead.id, stage.next!);
                          }}
                          className="h-6 px-1.5 text-[11px] gap-1 text-muted-foreground hover:text-foreground hover:bg-muted font-medium rounded-md cursor-pointer"
                        >
                          <span>Move</span>
                          <ArrowRight className="w-3 h-3" />
                        </Button>
                      )}
                    </div>
                  </Card>
                ))
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
