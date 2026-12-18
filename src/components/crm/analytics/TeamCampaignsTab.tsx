"use client";

import React, { useState } from "react";
import { AnalyticsReportData } from "@/types/crm";
import { InfoTip } from "@/components/ui/InfoTip";
import { formatDuration } from "@/lib/utils/formatters";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Users, Target, ArrowRight } from "lucide-react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  Cell,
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
  DEFAULT_CARD_ORDER,
  AnalyticsLayoutPrefs,
} from "./analyticsShared";

export interface TeamCampaignsTabProps {
  layoutPrefs: AnalyticsLayoutPrefs;
  reportData: AnalyticsReportData | null;
  counselorPerfData: {
    name: string;
    fullName: string;
    dialled: number;
    connected: number;
    inbound: number;
    durationSec: number;
    avgConnectedSec: number;
    admissions: number;
    leads: number;
    color: string;
  }[];
  campaignData: {
    name: string;
    fullName: string;
    count: number;
  }[];
  onNavigateToFilter: (facetKey: string, value: string) => void;
}

export function TeamCampaignsTab({
  layoutPrefs,
  reportData,
  counselorPerfData,
  campaignData,
  onNavigateToFilter,
}: TeamCampaignsTabProps) {
  const [counselorChartMode, setCounselorChartMode] = useState<"calls" | "duration">("calls");

  return (
    <div key="team" className="space-y-4 animate-tab-in">
      {(layoutPrefs.cardOrder.team || DEFAULT_CARD_ORDER.team).map((cardId) => {
        if (layoutPrefs.hiddenCards.includes(cardId)) return null;

        if (cardId === "counselor_comparison") {
          if (counselorPerfData.length === 0) return null;
          return (
            <Card key="counselor_comparison" size="sm" className="bg-card border border-border shadow-none">
              <CardHeader>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <CardTitle className="text-sm font-semibold text-foreground">Counselor Performance Comparison</CardTitle>
                    <CardDescription className="text-xs">
                      Team comparison of {counselorChartMode === "calls" ? "dialled vs connected calls" : "total synced talk time"} across counselors
                    </CardDescription>
                  </div>
                  <div className="inline-flex rounded-md border border-border bg-muted/40 p-0.5 self-start sm:self-auto">
                    <button
                      type="button"
                      onClick={() => setCounselorChartMode("calls")}
                      className={`px-2.5 py-1 rounded text-xs font-medium cursor-pointer transition-colors ${
                        counselorChartMode === "calls"
                          ? "bg-card text-foreground border border-border"
                          : "text-muted-foreground hover:text-foreground border border-transparent"
                      }`}
                    >
                      Dialled vs Connected
                    </button>
                    <button
                      type="button"
                      onClick={() => setCounselorChartMode("duration")}
                      className={`px-2.5 py-1 rounded text-xs font-medium cursor-pointer transition-colors ${
                        counselorChartMode === "duration"
                          ? "bg-card text-foreground border border-border"
                          : "text-muted-foreground hover:text-foreground border border-transparent"
                      }`}
                    >
                      Talk Time
                    </button>
                  </div>
                </div>
              </CardHeader>
              <CardContent>
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    {counselorChartMode === "calls" ? (
                      <BarChart data={counselorPerfData} margin={{ top: 10, right: 12, left: -16, bottom: 5 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                        <XAxis dataKey="name" tick={RECHARTS_TICK} stroke="var(--border)" />
                        <YAxis tick={RECHARTS_TICK} stroke="var(--border)" allowDecimals={false} />
                        <Tooltip
                          cursor={RECHARTS_BAR_CURSOR}
                          content={({ active, payload }) => {
                            if (!active || !payload || !payload.length) return null;
                            const d = payload[0]?.payload;
                            return (
                              <div className="bg-popover/95 backdrop-blur-md border border-border p-3 rounded-lg shadow-lg text-xs space-y-1 min-w-[180px]">
                                <div className="font-semibold text-foreground border-b border-border pb-1">{d.fullName}</div>
                                <div className="flex justify-between text-blue-600 dark:text-blue-400">
                                  <span>Dialled:</span>
                                  <span className="font-mono font-semibold tabular-nums">{d.dialled.toLocaleString()}</span>
                                </div>
                                <div className="flex justify-between text-emerald-600 dark:text-emerald-400">
                                  <span>Connected:</span>
                                  <span className="font-mono font-semibold tabular-nums">{d.connected.toLocaleString()}</span>
                                </div>
                                <div className="flex justify-between text-violet-600 dark:text-violet-400">
                                  <span>Talk Time:</span>
                                  <span className="font-mono font-semibold tabular-nums">{formatDuration(d.durationSec)}</span>
                                </div>
                                <div className="flex justify-between text-muted-foreground pt-1 border-t border-border">
                                  <span>Won / Leads:</span>
                                  <span className="font-mono font-semibold tabular-nums text-foreground">{d.admissions} / {d.leads}</span>
                                </div>
                              </div>
                            );
                          }}
                        />
                        <Legend verticalAlign="bottom" iconType="circle" formatter={legendFormatter} wrapperStyle={{ fontSize: "11px" }} />
                        <Bar dataKey="dialled" name="Dialled" fill="#2f66e8" radius={[4, 4, 0, 0]} animationDuration={450} />
                        <Bar dataKey="connected" name="Connected" fill="#10b981" radius={[4, 4, 0, 0]} animationDuration={450} />
                      </BarChart>
                    ) : (
                      <BarChart data={counselorPerfData} margin={{ top: 10, right: 12, left: -8, bottom: 5 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                        <XAxis dataKey="name" tick={RECHARTS_TICK} stroke="var(--border)" />
                        <YAxis tick={RECHARTS_TICK} stroke="var(--border)" tickFormatter={(v) => formatDuration(Number(v))} />
                        <Tooltip
                          cursor={RECHARTS_BAR_CURSOR}
                          formatter={(val: any, _: any, item: any) => [
                            formatDuration(Number(val)),
                            `${item.payload.fullName} Talk Time`,
                          ]}
                          contentStyle={RECHARTS_TOOLTIP_STYLE}
                          labelStyle={RECHARTS_TOOLTIP_LABEL_STYLE}
                          itemStyle={RECHARTS_TOOLTIP_ITEM_STYLE}
                        />
                        <Bar dataKey="durationSec" name="Talk Time" fill="#4daee8" radius={[4, 4, 0, 0]} animationDuration={450} />
                      </BarChart>
                    )}
                  </ResponsiveContainer>
                </div>
              </CardContent>
            </Card>
          );
        }

        if (cardId === "counselor_leaderboard") {
          return (
            <Card key="counselor_leaderboard" className="py-0 gap-0 shadow-none border border-border overflow-hidden">
              <CardHeader className="p-3 bg-muted/20 border-b border-border">
                <CardTitle className="text-sm font-semibold flex items-center gap-2">
                  <Users className="w-4 h-4 text-muted-foreground" />
                  <span>Counselor Velocity &amp; Conversion Leaderboard</span>
                </CardTitle>
                <CardDescription className="text-xs">
                  Active pipeline load, contact rate, won conversions, and average lead score per team member
                </CardDescription>
              </CardHeader>
              <CardContent className="p-0">
                <div className="overflow-x-auto">
                  <table className={TABLE_GRID_CLASSES}>
                    <thead className="bg-muted/40 text-muted-foreground text-xs font-medium">
                      <tr>
                        <th className="py-2 px-3 w-14 text-center font-medium">Rank</th>
                        <th className="py-2 px-3 font-medium">Counselor</th>
                        <th className="py-2 px-3 text-right font-medium">Active Leads</th>
                        <th className="py-2 px-3 text-right font-medium">Total Calls</th>
                        <th className="py-2 px-3 text-right font-medium">Connected</th>
                        <th className="py-2 px-3 text-right font-medium">Unreachable</th>
                        <th className="py-2 px-3 font-medium">
                          <span className="inline-flex items-center gap-1">
                            Contact Rate
                            <InfoTip
                              label="Contact Rate"
                              formula="(Connected Calls / Total Calls) × 100"
                              description="Share of this counselor's calls that resulted in a connected conversation."
                            />
                          </span>
                        </th>
                        <th className="py-2 px-3 text-right font-medium">Won / Converted</th>
                        <th className="py-2 px-3 text-right font-medium">
                          <span className="inline-flex items-center gap-1 justify-end">
                            Conversion %
                            <InfoTip
                              label="Conversion Rate"
                              formula="(Won / Active Leads) × 100"
                              description="Percentage of assigned leads converted to Won / Admitted by this counselor."
                            />
                          </span>
                        </th>
                        <th className="py-2 px-3 text-right font-medium">
                          <span className="inline-flex items-center gap-1 justify-end">
                            Profile Score
                            <InfoTip
                              label="Avg Score"
                              formula="Mean lead score (0–100)"
                              description="Average profile & outcome priority score across this counselor's assigned leads."
                            />
                          </span>
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {(reportData?.counselorBreakdown || []).map((c, idx) => (
                        <tr key={c.counselor_id} className="hover:bg-muted/30 transition-colors">
                          <td className="py-1.5 px-3 text-center font-mono tabular-nums font-medium text-muted-foreground">
                            #{idx + 1}
                          </td>
                          <td className="py-1.5 px-3 font-medium">
                            <div className="flex items-center gap-2">
                              <div
                                className="w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-semibold text-white shrink-0"
                                style={{ backgroundColor: c.avatar_color }}
                              >
                                {c.name.charAt(0)}
                              </div>
                              <div className="min-w-0">
                                <div className="font-medium text-foreground text-xs truncate">{c.name}</div>
                                <div className="text-[10px] text-muted-foreground font-mono truncate">{c.counselor_id}</div>
                              </div>
                            </div>
                          </td>
                          <td className="py-1.5 px-3 text-right font-mono tabular-nums font-medium text-foreground">
                            {c.total_assigned.toLocaleString()}
                          </td>
                          <td className="py-1.5 px-3 text-right font-mono tabular-nums text-foreground">
                            {c.calls_in_period.toLocaleString()}
                          </td>
                          <td className="py-1.5 px-3 text-right font-mono tabular-nums">
                            <span className="inline-flex items-center gap-1.5 text-foreground">
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />
                              <span>{(c.connected_calls || 0).toLocaleString()}</span>
                            </span>
                          </td>
                          <td className="py-1.5 px-3 text-right font-mono tabular-nums">
                            <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                              <span className="w-1.5 h-1.5 rounded-full bg-amber-500 shrink-0" />
                              <span>{(c.unreachable_calls || 0).toLocaleString()}</span>
                            </span>
                          </td>
                          <td className="py-1.5 px-3 w-40">
                            <div className="space-y-1">
                              <div className="flex items-center justify-between text-[11px] font-mono tabular-nums">
                                <span className="font-medium text-foreground">{c.contact_rate}%</span>
                                <span className="text-[10px] text-muted-foreground">contacted</span>
                              </div>
                              <div className="w-full h-1.5 rounded-full bg-muted overflow-hidden">
                                <div
                                  className="h-full rounded-full bg-emerald-500"
                                  style={{ width: `${Math.min(100, Math.max(0, c.contact_rate))}%` }}
                                />
                              </div>
                            </div>
                          </td>
                          <td className="py-1.5 px-3 text-right font-mono tabular-nums">
                            <span className="inline-flex items-center gap-1.5 font-medium text-emerald-600 dark:text-emerald-400">
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />
                              <span>{c.admissions_count} won</span>
                            </span>
                          </td>
                          <td className="py-1.5 px-3 text-right font-mono tabular-nums font-medium text-foreground">
                            {c.conversion_rate}%
                          </td>
                          <td className="py-1.5 px-3 text-right font-mono tabular-nums font-medium text-foreground">
                            {c.avg_score} pts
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

        if (cardId === "campaign_attribution") {
          return (
            <Card key="campaign_attribution" size="sm" className="bg-card border border-border shadow-none">
              <CardHeader>
                <CardTitle className="text-sm font-semibold text-foreground">Campaign Attribution</CardTitle>
                <CardDescription className="text-xs">Leads generated across marketing campaigns</CardDescription>
              </CardHeader>
              <CardContent>
                <div className="h-60">
                  {campaignData.length > 0 ? (
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={campaignData} layout="vertical" margin={{ top: 5, right: 20, left: 30, bottom: 5 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                        <XAxis type="number" tick={RECHARTS_TICK} stroke="var(--border)" allowDecimals={false} />
                        <YAxis type="category" dataKey="name" tick={RECHARTS_TICK} stroke="var(--border)" width={95} />
                        <Tooltip
                          cursor={RECHARTS_BAR_CURSOR}
                          formatter={(val: any, _: any, item: any) => [
                            `${Number(val).toLocaleString()} ${Number(val) === 1 ? "lead" : "leads"}`,
                            item.payload.fullName,
                          ]}
                          contentStyle={RECHARTS_TOOLTIP_STYLE}
                          labelStyle={RECHARTS_TOOLTIP_LABEL_STYLE}
                          itemStyle={RECHARTS_TOOLTIP_ITEM_STYLE}
                        />
                        <Bar dataKey="count" radius={[0, 4, 4, 0]} animationDuration={450}>
                          {campaignData.map((_, index) => (
                            <Cell key={`pres-camp-${index}`} fill={STREAM_COLORS[index % STREAM_COLORS.length]} />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  ) : (
                    <div className="h-full flex items-center justify-center text-xs text-muted-foreground">
                      No campaign attribution data for the selected filters.
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>
          );
        }

        if (cardId === "campaign_roi") {
          return (
            <Card key="campaign_roi" className="py-0 gap-0 shadow-none border border-border overflow-hidden">
              <CardHeader className="p-3 bg-muted/20 border-b border-border">
                <CardTitle className="text-sm font-semibold flex items-center gap-2">
                  <Target className="w-4 h-4 text-muted-foreground" />
                  <span>Campaign ROI &amp; Conversion Breakdown</span>
                </CardTitle>
                <CardDescription className="text-xs">
                  Total leads, contact rate, won conversions, and average lead score per campaign
                </CardDescription>
              </CardHeader>
              <CardContent className="p-0">
                <div className="overflow-x-auto">
                  <table className={TABLE_GRID_CLASSES}>
                    <thead className="bg-muted/40 text-muted-foreground text-xs font-medium">
                      <tr>
                        <th className="py-2 px-3 font-medium">Campaign Name</th>
                        <th className="py-2 px-3 text-right font-medium">Total Leads</th>
                        <th className="py-2 px-3 text-right font-medium">
                          <span className="inline-flex items-center gap-1 justify-end">
                            Contacted Leads
                            <InfoTip
                              label="Contacted Leads"
                              description="Campaign leads that have been reached or logged with a connected call."
                            />
                          </span>
                        </th>
                        <th className="py-2 px-3 text-right font-medium">Won / Converted</th>
                        <th className="py-2 px-3 text-right font-medium">
                          <span className="inline-flex items-center gap-1 justify-end">
                            Conversion Rate
                            <InfoTip
                              label="Conv. Rate"
                              formula="(Won / Total Leads) × 100"
                              description="Percentage of leads from this campaign that reached a Won / Admitted outcome."
                            />
                          </span>
                        </th>
                        <th className="py-2 px-3 text-right font-medium">Quick Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(reportData?.campaignBreakdown || []).map((camp) => (
                        <tr key={camp.id} className="hover:bg-muted/30 transition-colors">
                          <td className="py-1.5 px-3 font-medium">
                            <div className="font-medium text-foreground">{camp.name}</div>
                          </td>
                          <td className="py-1.5 px-3 text-right font-mono tabular-nums font-medium text-foreground">
                            {camp.total.toLocaleString()}
                          </td>
                          <td className="py-1.5 px-3 text-right font-mono tabular-nums text-amber-600 dark:text-amber-400">
                            {camp.contacted.toLocaleString()}
                          </td>
                          <td className="py-1.5 px-3 text-right font-mono tabular-nums">
                            <span className="inline-flex items-center gap-1.5 font-medium text-emerald-600 dark:text-emerald-400">
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />
                              <span>{camp.admitted} won</span>
                            </span>
                          </td>
                          <td className="py-1.5 px-3 text-right font-mono tabular-nums font-medium text-foreground">
                            {camp.conversionRate}%
                          </td>
                          <td className="py-1.5 px-3 text-right">
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => onNavigateToFilter("campaign_id", camp.id)}
                              className="h-7 rounded-md text-xs text-foreground gap-1 cursor-pointer"
                            >
                              <span>Drilldown</span>
                              <ArrowRight className="w-3 h-3" />
                            </Button>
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

        return null;
      })}
    </div>
  );
}
