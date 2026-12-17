"use client";

import React from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  AlertTriangle,
  Layers,
  UserCheck,
  Target,
  Users,
  Loader2,
  ArrowRight,
} from "lucide-react";
import { CampaignDistributionCard } from "@/components/crm/CampaignDistributionCard";

export interface LeadImpactPreview {
  action: "campaign_change" | "assign_change";
  total_leads: number;
  assigned_count: number;
  reassign_from_others_count: number;
  prior_work_count: number;
  active_batch_count: number;
  different_campaign_count: number;
  affected_callers: { id: string; name: string; count: number }[];
  affected_batches: { id: string; name: string; count: number }[];
  affected_campaigns: { id: string; name: string; count: number }[];
  no_campaign_count?: number;
  same_campaign_count?: number;
  other_campaigns_total_count?: number;
  has_clashes: boolean;
}

export interface ChangeImpactWarningModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConfirm: () => void | Promise<void>;
  loading?: boolean;
  action: "campaign_change" | "assign_change";
  targetLabel: string;
  sourceContext: "bulk_campaign" | "bulk_assign" | "drawer" | "table_inline";
  preview: LeadImpactPreview | null;
}

export function ChangeImpactWarningModal({
  isOpen,
  onClose,
  onConfirm,
  loading = false,
  action,
  targetLabel,
  sourceContext,
  preview,
}: ChangeImpactWarningModalProps) {
  if (!preview) {
    return null;
  }

  const showBatchClash = preview.active_batch_count > 0;
  const showCallerReassignClash =
    action === "assign_change" &&
    (preview.reassign_from_others_count > 0 || preview.prior_work_count > 0);
  const showCampaignClash = preview.different_campaign_count > 0;
  const showAssignedCampaignNotice =
    action === "campaign_change" &&
    preview.assigned_count > 0 &&
    preview.active_batch_count === 0;

  const actionTitle =
    action === "campaign_change"
      ? "Campaign Change Impact"
      : "Lead Assignment Impact";

  const leadWord = preview.total_leads === 1 ? "lead" : "leads";

  return (
    <Dialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!loading && !open) {
          onClose();
        }
      }}
    >
      <DialogContent className="sm:max-w-lg rounded-xl p-4 sm:p-5 gap-3.5 max-h-[85vh] overflow-y-auto">
        <DialogHeader className="space-y-1.5">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-500 shrink-0">
              <AlertTriangle className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <DialogTitle className="text-base font-bold text-foreground">
                {actionTitle}
              </DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground mt-0.5 flex flex-wrap items-center gap-1">
                <span>
                  Review effects on{" "}
                  <span className="font-semibold text-foreground">
                    {preview.total_leads.toLocaleString()} {leadWord}
                  </span>
                </span>
                <ArrowRight className="w-3 h-3 text-muted-foreground shrink-0" />
                <span className="font-semibold text-foreground truncate">
                  {targetLabel}
                </span>
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="space-y-2.5">
          {/* 1. Active Assignment Batch Clash */}
          {showBatchClash && (
            <div className="p-3 rounded-xl border border-amber-500/25 bg-amber-500/5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
                  <Layers className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                  <span>Active Assignment Batch Clash</span>
                </div>
                <Badge
                  variant="outline"
                  className="text-[11px] border-amber-500/30 text-amber-600 dark:text-amber-400 bg-amber-500/10"
                >
                  {preview.active_batch_count.toLocaleString()} affected
                </Badge>
              </div>

              {preview.affected_batches.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {preview.affected_batches.map((batch) => (
                    <Badge
                      key={batch.id}
                      variant="secondary"
                      className="text-[11px] font-medium"
                    >
                      {batch.name} ({batch.count.toLocaleString()})
                    </Badge>
                  ))}
                </div>
              )}

              <p className="text-xs text-muted-foreground leading-relaxed">
                {action === "campaign_change" ? (
                  <>
                    Batch report funnel columns stay tied to the batch&apos;s
                    configured campaign, while callers working these leads
                    immediately see the new campaign&apos;s allowed
                    dispositions.
                  </>
                ) : (
                  <>
                    Open batch rows for the previous caller get a handoff
                    snapshot (
                    <code className="text-[11px] text-foreground">
                      handoff_status
                    </code>
                    ,{" "}
                    <code className="text-[11px] text-foreground">
                      handoff_disposition_id
                    </code>
                    ,{" "}
                    <code className="text-[11px] text-foreground">
                      handoff_attempt_count
                    </code>
                    ), freezing their report numbers and incrementing{" "}
                    <code className="text-[11px] text-foreground">
                      reassigned_out_count
                    </code>
                    .
                  </>
                )}
              </p>
            </div>
          )}

          {/* 2. Caller Reassignment & Queue Reset */}
          {showCallerReassignClash && (
            <div className="p-3 rounded-xl border border-orange-500/25 bg-orange-500/5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
                  <UserCheck className="w-3.5 h-3.5 text-orange-500 shrink-0" />
                  <span>Caller Reassignment &amp; Queue Reset</span>
                </div>
                <div className="flex items-center gap-1.5">
                  {preview.reassign_from_others_count > 0 && (
                    <Badge
                      variant="outline"
                      className="text-[11px] border-orange-500/30 text-orange-600 dark:text-orange-400 bg-orange-500/10"
                    >
                      {preview.reassign_from_others_count.toLocaleString()}{" "}
                      reassigned
                    </Badge>
                  )}
                  {preview.prior_work_count > 0 && (
                    <Badge
                      variant="outline"
                      className="text-[11px] border-orange-500/30 text-orange-600 dark:text-orange-400 bg-orange-500/10"
                    >
                      {preview.prior_work_count.toLocaleString()} with prior work
                    </Badge>
                  )}
                </div>
              </div>

              {preview.affected_callers.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {preview.affected_callers.map((caller) => (
                    <Badge
                      key={caller.id}
                      variant="secondary"
                      className="text-[11px] font-medium"
                    >
                      {caller.name} ({caller.count.toLocaleString()})
                    </Badge>
                  ))}
                </div>
              )}

              <p className="text-xs text-muted-foreground leading-relaxed">
                {preview.prior_work_count > 0 ? (
                  <>
                    Leads with prior work (
                    <span className="font-semibold text-foreground">
                      {preview.prior_work_count.toLocaleString()}
                    </span>
                    ) reset to{" "}
                    <span className="font-semibold text-foreground">New</span> (
                    <code className="text-[11px] text-foreground">
                      attempt_count = 0
                    </code>
                    , disposition cleared) while archiving{" "}
                    <code className="text-[11px] text-foreground">
                      previous_counselor_name
                    </code>
                    ,{" "}
                    <code className="text-[11px] text-foreground">
                      previous_disposition_name
                    </code>
                    , and{" "}
                    <code className="text-[11px] text-foreground">
                      previous_notes
                    </code>
                    .
                  </>
                ) : (
                  <>
                    Reassigning from current callers transfers ownership to{" "}
                    <span className="font-semibold text-foreground">
                      {targetLabel}
                    </span>
                    .
                  </>
                )}
              </p>

              {sourceContext === "table_inline" && (
                <p className="text-xs text-muted-foreground leading-relaxed border-t border-orange-500/15 pt-1.5">
                  Inline table reassignment closes the previous batch row
                  without adding the lead to a new assignment batch.
                </p>
              )}
            </div>
          )}

          {/* 3. Campaign Attribution Clash */}
          {showCampaignClash && (
            <div className="p-3 rounded-xl border border-blue-500/25 bg-blue-500/5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
                  <Target className="w-3.5 h-3.5 text-blue-500 shrink-0" />
                  <span>Campaign Attribution Clash</span>
                </div>
                <Badge
                  variant="outline"
                  className="text-[11px] border-blue-500/30 text-blue-600 dark:text-blue-400 bg-blue-500/10"
                >
                  {preview.different_campaign_count.toLocaleString()} changing
                </Badge>
              </div>

              <CampaignDistributionCard
                preview={preview}
                targetCampaignName={targetLabel}
              />

              <p className="text-xs text-muted-foreground leading-relaxed">
                <code className="text-[11px] text-foreground">
                  leads.campaign_id
                </code>{" "}
                updates immediately, switching allowed dispositions and funnel
                mapping in the Lead Drawer.
              </p>
            </div>
          )}

          {/* 4. Assigned Callers Notice on campaign_change (when no active batch card) */}
          {showAssignedCampaignNotice && (
            <div className="p-3 rounded-xl border border-border bg-muted/30 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
                  <Users className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                  <span>Assigned Callers Affected</span>
                </div>
                <Badge variant="secondary" className="text-[11px]">
                  {preview.assigned_count.toLocaleString()} assigned
                </Badge>
              </div>

              {preview.affected_callers.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {preview.affected_callers.map((caller) => (
                    <Badge
                      key={caller.id}
                      variant="secondary"
                      className="text-[11px] font-medium"
                    >
                      {caller.name} ({caller.count.toLocaleString()})
                    </Badge>
                  ))}
                </div>
              )}

              <p className="text-xs text-muted-foreground leading-relaxed">
                Callers currently working these leads will immediately see the
                new campaign&apos;s dispositions.
              </p>
            </div>
          )}
        </div>

        <DialogFooter className="gap-2 sm:gap-2 pt-1">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onClose}
            disabled={loading}
          >
            Cancel
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={onConfirm}
            disabled={loading}
          >
            {loading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            {loading ? "Applying..." : "Confirm Proceed"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
