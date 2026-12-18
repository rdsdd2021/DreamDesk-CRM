"use client";

import React, { useState } from "react";
import { SchemaMeta } from "@/types/crm";
import { Input } from "@/components/ui/input";
import { Search, Copy, Check } from "lucide-react";

export interface LeadDetailsTabProps {
  rawAttributes?: Record<string, any> | null;
  schemaMeta: SchemaMeta[];
  copiedField: string | null;
  onCopyText: (text: string, fieldName: string) => void;
}

export function LeadDetailsTab({
  rawAttributes,
  schemaMeta,
  copiedField,
  onCopyText,
}: LeadDetailsTabProps) {
  const [fieldSearchQuery, setFieldSearchQuery] = useState("");

  const dynamicAttributes = Object.entries(rawAttributes || {});
  const filteredDynamicAttributes = dynamicAttributes.filter(([k, v]) => {
    if (!fieldSearchQuery.trim()) return true;
    const q = fieldSearchQuery.toLowerCase();
    const meta = schemaMeta.find((m) => m.key_name === k);
    const label = meta ? meta.display_label.toLowerCase() : k.toLowerCase();
    return label.includes(q) || String(v).toLowerCase().includes(q);
  });

  return (
    <div
      key="details"
      role="tabpanel"
      className="space-y-3 m-0 focus-visible:outline-none animate-tab-in"
    >
      <div className="relative">
        <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-muted-foreground" />
        <Input
          placeholder="Filter student attributes (e.g. stream, marks, city)..."
          value={fieldSearchQuery}
          onChange={(e) => setFieldSearchQuery(e.target.value)}
          className="pl-8 h-8 text-xs rounded-md border-border"
        />
      </div>

      <div className="border border-border rounded-lg divide-y divide-border bg-card overflow-hidden shadow-none">
        {filteredDynamicAttributes.length === 0 ? (
          <div className="p-6 text-center text-xs text-muted-foreground">
            No matching student attributes found.
          </div>
        ) : (
          filteredDynamicAttributes.map(([key, val]) => {
            const meta = schemaMeta.find((m) => m.key_name === key);
            const label = meta ? meta.display_label : key.replace(/_/g, " ");

            return (
              <div
                key={key}
                className="px-3 py-2 flex items-center justify-between hover:bg-muted/30 transition-colors gap-3"
              >
                <span className="text-muted-foreground text-xs capitalize shrink-0">
                  {label}
                </span>
                <div className="flex items-center gap-1.5 max-w-[65%] justify-end min-w-0">
                  <span className="font-medium text-foreground text-[13px] text-right truncate tabular-nums">
                    {String(val)}
                  </span>
                  <button
                    type="button"
                    onClick={() => onCopyText(String(val), key)}
                    className="text-muted-foreground hover:text-foreground p-1 rounded hover:bg-muted cursor-pointer shrink-0"
                    title="Copy value"
                    aria-label="Copy value"
                  >
                    {copiedField === key ? (
                      <Check className="w-3.5 h-3.5 text-foreground animate-action-pop" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
