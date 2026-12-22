"use client";

import React from "react";
import {
  FILE_ACCEPT_META,
  type FlowInputRequirement,
} from "@/types/flow";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Paperclip, X, UploadCloud } from "lucide-react";

export type FlowInputValues = Record<string, string | boolean>;
export type FlowFileValues = Record<string, File | null>;

export function validateFlowInputs(
  inputs: FlowInputRequirement[],
  values: FlowInputValues,
  files: FlowFileValues
): string | null {
  for (const inp of inputs) {
    if (!inp.required) continue;
    if (inp.type === "file") {
      if (!files[inp.id]) return `Please upload "${inp.label}"`;
    } else if (inp.type === "checkbox") {
      if (!values[inp.id]) return `Please confirm "${inp.label}"`;
    } else {
      const val = String(values[inp.id] ?? "").trim();
      if (!val) return `Please enter "${inp.label}"`;
      if (inp.type === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val)) {
        return `Please enter a valid email for "${inp.label}"`;
      }
    }
  }
  return null;
}

export async function uploadFlowAttachments(
  leadId: number,
  inputs: FlowInputRequirement[],
  files: FlowFileValues
): Promise<void> {
  const fileInputs = inputs.filter((i) => i.type === "file" && files[i.id]);
  for (const inp of fileInputs) {
    const file = files[inp.id];
    if (!file) continue;
    const fd = new FormData();
    fd.append("file", file);
    fd.append("label", inp.label);
    fd.append("field_key", inp.id);
    if (inp.max_size_mb) fd.append("max_size_mb", String(inp.max_size_mb));
    const res = await fetch(`/api/leads/${leadId}/attachments`, {
      method: "POST",
      body: fd,
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err?.error || `Failed to upload ${inp.label}`);
    }
  }
}

export function formatFlowInputsSummary(
  inputs: FlowInputRequirement[],
  values: FlowInputValues
): string {
  const lines: string[] = [];
  for (const inp of inputs) {
    if (inp.type === "file") continue;
    const raw = values[inp.id];
    if (raw === undefined || raw === "" || raw === false) continue;
    const display =
      inp.type === "checkbox" ? "Yes" : inp.type === "currency" ? `₹${raw}` : String(raw);
    lines.push(`${inp.label}: ${display}`);
  }
  return lines.join(" | ");
}

interface FlowDynamicInputsProps {
  inputs: FlowInputRequirement[];
  values: FlowInputValues;
  files: FlowFileValues;
  onChangeValue: (id: string, value: string | boolean) => void;
  onChangeFile: (id: string, file: File | null) => void;
}

export function FlowDynamicInputs({
  inputs,
  values,
  files,
  onChangeValue,
  onChangeFile,
}: FlowDynamicInputsProps) {
  if (inputs.length === 0) return null;

  return (
    <div className="space-y-2.5 pt-2 border-t border-border/70">
      <div className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
        <Paperclip className="w-3 h-3 text-primary" />
        <span>Required Details &amp; Documents</span>
      </div>
      {inputs.map((inp) => {
        if (inp.type === "file") {
          const picked = files[inp.id] || null;
          const meta = FILE_ACCEPT_META[inp.accept || "document"];
          return (
            <div key={inp.id} className="space-y-1">
              <label className="text-[11px] font-medium text-foreground flex items-center gap-1">
                <span>{inp.label}</span>
                {inp.required && <span className="text-rose-500">*</span>}
                <span className="text-[10px] text-muted-foreground ml-auto">
                  {meta.label}
                </span>
              </label>
              {picked ? (
                <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/5 text-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <Paperclip className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    <span className="truncate font-medium text-foreground">
                      {picked.name}
                    </span>
                    <span className="text-[10px] text-muted-foreground shrink-0">
                      {Math.max(1, Math.round(picked.size / 1024))} KB
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => onChangeFile(inp.id, null)}
                    className="p-0.5 rounded hover:bg-muted text-muted-foreground hover:text-rose-600 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ) : (
                <label className="flex items-center justify-center gap-2 px-3 py-2 rounded-lg border border-dashed border-border hover:border-primary/60 bg-muted/20 hover:bg-primary/5 text-xs text-muted-foreground hover:text-primary cursor-pointer transition-colors">
                  <UploadCloud className="w-4 h-4 shrink-0" />
                  <span>Click to upload {inp.label}</span>
                  <input
                    type="file"
                    className="sr-only"
                    accept={meta.acceptAttr}
                    onChange={(e) => {
                      const f = e.target.files?.[0] || null;
                      onChangeFile(inp.id, f);
                    }}
                  />
                </label>
              )}
            </div>
          );
        }

        if (inp.type === "checkbox") {
          return (
            <label
              key={inp.id}
              className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg border border-border bg-muted/20 cursor-pointer text-xs"
            >
              <Checkbox
                checked={Boolean(values[inp.id])}
                onCheckedChange={(chk) => onChangeValue(inp.id, Boolean(chk))}
              />
              <span className="font-medium text-foreground">
                {inp.label}
                {inp.required && <span className="text-rose-500 ml-0.5">*</span>}
              </span>
            </label>
          );
        }

        if (inp.type === "dropdown") {
          return (
            <div key={inp.id} className="space-y-1">
              <label className="text-[11px] font-medium text-foreground">
                {inp.label}
                {inp.required && <span className="text-rose-500 ml-0.5">*</span>}
              </label>
              <select
                value={String(values[inp.id] ?? "")}
                onChange={(e) => onChangeValue(inp.id, e.target.value)}
                className="w-full h-8 rounded-lg border border-border bg-background px-2.5 text-xs"
              >
                <option value="">Select {inp.label}...</option>
                {(inp.options || []).map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </div>
          );
        }

        return (
          <div key={inp.id} className="space-y-1">
            <label className="text-[11px] font-medium text-foreground">
              {inp.label}
              {inp.required && <span className="text-rose-500 ml-0.5">*</span>}
            </label>
            <Input
              type={
                inp.type === "currency" || inp.type === "number"
                  ? "number"
                  : inp.type === "date"
                  ? "date"
                  : inp.type === "email"
                  ? "email"
                  : "text"
              }
              value={String(values[inp.id] ?? "")}
              onChange={(e) => onChangeValue(inp.id, e.target.value)}
              placeholder={inp.placeholder || `Enter ${inp.label}...`}
              className="h-8 text-xs"
            />
          </div>
        );
      })}
    </div>
  );
}
