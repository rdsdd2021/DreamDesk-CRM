"use client";

import React, { useState, useEffect, useCallback, useMemo, useRef } from "react";
import {
  User,
  FacetGroup,
  SchemaMeta,
  CounselorMetric,
  FunnelStage,
  Campaign,
  Disposition,
  DispositionCategory,
  AnalyticsReportData,
  AnalyticsDrilldownType,
} from "@/types/crm";
import { VisualSalesFunnel } from "@/components/crm/VisualSalesFunnel";
import { AnalyticsDrilldownDrawer } from "@/components/crm/AnalyticsDrilldownDrawer";
import { InfoTip } from "@/components/ui/InfoTip";
import { formatDuration } from "@/lib/utils/formatters";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Users,
  TrendingUp,
  UserCheck,
  UserX,
  GraduationCap,
  Sparkles,
  ArrowUpRight,
  PieChart as PieIcon,
  BarChart3,
  Calendar,
  Clock,
  Target,
  PhoneCall,
  Trophy,
  Award,
  ArrowRight,
  CheckCircle2,
  Flame,
  Filter,
  Download,
  RotateCcw,
  SlidersHorizontal,
  FileSpreadsheet,
  Layers,
  ChevronDown,
  X,
  AlertCircle,
  Eye,
  EyeOff,
  PhoneIncoming,
  PhoneOutgoing,
  PhoneMissed,
  Search,
  ChevronLeft,
  ChevronRight,
  ShieldCheck,
  Timer,
  ArrowUp,
  ArrowDown,
  ArrowUpDown,
  Plus,
  Trash2,
  LayoutGrid,
  Columns,
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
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
  AreaChart,
  Area,
  CartesianGrid,
} from "recharts";

interface AnalyticsDashboardProps {
  totalCount: number;
  unassignedCount: number;
  assignedCount: number;
  users: User[];
  facets: FacetGroup[];
  schemaMeta?: SchemaMeta[];
  campaigns?: Campaign[];
  dispositions?: Disposition[];
  initialCategories?: DispositionCategory[];
  statusBreakdown: Record<string, number>;
  onNavigateToFilter: (facetKey: string, value: string) => void;
  currentUser?: User | null;
  onOpenLead?: (leadId: number) => void;
}

const STATUS_COLORS: Record<string, string> = {
  New: "#3b82f6",
  Contacted: "#f59e0b",
  Interested: "#10b981",
  "Follow-up": "#8b5cf6",
  Admitted: "#6366f1",
  "Not Interested": "#f43f5e",
  Invalid: "#94a3b8",
};

const STREAM_COLORS = [
  "#2f66e8",
  "#4daee8",
  "#64748b",
  "#0ea5e9",
  "#3b82f6",
  "#6366f1",
  "#059669",
  "#8b5cf6",
];

const RECHARTS_TOOLTIP_STYLE: React.CSSProperties = {
  backgroundColor: "var(--popover)",
  borderColor: "var(--border)",
  color: "var(--popover-foreground)",
  borderRadius: "8px",
  fontSize: "12px",
  boxShadow: "0 4px 12px rgba(0, 0, 0, 0.18)",
};

const RECHARTS_TOOLTIP_LABEL_STYLE: React.CSSProperties = {
  color: "var(--popover-foreground)",
  fontWeight: 600,
  marginBottom: 2,
};

const RECHARTS_TOOLTIP_ITEM_STYLE: React.CSSProperties = {
  color: "var(--popover-foreground)",
};

const RECHARTS_BAR_CURSOR = { fill: "var(--muted)", opacity: 0.35 };
const RECHARTS_TICK = { fill: "var(--muted-foreground)", fontSize: 11 };

const TABLE_GRID_CLASSES =
  "w-full text-xs text-left border-collapse [&_th]:border-b [&_th]:border-r [&_th]:border-border [&_th:last-child]:border-r-0 [&_td]:border-b [&_td]:border-r [&_td]:border-border [&_td:last-child]:border-r-0";

function legendFormatter(value: string) {
  return <span style={{ color: "var(--muted-foreground)" }}>{value}</span>;
}

function StatusDotBadge({ status, color }: { status: string; color: string }) {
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

const AUDIT_MATRIX_COLUMNS: {
  key: string;
  label: string;
  tipLabel: string;
  formula?: string;
  description: string;
}[] = [
  {
    key: "calls",
    label: "Calls",
    tipLabel: "Calls",
    formula: "Dialled + Inbound + Missed",
    description: "Total synced call log records attributed to this caller.",
  },
  {
    key: "dialled",
    label: "Dialled",
    tipLabel: "Dialled",
    description: "Outbound call attempts initiated from the caller's device.",
  },
  {
    key: "connected",
    label: "Connected ≥5s",
    tipLabel: "Connected (>=5s)",
    formula: "duration_sec >= 5",
    description: "Calls with at least 5 seconds of talk time (excludes short drops and 0s rings).",
  },
  {
    key: "uniqueNumbers",
    label: "Unique Clients",
    tipLabel: "Unique Clients",
    description: "Distinct phone numbers called or received by this caller.",
  },
  {
    key: "uniqueConnected",
    label: "Unique Conn.",
    tipLabel: "Unique Connected",
    formula: "Distinct numbers with >= 5s call",
    description: "Distinct phone numbers that reached at least one connected (>=5s) call.",
  },
  {
    key: "duration",
    label: "Total Duration",
    tipLabel: "Total Duration",
    description: "Cumulative talk time across all synced calls by this caller.",
  },
  {
    key: "avgRing",
    label: "Avg Ring",
    tipLabel: "Average Ring",
    formula: "Mean ring_sec across synced calls",
    description: "Average ring duration in seconds before answer, hangup, or timeout.",
  },
  {
    key: "missed",
    label: "Missed In",
    tipLabel: "Missed Inbound",
    description: "Incoming calls to this caller that were missed or rejected.",
  },
  {
    key: "leadsDialled",
    label: "Leads Dialled",
    tipLabel: "Leads Dialled",
    description: "Distinct CRM leads that this caller attempted to dial.",
  },
  {
    key: "verified",
    label: "Verified OK",
    tipLabel: "Verified OK",
    formula: "CRM disposition matched CallSync within 5m",
    description: "CRM call dispositions backed by a matching synced device call log.",
  },
  {
    key: "dispWithoutLog",
    label: "Disp w/o Log",
    tipLabel: "Disposition without Log",
    description: "CRM dispositions logged without a matching synced call within the 5-minute window.",
  },
  {
    key: "logWithoutDisp",
    label: "Log w/o Disp",
    tipLabel: "Log without Disposition",
    description: "Synced calls on CRM lead numbers that have no disposition recorded yet.",
  },
  {
    key: "mismatch",
    label: "Mismatch",
    tipLabel: "Outcome Mismatch",
    description: "CRM disposition outcome (e.g. Connected) conflicts with the synced call duration (e.g. 0s).",
  },
  {
    key: "unmatched",
    label: "Unmatched",
    tipLabel: "Unmatched Numbers",
    description: "Synced call logs whose phone number does not match any lead in the CRM.",
  },
];

const ALL_AUDIT_MATRIX_COL_KEYS = AUDIT_MATRIX_COLUMNS.map((c) => c.key);
const AUDIT_MATRIX_COLS_STORAGE_KEY = "dreamdesk_audit_matrix_cols";

type BreakdownChartType = "hbar" | "vbar" | "stacked" | "donut";

interface BreakdownSplitSeries {
  key: string;
  label: string;
  color: string;
}

interface BreakdownDatum {
  name: string;
  fullName: string;
  count: number;
  color: string;
  stackedCounts?: Record<string, number>;
}

interface BreakdownReportMeta {
  streamBreakdown?: BreakdownDatum[];
  breakdownFieldKey?: string;
  breakdownFieldLabel?: string;
  breakdownSplitKey?: string;
  breakdownSplitSeries?: BreakdownSplitSeries[];
}

interface ExtraBreakdownChart {
  id: string;
  field: string;
  split: string;
  chartType: BreakdownChartType;
}

interface AnalyticsLayoutPrefs {
  hiddenCards: string[];
  cardOrder: Record<string, string[]>;
  cardSpans: Record<string, "half" | "full">;
  breakdownField: string;
  breakdownSplit: string;
  chartType: BreakdownChartType;
  extraCharts: ExtraBreakdownChart[];
}

const DEFAULT_CARD_ORDER: Record<"overview" | "calling" | "team", string[]> = {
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

const DEFAULT_CARD_SPANS: Record<string, "half" | "full"> = {
  funnel_movement: "half",
  top_transitions: "half",
  status_distribution: "half",
  attribute_breakdown: "half",
};

const RESIZABLE_CARD_IDS = new Set([
  "funnel_movement",
  "top_transitions",
  "status_distribution",
  "attribute_breakdown",
]);

const CARD_LABELS: Record<string, string> = {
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

function getDefaultLayoutPrefs(): AnalyticsLayoutPrefs {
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

function normalizeCardOrder(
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

function truncateLabel(value: string, max = 20): string {
  if (!value) return "";
  return value.length > max ? `${value.slice(0, max - 1)}…` : value;
}

interface BreakdownOption {
  value: string;
  label: string;
}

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
    <Card size="sm" className={`bg-card border border-border shadow-none ${className}`}>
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
                  <Bar dataKey="count" radius={[0, 4, 4, 0]} animationDuration={450}>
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
                  <Bar dataKey="count" radius={[4, 4, 0, 0]} animationDuration={450}>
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
                    innerRadius={52}
                    outerRadius={82}
                    paddingAngle={2}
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

export function AnalyticsDashboard({
  totalCount: initialTotal,
  unassignedCount: initialUnassigned,
  assignedCount: initialAssigned,
  users,
  facets,
  schemaMeta = [],
  campaigns = [],
  dispositions = [],
  initialCategories,
  statusBreakdown: initialStatusBreakdown,
  onNavigateToFilter,
  currentUser,
  onOpenLead,
}: AnalyticsDashboardProps) {
  // Filter States
  const [datePreset, setDatePreset] = useState<string>("all");
  const [dateFrom, setDateFrom] = useState<string>("");
  const [timeFrom, setTimeFrom] = useState<string>("00:00");
  const [dateTo, setDateTo] = useState<string>("");
  const [timeTo, setTimeTo] = useState<string>("23:59");
  const [showCustomDate, setShowCustomDate] = useState<boolean>(false);

  const isRestrictedCaller = Boolean(
    currentUser && !["admin", "team_lead"].includes(currentUser.role)
  );

  const [selectedCounselor, setSelectedCounselor] = useState<string>("all");
  const [selectedCampaign, setSelectedCampaign] = useState<string>("all");
  const [selectedStatus, setSelectedStatus] = useState<string>("all");
  const [selectedStream, setSelectedStream] = useState<string>("all");
  const [selectedDisposition, setSelectedDisposition] = useState<string>("all");
  const [selectedCustomFieldKey, setSelectedCustomFieldKey] = useState<string>("all");
  const [selectedCustomFieldVal, setSelectedCustomFieldVal] = useState<string>("all");
  const [minScore, setMinScore] = useState<number>(0);

  // Active Top-Level Section Tab & Filter Drawer Toggle
  const [activeSectionTab, setActiveSectionTab] = useState<"overview" | "calling" | "team" | "records">("overview");

  useEffect(() => {
    if (isRestrictedCaller && activeSectionTab === "team") {
      setActiveSectionTab("overview");
    }
  }, [isRestrictedCaller, activeSectionTab]);
  const [counselorChartMode, setCounselorChartMode] = useState<"calls" | "duration">("calls");
  const [showMoreFilters, setShowMoreFilters] = useState<boolean>(false);

  // Per-user Dashboard Layout & Breakdown Preferences (persisted in localStorage)
  const layoutStorageKey = `dreamdesk_analytics_layout_${currentUser?.id || "default"}`;
  const [layoutPrefs, setLayoutPrefs] = useState<AnalyticsLayoutPrefs>(() => getDefaultLayoutPrefs());
  const [layoutHydrated, setLayoutHydrated] = useState<boolean>(false);
  const [isCustomizeModalOpen, setIsCustomizeModalOpen] = useState<boolean>(false);
  const [extraChartData, setExtraChartData] = useState<
    Record<
      string,
      {
        data: BreakdownDatum[];
        fieldLabel?: string;
        splitLabel?: string;
        splitSeries?: BreakdownSplitSeries[];
        loading?: boolean;
      }
    >
  >({});

  useEffect(() => {
    setLayoutHydrated(false);
    try {
      const raw = localStorage.getItem(layoutStorageKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object") {
          const extraCharts: ExtraBreakdownChart[] = Array.isArray(parsed.extraCharts)
            ? parsed.extraCharts.slice(0, 3)
            : [];
          setLayoutPrefs({
            hiddenCards: Array.isArray(parsed.hiddenCards) ? parsed.hiddenCards : [],
            cardOrder: normalizeCardOrder(parsed.cardOrder, extraCharts),
            cardSpans: { ...DEFAULT_CARD_SPANS, ...(parsed.cardSpans || {}) },
            breakdownField: typeof parsed.breakdownField === "string" ? parsed.breakdownField : "",
            breakdownSplit: typeof parsed.breakdownSplit === "string" ? parsed.breakdownSplit : "none",
            chartType: ["hbar", "vbar", "stacked", "donut"].includes(parsed.chartType)
              ? parsed.chartType
              : "hbar",
            extraCharts,
          });
        } else {
          setLayoutPrefs(getDefaultLayoutPrefs());
        }
      } else {
        setLayoutPrefs(getDefaultLayoutPrefs());
      }
    } catch {
      setLayoutPrefs(getDefaultLayoutPrefs());
    } finally {
      setLayoutHydrated(true);
    }
  }, [layoutStorageKey]);

  useEffect(() => {
    if (!layoutHydrated) return;
    try {
      localStorage.setItem(layoutStorageKey, JSON.stringify(layoutPrefs));
    } catch {
      // ignore
    }
  }, [layoutPrefs, layoutHydrated, layoutStorageKey]);

  // Drill-Down Drawer State
  const [drilldownState, setDrilldownState] = useState<{
    open: boolean;
    drilldownType: AnalyticsDrilldownType | null;
    callerId?: string | null;
    dispositionId?: string | null;
    title?: string;
  }>({
    open: false,
    drilldownType: null,
  });

  const openDrilldown = useCallback(
    (
      drilldownType: AnalyticsDrilldownType,
      opts?: { callerId?: string | null; dispositionId?: string | null; title?: string }
    ) => {
      setDrilldownState({
        open: true,
        drilldownType,
        callerId: opts?.callerId ?? null,
        dispositionId: opts?.dispositionId ?? null,
        title: opts?.title,
      });
    },
    []
  );

  // Call Sync Trend & Numbers Called Drill-Down States
  const [callSyncTrendMode, setCallSyncTrendMode] = useState<"volume" | "duration">("volume");
  const [numbersSearch, setNumbersSearch] = useState<string>("");
  const [debouncedNumbersSearch, setDebouncedNumbersSearch] = useState<string>("");
  const [numbersDirection, setNumbersDirection] = useState<"all" | "outbound" | "inbound" | "missed">("all");
  const [numbersConnected, setNumbersConnected] = useState<"all" | "connected" | "unconnected">("all");
  const [numbersSort, setNumbersSort] = useState<string>("last_call");
  const [numbersPage, setNumbersPage] = useState<number>(1);
  const NUMBERS_PAGE_SIZE = 25;
  const [auditSortKey, setAuditSortKey] = useState<string | null>(null);
  const [auditSortDir, setAuditSortDir] = useState<"asc" | "desc">("desc");
  const [visibleAuditCols, setVisibleAuditCols] = useState<string[]>(ALL_AUDIT_MATRIX_COL_KEYS);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(AUDIT_MATRIX_COLS_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setVisibleAuditCols(parsed.filter((k) => ALL_AUDIT_MATRIX_COL_KEYS.includes(k)));
        }
      }
    } catch {}
  }, []);

  const toggleAuditCol = useCallback((key: string) => {
    setVisibleAuditCols((prev) => {
      const next = prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key];
      try {
        localStorage.setItem(AUDIT_MATRIX_COLS_STORAGE_KEY, JSON.stringify(next));
      } catch {}
      return next;
    });
  }, []);

  const resetAuditCols = useCallback(() => {
    setVisibleAuditCols(ALL_AUDIT_MATRIX_COL_KEYS);
    try {
      localStorage.removeItem(AUDIT_MATRIX_COLS_STORAGE_KEY);
    } catch {}
  }, []);

  const toggleAuditSort = useCallback(
    (key: string) => {
      if (auditSortKey === key) {
        setAuditSortDir((d) => (d === "desc" ? "asc" : "desc"));
      } else {
        setAuditSortKey(key);
        setAuditSortDir(key === "name" ? "asc" : "desc");
      }
    },
    [auditSortKey]
  );

  // Data fetching state
  const [reportData, setReportData] = useState<AnalyticsReportData | null>(null);
  const [numbersCalledData, setNumbersCalledData] = useState<AnalyticsReportData["numbersCalled"] | null>(null);
  const [numbersLoading, setNumbersLoading] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [lastRefreshedAt, setLastRefreshedAt] = useState<Date>(new Date());
  const [customFunnelCategories, setCustomFunnelCategories] = useState<DispositionCategory[]>(initialCategories || []);
  const [customFunnelTotals, setCustomFunnelTotals] = useState<{ totalLeads: number; unloggedLeads: number }>({
    totalLeads: 0,
    unloggedLeads: 0,
  });

  const reportAbortRef = useRef<AbortController | null>(null);
  const reportInFlightRef = useRef<boolean>(false);
  const numbersAbortRef = useRef<AbortController | null>(null);
  const hasMountedNumbersRef = useRef<boolean>(false);

  useEffect(() => {
    if (initialCategories && initialCategories.length > 0) {
      setCustomFunnelCategories(initialCategories);
      return;
    }
    fetch("/api/dispositions/categories")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.categories) {
          setCustomFunnelCategories(d.categories);
          setCustomFunnelTotals({
            totalLeads: d.totalLeads || 0,
            unloggedLeads: d.unloggedLeads || 0,
          });
        }
      })
      .catch(() => {});
  }, [initialCategories]);

  // Debounce numbers search
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedNumbersSearch(numbersSearch.trim());
      setNumbersPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [numbersSearch]);

  // Keep latest numbers filter values in a ref so fetchReport doesn't re-run on numbers pagination/search
  const numbersParamsRef = useRef({
    debouncedNumbersSearch,
    numbersDirection,
    numbersConnected,
    numbersSort,
    numbersPage,
  });
  numbersParamsRef.current = {
    debouncedNumbersSearch,
    numbersDirection,
    numbersConnected,
    numbersSort,
    numbersPage,
  };

  // Build shared filter query params (decoupled from Numbers Called table state)
  const buildReportParams = useCallback(
    (includeNumbersParams = false) => {
      const params = new URLSearchParams();
      params.set("date_preset", datePreset);

      if (datePreset === "custom") {
        if (dateFrom) params.set("date_from", `${dateFrom} ${timeFrom || "00:00"}:00`);
        if (dateTo) params.set("date_to", `${dateTo} ${timeTo || "23:59"}:59`);
      }

      if (isRestrictedCaller && currentUser?.id) {
        params.set("assigned_to", currentUser.id);
      } else if (selectedCounselor && selectedCounselor !== "all") {
        params.set("assigned_to", selectedCounselor);
      }
      if (selectedCampaign && selectedCampaign !== "all") {
        params.set("campaign_id", selectedCampaign);
      }
      if (selectedStatus && selectedStatus !== "all") {
        params.set("status", selectedStatus);
      }
      if (selectedStream && selectedStream !== "all") {
        params.set("stream", selectedStream);
      }
      if (selectedDisposition && selectedDisposition !== "all") {
        params.set("disposition_id", selectedDisposition);
      }
      if (
        selectedCustomFieldKey &&
        selectedCustomFieldKey !== "all" &&
        selectedCustomFieldVal &&
        selectedCustomFieldVal !== "all"
      ) {
        params.set(`facet_${selectedCustomFieldKey}`, selectedCustomFieldVal);
      }
      if (minScore > 0) {
        params.set("min_score", String(minScore));
      }
      if (layoutPrefs.breakdownField) {
        params.set("breakdown_field", layoutPrefs.breakdownField);
      }
      if (layoutPrefs.breakdownSplit && layoutPrefs.breakdownSplit !== "none") {
        params.set("breakdown_split", layoutPrefs.breakdownSplit);
      }

      const np = numbersParamsRef.current;
      if (np.debouncedNumbersSearch) {
        params.set("numbers_search", np.debouncedNumbersSearch);
      }
      if (np.numbersDirection !== "all") {
        params.set("numbers_direction", np.numbersDirection);
      }
      if (np.numbersConnected !== "all") {
        params.set("numbers_connected", np.numbersConnected);
      }
      if (np.numbersSort) {
        params.set("numbers_sort", np.numbersSort);
      }
      if (includeNumbersParams) {
        params.set("numbers_page", String(np.numbersPage));
        params.set("numbers_page_size", String(NUMBERS_PAGE_SIZE));
      }
      return params;
    },
    [
      datePreset,
      dateFrom,
      timeFrom,
      dateTo,
      timeTo,
      isRestrictedCaller,
      currentUser?.id,
      selectedCounselor,
      selectedCampaign,
      selectedStatus,
      selectedStream,
      selectedDisposition,
      selectedCustomFieldKey,
      selectedCustomFieldVal,
      minScore,
      layoutPrefs.breakdownField,
      layoutPrefs.breakdownSplit,
    ]
  );

  // Fetch report data whenever top-level filters change
  const fetchReport = useCallback(
    async (silent = false) => {
      if (reportAbortRef.current) {
        reportAbortRef.current.abort();
      }
      const controller = new AbortController();
      reportAbortRef.current = controller;
      reportInFlightRef.current = true;

      if (!silent) setLoading(true);
      setError(null);
      try {
        const params = buildReportParams(true);
        const res = await fetch(`/api/analytics/report?${params.toString()}`, {
          signal: controller.signal,
        });
        if (!res.ok) throw new Error("Failed to load filtered analytics report");
        const data: AnalyticsReportData = await res.json();
        setReportData(data);
        setNumbersCalledData(data.numbersCalled ?? null);
        setLastRefreshedAt(new Date());
      } catch (err: any) {
        if (err?.name === "AbortError") return;
        console.error("Report fetch error:", err);
        if (!silent) setError(err?.message || "Error generating report");
      } finally {
        if (reportAbortRef.current === controller) {
          reportInFlightRef.current = false;
          if (!silent) setLoading(false);
        }
      }
    },
    [buildReportParams]
  );

  const buildReportParamsRef = useRef(buildReportParams);
  buildReportParamsRef.current = buildReportParams;

  // Fetch only Numbers Called table when search/filter/sort/page changes
  const fetchNumbersCalled = useCallback(async () => {
    if (numbersAbortRef.current) {
      numbersAbortRef.current.abort();
    }
    const controller = new AbortController();
    numbersAbortRef.current = controller;
    setNumbersLoading(true);
    try {
      const params = buildReportParamsRef.current(true);
      params.set("numbers_only", "1");
      const res = await fetch(`/api/analytics/report?${params.toString()}`, {
        signal: controller.signal,
      });
      if (!res.ok) throw new Error("Failed to load numbers called");
      const data = await res.json();
      if (data?.numbersCalled && typeof data.numbersCalled === "object" && "rows" in data.numbersCalled) {
        setNumbersCalledData(data.numbersCalled);
      } else if (Array.isArray(data?.numbersCalled)) {
        setNumbersCalledData({
          rows: data.numbersCalled,
          total: data.numbersTotal ?? 0,
          page: data.numbersPage ?? numbersParamsRef.current.numbersPage,
          pageSize: data.numbersPageSize ?? NUMBERS_PAGE_SIZE,
        });
      }
    } catch (err: any) {
      if (err?.name === "AbortError") return;
      console.error("Numbers called fetch error:", err);
    } finally {
      if (numbersAbortRef.current === controller) {
        setNumbersLoading(false);
      }
    }
  }, []);

  const handleExportNumbersCSV = () => {
    const params = buildReportParams(false);
    params.set("export", "numbers_csv");
    const url = `/api/analytics/report?${params.toString()}`;
    const anchor = document.createElement("a");
    anchor.setAttribute("href", url);
    anchor.setAttribute("download", `DreamDesk_Numbers_Called_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  };

  useEffect(() => {
    fetchReport(false);
    return () => {
      reportAbortRef.current?.abort();
    };
  }, [fetchReport]);

  useEffect(() => {
    if (!hasMountedNumbersRef.current) {
      hasMountedNumbersRef.current = true;
      return;
    }
    fetchNumbersCalled();
    return () => {
      numbersAbortRef.current?.abort();
    };
  }, [
    debouncedNumbersSearch,
    numbersDirection,
    numbersConnected,
    numbersSort,
    numbersPage,
    fetchNumbersCalled,
  ]);

  // 30-Second Auto-Refresh while Dashboard is active & tab is visible
  useEffect(() => {
    const interval = setInterval(() => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      if (reportInFlightRef.current) return;
      fetchReport(true);
    }, 30000);
    return () => clearInterval(interval);
  }, [fetchReport]);

  const [localFacets, setLocalFacets] = useState<FacetGroup[]>(facets);
  useEffect(() => {
    if (facets.length > 0) {
      setLocalFacets(facets);
      return;
    }
    fetch("/api/leads?page=1&limit=1")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (Array.isArray(d?.facets) && d.facets.length > 0) {
          setLocalFacets(d.facets);
        }
      })
      .catch(() => {});
  }, [facets]);

  // Extract unique academic streams from facets
  const streamOptions = useMemo(() => {
    const streamFacet = localFacets.find((f) => f.key_name === "stream");
    return streamFacet?.options || [];
  }, [localFacets]);

  // Dynamic custom field groups from facets + schemaMeta (excluding dedicated filters)
  const customFieldGroups = useMemo(() => {
    const excluded = new Set([
      "stream",
      "status",
      "assigned_to",
      "campaign_id",
      "disposition_id",
      "calling_recency",
      "call_volume",
    ]);
    const metaLabelMap = new Map<string, string>();
    schemaMeta.forEach((m) => {
      if (m.key_name && m.display_label) {
        metaLabelMap.set(m.key_name, m.display_label);
      }
    });
    return localFacets
      .filter((f) => !excluded.has(f.key_name) && Array.isArray(f.options) && f.options.length > 0)
      .map((f) => ({
        key_name: f.key_name,
        display_label: metaLabelMap.get(f.key_name) || f.display_label || f.key_name,
        options: f.options,
      }));
  }, [localFacets, schemaMeta]);

  const activeCustomFieldGroup = useMemo(
    () => customFieldGroups.find((g) => g.key_name === selectedCustomFieldKey) || null,
    [customFieldGroups, selectedCustomFieldKey]
  );

  // Compute active filters count
  const activeFiltersCount = useMemo(() => {
    let count = 0;
    if (datePreset !== "all") count++;
    if (!isRestrictedCaller && selectedCounselor !== "all") count++;
    if (selectedCampaign !== "all") count++;
    if (selectedStatus !== "all") count++;
    if (selectedStream !== "all") count++;
    if (selectedDisposition !== "all") count++;
    if (selectedCustomFieldKey !== "all" && selectedCustomFieldVal !== "all") count++;
    if (minScore > 0) count++;
    return count;
  }, [
    datePreset,
    isRestrictedCaller,
    selectedCounselor,
    selectedCampaign,
    selectedStatus,
    selectedStream,
    selectedDisposition,
    selectedCustomFieldKey,
    selectedCustomFieldVal,
    minScore,
  ]);

  // Reset all filters
  const handleResetFilters = () => {
    setDatePreset("all");
    setDateFrom("");
    setTimeFrom("00:00");
    setDateTo("");
    setTimeTo("23:59");
    setShowCustomDate(false);
    if (!isRestrictedCaller) {
      setSelectedCounselor("all");
    }
    setSelectedCampaign("all");
    setSelectedStatus("all");
    setSelectedStream("all");
    setSelectedDisposition("all");
    setSelectedCustomFieldKey("all");
    setSelectedCustomFieldVal("all");
    setMinScore(0);
    setNumbersSearch("");
    setDebouncedNumbersSearch("");
    setNumbersDirection("all");
    setNumbersConnected("all");
    setNumbersSort("last_call");
    setNumbersPage(1);
  };

  // CSV Export Function
  const handleExportCSV = () => {
    if (!reportData) return;

    const lines: string[] = [];
    lines.push("DreamDesk CRM - Filtered Pipeline & Performance Report");
    lines.push(`Generated: ${new Date().toLocaleString("en-IN")}`);
    lines.push(`Date Range Preset: ${reportData.filters.date_preset.toUpperCase()}`);
    if (reportData.filters.date_from || reportData.filters.date_to) {
      lines.push(`Date Range: ${reportData.filters.date_from || "Start"} to ${reportData.filters.date_to || "Present"}`);
    }
    lines.push(
      `Counselor Filter: ${isRestrictedCaller ? currentUser?.name || currentUser?.id || "Self" : selectedCounselor}`
    );
    lines.push(`Campaign Filter: ${selectedCampaign}`);
    lines.push(`Status Filter: ${selectedStatus}`);
    lines.push("");

    // Summary Section
    lines.push("=== EXECUTIVE KPI SUMMARY ===");
    lines.push("Metric,Value");
    lines.push(`Total Leads,${reportData.summary.totalLeads}`);
    lines.push(`Active Assigned Leads,${reportData.summary.assignedCount}`);
    lines.push(`Unassigned Pool,${reportData.summary.unassignedCount}`);
    lines.push(`Contacted Leads,${reportData.summary.contactedCount}`);
    lines.push(`Interested Leads,${reportData.summary.interestedCount}`);
    lines.push(`Won / Converted,${reportData.summary.admittedCount}`);
    lines.push(`Positive Conversion Rate,${reportData.summary.conversionRate}%`);
    lines.push(`Calls & Outreach Logged,${reportData.summary.callsLogged}`);
    lines.push(`Average Profile Score,${reportData.summary.avgScore}`);
    lines.push("");

    // Counselor Breakdown
    lines.push("=== COUNSELOR PERFORMANCE & CONVERSION ===");
    lines.push("Counselor Name,Active Leads,Calls in Period,Contact Rate %,Won / Converted,Conversion Rate %,Avg Score");
    reportData.counselorBreakdown.forEach((c) => {
      lines.push(
        `"${c.name}",${c.total_assigned},${c.calls_in_period},${c.contact_rate}%,${c.admissions_count},${c.conversion_rate}%,${c.avg_score}`
      );
    });
    lines.push("");

    // Campaign Breakdown
    lines.push("=== CAMPAIGN ATTRIBUTION & CONVERSION ROI ===");
    lines.push("Campaign Name,Total Leads,Contacted,Won / Converted,Conversion Rate %");
    reportData.campaignBreakdown.forEach((camp) => {
      lines.push(`"${camp.name}",${camp.total},${camp.contacted},${camp.admitted},${camp.conversionRate}%`);
    });
    lines.push("");

    // Daily Calling Velocity Breakdown
    if (callingTrendData.length > 0) {
      lines.push("=== DAILY OUTREACH & CALLING VELOCITY ===");
      lines.push("Date / Time,Total Dials,Connected Calls,Unreachable Attempts,Won / Converted");
      callingTrendData.forEach((t) => {
        lines.push(`"${t.date}",${t.total_calls},${t.connected_calls},${t.unreachable_calls},${t.admitted_count}`);
      });
      lines.push("");
    }

    // Sample Leads
    lines.push("=== SAMPLE MATCHING LEADS ===");
    lines.push("Lead Code,Name,Phone,Status,Details,Attribute,Score,Owner,Campaign,Date Added");
    reportData.sampleLeads.forEach((l) => {
      lines.push(
        `"${l.lead_code}","${l.name}","${l.phone}","${l.status}","${l.school}","${l.stream}",${l.score},"${l.assigned_user_name || "Unassigned"}","${l.campaign_name || "Direct"}",${l.created_at}`
      );
    });

    const blob = new Blob(["\uFEFF" + lines.join("\n")], { type: "text/csv;charset=utf-8;" });
    const blobUrl = URL.createObjectURL(blob);
    const downloadAnchor = document.createElement("a");
    downloadAnchor.setAttribute("href", blobUrl);
    downloadAnchor.setAttribute("download", `DreamDesk_Analytics_Report_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();
    URL.revokeObjectURL(blobUrl);
  };

  // Active dataset fallback (memoized)
  const summary = useMemo(
    () =>
      reportData
        ? reportData.summary
        : {
            totalLeads: initialTotal,
            assignedCount: initialAssigned,
            unassignedCount: initialUnassigned,
            contactedCount: Math.round(initialTotal * 0.45),
            interestedCount: initialStatusBreakdown["Interested"] || 0,
            admittedCount: initialStatusBreakdown["Admitted"] || 0,
            positiveCount: (initialStatusBreakdown["Admitted"] || 0) + (initialStatusBreakdown["Interested"] || 0),
            conversionRate:
              initialTotal > 0
                ? (((initialStatusBreakdown["Admitted"] || 0) / initialTotal) * 100).toFixed(1)
                : "0.0",
            callsLogged: 0,
            avgScore: 82,
          },
    [reportData, initialTotal, initialAssigned, initialUnassigned, initialStatusBreakdown]
  );

  const statusData = useMemo(
    () =>
      reportData
        ? reportData.statusBreakdown
        : Object.entries(initialStatusBreakdown).map(([status, count]) => ({
            name: status,
            value: count,
            color: STATUS_COLORS[status] || "#64748b",
          })),
    [reportData, initialStatusBreakdown]
  );

  const streamData: BreakdownDatum[] = useMemo(
    () =>
      reportData
        ? reportData.streamBreakdown
        : (facets.find((f) => f.key_name === "stream")?.options || []).slice(0, 6).map((opt, i) => ({
            name: opt.value.replace("Science ", "").replace("Commerce ", "Comm. "),
            fullName: opt.value,
            count: opt.count,
            color: STREAM_COLORS[i % STREAM_COLORS.length],
          })),
    [reportData, facets]
  );

  const reportMeta = reportData as (AnalyticsReportData & BreakdownReportMeta) | null;

  const breakdownGroupOptions = useMemo<BreakdownOption[]>(() => {
    const opts: BreakdownOption[] = [];
    const seen = new Set<string>();
    const addOpt = (value: string, label: string) => {
      if (!value || seen.has(value)) return;
      seen.add(value);
      opts.push({ value, label });
    };

    schemaMeta
      .filter((m) => m.is_visible && m.data_type === "string" && !["score", "priority_score"].includes(m.key_name))
      .forEach((m) => addOpt(m.key_name, m.display_label || m.key_name));

    localFacets
      .filter((f) => !["status", "assigned_to", "campaign_id", "disposition_id", "calling_recency", "call_volume"].includes(f.key_name))
      .forEach((f) => addOpt(f.key_name, f.display_label || f.key_name));

    addOpt("stream", "Primary Attribute");
    addOpt("status", "Lead Stage");
    addOpt("campaign", "Campaign");
    addOpt("counselor", "Counselor");
    addOpt("disposition", "Disposition");
    return opts;
  }, [schemaMeta, localFacets]);

  const breakdownSplitOptions = useMemo<BreakdownOption[]>(() => {
    const opts: BreakdownOption[] = [
      { value: "none", label: "None" },
      { value: "status", label: "Lead Stage" },
      { value: "connectivity", label: "Call Connectivity" },
      { value: "disp_category", label: "Disposition Category" },
    ];
    const seen = new Set(opts.map((o) => o.value));
    schemaMeta
      .filter((m) => m.is_visible && m.data_type === "string" && !["score", "priority_score"].includes(m.key_name))
      .forEach((m) => {
        if (!seen.has(m.key_name)) {
          seen.add(m.key_name);
          opts.push({ value: m.key_name, label: m.display_label || m.key_name });
        }
      });
    return opts;
  }, [schemaMeta]);

  useEffect(() => {
    if (layoutPrefs.extraCharts.length === 0) {
      setExtraChartData({});
      return;
    }

    const controller = new AbortController();
    const baseParams = buildReportParams(false);
    baseParams.delete("breakdown_field");
    baseParams.delete("breakdown_split");

    setExtraChartData((prev) => {
      const next = { ...prev };
      layoutPrefs.extraCharts.forEach((c) => {
        next[c.id] = { ...(next[c.id] || { data: [] }), loading: true };
      });
      return next;
    });

    Promise.all(
      layoutPrefs.extraCharts.map(async (chart) => {
        try {
          const p = new URLSearchParams(baseParams.toString());
          p.set("breakdown_only", "1");
          if (chart.field) p.set("breakdown_field", chart.field);
          if (chart.split && chart.split !== "none") p.set("breakdown_split", chart.split);
          const res = await fetch(`/api/analytics/report?${p.toString()}`, {
            signal: controller.signal,
          });
          if (!res.ok) throw new Error("Failed");
          const d: BreakdownReportMeta = await res.json();
          return {
            id: chart.id,
            result: {
              data: d.streamBreakdown || [],
              fieldLabel: d.breakdownFieldLabel,
              splitSeries: d.breakdownSplitSeries || [],
              loading: false,
            },
          };
        } catch (err: any) {
          if (err?.name === "AbortError") return null;
          return {
            id: chart.id,
            result: { data: [], loading: false },
          };
        }
      })
    ).then((items) => {
      if (controller.signal.aborted) return;
      setExtraChartData((prev) => {
        const next: typeof prev = { ...prev };
        items.forEach((item) => {
          if (item) next[item.id] = item.result;
        });
        return next;
      });
    });

    return () => controller.abort();
  }, [layoutPrefs.extraCharts, buildReportParams]);

  const toggleCardVisibility = (cardId: string) => {
    setLayoutPrefs((prev) => {
      const exists = prev.hiddenCards.includes(cardId);
      return {
        ...prev,
        hiddenCards: exists
          ? prev.hiddenCards.filter((id) => id !== cardId)
          : [...prev.hiddenCards, cardId],
      };
    });
  };

  const moveCardInTab = (tab: "overview" | "calling" | "team", cardId: string, dir: -1 | 1) => {
    setLayoutPrefs((prev) => {
      const order = [...(prev.cardOrder[tab] || DEFAULT_CARD_ORDER[tab])];
      const idx = order.indexOf(cardId);
      const targetIdx = idx + dir;
      if (idx === -1 || targetIdx < 0 || targetIdx >= order.length) return prev;
      [order[idx], order[targetIdx]] = [order[targetIdx], order[idx]];
      return {
        ...prev,
        cardOrder: { ...prev.cardOrder, [tab]: order },
      };
    });
  };

  const toggleCardSpan = (cardId: string) => {
    setLayoutPrefs((prev) => ({
      ...prev,
      cardSpans: {
        ...prev.cardSpans,
        [cardId]: prev.cardSpans[cardId] === "full" ? "half" : "full",
      },
    }));
  };

  const addExtraChart = () => {
    setLayoutPrefs((prev) => {
      if (prev.extraCharts.length >= 3) return prev;
      const defaultField =
        breakdownGroupOptions.find((o) => o.value !== (prev.breakdownField || reportMeta?.breakdownFieldKey))?.value ||
        "status";
      const newChart: ExtraBreakdownChart = {
        id: `${Date.now().toString(36)}`,
        field: defaultField,
        split: "none",
        chartType: "hbar",
      };
      const nextExtra = [...prev.extraCharts, newChart];
      const extraCardId = `extra_${newChart.id}`;
      return {
        ...prev,
        extraCharts: nextExtra,
        cardOrder: {
          ...prev.cardOrder,
          overview: [...(prev.cardOrder.overview || DEFAULT_CARD_ORDER.overview), extraCardId],
        },
        cardSpans: { ...prev.cardSpans, [extraCardId]: "half" },
      };
    });
  };

  const removeExtraChart = (chartId: string) => {
    const extraCardId = `extra_${chartId}`;
    setLayoutPrefs((prev) => {
      const nextExtra = prev.extraCharts.filter((c) => c.id !== chartId);
      const nextSpans = { ...prev.cardSpans };
      delete nextSpans[extraCardId];
      return {
        ...prev,
        extraCharts: nextExtra,
        hiddenCards: prev.hiddenCards.filter((id) => id !== extraCardId),
        cardOrder: {
          ...prev.cardOrder,
          overview: (prev.cardOrder.overview || DEFAULT_CARD_ORDER.overview).filter((id) => id !== extraCardId),
        },
        cardSpans: nextSpans,
      };
    });
  };

  const updateExtraChart = (chartId: string, patch: Partial<ExtraBreakdownChart>) => {
    setLayoutPrefs((prev) => ({
      ...prev,
      extraCharts: prev.extraCharts.map((c) => (c.id === chartId ? { ...c, ...patch } : c)),
    }));
  };

  const resetLayoutPrefs = () => {
    setLayoutPrefs(getDefaultLayoutPrefs());
  };

  const campaignData = useMemo(
    () =>
      reportData
        ? reportData.campaignBreakdown.map((c) => ({
            name: c.name.length > 20 ? c.name.slice(0, 18) + "..." : c.name,
            fullName: c.name,
            count: c.total,
          }))
        : [],
    [reportData]
  );

  const dispositionData = reportData ? reportData.dispositionBreakdown : [];
  const funnel = reportData ? reportData.funnel : [];
  const counselorData = useMemo(
    () =>
      reportData
        ? reportData.counselorBreakdown.map((c) => ({
            name: c.name.split(" ")[0],
            fullName: c.name,
            leads: c.total_assigned,
            color: c.avatar_color,
          }))
        : [],
    [reportData]
  );

  const activeNumbersCalled = numbersCalledData ?? reportData?.numbersCalled ?? null;

  const counselorPerfData = useMemo(() => {
    return (reportData?.counselorBreakdown || []).map((c) => ({
      name: c.name.split(" ")[0],
      fullName: c.name,
      dialled: c.totalDialled ?? c.calls_in_period ?? 0,
      connected: c.connectedCalls ?? c.connected_calls ?? 0,
      inbound: c.totalInbound ?? 0,
      durationSec: c.totalDurationSec ?? 0,
      avgConnectedSec: c.avgConnectedDurationSec ?? 0,
      admissions: c.admissions_count ?? 0,
      leads: c.total_assigned ?? 0,
      color: c.avatar_color,
    }));
  }, [reportData?.counselorBreakdown]);

  const callingTrendData = useMemo(() => {
    if (reportData?.dailyCallingTrend && reportData.dailyCallingTrend.length > 0) {
      return reportData.dailyCallingTrend;
    }
    return (reportData?.dailyIntakeTrend || []).map((t) => ({
      date: t.date,
      total_calls: t.calls || t.leads || 0,
      connected_calls: t.connected || 0,
      unreachable_calls: t.unreachable || 0,
      admitted_count: t.admitted || 0,
      time_label: undefined as string | undefined,
    }));
  }, [reportData]);

  const callingStats = useMemo(() => {
    let dials = 0;
    let connected = 0;
    let unreachable = 0;
    callingTrendData.forEach((d) => {
      dials += d.total_calls;
      connected += d.connected_calls;
      unreachable += d.unreachable_calls;
    });
    const rate = dials > 0 ? Math.round((connected / dials) * 100) : 0;
    return { dials, connected, unreachable, rate };
  }, [callingTrendData]);

  const counselorCallTotals = useMemo(() => {
    const rows = reportData?.counselorBreakdown || [];
    let totalCalls = 0;
    let totalDialled = 0;
    let totalInbound = 0;
    let totalMissed = 0;
    let connectedCalls = 0;
    let shortDropCalls = 0;
    let unansweredCalls = 0;
    let uniqueNumbers = 0;
    let uniqueConnected = 0;
    let totalDurationSec = 0;
    let weightedConnDurationSec = 0;
    let verifiedCount = 0;
    let mismatchCount = 0;
    let leadsDialled = 0;
    let dispWithoutLogCount = 0;
    let logWithoutDispCount = 0;

    for (const c of rows) {
      const cTotal = c.totalCalls ?? c.calls_in_period ?? 0;
      const cConn = c.connectedCalls ?? c.connected_calls ?? 0;
      totalCalls += cTotal;
      totalDialled += c.totalDialled ?? 0;
      totalInbound += c.totalInbound ?? 0;
      totalMissed += c.totalMissed ?? 0;
      connectedCalls += cConn;
      shortDropCalls += c.shortDropCalls ?? 0;
      unansweredCalls += c.unansweredCalls ?? 0;
      uniqueNumbers += c.uniqueNumbers ?? 0;
      uniqueConnected += c.uniqueConnected ?? 0;
      totalDurationSec += c.totalDurationSec ?? 0;
      weightedConnDurationSec += (c.avgConnectedDurationSec ?? 0) * cConn;
      verifiedCount += c.verifiedCount ?? 0;
      mismatchCount += c.mismatchCount ?? 0;
      leadsDialled += c.leadsDialled ?? 0;
      dispWithoutLogCount += c.dispWithoutLogCount ?? 0;
      logWithoutDispCount += c.logWithoutDispCount ?? 0;
    }

    const avgConnectedDurationSec = connectedCalls > 0 ? Math.round(weightedConnDurationSec / connectedCalls) : 0;
    const connectPct = totalCalls > 0 ? Math.round((connectedCalls / totalCalls) * 100) : 0;

    return {
      totalCalls,
      totalDialled,
      totalInbound,
      totalMissed,
      connectedCalls,
      shortDropCalls,
      unansweredCalls,
      uniqueNumbers,
      uniqueConnected,
      totalDurationSec,
      avgConnectedDurationSec,
      connectPct,
      verifiedCount,
      mismatchCount,
      leadsDialled,
      dispWithoutLogCount,
      logWithoutDispCount,
    };
  }, [reportData?.counselorBreakdown]);

  const advancedFiltersCount =
    (selectedStatus !== "all" ? 1 : 0) +
    (selectedStream !== "all" ? 1 : 0) +
    (selectedDisposition !== "all" ? 1 : 0) +
    (selectedCustomFieldKey !== "all" && selectedCustomFieldVal !== "all" ? 1 : 0) +
    (minScore > 0 ? 1 : 0);

  return (
    <div className="space-y-3 pb-6">
      {/* Compact Header & Filter Control Center */}
      <div className="bg-card border border-border rounded-lg p-3 space-y-2.5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-2">
          <div className="flex items-center gap-2 flex-wrap">
            <BarChart3 className="w-4 h-4 text-muted-foreground shrink-0" />
            <h1 className="text-[15px] font-semibold tracking-tight text-foreground flex items-center gap-2">
              <span>Executive Analytics &amp; Performance</span>
              {isRestrictedCaller && (
                <Badge variant="secondary" className="text-[10px] font-medium px-2 py-0.5">
                  My Reports
                </Badge>
              )}
              {loading && (
                <span className="w-3.5 h-3.5 border-2 border-muted-foreground/30 border-t-foreground rounded-full animate-spin" />
              )}
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 self-start md:self-auto">
            {activeFiltersCount > 0 && (
              <Button
                size="sm"
                variant="outline"
                onClick={handleResetFilters}
                className="h-7 rounded-md text-xs font-medium gap-1 border-destructive/30 text-destructive hover:bg-destructive/10 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>Reset ({activeFiltersCount})</span>
              </Button>
            )}

            <Button
              size="sm"
              variant="outline"
              onClick={() => fetchReport()}
              disabled={loading}
              className="h-7 rounded-md text-xs font-medium gap-1 border-border hover:bg-accent cursor-pointer"
              title={`Last updated at ${lastRefreshedAt.toLocaleTimeString()}`}
            >
              <RotateCcw className={`w-3 h-3 ${loading ? "animate-spin text-foreground" : ""}`} />
              <span>{loading ? "Refreshing..." : "Refresh"}</span>
            </Button>

            <Button
              size="sm"
              variant="outline"
              onClick={handleExportCSV}
              disabled={loading || !reportData}
              className="h-7 rounded-md text-xs font-medium gap-1 border-border bg-secondary text-foreground hover:bg-accent cursor-pointer"
            >
              <Download className="w-3 h-3" />
              <span>Export CSV</span>
            </Button>

            <Button
              size="sm"
              variant="outline"
              onClick={() => setIsCustomizeModalOpen(true)}
              className="h-7 rounded-md text-xs font-medium gap-1 border-border hover:bg-accent cursor-pointer"
            >
              <LayoutGrid className="w-3 h-3" />
              <span>Customize</span>
            </Button>
          </div>
        </div>

        {/* INTERACTIVE FILTER CONTROL BAR */}
        <div className="pt-2 border-t border-border space-y-2">
          {/* Row 1: Date & Time Quick Presets */}
          <div className="flex flex-wrap items-center gap-1">
            <span className="text-xs font-medium text-muted-foreground mr-1 flex items-center gap-1">
              <Calendar className="w-3 h-3 text-muted-foreground" />
              <span>Time:</span>
            </span>

            {[
              { id: "all", label: "All Time" },
              { id: "today", label: "Today" },
              { id: "yesterday", label: "Yesterday" },
              { id: "7days", label: "Last 7D" },
              { id: "30days", label: "Last 30D" },
              { id: "this_month", label: "This Month" },
              { id: "last_month", label: "Last Month" },
              { id: "custom", label: "Custom" },
            ].map((preset) => (
              <button
                key={preset.id}
                type="button"
                onClick={() => {
                  setDatePreset(preset.id);
                  if (preset.id === "custom") {
                    setShowCustomDate(true);
                  } else {
                    setShowCustomDate(false);
                  }
                }}
                className={`h-7 px-2.5 rounded-md text-xs font-medium transition-colors cursor-pointer border ${
                  datePreset === preset.id
                    ? "bg-accent text-foreground border-foreground/30"
                    : "bg-transparent hover:bg-muted/60 text-muted-foreground hover:text-foreground border-border"
                }`}
              >
                {preset.label}
              </button>
            ))}

            <div className="ml-auto flex items-center gap-1.5 flex-wrap">
              {!isRestrictedCaller && (
                <select
                  value={selectedCounselor}
                  onChange={(e) => setSelectedCounselor(e.target.value)}
                  aria-label="Counselor filter"
                  className="h-7 rounded-md border border-border bg-background px-2 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-ring cursor-pointer"
                >
                  <option value="all">All Counselors</option>
                  <option value="unassigned">Unassigned Only</option>
                  {users.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name}
                    </option>
                  ))}
                </select>
              )}

              <select
                value={selectedCampaign}
                onChange={(e) => setSelectedCampaign(e.target.value)}
                aria-label="Campaign filter"
                className="h-7 rounded-md border border-border bg-background px-2 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-ring cursor-pointer"
              >
                <option value="all">All Campaigns</option>
                {campaigns.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>

              <Button
                type="button"
                size="sm"
                variant={showMoreFilters || advancedFiltersCount > 0 ? "secondary" : "outline"}
                onClick={() => setShowMoreFilters((v) => !v)}
                className="h-7 rounded-md text-xs font-medium gap-1 px-2.5 border-border cursor-pointer"
              >
                <SlidersHorizontal className="w-3 h-3" />
                <span>More Filters</span>
                {advancedFiltersCount > 0 && (
                  <Badge variant="default" className="h-4 px-1 text-[10px] font-mono tabular-nums animate-action-pop">
                    {advancedFiltersCount}
                  </Badge>
                )}
              </Button>
            </div>
          </div>

          {/* Expandable Custom Date & Time Picker */}
          {showCustomDate && (
            <div className="p-2.5 rounded-lg bg-muted/40 border border-primary/30 grid grid-cols-2 sm:grid-cols-4 gap-2 animate-in fade-in slide-in-from-top-1 duration-150">
              <div className="space-y-0.5">
                <label className="text-[10px] font-semibold text-muted-foreground">From Date</label>
                <Input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} className="h-7 text-xs bg-background" />
              </div>
              <div className="space-y-0.5">
                <label className="text-[10px] font-semibold text-muted-foreground">From Time</label>
                <Input type="time" value={timeFrom} onChange={(e) => setTimeFrom(e.target.value)} className="h-7 text-xs bg-background" />
              </div>
              <div className="space-y-0.5">
                <label className="text-[10px] font-semibold text-muted-foreground">To Date</label>
                <Input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} className="h-7 text-xs bg-background" />
              </div>
              <div className="space-y-0.5">
                <label className="text-[10px] font-semibold text-muted-foreground">To Time</label>
                <Input type="time" value={timeTo} onChange={(e) => setTimeTo(e.target.value)} className="h-7 text-xs bg-background" />
              </div>
            </div>
          )}

          {/* Collapsible More Filters (Stage/Status, Primary Attribute, Disposition, Custom Field, Profile Score) */}
          {showMoreFilters && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2 pt-1.5 border-t border-border animate-in fade-in slide-in-from-top-1 duration-150">
              <div className="space-y-0.5">
                <label className="text-xs font-medium text-muted-foreground flex items-center gap-1">
                  <SlidersHorizontal className="w-3 h-3 text-muted-foreground" />
                  <span>Stage / Status</span>
                </label>
                <select
                  value={selectedStatus}
                  onChange={(e) => setSelectedStatus(e.target.value)}
                  className="w-full h-7 rounded-md border border-border bg-background px-2 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-ring cursor-pointer"
                >
                  <option value="all">All Statuses</option>
                  <option value="New">New</option>
                  <option value="Contacted">Contacted</option>
                  <option value="Interested">Interested</option>
                  <option value="Follow-up">Follow-up</option>
                  <option value="Admitted">Won / Converted</option>
                  <option value="Not Interested">Not Interested</option>
                </select>
              </div>

              <div className="space-y-0.5">
                <label className="text-xs font-medium text-muted-foreground flex items-center gap-1">
                  <Layers className="w-3 h-3 text-muted-foreground" />
                  <span>Primary Attribute</span>
                </label>
                <select
                  value={selectedStream}
                  onChange={(e) => setSelectedStream(e.target.value)}
                  className="w-full h-7 rounded-md border border-border bg-background px-2 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-ring cursor-pointer"
                >
                  <option value="all">All Attributes</option>
                  {streamOptions.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label || opt.value} ({opt.count.toLocaleString()})
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-0.5">
                <label className="text-xs font-medium text-muted-foreground flex items-center gap-1">
                  <Filter className="w-3 h-3 text-muted-foreground" />
                  <span>Disposition</span>
                </label>
                <select
                  value={selectedDisposition}
                  onChange={(e) => setSelectedDisposition(e.target.value)}
                  aria-label="Disposition filter"
                  className="w-full h-7 rounded-md border border-border bg-background px-2 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-ring cursor-pointer"
                >
                  <option value="all">All Dispositions</option>
                  {dispositions.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-0.5">
                <label className="text-xs font-medium text-muted-foreground flex items-center gap-1">
                  <Layers className="w-3 h-3 text-muted-foreground" />
                  <span>Custom Field</span>
                </label>
                <div className="flex items-center gap-1">
                  <select
                    value={selectedCustomFieldKey}
                    onChange={(e) => {
                      setSelectedCustomFieldKey(e.target.value);
                      setSelectedCustomFieldVal("all");
                    }}
                    aria-label="Custom field key"
                    className="w-1/2 h-7 rounded-md border border-border bg-background px-2 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-ring cursor-pointer"
                  >
                    <option value="all">All Fields</option>
                    {customFieldGroups.map((g) => (
                      <option key={g.key_name} value={g.key_name}>
                        {g.display_label}
                      </option>
                    ))}
                  </select>
                  <select
                    value={selectedCustomFieldVal}
                    onChange={(e) => setSelectedCustomFieldVal(e.target.value)}
                    disabled={selectedCustomFieldKey === "all" || !activeCustomFieldGroup}
                    aria-label="Custom field value"
                    className="w-1/2 h-7 rounded-md border border-border bg-background px-2 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-ring cursor-pointer disabled:opacity-50"
                  >
                    <option value="all">All Values</option>
                    {(activeCustomFieldGroup?.options || []).map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label || opt.value} ({opt.count.toLocaleString()})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="space-y-0.5">
                <label className="text-xs font-medium text-muted-foreground flex items-center gap-1">
                  <Sparkles className="w-3 h-3 text-muted-foreground" />
                  <span>Profile Score</span>
                </label>
                <select
                  value={minScore}
                  onChange={(e) => setMinScore(parseInt(e.target.value, 10))}
                  className="w-full h-7 rounded-md border border-border bg-background px-2 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-ring cursor-pointer"
                >
                  <option value="0">All Profile Scores</option>
                  <option value="80">Score 80+ (High Intent)</option>
                  <option value="60">Score 60+ (Qualified)</option>
                  <option value="40">Score 40+ (Moderate)</option>
                </select>
              </div>
            </div>
          )}

          {/* Active Filter Chips Bar */}
          {activeFiltersCount > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
              <span className="text-[10px] font-medium text-muted-foreground">Active:</span>

              {datePreset !== "all" && (
                <Badge variant="secondary" className="text-[10px] gap-1 px-2 py-0">
                  <Calendar className="w-2.5 h-2.5 text-primary" />
                  <span>
                    {datePreset === "custom"
                      ? `${dateFrom || "Start"} → ${dateTo || "Now"}`
                      : datePreset.replace("_", " ").toUpperCase()}
                  </span>
                  <X
                    className="w-2.5 h-2.5 cursor-pointer hover:text-destructive"
                    onClick={() => {
                      setDatePreset("all");
                      setShowCustomDate(false);
                    }}
                  />
                </Badge>
              )}

              {!isRestrictedCaller && selectedCounselor !== "all" && (
                <Badge variant="secondary" className="text-[10px] gap-1 px-2 py-0">
                  <Users className="w-2.5 h-2.5 text-primary" />
                  <span>{users.find((u) => u.id === selectedCounselor)?.name || selectedCounselor}</span>
                  <X className="w-2.5 h-2.5 cursor-pointer hover:text-destructive" onClick={() => setSelectedCounselor("all")} />
                </Badge>
              )}

              {selectedCampaign !== "all" && (
                <Badge variant="secondary" className="text-[10px] gap-1 px-2 py-0">
                  <Target className="w-2.5 h-2.5 text-amber-500" />
                  <span>{campaigns.find((c) => c.id === selectedCampaign)?.name || selectedCampaign}</span>
                  <X className="w-2.5 h-2.5 cursor-pointer hover:text-destructive" onClick={() => setSelectedCampaign("all")} />
                </Badge>
              )}

              {selectedStatus !== "all" && (
                <Badge variant="secondary" className="text-[10px] gap-1 px-2 py-0">
                  <span>Status: {selectedStatus}</span>
                  <X className="w-2.5 h-2.5 cursor-pointer hover:text-destructive" onClick={() => setSelectedStatus("all")} />
                </Badge>
              )}

              {selectedStream !== "all" && (
                <Badge variant="secondary" className="text-[10px] gap-1 px-2 py-0">
                  <span>
                    Attribute:{" "}
                    {streamOptions.find((o) => o.value === selectedStream)?.label ||
                      (selectedStream === "__empty__" ? "Empty / No Value" : selectedStream)}
                  </span>
                  <X className="w-2.5 h-2.5 cursor-pointer hover:text-destructive" onClick={() => setSelectedStream("all")} />
                </Badge>
              )}

              {selectedDisposition !== "all" && (
                <Badge variant="secondary" className="text-[10px] gap-1 px-2 py-0">
                  <span>
                    Disposition: {dispositions.find((d) => d.id === selectedDisposition)?.name || selectedDisposition}
                  </span>
                  <X className="w-2.5 h-2.5 cursor-pointer hover:text-destructive" onClick={() => setSelectedDisposition("all")} />
                </Badge>
              )}

              {selectedCustomFieldKey !== "all" && selectedCustomFieldVal !== "all" && (
                <Badge variant="secondary" className="text-[10px] gap-1 px-2 py-0">
                  <span>
                    {activeCustomFieldGroup?.display_label || selectedCustomFieldKey}:{" "}
                    {activeCustomFieldGroup?.options.find((o) => o.value === selectedCustomFieldVal)?.label ||
                      (selectedCustomFieldVal === "__empty__" ? "Empty / No Value" : selectedCustomFieldVal)}
                  </span>
                  <X
                    className="w-2.5 h-2.5 cursor-pointer hover:text-destructive"
                    onClick={() => {
                      setSelectedCustomFieldVal("all");
                      setSelectedCustomFieldKey("all");
                    }}
                  />
                </Badge>
              )}

              {minScore > 0 && (
                <Badge variant="secondary" className="text-[10px] gap-1 px-2 py-0">
                  <span>Score: {minScore}+</span>
                  <X className="w-2.5 h-2.5 cursor-pointer hover:text-destructive" onClick={() => setMinScore(0)} />
                </Badge>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Actionable Insights Strip */}
      {reportData?.insights && reportData.insights.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-2">
          {reportData.insights.map((insight) => {
            const severityStyles =
              insight.severity === "warning"
                ? "border-amber-500/30 bg-amber-500/5 hover:bg-amber-500/10 text-amber-800 dark:text-amber-300"
                : insight.severity === "success"
                  ? "border-emerald-500/30 bg-emerald-500/5 hover:bg-emerald-500/10 text-emerald-800 dark:text-emerald-300"
                  : "border-blue-500/30 bg-blue-500/5 hover:bg-blue-500/10 text-blue-800 dark:text-blue-300";

            const dotColor =
              insight.severity === "warning"
                ? "bg-amber-500"
                : insight.severity === "success"
                  ? "bg-emerald-500"
                  : "bg-blue-500";

            return (
              <button
                key={insight.id}
                type="button"
                onClick={() =>
                  openDrilldown(insight.drilldownType, {
                    callerId: insight.callerId ?? null,
                    title: insight.title,
                  })
                }
                className={`text-left rounded-lg border px-3 py-2 transition-colors cursor-pointer group ${severityStyles}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${dotColor}`} />
                    <span className="text-xs font-semibold truncate">{insight.title}</span>
                  </div>
                  <ArrowUpRight className="w-3.5 h-3.5 shrink-0 opacity-60 group-hover:opacity-100 transition-opacity" />
                </div>
                <p className="text-[11px] text-muted-foreground mt-0.5 line-clamp-2 leading-snug">
                  {insight.detail}
                </p>
              </button>
            );
          })}
        </div>
      )}

      {/* Section Sub-Tabs (Attio underline tabs) */}
      <div className="flex items-center gap-5 border-b border-border overflow-x-auto">
        {[
          { id: "overview" as const, label: "Overview & Funnel" },
          { id: "calling" as const, label: "Calling & Audit" },
          ...(!isRestrictedCaller ? [{ id: "team" as const, label: "Team & Campaigns" }] : []),
          {
            id: "records" as const,
            label: "Records",
            count: activeNumbersCalled?.total ?? reportData?.sampleLeads?.length,
          },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveSectionTab(tab.id)}
            className={`-mb-px pb-2 pt-1 text-[13px] border-b-2 transition-colors cursor-pointer whitespace-nowrap inline-flex items-center gap-1.5 ${
              activeSectionTab === tab.id
                ? "border-foreground text-foreground font-medium"
                : "border-transparent text-muted-foreground hover:text-foreground font-normal"
            }`}
          >
            <span>{tab.label}</span>
            {typeof tab.count === "number" && (
              <span className="text-[10px] font-mono px-1.5 py-0 rounded-full bg-muted text-muted-foreground tabular-nums">
                {tab.count.toLocaleString()}
              </span>
            )}
          </button>
        ))}
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-destructive/10 border border-destructive/20 text-destructive text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* TAB 1: OVERVIEW & FUNNEL */}
      {activeSectionTab === "overview" && (
        <div key="overview" className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 animate-tab-in">
          {(layoutPrefs.cardOrder.overview || DEFAULT_CARD_ORDER.overview).map((cardId) => {
            if (layoutPrefs.hiddenCards.includes(cardId)) return null;

            if (cardId === "kpi_strip") {
              return (
                <div key="kpi_strip" className="lg:col-span-12 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
            <div className="px-3.5 py-2.5 rounded-lg border border-border bg-card space-y-1">
              <div className="text-xs font-medium text-muted-foreground flex items-center gap-1">
                <span>Total Leads</span>
                <InfoTip
                  label="Total Leads"
                  description="Total CRM leads matching your current date, counselor, campaign, and source filters."
                />
              </div>
              <div className="text-xl font-semibold tracking-tight text-foreground tabular-nums">{summary.totalLeads.toLocaleString()}</div>
              <p className="text-[11px] text-muted-foreground truncate tabular-nums">
                {summary.assignedCount.toLocaleString()} assigned · {summary.unassignedCount.toLocaleString()} pool
              </p>
            </div>

            <div className="px-3.5 py-2.5 rounded-lg border border-border bg-card space-y-1">
              <div className="text-xs font-medium text-muted-foreground flex items-center gap-1">
                <span>Conversion %</span>
                <InfoTip
                  label="Conversion Rate"
                  formula="(Won Leads / Total Leads) × 100"
                  description="Percentage of filtered leads that reached a Won / Admitted outcome."
                />
              </div>
              <div className="text-xl font-semibold tracking-tight text-foreground tabular-nums">{summary.conversionRate}%</div>
              <p className="text-[11px] text-muted-foreground truncate tabular-nums">
                {summary.admittedCount.toLocaleString()} won · {summary.interestedCount.toLocaleString()} interested
              </p>
            </div>

            <div className="px-3.5 py-2.5 rounded-lg border border-border bg-card space-y-1">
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

            <div className="px-3.5 py-2.5 rounded-lg border border-border bg-card space-y-1">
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

            <div className="px-3.5 py-2.5 rounded-lg border border-border bg-card space-y-1">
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

            <div className="px-3.5 py-2.5 rounded-lg border border-border bg-card space-y-1">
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
            <Card key="sales_funnel" size="sm" className="lg:col-span-12 bg-card border border-border shadow-none">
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
                        innerRadius={56}
                        outerRadius={84}
                        paddingAngle={3}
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
                    <span className="text-lg font-semibold tracking-tight text-foreground tabular-nums">{summary.totalLeads.toLocaleString()}</span>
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
      )}

      {/* TAB 2: CALLING & AUDIT */}
      {activeSectionTab === "calling" && (
        <div key="calling" className="space-y-3.5 animate-tab-in">
          {(layoutPrefs.cardOrder.calling || DEFAULT_CARD_ORDER.calling).map((cardId) => {
            if (layoutPrefs.hiddenCards.includes(cardId)) return null;

            if (cardId === "calling_kpi_strip") {
              if (!reportData?.callSync) return null;
              return (
                <div key="calling_kpi_strip" className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2.5">
          <button
            type="button"
            onClick={() => openDrilldown("leads_dialled", { title: "Leads Dialled" })}
            className="group px-3.5 py-2.5 rounded-lg border border-border bg-card hover:bg-muted/30 transition-all duration-150 active:scale-[0.99] text-left space-y-0.5 cursor-pointer"
          >
            <div className="text-xs font-medium text-muted-foreground flex items-center justify-between">
              <span>Leads Dialled</span>
              <ArrowUpRight className="w-3.5 h-3.5 opacity-60 group-hover:opacity-100 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all duration-150" />
            </div>
            <div className="text-xl font-semibold tracking-tight text-foreground tabular-nums">
              {(reportData.callSync.leadsDialled ?? 0).toLocaleString()}
            </div>
            <p className="text-[11px] text-muted-foreground tabular-nums">
              {reportData.callSync.totalUniqueDialled.toLocaleString()} unique numbers
            </p>
          </button>

          <button
            type="button"
            onClick={() => openDrilldown("all_calls", { title: "All Dialled Calls" })}
            className="group px-3.5 py-2.5 rounded-lg border border-border bg-card hover:bg-muted/30 transition-all duration-150 active:scale-[0.99] text-left space-y-0.5 cursor-pointer"
          >
            <div className="text-xs font-medium text-muted-foreground flex items-center justify-between">
              <span>Total Dialled</span>
              <ArrowUpRight className="w-3.5 h-3.5 opacity-60 group-hover:opacity-100 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all duration-150" />
            </div>
            <div className="text-xl font-semibold tracking-tight text-foreground tabular-nums">
              {reportData.callSync.totalDialled.toLocaleString()}
            </div>
            <p className="text-[11px] text-muted-foreground tabular-nums">
              {reportData.callSync.totalCalls.toLocaleString()} total · {reportData.callSync.totalInbound.toLocaleString()} in
            </p>
          </button>

          <button
            type="button"
            onClick={() => openDrilldown("connected_calls", { title: "All Connected Calls (>=5s)" })}
            className="group px-3.5 py-2.5 rounded-lg border border-border bg-card hover:bg-muted/30 transition-all duration-150 active:scale-[0.99] text-left space-y-0.5 cursor-pointer"
          >
            <div className="text-xs font-medium text-muted-foreground flex items-center justify-between">
              <span>Total Connected</span>
              <ArrowUpRight className="w-3.5 h-3.5 opacity-60 group-hover:opacity-100 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all duration-150" />
            </div>
            <div className="text-xl font-semibold tracking-tight text-emerald-600 dark:text-emerald-400 tabular-nums">
              {reportData.callSync.connectedCalls.toLocaleString()}
            </div>
            <p className="text-[11px] text-muted-foreground tabular-nums">
              {reportData.callSync.uniqueConnectRate}% unique · {formatDuration(reportData.callSync.totalDurationSec)}
            </p>
          </button>

          <button
            type="button"
            onClick={() => openDrilldown("missed_inbound", { title: "All Missed Inbound Calls" })}
            className="group px-3.5 py-2.5 rounded-lg border border-border bg-card hover:bg-muted/30 transition-all duration-150 active:scale-[0.99] text-left space-y-0.5 cursor-pointer"
          >
            <div className="text-xs font-medium text-muted-foreground flex items-center justify-between">
              <span>Missed Calls</span>
              <ArrowUpRight className="w-3.5 h-3.5 opacity-60 group-hover:opacity-100 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all duration-150" />
            </div>
            <div className="text-xl font-semibold tracking-tight text-rose-600 dark:text-rose-400 tabular-nums">
              {(reportData.callSync.totalMissed + reportData.callSync.totalRejected).toLocaleString()}
            </div>
            <p className="text-[11px] text-muted-foreground tabular-nums">
              {reportData.callSync.totalMissed.toLocaleString()} missed · {reportData.callSync.totalRejected.toLocaleString()} rej
            </p>
          </button>

          <button
            type="button"
            onClick={() => openDrilldown("log_without_disp", { title: "Unlogged Connected Calls" })}
            className="group px-3.5 py-2.5 rounded-lg border border-border bg-card hover:bg-muted/30 transition-all duration-150 active:scale-[0.99] text-left space-y-0.5 cursor-pointer"
          >
            <div className="text-xs font-medium text-muted-foreground flex items-center justify-between">
              <span>Unlogged Connected</span>
              <ArrowUpRight className="w-3.5 h-3.5 opacity-60 group-hover:opacity-100 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all duration-150" />
            </div>
            <div className="text-xl font-semibold tracking-tight text-amber-600 dark:text-amber-400 tabular-nums">
              {reportData.callSync.unloggedConnectedCount.toLocaleString()}
            </div>
            <p className="text-[11px] text-muted-foreground tabular-nums">
              Connected without disposition
            </p>
          </button>

          <button
            type="button"
            onClick={() => openDrilldown("unmatched_calls", { title: "All Unmatched Call Logs" })}
            className="group px-3.5 py-2.5 rounded-lg border border-border bg-card hover:bg-muted/30 transition-all duration-150 active:scale-[0.99] text-left space-y-0.5 cursor-pointer"
          >
            <div className="text-xs font-medium text-muted-foreground flex items-center justify-between">
              <span>Unmatched Calls</span>
              <ArrowUpRight className="w-3.5 h-3.5 opacity-60 group-hover:opacity-100 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all duration-150" />
            </div>
            <div className="text-xl font-semibold tracking-tight text-amber-600 dark:text-amber-400 tabular-nums">
              {reportData.callSync.unmatchedCallsCount.toLocaleString()}
            </div>
            <p className="text-[11px] text-muted-foreground tabular-nums">
              No matching CRM lead
            </p>
          </button>

          <button
            type="button"
            onClick={() => openDrilldown("disp_without_log", { title: "Unverified Dispositions" })}
            className="group px-3.5 py-2.5 rounded-lg border border-border bg-card hover:bg-muted/30 transition-all duration-150 active:scale-[0.99] text-left space-y-0.5 cursor-pointer"
          >
            <div className="text-xs font-medium text-muted-foreground flex items-center justify-between">
              <span>Unverified Disp.</span>
              <ArrowUpRight className="w-3.5 h-3.5 opacity-60 group-hover:opacity-100 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-all duration-150" />
            </div>
            <div className="text-xl font-semibold tracking-tight text-amber-600 dark:text-amber-400 tabular-nums">
              {reportData.callSync.unverifiedDispositions.toLocaleString()}
            </div>
            <p className="text-[11px] text-muted-foreground tabular-nums">
              {reportData.callSync.verifiedDispositions.toLocaleString()} verified dials
            </p>
          </button>
        </div>
              );
            }

            if (cardId === "audit_matrix") {
              if (!reportData?.callSync) return null;
              return (
          <Card key="audit_matrix" className="py-0 gap-0 shadow-none border border-border overflow-hidden">
            <CardHeader className="p-3 bg-muted/20 border-b border-border">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <CardTitle className="text-sm font-semibold text-foreground">
                    Dialling vs. Call Log Audit Matrix (by Caller)
                  </CardTitle>
                  <CardDescription className="text-xs">
                    Click any metric cell to inspect matching CRM leads or synced call logs in the drill-down drawer
                  </CardDescription>
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  <Badge variant="outline" className="font-mono tabular-nums text-[11px] w-fit">
                    {reportData.callSync.uniqueConnectRate}% unique connect · {reportData.callSync.verifiedDispositions} verified
                  </Badge>
                  <DropdownMenu>
                    <DropdownMenuTrigger className="inline-flex items-center justify-center rounded-md text-xs font-medium h-7 px-2.5 gap-1.5 border border-input bg-background shadow-2xs hover:bg-accent hover:text-accent-foreground cursor-pointer">
                      <Columns className="w-3.5 h-3.5" />
                      <span>Columns</span>
                      {visibleAuditCols.length < ALL_AUDIT_MATRIX_COL_KEYS.length && (
                        <span className="rounded bg-muted px-1 py-0.5 text-[10px] tabular-nums leading-none">
                          {visibleAuditCols.length}/{ALL_AUDIT_MATRIX_COL_KEYS.length}
                        </span>
                      )}
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-56">
                      <DropdownMenuLabel className="text-xs flex items-center justify-between">
                        <span>Customize Table Columns</span>
                        {visibleAuditCols.length < ALL_AUDIT_MATRIX_COL_KEYS.length && (
                          <button
                            type="button"
                            onClick={resetAuditCols}
                            className="text-[11px] font-normal text-primary hover:underline cursor-pointer"
                          >
                            Show All
                          </button>
                        )}
                      </DropdownMenuLabel>
                      <DropdownMenuSeparator />
                      <div className="max-h-64 overflow-y-auto">
                        {AUDIT_MATRIX_COLUMNS.map((col) => (
                          <DropdownMenuCheckboxItem
                            key={col.key}
                            checked={visibleAuditCols.includes(col.key)}
                            onCheckedChange={() => toggleAuditCol(col.key)}
                            className="text-xs"
                          >
                            {col.label}
                          </DropdownMenuCheckboxItem>
                        ))}
                      </div>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              </div>
            </CardHeader>
            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <table className={TABLE_GRID_CLASSES}>
                  <thead className="bg-muted/40 text-muted-foreground text-xs font-medium">
                    <tr>
                      <th className="py-2 px-3 text-left font-medium whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => toggleAuditSort("name")}
                          className="inline-flex items-center gap-1 hover:text-foreground cursor-pointer"
                          title="Sort by Caller"
                        >
                          <span>Caller</span>
                          {auditSortKey === "name" ? (
                            auditSortDir === "asc" ? <ArrowUp className="w-3 h-3 text-foreground" /> : <ArrowDown className="w-3 h-3 text-foreground" />
                          ) : (
                            <ArrowUpDown className="w-3 h-3 opacity-40" />
                          )}
                        </button>
                      </th>
                      {AUDIT_MATRIX_COLUMNS.filter((col) => visibleAuditCols.includes(col.key)).map((col, idx, arr) => {
                        const isSorted = auditSortKey === col.key;
                        const isLast = idx === arr.length - 1;
                        return (
                          <th
                            key={col.key}
                            className={`py-2 ${isLast ? "px-3" : "px-2"} text-right font-medium whitespace-nowrap`}
                          >
                            <span className="inline-flex items-center gap-1 justify-end">
                              <button
                                type="button"
                                onClick={() => toggleAuditSort(col.key)}
                                className="inline-flex items-center gap-1 hover:text-foreground cursor-pointer"
                                title={`Sort by ${col.tipLabel}`}
                              >
                                <span>{col.label}</span>
                                {isSorted ? (
                                  auditSortDir === "asc" ? (
                                    <ArrowUp className="w-3 h-3 text-foreground shrink-0" />
                                  ) : (
                                    <ArrowDown className="w-3 h-3 text-foreground shrink-0" />
                                  )
                                ) : (
                                  <ArrowUpDown className="w-3 h-3 opacity-40 shrink-0" />
                                )}
                              </button>
                              <InfoTip
                                label={col.tipLabel}
                                formula={col.formula}
                                description={col.description}
                              />
                            </span>
                          </th>
                        );
                      })}
                    </tr>
                  </thead>
                  <tbody>
                    {[...(reportData.counselorBreakdown || [])]
                      .sort((a, b) => {
                        if (!auditSortKey) return 0;
                        const mult = auditSortDir === "asc" ? 1 : -1;
                        if (auditSortKey === "name") {
                          return mult * String(a.name || "").localeCompare(String(b.name || ""));
                        }
                        const getVal = (row: typeof a): number => {
                          switch (auditSortKey) {
                            case "calls":
                              return row.totalCalls ?? row.calls_in_period ?? 0;
                            case "dialled":
                              return row.totalDialled ?? 0;
                            case "connected":
                              return row.connectedCalls ?? row.connected_calls ?? 0;
                            case "uniqueNumbers":
                              return row.uniqueNumbers ?? 0;
                            case "uniqueConnected":
                              return row.uniqueConnected ?? 0;
                            case "duration":
                              return row.totalDurationSec ?? 0;
                            case "avgRing":
                              return row.avgRingSec ?? 0;
                            case "missed":
                              return row.totalMissed ?? 0;
                            case "leadsDialled":
                              return row.leadsDialled ?? 0;
                            case "verified":
                              return row.verifiedCount ?? 0;
                            case "dispWithoutLog":
                              return row.dispWithoutLogCount ?? 0;
                            case "logWithoutDisp":
                              return row.logWithoutDispCount ?? 0;
                            case "mismatch":
                              return row.mismatchCount ?? 0;
                            case "unmatched":
                              return row.unmatchedCallsCount ?? 0;
                            default:
                              return 0;
                          }
                        };
                        return mult * (getVal(a) - getVal(b));
                      })
                      .map((c) => {
                      const cTotal = c.totalCalls ?? c.calls_in_period ?? 0;
                      const cConn = c.connectedCalls ?? c.connected_calls ?? 0;
                      const dispNoLog = c.dispWithoutLogCount ?? 0;
                      const logNoDisp = c.logWithoutDispCount ?? 0;
                      const mismatch = c.mismatchCount ?? 0;
                      return (
                        <tr key={c.counselor_id} className="hover:bg-muted/30 transition-colors">
                          <td className="py-1.5 px-3 font-medium">
                            <div className="flex items-center gap-2">
                              <div
                                className="w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-semibold text-white shrink-0"
                                style={{ backgroundColor: c.avatar_color }}
                              >
                                {c.name.charAt(0)}
                              </div>
                              <span className="text-foreground whitespace-nowrap">{c.name}</span>
                            </div>
                          </td>
                          {visibleAuditCols.includes("calls") && (
                          <td className="py-1.5 px-2 text-right font-mono tabular-nums">
                            <button
                              type="button"
                              onClick={() =>
                                openDrilldown("all_calls", {
                                  callerId: c.counselor_id,
                                  title: `${c.name} — All Calls`,
                                })
                              }
                              className="hover:underline font-semibold text-foreground cursor-pointer"
                            >
                              {cTotal.toLocaleString()}
                            </button>
                          </td>
                          )}
                          {visibleAuditCols.includes("dialled") && (
                          <td className="py-1.5 px-2 text-right font-mono tabular-nums">
                            <button
                              type="button"
                              onClick={() =>
                                openDrilldown("all_calls", {
                                  callerId: c.counselor_id,
                                  title: `${c.name} — Dialled Calls`,
                                })
                              }
                              className="hover:underline text-blue-600 dark:text-blue-400 cursor-pointer"
                            >
                              {(c.totalDialled ?? 0).toLocaleString()}
                            </button>
                          </td>
                          )}
                          {visibleAuditCols.includes("connected") && (
                          <td className="py-1.5 px-2 text-right font-mono tabular-nums">
                            <button
                              type="button"
                              onClick={() =>
                                openDrilldown("connected_calls", {
                                  callerId: c.counselor_id,
                                  title: `${c.name} — Connected Calls (>=5s)`,
                                })
                              }
                              className="hover:underline text-emerald-600 dark:text-emerald-400 font-medium cursor-pointer"
                            >
                              {cConn.toLocaleString()}
                            </button>
                          </td>
                          )}
                          {visibleAuditCols.includes("uniqueNumbers") && (
                          <td className="py-1.5 px-2 text-right font-mono tabular-nums">
                            <button
                              type="button"
                              onClick={() =>
                                openDrilldown("all_calls", {
                                  callerId: c.counselor_id,
                                  title: `${c.name} — Unique Clients`,
                                })
                              }
                              className="hover:underline text-foreground cursor-pointer"
                            >
                              {(c.uniqueNumbers ?? 0).toLocaleString()}
                            </button>
                          </td>
                          )}
                          {visibleAuditCols.includes("uniqueConnected") && (
                          <td className="py-1.5 px-2 text-right font-mono tabular-nums">
                            <button
                              type="button"
                              onClick={() =>
                                openDrilldown("connected_calls", {
                                  callerId: c.counselor_id,
                                  title: `${c.name} — Unique Connected (>=5s)`,
                                })
                              }
                              className="hover:underline text-emerald-600 dark:text-emerald-400 cursor-pointer"
                            >
                              {(c.uniqueConnected ?? 0).toLocaleString()}
                            </button>
                          </td>
                          )}
                          {visibleAuditCols.includes("duration") && (
                          <td className="py-1.5 px-2 text-right font-mono tabular-nums whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() =>
                                openDrilldown("duration_leads", {
                                  callerId: c.counselor_id,
                                  title: `${c.name} — Talk Duration Leads`,
                                })
                              }
                              className="hover:underline text-foreground cursor-pointer"
                            >
                              {formatDuration(c.totalDurationSec)}
                            </button>
                          </td>
                          )}
                          {visibleAuditCols.includes("avgRing") && (
                          <td className="py-1.5 px-2 text-right font-mono tabular-nums whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() =>
                                openDrilldown("all_calls", {
                                  callerId: c.counselor_id,
                                  title: `${c.name} — Call Ring Logs`,
                                })
                              }
                              className="hover:underline text-muted-foreground cursor-pointer"
                            >
                              {c.avgRingSec ? formatDuration(c.avgRingSec) : "—"}
                            </button>
                          </td>
                          )}
                          {visibleAuditCols.includes("missed") && (
                          <td className="py-1.5 px-2 text-right font-mono tabular-nums">
                            <button
                              type="button"
                              onClick={() =>
                                openDrilldown("missed_inbound", {
                                  callerId: c.counselor_id,
                                  title: `${c.name} — Missed Inbound`,
                                })
                              }
                              className="hover:underline text-amber-600 dark:text-amber-400 cursor-pointer"
                            >
                              {(c.totalMissed ?? 0).toLocaleString()}
                            </button>
                          </td>
                          )}
                          {visibleAuditCols.includes("leadsDialled") && (
                          <td className="py-1.5 px-2 text-right font-mono tabular-nums">
                            <button
                              type="button"
                              onClick={() =>
                                openDrilldown("leads_dialled", {
                                  callerId: c.counselor_id,
                                  title: `${c.name} — Leads Dialled`,
                                })
                              }
                              className="hover:underline text-foreground font-medium cursor-pointer"
                            >
                              {(c.leadsDialled ?? 0).toLocaleString()}
                            </button>
                          </td>
                          )}
                          {visibleAuditCols.includes("verified") && (
                          <td className="py-1.5 px-2 text-right font-mono tabular-nums">
                            <button
                              type="button"
                              onClick={() =>
                                openDrilldown("leads_dialled", {
                                  callerId: c.counselor_id,
                                  title: `${c.name} — Verified Dispositions`,
                                })
                              }
                              className="hover:underline text-emerald-600 dark:text-emerald-400 font-medium cursor-pointer"
                            >
                              {(c.verifiedCount ?? 0).toLocaleString()}
                            </button>
                          </td>
                          )}
                          {visibleAuditCols.includes("dispWithoutLog") && (
                          <td className="py-1.5 px-2 text-right font-mono tabular-nums">
                            <button
                              type="button"
                              onClick={() =>
                                openDrilldown("disp_without_log", {
                                  callerId: c.counselor_id,
                                  title: `${c.name} — Dispositions Without Log`,
                                })
                              }
                              className={`hover:underline cursor-pointer ${
                                dispNoLog > 0 ? "text-amber-600 dark:text-amber-400 font-semibold" : "text-muted-foreground"
                              }`}
                            >
                              {dispNoLog.toLocaleString()}
                            </button>
                          </td>
                          )}
                          {visibleAuditCols.includes("logWithoutDisp") && (
                          <td className="py-1.5 px-2 text-right font-mono tabular-nums">
                            <button
                              type="button"
                              onClick={() =>
                                openDrilldown("log_without_disp", {
                                  callerId: c.counselor_id,
                                  title: `${c.name} — Logs Without Disposition`,
                                })
                              }
                              className={`hover:underline cursor-pointer ${
                                logNoDisp > 0 ? "text-amber-600 dark:text-amber-400 font-semibold" : "text-muted-foreground"
                              }`}
                            >
                              {logNoDisp.toLocaleString()}
                            </button>
                          </td>
                          )}
                          {visibleAuditCols.includes("mismatch") && (
                          <td className="py-1.5 px-2 text-right font-mono tabular-nums">
                            <button
                              type="button"
                              onClick={() =>
                                openDrilldown("mismatch_dials", {
                                  callerId: c.counselor_id,
                                  title: `${c.name} — Verification Mismatches`,
                                })
                              }
                              className={`hover:underline cursor-pointer ${
                                mismatch > 0 ? "text-rose-600 dark:text-rose-400 font-semibold" : "text-muted-foreground"
                              }`}
                            >
                              {mismatch.toLocaleString()}
                            </button>
                          </td>
                          )}
                          {visibleAuditCols.includes("unmatched") && (
                          <td className="py-1.5 px-3 text-right font-mono tabular-nums">
                            <button
                              type="button"
                              onClick={() =>
                                openDrilldown("unmatched_calls", {
                                  callerId: c.counselor_id,
                                  title: `${c.name} — Unmatched Calls`,
                                })
                              }
                              className="hover:underline text-muted-foreground cursor-pointer"
                            >
                              {(c.unmatchedCallsCount ?? 0).toLocaleString()}
                            </button>
                          </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot className="bg-muted/50 border-t border-border font-semibold text-foreground">
                    <tr>
                      <td className="py-2 px-3 text-xs font-medium">TOTAL</td>
                      {visibleAuditCols.includes("calls") && (
                      <td className="py-2 px-2 text-right font-mono tabular-nums">
                        <button
                          type="button"
                          onClick={() => openDrilldown("all_calls", { title: "All Synced Calls" })}
                          className="hover:underline cursor-pointer"
                        >
                          {reportData.callSync.totalCalls.toLocaleString()}
                        </button>
                      </td>
                      )}
                      {visibleAuditCols.includes("dialled") && (
                      <td className="py-2 px-2 text-right font-mono tabular-nums text-blue-600 dark:text-blue-400">
                        <button
                          type="button"
                          onClick={() => openDrilldown("all_calls", { title: "All Dialled Calls" })}
                          className="hover:underline cursor-pointer"
                        >
                          {reportData.callSync.totalDialled.toLocaleString()}
                        </button>
                      </td>
                      )}
                      {visibleAuditCols.includes("connected") && (
                      <td className="py-2 px-2 text-right font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                        <button
                          type="button"
                          onClick={() => openDrilldown("connected_calls", { title: "All Connected Calls (>=5s)" })}
                          className="hover:underline cursor-pointer"
                        >
                          {reportData.callSync.connectedCalls.toLocaleString()}
                        </button>
                      </td>
                      )}
                      {visibleAuditCols.includes("uniqueNumbers") && (
                      <td className="py-2 px-2 text-right font-mono tabular-nums">
                        <button
                          type="button"
                          onClick={() => openDrilldown("all_calls", { title: "All Unique Clients" })}
                          className="hover:underline cursor-pointer"
                        >
                          {reportData.callSync.totalUniqueCalls.toLocaleString()}
                        </button>
                      </td>
                      )}
                      {visibleAuditCols.includes("uniqueConnected") && (
                      <td className="py-2 px-2 text-right font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                        <button
                          type="button"
                          onClick={() => openDrilldown("connected_calls", { title: "All Unique Connected (>=5s)" })}
                          className="hover:underline cursor-pointer"
                        >
                          {reportData.callSync.totalUniqueConnected.toLocaleString()}
                        </button>
                      </td>
                      )}
                      {visibleAuditCols.includes("duration") && (
                      <td className="py-2 px-2 text-right font-mono tabular-nums whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => openDrilldown("duration_leads", { title: "All Leads by Talk Duration" })}
                          className="hover:underline cursor-pointer"
                        >
                          {formatDuration(reportData.callSync.totalDurationSec)}
                        </button>
                      </td>
                      )}
                      {visibleAuditCols.includes("avgRing") && (
                      <td className="py-2 px-2 text-right font-mono tabular-nums whitespace-nowrap text-muted-foreground">
                        <button
                          type="button"
                          onClick={() => openDrilldown("all_calls", { title: "All Calls — Ring Duration" })}
                          className="hover:underline cursor-pointer"
                        >
                          {formatDuration(reportData.callSync.avgRingSec)}
                        </button>
                      </td>
                      )}
                      {visibleAuditCols.includes("missed") && (
                      <td className="py-2 px-2 text-right font-mono tabular-nums text-amber-600 dark:text-amber-400">
                        <button
                          type="button"
                          onClick={() => openDrilldown("missed_inbound", { title: "All Missed Inbound Calls" })}
                          className="hover:underline cursor-pointer"
                        >
                          {reportData.callSync.totalMissed.toLocaleString()}
                        </button>
                      </td>
                      )}
                      {visibleAuditCols.includes("leadsDialled") && (
                      <td className="py-2 px-2 text-right font-mono tabular-nums">
                        <button
                          type="button"
                          onClick={() => openDrilldown("leads_dialled", { title: "All Leads Dialled" })}
                          className="hover:underline cursor-pointer"
                        >
                          {counselorCallTotals.leadsDialled.toLocaleString()}
                        </button>
                      </td>
                      )}
                      {visibleAuditCols.includes("verified") && (
                      <td className="py-2 px-2 text-right font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                        <button
                          type="button"
                          onClick={() => openDrilldown("leads_dialled", { title: "All Verified Dispositions" })}
                          className="hover:underline cursor-pointer"
                        >
                          {reportData.callSync.verifiedDispositions.toLocaleString()}
                        </button>
                      </td>
                      )}
                      {visibleAuditCols.includes("dispWithoutLog") && (
                      <td className="py-2 px-2 text-right font-mono tabular-nums text-amber-600 dark:text-amber-400">
                        <button
                          type="button"
                          onClick={() => openDrilldown("disp_without_log", { title: "Dispositions Without Call Log" })}
                          className="hover:underline cursor-pointer"
                        >
                          {counselorCallTotals.dispWithoutLogCount.toLocaleString()}
                        </button>
                      </td>
                      )}
                      {visibleAuditCols.includes("logWithoutDisp") && (
                      <td className="py-2 px-2 text-right font-mono tabular-nums text-amber-600 dark:text-amber-400">
                        <button
                          type="button"
                          onClick={() => openDrilldown("log_without_disp", { title: "Call Logs Without Disposition" })}
                          className="hover:underline cursor-pointer"
                        >
                          {reportData.callSync.unloggedConnectedCount.toLocaleString()}
                        </button>
                      </td>
                      )}
                      {visibleAuditCols.includes("mismatch") && (
                      <td className="py-2 px-2 text-right font-mono tabular-nums text-rose-600 dark:text-rose-400">
                        <button
                          type="button"
                          onClick={() => openDrilldown("mismatch_dials", { title: "All Verification Mismatches" })}
                          className="hover:underline cursor-pointer"
                        >
                          {reportData.callSync.mismatchCount.toLocaleString()}
                        </button>
                      </td>
                      )}
                      {visibleAuditCols.includes("unmatched") && (
                      <td className="py-2 px-3 text-right font-mono tabular-nums text-muted-foreground">
                        <button
                          type="button"
                          onClick={() => openDrilldown("unmatched_calls", { title: "All Unmatched Call Logs" })}
                          className="hover:underline cursor-pointer"
                        >
                          {reportData.callSync.unmatchedCallsCount.toLocaleString()}
                        </button>
                      </td>
                      )}
                    </tr>
                  </tfoot>
                </table>
              </div>
            </CardContent>
          </Card>
              );
            }

            if (cardId === "call_sync_trend") {
              if (!reportData?.callSyncTrend || reportData.callSyncTrend.length === 0) return null;
              return (
            <Card key="call_sync_trend" size="sm" className="shadow-none border border-border">
              <CardHeader>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <div>
                    <CardTitle className="text-sm font-semibold flex items-center gap-2">
                      <TrendingUp className="w-4 h-4 text-muted-foreground" />
                      <span>Call Sync Trend ({callSyncTrendMode === "volume" ? "Call Volume" : "Talk Duration"})</span>
                    </CardTitle>
                    <CardDescription className="text-xs">
                      Synced phone activity across IST hours or dates
                    </CardDescription>
                  </div>
                  <div className="inline-flex rounded-md border border-border bg-muted/40 p-0.5 self-start sm:self-auto">
                    <button
                      type="button"
                      onClick={() => setCallSyncTrendMode("volume")}
                      className={`px-2.5 py-1 rounded text-xs font-medium cursor-pointer transition-colors ${
                        callSyncTrendMode === "volume"
                          ? "bg-card text-foreground border border-border"
                          : "text-muted-foreground hover:text-foreground border border-transparent"
                      }`}
                    >
                      Volume
                    </button>
                    <button
                      type="button"
                      onClick={() => setCallSyncTrendMode("duration")}
                      className={`px-2.5 py-1 rounded text-xs font-medium cursor-pointer transition-colors ${
                        callSyncTrendMode === "duration"
                          ? "bg-card text-foreground border border-border"
                          : "text-muted-foreground hover:text-foreground border border-transparent"
                      }`}
                    >
                      Talk Duration
                    </button>
                  </div>
                </div>
              </CardHeader>
              <CardContent>
                <div className="h-60">
                  <ResponsiveContainer width="100%" height="100%">
                    {callSyncTrendMode === "volume" ? (
                      <AreaChart data={reportData.callSyncTrend} margin={{ top: 10, right: 10, left: -20, bottom: 5 }}>
                        <defs>
                          <linearGradient id="csDialledGrad" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="#2f66e8" stopOpacity={0.25} />
                            <stop offset="95%" stopColor="#2f66e8" stopOpacity={0.0} />
                          </linearGradient>
                          <linearGradient id="csConnectedGrad" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="#10b981" stopOpacity={0.35} />
                            <stop offset="95%" stopColor="#10b981" stopOpacity={0.0} />
                          </linearGradient>
                          <linearGradient id="csInboundGrad" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="#4daee8" stopOpacity={0.25} />
                            <stop offset="95%" stopColor="#4daee8" stopOpacity={0.0} />
                          </linearGradient>
                          <linearGradient id="csMissedGrad" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="#f59e0b" stopOpacity={0.25} />
                            <stop offset="95%" stopColor="#f59e0b" stopOpacity={0.0} />
                          </linearGradient>
                        </defs>
                        <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                        <XAxis dataKey="label" tick={RECHARTS_TICK} stroke="var(--border)" />
                        <YAxis tick={RECHARTS_TICK} stroke="var(--border)" allowDecimals={false} />
                        <Tooltip
                          content={({ active, payload, label }) => {
                            if (!active || !payload || !payload.length) return null;
                            const p = payload[0]?.payload;
                            return (
                              <div className="bg-popover/95 backdrop-blur-md border border-border p-3 rounded-lg shadow-lg text-xs space-y-1 min-w-[190px]">
                                <div className="font-semibold text-foreground border-b border-border pb-1">
                                  {label}
                                </div>
                                <div className="flex justify-between text-blue-600 dark:text-blue-400">
                                  <span>Dialled:</span>
                                  <span className="font-mono font-semibold tabular-nums">{p.dialled}</span>
                                </div>
                                <div className="flex justify-between text-sky-600 dark:text-sky-400">
                                  <span>Inbound:</span>
                                  <span className="font-mono font-semibold tabular-nums">{p.inbound}</span>
                                </div>
                                <div className="flex justify-between text-amber-600 dark:text-amber-400">
                                  <span>Missed / Rejected:</span>
                                  <span className="font-mono font-semibold tabular-nums">{p.missed}</span>
                                </div>
                                <div className="flex justify-between text-emerald-600 dark:text-emerald-400">
                                  <span>Connected (&ge;5s):</span>
                                  <span className="font-mono font-semibold tabular-nums">{p.connected}</span>
                                </div>
                                <div className="flex justify-between text-muted-foreground pt-1 border-t border-border">
                                  <span>Talk Duration:</span>
                                  <span className="font-mono font-semibold tabular-nums text-foreground">{formatDuration(p.durationSec)}</span>
                                </div>
                              </div>
                            );
                          }}
                        />
                        <Legend verticalAlign="bottom" iconType="circle" formatter={legendFormatter} wrapperStyle={{ fontSize: "11px" }} />
                        <Area type="monotone" dataKey="dialled" name="Dialled" stroke="#2f66e8" strokeWidth={2} dot={{ r: 3 }} activeDot={{ r: 5 }} fill="url(#csDialledGrad)" animationDuration={450} />
                        <Area type="monotone" dataKey="inbound" name="Inbound" stroke="#4daee8" strokeWidth={2} dot={{ r: 3 }} activeDot={{ r: 5 }} fill="url(#csInboundGrad)" animationDuration={450} />
                        <Area type="monotone" dataKey="missed" name="Missed/Rejected" stroke="#f59e0b" strokeWidth={2} dot={{ r: 3 }} activeDot={{ r: 5 }} fill="url(#csMissedGrad)" animationDuration={450} />
                        <Area type="monotone" dataKey="connected" name="Connected" stroke="#10b981" strokeWidth={2} dot={{ r: 3 }} activeDot={{ r: 5 }} fill="url(#csConnectedGrad)" animationDuration={450} />
                      </AreaChart>
                    ) : (
                      <BarChart data={reportData.callSyncTrend} margin={{ top: 10, right: 10, left: -10, bottom: 5 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                        <XAxis dataKey="label" tick={RECHARTS_TICK} stroke="var(--border)" />
                        <YAxis tick={RECHARTS_TICK} stroke="var(--border)" tickFormatter={(v) => formatDuration(Number(v))} />
                        <Tooltip
                          cursor={RECHARTS_BAR_CURSOR}
                          formatter={(val: any) => [formatDuration(Number(val)), "Talk Duration"]}
                          contentStyle={RECHARTS_TOOLTIP_STYLE}
                          labelStyle={RECHARTS_TOOLTIP_LABEL_STYLE}
                          itemStyle={RECHARTS_TOOLTIP_ITEM_STYLE}
                        />
                        <Bar dataKey="durationSec" name="Talk Duration" fill="#4daee8" radius={[4, 4, 0, 0]} animationDuration={450} />
                      </BarChart>
                    )}
                  </ResponsiveContainer>
                </div>
              </CardContent>
            </Card>
              );
            }

            if (cardId === "calling_velocity") {
              if (callingTrendData.length === 0) return null;
              return (
        <Card key="calling_velocity" size="sm" className="shadow-none border border-border">
          <CardHeader>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div>
                <CardTitle className="text-sm font-semibold flex items-center gap-2">
                  <PhoneCall className="w-4 h-4 text-muted-foreground" />
                  <span>Daily Calling &amp; Outreach Velocity Trend</span>
                </CardTitle>
                <CardDescription className="text-xs">
                  Operational outreach output: Total dials, answered conversations, and unreachable attempts over time
                </CardDescription>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <Badge variant="outline" className="text-xs font-medium gap-1.5 py-0.5 px-2 bg-muted/30 border-border">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#2f66e8]" />
                  <span className="text-muted-foreground">Total Dials:</span>
                  <span className="font-mono font-semibold tabular-nums text-foreground">{callingStats.dials.toLocaleString()}</span>
                </Badge>

                <Badge variant="outline" className="text-xs font-medium gap-1.5 py-0.5 px-2 bg-muted/30 border-border">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                  <span className="text-muted-foreground">Connected:</span>
                  <span className="font-mono font-semibold tabular-nums text-foreground">{callingStats.connected.toLocaleString()} ({callingStats.rate}%)</span>
                </Badge>

                <Badge variant="outline" className="text-xs font-medium gap-1.5 py-0.5 px-2 bg-muted/30 border-border">
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                  <span className="text-muted-foreground">Unreachable:</span>
                  <span className="font-mono font-semibold tabular-nums text-foreground">{callingStats.unreachable.toLocaleString()}</span>
                </Badge>

                <Badge variant="secondary" className="font-mono tabular-nums text-xs">
                  {callingTrendData.length} {callingTrendData[0]?.time_label ? "Hour Slots" : callingTrendData.length === 1 ? "Day" : "Days"}
                </Badge>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={callingTrendData} margin={{ top: 10, right: 10, left: -20, bottom: 5 }}>
                  <defs>
                    <linearGradient id="connectedGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#10b981" stopOpacity={0.35} />
                      <stop offset="95%" stopColor="#10b981" stopOpacity={0.0} />
                    </linearGradient>
                    <linearGradient id="unreachableGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#f59e0b" stopOpacity={0.3} />
                      <stop offset="95%" stopColor="#f59e0b" stopOpacity={0.0} />
                    </linearGradient>
                    <linearGradient id="totalCallsGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#2f66e8" stopOpacity={0.25} />
                      <stop offset="95%" stopColor="#2f66e8" stopOpacity={0.0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
                  <XAxis 
                    dataKey="date" 
                    tick={RECHARTS_TICK}
                    stroke="var(--border)"
                    tickFormatter={(val: string) => {
                      if (val && val.length === 10 && val.includes("-")) {
                        try {
                          const parts = val.split("-");
                          const d = new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10));
                          return d.toLocaleDateString("en-IN", { month: "short", day: "numeric" });
                        } catch {
                          return val;
                        }
                      }
                      return val;
                    }}
                  />
                  <YAxis tick={RECHARTS_TICK} stroke="var(--border)" allowDecimals={false} />
                  <Tooltip
                    content={({ active, payload, label }) => {
                      if (!active || !payload || !payload.length) return null;
                      const item = payload[0]?.payload;
                      const total = item?.total_calls ?? item?.calls ?? 0;
                      const connected = item?.connected_calls ?? item?.connected ?? 0;
                      const unreachable = item?.unreachable_calls ?? item?.unreachable ?? 0;
                      const rate = total > 0 ? Math.round((connected / total) * 100) : 0;
                      let formattedLabel = String(label);
                      if (formattedLabel.length === 10 && formattedLabel.includes("-")) {
                        const parts = formattedLabel.split("-");
                        const d = new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10));
                        formattedLabel = d.toLocaleDateString("en-IN", { weekday: "short", month: "short", day: "numeric", year: "numeric" });
                      } else if (item?.time_label) {
                        formattedLabel = `Time Slot: ${item.time_label}`;
                      }

                      return (
                        <div className="bg-popover/95 backdrop-blur-md border border-border p-3 rounded-lg shadow-lg text-xs space-y-1.5 min-w-[200px]">
                          <div className="font-semibold text-foreground border-b border-border pb-1.5 flex items-center justify-between gap-2">
                            <span>{formattedLabel}</span>
                            <Badge variant="outline" className="text-[10px] font-mono tabular-nums px-1.5 py-0 border-border text-foreground">
                              {rate}% Connected
                            </Badge>
                          </div>
                          <div className="flex items-center justify-between text-muted-foreground pt-0.5">
                            <span className="flex items-center gap-1.5">
                              <span className="w-1.5 h-1.5 rounded-full bg-[#2f66e8]" />
                              Total Calls Dialed:
                            </span>
                            <span className="font-mono font-semibold tabular-nums text-foreground">{Number(total).toLocaleString()}</span>
                          </div>
                          <div className="flex items-center justify-between text-emerald-600 dark:text-emerald-400">
                            <span className="flex items-center gap-1.5">
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                              Connected Calls:
                            </span>
                            <span className="font-mono font-semibold tabular-nums">{Number(connected).toLocaleString()}</span>
                          </div>
                          <div className="flex items-center justify-between text-amber-600 dark:text-amber-400">
                            <span className="flex items-center gap-1.5">
                              <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                              Unreachable Attempts:
                            </span>
                            <span className="font-mono font-semibold tabular-nums">{Number(unreachable).toLocaleString()}</span>
                          </div>
                        </div>
                      );
                    }}
                  />
                  <Area type="monotone" dataKey="unreachable_calls" name="Unreachable Attempts" stroke="#f59e0b" strokeWidth={2} dot={{ r: 3.5 }} activeDot={{ r: 5 }} fillOpacity={1} fill="url(#unreachableGrad)" animationDuration={450} />
                  <Area type="monotone" dataKey="connected_calls" name="Connected Calls" stroke="#10b981" strokeWidth={2} dot={{ r: 3.5 }} activeDot={{ r: 5 }} fillOpacity={1} fill="url(#connectedGrad)" animationDuration={450} />
                  <Area type="monotone" dataKey="total_calls" name="Total Dials" stroke="#2f66e8" strokeWidth={2} dot={{ r: 3.5 }} activeDot={{ r: 5 }} fillOpacity={1} fill="url(#totalCallsGrad)" animationDuration={450} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>
              );
            }

            if (cardId === "disposition_breakdown") {
              if (!reportData?.dispositionBreakdown || reportData.dispositionBreakdown.length === 0) return null;
              return (
            <Card key="disposition_breakdown" className="py-0 gap-0 shadow-none border border-border overflow-hidden">
              <CardHeader className="p-3 bg-muted/20 border-b border-border">
                <CardTitle className="text-sm font-semibold text-foreground">
                  Leads Dialled by Disposition (with Callers)
                </CardTitle>
                <CardDescription className="text-xs">
                  Click any disposition row to inspect dialled leads in the drill-down drawer
                </CardDescription>
              </CardHeader>
              <CardContent className="p-0">
                <div className="overflow-x-auto">
                  <table className={TABLE_GRID_CLASSES}>
                    <thead className="bg-muted/40 text-muted-foreground text-xs font-medium">
                      <tr>
                        <th className="py-2 px-3 font-medium">Disposition</th>
                        <th className="py-2 px-2.5 font-medium">Callers</th>
                        <th className="py-2 px-2.5 text-right font-medium">
                          <span className="inline-flex items-center gap-1 justify-end">
                            Leads Dialled
                            <InfoTip
                              label="Leads Dialled"
                              description="Distinct leads with this disposition that were dialled in the selected window."
                            />
                          </span>
                        </th>
                        <th className="py-2 px-2.5 text-right font-medium">
                          <span className="inline-flex items-center gap-1 justify-end">
                            Total Dials
                            <InfoTip
                              label="Total Dials"
                              description="Total outbound call attempts across leads with this disposition."
                            />
                          </span>
                        </th>
                        <th className="py-2 px-2.5 text-right font-medium">
                          <span className="inline-flex items-center gap-1 justify-end">
                            Connected (&ge;5s)
                            <InfoTip
                              label="Connected (>=5s)"
                              formula="duration_sec >= 5"
                              description="Synced calls lasting at least 5 seconds for leads in this disposition."
                            />
                          </span>
                        </th>
                        <th className="py-2 px-2.5 text-right font-medium">
                          <span className="inline-flex items-center gap-1 justify-end">
                            Talk Duration
                            <InfoTip
                              label="Talk Duration"
                              description="Total synced talk time across calls for leads in this disposition."
                            />
                          </span>
                        </th>
                        <th className="py-2 px-3 text-right font-medium">
                          <span className="inline-flex items-center gap-1 justify-end">
                            Won
                            <InfoTip
                              label="Won Leads"
                              description="Number of dialled leads in this disposition that converted to Won / Admitted."
                            />
                          </span>
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {reportData.dispositionBreakdown.map((d) => (
                        <tr
                          key={d.id || d.name}
                          onClick={() =>
                            openDrilldown("disposition_dialled", {
                              dispositionId: d.id || d.name,
                              title: `${d.fullName || d.name} — Leads Dialled`,
                            })
                          }
                          className="hover:bg-muted/40 transition-colors cursor-pointer"
                        >
                          <td className="py-1.5 px-3 font-medium">
                            <div className="flex items-center gap-2">
                              <span
                                className="w-2 h-2 rounded-full shrink-0"
                                style={{ backgroundColor: d.color || "#64748b" }}
                              />
                              <span className="text-foreground whitespace-nowrap">{d.fullName || d.name}</span>
                              {d.category && (
                                <Badge variant="outline" className="text-[10px] py-0 px-1.5 font-normal text-muted-foreground">
                                  {d.category}
                                </Badge>
                              )}
                            </div>
                          </td>
                          <td className="py-1.5 px-2.5">
                            <div className="flex flex-wrap gap-1">
                              {(d.callers || []).length > 0 ? (
                                d.callers!.map((c) => (
                                  <span
                                    key={c.name}
                                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-muted text-[10px] text-foreground"
                                  >
                                    {c.name}
                                    <span className="font-mono text-muted-foreground">({c.count})</span>
                                  </span>
                                ))
                              ) : (
                                <span className="text-[11px] text-muted-foreground">—</span>
                              )}
                            </div>
                          </td>
                          <td className="py-1.5 px-2.5 text-right font-mono font-semibold tabular-nums text-foreground">
                            {(d.leadsDialled ?? d.count).toLocaleString()}
                          </td>
                          <td className="py-1.5 px-2.5 text-right font-mono tabular-nums text-blue-600 dark:text-blue-400">
                            {(d.totalDials ?? 0).toLocaleString()}
                          </td>
                          <td className="py-1.5 px-2.5 text-right font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                            {(d.connectedCalls ?? 0).toLocaleString()}
                          </td>
                          <td className="py-1.5 px-2.5 text-right font-mono tabular-nums whitespace-nowrap">
                            {formatDuration(d.totalDurationSec ?? 0)}
                          </td>
                          <td className="py-1.5 px-3 text-right font-mono font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                            {(d.wonCount ?? 0).toLocaleString()}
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
      )}

      {/* TAB 3: TEAM & CAMPAIGNS */}
      {!isRestrictedCaller && activeSectionTab === "team" && (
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
      )}

      {/* TAB 4: RECORDS & CALL LOG EXPLORER */}
      {activeSectionTab === "records" && (
        <div key="records" className="space-y-4 animate-tab-in">
          {/* Numbers Called Drill-Down Table */}
          {activeNumbersCalled && (
            <Card className="py-0 gap-0 shadow-none border border-border overflow-hidden">
              <CardHeader className="p-3 bg-muted/20 border-b border-border space-y-2.5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <div>
                    <CardTitle className="text-sm font-semibold flex items-center gap-2">
                      <PhoneOutgoing className="w-4 h-4 text-muted-foreground" />
                      <span>Numbers Called Drill-Down</span>
                      <Badge variant="secondary" className="text-[11px] font-mono tabular-nums">
                        {activeNumbersCalled.total.toLocaleString()} unique
                      </Badge>
                      {numbersLoading && (
                        <span className="w-3 h-3 border-2 border-muted-foreground/30 border-t-foreground rounded-full animate-spin" />
                      )}
                    </CardTitle>
                    <CardDescription className="text-xs">
                      Per-phone-number call frequency, outcomes, talk time, and matched CRM lead details
                    </CardDescription>
                  </div>

                  <Button
                    size="sm"
                    variant="outline"
                    onClick={handleExportNumbersCSV}
                    disabled={activeNumbersCalled.total === 0}
                    className="h-7 rounded-md text-xs font-medium gap-1.5 border-border self-start sm:self-auto cursor-pointer"
                  >
                    <Download className="w-3 h-3" />
                    <span>Export CSV</span>
                  </Button>
                </div>

                {/* Drill-down Filters */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2" />
                    <Input
                      value={numbersSearch}
                      onChange={(e) => setNumbersSearch(e.target.value)}
                      placeholder="Search phone, lead name, or code..."
                      className="h-7 rounded-md pl-8 text-xs bg-background border-border"
                    />
                  </div>

                  <select
                    value={numbersDirection}
                    onChange={(e) => {
                      setNumbersDirection(e.target.value as "all" | "outbound" | "inbound" | "missed");
                      setNumbersPage(1);
                    }}
                    className="h-7 rounded-md border border-border bg-background px-2 text-xs text-foreground cursor-pointer"
                  >
                    <option value="all">Direction: All</option>
                    <option value="outbound">Outbound (Dialled)</option>
                    <option value="inbound">Inbound</option>
                    <option value="missed">Missed / Rejected</option>
                  </select>

                  <select
                    value={numbersConnected}
                    onChange={(e) => {
                      setNumbersConnected(e.target.value as "all" | "connected" | "unconnected");
                      setNumbersPage(1);
                    }}
                    className="h-7 rounded-md border border-border bg-background px-2 text-xs text-foreground cursor-pointer"
                  >
                    <option value="all">Connection: All</option>
                    <option value="connected">Connected (&ge;5s)</option>
                    <option value="unconnected">Unconnected (0–4s)</option>
                  </select>

                  <select
                    value={numbersSort}
                    onChange={(e) => {
                      setNumbersSort(e.target.value);
                      setNumbersPage(1);
                    }}
                    className="h-7 rounded-md border border-border bg-background px-2 text-xs text-foreground cursor-pointer"
                  >
                    <option value="last_call">Sort: Most Recent Call</option>
                    <option value="total_calls">Sort: Most Calls</option>
                    <option value="duration">Sort: Longest Talk Time</option>
                    <option value="connected">Sort: Most Connected</option>
                  </select>
                </div>
              </CardHeader>

              <CardContent className="p-0">
                <div className="overflow-x-auto">
                  <table className={TABLE_GRID_CLASSES}>
                    <thead className="bg-muted/40 text-muted-foreground text-xs font-medium">
                      <tr>
                        <th className="py-2 px-3 font-medium">Number &amp; Lead</th>
                        <th className="py-2 px-3 font-medium">Callers</th>
                        <th className="py-2 px-2.5 text-right font-medium">
                          <span className="inline-flex items-center gap-1 justify-end">
                            Calls
                            <InfoTip
                              label="Total Calls"
                              formula="Dialled + Inbound + Missed"
                              description="All synced calls on this phone number in the selected window."
                            />
                          </span>
                        </th>
                        <th className="py-2 px-2.5 text-right font-medium">
                          <span className="inline-flex items-center gap-1 justify-end">
                            Dial / In / Miss
                            <InfoTip
                              label="Direction Breakdown"
                              description="Outbound dialled attempts, inbound answered calls, and missed or rejected calls."
                            />
                          </span>
                        </th>
                        <th className="py-2 px-2.5 text-right font-medium">
                          <span className="inline-flex items-center gap-1 justify-end">
                            Conn / Short / 0s
                            <InfoTip
                              label="Connection Breakdown"
                              formula="Conn >=5s · Short Drop 1–4s · Unanswered 0s"
                              description="Calls split by >=5s connected, 1–4s short drops, and 0s unanswered rings."
                            />
                          </span>
                        </th>
                        <th className="py-2 px-2.5 text-right font-medium">
                          <span className="inline-flex items-center gap-1 justify-end">
                            Duration (Avg)
                            <InfoTip
                              label="Talk Time & Ring"
                              description="Total talk duration for this number, with average call duration and ring time."
                            />
                          </span>
                        </th>
                        <th className="py-2 px-3 text-right font-medium">Last Call &amp; Disposition</th>
                      </tr>
                    </thead>
                    <tbody>
                      {activeNumbersCalled.rows.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="py-8 text-center text-muted-foreground text-xs">
                            No called numbers match the current filters.
                          </td>
                        </tr>
                      ) : (
                        activeNumbersCalled.rows.map((row) => (
                          <tr key={row.phoneDigits} className="hover:bg-muted/30 transition-colors">
                            <td className="py-1.5 px-3">
                              <div className="font-mono font-medium tabular-nums text-foreground">{row.displayNumber}</div>
                              {row.leadName ? (
                                <div className="text-[11px] text-muted-foreground flex items-center gap-1.5 flex-wrap">
                                  <span className="font-medium text-foreground/90">{row.leadName}</span>
                                  {row.leadCode && <span className="font-mono tabular-nums text-[10px]">({row.leadCode})</span>}
                                  {row.leadStatus && (
                                    <StatusDotBadge
                                      status={row.leadStatus}
                                      color={STATUS_COLORS[row.leadStatus] || "#94a3b8"}
                                    />
                                  )}
                                </div>
                              ) : (
                                <span className="text-[11px] italic text-amber-600 dark:text-amber-400">Unmatched number</span>
                              )}
                            </td>
                            <td className="py-1.5 px-3 max-w-[160px]">
                              <div className="truncate text-foreground/90" title={row.callerNames.join(", ")}>
                                {row.callerNames.length > 0 ? row.callerNames.join(", ") : "—"}
                              </div>
                              {row.campaignName && (
                                <div className="text-[11px] text-muted-foreground truncate">{row.campaignName}</div>
                              )}
                            </td>
                            <td className="py-1.5 px-2.5 text-right font-mono font-semibold tabular-nums">
                              {row.totalCalls}
                            </td>
                            <td className="py-1.5 px-2.5 text-right font-mono tabular-nums whitespace-nowrap">
                              <span className="text-blue-600 dark:text-blue-400">{row.dialledCount}</span>
                              {" / "}
                              <span className="text-sky-600 dark:text-sky-400">{row.inboundCount}</span>
                              {" / "}
                              <span className="text-amber-600 dark:text-amber-400">{row.missedCount}</span>
                            </td>
                            <td className="py-1.5 px-2.5 text-right font-mono tabular-nums whitespace-nowrap">
                              <span className="text-emerald-600 dark:text-emerald-400 font-medium">{row.connectedCount}</span>
                              {" / "}
                              <span className="text-amber-600 dark:text-amber-400">{row.shortDropCount}</span>
                              {" / "}
                              <span className="text-muted-foreground">{row.unansweredCount}</span>
                            </td>
                            <td className="py-1.5 px-2.5 text-right font-mono tabular-nums whitespace-nowrap">
                              <div className="font-medium text-foreground">{formatDuration(row.totalDurationSec)}</div>
                              <div className="text-[11px] text-muted-foreground">avg {formatDuration(row.avgDurationSec)}</div>
                            </td>
                            <td className="py-1.5 px-3 text-right whitespace-nowrap">
                              <div className="font-mono tabular-nums text-[11px] text-foreground">
                                {row.lastCallAt} · {formatDuration(row.lastDurationSec)}
                              </div>
                              <div className="text-[11px] text-muted-foreground">
                                {row.lastCallType}
                                {row.lastDisposition ? ` · ${row.lastDisposition}` : ""}
                              </div>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>

                {/* Pagination Footer */}
                {(() => {
                  const total = activeNumbersCalled.total;
                  const page = activeNumbersCalled.page || numbersPage;
                  const pageSize = activeNumbersCalled.pageSize || NUMBERS_PAGE_SIZE;
                  const totalPages = Math.max(1, Math.ceil(total / pageSize));
                  const startIdx = total === 0 ? 0 : (page - 1) * pageSize + 1;
                  const endIdx = Math.min(total, page * pageSize);

                  return (
                    <div className="px-3 py-2 border-t border-border bg-muted/15 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                      <span className="text-muted-foreground tabular-nums">
                        Showing <strong className="text-foreground font-mono font-medium">{startIdx}-{endIdx}</strong> of{" "}
                        <strong className="text-foreground font-mono font-medium">{total.toLocaleString()}</strong> Total Unique Calls
                      </span>
                      <div className="flex items-center gap-1.5">
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={page <= 1 || loading || numbersLoading}
                          onClick={() => setNumbersPage((p) => Math.max(1, p - 1))}
                          className="h-7 rounded-md px-2.5 text-xs gap-1 cursor-pointer"
                        >
                          <ChevronLeft className="w-3.5 h-3.5" />
                          <span>Prev</span>
                        </Button>
                        <span className="px-2 font-mono tabular-nums text-[11px] text-muted-foreground">
                          Page {page} / {totalPages}
                        </span>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={page >= totalPages || loading || numbersLoading}
                          onClick={() => setNumbersPage((p) => Math.min(totalPages, p + 1))}
                          className="h-7 rounded-md px-2.5 text-xs gap-1 cursor-pointer"
                        >
                          <span>Next</span>
                          <ChevronRight className="w-3.5 h-3.5" />
                        </Button>
                      </div>
                    </div>
                  );
                })()}
              </CardContent>
            </Card>
          )}

          {/* MATCHING CRM LEADS */}
          <Card className="py-0 gap-0 shadow-none border border-border overflow-hidden">
            <CardHeader className="p-3 bg-muted/20 border-b border-border">
              <CardTitle className="text-sm font-semibold flex items-center gap-2">
                <FileSpreadsheet className="w-4 h-4 text-muted-foreground" />
                <span>Matching CRM Leads</span>
                <Badge variant="secondary" className="text-[11px] font-mono tabular-nums">
                  {reportData?.sampleLeads?.length || 0}
                </Badge>
              </CardTitle>
              <CardDescription className="text-xs">
                Sample of leads matching your active dashboard filters (click any lead to open)
              </CardDescription>
            </CardHeader>
            <CardContent className="p-0">
              <div className="overflow-x-auto">
                <table className={TABLE_GRID_CLASSES}>
                  <thead className="bg-muted/40 text-muted-foreground text-xs font-medium">
                    <tr>
                      <th className="py-2 px-3 font-medium">Lead</th>
                      <th className="py-2 px-3 font-medium">Contact</th>
                      <th className="py-2 px-3 font-medium">Details &amp; Attribute</th>
                      <th className="py-2 px-3 text-right font-medium">Score</th>
                      <th className="py-2 px-3 font-medium">Stage</th>
                      <th className="py-2 px-3 font-medium">Assigned Counselor</th>
                      <th className="py-2 px-3 text-right font-medium">Date Added</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(reportData?.sampleLeads || []).map((lead) => (
                      <tr
                        key={lead.id}
                        onClick={() => onOpenLead?.(lead.id)}
                        className={`hover:bg-muted/30 transition-colors ${onOpenLead ? "cursor-pointer" : ""}`}
                      >
                        <td className="py-1.5 px-3">
                          <div className="font-medium text-foreground">{lead.name}</div>
                          <div className="text-[10px] text-muted-foreground font-mono tabular-nums">{lead.lead_code}</div>
                        </td>
                        <td className="py-1.5 px-3 font-mono tabular-nums text-[11px] text-muted-foreground whitespace-nowrap">
                          {lead.phone}
                        </td>
                        <td className="py-1.5 px-3">
                          <div className="text-foreground truncate max-w-[180px]">{lead.school}</div>
                          <div className="text-[11px] text-muted-foreground">{lead.stream}</div>
                        </td>
                        <td className="py-1.5 px-3 text-right font-mono tabular-nums font-medium text-foreground whitespace-nowrap">
                          {lead.score} pts
                        </td>
                        <td className="py-1.5 px-3">
                          <StatusDotBadge
                            status={lead.status}
                            color={STATUS_COLORS[lead.status] || "#94a3b8"}
                          />
                        </td>
                        <td className="py-1.5 px-3 text-foreground font-medium">
                          {lead.assigned_user_name || (
                            <span className="text-amber-600 dark:text-amber-400 font-normal">Unassigned</span>
                          )}
                        </td>
                        <td className="py-1.5 px-3 text-right font-mono tabular-nums text-[11px] text-muted-foreground whitespace-nowrap">
                          {lead.created_at}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      <AnalyticsDrilldownDrawer
        open={drilldownState.open}
        onClose={() => setDrilldownState((prev) => ({ ...prev, open: false }))}
        drilldownType={drilldownState.drilldownType}
        callerId={drilldownState.callerId}
        dispositionId={drilldownState.dispositionId}
        title={drilldownState.title}
        filterParams={buildReportParams(false)}
        onOpenLead={onOpenLead}
      />

      {/* Customize Dashboard Cards Modal */}
      <Dialog open={isCustomizeModalOpen} onOpenChange={setIsCustomizeModalOpen}>
        <DialogContent className="sm:max-w-2xl max-h-[85vh]">
          <DialogHeader>
            <DialogTitle className="text-sm font-semibold flex items-center gap-2">
              <LayoutGrid className="w-4 h-4 text-muted-foreground" />
              <span>Customize Dashboard Cards &amp; Charts</span>
            </DialogTitle>
            <DialogDescription className="text-xs">
              Show, hide, reorder, or resize dashboard cards per section, or add up to 3 extra custom breakdown charts.
            </DialogDescription>
          </DialogHeader>

          <div className="p-4 space-y-4 overflow-y-auto max-h-[58vh]">
            {(["overview", "calling", ...(!isRestrictedCaller ? (["team"] as const) : [])] as const).map((tabKey) => {
              const tabTitle =
                tabKey === "overview"
                  ? "Overview & Funnel"
                  : tabKey === "calling"
                    ? "Calling & Audit"
                    : "Team & Campaigns";
              const cardIds = layoutPrefs.cardOrder[tabKey] || DEFAULT_CARD_ORDER[tabKey];

              return (
                <div key={tabKey} className="space-y-2">
                  <div className="flex items-center justify-between border-b border-border pb-1">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      {tabTitle}
                    </h3>
                    {tabKey === "overview" && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={addExtraChart}
                        disabled={layoutPrefs.extraCharts.length >= 3}
                        className="h-6 px-2 text-[11px] gap-1 cursor-pointer"
                      >
                        <Plus className="w-3 h-3" />
                        <span>Add Custom Chart ({layoutPrefs.extraCharts.length}/3)</span>
                      </Button>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    {cardIds.map((cardId, idx) => {
                      const isHidden = layoutPrefs.hiddenCards.includes(cardId);
                      const isExtra = cardId.startsWith("extra_");
                      const extraId = isExtra ? cardId.slice("extra_".length) : null;
                      const extraChart = extraId
                        ? layoutPrefs.extraCharts.find((c) => c.id === extraId)
                        : null;
                      const isResizable = RESIZABLE_CARD_IDS.has(cardId) || isExtra;
                      const span = layoutPrefs.cardSpans[cardId] || "half";

                      const label = isExtra && extraChart
                        ? `Custom Chart: ${
                            breakdownGroupOptions.find((o) => o.value === extraChart.field)?.label || extraChart.field
                          }`
                        : CARD_LABELS[cardId] || cardId;

                      return (
                        <div
                          key={cardId}
                          className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md border text-xs ${
                            isHidden
                              ? "border-border/60 bg-muted/20 text-muted-foreground"
                              : "border-border bg-card text-foreground"
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => toggleCardVisibility(cardId)}
                            className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer"
                          >
                            {isHidden ? (
                              <EyeOff className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                            ) : (
                              <Eye className="w-3.5 h-3.5 text-primary shrink-0" />
                            )}
                            <span className={`truncate font-medium ${isHidden ? "line-through" : ""}`}>
                              {label}
                            </span>
                          </button>

                          <div className="flex items-center gap-1 shrink-0">
                            {isResizable && (
                              <button
                                type="button"
                                onClick={() => toggleCardSpan(cardId)}
                                className="h-6 px-2 rounded border border-border bg-muted/40 hover:bg-muted text-[11px] font-mono cursor-pointer"
                                title="Toggle Half / Full Width"
                              >
                                {span === "full" ? "Full" : "Half"}
                              </button>
                            )}

                            <Button
                              type="button"
                              size="icon"
                              variant="ghost"
                              disabled={idx === 0}
                              onClick={() => moveCardInTab(tabKey, cardId, -1)}
                              className="h-6 w-6 cursor-pointer"
                              title="Move Up"
                            >
                              <ArrowUp className="w-3 h-3" />
                            </Button>
                            <Button
                              type="button"
                              size="icon"
                              variant="ghost"
                              disabled={idx === cardIds.length - 1}
                              onClick={() => moveCardInTab(tabKey, cardId, 1)}
                              className="h-6 w-6 cursor-pointer"
                              title="Move Down"
                            >
                              <ArrowDown className="w-3 h-3" />
                            </Button>

                            {isExtra && extraId && (
                              <Button
                                type="button"
                                size="icon"
                                variant="ghost"
                                onClick={() => removeExtraChart(extraId)}
                                className="h-6 w-6 text-muted-foreground hover:text-destructive cursor-pointer"
                                title="Delete Custom Chart"
                              >
                                <Trash2 className="w-3 h-3" />
                              </Button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>

          <DialogFooter className="flex items-center justify-between sm:justify-between">
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={resetLayoutPrefs}
              className="h-7 text-xs gap-1 text-muted-foreground hover:text-destructive cursor-pointer"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Reset Layout</span>
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={() => setIsCustomizeModalOpen(false)}
              className="h-7 text-xs cursor-pointer"
            >
              Done
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
