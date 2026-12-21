"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { WhatsAppTemplateBubblePreview } from "@/components/crm/WhatsAppTemplateBubblePreview";
import type {
  WaBroadcastCampaign,
  WaBroadcastCapabilities,
  WhatsAppTemplate,
} from "@/types/crm";
import {
  AlertCircle,
  Loader2,
  MapPin,
  Image as ImageIcon,
  FileText,
  Sparkles,
} from "lucide-react";

interface WaCampaignFormModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  capabilities: WaBroadcastCapabilities;
  onCreated: (campaign: WaBroadcastCampaign) => void;
  onShowToast?: (text: string, type?: "success" | "error") => void;
}

const CRM_VAR_OPTIONS = [
  { value: "lead.name", label: "Student Name" },
  { value: "lead.lead_code", label: "Lead Code" },
  { value: "raw.school", label: "School" },
  { value: "raw.district", label: "District" },
  { value: "raw.stream", label: "Stream" },
  { value: "lead.status", label: "Stage" },
  { value: "static:", label: "Custom Fixed Text..." },
];

export function WaCampaignFormModal({
  open,
  onOpenChange,
  capabilities,
  onCreated,
  onShowToast,
}: WaCampaignFormModalProps) {
  const [saving, setSaving] = useState(false);
  const [loadingTemplates, setLoadingTemplates] = useState(false);
  const [templates, setTemplates] = useState<WhatsAppTemplate[]>([]);

  const [name, setName] = useState("");
  const [selectedTemplateId, setSelectedTemplateId] = useState("");
  const [ratePerMinute, setRatePerMinute] = useState(30);
  const [variableMapping, setVariableMapping] = useState<Record<string, string>>({});
  const [staticValues, setStaticValues] = useState<Record<string, string>>({});

  // Rich header / media / map state
  const [mediaUrl, setMediaUrl] = useState("");
  const [evoAttachmentType, setEvoAttachmentType] = useState<
    "NONE" | "IMAGE" | "VIDEO" | "DOCUMENT" | "LOCATION"
  >("NONE");
  const [customMessage, setCustomMessage] = useState("");
  const [locLat, setLocLat] = useState("");
  const [locLng, setLocLng] = useState("");
  const [locName, setLocName] = useState("");
  const [locAddress, setLocAddress] = useState("");

  // Dynamic button params (URL suffix / coupon code)
  const [buttonValues, setButtonValues] = useState<Record<number, string>>({});

  useEffect(() => {
    if (!open) return;
    setName("");
    setSelectedTemplateId("");
    setRatePerMinute(30);
    setVariableMapping({});
    setStaticValues({});
    setMediaUrl("");
    setEvoAttachmentType("NONE");
    setCustomMessage("");
    setLocLat("");
    setLocLng("");
    setLocName("");
    setLocAddress("");
    setButtonValues({});

    if (capabilities.supportsTemplates) {
      setLoadingTemplates(true);
      fetch("/api/whatsapp/templates?approved=1", { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : { templates: [] }))
        .then((d) => {
          const list = Array.isArray(d?.templates) ? d.templates : [];
          setTemplates(list);
          if (list.length > 0) setSelectedTemplateId(list[0].id);
        })
        .catch(() => setTemplates([]))
        .finally(() => setLoadingTemplates(false));
    }
  }, [open, capabilities.supportsTemplates]);

  const selectedTemplate = useMemo(
    () => templates.find((t) => t.id === selectedTemplateId) || null,
    [templates, selectedTemplateId]
  );

  const templateVars = useMemo(() => {
    const src = selectedTemplate?.template_body || customMessage || "";
    const found = new Set<string>();
    const re = /\{\{([a-zA-Z0-9_]+)\}\}/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(src)) !== null) {
      found.add(m[1]);
    }
    return Array.from(found);
  }, [selectedTemplate?.template_body, customMessage]);

  const templateButtons = useMemo(() => {
    if (!selectedTemplate?.buttons) return [];
    if (Array.isArray(selectedTemplate.buttons)) return selectedTemplate.buttons;
    try {
      return JSON.parse(String(selectedTemplate.buttons));
    } catch {
      return [];
    }
  }, [selectedTemplate]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      onShowToast?.("Campaign name is required", "error");
      return;
    }

    const finalVarMapping: Record<string, string> = {};
    for (const k of templateVars) {
      const sel = variableMapping[k] || "lead.name";
      finalVarMapping[k] =
        sel === "static:" ? `static:${staticValues[k] || ""}` : sel;
    }

    const headerType = capabilities.supportsTemplates
      ? String(selectedTemplate?.header_type || "NONE").toUpperCase()
      : evoAttachmentType;

    const headerPayload =
      headerType === "LOCATION"
        ? {
            latitude: locLat.trim(),
            longitude: locLng.trim(),
            name: locName.trim() || "Campus Location",
            address: locAddress.trim(),
          }
        : mediaUrl.trim()
        ? { media_url: mediaUrl.trim() }
        : null;

    const buttonParams = templateButtons
      .map((btn: any, idx: number) => {
        const bType = String(btn.type || "").toUpperCase();
        if (bType === "FLOW") {
          return { index: idx, sub_type: "flow" };
        }
        if (bType === "URL" && String(btn.url || "").includes("{{")) {
          return { index: idx, sub_type: "url", value: buttonValues[idx] || "" };
        }
        if (bType === "COPY_CODE") {
          return {
            index: idx,
            sub_type: "copy_code",
            value: buttonValues[idx] || btn.example?.[0] || "",
          };
        }
        if (bType === "QUICK_REPLY") {
          return { index: idx, sub_type: "quick_reply", label: btn.text };
        }
        return null;
      })
      .filter(Boolean);

    setSaving(true);
    try {
      const res = await fetch("/api/wa-broadcast/campaigns", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          template_id: selectedTemplate?.id || null,
          template_name: selectedTemplate?.name || null,
          template_language: selectedTemplate?.language || "en_US",
          header_type: headerType,
          header_payload: headerPayload,
          body_preview: selectedTemplate?.template_body || customMessage.trim(),
          variable_mapping: finalVarMapping,
          button_params: buttonParams,
          custom_message: !capabilities.supportsTemplates ? customMessage.trim() : null,
          media_type:
            !capabilities.supportsTemplates &&
            ["IMAGE", "VIDEO", "DOCUMENT"].includes(evoAttachmentType)
              ? evoAttachmentType
              : null,
          media_url: mediaUrl.trim() || null,
          rate_per_minute: ratePerMinute,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to create campaign");
      onShowToast?.("WhatsApp Broadcast campaign created", "success");
      onCreated(data.campaign);
      onOpenChange(false);
    } catch (err: any) {
      onShowToast?.(err?.message || "Failed to create campaign", "error");
    } finally {
      setSaving(false);
    }
  };

  const previewVarValues = useMemo(() => {
    const map: Record<string, string> = {};
    for (const k of templateVars) {
      const sel = variableMapping[k] || "lead.name";
      map[k] =
        sel === "static:"
          ? staticValues[k] || `[${k}]`
          : CRM_VAR_OPTIONS.find((o) => o.value === sel)?.label || sel;
    }
    return map;
  }, [templateVars, variableMapping, staticValues]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-3xl max-h-[90vh] flex flex-col">
        <DialogHeader>
          <div className="flex items-center justify-between gap-2 pr-8">
            <div>
              <DialogTitle className="text-base font-bold">
                New WhatsApp Broadcast Campaign
              </DialogTitle>
              <DialogDescription className="text-xs">
                {capabilities.supportsTemplates
                  ? "Meta Cloud API: supports approved templates, photos, videos, PDFs, map pins, buttons & WhatsApp Forms (Flows)."
                  : "Evolution API Mode: supports text, photos, videos, PDFs & map pins. Meta Templates & Forms require Meta Cloud API."}
              </DialogDescription>
            </div>
            <Badge variant="outline" className="text-[10px] shrink-0">
              {capabilities.provider === "meta_direct" ? "Meta Cloud API" : "Evolution API"}
            </Badge>
          </div>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2 space-y-1">
              <label className="text-xs font-semibold text-foreground">
                Campaign Name <span className="text-destructive">*</span>
              </label>
              <Input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Campus Visit Invite — Malda"
                className="h-9 text-xs"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-semibold text-foreground">
                Speed (msgs / min)
              </label>
              <Input
                type="number"
                min={5}
                max={120}
                value={ratePerMinute}
                onChange={(e) => setRatePerMinute(Number(e.target.value) || 30)}
                className="h-9 text-xs font-mono"
              />
            </div>
          </div>

          {capabilities.supportsTemplates ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
              <div className="space-y-3">
                <div className="space-y-1">
                  <label className="text-xs font-semibold text-foreground">
                    Approved Meta Template <span className="text-destructive">*</span>
                  </label>
                  {loadingTemplates ? (
                    <div className="h-9 rounded-xl border border-border px-3 flex items-center gap-2 text-xs text-muted-foreground">
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Loading templates...</span>
                    </div>
                  ) : templates.length === 0 ? (
                    <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-200 flex items-start gap-2">
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>
                        No approved Meta templates found. Sync templates in WhatsApp Inbox → Meta Templates first.
                      </span>
                    </div>
                  ) : (
                    <select
                      value={selectedTemplateId}
                      onChange={(e) => setSelectedTemplateId(e.target.value)}
                      className="w-full h-9 rounded-xl border border-input bg-card px-3 text-xs text-foreground"
                    >
                      {templates.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name} ({t.language}) · {t.header_type || "TEXT"}
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                {/* Rich Header Media / Map Pin */}
                {selectedTemplate &&
                  ["IMAGE", "VIDEO", "DOCUMENT"].includes(
                    String(selectedTemplate.header_type || "").toUpperCase()
                  ) && (
                    <div className="space-y-1 rounded-xl border border-border p-3 bg-muted/20">
                      <label className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                        <ImageIcon className="w-3.5 h-3.5 text-[var(--brand-orange)]" />
                        <span>{selectedTemplate.header_type} Header URL (Optional override)</span>
                      </label>
                      <Input
                        value={mediaUrl}
                        onChange={(e) => setMediaUrl(e.target.value)}
                        placeholder="https://... (leave blank to use template sample)"
                        className="h-8 text-xs"
                      />
                    </div>
                  )}

                {selectedTemplate &&
                  String(selectedTemplate.header_type || "").toUpperCase() === "LOCATION" && (
                    <div className="space-y-2 rounded-xl border border-border p-3 bg-muted/20">
                      <div className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                        <MapPin className="w-3.5 h-3.5 text-[var(--brand-orange)]" />
                        <span>Map Location Header</span>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <Input
                          value={locLat}
                          onChange={(e) => setLocLat(e.target.value)}
                          placeholder="Latitude (e.g. 26.7271)"
                          className="h-8 text-xs font-mono"
                        />
                        <Input
                          value={locLng}
                          onChange={(e) => setLocLng(e.target.value)}
                          placeholder="Longitude (e.g. 88.3953)"
                          className="h-8 text-xs font-mono"
                        />
                      </div>
                      <Input
                        value={locName}
                        onChange={(e) => setLocName(e.target.value)}
                        placeholder="Place Name (e.g. DreamDesk Campus)"
                        className="h-8 text-xs"
                      />
                      <Input
                        value={locAddress}
                        onChange={(e) => setLocAddress(e.target.value)}
                        placeholder="Full Street Address"
                        className="h-8 text-xs"
                      />
                    </div>
                  )}

                {/* Variable Mapping */}
                {templateVars.length > 0 && (
                  <div className="space-y-2 rounded-xl border border-border p-3 bg-muted/20">
                    <div className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5 text-[var(--brand-orange)]" />
                      <span>Map Template Variables</span>
                    </div>
                    {templateVars.map((vKey) => (
                      <div key={vKey} className="space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-card border border-border shrink-0">
                            {`{{${vKey}}}`}
                          </span>
                          <select
                            value={variableMapping[vKey] || "lead.name"}
                            onChange={(e) =>
                              setVariableMapping((prev) => ({ ...prev, [vKey]: e.target.value }))
                            }
                            className="flex-1 h-8 rounded-lg border border-input bg-card px-2 text-xs"
                          >
                            {CRM_VAR_OPTIONS.map((opt) => (
                              <option key={opt.value} value={opt.value}>
                                {opt.label}
                              </option>
                            ))}
                          </select>
                        </div>
                        {variableMapping[vKey] === "static:" && (
                          <Input
                            value={staticValues[vKey] || ""}
                            onChange={(e) =>
                              setStaticValues((prev) => ({ ...prev, [vKey]: e.target.value }))
                            }
                            placeholder={`Fixed value for {{${vKey}}}`}
                            className="h-7 text-xs"
                          />
                        )}
                      </div>
                    ))}
                  </div>
                )}

                {/* Dynamic Buttons / WhatsApp Flows */}
                {templateButtons.length > 0 && (
                  <div className="space-y-2 rounded-xl border border-border p-3 bg-muted/20">
                    <div className="text-xs font-semibold text-foreground">
                      Interactive Buttons &amp; Forms
                    </div>
                    {templateButtons.map((btn: any, idx: number) => {
                      const bType = String(btn.type || "").toUpperCase();
                      return (
                        <div key={idx} className="text-xs space-y-1">
                          <div className="flex items-center justify-between">
                            <span className="font-medium text-foreground">{btn.text || bType}</span>
                            <Badge variant="secondary" className="text-[10px]">
                              {bType === "FLOW" ? "WhatsApp Form (Flow)" : bType}
                            </Badge>
                          </div>
                          {bType === "URL" && String(btn.url || "").includes("{{") && (
                            <Input
                              value={buttonValues[idx] || ""}
                              onChange={(e) =>
                                setButtonValues((prev) => ({ ...prev, [idx]: e.target.value }))
                              }
                              placeholder="Dynamic URL suffix (e.g. lead.lead_code)"
                              className="h-7 text-xs"
                            />
                          )}
                          {bType === "COPY_CODE" && (
                            <Input
                              value={buttonValues[idx] || ""}
                              onChange={(e) =>
                                setButtonValues((prev) => ({ ...prev, [idx]: e.target.value }))
                              }
                              placeholder="Coupon / Reference Code"
                              className="h-7 text-xs"
                            />
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Live WhatsApp Bubble Preview */}
              <div className="rounded-2xl border border-border bg-muted/25 p-3">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground mb-2">
                  Live Preview
                </div>
                {selectedTemplate ? (
                  <WhatsAppTemplateBubblePreview
                    headerType={selectedTemplate.header_type}
                    headerContent={mediaUrl || selectedTemplate.header_content}
                    bodyText={selectedTemplate.template_body}
                    footerText={selectedTemplate.footer_text}
                    buttons={templateButtons}
                    variableValues={previewVarValues}
                    templateName={selectedTemplate.name}
                    category={selectedTemplate.category}
                    language={selectedTemplate.language}
                  />
                ) : (
                  <div className="p-6 text-center text-xs text-muted-foreground">
                    Select a template to preview.
                  </div>
                )}
              </div>
            </div>
          ) : (
            /* Evolution API Mode: Text + Media + Location */
            <div className="space-y-3">
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-200 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  <strong>Evolution API Mode:</strong> Meta Templates &amp; WhatsApp Forms (Flows) require Meta Cloud API. You can still send personalized text (using <code className="font-mono">{`{{name}}`}</code>, <code className="font-mono">{`{{school}}`}</code>), Photos, Videos, PDFs, and Map Pins.
                </span>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-foreground">
                  Message Text
                </label>
                <Textarea
                  value={customMessage}
                  onChange={(e) => setCustomMessage(e.target.value)}
                  rows={4}
                  placeholder="Hi {{name}}, our admissions seminar for {{school}} starts tomorrow at 11 AM..."
                  className="text-xs rounded-xl"
                />
              </div>

              <div className="space-y-2">
                <label className="text-xs font-semibold text-foreground">
                  Optional Attachment (Photo, Video, PDF, or Map Pin)
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {(["NONE", "IMAGE", "VIDEO", "DOCUMENT", "LOCATION"] as const).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setEvoAttachmentType(t)}
                      className={`px-2.5 py-1 rounded-lg text-xs font-medium border cursor-pointer ${
                        evoAttachmentType === t
                          ? "bg-[var(--brand-orange-soft)] text-[var(--brand-orange)] border-[var(--brand-orange)]/40 font-semibold"
                          : "bg-card text-muted-foreground border-border hover:text-foreground"
                      }`}
                    >
                      {t === "NONE" ? "Text Only" : t === "LOCATION" ? "Map Pin" : t}
                    </button>
                  ))}
                </div>

                {["IMAGE", "VIDEO", "DOCUMENT"].includes(evoAttachmentType) && (
                  <Input
                    value={mediaUrl}
                    onChange={(e) => setMediaUrl(e.target.value)}
                    placeholder={`Public ${evoAttachmentType.toLowerCase()} URL (https://...)`}
                    className="h-8 text-xs"
                  />
                )}

                {evoAttachmentType === "LOCATION" && (
                  <div className="grid grid-cols-2 gap-2">
                    <Input
                      value={locLat}
                      onChange={(e) => setLocLat(e.target.value)}
                      placeholder="Latitude"
                      className="h-8 text-xs font-mono"
                    />
                    <Input
                      value={locLng}
                      onChange={(e) => setLocLng(e.target.value)}
                      placeholder="Longitude"
                      className="h-8 text-xs font-mono"
                    />
                    <Input
                      value={locName}
                      onChange={(e) => setLocName(e.target.value)}
                      placeholder="Location Name"
                      className="h-8 text-xs"
                    />
                    <Input
                      value={locAddress}
                      onChange={(e) => setLocAddress(e.target.value)}
                      placeholder="Address"
                      className="h-8 text-xs"
                    />
                  </div>
                )}
              </div>
            </div>
          )}

          <DialogFooter className="px-0 pt-3 border-t border-border/70">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button type="submit" variant="brand" size="sm" disabled={saving}>
              {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>Create Campaign</span>
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
