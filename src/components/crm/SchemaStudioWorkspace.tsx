"use client";

import { appToast } from "@/components/ui/FeedbackProvider";
import React, { useState, useMemo, useEffect, useCallback } from "react";
import { SchemaMeta } from "@/types/crm";
import { useRealtimeEvent } from "@/hooks/useRealtimeEvent";
import { Badge } from "@/components/ui/badge";
import { StatusDotBadge } from "@/components/ui/StatusDotBadge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Progress } from "@/components/ui/progress";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  SlidersHorizontal,
  Plus,
  Search,
  Filter,
  Eye,
  EyeOff,
  Edit2,
  Trash2,
  Database,
  Hash,
  Calendar,
  ToggleLeft,
  Sparkles,
  AlertCircle,
  Check,
  X,
  Loader2,
  ShieldAlert,
  ArrowUp,
  ArrowDown,
  GripVertical,
} from "lucide-react";
import { FUNNEL_ICON_OPTIONS, getFunnelIcon } from "@/lib/utils/funnelTheme";

interface SchemaStudioWorkspaceProps {
  schemaMeta: SchemaMeta[];
  onSchemaChange: () => void;
  totalLeadsCount: number;
}

export function SchemaStudioWorkspace({
  schemaMeta,
  onSchemaChange,
  totalLeadsCount,
}: SchemaStudioWorkspaceProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState<string>("all");
  const [liveCounts, setLiveCounts] = useState<Record<string, number>>({});

  const fetchLiveCounts = useCallback(async () => {
    try {
      const res = await fetch("/api/schema?include_counts=1");
      if (!res.ok) return;
      const rows: SchemaMeta[] = await res.json();
      if (!Array.isArray(rows)) return;
      const map: Record<string, number> = {};
      for (const row of rows) {
        map[row.key_name] = row.lead_count || 0;
      }
      setLiveCounts(map);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/schema?include_counts=1")
      .then((r) => (r.ok ? r.json() : []))
      .then((rows: SchemaMeta[]) => {
        if (cancelled || !Array.isArray(rows)) return;
        const map: Record<string, number> = {};
        for (const row of rows) {
          map[row.key_name] = row.lead_count || 0;
        }
        setLiveCounts(map);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [schemaMeta]);

  useRealtimeEvent(
    ["lead_updated", "leads_bulk_updated"],
    () => {
      fetchLiveCounts();
    },
    { debounceMs: 1000 }
  );

  // Add / Edit Modal State
  const [isAddFieldOpen, setIsAddFieldOpen] = useState(false);
  const [editingField, setEditingField] = useState<SchemaMeta | null>(null);
  const [fieldLabel, setFieldLabel] = useState("");
  const [fieldKey, setFieldKey] = useState("");
  const [fieldDataType, setFieldDataType] = useState<"string" | "number" | "date" | "boolean">("string");
  const [fieldFilterType, setFieldFilterType] = useState<"faceted" | "range" | "search">("faceted");
  const [fieldIsFilterable, setFieldIsFilterable] = useState(true);
  const [fieldIsVisible, setFieldIsVisible] = useState(true);
  const [fieldIcon, setFieldIcon] = useState<string>("");
  const [fieldSubmitting, setFieldSubmitting] = useState(false);
  const [fieldError, setFieldError] = useState<string | null>(null);

  // Inline row editing state
  const [inlineEditKey, setInlineEditKey] = useState<string | null>(null);
  const [inlineLabel, setInlineLabel] = useState("");
  const [inlineDataType, setInlineDataType] = useState<"string" | "number" | "date" | "boolean">("string");
  const [inlineFilterType, setInlineFilterType] = useState<"faceted" | "range" | "search">("faceted");
  const [inlineSaving, setInlineSaving] = useState(false);

  // Field Deletion state
  const [fieldToDelete, setFieldToDelete] = useState<SchemaMeta | null>(null);
  const [draggedKey, setDraggedKey] = useState<string | null>(null);
  const [reordering, setReordering] = useState(false);
  const [purgeDataFromLeads, setPurgeDataFromLeads] = useState(true);
  const [deletingField, setDeletingField] = useState(false);

  // Metrics
  const filterableCount = useMemo(
    () => schemaMeta.filter((f) => f.is_filterable).length,
    [schemaMeta]
  );

  const visibleCount = useMemo(
    () => schemaMeta.filter((f) => f.is_visible).length,
    [schemaMeta]
  );

  // Filtered fields
  const filteredFields = useMemo(() => {
    return schemaMeta.filter((f) => {
      const matchSearch =
        searchQuery.trim() === "" ||
        f.display_label.toLowerCase().includes(searchQuery.toLowerCase()) ||
        f.key_name.toLowerCase().includes(searchQuery.toLowerCase());

      const matchType = typeFilter === "all" || f.data_type === typeFilter;

      return matchSearch && matchType;
    });
  }, [schemaMeta, searchQuery, typeFilter]);

  const resetFieldForm = () => {
    setFieldLabel("");
    setFieldKey("");
    setFieldDataType("string");
    setFieldFilterType("faceted");
    setFieldIsFilterable(true);
    setFieldIsVisible(true);
    setFieldIcon("");
    setEditingField(null);
    setFieldError(null);
  };

  const handleOpenAddField = () => {
    resetFieldForm();
    setIsAddFieldOpen(true);
  };

  const handleOpenEditField = (field: SchemaMeta) => {
    setEditingField(field);
    setFieldLabel(field.display_label);
    setFieldKey(field.key_name);
    setFieldDataType(field.data_type);
    setFieldFilterType(field.filter_type);
    setFieldIsFilterable(Boolean(field.is_filterable));
    setFieldIsVisible(Boolean(field.is_visible));
    setFieldIcon(field.icon || "");
    setFieldError(null);
    setIsAddFieldOpen(true);
  };

  const handleStartInlineEdit = (field: SchemaMeta) => {
    setInlineEditKey(field.key_name);
    setInlineLabel(field.display_label);
    setInlineDataType(field.data_type);
    setInlineFilterType(field.filter_type);
  };

  const handleSaveInlineEdit = async (keyName: string) => {
    if (!inlineLabel.trim()) {
      appToast.error("Display label is required");
      return;
    }
    setInlineSaving(true);
    try {
      const res = await fetch("/api/schema", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          key_name: keyName,
          updates: {
            display_label: inlineLabel.trim(),
            data_type: inlineDataType,
            filter_type: inlineFilterType,
          },
        }),
      });
      if (!res.ok) throw new Error("Failed to update field");
      setInlineEditKey(null);
      onSchemaChange();
      appToast.success("Field updated");
    } catch (err: any) {
      appToast.error(err.message || "Failed to update field");
    } finally {
      setInlineSaving(false);
    }
  };

  const handleSaveField = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fieldLabel.trim() || !fieldKey.trim()) {
      setFieldError("Field label and system key are required.");
      return;
    }

    setFieldSubmitting(true);
    setFieldError(null);

    try {
      if (editingField) {
        // PATCH
        const res = await fetch("/api/schema", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            key_name: editingField.key_name,
            updates: {
              display_label: fieldLabel.trim(),
              data_type: fieldDataType,
              filter_type: fieldFilterType,
              is_filterable: fieldIsFilterable ? 1 : 0,
              is_visible: fieldIsVisible ? 1 : 0,
              icon: fieldIcon || null,
            },
          }),
        });
        if (!res.ok) throw new Error("Failed to update field configuration");
      } else {
        // POST
        const res = await fetch("/api/schema", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            key_name: fieldKey.trim().toLowerCase().replace(/[^a-z0-9_]/g, "_"),
            display_label: fieldLabel.trim(),
            data_type: fieldDataType,
            filter_type: fieldFilterType,
            is_filterable: fieldIsFilterable ? 1 : 0,
            is_visible: fieldIsVisible ? 1 : 0,
            icon: fieldIcon || null,
          }),
        });
        if (!res.ok) {
          const errData = await res.json();
          throw new Error(errData.error || "Failed to create dynamic field");
        }
      }

      onSchemaChange();
      setIsAddFieldOpen(false);
      resetFieldForm();
    } catch (err: any) {
      setFieldError(err.message || "An error occurred");
    } finally {
      setFieldSubmitting(false);
    }
  };

  const handleToggleFieldVisibility = async (field: SchemaMeta) => {
    const nextVal = field.is_visible ? 0 : 1;
    try {
      await fetch("/api/schema", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          key_name: field.key_name,
          updates: { is_visible: nextVal },
        }),
      });
      onSchemaChange();
    } catch (err) {
      console.error("Failed to toggle visibility:", err);
    }
  };

  const persistOrder = async (orderedKeys: string[]) => {
    setReordering(true);
    try {
      const res = await fetch("/api/schema", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ order: orderedKeys }),
      });
      if (!res.ok) throw new Error("Failed to reorder fields");
      onSchemaChange();
    } catch (err: any) {
      appToast.error(err?.message || "Failed to reorder fields");
    } finally {
      setReordering(false);
    }
  };

  const handleMoveField = async (keyName: string, direction: -1 | 1) => {
    const idx = schemaMeta.findIndex((f) => f.key_name === keyName);
    const targetIdx = idx + direction;
    if (idx < 0 || targetIdx < 0 || targetIdx >= schemaMeta.length) return;
    const next = [...schemaMeta];
    const [moved] = next.splice(idx, 1);
    next.splice(targetIdx, 0, moved);
    await persistOrder(next.map((f) => f.key_name));
  };

  const handleDropField = async (targetKey: string) => {
    if (!draggedKey || draggedKey === targetKey) {
      setDraggedKey(null);
      return;
    }
    const fromIdx = schemaMeta.findIndex((f) => f.key_name === draggedKey);
    const toIdx = schemaMeta.findIndex((f) => f.key_name === targetKey);
    setDraggedKey(null);
    if (fromIdx < 0 || toIdx < 0) return;
    const next = [...schemaMeta];
    const [moved] = next.splice(fromIdx, 1);
    next.splice(toIdx, 0, moved);
    await persistOrder(next.map((f) => f.key_name));
  };

  const handleToggleFieldFilterable = async (field: SchemaMeta) => {
    const nextVal = field.is_filterable ? 0 : 1;
    try {
      await fetch("/api/schema", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          key_name: field.key_name,
          updates: { is_filterable: nextVal },
        }),
      });
      onSchemaChange();
    } catch (err) {
      console.error("Failed to toggle filterable:", err);
    }
  };

  const handleConfirmDeleteField = async () => {
    if (!fieldToDelete) return;
    setDeletingField(true);
    try {
      const res = await fetch(
        `/api/schema?key=${encodeURIComponent(fieldToDelete.key_name)}&purge=${purgeDataFromLeads}`,
        {
          method: "DELETE",
        }
      );
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "Failed to delete field");
      }
      onSchemaChange();
      setFieldToDelete(null);
    } catch (err: any) {
      appToast.error("Error deleting field: " + err.message);
    } finally {
      setDeletingField(false);
    }
  };

  const getDataTypeIcon = (type: string) => {
    switch (type) {
      case "number":
        return <Hash className="w-3.5 h-3.5 text-muted-foreground" />;
      case "date":
        return <Calendar className="w-3.5 h-3.5 text-muted-foreground" />;
      case "boolean":
        return <ToggleLeft className="w-3.5 h-3.5 text-muted-foreground" />;
      default:
        return <span className="font-mono text-xs font-bold text-muted-foreground">Tt</span>;
    }
  };

  return (
    <div className="space-y-3">
      {/* Compact Workspace Header with Inline Count Pills */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 bg-card border border-border rounded-lg px-3.5 py-2.5 shadow-none">
        <div className="flex items-center gap-2.5 flex-wrap">
          <div className="w-7 h-7 rounded-md bg-muted border border-border text-muted-foreground flex items-center justify-center shrink-0">
            <SlidersHorizontal className="w-3.5 h-3.5" />
          </div>
          <div>
            <h2 className="text-sm sm:text-base font-bold text-foreground tracking-tight">
              Dynamic Schema &amp; Fields Studio
            </h2>
          </div>
          <div className="flex items-center gap-1.5 flex-wrap">
            <Badge variant="secondary" className="text-[11px] font-mono gap-1 px-2 py-0.5">
              <Database className="w-3 h-3 text-muted-foreground" />
              <span>{schemaMeta.length} Fields</span>
            </Badge>
            <Badge variant="outline" className="text-[11px] font-mono gap-1 px-2 py-0.5 border-border/80 bg-muted/50 text-muted-foreground">
              <Filter className="w-3 h-3" />
              <span>{filterableCount} Filterable</span>
            </Badge>
            <Badge variant="outline" className="text-[11px] font-mono gap-1 px-2 py-0.5 border-border/80 bg-muted/50 text-muted-foreground">
              <Eye className="w-3 h-3" />
              <span>{visibleCount} Visible</span>
            </Badge>
            <Badge variant="outline" className="text-[11px] font-mono gap-1 px-2 py-0.5 border-border/80 bg-muted/50 text-muted-foreground">
              <Sparkles className="w-3 h-3" />
              <span>{totalLeadsCount.toLocaleString()} Leads</span>
            </Badge>
          </div>
        </div>

        <Button
          size="sm"
          onClick={handleOpenAddField}
          className="h-8 text-xs font-semibold gap-1.5 rounded-md shadow-none bg-primary hover:bg-primary/90 text-primary-foreground shrink-0 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Add Dynamic Field</span>
        </Button>
      </div>

      {/* Filter & Search Bar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5 bg-card px-3 py-2 rounded-lg border border-border shadow-none">
        <div className="relative flex-1 max-w-sm">
          <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search attributes by label or raw key..."
            className="h-8 pl-8 text-xs rounded-md border-border bg-muted/30"
          />
        </div>

        <div className="flex items-center gap-1 flex-wrap">
          <span className="text-[10px] font-semibold text-muted-foreground uppercase mr-1">Type:</span>
          {["all", "string", "number", "date", "boolean"].map((dt) => (
            <button
              key={dt}
              onClick={() => setTypeFilter(dt)}
              className={`h-7 px-2 text-xs rounded-md font-medium capitalize transition-colors border cursor-pointer ${
                typeFilter === dt
                  ? "bg-primary text-primary-foreground border-primary font-semibold shadow-none"
                  : "bg-muted/40 border-border text-muted-foreground hover:text-foreground hover:bg-muted"
              }`}
            >
              {dt}
            </button>
          ))}
        </div>
      </div>

      {/* Attributes Registry Table */}
      <div className="bg-card border border-border rounded-lg overflow-hidden shadow-none">
        <div className="overflow-x-auto">
          <table className="w-full text-[13px] border-collapse">
            <thead className="bg-muted/40 border-b border-border text-xs font-medium text-muted-foreground">
              <tr>
                <th className="py-1.5 px-2.5 border-r border-border text-center w-24">Order</th>
                <th className="py-1.5 px-3 border-r border-border text-left">Display Label &amp; System Key</th>
                <th className="py-1.5 px-3 border-r border-border text-left">Data Type</th>
                <th className="py-1.5 px-3 border-r border-border text-left">Filter Widget</th>
                <th className="py-1.5 px-3 border-r border-border text-center">Faceted Filter</th>
                <th className="py-1.5 px-3 border-r border-border text-left">Database Lead Usage</th>
                <th className="py-1.5 px-3 border-r border-border text-center">Visible in Table</th>
                <th className="py-1.5 px-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filteredFields.map((field, visibleIdx) => {
                const count = liveCounts[field.key_name] ?? field.lead_count ?? 0;
                const usagePercent =
                  totalLeadsCount > 0 ? ((count / totalLeadsCount) * 100).toFixed(0) : "0";
                const isEditingRow = inlineEditKey === field.key_name;
                const globalIdx = schemaMeta.findIndex((f) => f.key_name === field.key_name);
                const canReorder = !searchQuery.trim() && typeFilter === "all" && !reordering;

                return (
                  <tr
                    key={field.id}
                    draggable={canReorder}
                    onDragStart={() => setDraggedKey(field.key_name)}
                    onDragOver={(e) => {
                      if (canReorder) e.preventDefault();
                    }}
                    onDrop={() => {
                      if (canReorder) handleDropField(field.key_name);
                    }}
                    onDragEnd={() => setDraggedKey(null)}
                    className={`hover:bg-muted/30 transition-colors ${
                      draggedKey === field.key_name ? "opacity-50 bg-muted/40" : ""
                    }`}
                  >
                    <td className="py-1.5 px-2 border-r border-border text-center">
                      <div className="inline-flex items-center justify-center gap-0.5">
                        <GripVertical
                          className={`w-3.5 h-3.5 text-muted-foreground/60 ${
                            canReorder ? "cursor-grab" : "opacity-30"
                          }`}
                        />
                        <span className="text-[11px] font-mono tabular-nums text-muted-foreground w-5">
                          #{globalIdx >= 0 ? globalIdx + 1 : visibleIdx + 1}
                        </span>
                        <button
                          type="button"
                          disabled={!canReorder || globalIdx <= 0}
                          onClick={() => handleMoveField(field.key_name, -1)}
                          className="h-6 w-5 rounded inline-flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted disabled:opacity-25 cursor-pointer"
                          title="Move up (earlier in table)"
                          aria-label={`Move ${field.display_label} up`}
                        >
                          <ArrowUp className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          disabled={!canReorder || globalIdx >= schemaMeta.length - 1}
                          onClick={() => handleMoveField(field.key_name, 1)}
                          className="h-6 w-5 rounded inline-flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted disabled:opacity-25 cursor-pointer"
                          title="Move down (later in table)"
                          aria-label={`Move ${field.display_label} down`}
                        >
                          <ArrowDown className="w-3 h-3" />
                        </button>
                      </div>
                    </td>
                    <td className="py-1.5 px-3 border-r border-border">
                      <div className="flex items-center gap-2">
                        <span className="p-1 rounded-md bg-muted/60 border border-border shrink-0">
                          {(() => {
                            if (field.icon) {
                              const FieldIcon = getFunnelIcon(field.icon);
                              return <FieldIcon className="w-3.5 h-3.5 text-muted-foreground" />;
                            }
                            return getDataTypeIcon(isEditingRow ? inlineDataType : field.data_type);
                          })()}
                        </span>
                        <div className="min-w-0">
                          {isEditingRow ? (
                            <Input
                              value={inlineLabel}
                              onChange={(e) => setInlineLabel(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === "Enter") {
                                  e.preventDefault();
                                  handleSaveInlineEdit(field.key_name);
                                } else if (e.key === "Escape") {
                                  setInlineEditKey(null);
                                }
                              }}
                              className="h-7 text-xs font-semibold w-44 rounded-md border-border"
                              autoFocus
                            />
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleStartInlineEdit(field)}
                              className="font-medium text-foreground tracking-tight hover:text-primary text-left cursor-pointer"
                              title="Click to edit inline"
                            >
                              {field.display_label}
                            </button>
                          )}
                          <div className="text-[11px] font-mono text-muted-foreground">
                            raw_attributes.{field.key_name}
                          </div>
                        </div>
                      </div>
                    </td>

                    <td className="py-1.5 px-3 border-r border-border">
                      {isEditingRow ? (
                        <select
                          value={inlineDataType}
                          onChange={(e) => setInlineDataType(e.target.value as any)}
                          className="h-7 rounded-md border border-border bg-background px-1.5 text-xs"
                        >
                          <option value="string">string</option>
                          <option value="number">number</option>
                          <option value="date">date</option>
                          <option value="boolean">boolean</option>
                        </select>
                      ) : (
                        <Badge variant="outline" className="text-[11px] capitalize font-medium border-border">
                          {field.data_type}
                        </Badge>
                      )}
                    </td>

                    <td className="py-1.5 px-3 border-r border-border">
                      {isEditingRow ? (
                        <select
                          value={inlineFilterType}
                          onChange={(e) => setInlineFilterType(e.target.value as any)}
                          className="h-7 rounded-md border border-border bg-background px-1.5 text-xs"
                        >
                          <option value="faceted">faceted</option>
                          <option value="range">range</option>
                          <option value="search">search</option>
                        </select>
                      ) : (
                        <span className="text-[12px] text-muted-foreground capitalize">
                          {field.filter_type}
                        </span>
                      )}
                    </td>

                    <td className="py-1.5 px-3 border-r border-border text-center">
                      <button
                        type="button"
                        onClick={() => handleToggleFieldFilterable(field)}
                        className="cursor-pointer"
                        title="Click to toggle filterable state in sidebar"
                      >
                        <StatusDotBadge
                          tone={field.is_filterable ? "positive" : "neutral"}
                          className="hover:bg-muted transition-colors text-[10px]"
                        >
                          {field.is_filterable ? "Filterable" : "Off"}
                        </StatusDotBadge>
                      </button>
                    </td>

                    <td className="py-1.5 px-3 border-r border-border min-w-[160px]">
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[11px] font-mono tabular-nums">
                          <span className="font-medium text-foreground">
                            {count.toLocaleString()} leads
                          </span>
                          <span className="text-muted-foreground">{usagePercent}%</span>
                        </div>
                        <Progress value={Math.min(100, parseFloat(usagePercent))} className="h-1 bg-muted" />
                      </div>
                    </td>

                    <td className="py-1.5 px-3 border-r border-border text-center">
                      <Button
                        size="icon"
                        variant="ghost"
                        onClick={() => handleToggleFieldVisibility(field)}
                        className="h-7 w-7 text-muted-foreground hover:text-foreground cursor-pointer"
                        title={field.is_visible ? "Visible in table (click to hide)" : "Hidden from table (click to show)"}
                        aria-label="Toggle visibility"
                      >
                        {field.is_visible ? (
                          <Eye className="w-3.5 h-3.5 text-primary" />
                        ) : (
                          <EyeOff className="w-3.5 h-3.5 text-muted-foreground/40" />
                        )}
                      </Button>
                    </td>

                    <td className="py-1.5 px-3 text-right">
                      {isEditingRow ? (
                        <div className="flex items-center justify-end gap-1">
                          <Button
                            size="icon"
                            variant="ghost"
                            disabled={inlineSaving}
                            onClick={() => handleSaveInlineEdit(field.key_name)}
                            className="h-7 w-7 text-foreground hover:bg-muted cursor-pointer"
                            title="Save changes"
                            aria-label="Save changes"
                          >
                            {inlineSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                          </Button>
                          <Button
                            size="icon"
                            variant="ghost"
                            disabled={inlineSaving}
                            onClick={() => setInlineEditKey(null)}
                            className="h-7 w-7 text-muted-foreground hover:text-foreground cursor-pointer"
                            title="Cancel inline edit"
                            aria-label="Cancel inline edit"
                          >
                            <X className="w-3.5 h-3.5" />
                          </Button>
                        </div>
                      ) : (
                        <div className="flex items-center justify-end gap-1">
                          <Button
                            size="icon"
                            variant="ghost"
                            onClick={() => handleOpenEditField(field)}
                            className="h-7 w-7 text-muted-foreground hover:text-foreground cursor-pointer"
                            title="Configure Field & Icon"
                            aria-label="Configure Field"
                          >
                            <SlidersHorizontal className="w-3.5 h-3.5" />
                          </Button>
                          <Button
                            size="icon"
                            variant="ghost"
                            onClick={() => handleStartInlineEdit(field)}
                            className="h-7 w-7 text-muted-foreground hover:text-foreground cursor-pointer"
                            title="Edit Inline"
                            aria-label="Edit Field Configuration"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </Button>
                          <Button
                            size="icon"
                            variant="ghost"
                            onClick={() => setFieldToDelete(field)}
                            className="h-7 w-7 hover:bg-rose-50 hover:text-rose-600 text-muted-foreground cursor-pointer"
                            title="Delete Field"
                            aria-label="Delete Field"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </Button>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit Field Dialog */}
      <Dialog open={isAddFieldOpen} onOpenChange={setIsAddFieldOpen}>
        <DialogContent className="max-w-lg p-0 overflow-hidden">
          <DialogHeader className="px-5 py-4">
            <DialogTitle className="flex items-center gap-2 text-sm font-semibold text-foreground">
              <SlidersHorizontal className="w-4 h-4 text-primary" />
              <span>{editingField ? "Edit Dynamic Field" : "Create Dynamic Field"}</span>
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Configure how this custom attribute is captured, indexed, and displayed.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSaveField} className="p-5 space-y-4">
            {fieldError && (
              <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{fieldError}</span>
              </div>
            )}

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-foreground">Display Label</label>
              <Input
                value={fieldLabel}
                onChange={(e) => {
                  setFieldLabel(e.target.value);
                  if (!editingField && !fieldKey) {
                    setFieldKey(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, "_"));
                  }
                }}
                placeholder="e.g. Desired Major, Score Percentile, Hostel Needed"
                className="h-9 text-xs"
                required
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-foreground">
                System Key Name
                <span className="text-[10px] font-normal text-muted-foreground ml-1.5 font-mono">
                  (raw_attributes.{fieldKey || "key"})
                </span>
              </label>
              <Input
                value={fieldKey}
                onChange={(e) =>
                  setFieldKey(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, "_"))
                }
                placeholder="e.g. desired_major"
                className="h-9 text-xs font-mono"
                disabled={Boolean(editingField)}
                required
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-foreground">Data Type</label>
                <Select
                  value={fieldDataType}
                  onValueChange={(val: any) => setFieldDataType(val)}
                >
                  <SelectTrigger className="w-full h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="string">Text (String)</SelectItem>
                    <SelectItem value="number">Number</SelectItem>
                    <SelectItem value="date">Date</SelectItem>
                    <SelectItem value="boolean">Boolean (Yes/No)</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-foreground">Filter Widget</label>
                <Select
                  value={fieldFilterType}
                  onValueChange={(val: any) => setFieldFilterType(val)}
                >
                  <SelectTrigger className="w-full h-9 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="faceted">Faceted Checkbox</SelectItem>
                    <SelectItem value="range">Numeric Range</SelectItem>
                    <SelectItem value="search">Text Search</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-foreground">
                Sidebar Icon
                <span className="text-[10px] font-normal text-muted-foreground ml-1.5">
                  (optional — defaults by data type)
                </span>
              </label>
              <div className="flex items-center gap-1.5 flex-wrap">
                <button
                  type="button"
                  onClick={() => setFieldIcon("")}
                  className={`h-8 px-2.5 rounded-md border text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                    !fieldIcon
                      ? "border-primary bg-primary/10 text-primary font-semibold"
                      : "border-border bg-muted/20 text-muted-foreground hover:text-foreground hover:bg-muted/50"
                  }`}
                  title="Auto by data type"
                >
                  {getDataTypeIcon(fieldDataType)}
                  <span>Auto</span>
                </button>
                {FUNNEL_ICON_OPTIONS.map((opt) => {
                  const IconComp = getFunnelIcon(opt.id);
                  const active = fieldIcon === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setFieldIcon(opt.id)}
                      className={`h-8 w-8 rounded-md border inline-flex items-center justify-center transition-colors cursor-pointer ${
                        active
                          ? "border-primary bg-primary/10 text-primary"
                          : "border-border bg-muted/20 text-muted-foreground hover:text-foreground hover:bg-muted/50"
                      }`}
                      title={opt.label}
                      aria-label={opt.label}
                    >
                      <IconComp className="w-3.5 h-3.5" />
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2 pt-3 border-t border-border/60">
              <label className="flex items-center gap-2.5 p-2.5 rounded-lg border border-border/60 bg-muted/20 cursor-pointer">
                <Checkbox
                  checked={fieldIsFilterable}
                  onCheckedChange={(checked) => setFieldIsFilterable(Boolean(checked))}
                />
                <span className="text-xs font-medium text-foreground">
                  Include as Filter in Left Filter Sidebar
                </span>
              </label>

              <label className="flex items-center gap-2.5 p-2.5 rounded-lg border border-border/60 bg-muted/20 cursor-pointer">
                <Checkbox
                  checked={fieldIsVisible}
                  onCheckedChange={(checked) => setFieldIsVisible(Boolean(checked))}
                />
                <span className="text-xs font-medium text-foreground">
                  Show by Default in Leads DataGrid
                </span>
              </label>
            </div>

            <div className="flex items-center justify-end gap-2 -mx-5 -mb-5 px-5 py-3 border-t border-border/60 bg-muted/20">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setIsAddFieldOpen(false)}
                className="h-8 text-xs"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={fieldSubmitting}
                className="h-8 text-xs font-semibold"
              >
                {fieldSubmitting ? "Saving..." : editingField ? "Update Field" : "Create Field"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {/* Delete Field Confirmation Dialog */}
      <Dialog open={Boolean(fieldToDelete)} onOpenChange={() => setFieldToDelete(null)}>
        <DialogContent className="max-w-md p-0 overflow-hidden">
          <DialogHeader className="px-5 py-4">
            <DialogTitle className="flex items-center gap-2 text-sm font-semibold text-rose-600">
              <ShieldAlert className="w-4 h-4 text-rose-600" />
              <span>Delete Dynamic Field</span>
            </DialogTitle>
            <DialogDescription className="text-xs">
              Are you sure you want to delete the field &quot;{fieldToDelete?.display_label}&quot; (
              <span className="font-mono text-muted-foreground">{fieldToDelete?.key_name}</span>)?
            </DialogDescription>
          </DialogHeader>

          <div className="p-5 space-y-4">
            <div className="p-3 rounded-lg bg-muted/50 border border-border/80 text-foreground text-xs space-y-1">
              <div className="font-semibold flex items-center gap-1.5">
                <AlertCircle className="w-4 h-4 text-muted-foreground" />
                <span>Impact on Existing Leads</span>
              </div>
              <p className="text-muted-foreground">
                {fieldToDelete ? (liveCounts[fieldToDelete.key_name] ?? fieldToDelete.lead_count ?? 0) : 0} leads currently have data saved under this attribute key.
              </p>
            </div>

            <label className="flex items-start gap-2.5 p-3 rounded-lg border border-border/80 bg-muted/20 cursor-pointer">
              <Checkbox
                checked={purgeDataFromLeads}
                onCheckedChange={(checked) => setPurgeDataFromLeads(Boolean(checked))}
                className="mt-0.5"
              />
              <div>
                <span className="text-xs font-semibold text-foreground">
                  Purge stored values from all leads
                </span>
                <p className="text-[11px] text-muted-foreground mt-0.5">
                  Removes &quot;{fieldToDelete?.key_name}&quot; from all raw attributes JSON objects.
                </p>
              </div>
            </label>

            <div className="flex items-center justify-end gap-2 -mx-5 -mb-5 px-5 py-3 border-t border-border/60 bg-muted/20">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setFieldToDelete(null)}
                className="h-8 text-xs"
              >
                Cancel
              </Button>
              <Button
                type="button"
                variant="destructive"
                size="sm"
                disabled={deletingField}
                onClick={handleConfirmDeleteField}
                className="h-8 text-xs font-semibold"
              >
                {deletingField ? "Deleting..." : "Confirm Delete"}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
