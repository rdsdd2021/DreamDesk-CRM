import {
  Flame,
  Clock,
  PhoneCall,
  XCircle,
  Sparkles,
  Target,
  CheckCircle2,
  Award,
  GraduationCap,
  Layers,
  type LucideIcon,
} from "lucide-react";

export const FUNNEL_COLOR_OPTIONS = [
  { id: "emerald", label: "Emerald", hex: "#10b981" },
  { id: "amber", label: "Amber", hex: "#f59e0b" },
  { id: "blue", label: "Blue", hex: "#3b82f6" },
  { id: "rose", label: "Rose", hex: "#f43f5e" },
  { id: "purple", label: "Purple", hex: "#8b5cf6" },
  { id: "cyan", label: "Cyan", hex: "#06b6d4" },
  { id: "orange", label: "Orange", hex: "#f97316" },
  { id: "slate", label: "Slate", hex: "#64748b" },
] as const;

export const FUNNEL_ICON_MAP: Record<string, LucideIcon> = {
  flame: Flame,
  clock: Clock,
  phone: PhoneCall,
  "x-circle": XCircle,
  sparkles: Sparkles,
  target: Target,
  check: CheckCircle2,
  award: Award,
  "graduation-cap": GraduationCap,
  layers: Layers,
};

export const FUNNEL_ICON_OPTIONS = [
  { id: "flame", label: "Flame" },
  { id: "clock", label: "Clock" },
  { id: "phone", label: "Phone" },
  { id: "x-circle", label: "Closed" },
  { id: "sparkles", label: "Sparkles" },
  { id: "target", label: "Target" },
  { id: "check", label: "Check" },
  { id: "award", label: "Award" },
  { id: "graduation-cap", label: "Graduation" },
] as const;

export interface FunnelColorClasses {
  borderLeft: string;
  borderBottom: string;
  iconBg: string;
  iconText: string;
  badge: string;
  activeTab: string;
  activeCard: string;
  barFill: string;
  hex: string;
}

const COLOR_STYLES: Record<string, FunnelColorClasses> = {
  emerald: {
    borderLeft: "border-l-emerald-500",
    borderBottom: "border-emerald-500/25",
    iconBg: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
    iconText: "text-emerald-600 dark:text-emerald-400",
    badge: "text-emerald-600 border-emerald-500/30 bg-emerald-500/5",
    activeTab: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30",
    activeCard: "bg-emerald-500/10 border-emerald-500 text-emerald-800 dark:text-emerald-300 ring-1 ring-emerald-500/40",
    barFill: "bg-emerald-500",
    hex: "#10b981",
  },
  amber: {
    borderLeft: "border-l-amber-500",
    borderBottom: "border-amber-500/25",
    iconBg: "bg-amber-500/10 text-amber-600 dark:text-amber-400",
    iconText: "text-amber-600 dark:text-amber-400",
    badge: "text-amber-600 border-amber-500/30 bg-amber-500/5",
    activeTab: "bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30",
    activeCard: "bg-amber-500/10 border-amber-500 text-amber-800 dark:text-amber-300 ring-1 ring-amber-500/40",
    barFill: "bg-amber-500",
    hex: "#f59e0b",
  },
  blue: {
    borderLeft: "border-l-blue-500",
    borderBottom: "border-blue-500/25",
    iconBg: "bg-blue-500/10 text-blue-600 dark:text-blue-400",
    iconText: "text-blue-600 dark:text-blue-400",
    badge: "text-blue-600 border-blue-500/30 bg-blue-500/5",
    activeTab: "bg-blue-500/10 text-blue-700 dark:text-blue-300 border-blue-500/30",
    activeCard: "bg-blue-500/10 border-blue-500 text-blue-800 dark:text-blue-300 ring-1 ring-blue-500/40",
    barFill: "bg-blue-500",
    hex: "#3b82f6",
  },
  rose: {
    borderLeft: "border-l-rose-500",
    borderBottom: "border-rose-500/25",
    iconBg: "bg-rose-500/10 text-rose-600 dark:text-rose-400",
    iconText: "text-rose-600 dark:text-rose-400",
    badge: "text-rose-600 border-rose-500/30 bg-rose-500/5",
    activeTab: "bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-500/30",
    activeCard: "bg-rose-500/10 border-rose-500 text-rose-800 dark:text-rose-300 ring-1 ring-rose-500/40",
    barFill: "bg-rose-500",
    hex: "#f43f5e",
  },
  purple: {
    borderLeft: "border-l-purple-500",
    borderBottom: "border-purple-500/25",
    iconBg: "bg-purple-500/10 text-purple-600 dark:text-purple-400",
    iconText: "text-purple-600 dark:text-purple-400",
    badge: "text-purple-600 border-purple-500/30 bg-purple-500/5",
    activeTab: "bg-purple-500/10 text-purple-700 dark:text-purple-300 border-purple-500/30",
    activeCard: "bg-purple-500/10 border-purple-500 text-purple-800 dark:text-purple-300 ring-1 ring-purple-500/40",
    barFill: "bg-purple-500",
    hex: "#8b5cf6",
  },
  cyan: {
    borderLeft: "border-l-cyan-500",
    borderBottom: "border-cyan-500/25",
    iconBg: "bg-cyan-500/10 text-cyan-600 dark:text-cyan-400",
    iconText: "text-cyan-600 dark:text-cyan-400",
    badge: "text-cyan-600 border-cyan-500/30 bg-cyan-500/5",
    activeTab: "bg-cyan-500/10 text-cyan-700 dark:text-cyan-300 border-cyan-500/30",
    activeCard: "bg-cyan-500/10 border-cyan-500 text-cyan-800 dark:text-cyan-300 ring-1 ring-cyan-500/40",
    barFill: "bg-cyan-500",
    hex: "#06b6d4",
  },
  orange: {
    borderLeft: "border-l-orange-500",
    borderBottom: "border-orange-500/25",
    iconBg: "bg-orange-500/10 text-orange-600 dark:text-orange-400",
    iconText: "text-orange-600 dark:text-orange-400",
    badge: "text-orange-600 border-orange-500/30 bg-orange-500/5",
    activeTab: "bg-orange-500/10 text-orange-700 dark:text-orange-300 border-orange-500/30",
    activeCard: "bg-orange-500/10 border-orange-500 text-orange-800 dark:text-orange-300 ring-1 ring-orange-500/40",
    barFill: "bg-orange-500",
    hex: "#f97316",
  },
  slate: {
    borderLeft: "border-l-slate-500",
    borderBottom: "border-slate-500/25",
    iconBg: "bg-slate-500/10 text-slate-600 dark:text-slate-400",
    iconText: "text-slate-600 dark:text-slate-400",
    badge: "text-slate-600 border-slate-500/30 bg-slate-500/5",
    activeTab: "bg-slate-500/10 text-slate-700 dark:text-slate-300 border-slate-500/30",
    activeCard: "bg-slate-500/10 border-slate-500 text-slate-800 dark:text-slate-300 ring-1 ring-slate-500/40",
    barFill: "bg-slate-500",
    hex: "#64748b",
  },
};

export function getFunnelColorClasses(color?: string): FunnelColorClasses {
  return COLOR_STYLES[color || "emerald"] || COLOR_STYLES.emerald;
}

export function getFunnelIcon(icon?: string): LucideIcon {
  return FUNNEL_ICON_MAP[icon || "flame"] || Flame;
}
