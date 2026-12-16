"use client";

import React, { useEffect, useMemo, useState } from "react";
import { IvrItem, VbCampaign, VoiceBroadcastSettings, parseDidsList } from "./types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { KeyRound, Loader2 } from "lucide-react";

export interface CampaignFormModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editingCampaign: VbCampaign | null;
  ivrs: IvrItem[];
  ivrsLoading: boolean;
  settings: VoiceBroadcastSettings | null;
  trunkCapacity: number;
  onSaved: (campaign?: VbCampaign) => void | Promise<void>;
  onShowToast?: (text: string, type: "success" | "error") => void;
}

export function CampaignFormModal({
  open,
  onOpenChange,
  editingCampaign,
  ivrs,
  ivrsLoading,
  settings,
  trunkCapacity,
  onSaved,
  onShowToast,
}: CampaignFormModalProps) {
  const [submitting, setSubmitting] = useState(false);
  const [name, setName] = useState("");
  const [ivrId, setIvrId] = useState("");
  const [ivrName, setIvrName] = useState("");
  const [ivrManualMode, setIvrManualMode] = useState(false);
  const [apiKeyOverride, setApiKeyOverride] = useState("");
  const [didMode, setDidMode] = useState<"rotate" | "single">("rotate");
  const [singleDid, setSingleDid] = useState("");
  const [concurrency, setConcurrency] = useState("5");
  const [interCallDelay, setInterCallDelay] = useState("2");
  const [dedupIntra, setDedupIntra] = useState(true);
  const [dedupCross, setDedupCross] = useState(true);
  const [enableCooldown, setEnableCooldown] = useState(false);

  const availableDids = useMemo(() => parseDidsList(settings?.active_dids), [settings]);
  const effectiveCapacity = Math.max(1, trunkCapacity || 15);

  useEffect(() => {
    if (!open) return;

    const defaultDid = settings?.single_did || availableDids[0] || "";

    if (editingCampaign) {
      const ivrIdStr = String(editingCampaign.ivr_id || "");
      const existsInProfiles = ivrs.some((i) => String(i.id) === ivrIdStr);
      setName(editingCampaign.name || "");
      setIvrId(ivrIdStr);
      setIvrName(editingCampaign.ivr_name || "");
      setIvrManualMode(ivrs.length > 0 && !existsInProfiles && Boolean(ivrIdStr));
      setApiKeyOverride("");
      setDidMode(editingCampaign.did_mode === "single" ? "single" : "rotate");
      setSingleDid(editingCampaign.single_did || defaultDid);
      setConcurrency(String(editingCampaign.concurrency || 5));
      setInterCallDelay(String(editingCampaign.inter_call_delay ?? 2));
      setDedupIntra(Boolean(editingCampaign.dedup_intra_campaign ?? true));
      setDedupCross(Boolean(editingCampaign.dedup_cross_active ?? true));
      setEnableCooldown(Boolean(editingCampaign.enable_cooldown ?? false));
    } else {
      const firstIvr = ivrs[0];
      setName("");
      setIvrId(firstIvr ? String(firstIvr.id) : "");
      setIvrName(firstIvr ? firstIvr.name || "" : "");
      setIvrManualMode(false);
      setApiKeyOverride("");
      setDidMode("rotate");
      setSingleDid(defaultDid);
      setConcurrency(String(Math.min(5, effectiveCapacity)));
      setInterCallDelay("2");
      setDedupIntra(true);
      setDedupCross(true);
      setEnableCooldown(false);
    }
  }, [open, editingCampaign, ivrs, settings, availableDids, effectiveCapacity]);

  // If IVRs finish loading after modal opens for a new campaign, auto-select the first profile
  useEffect(() => {
    if (!open || editingCampaign || ivrManualMode || ivrId || ivrs.length === 0) return;
    setIvrId(String(ivrs[0].id));
    setIvrName(ivrs[0].name || "");
  }, [open, editingCampaign, ivrManualMode, ivrId, ivrs]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !ivrId.trim()) {
      onShowToast?.("Campaign name and IVR selection are required", "error");
      return;
    }

    const chosenIvr = ivrs.find((i) => String(i.id) === String(ivrId));
    const parsedDelay = parseInt(interCallDelay, 10);
    const clampedDelay = Math.max(0, Math.min(60, Number.isNaN(parsedDelay) ? 2 : parsedDelay));
    const clampedConcurrency = Math.max(
      1,
      Math.min(effectiveCapacity, parseInt(concurrency, 10) || 5)
    );

    setSubmitting(true);
    try {
      const payload: Record<string, unknown> = {
        name: name.trim(),
        ivr_id: ivrId.trim(),
        ivr_name: (ivrManualMode ? ivrName.trim() : chosenIvr?.name) || ivrId.trim(),
        did_mode: didMode,
        single_did: didMode === "single" ? singleDid.trim() || null : null,
        concurrency: clampedConcurrency,
        inter_call_delay: clampedDelay,
        dedup_intra_campaign: dedupIntra,
        dedup_cross_active: dedupCross,
        enable_cooldown: enableCooldown,
      };
      if (apiKeyOverride.trim()) {
        payload.api_key = apiKeyOverride.trim();
      }

      const isEdit = Boolean(editingCampaign);
      const res = await fetch(
        isEdit
          ? `/api/voice-broadcast/campaigns/${editingCampaign!.id}`
          : "/api/voice-broadcast/campaigns",
        {
          method: isEdit ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || `Failed to ${isEdit ? "update" : "create"} voice broadcast`);
      }

      await onSaved(data.campaign);
      onShowToast?.(`${isEdit ? "Updated" : "Created"} "${name.trim()}"`, "success");
      onOpenChange(false);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to save campaign";
      onShowToast?.(msg, "error");
    } finally {
      setSubmitting(false);
    }
  };

  const selectedIvr = ivrs.find((i) => String(i.id) === String(ivrId));

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="text-base">
            {editingCampaign ? "Edit Voice Broadcast" : "New Voice Broadcast"}
          </DialogTitle>
          <DialogDescription>
            Select a Saved IVR Profile and configure dialing concurrency &amp; deduplication.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="p-4 space-y-3 max-h-[75vh] overflow-y-auto">
          <div className="space-y-1">
            <label className="text-[11px] font-semibold text-foreground">Campaign Name *</label>
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Admission Counseling Reminder - Batch A"
              className="h-8 text-xs"
              required
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="text-[11px] font-semibold text-foreground">Smartflo IVR Flow *</label>
              {ivrs.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setIvrManualMode((m) => !m);
                    setIvrId("");
                    setIvrName("");
                  }}
                  className="text-[11px] text-muted-foreground hover:text-foreground underline cursor-pointer"
                >
                  {ivrManualMode ? "Pick from Saved IVRs" : "Enter IVR ID manually"}
                </button>
              )}
            </div>

            {ivrs.length > 0 && !ivrManualMode ? (
              <>
                <Select
                  value={ivrId}
                  onValueChange={(v) => {
                    const val = v || "";
                    setIvrId(val);
                    const found = ivrs.find((i) => String(i.id) === val);
                    setIvrName(found?.name || "");
                  }}
                >
                  <SelectTrigger className="w-full h-8 text-xs">
                    <SelectValue
                      placeholder={ivrsLoading ? "Loading IVRs..." : "Select a Saved IVR Profile"}
                    />
                  </SelectTrigger>
                  <SelectContent>
                    {ivrs.map((ivr) => (
                      <SelectItem key={String(ivr.id)} value={String(ivr.id)}>
                        #{ivr.id} — {ivr.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>

                {selectedIvr && (
                  <div className="flex items-center justify-between rounded-md border border-border bg-muted/30 px-2.5 py-1.5 text-[11px]">
                    <span className="text-muted-foreground truncate">
                      IVR: <span className="font-medium text-foreground">{selectedIvr.name}</span> (#
                      {selectedIvr.id})
                    </span>
                    {selectedIvr.has_api_key ? (
                      <span className="text-emerald-600 dark:text-emerald-400 font-medium flex items-center gap-1 shrink-0">
                        <KeyRound className="w-3 h-3" />
                        Paired API Key Configured
                      </span>
                    ) : (
                      <span className="text-muted-foreground shrink-0">Uses Default API Key</span>
                    )}
                  </div>
                )}
              </>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <Input
                  value={ivrId}
                  onChange={(e) => setIvrId(e.target.value)}
                  placeholder="Enter Smartflo IVR ID (e.g. 90246)"
                  className="h-8 text-xs font-mono"
                />
                <Input
                  value={ivrName}
                  onChange={(e) => setIvrName(e.target.value)}
                  placeholder="IVR Display Name (optional)"
                  className="h-8 text-xs"
                />
              </div>
            )}

            {ivrs.length === 0 && !ivrsLoading && (
              <p className="text-[11px] text-muted-foreground">
                No saved IVR profiles yet. Add profiles in Settings → IVR Flows, or enter an IVR ID
                manually above.
              </p>
            )}
          </div>

          <div className="space-y-1">
            <label className="text-[11px] font-semibold text-foreground">
              Campaign Click-to-Call API Key Override (optional)
            </label>
            <Input
              type="password"
              value={apiKeyOverride}
              onChange={(e) => setApiKeyOverride(e.target.value)}
              placeholder="Leave blank to use IVR's paired key or default key"
              className="h-8 text-xs font-mono"
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div className="space-y-1">
              <label className="text-[11px] font-semibold text-foreground">DID Mode</label>
              <Select
                value={didMode}
                onValueChange={(v) => setDidMode((v as "rotate" | "single") || "rotate")}
              >
                <SelectTrigger className="w-full h-8 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="rotate">Rotate Active DIDs</SelectItem>
                  <SelectItem value="single">Single DID</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {didMode === "single" ? (
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-foreground">Single DID</label>
                {availableDids.length > 0 ? (
                  <Select value={singleDid} onValueChange={(v) => setSingleDid(v || "")}>
                    <SelectTrigger className="w-full h-8 text-xs font-mono">
                      <SelectValue placeholder="Choose DID" />
                    </SelectTrigger>
                    <SelectContent>
                      {availableDids.map((did) => (
                        <SelectItem key={did} value={did}>
                          {did}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                ) : (
                  <Input
                    value={singleDid}
                    onChange={(e) => setSingleDid(e.target.value)}
                    placeholder="918069001122"
                    className="h-8 text-xs font-mono"
                  />
                )}
              </div>
            ) : (
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-foreground">
                  Concurrency (max {effectiveCapacity})
                </label>
                <Input
                  type="number"
                  min={1}
                  max={effectiveCapacity}
                  value={concurrency}
                  onChange={(e) => setConcurrency(e.target.value)}
                  className="h-8 text-xs tabular-nums"
                />
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            {didMode === "single" && (
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-foreground">
                  Concurrency (max {effectiveCapacity})
                </label>
                <Input
                  type="number"
                  min={1}
                  max={effectiveCapacity}
                  value={concurrency}
                  onChange={(e) => setConcurrency(e.target.value)}
                  className="h-8 text-xs tabular-nums"
                />
              </div>
            )}
            <div className="space-y-1">
              <label className="text-[11px] font-semibold text-foreground">
                Inter-call Delay (s, 0–60)
              </label>
              <Input
                type="number"
                min={0}
                max={60}
                step={1}
                value={interCallDelay}
                onChange={(e) => setInterCallDelay(e.target.value)}
                className="h-8 text-xs tabular-nums"
              />
            </div>
          </div>

          <div className="space-y-1.5 rounded-lg border border-border p-2.5 bg-muted/20">
            <div className="text-[11px] font-semibold text-foreground">
              Deduplication &amp; Cooldown
            </div>
            <label className="flex items-center gap-2 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={dedupIntra}
                onChange={(e) => setDedupIntra(e.target.checked)}
                className="rounded border-border accent-primary cursor-pointer"
              />
              <span>Skip duplicate numbers within this campaign</span>
            </label>
            <label className="flex items-center gap-2 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={dedupCross}
                onChange={(e) => setDedupCross(e.target.checked)}
                className="rounded border-border accent-primary cursor-pointer"
              />
              <span>Skip numbers active in other running campaigns</span>
            </label>
            <label className="flex items-center gap-2 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={enableCooldown}
                onChange={(e) => setEnableCooldown(e.target.checked)}
                className="rounded border-border accent-primary cursor-pointer"
              />
              <span>Enforce recent call cooldown window</span>
            </label>
          </div>

          <DialogFooter className="pt-2 px-0 pb-0 border-t-0 bg-transparent">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => onOpenChange(false)}
              className="h-8 text-xs cursor-pointer"
            >
              Cancel
            </Button>
            <Button
              type="submit"
              size="sm"
              disabled={submitting || !name.trim() || !ivrId.trim()}
              className="h-8 text-xs gap-1.5 cursor-pointer"
            >
              {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>{editingCampaign ? "Save Changes" : "Create Campaign"}</span>
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
