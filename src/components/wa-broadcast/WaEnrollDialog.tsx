"use client";

import React, { useEffect, useRef, useState } from "react";
import { CrmAudienceFilterPicker } from "@/components/voice-broadcast/CrmAudienceFilterPicker";
import type { WaBroadcastCampaign } from "@/types/crm";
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

interface WaEnrollDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  campaign: WaBroadcastCampaign | null;
  onEnrolled: () => void | Promise<void>;
  onShowToast?: (text: string, type?: "success" | "error") => void;
}

export function WaEnrollDialog({
  open,
  onOpenChange,
  campaign,
  onEnrolled,
  onShowToast,
}: WaEnrollDialogProps) {
  const [enrollTab, setEnrollTab] = useState<"crm" | "text">("crm");
  const [enrolling, setEnrolling] = useState(false);
  const [rawNumbersText, setRawNumbersText] = useState("");
  const [summary, setSummary] = useState<{
    enqueued_count: number;
    skipped_count: number;
    linked_crm_count: number;
  } | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setSummary(null);
    setRawNumbersText("");
    setEnrollTab("crm");
  }, [open, campaign?.id]);

  const handleCsvUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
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
    setSummary(null);
    try {
      const res = await fetch(`/api/wa-broadcast/campaigns/${campaign.id}/enroll`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to enroll leads");
      if (data.summary) {
        setSummary(data.summary);
        onShowToast?.(
          `Enrolled ${data.summary.enqueued_count} lead(s) (${data.summary.skipped_count} skipped)`,
          "success"
        );
      }
      await onEnrolled();
    } catch (err: any) {
      onShowToast?.(err?.message || "Failed to enroll leads", "error");
    } finally {
      setEnrolling(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-3xl max-h-[90vh] flex flex-col">
        <DialogHeader>
          <DialogTitle className="text-base font-bold">
            Enroll Leads into {campaign?.name || "WhatsApp Broadcast"}
          </DialogTitle>
          <DialogDescription className="text-xs">
            Filter leads directly from your CRM database or paste/upload CSV numbers. Matching CRM leads link automatically to Lead Timeline.
          </DialogDescription>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {summary && (
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-800 dark:text-emerald-200">
              Enrolled <strong>{summary.enqueued_count}</strong> recipient(s) ·{" "}
              <strong>{summary.linked_crm_count}</strong> linked to CRM leads ·{" "}
              {summary.skipped_count} skipped (duplicates/invalid).
            </div>
          )}

          <Tabs
            value={enrollTab}
            onValueChange={(v) => setEnrollTab((v as "crm" | "text") || "crm")}
          >
            <TabsList>
              <TabsTrigger value="crm">Filter from CRM</TabsTrigger>
              <TabsTrigger value="text">Paste / CSV Upload</TabsTrigger>
            </TabsList>

            <TabsContent value="crm" className="pt-3">
              <CrmAudienceFilterPicker
                enrolling={enrolling}
                onEnroll={(filterParams, limit) =>
                  executeEnroll({
                    mode: "crm",
                    crmFilter: { filterParams, limit },
                  })
                }
              />
            </TabsContent>

            <TabsContent value="text" className="pt-3 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-muted-foreground">
                  One per line (`9876543210` or `Student Name, 9876543210`)
                </span>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".csv,.txt"
                  className="hidden"
                  onChange={handleCsvUpload}
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => fileInputRef.current?.click()}
                  className="h-8 text-xs gap-1.5"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Upload CSV</span>
                </Button>
              </div>
              <textarea
                value={rawNumbersText}
                onChange={(e) => setRawNumbersText(e.target.value)}
                rows={8}
                placeholder={"Ananya Sharma, +919876543210\n+919434011223"}
                className="w-full rounded-xl border border-input bg-card p-3 text-xs font-mono"
              />
              <Button
                type="button"
                variant="brand"
                size="sm"
                disabled={enrolling || !rawNumbersText.trim()}
                onClick={() =>
                  executeEnroll({ mode: "text", rawText: rawNumbersText })
                }
              >
                {enrolling && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Enroll Numbers</span>
              </Button>
            </TabsContent>
          </Tabs>
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" size="sm" onClick={() => onOpenChange(false)}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
