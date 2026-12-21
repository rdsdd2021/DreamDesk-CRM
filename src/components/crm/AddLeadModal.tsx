"use client";

import React, { useState, useEffect, useMemo } from "react";
import { Campaign, Lead, SchemaMeta, User } from "@/types/crm";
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
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import {
  UserPlus,
  Phone,
  Mail,
  MessageSquare,
  AlertTriangle,
  ExternalLink,
  Loader2,
  ChevronDown,
  ChevronUp,
  Layers,
  Tag,
} from "lucide-react";

interface AddLeadModalProps {
  isOpen: boolean;
  onClose: () => void;
  users: User[];
  campaigns: Campaign[];
  schemaMeta: SchemaMeta[];
  stageOptions: string[];
  entityLabel?: string;
  onLeadCreated: (lead: Lead, keepOpen: boolean) => void;
  onOpenExistingLead?: (lead: Lead) => void;
}

export function AddLeadModal({
  isOpen,
  onClose,
  users,
  campaigns,
  schemaMeta,
  stageOptions,
  entityLabel = "Lead",
  onLeadCreated,
  onOpenExistingLead,
}: AddLeadModalProps) {
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [whatsappSameAsPhone, setWhatsappSameAsPhone] = useState(true);
  const [whatsappPhone, setWhatsappPhone] = useState("");
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState("New");
  const [assignedTo, setAssignedTo] = useState("");
  const [campaignId, setCampaignId] = useState("");
  const [tagsInput, setTagsInput] = useState("");
  const [attributes, setAttributes] = useState<Record<string, string>>({});
  const [showDynamicFields, setShowDynamicFields] = useState(true);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [duplicateLead, setDuplicateLead] = useState<Lead | null>(null);

  const sortedSchema = useMemo(
    () => [...schemaMeta].sort((a, b) => (a.display_order ?? 0) - (b.display_order ?? 0)),
    [schemaMeta]
  );

  const activeUsers = useMemo(
    () => users.filter((u) => u.status === "active"),
    [users]
  );

  const availableStages = useMemo(() => {
    const base = stageOptions.length > 0 ? stageOptions : ["New", "Contacted", "Follow-up", "Interested", "Converted", "Lost"];
    return base.includes("New") ? base : ["New", ...base];
  }, [stageOptions]);

  const resetForm = () => {
    setName("");
    setPhone("");
    setWhatsappSameAsPhone(true);
    setWhatsappPhone("");
    setEmail("");
    setStatus("New");
    setAssignedTo("");
    setCampaignId("");
    setTagsInput("");
    setAttributes({});
    setError(null);
    setDuplicateLead(null);
  };

  useEffect(() => {
    if (!isOpen) {
      setError(null);
      setDuplicateLead(null);
    }
  }, [isOpen]);

  const submitLead = async (options: { keepOpen?: boolean; allowDuplicate?: boolean } = {}) => {
    const trimmedName = name.trim();
    const trimmedPhone = phone.trim();

    if (!trimmedName) {
      setError("Full name is required.");
      return;
    }
    if (!trimmedPhone) {
      setError("Primary phone number is required.");
      return;
    }

    setSubmitting(true);
    setError(null);
    setDuplicateLead(null);

    try {
      const cleanedAttributes: Record<string, any> = {};
      for (const field of sortedSchema) {
        const raw = attributes[field.key_name];
        if (raw !== undefined && raw.trim() !== "") {
          if (field.data_type === "number") {
            const num = Number(raw);
            cleanedAttributes[field.key_name] = Number.isFinite(num) ? num : raw.trim();
          } else if (field.data_type === "boolean") {
            cleanedAttributes[field.key_name] = raw === "true";
          } else {
            cleanedAttributes[field.key_name] = raw.trim();
          }
        }
      }

      const tags = tagsInput
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean);

      const res = await fetch("/api/leads", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: trimmedName,
          phone: trimmedPhone,
          whatsapp_phone: whatsappSameAsPhone ? trimmedPhone : whatsappPhone.trim() || null,
          email: email.trim() || null,
          status: status || "New",
          assigned_to: assignedTo || null,
          campaign_id: campaignId || null,
          tags,
          attributes: cleanedAttributes,
          allow_duplicate: Boolean(options.allowDuplicate),
          source: "manual",
        }),
      });

      const data = await res.json();
      if (res.status === 409 && data.existing_lead) {
        setDuplicateLead(data.existing_lead);
        setError(data.error || "A lead with this phone number already exists.");
        return;
      }

      if (!res.ok) {
        setError(data.error || "Failed to create lead.");
        return;
      }

      const created: Lead = data.lead;
      const keepOpen = Boolean(options.keepOpen);
      onLeadCreated(created, keepOpen);
      if (keepOpen) {
        resetForm();
      } else {
        resetForm();
        onClose();
      }
    } catch (err: any) {
      setError(err?.message || "Network error while creating lead.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && !submitting && onClose()}>
      <DialogContent className="sm:max-w-2xl max-h-[90vh] flex flex-col p-0 gap-0 overflow-hidden">
        <DialogHeader className="px-5 py-4 border-b border-border bg-muted/20">
          <DialogTitle className="text-base font-semibold flex items-center gap-2">
            <span className="w-7 h-7 rounded-lg bg-primary/10 text-primary flex items-center justify-center">
              <UserPlus className="w-4 h-4" />
            </span>
            Add Single {entityLabel}
          </DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground">
            Create a single {entityLabel.toLowerCase()} record with contact details, assignment, and custom fields.
          </DialogDescription>
        </DialogHeader>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            submitLead({ keepOpen: false });
          }}
          className="flex-1 overflow-y-auto px-5 py-4 space-y-4"
        >
          {/* Duplicate Phone Warning */}
          {duplicateLead && (
            <div className="rounded-lg border border-amber-300 dark:border-amber-700 bg-amber-50/80 dark:bg-amber-950/30 p-3 space-y-2">
              <div className="flex items-start gap-2 text-xs text-amber-900 dark:text-amber-200">
                <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                <div className="flex-1 min-w-0">
                  <p className="font-semibold">Duplicate phone detected</p>
                  <p className="text-[11px] text-amber-800 dark:text-amber-300 mt-0.5">
                    Matches <span className="font-mono font-semibold">{duplicateLead.lead_code}</span> —{" "}
                    <span className="font-medium">{duplicateLead.name}</span>
                    {duplicateLead.phone ? ` (${duplicateLead.phone})` : ""}
                    {duplicateLead.status && (
                      <>
                        {" · "}Stage:{" "}
                        <Badge variant="outline" className="text-[10px] py-0 px-1.5 ml-0.5">
                          {duplicateLead.status}
                        </Badge>
                      </>
                    )}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 pl-6">
                {onOpenExistingLead && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      const target = duplicateLead;
                      resetForm();
                      onClose();
                      onOpenExistingLead(target);
                    }}
                    className="h-7 text-xs gap-1 bg-background"
                  >
                    <ExternalLink className="w-3 h-3" />
                    Open Existing
                  </Button>
                )}
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={submitting}
                  onClick={() => submitLead({ keepOpen: false, allowDuplicate: true })}
                  className="h-7 text-xs"
                >
                  Create Duplicate Anyway
                </Button>
              </div>
            </div>
          )}

          {/* Generic Error Banner */}
          {error && !duplicateLead && (
            <div className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive font-medium">
              {error}
            </div>
          )}

          {/* Section 1: Contact & Identity */}
          <div className="space-y-3">
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Contact & Identity
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-medium text-foreground">
                  Full Name <span className="text-destructive">*</span>
                </label>
                <Input
                  autoFocus
                  placeholder="e.g. Aarav Sharma"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="h-8 text-xs"
                  required
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium text-foreground flex items-center gap-1">
                  <Phone className="w-3 h-3 text-muted-foreground" />
                  Primary Phone <span className="text-destructive">*</span>
                </label>
                <Input
                  placeholder="e.g. 9876543210 or +919876543210"
                  value={phone}
                  onChange={(e) => {
                    setPhone(e.target.value);
                    if (duplicateLead) {
                      setDuplicateLead(null);
                      setError(null);
                    }
                  }}
                  className="h-8 text-xs font-mono"
                  required
                />
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-medium text-foreground flex items-center gap-1">
                    <MessageSquare className="w-3 h-3 text-muted-foreground" />
                    WhatsApp Number
                  </label>
                  <label className="flex items-center gap-1.5 text-[11px] text-muted-foreground cursor-pointer select-none">
                    <Checkbox
                      checked={whatsappSameAsPhone}
                      onCheckedChange={(checked) => setWhatsappSameAsPhone(Boolean(checked))}
                    />
                    Same as primary
                  </label>
                </div>
                <Input
                  placeholder={whatsappSameAsPhone ? phone || "Same as primary phone" : "e.g. +919876543210"}
                  value={whatsappSameAsPhone ? phone : whatsappPhone}
                  onChange={(e) => setWhatsappPhone(e.target.value)}
                  disabled={whatsappSameAsPhone}
                  className="h-8 text-xs font-mono"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium text-foreground flex items-center gap-1">
                  <Mail className="w-3 h-3 text-muted-foreground" />
                  Email Address
                </label>
                <Input
                  type="email"
                  placeholder="student@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="h-8 text-xs"
                />
              </div>
            </div>
          </div>

          {/* Section 2: Pipeline & Ownership */}
          <div className="space-y-3 pt-2 border-t border-border">
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Pipeline & Ownership
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-xs font-medium text-foreground">Stage</label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value)}
                  className="w-full h-8 rounded-md border border-input bg-background px-2.5 text-xs focus:outline-none focus:ring-1 focus:ring-ring"
                >
                  {availableStages.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium text-foreground">Assign Counselor</label>
                <select
                  value={assignedTo}
                  onChange={(e) => setAssignedTo(e.target.value)}
                  className="w-full h-8 rounded-md border border-input bg-background px-2.5 text-xs focus:outline-none focus:ring-1 focus:ring-ring"
                >
                  <option value="">Unassigned Pool</option>
                  {activeUsers.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name} ({u.role})
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium text-foreground">Campaign</label>
                <select
                  value={campaignId}
                  onChange={(e) => setCampaignId(e.target.value)}
                  className="w-full h-8 rounded-md border border-input bg-background px-2.5 text-xs focus:outline-none focus:ring-1 focus:ring-ring"
                >
                  <option value="">None (Unattributed)</option>
                  {campaigns.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-medium text-foreground flex items-center gap-1">
                  <Tag className="w-3 h-3 text-muted-foreground" />
                  Tags
                </label>
                <Input
                  placeholder="e.g. walk-in, scholarship (comma separated)"
                  value={tagsInput}
                  onChange={(e) => setTagsInput(e.target.value)}
                  className="h-8 text-xs"
                />
              </div>
            </div>
          </div>

          {/* Section 3: Dynamic Schema Fields */}
          {sortedSchema.length > 0 && (
            <div className="space-y-2.5 pt-2 border-t border-border">
              <button
                type="button"
                onClick={() => setShowDynamicFields((prev) => !prev)}
                className="w-full flex items-center justify-between text-left cursor-pointer group"
              >
                <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5 group-hover:text-foreground">
                  <Layers className="w-3.5 h-3.5" />
                  Custom Fields ({sortedSchema.length})
                </span>
                {showDynamicFields ? (
                  <ChevronUp className="w-3.5 h-3.5 text-muted-foreground" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5 text-muted-foreground" />
                )}
              </button>

              {showDynamicFields && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  {sortedSchema.map((field) => {
                    const val = attributes[field.key_name] ?? "";
                    return (
                      <div key={field.key_name} className="space-y-1">
                        <label className="text-xs font-medium text-foreground truncate block">
                          {field.display_label}
                        </label>
                        {field.data_type === "boolean" ? (
                          <select
                            value={val}
                            onChange={(e) =>
                              setAttributes((prev) => ({ ...prev, [field.key_name]: e.target.value }))
                            }
                            className="w-full h-8 rounded-md border border-input bg-background px-2.5 text-xs focus:outline-none focus:ring-1 focus:ring-ring"
                          >
                            <option value="">Not set</option>
                            <option value="true">Yes</option>
                            <option value="false">No</option>
                          </select>
                        ) : (
                          <Input
                            type={
                              field.data_type === "number"
                                ? "number"
                                : field.data_type === "date"
                                ? "date"
                                : "text"
                            }
                            placeholder={`Enter ${field.display_label.toLowerCase()}...`}
                            value={val}
                            onChange={(e) =>
                              setAttributes((prev) => ({ ...prev, [field.key_name]: e.target.value }))
                            }
                            className="h-8 text-xs"
                          />
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          <DialogFooter className="pt-3 border-t border-border gap-2 sm:gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onClose}
              disabled={submitting}
              className="h-8 text-xs"
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={submitting}
              onClick={() => submitLead({ keepOpen: true })}
              className="h-8 text-xs"
            >
              {submitting ? <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" /> : null}
              Save &amp; Add Another
            </Button>
            <Button type="submit" size="sm" disabled={submitting} className="h-8 text-xs gap-1.5">
              {submitting ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <UserPlus className="w-3.5 h-3.5" />
              )}
              Add {entityLabel}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
