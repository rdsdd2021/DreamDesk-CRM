"use client";

import React from "react";
import {
  CALL_LOG_DIRECTION_OPTIONS,
  CALL_LOG_DURATION_OP_OPTIONS,
  CALL_LOG_RULE_PRESETS,
  formatCallLogRuleSummary,
  type CallLogDirectionOption,
  type CallLogDurationOp,
  type FlowCallLogRule,
} from "@/types/flow";
import { Input } from "@/components/ui/input";
import { ShieldAlert, ShieldCheck, RotateCcw } from "lucide-react";
import { cn } from "@/lib/utils";

const DEFAULT_NEW_RULE: FlowCallLogRule = {
  enabled: true,
  require_call_log: true,
  allowed_directions: ["outbound", "inbound"],
  duration_op: "gte",
  duration_min_sec: 15,
  duration_max_sec: 0,
  ring_min_sec: null,
  ring_max_sec: null,
  enforcement: "block",
  allow_supervisor_override: true,
  allow_non_callsync_sources: false,
  custom_message: "",
};

interface CallLogRuleEditorProps {
  rule: FlowCallLogRule | null | undefined;
  onChange: (next: FlowCallLogRule | null) => void;
  /** When true, show "Inherit parent" reset option for sub-outcomes */
  isSubOverride?: boolean;
  parentRule?: FlowCallLogRule | null;
}

export function CallLogRuleEditor({
  rule,
  onChange,
  isSubOverride = false,
  parentRule,
}: CallLogRuleEditorProps) {
  const isEnabled = Boolean(rule?.enabled);
  const effective: FlowCallLogRule = rule || DEFAULT_NEW_RULE;

  const toggleDirection = (dir: CallLogDirectionOption) => {
    const cur = effective.allowed_directions || [];
    const next = cur.includes(dir)
      ? cur.filter((d) => d !== dir)
      : [...cur, dir];
    onChange({ ...effective, enabled: true, allowed_directions: next });
  };

  const handleToggleEnable = () => {
    if (isEnabled) {
      onChange(isSubOverride ? null : { ...effective, enabled: false });
    } else {
      onChange({ ...effective, enabled: true });
    }
  };

  const parentSummary = formatCallLogRuleSummary(parentRule);

  return (
    <div className="space-y-2.5">
      {/* Header + Toggle */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          {isEnabled ? (
            <ShieldAlert className="w-3.5 h-3.5 text-amber-500 shrink-0" />
          ) : (
            <ShieldCheck className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
          )}
          <div className="min-w-0">
            <div className="text-[11px] font-semibold text-foreground leading-none">
              Call-Log Eligibility Gate
            </div>
            <div className="text-[10px] text-muted-foreground truncate mt-0.5">
              {isEnabled
                ? formatCallLogRuleSummary(effective)
                : isSubOverride
                ? parentSummary
                  ? `Inheriting: ${parentSummary}`
                  : "Inheriting parent (no restriction)"
                : "No restriction — always allowed"}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {isSubOverride && rule && (
            <button
              type="button"
              onClick={() => onChange(null)}
              className="p-1 rounded hover:bg-muted text-muted-foreground hover:text-foreground cursor-pointer"
              title="Reset to inherit parent rule"
            >
              <RotateCcw className="w-3 h-3" />
            </button>
          )}
          <button
            type="button"
            onClick={handleToggleEnable}
            className={cn(
              "w-9 h-5 rounded-full p-0.5 transition-colors flex items-center cursor-pointer",
              isEnabled
                ? "bg-amber-500 justify-end"
                : "bg-muted justify-start"
            )}
            aria-label="Toggle call-log eligibility gate"
          >
            <span className="w-4 h-4 rounded-full bg-white shadow-xs" />
          </button>
        </div>
      </div>

      {isEnabled && (
        <div className="rounded-xl border border-border/80 bg-background p-2.5 space-y-2.5">
          {/* 1-Click Presets */}
          <div className="flex flex-wrap gap-1">
            {CALL_LOG_RULE_PRESETS.map((preset) => (
              <button
                key={preset.key}
                type="button"
                onClick={() => onChange({ ...preset.rule })}
                className="px-2 py-0.5 rounded-md text-[10px] font-medium border border-border bg-muted/30 hover:bg-primary/10 hover:border-primary/40 hover:text-primary text-muted-foreground transition-colors cursor-pointer"
              >
                {preset.label}
              </button>
            ))}
          </div>

          {/* Allowed Call Types */}
          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <label className="text-[10px] font-semibold text-muted-foreground">
                Allowed Call Types
              </label>
              <span className="text-[9px] text-muted-foreground">
                {(effective.allowed_directions?.length || 0) === 0
                  ? "Any type"
                  : `${effective.allowed_directions.length} selected`}
              </span>
            </div>
            <div className="grid grid-cols-4 gap-1">
              {CALL_LOG_DIRECTION_OPTIONS.map((opt) => {
                const active = (effective.allowed_directions || []).includes(
                  opt.value
                );
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => toggleDirection(opt.value)}
                    className={cn(
                      "py-1 rounded-md text-[10px] font-semibold border cursor-pointer transition-colors",
                      active
                        ? "bg-primary text-primary-foreground border-primary"
                        : "bg-card text-muted-foreground border-border hover:text-foreground"
                    )}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Duration Condition */}
          <div className="grid grid-cols-12 gap-1.5 items-end">
            <div className="col-span-5 space-y-1">
              <label className="text-[10px] font-semibold text-muted-foreground">
                Duration
              </label>
              <select
                value={effective.duration_op}
                onChange={(e) =>
                  onChange({
                    ...effective,
                    duration_op: e.target.value as CallLogDurationOp,
                  })
                }
                className="w-full h-7 rounded-md border border-border bg-card px-1.5 text-[11px]"
              >
                {CALL_LOG_DURATION_OP_OPTIONS.map((op) => (
                  <option key={op.value} value={op.value}>
                    {op.label}
                  </option>
                ))}
              </select>
            </div>

            {(effective.duration_op === "gt" ||
              effective.duration_op === "gte" ||
              effective.duration_op === "between") && (
              <div
                className={cn(
                  "space-y-1",
                  effective.duration_op === "between" ? "col-span-3" : "col-span-7"
                )}
              >
                <label className="text-[10px] font-semibold text-muted-foreground">
                  {effective.duration_op === "between" ? "Min (s)" : "Seconds"}
                </label>
                <Input
                  type="number"
                  min={0}
                  value={effective.duration_min_sec}
                  onChange={(e) =>
                    onChange({
                      ...effective,
                      duration_min_sec: Math.max(0, Number(e.target.value) || 0),
                    })
                  }
                  className="h-7 text-[11px] font-mono bg-card"
                />
              </div>
            )}

            {(effective.duration_op === "lt" ||
              effective.duration_op === "lte" ||
              effective.duration_op === "between") && (
              <div
                className={cn(
                  "space-y-1",
                  effective.duration_op === "between" ? "col-span-4" : "col-span-7"
                )}
              >
                <label className="text-[10px] font-semibold text-muted-foreground">
                  {effective.duration_op === "between" ? "Max (s)" : "Seconds"}
                </label>
                <Input
                  type="number"
                  min={0}
                  value={effective.duration_max_sec}
                  onChange={(e) =>
                    onChange({
                      ...effective,
                      duration_max_sec: Math.max(0, Number(e.target.value) || 0),
                    })
                  }
                  className="h-7 text-[11px] font-mono bg-card"
                />
              </div>
            )}
          </div>

          {/* Optional Ring Time */}
          <div className="grid grid-cols-2 gap-1.5">
            <div className="space-y-1">
              <label className="text-[10px] font-semibold text-muted-foreground">
                Min Ring (s, opt)
              </label>
              <Input
                type="number"
                min={0}
                value={effective.ring_min_sec ?? ""}
                placeholder="Any"
                onChange={(e) =>
                  onChange({
                    ...effective,
                    ring_min_sec:
                      e.target.value === ""
                        ? null
                        : Math.max(0, Number(e.target.value) || 0),
                  })
                }
                className="h-7 text-[11px] font-mono bg-card"
              />
            </div>
            <div className="space-y-1">
              <label className="text-[10px] font-semibold text-muted-foreground">
                Max Ring (s, opt)
              </label>
              <Input
                type="number"
                min={0}
                value={effective.ring_max_sec ?? ""}
                placeholder="Any"
                onChange={(e) =>
                  onChange({
                    ...effective,
                    ring_max_sec:
                      e.target.value === ""
                        ? null
                        : Math.max(0, Number(e.target.value) || 0),
                  })
                }
                className="h-7 text-[11px] font-mono bg-card"
              />
            </div>
          </div>

          {/* Enforcement Mode */}
          <div className="space-y-1">
            <label className="text-[10px] font-semibold text-muted-foreground">
              When call log doesn&apos;t match
            </label>
            <div className="grid grid-cols-2 gap-1">
              <button
                type="button"
                onClick={() => onChange({ ...effective, enforcement: "block" })}
                className={cn(
                  "py-1 rounded-md text-[10px] font-semibold border cursor-pointer transition-colors",
                  effective.enforcement === "block"
                    ? "bg-rose-600 text-white border-rose-600"
                    : "bg-card text-muted-foreground border-border"
                )}
              >
                Hard Block
              </button>
              <button
                type="button"
                onClick={() => onChange({ ...effective, enforcement: "warn" })}
                className={cn(
                  "py-1 rounded-md text-[10px] font-semibold border cursor-pointer transition-colors",
                  effective.enforcement === "warn"
                    ? "bg-amber-500 text-white border-amber-500"
                    : "bg-card text-muted-foreground border-border"
                )}
              >
                Soft Warn
              </button>
            </div>
          </div>

          {/* Behavior Flags */}
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { key: "require_call_log", label: "Require Call Log" },
                {
                  key: "allow_non_callsync_sources",
                  label: "Allow WA / Other Phone",
                },
                {
                  key: "allow_supervisor_override",
                  label: "Admin / TL Override",
                },
              ] as const
            ).map((flag) => {
              const checked = Boolean(effective[flag.key]);
              return (
                <button
                  key={flag.key}
                  type="button"
                  onClick={() =>
                    onChange({ ...effective, [flag.key]: !checked })
                  }
                  className={cn(
                    "px-2 py-0.5 rounded-full text-[10px] font-medium border cursor-pointer transition-colors",
                    checked
                      ? "bg-foreground text-background border-foreground"
                      : "bg-card text-muted-foreground border-border"
                  )}
                >
                  {flag.label}
                </button>
              );
            })}
          </div>

          {/* Optional Custom Message */}
          <Input
            value={effective.custom_message || ""}
            onChange={(e) =>
              onChange({ ...effective, custom_message: e.target.value })
            }
            placeholder="Custom message when blocked/warned (optional)..."
            className="h-7 text-[11px] bg-card"
          />
        </div>
      )}
    </div>
  );
}
