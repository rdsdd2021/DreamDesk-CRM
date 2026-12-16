"use client";

import React, { useEffect, useState } from "react";
import { IvrItem, VoiceBroadcastSettings, parseDidsList } from "./types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { StatusDotBadge } from "@/components/ui/StatusDotBadge";
import {
  ChevronDown,
  ChevronRight,
  KeyRound,
  Loader2,
  Pencil,
  PhoneCall,
  Plus,
  Star,
  Trash2,
  Volume2,
  X,
} from "lucide-react";

export interface VoiceSettingsViewProps {
  settings: VoiceBroadcastSettings | null;
  ivrs: IvrItem[];
  ivrsLoading: boolean;
  onRefreshIvrs: () => void | Promise<void>;
  onSettingsSaved: (updated: VoiceBroadcastSettings) => void | Promise<void>;
  onShowToast?: (text: string, type: "success" | "error") => void;
}

export function VoiceSettingsView({
  settings,
  ivrs,
  ivrsLoading,
  onRefreshIvrs,
  onSettingsSaved,
  onShowToast,
}: VoiceSettingsViewProps) {
  // Step 1 & 2: Smartflo Connection + DIDs form state
  const [savingSettings, setSavingSettings] = useState(false);
  const [formEnabled, setFormEnabled] = useState(true);
  const [formToken, setFormToken] = useState("");
  const [formDidsList, setFormDidsList] = useState<string[]>([]);
  const [newDidInput, setNewDidInput] = useState("");
  const [bulkDidsOpen, setBulkDidsOpen] = useState(false);
  const [bulkDidsText, setBulkDidsText] = useState("");
  const [formSingleDid, setFormSingleDid] = useState("");
  const [formTrunkCapacity, setFormTrunkCapacity] = useState("15");
  const [formRingTimeout, setFormRingTimeout] = useState("30");
  const [formCallTimeout, setFormCallTimeout] = useState("120");
  const [showAdvancedTrunk, setShowAdvancedTrunk] = useState(false);

  // Step 3: Saved IVR Profiles CRUD state
  const [ivrFormOpen, setIvrFormOpen] = useState(false);
  const [editingIvrId, setEditingIvrId] = useState<string | null>(null);
  const [ivrIdInput, setIvrIdInput] = useState("");
  const [ivrNameInput, setIvrNameInput] = useState("");
  const [ivrApiKeyInput, setIvrApiKeyInput] = useState("");
  const [ivrDescInput, setIvrDescInput] = useState("");
  const [savingIvr, setSavingIvr] = useState(false);
  const [deletingIvrId, setDeletingIvrId] = useState<string | null>(null);

  useEffect(() => {
    setFormEnabled(settings?.is_enabled ?? true);
    setFormToken("");
    setFormDidsList(parseDidsList(settings?.active_dids));
    setNewDidInput("");
    setBulkDidsText("");
    setBulkDidsOpen(false);
    setFormSingleDid(settings?.single_did || "");
    setFormTrunkCapacity(String(settings?.trunk_capacity ?? 15));
    setFormRingTimeout(String(settings?.customer_ring_timeout ?? 30));
    setFormCallTimeout(String(settings?.call_timeout ?? 120));
  }, [settings]);

  const handleAddSingleDid = () => {
    const trimmed = newDidInput.trim();
    if (!trimmed) return;
    setFormDidsList((prev) => (prev.includes(trimmed) ? prev : [...prev, trimmed]));
    setNewDidInput("");
  };

  const handleAddBulkDids = () => {
    const parsed = parseDidsList(bulkDidsText);
    if (parsed.length === 0) return;
    setFormDidsList((prev) => {
      const set = new Set(prev);
      parsed.forEach((d) => set.add(d));
      return Array.from(set);
    });
    setBulkDidsText("");
    setBulkDidsOpen(false);
  };

  const handleRemoveDid = (did: string) => {
    setFormDidsList((prev) => prev.filter((d) => d !== did));
    if (formSingleDid === did) {
      setFormSingleDid("");
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      const trunkCap = Math.max(1, parseInt(formTrunkCapacity, 10) || 15);
      const ringTimeout = Math.max(5, parseInt(formRingTimeout, 10) || 30);
      const callTimeout = Math.max(10, Math.min(3600, parseInt(formCallTimeout, 10) || 120));

      const payload: Record<string, unknown> = {
        is_enabled: formEnabled,
        active_dids: formDidsList,
        single_did: formSingleDid.trim() || null,
        trunk_capacity: trunkCap,
        customer_ring_timeout: ringTimeout,
        call_timeout: callTimeout,
      };
      if (formToken.trim()) {
        payload.smartflo_token = formToken.trim();
      }

      const res = await fetch("/api/voice-broadcast/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to save settings");

      const updated: VoiceBroadcastSettings = data.settings ?? {
        ...(settings || {}),
        is_enabled: formEnabled,
        has_token: Boolean(settings?.has_token || formToken.trim()),
        active_dids: formDidsList,
        single_did: formSingleDid.trim() || null,
        trunk_capacity: trunkCap,
        customer_ring_timeout: ringTimeout,
        call_timeout: callTimeout,
      };

      await onSettingsSaved(updated);
      setFormToken("");
      onShowToast?.("Voice broadcast settings saved", "success");
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to save settings";
      onShowToast?.(msg, "error");
    } finally {
      setSavingSettings(false);
    }
  };

  const openAddIvrForm = () => {
    setEditingIvrId(null);
    setIvrIdInput("");
    setIvrNameInput("");
    setIvrApiKeyInput("");
    setIvrDescInput("");
    setIvrFormOpen(true);
  };

  const openEditIvrForm = (ivr: IvrItem) => {
    setEditingIvrId(String(ivr.id));
    setIvrIdInput(String(ivr.id));
    setIvrNameInput(ivr.name || "");
    setIvrApiKeyInput("");
    setIvrDescInput(ivr.description || "");
    setIvrFormOpen(true);
  };

  const handleSaveIvrProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    const numId = Number(ivrIdInput.trim());
    if (!Number.isFinite(numId) || numId <= 0 || !ivrNameInput.trim()) {
      onShowToast?.("Valid numeric IVR ID and IVR Name are required", "error");
      return;
    }

    setSavingIvr(true);
    try {
      const isEdit = editingIvrId !== null;
      const body: Record<string, unknown> = {
        id: Math.floor(numId),
        name: ivrNameInput.trim(),
        description: ivrDescInput.trim() || null,
      };
      if (ivrApiKeyInput.trim()) {
        body.default_api_key = ivrApiKeyInput.trim();
      }

      const res = await fetch("/api/voice-broadcast/ivrs", {
        method: isEdit ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to save IVR profile");

      setIvrFormOpen(false);
      setEditingIvrId(null);
      await onRefreshIvrs();
      onShowToast?.(isEdit ? "IVR profile updated" : "IVR profile added", "success");
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to save IVR profile";
      onShowToast?.(msg, "error");
    } finally {
      setSavingIvr(false);
    }
  };

  const handleDeleteIvrProfile = async (ivr: IvrItem) => {
    setDeletingIvrId(String(ivr.id));
    try {
      const res = await fetch(
        `/api/voice-broadcast/ivrs?id=${encodeURIComponent(String(ivr.id))}`,
        {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: Number(ivr.id) }),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to delete IVR profile");

      await onRefreshIvrs();
      onShowToast?.(`Deleted IVR "${ivr.name}"`, "success");
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to delete IVR profile";
      onShowToast?.(msg, "error");
    } finally {
      setDeletingIvrId(null);
    }
  };

  const isConnected = Boolean(settings?.has_token);

  return (
    <div className="space-y-4">
      <form onSubmit={handleSaveSettings} className="space-y-4">
        {/* 1. Smartflo Connection */}
        <section className="rounded-lg border border-border bg-card p-4 space-y-3">
          <div className="pb-2.5 border-b border-border flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-start gap-2.5">
              <span className="inline-flex items-center justify-center h-5 w-5 rounded-full bg-muted text-[11px] font-semibold text-foreground shrink-0 mt-0.5 tabular-nums">
                1
              </span>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="text-sm font-semibold text-foreground flex items-center gap-1.5">
                    <KeyRound className="w-3.5 h-3.5 text-muted-foreground" />
                    Smartflo Connection
                  </h3>
                  <StatusDotBadge tone={isConnected ? "positive" : "warning"}>
                    {isConnected ? "Connected" : "Needs Token"}
                  </StatusDotBadge>
                </div>
                <p className="text-[11px] text-muted-foreground mt-0.5">
                  Bearer token used to authenticate outbound calls and fetch call records (CDRs).
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowAdvancedTrunk((v) => !v)}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground hover:text-foreground cursor-pointer shrink-0"
            >
              {showAdvancedTrunk ? (
                <ChevronDown className="w-3.5 h-3.5" />
              ) : (
                <ChevronRight className="w-3.5 h-3.5" />
              )}
              <span>Advanced Trunk &amp; Timeouts</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 items-end">
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                <label className="text-[11px] font-semibold text-foreground">
                  Smartflo Bearer Token
                </label>
                {settings?.has_token && (
                  <span className="text-[10px] font-mono text-muted-foreground truncate">
                    Saved: {settings.smartflo_token_masked || "••••••••"}
                  </span>
                )}
              </div>
              <Input
                type="password"
                value={formToken}
                onChange={(e) => setFormToken(e.target.value)}
                placeholder={
                  settings?.has_token ? "Leave blank to keep existing token" : "Enter Smartflo token"
                }
                className="h-8 text-xs font-mono"
              />
            </div>

            <label className="flex items-center justify-between rounded-md border border-border px-3 h-8 cursor-pointer bg-background hover:bg-muted/30 transition-colors">
              <span className="text-xs font-medium text-foreground">Enable Voice Broadcasting</span>
              <input
                type="checkbox"
                checked={formEnabled}
                onChange={(e) => setFormEnabled(e.target.checked)}
                className="h-4 w-4 rounded border-border accent-primary cursor-pointer"
              />
            </label>
          </div>

          {showAdvancedTrunk && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2.5 border-t border-border">
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-foreground">Trunk Capacity</label>
                <Input
                  type="number"
                  min={1}
                  max={100}
                  value={formTrunkCapacity}
                  onChange={(e) => setFormTrunkCapacity(e.target.value)}
                  className="h-8 text-xs tabular-nums"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-foreground">Ring Timeout (s)</label>
                <Input
                  type="number"
                  min={5}
                  max={120}
                  value={formRingTimeout}
                  onChange={(e) => setFormRingTimeout(e.target.value)}
                  className="h-8 text-xs tabular-nums"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-foreground">
                  Call Timeout (s, max 3600)
                </label>
                <Input
                  type="number"
                  min={10}
                  max={3600}
                  value={formCallTimeout}
                  onChange={(e) => setFormCallTimeout(e.target.value)}
                  className="h-8 text-xs tabular-nums"
                />
              </div>
            </div>
          )}
        </section>

        {/* 2. Outbound Caller IDs (DIDs) */}
        <section className="rounded-lg border border-border bg-card p-4 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2.5 border-b border-border">
            <div className="flex items-start gap-2.5">
              <span className="inline-flex items-center justify-center h-5 w-5 rounded-full bg-muted text-[11px] font-semibold text-foreground shrink-0 mt-0.5 tabular-nums">
                2
              </span>
              <div>
                <h3 className="text-sm font-semibold text-foreground flex items-center gap-1.5">
                  <PhoneCall className="w-3.5 h-3.5 text-muted-foreground" />
                  Outbound Caller IDs (DIDs)
                </h3>
                <p className="text-[11px] text-muted-foreground mt-0.5">
                  Add caller IDs for rotation and optionally mark one as your Default Single DID.
                </p>
              </div>
            </div>

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setBulkDidsOpen((v) => !v)}
              className="h-7 px-2.5 text-xs shrink-0 cursor-pointer"
            >
              {bulkDidsOpen ? "Hide Bulk Paste" : "Bulk Paste DIDs"}
            </Button>
          </div>

          <div className="flex items-center gap-2">
            <Input
              value={newDidInput}
              onChange={(e) => setNewDidInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  handleAddSingleDid();
                }
              }}
              placeholder="Add single DID (e.g. 918069001122)"
              className="h-8 text-xs font-mono max-w-xs"
            />
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleAddSingleDid}
              className="h-8 px-2.5 text-xs gap-1 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add DID</span>
            </Button>
          </div>

          {bulkDidsOpen && (
            <div className="space-y-2 rounded-lg border border-border bg-muted/20 p-2.5">
              <textarea
                rows={3}
                value={bulkDidsText}
                onChange={(e) => setBulkDidsText(e.target.value)}
                placeholder="Paste DIDs separated by commas or new lines..."
                className="w-full rounded-md border border-border bg-background p-2 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-ring/30"
              />
              <div className="flex justify-end gap-1.5">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setBulkDidsOpen(false)}
                  className="h-7 px-2 text-xs cursor-pointer"
                >
                  Cancel
                </Button>
                <Button
                  type="button"
                  size="sm"
                  onClick={handleAddBulkDids}
                  className="h-7 px-2.5 text-xs cursor-pointer"
                >
                  Add Bulk DIDs
                </Button>
              </div>
            </div>
          )}

          {formDidsList.length === 0 ? (
            <div className="rounded-lg border border-dashed border-border p-4 text-center text-xs text-muted-foreground">
              No outbound DIDs added yet. Add a single DID above or use Bulk Paste DIDs.
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              {formDidsList.map((did) => {
                const isDefault = formSingleDid === did;
                return (
                  <div
                    key={did}
                    className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs transition-colors ${
                      isDefault
                        ? "border-primary/50 bg-primary/10 text-foreground"
                        : "border-border bg-background text-foreground"
                    }`}
                  >
                    <span className="font-mono tabular-nums">{did}</span>

                    <button
                      type="button"
                      onClick={() => setFormSingleDid(isDefault ? "" : did)}
                      className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium transition-colors cursor-pointer ${
                        isDefault
                          ? "bg-primary text-primary-foreground"
                          : "bg-muted text-muted-foreground hover:text-foreground hover:bg-muted/80"
                      }`}
                      title={
                        isDefault ? "Unset Default Single DID" : "Set as Default Single DID"
                      }
                    >
                      <Star className={`w-2.5 h-2.5 ${isDefault ? "fill-current" : ""}`} />
                      <span>{isDefault ? "Default" : "Set Default"}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleRemoveDid(did)}
                      className="text-muted-foreground hover:text-destructive cursor-pointer ml-0.5"
                      aria-label={`Remove DID ${did}`}
                      title={`Remove ${did}`}
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-2.5 border-t border-border">
            <div className="text-[11px] text-muted-foreground font-mono">
              Default Single DID: {formSingleDid || "None (rotate active DIDs)"}
            </div>
            <Button
              type="submit"
              size="sm"
              disabled={savingSettings}
              className="h-8 px-3 text-xs gap-1.5 cursor-pointer self-end sm:self-auto"
            >
              {savingSettings && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>Save Account &amp; DID Settings</span>
            </Button>
          </div>
        </section>
      </form>

      {/* 3. IVR Flows (Saved IVR Profiles) */}
      <section className="rounded-lg border border-border bg-card p-4 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2.5 border-b border-border">
          <div className="flex items-start gap-2.5">
            <span className="inline-flex items-center justify-center h-5 w-5 rounded-full bg-muted text-[11px] font-semibold text-foreground shrink-0 mt-0.5 tabular-nums">
              3
            </span>
            <div>
              <h3 className="text-sm font-semibold text-foreground flex items-center gap-1.5">
                <Volume2 className="w-3.5 h-3.5 text-muted-foreground" />
                IVR Flows (Saved IVR Profiles)
              </h3>
              <p className="text-[11px] text-muted-foreground mt-0.5">
                Register Smartflo IVR IDs and optional per-flow Click-to-Call API keys.
              </p>
            </div>
          </div>

          <Button
            type="button"
            size="sm"
            onClick={openAddIvrForm}
            className="h-7 px-2.5 text-xs gap-1 cursor-pointer shrink-0"
          >
            <Plus className="w-3 h-3" />
            <span>Add IVR Profile</span>
          </Button>
        </div>

        {ivrFormOpen && (
          <form
            onSubmit={handleSaveIvrProfile}
            className="rounded-lg border border-border bg-muted/20 p-3 space-y-2.5"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-foreground">
                {editingIvrId ? `Edit IVR Profile #${editingIvrId}` : "New IVR Profile"}
              </span>
              <button
                type="button"
                onClick={() => {
                  setIvrFormOpen(false);
                  setEditingIvrId(null);
                }}
                className="text-muted-foreground hover:text-foreground cursor-pointer"
                aria-label="Close IVR form"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-foreground">IVR ID *</label>
                <Input
                  type="number"
                  value={ivrIdInput}
                  onChange={(e) => setIvrIdInput(e.target.value)}
                  disabled={editingIvrId !== null}
                  placeholder="e.g. 90246"
                  className="h-8 text-xs font-mono"
                  required
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-foreground">IVR Name *</label>
                <Input
                  value={ivrNameInput}
                  onChange={(e) => setIvrNameInput(e.target.value)}
                  placeholder="e.g. Admission Reminder Hindi"
                  className="h-8 text-xs"
                  required
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-foreground">
                  Per-Flow Click-to-Call API Key (optional)
                </label>
                <Input
                  type="password"
                  value={ivrApiKeyInput}
                  onChange={(e) => setIvrApiKeyInput(e.target.value)}
                  placeholder={
                    editingIvrId
                      ? "Leave blank to keep existing key"
                      : "Optional per-flow API key"
                  }
                  className="h-8 text-xs font-mono"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-foreground">Description</label>
                <Input
                  value={ivrDescInput}
                  onChange={(e) => setIvrDescInput(e.target.value)}
                  placeholder="Optional notes or script summary"
                  className="h-8 text-xs"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-1.5 pt-1">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  setIvrFormOpen(false);
                  setEditingIvrId(null);
                }}
                className="h-7 px-2.5 text-xs cursor-pointer"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={savingIvr}
                className="h-7 px-2.5 text-xs gap-1 cursor-pointer"
              >
                {savingIvr && <Loader2 className="w-3 h-3 animate-spin" />}
                <span>{editingIvrId ? "Update IVR" : "Save IVR"}</span>
              </Button>
            </div>
          </form>
        )}

        {ivrsLoading && ivrs.length === 0 ? (
          <div className="py-4 flex items-center justify-center gap-2 text-xs text-muted-foreground">
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
            <span>Loading saved IVR profiles...</span>
          </div>
        ) : ivrs.length === 0 ? (
          <div className="rounded-lg border border-dashed border-border p-4 text-center text-xs text-muted-foreground">
            No saved IVR profiles yet. Click &ldquo;Add IVR Profile&rdquo; to register an IVR ID
            and its optional Click-to-Call key.
          </div>
        ) : (
          <div className="divide-y divide-border rounded-lg border border-border overflow-hidden">
            {ivrs.map((ivr) => (
              <div
                key={String(ivr.id)}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-3 py-2 bg-background hover:bg-muted/20"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono text-[11px] font-semibold px-1.5 py-0.5 rounded bg-muted text-foreground tabular-nums">
                      #{ivr.id}
                    </span>
                    <span className="text-xs font-semibold text-foreground truncate">
                      {ivr.name}
                    </span>
                    {ivr.has_api_key ? (
                      <Badge
                        variant="outline"
                        className="text-[10px] py-0 gap-1 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/20"
                      >
                        <KeyRound className="w-2.5 h-2.5" />
                        Key: {ivr.default_api_key_masked || "Configured"}
                      </Badge>
                    ) : (
                      <Badge variant="outline" className="text-[10px] py-0 text-muted-foreground">
                        Uses Default Key
                      </Badge>
                    )}
                  </div>
                  {ivr.description && (
                    <p className="text-[11px] text-muted-foreground truncate">{ivr.description}</p>
                  )}
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={() => openEditIvrForm(ivr)}
                    className="h-7 w-7 text-muted-foreground hover:text-foreground cursor-pointer"
                    title="Edit IVR profile"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    disabled={deletingIvrId === String(ivr.id)}
                    onClick={() => handleDeleteIvrProfile(ivr)}
                    className="h-7 w-7 text-muted-foreground hover:text-destructive cursor-pointer"
                    title="Delete IVR profile"
                  >
                    {deletingIvrId === String(ivr.id) ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Trash2 className="w-3.5 h-3.5" />
                    )}
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
