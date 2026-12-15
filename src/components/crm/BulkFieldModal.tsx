"use client";

import React, { useState, useMemo } from "react";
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
import { SchemaMeta, FilterParams } from "@/types/crm";
import { Pencil, Loader2, AlertCircle } from "lucide-react";

interface BulkFieldModalProps {
  isOpen: boolean;
  onClose: () => void;
  schemaMeta: SchemaMeta[];
  selectedLeadIds: number[];
  totalFilteredCount: number;
  isAllFilteredSelected: boolean;
  currentFilterParams?: FilterParams;
  onComplete: (message: string) => void;
  onError: (error: string) => void;
}

export function BulkFieldModal({
  isOpen,
  onClose,
  schemaMeta,
  selectedLeadIds,
  totalFilteredCount,
  isAllFilteredSelected,
  currentFilterParams,
  onComplete,
  onError,
}: BulkFieldModalProps) {
  const fieldOptions = useMemo(() => {
    const dynamic = schemaMeta.map((m) => ({
      key: m.key_name,
      label: m.display_label || m.key_name,
      dataType: m.data_type || "text",
    }));
    const hasEmail = dynamic.some((d) => d.key === "email");
    return hasEmail
      ? dynamic
      : [...dynamic, { key: "email", label: "Email (Core)", dataType: "text" }];
  }, [schemaMeta]);

  const [selectedFieldKey, setSelectedFieldKey] = useState<string>("");
  const [fieldValue, setFieldValue] = useState<string>("");
  const [clearValue, setClearValue] = useState<boolean>(false);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const activeFieldKey = selectedFieldKey || fieldOptions[0]?.key || "";
  const activeFieldMeta = fieldOptions.find((f) => f.key === activeFieldKey);
  const targetCount = isAllFilteredSelected ? totalFilteredCount : selectedLeadIds.length;

  const handleApply = async () => {
    if (!activeFieldKey) return;
    if (!clearValue && !fieldValue.trim()) {
      setErrorMessage("Enter a new value or check 'Clear existing value'.");
      return;
    }

    setSubmitting(true);
    setErrorMessage(null);
    try {
      const res = await fetch("/api/leads/bulk-field", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          field_key: activeFieldKey,
          value: clearValue ? null : fieldValue.trim(),
          clear_value: clearValue,
          lead_ids: isAllFilteredSelected ? undefined : selectedLeadIds,
          apply_to_all_filtered: isAllFilteredSelected,
          filter_params: isAllFilteredSelected ? currentFilterParams : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to update field");

      setFieldValue("");
      setClearValue(false);
      onComplete(data.message || `Updated ${activeFieldMeta?.label || activeFieldKey}.`);
      onClose();
    } catch (err: any) {
      const msg = err?.message || "Failed to update field";
      setErrorMessage(msg);
      onError(msg);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-md rounded-xl p-5 gap-4">
        <DialogHeader className="space-y-1.5 text-left">
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 rounded-lg bg-primary/10 border border-primary/20 flex items-center justify-center text-primary shrink-0">
              <Pencil className="w-3.5 h-3.5" />
            </div>
            <DialogTitle className="text-base font-bold text-foreground">
              Bulk Edit Lead Field
            </DialogTitle>
          </div>
          <DialogDescription className="text-xs text-muted-foreground">
            Update a schema or core field across{" "}
            <span className="font-semibold text-foreground tabular-nums">
              {targetCount.toLocaleString()} {targetCount === 1 ? "lead" : "leads"}
            </span>
            {isAllFilteredSelected && " (all matching active filters)"}.
          </DialogDescription>
        </DialogHeader>

        {errorMessage && (
          <div className="p-2.5 rounded-lg bg-destructive/10 text-destructive border border-destructive/20 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span className="font-medium">{errorMessage}</span>
          </div>
        )}

        <div className="space-y-3.5">
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-foreground">
              Select Field
            </label>
            <select
              value={activeFieldKey}
              onChange={(e) => {
                setSelectedFieldKey(e.target.value);
                setErrorMessage(null);
              }}
              className="w-full h-9 rounded-lg border border-input bg-background px-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring/40 cursor-pointer"
            >
              {fieldOptions.map((f) => (
                <option key={f.key} value={f.key}>
                  {f.label} ({f.key})
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-foreground">
              New Value
            </label>
            <Input
              type={
                activeFieldMeta?.dataType === "number"
                  ? "number"
                  : activeFieldMeta?.dataType === "date"
                  ? "date"
                  : "text"
              }
              value={fieldValue}
              onChange={(e) => {
                setFieldValue(e.target.value);
                setErrorMessage(null);
              }}
              disabled={clearValue}
              placeholder={`Enter new ${activeFieldMeta?.label || "value"}...`}
              className="h-9 rounded-lg text-sm px-3"
            />
          </div>

          <label className="flex items-center gap-2.5 p-2.5 rounded-lg border border-border/70 bg-muted/30 text-xs text-foreground cursor-pointer select-none hover:bg-muted/50 transition-colors">
            <Checkbox
              checked={clearValue}
              onCheckedChange={(checked) => {
                setClearValue(Boolean(checked));
                setErrorMessage(null);
              }}
            />
            <span>Clear existing value (set to empty)</span>
          </label>
        </div>

        <DialogFooter className="pt-3 border-t border-border/60 flex items-center justify-end gap-2 sm:justify-end">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onClose}
            disabled={submitting}
            className="h-8 px-3 rounded-lg cursor-pointer"
          >
            Cancel
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={handleApply}
            disabled={submitting || !activeFieldKey || (!clearValue && !fieldValue.trim())}
            className="h-8 px-3.5 rounded-lg cursor-pointer"
          >
            {submitting && <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />}
            Apply to {targetCount.toLocaleString()} Leads
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
