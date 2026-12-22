"use client";

import React, { useState } from "react";
import { SchemaMeta } from "@/types/crm";
import { Input } from "@/components/ui/input";
import { appToast } from "@/components/ui/FeedbackProvider";
import { Search, Copy, Check, Pencil, X, Loader2 } from "lucide-react";

export interface LeadDetailsTabProps {
  leadId?: number;
  rawAttributes?: Record<string, any> | null;
  schemaMeta: SchemaMeta[];
  copiedField: string | null;
  onCopyText: (text: string, fieldName: string) => void;
  onFieldUpdated?: (field: string, value: string) => void;
}

export function LeadDetailsTab({
  leadId,
  rawAttributes,
  schemaMeta,
  copiedField,
  onCopyText,
  onFieldUpdated,
}: LeadDetailsTabProps) {
  const [fieldSearchQuery, setFieldSearchQuery] = useState("");
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [draftValue, setDraftValue] = useState("");
  const [savingKey, setSavingKey] = useState<string | null>(null);

  const dynamicAttributes = Object.entries(rawAttributes || {}).filter(
    ([k]) => k.toLowerCase() !== "score"
  );
  const filteredDynamicAttributes = dynamicAttributes.filter(([k, v]) => {
    if (!fieldSearchQuery.trim()) return true;
    const q = fieldSearchQuery.toLowerCase();
    const meta = schemaMeta.find((m) => m.key_name === k);
    const label = meta ? meta.display_label.toLowerCase() : k.toLowerCase();
    return label.includes(q) || String(v).toLowerCase().includes(q);
  });

  const startEdit = (key: string, currentVal: any) => {
    if (!leadId) return;
    setEditingKey(key);
    setDraftValue(currentVal === null || currentVal === undefined ? "" : String(currentVal));
  };

  const cancelEdit = () => {
    setEditingKey(null);
    setDraftValue("");
  };

  const saveEdit = async (key: string) => {
    if (!leadId) return;
    try {
      setSavingKey(key);
      const res = await fetch(`/api/leads/${leadId}/field`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ field: key, value: draftValue.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to update field");
      }
      onFieldUpdated?.(key, draftValue.trim());
      appToast.success("Field updated");
      setEditingKey(null);
      setDraftValue("");
    } catch (err: any) {
      appToast.error(err.message || "Could not update field");
    } finally {
      setSavingKey(null);
    }
  };

  return (
    <div
      key="details"
      role="tabpanel"
      className="space-y-3 m-0 focus-visible:outline-none animate-tab-in"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="relative flex-1">
          <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="Search lead details (e.g. school, district, stream)..."
            value={fieldSearchQuery}
            onChange={(e) => setFieldSearchQuery(e.target.value)}
            className="pl-8 h-9 text-xs rounded-xl border-border"
          />
        </div>
        {leadId && (
          <span className="hidden sm:inline text-[11px] text-muted-foreground whitespace-nowrap">
            Click a value to edit
          </span>
        )}
      </div>

      <div className="border border-border/80 rounded-2xl divide-y divide-border/70 bg-card overflow-hidden">
        {filteredDynamicAttributes.length === 0 ? (
          <div className="p-8 text-center text-xs text-muted-foreground">
            No matching lead details found.
          </div>
        ) : (
          filteredDynamicAttributes.map(([key, val]) => {
            const meta = schemaMeta.find((m) => m.key_name === key);
            const label = meta ? meta.display_label : key.replace(/_/g, " ");
            const isEditing = editingKey === key;
            const isSaving = savingKey === key;

            return (
              <div
                key={key}
                className="px-3.5 py-2.5 flex items-center justify-between hover:bg-muted/30 transition-colors gap-3 group"
              >
                <span className="text-muted-foreground text-xs capitalize shrink-0 max-w-[38%] truncate">
                  {label}
                </span>

                {isEditing ? (
                  <div className="flex items-center gap-1.5 flex-1 justify-end max-w-[65%]">
                    <Input
                      autoFocus
                      value={draftValue}
                      disabled={isSaving}
                      onChange={(e) => setDraftValue(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          saveEdit(key);
                        }
                        if (e.key === "Escape") {
                          e.preventDefault();
                          e.stopPropagation();
                          cancelEdit();
                        }
                      }}
                      className="h-7 text-xs rounded-lg px-2"
                    />
                    <button
                      type="button"
                      disabled={isSaving}
                      onClick={() => saveEdit(key)}
                      className="h-7 w-7 rounded-lg bg-[var(--brand-orange)] hover:bg-[var(--brand-orange-hover)] text-white flex items-center justify-center shrink-0 cursor-pointer disabled:opacity-60"
                      title="Save"
                      aria-label="Save field"
                    >
                      {isSaving ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Check className="w-3.5 h-3.5" />
                      )}
                    </button>
                    <button
                      type="button"
                      disabled={isSaving}
                      onClick={cancelEdit}
                      className="h-7 w-7 rounded-lg border border-border bg-card hover:bg-muted text-muted-foreground hover:text-foreground flex items-center justify-center shrink-0 cursor-pointer"
                      title="Cancel"
                      aria-label="Cancel edit"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center gap-1 max-w-[62%] justify-end min-w-0">
                    <button
                      type="button"
                      onClick={() => startEdit(key, val)}
                      disabled={!leadId}
                      title={leadId ? "Click to edit" : undefined}
                      className="font-medium text-foreground text-[13px] text-right truncate tabular-nums rounded-md px-1.5 py-0.5 hover:bg-muted/70 transition-colors cursor-pointer disabled:cursor-default disabled:hover:bg-transparent"
                    >
                      {val !== null && val !== undefined && String(val).trim() !== ""
                        ? String(val)
                        : "—"}
                    </button>
                    {leadId && (
                      <button
                        type="button"
                        onClick={() => startEdit(key, val)}
                        className="text-muted-foreground/70 hover:text-[var(--brand-orange)] p-1 rounded-md hover:bg-[var(--brand-orange-soft)] cursor-pointer shrink-0 opacity-70 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity"
                        title="Edit value"
                        aria-label="Edit value"
                      >
                        <Pencil className="w-3 h-3" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onCopyText(String(val ?? ""), key)}
                      className="text-muted-foreground/70 hover:text-foreground p-1 rounded-md hover:bg-muted cursor-pointer shrink-0"
                      title="Copy value"
                      aria-label="Copy value"
                    >
                      {copiedField === key ? (
                        <Check className="w-3.5 h-3.5 text-emerald-600 animate-action-pop" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                    </button>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
