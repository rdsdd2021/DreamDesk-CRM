"use client";

import React, { useMemo } from "react";
import {
  FunnelStage,
  Disposition,
  DispositionCategory,
  AnalyticsReportData,
  AnalyticsDrilldownType,
} from "@/types/crm";
import { VisualSalesFunnel } from "@/components/crm/VisualSalesFunnel";
import { InfoTip } from "@/components/ui/InfoTip";
import { formatDuration } from "@/lib/utils/formatters";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ArrowRight, X } from "lucide-react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  Cell,
  PieChart,
  Pie,
  Legend,
  CartesianGrid,
} from "recharts";
import {
  STREAM_COLORS,
  RECHARTS_TOOLTIP_STYLE,
  RECHARTS_TOOLTIP_LABEL_STYLE,
  RECHARTS_TOOLTIP_ITEM_STYLE,
  RECHARTS_BAR_CURSOR,
  RECHARTS_TICK,
  TABLE_GRID_CLASSES,
  legendFormatter,
  truncateLabel,
  DEFAULT_CARD_ORDER,
  BreakdownChartType,
  BreakdownSplitSeries,
  BreakdownDatum,
  BreakdownReportMeta,
  ExtraBreakdownChart,
  AnalyticsLayoutPrefs,
  BreakdownOption,
} from "./analyticsShared";

interface BreakdownChartCardProps {
  title: string;
  description?: string;
  data: BreakdownDatum[];
  field: string;
  split: string;
  chartType: BreakdownChartType;
  splitSeries?: BreakdownSplitSeries[];
  groupOptions: BreakdownOption[];
  splitOptions: BreakdownOption[];
  loading?: boolean;
  className?: string;
  onFieldChange: (field: string) => void;
  onSplitChange: (split: string) => void;
  onChartTypeChange: (chartType: BreakdownChartType) => void;
  onRemove?: () => void;
}

function BreakdownChartCard({
  title,
  description,
  data,
  field,
  split,
  chartType,
  splitSeries = [],
  groupOptions,
  splitOptions,
  loading = false,
  className = "",
  onFieldChange,
  onSplitChange,
  onChartTypeChange,
  onRemove,
}: BreakdownChartCardProps) {
  const canStack = split !== "none" && splitSeries.length > 0;
  const effectiveChartType: BreakdownChartType =
    chartType === "stacked" && !canStack ? "hbar" : chartType;

  const stackedRows = useMemo(() => {
    if (effectiveChartType !== "stacked") return [];
    return data.map((d) => {
      const row: Record<string, any> = {
        name: d.name,
        fullName: d.fullName,
        count: d.count,
      };
      splitSeries.forEach((s, idx) => {
        row[`s_${idx}`] = d.stackedCounts?.[s.key] ?? 0;
      });
      return row;
    });
  }, [data, effectiveChartType, splitSeries]);

  return (
    <Card size="sm" className={`bento-card ${className}`}>
      <CardHeader className="pb-2">
        <div className="flex flex-col xl:flex-row xl:items-start justify-between gap-2">
          <div className="min-w-0">
            <CardTitle className="text-sm font-semibold text-foreground flex items-center gap-2">
              <span className="truncate">{title}</span>
              {loading && (
                <span className="w-3 h-3 border-2 border-muted-foreground/30 border-t-foreground rounded-full animate-spin shrink-0" />
              )}
            </CardTitle>
            {description && <CardDescription className="text-xs truncate">{description}</CardDescription>}
          </div>

          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            <select
              value={field}
              onChange={(e) => onFieldChange(e.target.value)}
              aria-label="Group breakdown by"
              className="h-7 rounded-md border border-border bg-background px-2 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-ring cursor-pointer max-w-[130px]"
            >
              {groupOptions.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>

            <select
              value={split}
              onChange={(e) => onSplitChange(e.target.value)}
              aria-label="Split breakdown by"
              className="h-7 rounded-md border border-border bg-background px-2 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-ring cursor-pointer max-w-[135px]"
            >
              {splitOptions
                .filter((opt) => opt.value === "none" || opt.value !== field)
                .map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.value === "none" ? "Split: None" : `× ${opt.label}`}
                  </option>
                ))}
            </select>

            <select
              value={chartType}
              onChange={(e) => onChartTypeChange(e.target.value as BreakdownChartType)}
              aria-label="Chart type"
              className="h-7 rounded-md border border-border bg-background px-2 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-ring cursor-pointer"
            >
              <option value="hbar">Horizontal Bar</option>
              <option value="vbar">Vertical Bar</option>
              <option value="stacked">Stacked Bar</option>
              <option value="donut">Donut</option>
            </select>

            {onRemove && (
              <Button
                type="button"
                size="icon"
                variant="ghost"
                onClick={onRemove}
                title="Remove custom chart"
                className="h-7 w-7 text-muted-foreground hover:text-destructive cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </Button>
            )}
          </div>
        </div>
      </CardHeader>

      <CardContent>
        <div className="h-64">
          {data.length === 0 ? (
            <div className="h-full flex items-center justify-center text-xs text-muted-foreground">
              No breakdown data for the selected filters.
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              {effectiveChartType === "hbar" ? (
                <BarChart data={data} layout="vertical" margin={{ top: 6, right: 16, left: 4, bottom: 6 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                  <XAxis type="number" tick={RECHARTS_TICK} stroke="var(--border)" allowDecimals={false} />
                  <YAxis
                    type="category"
                    dataKey="name"
                    width={155}
                    tick={RECHARTS_TICK}
                    stroke="var(--border)"
                    tickFormatter={(v) => truncateLabel(String(v), 22)}
                  />
                  <Tooltip
                    cursor={RECHARTS_BAR_CURSOR}
                    formatter={(val: any, _: any, item: any) => [
                      `${Number(val).toLocaleString()} ${Number(val) === 1 ? "lead" : "leads"}`,
                      item?.payload?.fullName || item?.payload?.name,
                    ]}
                    contentStyle={RECHARTS_TOOLTIP_STYLE}
                    labelStyle={RECHARTS_TOOLTIP_LABEL_STYLE}
                    itemStyle={RECHARTS_TOOLTIP_ITEM_STYLE}
                  />
                  <Bar
                    dataKey="count"
                    radius={[10, 10, 10, 10]}
                    background={{ fill: "rgba(148,163,184,0.12)", radius: 10 }}
                    animationDuration={450}
                  >
                    {data.map((entry, index) => (
                      <Cell key={`hbar-${index}`} fill={entry.color || STREAM_COLORS[index % STREAM_COLORS.length]} />
                    ))}
                  </Bar>
                </BarChart>
              ) : effectiveChartType === "vbar" ? (
                <BarChart data={data} margin={{ top: 10, right: 10, left: -14, bottom: 10 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                  <XAxis
                    dataKey="name"
                    height={56}
                    tick={RECHARTS_TICK}
                    stroke="var(--border)"
                    angle={-25}
                    textAnchor="end"
                    interval={0}
                    tickFormatter={(v) => truncateLabel(String(v), 16)}
                  />
                  <YAxis tick={RECHARTS_TICK} stroke="var(--border)" allowDecimals={false} />
                  <Tooltip
                    cursor={RECHARTS_BAR_CURSOR}
                    formatter={(val: any, _: any, item: any) => [
                      `${Number(val).toLocaleString()} ${Number(val) === 1 ? "lead" : "leads"}`,
                      item?.payload?.fullName || item?.payload?.name,
                    ]}
                    contentStyle={RECHARTS_TOOLTIP_STYLE}
                    labelStyle={RECHARTS_TOOLTIP_LABEL_STYLE}
                    itemStyle={RECHARTS_TOOLTIP_ITEM_STYLE}
                  />
                  <Bar
                    dataKey="count"
                    radius={[10, 10, 10, 10]}
                    background={{ fill: "rgba(148,163,184,0.12)", radius: 10 }}
                    animationDuration={450}
                  >
                    {data.map((entry, index) => (
                      <Cell key={`vbar-${index}`} fill={entry.color || STREAM_COLORS[index % STREAM_COLORS.length]} />
                    ))}
                  </Bar>
                </BarChart>
              ) : effectiveChartType === "stacked" ? (
                <BarChart data={stackedRows} margin={{ top: 10, right: 10, left: -14, bottom: 6 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                  <XAxis
                    dataKey="name"
                    height={56}
                    tick={RECHARTS_TICK}
                    stroke="var(--border)"
                    angle={-25}
                    textAnchor="end"
                    interval={0}
                    tickFormatter={(v) => truncateLabel(String(v), 16)}
                  />
                  <YAxis tick={RECHARTS_TICK} stroke="var(--border)" allowDecimals={false} />
                  <Tooltip
                    cursor={RECHARTS_BAR_CURSOR}
                    labelFormatter={(_, payload) => payload?.[0]?.payload?.fullName || ""}
                    contentStyle={RECHARTS_TOOLTIP_STYLE}
                    labelStyle={RECHARTS_TOOLTIP_LABEL_STYLE}
                    itemStyle={RECHARTS_TOOLTIP_ITEM_STYLE}
                  />
                  <Legend
                    verticalAlign="bottom"
                    iconType="circle"
                    formatter={legendFormatter}
                    wrapperStyle={{ fontSize: "11px" }}
                  />
                  {splitSeries.map((series, idx) => (
                    <Bar
                      key={series.key}
                      dataKey={`s_${idx}`}
                      name={series.label}
                      stackId="a"
                      fill={series.color || STREAM_COLORS[idx % STREAM_COLORS.length]}
                      animationDuration={450}
                    />
                  ))}
                </BarChart>
              ) : (
                <PieChart>
                  <Pie
                    data={data}
                    cx="50%"
                    cy="46%"
                    innerRadius={56}
                    outerRadius={82}
                    paddingAngle={4}
                    cornerRadius={8}
                    stroke="var(--card)"
                    strokeWidth={2}
                    dataKey="count"
                    nameKey="name"
                    animationDuration={450}
                  >
                    {data.map((entry, index) => (
                      <Cell key={`donut-${index}`} fill={entry.color || STREAM_COLORS[index % STREAM_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip
                    formatter={(val: any, _: any, item: any) => [
                      `${Number(val).toLocaleString()} ${Number(val) === 1 ? "lead" : "leads"}`,
                      item?.payload?.fullName || item?.payload?.name,
                    ]}
                    contentStyle={RECHARTS_TOOLTIP_STYLE}
                    labelStyle={RECHARTS_TOOLTIP_LABEL_STYLE}
                    itemStyle={RECHARTS_TOOLTIP_ITEM_STYLE}
                  />
                  <Legend
                    verticalAlign="bottom"
                    iconType="circle"
                    formatter={legendFormatter}
                    wrapperStyle={{ fontSize: "11px" }}
                  />
                </PieChart>
              )}
            </ResponsiveContainer>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

export interface OverviewFunnelTabProps {
  layoutPrefs: AnalyticsLayoutPrefs;
  setLayoutPrefs: React.Dispatch<React.SetStateAction<AnalyticsLayoutPrefs>>;
  summary: {
    totalLeads: number;
    assignedCount: number;
    unassignedCount: number;
    contactedCount: number;
    interestedCount: number;
    admittedCount: number;
    positiveCount: number;
    conversionRate: string;
    callsLogged: number;
    avgScore: number;
  };
  reportData: AnalyticsReportData | null;
  reportMeta: (AnalyticsReportData & BreakdownReportMeta) | null;
  funnel: FunnelStage[];
  customFunnelCategories: DispositionCategory[];
  customFunnelTotals: { totalLeads: number; unloggedLeads: number };
  dispositions: Disposition[];
  statusData: { name: string; value: number; color: string }[];
  streamData: BreakdownDatum[];
  breakdownGroupOptions: BreakdownOption[];
  breakdownSplitOptions: BreakdownOption[];
  loading: boolean;
  extraChartData: Record<
    string,
    {
      data: BreakdownDatum[];
      fieldLabel?: string;
      splitLabel?: string;
      splitSeries?: BreakdownSplitSeries[];
      loading?: boolean;
    }
  >;
  updateExtraChart: (chartId: string, patch: Partial<ExtraBreakdownChart>) => void;
  removeExtraChart: (chartId: string) => void;
  openDrilldown: (
    drilldownType: AnalyticsDrilldownType,
    opts?: { callerId?: string | null; dispositionId?: string | null; title?: string }
  ) => void;
}

export function OverviewFunnelTab({
  layoutPrefs,
  setLayoutPrefs,
  summary,
  reportData,
  reportMeta,
  funnel,
  customFunnelCategories,
  customFunnelTotals,
  dispositions,
  statusData,
  streamData,
  breakdownGroupOptions,
  breakdownSplitOptions,
  loading,
  extraChartData,
  updateExtraChart,
  removeExtraChart,
  openDrilldown,
}: OverviewFunnelTabProps) {
  return (
    <div key="overview" className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 animate-tab-in">
      {(layoutPrefs.cardOrder.overview || DEFAULT_CARD_ORDER.overview).map((cardId) => {
        if (layoutPrefs.hiddenCards.includes(cardId)) return null;

        if (cardId === "kpi_strip") {
          return (
            <div key="kpi_strip" className="lg:col-span-12 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
              <div className="bento-card px-4 py-3.5 space-y-1">
                <div className="text-xs font-medium text-muted-foreground flex items-center gap-1">
                  <span>Total Leads</span>
                  <InfoTip
                    label="Total Leads"
                    description="Total CRM leads matching your current date, counselor, campaign, and source filters."
                  />
                </div>
                <div className="text-xl font-semibold tracking-tight text-foreground tabular-nums">
                  {summary.totalLeads.toLocaleString()}
                </div>
                <p className="text-[11px] text-muted-foreground truncate tabular-nums">
                  {summary.assignedCount.toLocaleString()} assigned · {summary.unassignedCount.toLocaleString()} pool
                </p>
              </div>

              <div className="bento-card px-4 py-3.5 space-y-1">
                <div className="text-xs font-medium text-muted-foreground flex items-center gap-1">
                  <span>Conversion %</span>
                  <InfoTip
                    label="Conversion Rate"
                    formula="(Won Leads / Total Leads) × 100"
                    description="Percentage of filtered leads that reached a Won / Admitted outcome."
                  />
                </div>
                <div className="text-xl font-semibold tracking-tight text-foreground tabular-nums">
                  {summary.conversionRate}%
                </div>
                <p className="text-[11px] text-muted-foreground truncate tabular-nums">
                  {summary.admittedCount.toLocaleString()} won · {summary.interestedCount.toLocaleString()} interested
                </p>
              </div>

              <div className="bento-card px-4 py-3.5 space-y-1">
                <div className="text-xs font-medium text-muted-foreground flex items-center gap-1">
                  <span>Total Calls</span>
                  <InfoTip
                    label="Total Calls & Dials"
                    formula="Dialled + Inbound + Missed"
                    description="All synced SIM/device call records logged in the selected date window."
                  />
                </div>
                <div className="text-xl font-semibold tracking-tight text-foreground tabular-nums">
                  {(reportData?.callSync?.totalCalls ?? summary.callsLogged).toLocaleString()}
                </div>
                <p className="text-[11px] text-muted-foreground truncate tabular-nums">
                  {reportData?.callSync
                    ? `Dial ${reportData.callSync.totalDialled} · In ${reportData.callSync.totalInbound}`
                    : "In selected window"}
                </p>
              </div>

              <div className="bento-card px-4 py-3.5 space-y-1">
                <div className="text-xs font-medium text-muted-foreground flex items-center gap-1">
                  <span>Unique Connected</span>
                  <InfoTip
                    label="Unique Connected (>=5s)"
                    formula="Distinct phone numbers with >= 5s talk time"
                    description="Unique numbers that stayed connected for at least 5 seconds, excluding short drops and unanswered rings."
                  />
                </div>
                <div className="text-xl font-semibold tracking-tight text-foreground tabular-nums">
                  {(reportData?.callSync?.totalUniqueConnected ?? reportData?.summary.connectedCalls ?? 0).toLocaleString()}
                </div>
                <p className="text-[11px] text-muted-foreground truncate tabular-nums">
                  {reportData?.callSync
                    ? `${reportData.callSync.uniqueConnectRate}% unique connect rate`
                    : "Answered conversations"}
                </p>
              </div>

              <div className="bento-card px-4 py-3.5 space-y-1">
                <div className="text-xs font-medium text-muted-foreground flex items-center gap-1">
                  <span>Talk Duration</span>
                  <InfoTip
                    label="Talk Duration"
                    formula="Sum of connected call seconds"
                    description="Cumulative duration across all synced calls in the selected window, plus average per connected call."
                  />
                </div>
                <div className="text-xl font-semibold tracking-tight text-foreground tabular-nums">
                  {formatDuration(reportData?.callSync?.totalDurationSec ?? 0)}
                </div>
                <p className="text-[11px] text-muted-foreground truncate tabular-nums">
                  {reportData?.callSync
                    ? `Avg ${formatDuration(reportData.callSync.avgConnectedDurationSec)} / conn`
                    : "Synced talk time"}
                </p>
              </div>

              <div className="bento-card px-4 py-3.5 space-y-1">
                <div className="text-xs font-medium text-muted-foreground flex items-center gap-1">
                  <span>Profile Score</span>
                  <InfoTip
                    label="Avg Profile Score"
                    formula="Primary/Academic + Call Outcome - Attempt Penalty"
                    description="Average 0–100 lead priority score combining profile completeness and recent call outcomes."
                  />
                </div>
                <div className="text-xl font-semibold tracking-tight text-foreground tabular-nums">
                  {summary.avgScore} <span className="text-xs font-normal text-muted-foreground">/ 100</span>
                </div>
                <p className="text-[11px] text-muted-foreground truncate">Lead profile quality</p>
              </div>
            </div>
          );
        }

        if (cardId === "sales_funnel") {
          if (!(funnel.length > 0 || customFunnelCategories.length > 0)) return null;
          return (
            <Card key="sales_funnel" size="sm" className="lg:col-span-12 bento-card">
              <CardHeader>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <CardTitle className="text-sm font-semibold text-foreground">Visual Sales Funnel</CardTitle>
                    <CardDescription className="text-xs">
                      Stage-by-stage conversion and lead drop-off driven by your Playbook funnel stages
                    </CardDescription>
                  </div>
                  {funnel.length > 0 && (
                    <Badge variant="outline" className="font-mono tabular-nums text-xs w-fit">
                      {funnel[funnel.length - 1]?.percentage}% Overall Conversion
                    </Badge>
                  )}
                </div>
              </CardHeader>
              <CardContent>
                {customFunnelCategories.length > 0 ? (
                  <VisualSalesFunnel
                    categories={customFunnelCategories}
                    dispositions={dispositions}
                    totalLeads={customFunnelTotals.totalLeads}
                    unloggedLeads={customFunnelTotals.unloggedLeads}
                    embedded
                  />
                ) : (
                  <div className="space-y-2.5 py-1">
                    {funnel.map((stage, idx) => {
                      const barColors = [
                        "bg-[#2f66e8]",
                        "bg-[#4daee8]",
                        "bg-sky-500",
                        "bg-slate-500",
                        "bg-emerald-600",
                      ];
                      const barColor = barColors[idx % barColors.length];
                      const barWidth = stage.count > 0 ? Math.max(4, Math.min(100, stage.percentage)) : 0;

                      return (
                        <div key={stage.stage} className="grid grid-cols-1 sm:grid-cols-12 items-center gap-2 sm:gap-3">
                          <div className="sm:col-span-3 flex items-center justify-between sm:justify-start gap-2">
                            <span className="text-[11px] font-mono font-medium tabular-nums text-muted-foreground">0{idx + 1}</span>
                            <span className="text-xs font-medium text-foreground truncate">{stage.stage}</span>
                          </div>
                          <div className="sm:col-span-7 flex items-center gap-2.5">
                            <div className="flex-1 bg-muted/60 rounded-md h-6 overflow-hidden">
                              {barWidth > 0 && (
                                <div
                                  className={`h-full rounded-md ${barColor} transition-[width] duration-300`}
                                  style={{ width: `${barWidth}%` }}
                                />
                              )}
                            </div>
                            <span className="text-xs font-mono tabular-nums text-foreground w-24 text-right shrink-0">
                              {stage.count.toLocaleString()} ({stage.percentage}%)
                            </span>
                          </div>
                          <div className="sm:col-span-2 text-right">
                            {idx > 0 && stage.drop_off > 0 ? (
                              <span className="inline-block text-[11px] font-mono font-medium tabular-nums text-rose-600 dark:text-rose-400">
                                -{stage.drop_off}% drop
                              </span>
                            ) : (
                              <span className="text-[11px] font-mono tabular-nums text-muted-foreground">
                                {idx === 0 ? "Entry" : "0% drop"}
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </CardContent>
            </Card>
          );
        }

        if (cardId === "funnel_movement") {
          if (
            !reportData?.funnelMovement ||
            (reportData.funnelMovement.byCaller.length === 0 &&
              reportData.funnelMovement.topTransitions.length === 0)
          ) {
            return null;
          }
          return (
            <Card
              key="funnel_movement"
              className={`py-0 gap-0 shadow-none border border-border overflow-hidden ${
                layoutPrefs.cardSpans.funnel_movement === "full" ? "lg:col-span-12" : "lg:col-span-6"
              }`}
            >
              <CardHeader className="p-3 bg-muted/20 border-b border-border">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <CardTitle className="text-sm font-semibold text-foreground">Funnel Movement (by Caller)</CardTitle>
                    <CardDescription className="text-xs">
                      Stage progressions, won/lost moves, and disposition updates in selected window
                    </CardDescription>
                  </div>
                  <Badge variant="outline" className="font-mono tabular-nums text-[11px]">
                    {reportData.funnelMovement.totalMovedLeads} moved · {reportData.funnelMovement.totalTransitions} transitions
                  </Badge>
                </div>
              </CardHeader>
              <CardContent className="p-0">
                <div className="overflow-x-auto">
                  <table className={TABLE_GRID_CLASSES}>
                    <thead className="bg-muted/40 text-muted-foreground text-xs font-medium">
                      <tr>
                        <th className="py-2 px-3 font-medium">Caller</th>
                        <th className="py-2 px-2.5 text-right font-medium">
                          <span className="inline-flex items-center gap-1 justify-end">
                            Moved Leads
                            <InfoTip
                              label="Moved Leads"
                              description="Distinct leads whose funnel stage was updated by this caller in the selected window."
                            />
                          </span>
                        </th>
                        <th className="py-2 px-2.5 text-right font-medium">
                          <span className="inline-flex items-center gap-1 justify-end">
                            Progressed
                            <InfoTip
                              label="Progressed"
                              description="Stage transitions that moved a lead forward to a later funnel stage."
                            />
                          </span>
                        </th>
                        <th className="py-2 px-2.5 text-right font-medium">
                          <span className="inline-flex items-center gap-1 justify-end">
                            Won Moves
                            <InfoTip
                              label="Won Moves"
                              description="Transitions into a Won / Admitted stage recorded by this caller."
                            />
                          </span>
                        </th>
                        <th className="py-2 px-2.5 text-right font-medium">
                          <span className="inline-flex items-center gap-1 justify-end">
                            Lost Moves
                            <InfoTip
                              label="Lost Moves"
                              description="Transitions into a Lost / Closed-Lost stage recorded by this caller."
                            />
                          </span>
                        </th>
                        <th className="py-2 px-3 text-right font-medium">
                          <span className="inline-flex items-center gap-1 justify-end">
                            Disp. Updates
                            <InfoTip
                              label="Disposition Updates"
                              description="Total disposition changes logged by this caller in the selected window."
                            />
                          </span>
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {reportData.funnelMovement.byCaller.map((row) => (
                        <tr key={row.callerId} className="hover:bg-muted/30 transition-colors">
                          <td className="py-1.5 px-3 font-medium">
                            <div className="flex items-center gap-2">
                              <div
                                className="w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-semibold text-white shrink-0"
                                style={{ backgroundColor: row.avatarColor || "#3b82f6" }}
                              >
                                {row.callerName.charAt(0)}
                              </div>
                              <span className="text-foreground whitespace-nowrap">{row.callerName}</span>
                            </div>
                          </td>
                          <td className="py-1.5 px-2.5 text-right font-mono tabular-nums">
                            <button
                              type="button"
                              onClick={() =>
                                openDrilldown("funnel_moves", {
                                  callerId: row.callerId,
                                  title: `${row.callerName} — Moved Leads`,
                                })
                              }
                              className="text-blue-600 dark:text-blue-400 hover:underline font-semibold cursor-pointer"
                            >
                              {row.totalMovedLeads.toLocaleString()}
                            </button>
                          </td>
                          <td className="py-1.5 px-2.5 text-right font-mono tabular-nums text-foreground">
                            {row.progressedCount.toLocaleString()}
                          </td>
                          <td className="py-1.5 px-2.5 text-right font-mono tabular-nums">
                            <button
                              type="button"
                              onClick={() =>
                                openDrilldown("stage_won_moves", {
                                  callerId: row.callerId,
                                  title: `${row.callerName} — Won Moves`,
                                })
                              }
                              className="text-emerald-600 dark:text-emerald-400 hover:underline font-semibold cursor-pointer"
                            >
                              {row.wonMovesCount.toLocaleString()}
                            </button>
                          </td>
                          <td className="py-1.5 px-2.5 text-right font-mono tabular-nums text-rose-600 dark:text-rose-400">
                            {row.lostMovesCount.toLocaleString()}
                          </td>
                          <td className="py-1.5 px-3 text-right font-mono tabular-nums text-muted-foreground">
                            {row.dispositionUpdatesCount.toLocaleString()}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </CardContent>
            </Card>
          );
        }

        if (cardId === "top_transitions") {
          if (
            !reportData?.funnelMovement ||
            (reportData.funnelMovement.byCaller.length === 0 &&
              reportData.funnelMovement.topTransitions.length === 0)
          ) {
            return null;
          }
          return (
            <Card
              key="top_transitions"
              className={`py-0 gap-0 shadow-none border border-border overflow-hidden ${
                layoutPrefs.cardSpans.top_transitions === "full" ? "lg:col-span-12" : "lg:col-span-6"
              }`}
            >
              <CardHeader className="p-3 bg-muted/20 border-b border-border">
                <CardTitle className="text-sm font-semibold text-foreground">Top Stage Transitions</CardTitle>
                <CardDescription className="text-xs">
                  Most frequent stage-to-stage movements and active callers
                </CardDescription>
              </CardHeader>
              <CardContent className="p-0">
                <div className="overflow-x-auto">
                  <table className={TABLE_GRID_CLASSES}>
                    <thead className="bg-muted/40 text-muted-foreground text-xs font-medium">
                      <tr>
                        <th className="py-2 px-3 font-medium">Transition</th>
                        <th className="py-2 px-2.5 font-medium">Callers</th>
                        <th className="py-2 px-3 text-right font-medium">Count</th>
                      </tr>
                    </thead>
                    <tbody>
                      {reportData.funnelMovement.topTransitions.map((tr, idx) => (
                        <tr key={`${tr.fromStage}-${tr.toStage}-${idx}`} className="hover:bg-muted/30 transition-colors">
                          <td className="py-1.5 px-3">
                            <div className="flex items-center gap-1.5 text-xs font-medium text-foreground">
                              <span className="truncate max-w-[110px]">{tr.fromStage}</span>
                              <ArrowRight className="w-3 h-3 text-muted-foreground shrink-0" />
                              <span className="truncate max-w-[110px]">{tr.toStage}</span>
                            </div>
                          </td>
                          <td className="py-1.5 px-2.5">
                            <div className="flex flex-wrap gap-1">
                              {tr.callers.map((c) => (
                                <span
                                  key={c.name}
                                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-muted text-[10px] text-foreground"
                                >
                                  {c.name}
                                  <span className="font-mono text-muted-foreground">({c.count})</span>
                                </span>
                              ))}
                            </div>
                          </td>
                          <td className="py-1.5 px-3 text-right font-mono font-semibold tabular-nums text-foreground">
                            {tr.count.toLocaleString()}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </CardContent>
            </Card>
          );
        }

        if (cardId === "status_distribution") {
          return (
            <Card
              key="status_distribution"
              size="sm"
              className={`bg-card border border-border shadow-none ${
                layoutPrefs.cardSpans.status_distribution === "full" ? "lg:col-span-12" : "lg:col-span-6"
              }`}
            >
              <CardHeader>
                <CardTitle className="text-sm font-semibold text-foreground">Lead Status Distribution</CardTitle>
                <CardDescription className="text-xs">Pipeline stage composition across filtered leads</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="h-64 relative flex items-center justify-center">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={statusData}
                        cx="50%"
                        cy="46%"
                        innerRadius={58}
                        outerRadius={84}
                        paddingAngle={4}
                        cornerRadius={8}
                        stroke="var(--card)"
                        strokeWidth={2}
                        dataKey="value"
                        animationDuration={450}
                      >
                        {statusData.map((entry, index) => (
                          <Cell key={`pres-status-${index}`} fill={entry.color} />
                        ))}
                      </Pie>
                      <Tooltip
                        formatter={(val: any) => [
                          `${Number(val).toLocaleString()} ${Number(val) === 1 ? "lead" : "leads"}`,
                          "Count",
                        ]}
                        contentStyle={RECHARTS_TOOLTIP_STYLE}
                        labelStyle={RECHARTS_TOOLTIP_LABEL_STYLE}
                        itemStyle={RECHARTS_TOOLTIP_ITEM_STYLE}
                      />
                      <Legend
                        verticalAlign="bottom"
                        iconType="circle"
                        formatter={legendFormatter}
                        wrapperStyle={{ fontSize: "11px" }}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                  <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center pb-8">
                    <span className="text-lg font-semibold tracking-tight text-foreground tabular-nums">
                      {summary.totalLeads.toLocaleString()}
                    </span>
                    <span className="text-[11px] font-medium text-muted-foreground">Leads</span>
                  </div>
                </div>
              </CardContent>
            </Card>
          );
        }

        if (cardId === "attribute_breakdown") {
          const activeField =
            layoutPrefs.breakdownField || reportMeta?.breakdownFieldKey || breakdownGroupOptions[0]?.value || "stream";
          const fieldLabel =
            reportMeta?.breakdownFieldLabel ||
            breakdownGroupOptions.find((o) => o.value === activeField)?.label ||
            "Primary Attribute";
          const splitLabel =
            layoutPrefs.breakdownSplit && layoutPrefs.breakdownSplit !== "none"
              ? breakdownSplitOptions.find((o) => o.value === layoutPrefs.breakdownSplit)?.label ||
                layoutPrefs.breakdownSplit
              : null;
          const dynamicTitle = splitLabel ? `${fieldLabel} × ${splitLabel}` : `${fieldLabel} Breakdown`;

          return (
            <BreakdownChartCard
              key="attribute_breakdown"
              title={dynamicTitle}
              description={`Lead distribution grouped by ${fieldLabel}${splitLabel ? ` and split by ${splitLabel}` : ""}`}
              data={streamData}
              field={activeField}
              split={layoutPrefs.breakdownSplit || "none"}
              chartType={layoutPrefs.chartType}
              splitSeries={reportMeta?.breakdownSplitSeries || []}
              groupOptions={breakdownGroupOptions}
              splitOptions={breakdownSplitOptions}
              loading={loading}
              className={layoutPrefs.cardSpans.attribute_breakdown === "full" ? "lg:col-span-12" : "lg:col-span-6"}
              onFieldChange={(nextField) =>
                setLayoutPrefs((prev) => ({
                  ...prev,
                  breakdownField: nextField,
                  breakdownSplit: prev.breakdownSplit === nextField ? "none" : prev.breakdownSplit,
                }))
              }
              onSplitChange={(nextSplit) =>
                setLayoutPrefs((prev) => ({
                  ...prev,
                  breakdownSplit: nextSplit,
                  chartType:
                    nextSplit !== "none" && prev.chartType !== "stacked"
                      ? "stacked"
                      : nextSplit === "none" && prev.chartType === "stacked"
                        ? "hbar"
                        : prev.chartType,
                }))
              }
              onChartTypeChange={(nextType) =>
                setLayoutPrefs((prev) => ({
                  ...prev,
                  chartType: nextType,
                  breakdownSplit:
                    nextType === "stacked" && prev.breakdownSplit === "none"
                      ? "status"
                      : prev.breakdownSplit,
                }))
              }
            />
          );
        }

        if (cardId.startsWith("extra_")) {
          const extraId = cardId.slice("extra_".length);
          const chart = layoutPrefs.extraCharts.find((c) => c.id === extraId);
          if (!chart) return null;
          const fetched = extraChartData[chart.id];
          const fieldLabel =
            fetched?.fieldLabel ||
            breakdownGroupOptions.find((o) => o.value === chart.field)?.label ||
            chart.field;
          const splitLabel =
            chart.split && chart.split !== "none"
              ? breakdownSplitOptions.find((o) => o.value === chart.split)?.label || chart.split
              : null;
          const dynamicTitle = splitLabel ? `${fieldLabel} × ${splitLabel}` : `${fieldLabel} Breakdown`;

          return (
            <BreakdownChartCard
              key={cardId}
              title={dynamicTitle}
              description={`Custom breakdown by ${fieldLabel}${splitLabel ? ` × ${splitLabel}` : ""}`}
              data={fetched?.data || []}
              field={chart.field}
              split={chart.split || "none"}
              chartType={chart.chartType}
              splitSeries={fetched?.splitSeries || []}
              groupOptions={breakdownGroupOptions}
              splitOptions={breakdownSplitOptions}
              loading={Boolean(fetched?.loading)}
              className={layoutPrefs.cardSpans[cardId] === "full" ? "lg:col-span-12" : "lg:col-span-6"}
              onFieldChange={(nextField) =>
                updateExtraChart(chart.id, {
                  field: nextField,
                  split: chart.split === nextField ? "none" : chart.split,
                })
              }
              onSplitChange={(nextSplit) =>
                updateExtraChart(chart.id, {
                  split: nextSplit,
                  chartType:
                    nextSplit !== "none" && chart.chartType !== "stacked"
                      ? "stacked"
                      : nextSplit === "none" && chart.chartType === "stacked"
                        ? "hbar"
                        : chart.chartType,
                })
              }
              onChartTypeChange={(nextType) =>
                updateExtraChart(chart.id, {
                  chartType: nextType,
                  split:
                    nextType === "stacked" && chart.split === "none" ? "status" : chart.split,
                })
              }
              onRemove={() => removeExtraChart(chart.id)}
            />
          );
        }

        return null;
      })}
    </div>
  );
}
