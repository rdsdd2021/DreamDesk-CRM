"use client";

import { appToast } from "@/components/ui/FeedbackProvider";
import React, { useState, useEffect, useCallback, useRef } from "react";
import { User, Lead, TaskPriority } from "@/types/crm";
import { useRealtimeEvent } from "@/hooks/useRealtimeEvent";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { StatusDotBadge } from "@/components/ui/StatusDotBadge";
import { Input } from "@/components/ui/input";
import {
  Clock,
  PhoneCall,
  Calendar,
  AlertTriangle,
  CheckCircle2,
  Search,
  MessageSquare,
  RefreshCw,
  ArrowRight,
  Flame,
  Zap,
  Bookmark,
  Check,
  CheckCheck,
  Loader2,
  Tag,
  Target,
  UserCheck,
  ListChecks,
  Printer,
} from "lucide-react";
import { WorkTasksBoard } from "@/components/crm/WorkTasksBoard";
import { CallSyncPanel } from "@/components/crm/CallSyncPanel";
import { WorkTasksPrintReport } from "@/components/crm/WorkTasksPrintReport";
import { DailyCheckinBanner } from "@/components/crm/DailyCheckinBanner";
import { CallbacksRail } from "@/components/crm/CallbacksRail";

export interface UnifiedTaskItem {
  id: number;
  lead_id: number;
  lead_code: string;
  lead_name?: string | null;
  name?: string | null;
  lead_phone?: string | null;
  phone?: string | null;
  lead_status?: string;
  status: string;
  assigned_to?: string | null;
  assigned_user_name?: string | null;
  title: string;
  description?: string | null;
  notes?: string | null;
  priority: TaskPriority;
  due_date?: string;
  callback_at?: string;
  created_by?: string;
  source_action?: string;
  is_callback?: boolean;
  completed_at?: string | null;
}

interface TasksWorkspaceProps {
  roleMode: "admin" | "counselor";
  activeCounselorId?: string;
  users: User[];
  onSelectLeadById: (leadId: number) => void;
  onOpenWhatsApp: (lead: Lead) => void;
}

export function TasksWorkspace({
  roleMode,
  activeCounselorId,
  users,
  onSelectLeadById,
  onOpenWhatsApp,
}: TasksWorkspaceProps) {
  const [tasksData, setTasksData] = useState<{
    overdue: UnifiedTaskItem[];
    today: UnifiedTaskItem[];
    upcoming: UnifiedTaskItem[];
    completed: UnifiedTaskItem[];
    totalCount: number;
    crmSummary?: {
      total: number;
      urgentCount: number;
      highCount: number;
      normalCount: number;
      lowCount: number;
      pendingCount: number;
      completedCount: number;
      overdueCount: number;
    };
  }>({
    overdue: [],
    today: [],
    upcoming: [],
    completed: [],
    totalCount: 0,
  });

  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState("");
  const [selectedCounselorId, setSelectedCounselorId] = useState<string>(
    roleMode === "counselor" && activeCounselorId ? activeCounselorId : "all"
  );
  const [selectedPriority, setSelectedPriority] = useState<string>("all");
  const [activeTab, setActiveTab] = useState<"action_needed" | "today" | "overdue" | "upcoming" | "completed" | "all">("action_needed");
  const [taskMode, setTaskMode] = useState<"calling" | "work">("calling");
  const [completingTaskId, setCompletingTaskId] = useState<number | null>(null);
  const [dialingTaskId, setDialingTaskId] = useState<number | null>(null);

  const handleTaskCall = async (leadId: number, taskId: number) => {
    try {
      setDialingTaskId(taskId);
      const res = await fetch(`/api/leads/${leadId}/call-intent`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to trigger call");
      if (data.dialUri) {
        window.location.href = data.dialUri;
      }
    } catch (err: any) {
      appToast.error(err.message || "Failed to initiate call");
    } finally {
      setDialingTaskId(null);
    }
  };

  const searchRef = useRef(search);
  useEffect(() => {
    searchRef.current = search;
  }, [search]);

  const loadTasks = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      let url = "/api/tasks";
      const params = new URLSearchParams();

      const targetCounselor =
        roleMode === "counselor" && activeCounselorId
          ? activeCounselorId
          : selectedCounselorId !== "all"
          ? selectedCounselorId
          : null;

      if (targetCounselor) params.append("counselor_id", targetCounselor);
      if (selectedPriority !== "all") params.append("priority", selectedPriority);
      if (searchRef.current.trim()) params.append("search", searchRef.current.trim());

      const qs = params.toString();
      if (qs) url += `?${qs}`;

      const res = await fetch(url);
      const data = await res.json();
      if (data && data.today) {
        setTasksData({
          overdue: data.overdue || [],
          today: data.today || [],
          upcoming: data.upcoming || [],
          completed: data.completed || [],
          totalCount: data.totalCount || 0,
          crmSummary: data.crmSummary,
        });
      }
    } catch (err) {
      console.error("Failed to load tasks:", err);
    } finally {
      if (!silent) setLoading(false);
    }
  }, [roleMode, activeCounselorId, selectedCounselorId, selectedPriority]);

  useEffect(() => {
    loadTasks();
  }, [loadTasks]);

  useRealtimeEvent(
    ["task_updated", "lead_updated", "leads_bulk_updated"],
    () => loadTasks(true),
    { debounceMs: 300 }
  );

  const handleCompleteTask = async (task: UnifiedTaskItem) => {
    setCompletingTaskId(task.id);
    try {
      const res = await fetch(`/api/tasks/${task.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "completed" }),
      });
      if (!res.ok) throw new Error("Failed to mark task completed");

      // Optimistic state update
      setTasksData((prev) => {
        const removeFilter = (list: UnifiedTaskItem[]) => list.filter((t) => t.id !== task.id);
        const completedTask: UnifiedTaskItem = {
          ...task,
          status: "completed",
          completed_at: new Date().toISOString(),
        };

        return {
          ...prev,
          overdue: removeFilter(prev.overdue),
          today: removeFilter(prev.today),
          upcoming: removeFilter(prev.upcoming),
          completed: [completedTask, ...(prev.completed || [])],
          totalCount: Math.max(0, prev.totalCount - 1),
        };
      });
    } catch (err: any) {
      appToast.error("Error: " + err.message);
    } finally {
      setCompletingTaskId(null);
    }
  };

  const filterTasks = (taskList: UnifiedTaskItem[]) => {
    let list = taskList;
    if (selectedPriority !== "all") {
      list = list.filter((t) => t.priority === selectedPriority);
    }
    if (!search.trim()) return list;
    const q = search.toLowerCase();
    return list.filter(
      (t) =>
        (t.name || t.lead_name || "").toLowerCase().includes(q) ||
        (t.phone || t.lead_phone || "").includes(q) ||
        (t.lead_code || "").toLowerCase().includes(q) ||
        (t.title || "").toLowerCase().includes(q) ||
        (t.notes || t.description || "").toLowerCase().includes(q)
    );
  };

  const overdueList = filterTasks(tasksData.overdue);
  const todayList = filterTasks(tasksData.today);
  const upcomingList = filterTasks(tasksData.upcoming);
  const completedList = filterTasks(tasksData.completed);
  const allList = [...overdueList, ...todayList, ...upcomingList, ...completedList];

  const actionNeededList = [...overdueList, ...todayList];

  const getListForCurrentTab = () => {
    switch (activeTab) {
      case "action_needed":
        return actionNeededList;
      case "overdue":
        return overdueList;
      case "today":
        return todayList;
      case "upcoming":
        return upcomingList;
      case "completed":
        return completedList;
      case "all":
      default:
        return allList;
    }
  };

  const currentList = getListForCurrentTab();

  const formatTaskTime = (dateStr?: string) => {
    if (!dateStr) return { formatted: "Flexible", relative: "No SLA", isOverdue: false };
    try {
      const d = new Date(dateStr);
      const now = new Date();
      const diffMs = d.getTime() - now.getTime();
      const diffHours = Math.round(diffMs / (1000 * 60 * 60));

      const timeStr = d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
      const dateOnly = d.toLocaleDateString([], { month: "short", day: "numeric" });

      if (diffHours < 0) {
        return {
          formatted: `${dateOnly} at ${timeStr}`,
          relative: `${Math.abs(diffHours)}h overdue`,
          isOverdue: true,
        };
      } else if (diffHours === 0) {
        return {
          formatted: `Today at ${timeStr}`,
          relative: "Due now",
          isOverdue: false,
        };
      } else {
        return {
          formatted: `${dateOnly} at ${timeStr}`,
          relative: `in ${diffHours}h`,
          isOverdue: false,
        };
      }
    } catch {
      return { formatted: dateStr, relative: "", isOverdue: false };
    }
  };

  const renderPriorityBadge = (priority: TaskPriority) => {
    switch (priority) {
      case "urgent":
        return (
          <StatusDotBadge tone="danger" className="text-[10px] font-bold">
            URGENT
          </StatusDotBadge>
        );
      case "high":
        return (
          <StatusDotBadge tone="warning" className="text-[10px] font-bold">
            HIGH
          </StatusDotBadge>
        );
      case "low":
        return (
          <Badge variant="outline" className="text-[10px] text-muted-foreground font-semibold px-2 py-0.5">
            LOW
          </Badge>
        );
      case "normal":
      default:
        return (
          <Badge variant="outline" className="bg-muted/60 text-foreground border-border/80 text-[10px] font-semibold px-2 py-0.5">
            NORMAL
          </Badge>
        );
    }
  };

  const renderSourceBadge = (source?: string) => {
    if (!source) return null;
    switch (source) {
      case "bulk_assign":
        return (
          <Badge variant="secondary" className="text-[10px] gap-1 px-1.5 py-0 font-medium">
            <UserCheck className="w-2.5 h-2.5 text-muted-foreground" />
            <span>Bulk Assign</span>
          </Badge>
        );
      case "bulk_campaign":
        return (
          <Badge variant="secondary" className="text-[10px] gap-1 px-1.5 py-0 font-medium">
            <Target className="w-2.5 h-2.5 text-muted-foreground" />
            <span>Campaign</span>
          </Badge>
        );
      case "bulk_tags":
        return (
          <Badge variant="secondary" className="text-[10px] gap-1 px-1.5 py-0 font-medium">
            <Bookmark className="w-2.5 h-2.5 text-muted-foreground" />
            <span>Tagged</span>
          </Badge>
        );
      case "callback":
        return (
          <Badge variant="secondary" className="text-[10px] gap-1 px-1.5 py-0 font-medium">
            <PhoneCall className="w-2.5 h-2.5 text-muted-foreground" />
            <span>Callback</span>
          </Badge>
        );
      default:
        return null;
    }
  };

  return (
    <div className="space-y-3 max-w-7xl mx-auto pb-8">
      <div className="print:hidden">
        <DailyCheckinBanner />
      </div>
      {roleMode === "counselor" && (
        <div className="print:hidden">
          <CallSyncPanel users={users} isAdmin={false} canManageTeam={false} />
        </div>
      )}

      {/* Compact Merged Mode Switcher & Workspace Header */}
      <div className="print:hidden bg-card border border-border rounded-lg px-3 py-2 shadow-none flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-3 flex-wrap">
          <div className="inline-flex items-center p-0.5 rounded-md border border-border bg-muted/40">
            <button
              type="button"
              onClick={() => setTaskMode("calling")}
              className={`flex items-center justify-center gap-1.5 h-7 px-2.5 rounded-md text-xs font-medium transition-all cursor-pointer whitespace-nowrap ${
                taskMode === "calling"
                  ? "bg-background text-foreground border border-border"
                  : "text-muted-foreground hover:text-foreground border border-transparent"
              }`}
            >
              <PhoneCall className="w-3.5 h-3.5 text-muted-foreground" />
              <span>Calling Tasks</span>
              {tasksData.totalCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-md text-[10px] font-semibold tabular-nums bg-muted text-foreground border border-border">
                  {tasksData.totalCount}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setTaskMode("work")}
              className={`flex items-center justify-center gap-1.5 h-7 px-2.5 rounded-md text-xs font-medium transition-all cursor-pointer whitespace-nowrap ${
                taskMode === "work"
                  ? "bg-background text-foreground border border-border"
                  : "text-muted-foreground hover:text-foreground border border-transparent"
              }`}
            >
              <ListChecks className="w-3.5 h-3.5 text-muted-foreground" />
              <span>Daily &amp; Team Tasks</span>
            </button>
          </div>

          {taskMode === "calling" && (
            <div className="hidden md:flex items-center gap-1.5 text-xs text-muted-foreground">
              <Clock className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
              <span className="font-semibold text-foreground">Callbacks &amp; Priorities</span>
              <span>· SLA-sorted follow-up queue</span>
            </div>
          )}
        </div>

        {taskMode === "calling" && (
          <Button
            variant="outline"
            size="sm"
            onClick={() => loadTasks()}
            disabled={loading}
            className="h-7 rounded-md border-border text-xs gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            <span>Refresh</span>
          </Button>
        )}
      </div>

      {taskMode === "work" ? (
        <WorkTasksBoard roleMode={roleMode} users={users} />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-[1fr_330px] gap-5 items-start">
        <div className="space-y-3 min-w-0">
      {/* Filter Toolbar (2 stacked rows so tabs never clip next to Callbacks rail) */}
      <div className="bg-card border border-border rounded-xl p-2.5 shadow-none flex flex-col gap-2">
        {/* Tab Pills */}
        <div className="flex items-center gap-1 p-0.5 bg-muted/40 rounded-lg border border-border w-full overflow-x-auto flex-wrap sm:flex-nowrap">
          <button
            onClick={() => setActiveTab("action_needed")}
            className={`h-7 px-2.5 rounded-md text-xs font-medium transition-colors flex items-center gap-1.5 shrink-0 ${
              activeTab === "action_needed"
                ? "bg-[var(--brand-orange-soft)] text-[var(--brand-orange)] border border-[var(--brand-orange)]/30 font-semibold"
                : "text-muted-foreground hover:text-foreground border border-transparent"
            }`}
          >
            <span>Action Needed</span>
            <Badge
              variant={tasksData.overdue.length > 0 ? "destructive" : "secondary"}
              className="text-[10px] font-mono tabular-nums h-4 px-1"
            >
              {tasksData.overdue.length + tasksData.today.length}
            </Badge>
          </button>

          <button
            onClick={() => setActiveTab("today")}
            className={`h-7 px-2.5 rounded-md text-xs font-medium transition-colors flex items-center gap-1.5 shrink-0 ${
              activeTab === "today" ? "bg-card text-foreground border border-border" : "text-muted-foreground hover:text-foreground border border-transparent"
            }`}
          >
            <span>Due Today</span>
            <Badge variant="secondary" className="text-[10px] font-mono tabular-nums h-4 px-1">
              {tasksData.today.length}
            </Badge>
          </button>

          <button
            onClick={() => setActiveTab("overdue")}
            className={`h-7 px-2.5 rounded-md text-xs font-medium transition-colors flex items-center gap-1.5 shrink-0 ${
              activeTab === "overdue" ? "bg-card text-red-600 dark:text-red-400 border border-border font-semibold" : "text-muted-foreground hover:text-foreground border border-transparent"
            }`}
          >
            <span>Overdue</span>
            <Badge variant="destructive" className="text-[10px] font-mono tabular-nums h-4 px-1">
              {tasksData.overdue.length}
            </Badge>
          </button>

          <button
            onClick={() => setActiveTab("upcoming")}
            className={`h-7 px-2.5 rounded-md text-xs font-medium transition-colors flex items-center gap-1.5 shrink-0 ${
              activeTab === "upcoming" ? "bg-card text-foreground border border-border" : "text-muted-foreground hover:text-foreground border border-transparent"
            }`}
          >
            <span>Upcoming</span>
            <Badge variant="secondary" className="text-[10px] font-mono tabular-nums h-4 px-1">
              {tasksData.upcoming.length}
            </Badge>
          </button>

          <button
            onClick={() => setActiveTab("completed")}
            className={`h-7 px-2.5 rounded-md text-xs font-medium transition-colors flex items-center gap-1.5 shrink-0 ${
              activeTab === "completed" ? "bg-card text-foreground border border-border font-semibold" : "text-muted-foreground hover:text-foreground border border-transparent"
            }`}
          >
            <span>Completed</span>
            <Badge variant="secondary" className="text-[10px] font-mono tabular-nums h-4 px-1">
              {tasksData.completed.length}
            </Badge>
          </button>

          <button
            onClick={() => setActiveTab("all")}
            className={`h-7 px-2.5 rounded-md text-xs font-medium transition-colors flex items-center gap-1.5 shrink-0 ${
              activeTab === "all" ? "bg-card text-foreground border border-border" : "text-muted-foreground hover:text-foreground border border-transparent"
            }`}
          >
            <span>All Tasks</span>
            <Badge variant="secondary" className="text-[10px] font-mono tabular-nums h-4 px-1">
              {tasksData.totalCount}
            </Badge>
          </button>
        </div>

        {/* Priority Filter Pills & Search */}
        <div className="flex items-center gap-2 w-full md:w-auto flex-wrap">
          {/* Priority filter */}
          <div className="flex items-center gap-0.5 bg-muted/40 p-0.5 rounded-md border border-border">
            {["all", "urgent", "high", "normal", "low"].map((p) => (
              <button
                key={p}
                onClick={() => setSelectedPriority(p)}
                className={`h-7 px-2 rounded-md text-[11px] font-medium capitalize transition-colors ${
                  selectedPriority === p
                    ? "bg-card text-foreground border border-border"
                    : "text-muted-foreground hover:text-foreground border border-transparent"
                }`}
              >
                {p === "all" ? "All Pri" : p}
              </button>
            ))}
          </div>

          {roleMode === "admin" && (
            <select
              value={selectedCounselorId}
              onChange={(e) => setSelectedCounselorId(e.target.value)}
              className="h-8 rounded-md border border-border bg-background px-2.5 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
            >
              <option value="all">All Counselors</option>
              {users.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </select>
          )}

          <div className="relative flex-1 md:w-56">
            <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search student, task title..."
              className="h-8 pl-8 text-xs rounded-md border-border bg-background"
            />
          </div>
        </div>
      </div>

      {/* Task Cards List */}
      {loading ? (
        <div className="py-10 text-center text-xs text-muted-foreground bg-card border border-border rounded-lg shadow-none">
          <RefreshCw className="w-5 h-5 animate-spin mx-auto mb-2 text-primary opacity-60" />
          <span>Loading priority tasks from database...</span>
        </div>
      ) : currentList.length === 0 ? (
        <div className="py-10 text-center bg-card border border-border rounded-lg shadow-none space-y-2">
          <div className="w-10 h-10 rounded-lg bg-muted text-muted-foreground border border-border flex items-center justify-center mx-auto">
            <CheckCircle2 className="w-5 h-5" />
          </div>
          <h3 className="text-sm font-semibold text-foreground">
            Zero Pending Tasks in This Category
          </h3>
          <p className="text-xs text-muted-foreground max-w-sm mx-auto">
            All priority follow-ups have been completed! Switch tabs or use bulk actions to allocate new student queues.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
          {currentList.map((task) => {
            const timeInfo = formatTaskTime(task.due_date || task.callback_at);
            const studentName = task.name || task.lead_name || "Student Lead";
            const studentPhone = task.phone || task.lead_phone;
            const isCompleted = task.status === "completed";

            return (
              <div
                key={task.id}
                className={`bg-card border rounded-lg p-3 shadow-none transition-colors flex flex-col justify-between gap-2 group ${
                  isCompleted
                    ? "opacity-60 bg-muted/20 border-border/60"
                    : "border-border hover:border-foreground/25"
                }`}
              >
                <div>
                  {/* Top Bar: Lead Name, Priority Pill, Source Badge, Due Time */}
                  <div className="flex items-start justify-between gap-2">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        {renderPriorityBadge(task.priority)}
                        {renderSourceBadge(task.source_action)}
                        <Badge variant="outline" className="font-mono text-[10px]">
                          {task.lead_code}
                        </Badge>
                      </div>

                      <div className="flex items-center gap-2 pt-0.5">
                        <span
                          className="font-bold text-sm text-foreground hover:text-primary transition-colors cursor-pointer"
                          onClick={() => onSelectLeadById(task.lead_id)}
                        >
                          {studentName}
                        </span>
                        {task.assigned_user_name && (
                          <span className="text-[11px] text-muted-foreground">
                            • Assigned to: <strong className="text-foreground/90">{task.assigned_user_name}</strong>
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <Badge
                        variant={isCompleted ? "secondary" : timeInfo.isOverdue ? "destructive" : "secondary"}
                        className="text-[10px] font-semibold"
                      >
                        {isCompleted ? "Completed" : timeInfo.relative}
                      </Badge>
                      <div className="text-[10px] text-muted-foreground font-mono tabular-nums mt-0.5">
                        {timeInfo.formatted}
                      </div>
                    </div>
                  </div>

                  {/* Task Title & Instructions */}
                  <div className="mt-1.5 p-2 rounded-md bg-muted/30 border border-border text-xs text-foreground/90 space-y-0.5">
                    <div className="font-semibold text-foreground flex items-center gap-1.5">
                      {isCompleted ? (
                        <CheckCheck className="w-3.5 h-3.5 text-muted-foreground" />
                      ) : (
                        <Clock className="w-3.5 h-3.5 text-primary" />
                      )}
                      <span>{task.title}</span>
                    </div>
                    {(task.description || task.notes) && (
                      <p className="text-[11px] text-muted-foreground line-clamp-2">
                        {task.description || task.notes}
                      </p>
                    )}
                  </div>
                </div>

                {/* Bottom Actions Bar */}
                <div className="flex items-center justify-between pt-1.5 border-t border-border/60">
                  <div className="flex items-center gap-1.5">
                    {/* Mark Complete Button */}
                    {!isCompleted && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => handleCompleteTask(task)}
                        disabled={completingTaskId === task.id}
                        className="h-7 rounded-md border-border text-xs px-2.5 gap-1 font-medium"
                        title="Mark task done"
                      >
                        {completingTaskId === task.id ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : (
                          <Check className="w-3 h-3" />
                        )}
                        <span>Done</span>
                      </Button>
                    )}

                    {studentPhone && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => handleTaskCall(task.lead_id, task.id)}
                        disabled={dialingTaskId === task.id}
                        className="h-7 rounded-md border-border text-xs px-2.5 gap-1"
                        title="Direct Phone Call via secure dialer"
                      >
                        {dialingTaskId === task.id ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : (
                          <PhoneCall className="w-3 h-3" />
                        )}
                        <span>{dialingTaskId === task.id ? "Calling..." : "Call"}</span>
                      </Button>
                    )}

                    {studentPhone && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          const syntheticLead: Lead = {
                            id: task.lead_id,
                            lead_code: task.lead_code,
                            name: studentName,
                            phone: studentPhone,
                            email: null,
                            status: task.lead_status || "Follow-up",
                            assigned_to: task.assigned_to || null,
                            assigned_at: null,
                            campaign_id: null,
                            disposition_id: null,
                            sub_disposition_id: null,
                            callback_at: task.callback_at || null,
                            raw_attributes: {},
                            notes: task.description || task.notes || null,
                            created_at: task.due_date || new Date().toISOString(),
                            updated_at: task.due_date || new Date().toISOString(),
                          };
                          onOpenWhatsApp(syntheticLead);
                        }}
                        className="h-7 rounded-md border-border text-xs px-2.5 gap-1"
                        title="Send WhatsApp Message"
                      >
                        <MessageSquare className="w-3 h-3" />
                        <span>WhatsApp</span>
                      </Button>
                    )}
                  </div>

                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => onSelectLeadById(task.lead_id)}
                    className="h-7 rounded-md text-xs gap-1 text-primary hover:text-primary hover:bg-primary/10"
                  >
                    <span>View Lead</span>
                    <ArrowRight className="w-3 h-3" />
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      )}
        </div>
        <div className="print:hidden">
          <CallbacksRail
            overdue={overdueList}
            today={todayList}
            upcoming={upcomingList}
            onCallLead={(leadId, taskId) => handleTaskCall(leadId, taskId)}
            onOpenLead={onSelectLeadById}
            onCompleteTask={(taskId) => {
              const found = allList.find((t) => t.id === taskId);
              if (found) handleCompleteTask(found);
            }}
            completingTaskId={completingTaskId}
            dialingTaskId={dialingTaskId}
          />
        </div>
        </div>
      )}
    </div>
  );
}
