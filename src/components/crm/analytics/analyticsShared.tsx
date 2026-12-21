"use client";

import React from "react";

export const STATUS_COLORS: Record<string, string> = {
  New: "#3b82f6",
  Contacted: "#f59e0b",
  Interested: "#10b981",
  "Follow-up": "#8b5cf6",
  Admitted: "#6366f1",
  "Not Interested": "#f43f5e",
  Invalid: "#94a3b8",
};

export const STREAM_COLORS = [
  "#525fe1",
  "#7ed889",
  "#f9c88b",
  "#72b6ff",
  "#7c6bf0",
  "#0bbba8",
  "#f26b21",
  "#94a3b8",
];

export const RECHARTS_TOOLTIP_STYLE: React.CSSProperties = {
  backgroundColor: "var(--popover)",
  borderColor: "var(--border)",
  color: "var(--popover-foreground)",
  borderRadius: "14px",
  fontSize: "12px",
  boxShadow: "0 10px 28px -8px rgba(15, 23, 42, 0.16)",
};

export const RECHARTS_TOOLTIP_LABEL_STYLE: React.CSSProperties = {
  color: "var(--popover-foreground)",
  fontWeight: 600,
  marginBottom: 2,
};

export const RECHARTS_TOOLTIP_ITEM_STYLE: React.CSSProperties = {
  color: "var(--popover-foreground)",
};

export const RECHARTS_BAR_CURSOR = { fill: "var(--muted)", opacity: 0.35 };
export const RECHARTS_TICK = { fill: "var(--muted-foreground)", fontSize: 11 };

export const TABLE_GRID_CLASSES =
  "w-full text-xs text-left border-collapse [&_th]:border-b [&_th]:border-r [&_th]:border-border [&_th:last-child]:border-r-0 [&_td]:border-b [&_td]:border-r [&_td]:border-border [&_td:last-child]:border-r-0";

export function legendFormatter(value: string) {
  return <span style={{ color: "var(--muted-foreground)" }}>{value}</span>;
}

export function StatusDotBadge({ status, color }: { status: string; color: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-foreground whitespace-nowrap">
      <span
        className="w-1.5 h-1.5 rounded-full shrink-0"
        style={{ backgroundColor: color }}
      />
      <span className="capitalize">{status}</span>
    </span>
  );
}

export type BreakdownChartType = "hbar" | "vbar" | "stacked" | "donut";

export interface BreakdownSplitSeries {
  key: string;
  label: string;
  color: string;
}

export interface BreakdownDatum {
  name: string;
  fullName: string;
  count: number;
  color: string;
  stackedCounts?: Record<string, number>;
}

export interface BreakdownReportMeta {
  streamBreakdown?: BreakdownDatum[];
  breakdownFieldKey?: string;
  breakdownFieldLabel?: string;
  breakdownSplitKey?: string;
  breakdownSplitSeries?: BreakdownSplitSeries[];
}

export interface ExtraBreakdownChart {
  id: string;
  field: string;
  split: string;
  chartType: BreakdownChartType;
}

export interface AnalyticsLayoutPrefs {
  hiddenCards: string[];
  cardOrder: Record<string, string[]>;
  cardSpans: Record<string, "half" | "full">;
  breakdownField: string;
  breakdownSplit: string;
  chartType: BreakdownChartType;
  extraCharts: ExtraBreakdownChart[];
}

export interface BreakdownOption {
  value: string;
  label: string;
}

export const DEFAULT_CARD_ORDER: Record<"overview" | "calling" | "team", string[]> = {
  overview: [
    "kpi_strip",
    "sales_funnel",
    "funnel_movement",
    "top_transitions",
    "status_distribution",
    "attribute_breakdown",
  ],
  calling: [
    "calling_kpi_strip",
    "audit_matrix",
    "call_sync_trend",
    "calling_velocity",
    "disposition_breakdown",
  ],
  team: [
    "counselor_comparison",
    "counselor_leaderboard",
    "campaign_attribution",
    "campaign_roi",
  ],
};

export const DEFAULT_CARD_SPANS: Record<string, "half" | "full"> = {
  funnel_movement: "half",
  top_transitions: "half",
  status_distribution: "half",
  attribute_breakdown: "half",
};

export const RESIZABLE_CARD_IDS = new Set([
  "funnel_movement",
  "top_transitions",
  "status_distribution",
  "attribute_breakdown",
]);

export const CARD_LABELS: Record<string, string> = {
  kpi_strip: "Executive KPI Strip",
  sales_funnel: "Visual Sales Funnel",
  funnel_movement: "Funnel Movement (by Caller)",
  top_transitions: "Top Stage Transitions",
  status_distribution: "Lead Status Distribution",
  attribute_breakdown: "Primary Attribute Breakdown",
  calling_kpi_strip: "Calling & Audit KPI Strip",
  audit_matrix: "Dialling vs. Call Log Audit Matrix",
  call_sync_trend: "Call Sync Trend",
  calling_velocity: "Daily Calling & Outreach Velocity Trend",
  disposition_breakdown: "Leads Dialled by Disposition",
  counselor_comparison: "Counselor Performance Comparison",
  counselor_leaderboard: "Counselor Velocity & Conversion Leaderboard",
  campaign_attribution: "Campaign Attribution",
  campaign_roi: "Campaign ROI & Conversion Breakdown",
};

export function getDefaultLayoutPrefs(): AnalyticsLayoutPrefs {
  return {
    hiddenCards: [],
    cardOrder: {
      overview: [...DEFAULT_CARD_ORDER.overview],
      calling: [...DEFAULT_CARD_ORDER.calling],
      team: [...DEFAULT_CARD_ORDER.team],
    },
    cardSpans: { ...DEFAULT_CARD_SPANS },
    breakdownField: "",
    breakdownSplit: "none",
    chartType: "hbar",
    extraCharts: [],
  };
}

export function normalizeCardOrder(
  savedOrder: Record<string, string[]> | undefined,
  extraCharts: ExtraBreakdownChart[]
): Record<string, string[]> {
  const extraIds = extraCharts.map((c) => `extra_${c.id}`);
  const result: Record<string, string[]> = {};
  (["overview", "calling", "team"] as const).forEach((tab) => {
    const defaults =
      tab === "overview" ? [...DEFAULT_CARD_ORDER.overview, ...extraIds] : [...DEFAULT_CARD_ORDER[tab]];
    const saved = Array.isArray(savedOrder?.[tab]) ? savedOrder![tab] : [];
    const validSet = new Set(defaults);
    const filtered = saved.filter((id) => validSet.has(id));
    const missing = defaults.filter((id) => !filtered.includes(id));
    result[tab] = [...filtered, ...missing];
  });
  return result;
}

export function truncateLabel(value: string, max = 20): string {
  if (!value) return "";
  return value.length > max ? `${value.slice(0, max - 1)}…` : value;
}
