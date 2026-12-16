"use client";

import React, { useEffect, useRef, useState } from "react";
import { EnrollSummary, VbCampaign } from "./types";
import { CrmAudienceFilterPicker } from "./CrmAudienceFilterPicker";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Loader2, Upload } from "lucide-react";

export interface EnrollNumbersDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  campaign: VbCampaign | null;
  onEnrolled: () => void | Promise<void>;
  onShowToast?: (text: string, type: "success" | "error") => void;
}

export function EnrollNumbersDialog({
  open,
  onOpenChange,
  campaign,
  onEnrolled,
  onShowToast,
}: EnrollNumbersDialogProps) {
  const [enrollTab, setEnrollTab] = useState<"text" | "crm">("text");
  const [enrolling, setEnrolling] = useState(false);
  const [rawNumbersText, setRawNumbersText] = useState("");
  const [enrollSummary, setEnrollSummary] = useState<EnrollSummary | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setEnrollSummary(null);
    setRawNumbersText("");
    setEnrollTab("text");
  }, [open, campaign?.id]);

  const handleCsvFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === "string" ? reader.result : "";
      setRawNumbersText((prev) => (prev ? `${prev}\n${content}` : content));
    };
    reader.readAsText(file);
    e.target.value = "";
  };

  const executeEnroll = async (body: Record<string, unknown>) => {
    if (!campaign) return;
    setEnrolling(true);
    setEnrollSummary(null);
    try {
      const res = await fetch(`/api/voice-broadcast/campaigns/${campaign.id}/enroll`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to enroll numbers");

      if (data.summary) {
        setEnrollSummary(data.summary);
        onShowToast?.(
          `Enqueued ${data.summary.enqueued_count} number(s) (${data.summary.skipped_count} skipped)`,
          "success"
        );
      }
      await onEnrolled();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to enroll numbers";
      onShowToast?.(msg, "error");
    } finally {
      setEnrolling(false);
    }
  };

  const handleEnrollTextSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!campaign || enrollTab !== "text") return;
    if (!rawNumbersText.trim()) {
      onShowToast?.("Paste phone numbers or upload a CSV first", "error");
      return;
    }
    await executeEnroll({ mode: "text", rawText: rawNumbersText });
  };

  const handleEnrollCrm = async (filterParams: Record<string, unknown>, limit: number) => {
    await executeEnroll({
      mode: "crm",
      crmFilter: { filterParams, limit },
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-4xl">
        <DialogHeader>
          <DialogTitle className="text-base">
            Add Numbers to {campaign?.name || "Campaign"}
          </DialogTitle>
          <DialogDescription>
            Paste numbers / upload a CSV, or filter &amp; enroll matching CRM leads directly.
          </DialogDescription>
        </DialogHeader>

        <div className="p-4 space-y-3 max-h-[82vh] overflow-y-auto">
          <Tabs
            value={enrollTab}
            onValueChange={(v) => setEnrollTab((v as "text" | "crm") || "text")}
          >
            <TabsList className="w-full">
              <TabsTrigger value="text" className="text-xs">
                Paste / CSV Numbers
              </TabsTrigger>
              <TabsTrigger value="crm" className="text-xs">
                Select CRM Leads
              </TabsTrigger>
            </TabsList>

            <TabsContent value="text" className="pt-2">
              <form onSubmit={handleEnrollTextSubmit} className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold text-foreground">
                    One per line (Phone or Name, Phone)
                  </span>
                  <div>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".csv,.txt"
                      onChange={handleCsvFileUpload}
                      className="hidden"
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => fileInputRef.current?.click()}
                      className="h-7 px-2 text-xs gap-1 cursor-pointer"
                    >
                      <Upload className="w-3 h-3" />
                      <span>Load CSV</span>
                    </Button>
                  </div>
                </div>

                <textarea
                  rows={7}
                  value={rawNumbersText}
                  onChange={(e) => setRawNumbersText(e.target.value)}
                  placeholder={"9876543210\nAarav Sharma, 9811223344\nPriya Nair, +919822334455"}
                  className="w-full rounded-md border border-border bg-background p-2.5 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-ring/30"
                />

                {enrollSummary && (
                  <div className="rounded-lg border border-border bg-muted/30 p-3 text-xs space-y-1.5 tabular-nums">
                    <div className="font-semibold text-foreground">Enrollment Summary</div>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] text-muted-foreground">
                      <span>Candidates: {enrollSummary.total_candidates}</span>
                      <span className="text-emerald-600 dark:text-emerald-400 font-medium">
                        Enqueued: {enrollSummary.enqueued_count}
                      </span>
                      <span>Skipped: {enrollSummary.skipped_count}</span>
                      <span>CRM Linked: {enrollSummary.linked_crm_count}</span>
                    </div>
                  </div>
                )}

                <DialogFooter className="pt-2 px-0 pb-0 border-t-0 bg-transparent">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => onOpenChange(false)}
                    className="h-8 text-xs cursor-pointer"
                  >
                    Close
                  </Button>
                  <Button
                    type="submit"
                    size="sm"
                    disabled={enrolling}
                    className="h-8 text-xs gap-1.5 cursor-pointer"
                  >
                    {enrolling && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    <span>Enroll Numbers</span>
                  </Button>
                </DialogFooter>
              </form>
            </TabsContent>

            <TabsContent value="crm" className="pt-2 space-y-3">
              <CrmAudienceFilterPicker onEnroll={handleEnrollCrm} enrolling={enrolling} />

              {enrollSummary && (
                <div className="rounded-lg border border-border bg-muted/30 p-3 text-xs space-y-1.5 tabular-nums">
                  <div className="font-semibold text-foreground">Enrollment Summary</div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] text-muted-foreground">
                    <span>Candidates: {enrollSummary.total_candidates}</span>
                    <span className="text-emerald-600 dark:text-emerald-400 font-medium">
                      Enqueued: {enrollSummary.enqueued_count}
                    </span>
                    <span>Skipped: {enrollSummary.skipped_count}</span>
                    <span>CRM Linked: {enrollSummary.linked_crm_count}</span>
                  </div>
                </div>
              )}

              <DialogFooter className="pt-1 px-0 pb-0 border-t-0 bg-transparent">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => onOpenChange(false)}
                  className="h-8 text-xs cursor-pointer"
                >
                  Close
                </Button>
              </DialogFooter>
            </TabsContent>
          </Tabs>
        </div>
      </DialogContent>
    </Dialog>
  );
}
