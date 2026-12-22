"use client";

import React, { useState } from "react";
import {
  FILE_ACCEPT_META,
  FLOW_INPUT_RECIPES,
  INPUT_FIELD_TYPE_OPTIONS,
  type FlowFileAcceptPreset,
  type FlowInputFieldType,
  type FlowInputRequirement,
} from "@/types/flow";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  Paperclip,
  Plus,
  Trash2,
  FileText,
  Hash,
  IndianRupee,
  Calendar,
  Mail,
  List,
  CheckSquare,
  Sparkles,
} from "lucide-react";
import { cn } from "@/lib/utils";

function genInputId(): string {
  return `inp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

function getTypeIcon(type: FlowInputFieldType) {
  switch (type) {
    case "file":
      return Paperclip;
    case "number":
      return Hash;
    case "currency":
      return IndianRupee;
    case "date":
      return Calendar;
    case "email":
      return Mail;
    case "dropdown":
      return List;
    case "checkbox":
      return CheckSquare;
    case "text":
    default:
      return FileText;
  }
}

interface InputsBuilderListProps {
  inputs: FlowInputRequirement[];
  onChange: (next: FlowInputRequirement[]) => void;
  compact?: boolean;
}

export function InputsBuilderList({
  inputs,
  onChange,
  compact = false,
}: InputsBuilderListProps) {
  const [optionDrafts, setOptionDrafts] = useState<Record<string, string>>({});

  const addRecipe = (recipe: (typeof FLOW_INPUT_RECIPES)[number]) => {
    const exists = inputs.some(
      (i) => i.label.toLowerCase() === recipe.input.label.toLowerCase()
    );
    if (exists) return;
    onChange([...inputs, { ...recipe.input, id: genInputId() }]);
  };

  const addCustom = (type: FlowInputFieldType = "file") => {
    onChange([
      ...inputs,
      {
        id: genInputId(),
        label: type === "file" ? "Upload Document" : "Custom Field",
        type,
        required: true,
        accept: type === "file" ? "document" : undefined,
        max_size_mb: type === "file" ? 15 : undefined,
        options: type === "dropdown" ? ["Option 1", "Option 2"] : undefined,
      },
    ]);
  };

  const updateItem = (id: string, patch: Partial<FlowInputRequirement>) => {
    onChange(inputs.map((i) => (i.id === id ? { ...i, ...patch } : i)));
  };

  const removeItem = (id: string) => {
    onChange(inputs.filter((i) => i.id !== id));
  };

  return (
    <div className="space-y-3">
      {/* 1-Click Recipes */}
      <div className="space-y-1.5">
        <div className="flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
          <Sparkles className="w-3 h-3 text-primary" />
          <span>1-Click Presets</span>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {FLOW_INPUT_RECIPES.slice(0, compact ? 4 : FLOW_INPUT_RECIPES.length).map(
            (recipe) => {
              const alreadyAdded = inputs.some(
                (i) => i.label.toLowerCase() === recipe.input.label.toLowerCase()
              );
              return (
                <button
                  key={recipe.key}
                  type="button"
                  disabled={alreadyAdded}
                  onClick={() => addRecipe(recipe)}
                  className={cn(
                    "px-2 py-1 rounded-md text-[11px] font-medium border transition-colors cursor-pointer",
                    alreadyAdded
                      ? "bg-muted/50 text-muted-foreground/60 border-border/50 cursor-default"
                      : "bg-background hover:bg-primary/5 hover:border-primary/40 text-foreground border-border"
                  )}
                >
                  + {recipe.label}
                </button>
              );
            }
          )}
        </div>
      </div>

      {/* Configured Inputs */}
      {inputs.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border p-4 text-center space-y-2 bg-muted/20">
          <div className="text-xs text-muted-foreground">
            No extra files or fields required yet.
          </div>
          <div className="flex items-center justify-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => addCustom("file")}
              className="h-7 text-xs gap-1"
            >
              <Paperclip className="w-3 h-3" /> Add File Upload
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => addCustom("text")}
              className="h-7 text-xs gap-1"
            >
              <Plus className="w-3 h-3" /> Add Field
            </Button>
          </div>
        </div>
      ) : (
        <div className="space-y-2">
          {inputs.map((item) => {
            const Icon = getTypeIcon(item.type);
            return (
              <div
                key={item.id}
                className="rounded-xl border border-border bg-background p-2.5 space-y-2"
              >
                <div className="flex items-center gap-2">
                  <span className="w-6 h-6 rounded-md bg-muted flex items-center justify-center shrink-0 text-muted-foreground">
                    <Icon className="w-3.5 h-3.5" />
                  </span>
                  <Input
                    value={item.label}
                    onChange={(e) => updateItem(item.id, { label: e.target.value })}
                    placeholder="Field or document name..."
                    className="h-7 text-xs flex-1"
                  />
                  <button
                    type="button"
                    onClick={() => updateItem(item.id, { required: !item.required })}
                    className={cn(
                      "px-2 h-7 rounded-md text-[10px] font-semibold border shrink-0 cursor-pointer transition-colors",
                      item.required
                        ? "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/40"
                        : "bg-muted/50 text-muted-foreground border-border"
                    )}
                    title="Toggle Required / Optional"
                  >
                    {item.required ? "Required" : "Optional"}
                  </button>
                  <button
                    type="button"
                    onClick={() => removeItem(item.id)}
                    className="p-1 rounded-md text-muted-foreground hover:text-rose-600 hover:bg-rose-500/10 cursor-pointer shrink-0"
                    title="Remove"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-1.5">
                  <select
                    value={item.type}
                    onChange={(e) => {
                      const nextType = e.target.value as FlowInputFieldType;
                      updateItem(item.id, {
                        type: nextType,
                        accept: nextType === "file" ? item.accept || "document" : undefined,
                        max_size_mb: nextType === "file" ? item.max_size_mb || 15 : undefined,
                        options:
                          nextType === "dropdown"
                            ? item.options?.length
                              ? item.options
                              : ["Option 1", "Option 2"]
                            : undefined,
                      });
                    }}
                    className="h-7 rounded-md border border-border bg-card px-2 text-[11px]"
                  >
                    {INPUT_FIELD_TYPE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>

                  {item.type === "file" ? (
                    <select
                      value={item.accept || "document"}
                      onChange={(e) =>
                        updateItem(item.id, {
                          accept: e.target.value as FlowFileAcceptPreset,
                        })
                      }
                      className="h-7 rounded-md border border-border bg-card px-2 text-[11px]"
                    >
                      {(Object.keys(FILE_ACCEPT_META) as FlowFileAcceptPreset[]).map(
                        (k) => (
                          <option key={k} value={k}>
                            {FILE_ACCEPT_META[k].label}
                          </option>
                        )
                      )}
                    </select>
                  ) : item.type === "checkbox" ? (
                    <span className="text-[10px] text-muted-foreground flex items-center px-1">
                      Yes / No toggle
                    </span>
                  ) : (
                    <Input
                      value={item.placeholder || ""}
                      onChange={(e) =>
                        updateItem(item.id, { placeholder: e.target.value })
                      }
                      placeholder="Hint text..."
                      className="h-7 text-[11px]"
                    />
                  )}
                </div>

                {item.type === "dropdown" && (
                  <div className="space-y-1.5 pt-1 border-t border-border/60">
                    <div className="flex flex-wrap gap-1">
                      {(item.options || []).map((opt, oIdx) => (
                        <span
                          key={`${opt}-${oIdx}`}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] bg-muted border border-border/70"
                        >
                          <span>{opt}</span>
                          <button
                            type="button"
                            onClick={() =>
                              updateItem(item.id, {
                                options: (item.options || []).filter((_, i) => i !== oIdx),
                              })
                            }
                            className="text-muted-foreground hover:text-rose-600 cursor-pointer"
                          >
                            ×
                          </button>
                        </span>
                      ))}
                    </div>
                    <div className="flex gap-1">
                      <Input
                        value={optionDrafts[item.id] || ""}
                        onChange={(e) =>
                          setOptionDrafts((prev) => ({
                            ...prev,
                            [item.id]: e.target.value,
                          }))
                        }
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            const val = (optionDrafts[item.id] || "").trim();
                            if (!val) return;
                            updateItem(item.id, {
                              options: [...(item.options || []), val],
                            });
                            setOptionDrafts((prev) => ({ ...prev, [item.id]: "" }));
                          }
                        }}
                        placeholder="+ Add option..."
                        className="h-6 text-[11px] flex-1"
                      />
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-6 px-2 text-[10px]"
                        onClick={() => {
                          const val = (optionDrafts[item.id] || "").trim();
                          if (!val) return;
                          updateItem(item.id, {
                            options: [...(item.options || []), val],
                          });
                          setOptionDrafts((prev) => ({ ...prev, [item.id]: "" }));
                        }}
                      >
                        Add
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}

          <div className="flex items-center gap-1.5 pt-0.5">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => addCustom("file")}
              className="h-7 text-[11px] gap-1 flex-1"
            >
              <Paperclip className="w-3 h-3" /> Add File
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => addCustom("text")}
              className="h-7 text-[11px] gap-1 flex-1"
            >
              <Plus className="w-3 h-3" /> Add Field
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
