"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { User } from "@/types/crm";
import { useRealtimeEvent } from "@/hooks/useRealtimeEvent";
import { CallSyncPanel } from "@/components/crm/CallSyncPanel";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Users,
  Mail,
  UserPlus,
  CheckCircle2,
  AlertCircle,
  Zap,
  ArrowRight,
  ShieldCheck,
  TrendingUp,
  Clock,
  MapPin,
  UserX,
  UserCheck,
  Sparkles,
  Lock,
  KeyRound,
  Eye,
  EyeOff,
  Copy,
  Check,
  UserCog,
  Search,
  LayoutGrid,
  List,
  PhoneCall,
  Radio,
  Smartphone,
  BatteryCharging,
  Mic,
  AlertTriangle,
} from "lucide-react";

import { TeamFloorPanel } from "@/components/crm/TeamFloorPanel";
import { UserManageModal } from "@/components/crm/UserManageModal";
import { StatusDotBadge } from "@/components/ui/StatusDotBadge";
import { InfoTip } from "@/components/ui/InfoTip";

interface TeamWorkspaceProps {
  users: User[];
  totalCount: number;
  unassignedCount: number;
  assignedCount: number;
  onUserAdded: () => void;
  onFilterByCounselor: (counselorId: string, counselorName: string) => void;
  onAutoDistribute: () => void;
  isAutoDistributing?: boolean;
  currentUser?: User | null;
  canManageTeam?: boolean;
  onUserUpdated?: () => void;
}

export function TeamWorkspace({
  users,
  totalCount,
  unassignedCount,
  assignedCount,
  onUserAdded,
  onFilterByCounselor,
  onAutoDistribute,
  isAutoDistributing = false,
  currentUser,
  canManageTeam = true,
  onUserUpdated,
}: TeamWorkspaceProps) {
  const [showAddForm, setShowAddForm] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("counselor");
  const [teamLeadId, setTeamLeadId] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Deactivation & Manage state
  const [targetUserToDeactivate, setTargetUserToDeactivate] = useState<User | null>(null);
  const [deactivateLeadAction, setDeactivateLeadAction] = useState<"leave" | "unassign" | "reassign">("leave");
  const [deactivateReassignTo, setDeactivateReassignTo] = useState("");
  const [targetUserToManage, setTargetUserToManage] = useState<User | null>(null);
  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null);

  // Password reset modal state
  const [targetUserToResetPassword, setTargetUserToResetPassword] = useState<User | null>(null);
  const [newPasswordInput, setNewPasswordInput] = useState("");
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [resetPasswordLoading, setResetPasswordLoading] = useState(false);
  const [passwordCopied, setPasswordCopied] = useState(false);

  // Workspace tab & directory filter / view mode
  const [activeTab, setActiveTab] = useState<"directory" | "floor" | "sync">("directory");
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "inactive">("all");
  const [callSyncFilter, setCallSyncFilter] = useState<"all" | "configured" | "unconfigured" | "needs_fix">("all");
  const [viewMode, setViewMode] = useState<"table" | "cards">("table");
  const [mobileDevices, setMobileDevices] = useState<any[]>([]);

  const fetchDevices = useCallback(async () => {
    try {
      const res = await fetch("/api/callsync/devices", { cache: "no-store" });
      if (!res.ok) return;
      const d = await res.json();
      if (Array.isArray(d?.devices)) setMobileDevices(d.devices);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetch("/api/callsync/devices", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!active) return;
        if (Array.isArray(d?.devices)) setMobileDevices(d.devices);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [activeTab]);

  useRealtimeEvent(
    ["user_updated"],
    () => {
      fetchDevices();
    },
    { debounceMs: 250 }
  );

  const deviceByUserId = useMemo(() => {
    const map = new Map<string, any>();
    for (const dev of mobileDevices) {
      if (dev?.user_id && !map.has(dev.user_id)) {
        map.set(dev.user_id, dev);
      }
    }
    return map;
  }, [mobileDevices]);

  const handleCreateCounselor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !email.trim()) {
      setError("Please provide both name and email.");
      return;
    }

    if (password && password.trim().length < 6) {
      setError("Password must be at least 6 characters long.");
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          email: email.trim(),
          role,
          team_lead_id: teamLeadId || null,
          password: password.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to create counselor");

      setName("");
      setEmail("");
      setTeamLeadId("");
      setPassword("");
      setShowPassword(false);
      setShowAddForm(false);
      const passInfo = password.trim() ? "with custom password" : "with default password (password123)";
      setSuccessMsg(`Counselor ${data.name} added successfully ${passInfo}.`);
      setTimeout(() => setSuccessMsg(null), 5000);
      onUserAdded();
    } catch (err: any) {
      setError(err.message || "Failed to create counselor");
    } finally {
      setLoading(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetUserToResetPassword) return;
    if (!newPasswordInput || newPasswordInput.trim().length < 6) {
      setError("Password must be at least 6 characters long.");
      return;
    }

    setResetPasswordLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/users", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: targetUserToResetPassword.id,
          newPassword: newPasswordInput.trim(),
          action: "reset_password",
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to reset password");

      setSuccessMsg(`Password for ${targetUserToResetPassword.name} updated successfully. Active sessions terminated.`);
      setTimeout(() => setSuccessMsg(null), 5000);
      setTargetUserToResetPassword(null);
      setNewPasswordInput("");
      if (onUserUpdated) onUserUpdated();
      else onUserAdded();
    } catch (err: any) {
      setError(err.message || "Failed to reset password");
    } finally {
      setResetPasswordLoading(false);
    }
  };

  const handleGenerateRandomPassword = () => {
    const specials = ["@", "!", "#", "$"];
    const special = specials[Math.floor(Math.random() * specials.length)];
    const num = Math.floor(1000 + Math.random() * 9000);
    const pwd = `Desk${special}${num}`;
    setNewPasswordInput(pwd);
  };

  const handleToggleStatus = async (userId: string, newStatus: "active" | "inactive") => {
    setActionLoadingId(userId);
    setError(null);
    try {
      const res = await fetch("/api/users", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId,
          status: newStatus,
          leadAction: newStatus === "inactive" ? deactivateLeadAction : undefined,
          reassignToUserId:
            newStatus === "inactive" && deactivateLeadAction === "reassign"
              ? deactivateReassignTo
              : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to update staff status");

      setSuccessMsg(data.message || `User status changed to ${newStatus}`);
      setTimeout(() => setSuccessMsg(null), 4000);
      setTargetUserToDeactivate(null);
      if (onUserUpdated) onUserUpdated();
      else onUserAdded();
    } catch (err: any) {
      setError(err.message || "Failed to update user status");
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleUpdateTeamLead = async (userId: string, nextLeadId: string) => {
    setActionLoadingId(userId);
    setError(null);
    try {
      const res = await fetch("/api/users", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId,
          action: "assign_team_lead",
          team_lead_id: nextLeadId || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to update Team Lead");
      setSuccessMsg("Team Lead pod assignment updated.");
      setTimeout(() => setSuccessMsg(null), 3500);
      if (onUserUpdated) onUserUpdated();
      else onUserAdded();
    } catch (err: any) {
      setError(err.message || "Failed to update Team Lead");
    } finally {
      setActionLoadingId(null);
    }
  };

  const activeUsersCount = users.filter((u) => u.status !== "inactive").length;
  const inactiveUsersCount = users.filter((u) => u.status === "inactive").length;
  const avgLeadsPerCounselor =
    activeUsersCount > 0 ? Math.round(assignedCount / activeUsersCount) : 0;

  const filteredUsers = users.filter((u) => {
    const matchesStatus =
      statusFilter === "all" ||
      (statusFilter === "active" ? u.status !== "inactive" : u.status === "inactive");
    const dev = deviceByUserId.get(u.id);
    const hasFixIssue = Boolean(
      dev && (!dev.battery_exempt || !dev.recording_enabled || !dev.recording_folder_configured || dev.last_error)
    );
    const matchesCallSync =
      callSyncFilter === "all" ||
      (callSyncFilter === "configured" && Boolean(dev)) ||
      (callSyncFilter === "unconfigured" && !dev) ||
      (callSyncFilter === "needs_fix" && hasFixIssue);
    const q = searchQuery.trim().toLowerCase();
    const matchesQuery =
      !q ||
      u.name.toLowerCase().includes(q) ||
      u.email.toLowerCase().includes(q) ||
      (u.role || "").toLowerCase().includes(q) ||
      String(dev?.device_model || "").toLowerCase().includes(q);
    return matchesStatus && matchesCallSync && matchesQuery;
  });

  return (
    <div className="space-y-3 max-w-7xl mx-auto pb-6">
      {/* Compact Header */}
      <div className="bg-card border border-border rounded-lg p-3 shadow-none flex flex-col md:flex-row md:items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-md bg-muted border border-border text-muted-foreground flex items-center justify-center shrink-0">
            <Users className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h1 className="text-[15px] font-semibold tracking-tight text-foreground truncate">
              Counselor Directory &amp; Workloads
            </h1>
            <p className="text-[11px] text-muted-foreground truncate">
              Manage staff quotas, lead allocation, live floor standup, and call sync telemetry.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 self-start md:self-auto shrink-0">
          {unassignedCount > 0 && (
            <Button
              size="sm"
              variant="outline"
              onClick={onAutoDistribute}
              disabled={isAutoDistributing}
              className="h-7 rounded-md text-xs font-medium gap-1.5 border-border text-primary hover:bg-primary/10 shadow-none cursor-pointer"
            >
              <Zap className="w-3.5 h-3.5 fill-current" />
              <span>{isAutoDistributing ? "Distributing..." : "Auto-Distribute Leads"}</span>
            </Button>
          )}

          {canManageTeam && (
            <Button
              size="sm"
              onClick={() => {
                setActiveTab("directory");
                setShowAddForm((prev) => !prev);
              }}
              className="h-7 rounded-md text-xs font-semibold gap-1.5 bg-primary text-primary-foreground shadow-none cursor-pointer"
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>{showAddForm && activeTab === "directory" ? "Close Form" : "Add Counselor"}</span>
            </Button>
          )}
        </div>
      </div>

      {/* Compact Unified KPI Strip */}
      <div className="bg-card border border-border rounded-lg shadow-none grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-border overflow-hidden">
        <div className="py-2 px-3">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1">
              <span>Active Counselors</span>
              <InfoTip
                label="Active Counselors"
                description="Counselors with active login status who can receive lead assignments and appear on the live floor."
              />
            </span>
            {inactiveUsersCount > 0 && (
              <span className="text-[10px] text-destructive font-mono font-bold">
                {inactiveUsersCount} Inactive
              </span>
            )}
          </div>
          <div className="text-lg font-bold font-mono tabular-nums text-foreground mt-0.5">
            {activeUsersCount}
            <span className="text-[11px] font-sans font-normal text-muted-foreground ml-1.5">/ {users.length} total</span>
          </div>
        </div>

        <div className="py-2 px-3">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground inline-flex items-center gap-1">
            <span>Assigned Leads</span>
            <InfoTip
              label="Assigned Leads"
              description="Total leads currently owned by a counselor. Active ownership is protected by the 7-day Ownership Lock unless reassigned by a supervisor."
            />
          </div>
          <div className="text-lg font-bold font-mono tabular-nums text-foreground mt-0.5">
            {assignedCount.toLocaleString()}
          </div>
        </div>

        <div className="py-2 px-3">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground inline-flex items-center gap-1">
            <span>Unassigned Pool</span>
            <InfoTip
              label="Unassigned Pool"
              description="Leads without an assigned owner, available for round-robin distribution or manual bulk assignment."
            />
          </div>
          <div className="text-lg font-bold font-mono tabular-nums text-foreground mt-0.5">
            {unassignedCount.toLocaleString()}
          </div>
        </div>

        <div className="py-2 px-3">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground inline-flex items-center gap-1">
            <span>Average Workload</span>
            <InfoTip
              label="Average Workload"
              formula="Assigned Leads ÷ Active Counselors"
              description="Mean number of leads currently held per active counselor compared against each counselor's max lead cap."
            />
          </div>
          <div className="text-lg font-bold font-mono tabular-nums text-foreground mt-0.5">
            {avgLeadsPerCounselor.toLocaleString()}
            <span className="text-[11px] font-sans font-normal text-muted-foreground ml-1.5">leads / active</span>
          </div>
        </div>
      </div>

      {/* Workspace Tabs */}
      <div className="inline-flex items-center p-0.5 rounded-md bg-muted/40 border border-border">
        <button
          type="button"
          onClick={() => setActiveTab("directory")}
          className={`h-7 px-2.5 text-xs font-medium rounded-md transition-all cursor-pointer inline-flex items-center gap-1.5 ${
            activeTab === "directory"
              ? "bg-background text-foreground border border-border"
              : "text-muted-foreground hover:text-foreground border border-transparent"
          }`}
        >
          <Users className="w-3.5 h-3.5" />
          <span>Team Directory</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("floor")}
          className={`h-7 px-2.5 text-xs font-medium rounded-md transition-all cursor-pointer inline-flex items-center gap-1.5 ${
            activeTab === "floor"
              ? "bg-background text-foreground border border-border"
              : "text-muted-foreground hover:text-foreground border border-transparent"
          }`}
        >
          <Radio className="w-3.5 h-3.5" />
          <span>Live Floor</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("sync")}
          className={`h-7 px-2.5 text-xs font-medium rounded-md transition-all cursor-pointer inline-flex items-center gap-1.5 ${
            activeTab === "sync"
              ? "bg-background text-foreground border border-border"
              : "text-muted-foreground hover:text-foreground border border-transparent"
          }`}
        >
          <PhoneCall className="w-3.5 h-3.5" />
          <span>Call Sync</span>
        </button>
      </div>

      {/* Success Notification Alert */}
      {successMsg && (
        <div className="p-2.5 rounded-lg bg-muted/60 border border-border/80 text-foreground text-xs flex items-center gap-2 animate-in fade-in duration-150">
          <CheckCircle2 className="w-4 h-4 shrink-0 text-muted-foreground" />
          <span className="font-medium">{successMsg}</span>
        </div>
      )}

      {/* Global Error Banner */}
      {error && (
        <div className="p-2.5 rounded-lg bg-destructive/10 border border-destructive/20 text-destructive text-xs flex items-center gap-2 animate-in fade-in duration-150">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span className="font-medium">{error}</span>
        </div>
      )}

      {activeTab === "floor" ? (
        <TeamFloorPanel users={users} currentUser={currentUser} />
      ) : activeTab === "sync" ? (
        <CallSyncPanel
          users={users}
          isAdmin={currentUser?.role === "admin"}
          canManageTeam={canManageTeam}
          onRefreshLeads={onUserAdded}
        />
      ) : (
        <>

      {/* Add Counselor Form Drawer / Card */}
      {showAddForm && (
        <form
          onSubmit={handleCreateCounselor}
          className="bg-card border border-border rounded-lg p-4 shadow-none space-y-3.5 animate-in fade-in slide-in-from-top-3 duration-200"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
              <UserPlus className="w-4 h-4 text-primary" />
              <span>Register New Academic Counselor</span>
            </h3>
            <span className="text-xs text-muted-foreground">All fields required</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="space-y-1">
              <label className="text-xs font-semibold text-muted-foreground">Full Name</label>
              <Input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Dr. Rajesh Khanna"
                className="h-8 text-xs bg-background"
                required
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-muted-foreground">Email Address</label>
              <Input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="rajesh.k@dreamdesk.edu"
                className="h-8 text-xs bg-background"
                required
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-muted-foreground inline-flex items-center gap-1">
                <span>Assigned Role</span>
                <InfoTip
                  label="Role & RBAC Scope"
                  description="Counselor: own leads only. Senior Advisor: own + mentored leads. Team Lead: pod visibility & reassignment. Admin: full workspace & policy control."
                />
              </label>
              <select
                value={role}
                onChange={(e) => setRole(e.target.value)}
                className="w-full h-8 rounded-lg border border-border/80 bg-background px-2.5 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-primary"
              >
                <option value="counselor">Admissions Counselor</option>
                <option value="senior_counselor">Senior Academic Advisor</option>
                <option value="team_lead">Team Lead / Manager</option>
                <option value="admin">System Administrator</option>
              </select>
            </div>

            <div className="space-y-1">
              <label className="text-xs font-semibold text-muted-foreground inline-flex items-center gap-1">
                <span>Reports To (Team Lead)</span>
                <InfoTip
                  label="Reporting Pod (RBAC Scope)"
                  description="Assigns this counselor to a Team Lead's pod. Team Leads can view, audit, and reassign leads within their reporting pod."
                />
              </label>
              <select
                value={teamLeadId}
                onChange={(e) => setTeamLeadId(e.target.value)}
                disabled={role === "admin"}
                className="w-full h-8 rounded-lg border border-border/80 bg-background px-2.5 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-primary disabled:opacity-50"
              >
                <option value="">Unassigned (Default Admin)</option>
                {users
                  .filter((u) => u.status === "active" && ["team_lead", "admin", "senior_counselor"].includes(u.role))
                  .map((tl) => (
                    <option key={tl.id} value={tl.id}>
                      {tl.name} ({tl.role.replace("_", " ")})
                    </option>
                  ))}
              </select>
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-muted-foreground">Initial Password</label>
                <span className="text-[10px] text-muted-foreground">Optional</span>
              </div>
              <div className="relative">
                <Input
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Default: password123"
                  className="h-8 text-xs bg-background pr-7"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
                  tabIndex={-1}
                >
                  {showPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                </button>
              </div>
            </div>
          </div>

          <div className="text-[11px] text-muted-foreground flex items-center gap-1.5 pt-0.5">
            <Lock className="w-3 h-3 text-primary shrink-0" />
            <span>If password is left blank, it defaults to <code className="bg-muted px-1.5 py-0.5 rounded font-mono font-bold text-foreground">password123</code>. You can reset it anytime.</span>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setShowAddForm(false)}
              className="h-8 text-xs"
            >
              Cancel
            </Button>
            <Button
              type="submit"
              size="sm"
              disabled={loading}
              className="h-8 text-xs font-bold px-4"
            >
              {loading ? "Adding Counselor..." : "Save & Add to Roster"}
            </Button>
          </div>
        </form>
      )}

      {/* Directory Controls Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <div className="relative flex-1 max-w-sm">
          <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2" />
          <Input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search counselors by name, email, or role..."
            className="h-8 pl-8 text-xs rounded-md border-border bg-card"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={callSyncFilter}
            onChange={(e) => setCallSyncFilter(e.target.value as any)}
            className="h-8 rounded-md border border-border bg-card px-2.5 text-xs text-foreground"
            aria-label="Filter by CallSync status"
          >
            <option value="all">CallSync: All</option>
            <option value="configured">CallSync: Configured</option>
            <option value="unconfigured">CallSync: Not Configured</option>
            <option value="needs_fix">CallSync: Needs Fix</option>
          </select>

          <div className="inline-flex items-center p-0.5 rounded-md bg-muted/40 border border-border">
            {(
              [
                { id: "all", label: `All (${users.length})` },
                { id: "active", label: `Active (${activeUsersCount})` },
                { id: "inactive", label: `Inactive (${inactiveUsersCount})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`h-7 px-2.5 text-xs font-medium rounded-md transition-all cursor-pointer tabular-nums ${
                  statusFilter === tab.id
                    ? "bg-background text-foreground border border-border"
                    : "text-muted-foreground hover:text-foreground border border-transparent"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <select
            value={callSyncFilter}
            onChange={(e) => setCallSyncFilter(e.target.value as any)}
            className="h-8 rounded-md border border-border bg-card px-2.5 text-xs text-foreground"
            aria-label="Filter by CallSync status"
          >
            <option value="all">CallSync: All</option>
            <option value="configured">CallSync: Configured</option>
            <option value="unconfigured">CallSync: Not Configured</option>
            <option value="needs_fix">CallSync: Needs Fix</option>
          </select>

          <div className="inline-flex items-center p-0.5 rounded-md bg-muted/40 border border-border">
            <button
              type="button"
              onClick={() => setViewMode("table")}
              aria-label="Table view"
              className={`h-7 px-2.5 text-xs font-medium rounded-md transition-all cursor-pointer inline-flex items-center gap-1.5 ${
                viewMode === "table"
                  ? "bg-background text-foreground border border-border"
                  : "text-muted-foreground hover:text-foreground border border-transparent"
              }`}
            >
              <List className="w-3.5 h-3.5" />
              <span>Table</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode("cards")}
              aria-label="Cards view"
              className={`h-7 px-2.5 text-xs font-medium rounded-md transition-all cursor-pointer inline-flex items-center gap-1.5 ${
                viewMode === "cards"
                  ? "bg-background text-foreground border border-border"
                  : "text-muted-foreground hover:text-foreground border border-transparent"
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span>Cards</span>
            </button>
          </div>
        </div>
      </div>

      {/* Counselor Roster */}
      {filteredUsers.length === 0 ? (
        <div className="bg-card border border-dashed border-border rounded-lg p-6 text-center space-y-1">
          <Users className="w-7 h-7 text-muted-foreground/50 mx-auto" />
          <div className="text-sm font-semibold text-foreground">No counselors match your filter</div>
          <p className="text-xs text-muted-foreground">Try clearing the search query or switching status filter.</p>
        </div>
      ) : viewMode === "table" ? (
        <div className="bg-card border border-border rounded-lg shadow-none overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-[13px]">
              <thead>
                <tr className="border-b border-border bg-muted/30 text-xs font-medium text-muted-foreground">
                  <th className="py-1.5 px-3 border-r border-border">Counselor</th>
                  <th className="py-1.5 px-3 border-r border-border">
                    <span className="inline-flex items-center gap-1">
                      <span>Role & Reporting</span>
                      <InfoTip
                        label="Role & Reporting Scope"
                        description="RBAC permission tier and reporting pod. Team Leads and Admins can override lead ownership locks for counselors in their scope."
                      />
                    </span>
                  </th>
                  <th className="py-1.5 px-3 border-r border-border min-w-[200px]">
                    <span className="inline-flex items-center gap-1">
                      <span>Lead Capacity</span>
                      <InfoTip
                        label="Lead Capacity"
                        formula="Assigned Leads / Max Leads Cap (%)"
                        description="Current lead load vs. configured maximum cap. Counselors at 90%+ capacity are flagged as near-limit for auto-assignment."
                      />
                    </span>
                  </th>
                  <th className="py-1.5 px-3 border-r border-border min-w-[230px]">
                    <span className="inline-flex items-center gap-1">
                      <Smartphone className="w-3.5 h-3.5" />
                      <span>CallSync &amp; Device</span>
                      <InfoTip
                        label="CallSync Mobile Device Health"
                        description="Shows whether the counselor has linked the Android CallSync app, along with device model, battery exemption, recording verification, and last sync."
                      />
                    </span>
                  </th>
                  <th className="py-1.5 px-3 border-r border-border">
                    <span className="inline-flex items-center gap-1">
                      <span>Last Activity</span>
                      <InfoTip
                        label="Last Activity & Telemetry"
                        description="Most recent authenticated session timestamp and login location recorded for security and attendance auditing."
                      />
                    </span>
                  </th>
                  <th className="py-1.5 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {filteredUsers.map((user) => {
                  const leadCount = user.assigned_count || 0;
                  const maxCapacity = user.max_leads_cap || 500;
                  const percentage = Math.min(100, Math.round((leadCount / maxCapacity) * 100));
                  const isDeactivated = user.status === "inactive";
                  const isCurrentUser = currentUser?.id === user.id;
                  const isPrimaryAdmin = user.id === "usr_admin";
                  const isActionLoading = actionLoadingId === user.id;
                  const teamLeadName = user.team_lead_id
                    ? users.find((u) => u.id === user.team_lead_id)?.name
                    : null;

                  const barColor =
                    percentage >= 90
                      ? "bg-rose-500"
                      : "bg-foreground/80";

                  return (
                    <tr
                      key={user.id}
                      className={`transition-colors hover:bg-muted/20 ${
                        isDeactivated ? "opacity-70 bg-destructive/5" : ""
                      }`}
                    >
                      <td className="py-1.5 px-3 border-r border-border">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div
                            className="w-8 h-8 rounded-md flex items-center justify-center font-semibold text-white text-xs shrink-0"
                            style={{ backgroundColor: isDeactivated ? "#64748b" : user.avatar_color || "#3b82f6" }}
                          >
                            {user.name.charAt(0)}
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="font-medium text-foreground truncate">{user.name}</span>
                              {isCurrentUser && (
                                <Badge variant="outline" className="text-[9px] px-1.5 py-0 border-primary/30 text-primary bg-primary/5">
                                  You
                                </Badge>
                              )}
                              {isDeactivated && (
                                <Badge variant="destructive" className="text-[9px] px-1.5 py-0">
                                  Deactivated
                                </Badge>
                              )}
                            </div>
                            <div className="text-[11px] text-muted-foreground flex items-center gap-1 truncate">
                              <Mail className="w-3 h-3 shrink-0" />
                              <span className="truncate">{user.email}</span>
                            </div>
                          </div>
                        </div>
                      </td>

                      <td className="py-1.5 px-3 border-r border-border">
                        <div className="space-y-0.5">
                          <Badge
                            variant="outline"
                            className="text-[11px] font-medium capitalize rounded-md border-border bg-muted/40"
                          >
                            {user.role === "admin" && <ShieldCheck className="w-3 h-3 mr-1 text-primary" />}
                            {user.role.replace("_", " ")}
                          </Badge>
                          {teamLeadName && (
                            <div className="text-[11px] text-muted-foreground">
                              Reports to <span className="font-medium text-foreground">{teamLeadName}</span>
                            </div>
                          )}
                        </div>
                      </td>

                      <td className="py-1.5 px-3 border-r border-border">
                        <div className="space-y-1 max-w-[220px]">
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="font-mono tabular-nums font-medium text-foreground">
                              {leadCount.toLocaleString()} / {maxCapacity.toLocaleString()}
                            </span>
                            <span className="font-mono tabular-nums text-muted-foreground">{percentage}%</span>
                          </div>
                          <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all ${barColor}`}
                              style={{ width: `${percentage}%` }}
                            />
                          </div>
                        </div>
                      </td>

                      <td className="py-2 px-3 border-r border-border">
                        {(() => {
                          const dev = deviceByUserId.get(user.id);
                          if (!dev) {
                            return (
                              <div className="space-y-0.5">
                                <StatusDotBadge tone="neutral" className="text-[10px]">
                                  Not Configured
                                </StatusDotBadge>
                                <div className="text-[10px] text-muted-foreground">
                                  No CallSync app linked
                                </div>
                              </div>
                            );
                          }
                          const recVerified = dev.recording_enabled && dev.recording_folder_configured;
                          return (
                            <div className="space-y-1.5 min-w-0">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <StatusDotBadge
                                  tone={dev.is_online ? "positive" : "neutral"}
                                  className="text-[10px]"
                                >
                                  {dev.is_online ? "Online" : "Idle"}
                                </StatusDotBadge>
                                <span className="text-[11px] font-semibold text-foreground truncate max-w-[150px]">
                                  {dev.device_model || "Android"}
                                </span>
                                {dev.android_version && (
                                  <span className="text-[10px] text-muted-foreground font-mono">
                                    A{dev.android_version}
                                  </span>
                                )}
                              </div>

                              <div className="flex items-center gap-1 flex-wrap">
                                <span
                                  className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-medium border ${
                                    dev.battery_exempt
                                      ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30"
                                      : "bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30"
                                  }`}
                                >
                                  <BatteryCharging className="w-2.5 h-2.5" />
                                  {dev.battery_exempt ? "Battery OK" : "Battery Restricted"}
                                </span>

                                <span
                                  className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-medium border ${
                                    recVerified
                                      ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30"
                                      : dev.recording_enabled
                                      ? "bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30"
                                      : "bg-muted text-muted-foreground border-border"
                                  }`}
                                >
                                  <Mic className="w-2.5 h-2.5" />
                                  {recVerified
                                    ? "Rec Verified"
                                    : dev.recording_enabled
                                    ? "Rec Folder Missing"
                                    : "Rec Off"}
                                </span>

                                {(dev.pending_calls_count > 0 || dev.pending_recordings_count > 0) && (
                                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-mono bg-amber-500/10 text-amber-700 border border-amber-500/30">
                                    {dev.pending_calls_count || 0}c · {dev.pending_recordings_count || 0}r pending
                                  </span>
                                )}
                              </div>

                              <div className="text-[10px] text-muted-foreground flex items-center gap-2 flex-wrap">
                                {dev.work_sim_label && (
                                  <span className="truncate max-w-[110px]">{dev.work_sim_label}</span>
                                )}
                                {dev.app_version && (
                                  <span className="font-mono">v{dev.app_version}</span>
                                )}
                                {dev.last_sync_at && (
                                  <span className="font-mono tabular-nums">
                                    Sync:{" "}
                                    {new Date(
                                      dev.last_sync_at.includes("T")
                                        ? dev.last_sync_at
                                        : `${dev.last_sync_at.replace(" ", "T")}Z`
                                    ).toLocaleString([], {
                                      month: "short",
                                      day: "numeric",
                                      hour: "2-digit",
                                      minute: "2-digit",
                                    })}
                                  </span>
                                )}
                                {dev.last_error && (
                                  <span
                                    className="inline-flex items-center gap-0.5 text-rose-600"
                                    title={dev.last_error}
                                  >
                                    <AlertTriangle className="w-2.5 h-2.5" />
                                    <span>Error</span>
                                  </span>
                                )}
                              </div>
                            </div>
                          );
                        })()}
                      </td>

                      <td className="py-1.5 px-3 border-r border-border">
                        <div className="space-y-0.5 text-[11px] text-muted-foreground">
                          <div className="flex items-center gap-1 tabular-nums">
                            <Clock className="w-3 h-3 shrink-0" />
                            <span>
                              {user.last_login_at
                                ? new Date(user.last_login_at).toLocaleDateString(undefined, {
                                    month: "short",
                                    day: "numeric",
                                    hour: "2-digit",
                                    minute: "2-digit",
                                  })
                                : "Never signed in"}
                            </span>
                          </div>
                          {user.last_login_location && (
                            <div className="flex items-center gap-1 truncate max-w-[160px]">
                              <MapPin className="w-3 h-3 shrink-0" />
                              <span className="truncate">{user.last_login_location}</span>
                            </div>
                          )}
                        </div>
                      </td>

                      <td className="py-1.5 px-3">
                        <div className="flex items-center justify-end gap-1.5 flex-wrap">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => onFilterByCounselor(user.id, user.name)}
                            className="h-7 rounded-md border-border px-2.5 text-[11px] gap-1 cursor-pointer"
                          >
                            <span>Leads</span>
                            <ArrowRight className="w-3 h-3" />
                          </Button>
                          {canManageTeam && !isPrimaryAdmin && (
                            <div className="inline-flex items-center rounded-md border border-border divide-x divide-border bg-background overflow-hidden">
                              <button
                                type="button"
                                onClick={() => setTargetUserToManage(user)}
                                className="h-7 px-2 text-[11px] font-medium text-foreground hover:bg-muted inline-flex items-center gap-1 cursor-pointer"
                                title="Edit user details, permissions & sessions"
                              >
                                <UserCog className="w-3 h-3 text-muted-foreground" />
                                <span>Edit</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setTargetUserToResetPassword(user);
                                  setNewPasswordInput("");
                                  setPasswordCopied(false);
                                }}
                                className="h-7 px-2 text-[11px] text-foreground hover:bg-muted inline-flex items-center cursor-pointer"
                                title="Reset login password"
                              >
                                <KeyRound className="w-3 h-3 text-muted-foreground" />
                              </button>
                              {isDeactivated ? (
                                <button
                                  type="button"
                                  onClick={() => handleToggleStatus(user.id, "active")}
                                  disabled={isActionLoading}
                                  className="h-7 px-2 text-[11px] font-semibold bg-foreground hover:bg-foreground/90 text-background inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                                  title="Reactivate counselor"
                                >
                                  <UserCheck className="w-3 h-3" />
                                  <span>{isActionLoading ? "..." : "Reactivate"}</span>
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setTargetUserToDeactivate(user)}
                                  disabled={isActionLoading}
                                  className="h-7 px-2 text-[11px] text-destructive hover:bg-destructive/10 inline-flex items-center cursor-pointer disabled:opacity-50"
                                  title="Deactivate counselor"
                                >
                                  <UserX className="w-3 h-3" />
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        /* Counselor Cards Grid */
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredUsers.map((user) => {
          const leadCount = user.assigned_count || 0;
          const maxCapacity = user.max_leads_cap || 500;
          const percentage = Math.min(100, Math.round((leadCount / maxCapacity) * 100));
          const isDeactivated = user.status === "inactive";
          const isCurrentUser = currentUser?.id === user.id;
          const isPrimaryAdmin = user.id === "usr_admin";
          const isActionLoading = actionLoadingId === user.id;

          return (
            <div
              key={user.id}
              className={`bg-card border rounded-lg p-3 shadow-none transition-colors flex flex-col justify-between gap-2.5 group overflow-hidden min-w-0 ${
                isDeactivated
                  ? "border-destructive/30 bg-destructive/5 opacity-90"
                  : "border-border hover:border-foreground/25"
              }`}
            >
              <div className="space-y-2.5 min-w-0">
                {/* Counselor Info Header */}
                <div className="flex items-start gap-2.5 min-w-0">
                  <div
                    className="w-9 h-9 rounded-lg flex items-center justify-center font-bold text-white text-sm shadow-2xs shrink-0"
                    style={{ backgroundColor: isDeactivated ? "#64748b" : user.avatar_color || "#3b82f6" }}
                  >
                    {user.name.charAt(0)}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-1.5">
                      <div className="font-bold text-xs sm:text-sm text-foreground truncate">
                        {user.name}
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {isDeactivated ? (
                          <Badge variant="destructive" className="text-[10px] px-1.5 py-0 h-5 gap-1 font-semibold">
                            <UserX className="w-2.5 h-2.5" />
                            <span>Inactive</span>
                          </Badge>
                        ) : (
                          <StatusDotBadge tone="positive" className="h-5 text-[10px] px-1.5 py-0">
                            Active
                          </StatusDotBadge>
                        )}
                        <Badge variant="outline" className="text-[10px] px-1.5 py-0 h-5 capitalize font-medium">
                          {user.role.replace("_", " ")}
                        </Badge>
                      </div>
                    </div>
                    <div className="text-[11px] text-muted-foreground flex items-center gap-1.5 truncate mt-0.5">
                      <Mail className="w-3 h-3 opacity-70 shrink-0" />
                      <span className="truncate">{user.email}</span>
                    </div>
                  </div>
                </div>

                {/* Workload Progress */}
                <div className="space-y-1.5">
                  <div className="flex justify-between text-xs">
                    <span className="text-muted-foreground font-medium inline-flex items-center gap-1">
                      <span>Active Leads Capacity</span>
                      <InfoTip
                        label="Active Leads Capacity"
                        formula="Assigned Leads / Max Leads Cap (%)"
                        description="Current active lead count against the counselor's maximum capacity limit."
                      />
                    </span>
                    <span className="font-mono font-bold text-foreground">
                      {leadCount.toLocaleString()} / {maxCapacity} ({percentage}%)
                    </span>
                  </div>
                  <Progress value={isDeactivated ? 0 : percentage} className="h-1.5" />
                </div>

                {/* Team Lead Pod Assignment */}
                {user.role !== "admin" && (
                  <div className="flex items-center justify-between gap-2 text-[11px] pt-1">
                    <span className="text-muted-foreground font-medium">Reports To:</span>
                    {canManageTeam ? (
                      <select
                        value={user.team_lead_id || ""}
                        disabled={isActionLoading}
                        onChange={(e) => handleUpdateTeamLead(user.id, e.target.value)}
                        className="h-6 rounded border border-border/80 bg-background px-1.5 text-[11px] text-foreground max-w-[165px]"
                      >
                        <option value="">Unassigned (Admin)</option>
                        {users
                          .filter(
                            (u) =>
                              u.id !== user.id &&
                              u.status === "active" &&
                              ["team_lead", "admin", "senior_counselor"].includes(u.role)
                          )
                          .map((tl) => (
                            <option key={tl.id} value={tl.id}>
                              {tl.name} ({tl.role.replace("_", " ")})
                            </option>
                          ))}
                      </select>
                    ) : (
                      <span className="font-medium text-foreground">
                        {user.team_lead_name || "Admin"}
                      </span>
                    )}
                  </div>
                )}

                {/* Audit & Location Telemetry Box */}
                <div className="pt-2.5 border-t border-border/50 text-xs space-y-1.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-muted-foreground flex items-center gap-1.5">
                      <Clock className="w-3 h-3 opacity-70" />
                      <span>Last Login:</span>
                    </span>
                    <span className="font-medium text-foreground">
                      {user.last_login_at
                        ? new Date(user.last_login_at).toLocaleString("en-IN", {
                            dateStyle: "medium",
                            timeStyle: "short",
                          })
                        : "No login recorded"}
                    </span>
                  </div>

                  {user.last_login_location && (
                    <div className="flex items-center justify-between text-[11px] gap-2">
                      <span className="text-muted-foreground flex items-center gap-1.5 shrink-0">
                        <MapPin className="w-3 h-3 text-primary shrink-0" />
                        <span>Location:</span>
                      </span>
                      <span
                        className="font-mono text-[10px] text-foreground font-medium bg-muted/60 px-1.5 py-0.5 rounded max-w-[180px] truncate"
                        title={user.last_login_location}
                      >
                        {user.last_login_location}
                      </span>
                    </div>
                  )}

                  {isDeactivated && user.deactivated_at && (
                    <div className="p-2 rounded-lg bg-destructive/10 border border-destructive/20 text-destructive text-[11px] flex items-center gap-1.5">
                      <UserX className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">
                        Deactivated by {user.deactivated_by || "Admin"}
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {/* Card Footer: Actions */}
              <div className="pt-2.5 border-t border-border/60 flex flex-wrap items-center justify-between gap-1.5">
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => onFilterByCounselor(user.id, user.name)}
                  className="h-7 px-2 text-[11px] gap-1 text-primary hover:text-primary hover:bg-primary/10 shrink-0"
                  title="View assigned leads"
                >
                  <span>Leads</span>
                  <ArrowRight className="w-3 h-3" />
                </Button>

                {/* Password, Manage & Status Actions */}
                {canManageTeam && (
                  <div className="flex items-center justify-end gap-1.5 ml-auto">
                    {isCurrentUser && (
                      <span className="text-[10px] text-muted-foreground italic px-1">You</span>
                    )}
                    {isPrimaryAdmin && !isCurrentUser && (
                      <span className="text-[10px] text-muted-foreground italic px-1">Protected</span>
                    )}
                    <div className="inline-flex items-center rounded-lg border border-border/80 divide-x divide-border/80 bg-background overflow-hidden">
                      <button
                        type="button"
                        onClick={() => setTargetUserToManage(user)}
                        className="h-7 px-2 text-[11px] font-medium text-foreground hover:bg-muted inline-flex items-center gap-1 cursor-pointer"
                        title="Edit user details, permissions & sessions"
                      >
                        <UserCog className="w-3 h-3 text-muted-foreground" />
                        <span>Edit</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setTargetUserToResetPassword(user);
                          setNewPasswordInput("");
                          setPasswordCopied(false);
                          setShowNewPassword(false);
                        }}
                        className="h-7 px-2 text-[11px] text-foreground hover:bg-muted inline-flex items-center cursor-pointer"
                        title="Set or reset password"
                      >
                        <KeyRound className="w-3 h-3 text-muted-foreground" />
                      </button>
                      {!isCurrentUser && !isPrimaryAdmin && (
                        isDeactivated ? (
                          <button
                            type="button"
                            onClick={() => handleToggleStatus(user.id, "active")}
                            disabled={isActionLoading}
                            className="h-7 px-2 text-[11px] font-semibold bg-foreground hover:bg-foreground/90 text-background inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                            title="Reactivate counselor"
                          >
                            <UserCheck className="w-3 h-3" />
                            <span>{isActionLoading ? "..." : "Reactivate"}</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setTargetUserToDeactivate(user)}
                            disabled={isActionLoading}
                            className="h-7 px-2 text-[11px] text-destructive hover:bg-destructive/10 inline-flex items-center cursor-pointer disabled:opacity-50"
                            title="Deactivate counselor"
                          >
                            <UserX className="w-3 h-3" />
                          </button>
                        )
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          );
        })}
        </div>
      )}
        </>
      )}

      {/* Confirmation Modal for Immediate Session Revocation & Deactivation */}
      <Dialog
        open={!!targetUserToDeactivate}
        onOpenChange={(open) => !open && setTargetUserToDeactivate(null)}
      >
        <DialogContent className="max-w-md p-6 space-y-4">
          <DialogHeader className="space-y-2">
            <div className="w-10 h-10 rounded-full bg-destructive/10 text-destructive flex items-center justify-center">
              <UserX className="w-5 h-5" />
            </div>
            <DialogTitle className="text-lg font-bold text-foreground">
              Deactivate Staff Account?
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground leading-relaxed space-y-2">
              <span>
                Are you sure you want to deactivate{" "}
                <strong className="text-foreground">
                  {targetUserToDeactivate?.name}
                </strong>{" "}
                ({targetUserToDeactivate?.email})?
              </span>
              <br /><br />
              <span className="block p-3 rounded-xl bg-destructive/10 border border-destructive/20 text-destructive text-xs">
                <strong>⚡ Instant Session Revocation:</strong> All active sessions for this counselor will be deleted immediately. Their browser will be instantly logged out and blocked with 401 Unauthorized on their next action.
              </span>
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-2 text-xs">
            <label className="block font-semibold text-foreground">
              Assigned Leads Handling ({targetUserToDeactivate?.assigned_count || 0} leads)
            </label>
            <select
              value={deactivateLeadAction}
              onChange={(e) => setDeactivateLeadAction(e.target.value as any)}
              className="w-full h-9 rounded-xl border border-border bg-background px-2.5 text-xs"
            >
              <option value="leave">Leave leads assigned (keep history)</option>
              <option value="unassign">Move all leads to Unassigned Pool</option>
              <option value="reassign">Reassign all leads to another caller</option>
            </select>
            {deactivateLeadAction === "reassign" && (
              <select
                value={deactivateReassignTo}
                onChange={(e) => setDeactivateReassignTo(e.target.value)}
                className="w-full h-9 rounded-xl border border-border bg-background px-2.5 text-xs"
              >
                <option value="">Select target caller...</option>
                {users
                  .filter((u) => u.id !== targetUserToDeactivate?.id && u.status === "active")
                  .map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name} ({u.role.replace("_", " ")})
                    </option>
                  ))}
              </select>
            )}
          </div>

          <div className="flex justify-end gap-2.5 pt-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setTargetUserToDeactivate(null)}
              className="text-xs"
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              size="sm"
              onClick={() =>
                targetUserToDeactivate &&
                handleToggleStatus(targetUserToDeactivate.id, "inactive")
              }
              disabled={actionLoadingId === targetUserToDeactivate?.id}
              className="text-xs font-bold gap-1.5"
            >
              {actionLoadingId === targetUserToDeactivate?.id
                ? "Terminating Sessions..."
                : "Confirm Deactivation"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* User Management Modal (Profile, Role, Permissions, Sessions & Delete) */}
      <UserManageModal
        user={targetUserToManage}
        allUsers={users}
        currentUser={currentUser}
        onClose={() => setTargetUserToManage(null)}
        onSaved={(msg) => {
          setSuccessMsg(msg);
          setTimeout(() => setSuccessMsg(null), 4000);
          if (onUserUpdated) onUserUpdated();
          else onUserAdded();
        }}
      />

      {/* Reset Password Modal */}
      <Dialog
        open={!!targetUserToResetPassword}
        onOpenChange={(open) => !open && setTargetUserToResetPassword(null)}
      >
        <DialogContent className="max-w-md p-6 space-y-4">
          <DialogHeader className="space-y-2">
            <div className="w-10 h-10 rounded-full bg-muted text-muted-foreground flex items-center justify-center">
              <KeyRound className="w-5 h-5" />
            </div>
            <DialogTitle className="text-lg font-bold text-foreground">
              Set Staff Password
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground leading-relaxed">
              Set a new login password for{" "}
              <strong className="text-foreground">
                {targetUserToResetPassword?.name}
              </strong>{" "}
              ({targetUserToResetPassword?.email}). Any active sessions across their devices will be terminated immediately.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleResetPassword} className="space-y-4 pt-1">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-foreground">
                  New Password (min 6 chars)
                </label>
                <button
                  type="button"
                  onClick={handleGenerateRandomPassword}
                  className="text-xs text-primary hover:underline flex items-center gap-1 cursor-pointer"
                >
                  <Sparkles className="w-3 h-3" />
                  <span>Generate Quick Password</span>
                </button>
              </div>

              <div className="relative">
                <Input
                  type={showNewPassword ? "text" : "password"}
                  value={newPasswordInput}
                  onChange={(e) => setNewPasswordInput(e.target.value)}
                  placeholder="Enter new password..."
                  className="text-xs bg-background pr-16 font-mono"
                  autoFocus
                  required
                />
                <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1">
                  {newPasswordInput && (
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard.writeText(newPasswordInput);
                        setPasswordCopied(true);
                        setTimeout(() => setPasswordCopied(false), 2000);
                      }}
                      className="text-muted-foreground hover:text-foreground cursor-pointer p-1"
                      title="Copy to clipboard"
                    >
                      {passwordCopied ? (
                        <Check className="w-3.5 h-3.5 text-foreground" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setShowNewPassword(!showNewPassword)}
                    className="text-muted-foreground hover:text-foreground cursor-pointer p-1"
                    tabIndex={-1}
                  >
                    {showNewPassword ? (
                      <EyeOff className="w-3.5 h-3.5" />
                    ) : (
                      <Eye className="w-3.5 h-3.5" />
                    )}
                  </button>
                </div>
              </div>
            </div>

            <div className="p-3 rounded-xl bg-muted/50 border border-border/80 text-[11px] text-muted-foreground flex items-center gap-2">
              <Lock className="w-3.5 h-3.5 text-primary shrink-0" />
              <span>Password will be salted and hashed with Scrypt. Share the new credentials with the user securely.</span>
            </div>

            <div className="flex justify-end gap-2.5 pt-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setTargetUserToResetPassword(null)}
                className="text-xs"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={resetPasswordLoading || newPasswordInput.trim().length < 6}
                className="text-xs font-bold gap-1.5 bg-primary text-primary-foreground cursor-pointer"
              >
                {resetPasswordLoading ? "Updating..." : "Update Password"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
