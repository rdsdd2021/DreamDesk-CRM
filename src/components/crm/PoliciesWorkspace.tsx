"use client";

import React, { useState, useEffect, useCallback } from "react";
import { CrmPolicy } from "@/types/crm";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  ShieldCheck,
  ShieldAlert,
  Clock,
  Users,
  CheckCircle2,
  AlertTriangle,
  RotateCcw,
  Sliders,
  Lock,
  Unlock,
  History,
  Save,
  RefreshCw,
  AlertCircle,
  HelpCircle,
  Sparkles,
  Search,
  Check,
} from "lucide-react";

interface PolicyStats {
  totalLockedLeads: number;
  totalProtectedCounselors: number;
  lockDays: number;
  isPolicyEnabled: boolean;
  exemptRoles: string[];
  overridesInLast30Days: number;
}

interface LeadCheckResult {
  isLocked: boolean;
  leadId: number;
  leadCode: string;
  counselorId?: string;
  counselorName?: string;
  lastCallAt?: string;
  daysSinceCall?: number;
  daysRemaining?: number;
  lockDays?: number;
}

export function PoliciesWorkspace() {
  const [policies, setPolicies] = useState<CrmPolicy[]>([]);
  const [stats, setStats] = useState<PolicyStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notification, setNotification] = useState<{ type: "success" | "error"; message: string } | null>(null);

  // Counselor Lock Policy Form State
  const [lockDays, setLockDays] = useState<number>(7);
  const [isCounselorLockEnabled, setIsCounselorLockEnabled] = useState<boolean>(true);

  // Policy Sandbox / Inspector State
  const [inspectorLeadId, setInspectorLeadId] = useState("");
  const [inspecting, setInspecting] = useState(false);
  const [inspectionResult, setInspectionResult] = useState<LeadCheckResult | null>(null);
  const [inspectionError, setInspectionError] = useState<string | null>(null);

  const loadPolicies = useCallback(async () => {
    try {
      setLoading(true);
      const res = await fetch("/api/policies");
      if (!res.ok) throw new Error("Failed to load policy configurations");
      const data = await res.json();

      if (data.policies) {
        setPolicies(data.policies);
        const lockPolicy = data.policies.find((p: CrmPolicy) => p.id === "counselor_lock");
        if (lockPolicy) {
          setIsCounselorLockEnabled(lockPolicy.is_enabled);
          if (lockPolicy.config?.lock_days) {
            setLockDays(lockPolicy.config.lock_days);
          }
        }
      }

      if (data.stats) {
        setStats(data.stats);
      }
    } catch (err: any) {
      console.error("Error loading policies:", err);
      setNotification({ type: "error", message: err.message || "Could not load policies" });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadPolicies();
  }, [loadPolicies]);

  // Handle Save Counselor Lock Policy
  const handleSavePolicy = async () => {
    try {
      setSaving(true);
      setNotification(null);

      const res = await fetch("/api/policies", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: "counselor_lock",
          is_enabled: isCounselorLockEnabled,
          config: {
            lock_days: lockDays,
            exempt_roles: ["admin", "team_lead"],
          },
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to update policy");
      }

      if (data.stats) setStats(data.stats);
      setNotification({
        type: "success",
        message: `Counselor Ownership Lock updated: ${isCounselorLockEnabled ? "Enabled" : "Disabled"}, ${lockDays}-day protection active.`,
      });
      setTimeout(() => setNotification(null), 5000);
    } catch (err: any) {
      setNotification({ type: "error", message: err.message || "Failed to save policy configuration" });
    } finally {
      setSaving(false);
    }
  };

  // Handle Policy Sandbox / Lead Lock Check
  const handleInspectLead = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!inspectorLeadId.trim()) return;

    setInspecting(true);
    setInspectionResult(null);
    setInspectionError(null);

    try {
      const cleanId = inspectorLeadId.trim().replace(/^LD-/i, "");
      const res = await fetch(`/api/policies/check?lead_id=${cleanId}`);
      const data = await res.json();

      if (!res.ok) {
        throw new Error(data.error || "Could not inspect lead");
      }

      setInspectionResult(data.lock);
    } catch (err: any) {
      setInspectionError(err.message || "Failed to check lead lock");
    } finally {
      setInspecting(false);
    }
  };

  return (
    <div className="space-y-3 pb-6 animate-in fade-in duration-300">
      {/* Compact Header */}
      <div className="bg-card border border-border/80 rounded-xl px-4 py-2.5 shadow-2xs flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-7 h-7 rounded-lg bg-blue-600/10 text-blue-600 dark:text-blue-400 flex items-center justify-center border border-blue-500/20 shrink-0">
            <ShieldCheck className="w-4 h-4" />
          </div>
          <h1 className="text-base font-bold tracking-tight text-foreground truncate">
            Governance &amp; Policy System
          </h1>
          <Badge variant="outline" className="text-[10px] bg-blue-500/10 text-blue-600 border-blue-500/30 hidden sm:inline-flex">
            Institutional Guardrails
          </Badge>
        </div>

        <Button
          variant="outline"
          size="sm"
          onClick={loadPolicies}
          disabled={loading}
          className="h-7 text-xs rounded-lg px-2.5"
        >
          <RefreshCw className={`w-3.5 h-3.5 mr-1.5 ${loading ? "animate-spin" : ""}`} />
          Refresh
        </Button>
      </div>

      {/* Toast / Notification */}
      {notification && (
        <div
          className={`px-3 py-2 rounded-xl text-xs flex items-center gap-2 border animate-in slide-in-from-top-2 ${
            notification.type === "success"
              ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/30"
              : "bg-destructive/10 text-destructive border-destructive/30"
          }`}
        >
          {notification.type === "success" ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0 text-destructive" />
          )}
          <span>{notification.message}</span>
        </div>
      )}

      {/* Unified 4-Stat Strip */}
      <div className="bg-card border border-border/80 rounded-xl shadow-2xs grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-border/70 overflow-hidden">
        <div className="py-2 px-3 flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center border border-amber-500/20 shrink-0">
            <Lock className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="text-base font-bold tracking-tight text-foreground tabular-nums leading-tight">
              {stats?.totalLockedLeads ?? "—"}
            </div>
            <div className="text-[11px] font-medium text-muted-foreground truncate">
              Active Call-Locked Leads
            </div>
          </div>
        </div>

        <div className="py-2 px-3 flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-blue-500/10 text-blue-600 dark:text-blue-400 flex items-center justify-center border border-blue-500/20 shrink-0">
            <Users className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="text-base font-bold tracking-tight text-foreground tabular-nums leading-tight">
              {stats?.totalProtectedCounselors ?? "—"}
            </div>
            <div className="text-[11px] font-medium text-muted-foreground truncate">
              Protected Counselors
            </div>
          </div>
        </div>

        <div className="py-2 px-3 flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-purple-500/10 text-purple-600 dark:text-purple-400 flex items-center justify-center border border-purple-500/20 shrink-0">
            <Clock className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="text-base font-bold tracking-tight text-foreground tabular-nums leading-tight">
              {stats?.lockDays ?? lockDays} Days
            </div>
            <div className="text-[11px] font-medium text-muted-foreground truncate">
              Post-Call Ownership Window
            </div>
          </div>
        </div>

        <div className="py-2 px-3 flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center justify-center border border-emerald-500/20 shrink-0">
            <History className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="text-base font-bold tracking-tight text-foreground tabular-nums leading-tight">
              {stats?.overridesInLast30Days ?? 0}
            </div>
            <div className="text-[11px] font-medium text-muted-foreground truncate">
              Admin Overrides (30 Days)
            </div>
          </div>
        </div>
      </div>

      {/* Main Policy Configuration Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start">
        {/* Left Column (2 spans): Primary Policy Configuration */}
        <div className="lg:col-span-2 space-y-3">
          <Card className="border-border/80 shadow-2xs py-0 gap-0">
            <CardHeader className="px-4 py-3 border-b border-border/60">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-primary/10 text-primary flex items-center justify-center border border-primary/20 shrink-0">
                    <ShieldAlert className="w-4 h-4" />
                  </div>
                  <div>
                    <CardTitle className="text-sm font-bold text-foreground flex items-center gap-2">
                      Counselor Ownership Lock Policy
                      {isCounselorLockEnabled ? (
                        <Badge className="bg-emerald-500/10 text-emerald-600 border-emerald-500/30 text-[10px] font-semibold">
                          Active &amp; Enforced
                        </Badge>
                      ) : (
                        <Badge variant="outline" className="text-muted-foreground text-[10px]">
                          Suspended
                        </Badge>
                      )}
                    </CardTitle>
                    <CardDescription className="text-[11px] text-muted-foreground">
                      Prevents leads from being reassigned within the post-call cooldown window.
                    </CardDescription>
                  </div>
                </div>

                {/* Enable/Disable Toggle */}
                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-xs text-muted-foreground font-medium">Status:</span>
                  <button
                    type="button"
                    onClick={() => setIsCounselorLockEnabled(!isCounselorLockEnabled)}
                    className={`relative inline-flex h-5 w-10 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
                      isCounselorLockEnabled ? "bg-primary" : "bg-muted"
                    }`}
                  >
                    <span
                      className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-card shadow-lg ring-0 transition duration-200 ease-in-out ${
                        isCounselorLockEnabled ? "translate-x-5" : "translate-x-0"
                      }`}
                    />
                  </button>
                </div>
              </div>
            </CardHeader>

            <CardContent className="p-4 space-y-4">
              {/* Form Controls */}
              <div className="space-y-3">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5 text-primary" />
                      <span>Cooldown Lock Window (Days)</span>
                    </label>
                    <span className="text-xs font-mono font-bold text-primary px-2 py-0.5 rounded bg-primary/10 border border-primary/20">
                      {lockDays} Days
                    </span>
                  </div>

                  <div className="flex items-center gap-3">
                    <input
                      type="range"
                      min={1}
                      max={30}
                      step={1}
                      value={lockDays}
                      onChange={(e) => setLockDays(Number(e.target.value))}
                      className="w-full h-2 bg-muted rounded-lg appearance-none cursor-pointer accent-primary"
                    />
                    <Input
                      type="number"
                      min={1}
                      max={60}
                      value={lockDays}
                      onChange={(e) => setLockDays(Math.max(1, Number(e.target.value)))}
                      className="w-20 h-8 text-xs font-mono font-bold text-center rounded-lg"
                    />
                  </div>
                  <p className="text-[11px] text-muted-foreground">
                    Recommended: <strong>7 days</strong>. Shorter windows allow earlier recycling; longer windows protect counselor runway.
                  </p>
                </div>

                {/* Exempt Roles Display */}
                <div className="space-y-1.5 pt-2.5 border-t border-border/60">
                  <label className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                    <span>Authorized Override Roles (Emergency Reassignment)</span>
                  </label>
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="secondary" className="text-[11px] font-medium px-2 py-0.5 bg-blue-500/10 text-blue-700 dark:text-blue-300 border border-blue-500/20">
                      System Administrator (admin)
                    </Badge>
                    <Badge variant="secondary" className="text-[11px] font-medium px-2 py-0.5 bg-purple-500/10 text-purple-700 dark:text-purple-300 border border-purple-500/20">
                      Admissions Team Leader (team_lead)
                    </Badge>
                    <span className="text-[11px] text-muted-foreground">
                      (<code>counselor</code>, <code>senior_counselor</code>, <code>telecaller</code> blocked)
                    </span>
                  </div>
                </div>
              </div>

              {/* Save Button */}
              <div className="pt-2.5 flex items-center justify-end gap-3 border-t border-border/60">
                <Button
                  onClick={handleSavePolicy}
                  disabled={saving}
                  size="sm"
                  className="rounded-lg h-8 text-xs font-semibold shadow-xs"
                >
                  <Save className={`w-3.5 h-3.5 mr-1.5 ${saving ? "animate-spin" : ""}`} />
                  {saving ? "Saving Policy..." : "Save Policy Configuration"}
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Right Column (1 span): Live Diagnostic & Lead Policy Inspector Sandbox */}
        <div className="space-y-3">
          <Card className="border-border/80 shadow-2xs py-0 gap-0">
            <CardHeader className="px-4 py-3 border-b border-border/60">
              <CardTitle className="text-sm font-bold text-foreground flex items-center gap-2">
                <Search className="w-4 h-4 text-primary" />
                Policy Lock Inspector Sandbox
              </CardTitle>
              <CardDescription className="text-[11px] text-muted-foreground">
                Check whether a lead is currently locked under ownership protection.
              </CardDescription>
            </CardHeader>

            <CardContent className="p-4 space-y-3">
              <form onSubmit={handleInspectLead} className="space-y-2">
                <label className="text-xs font-semibold text-foreground">
                  Lead ID or Code (e.g. 101 or LD-000101)
                </label>
                <div className="flex gap-2">
                  <Input
                    placeholder="Enter Lead ID..."
                    value={inspectorLeadId}
                    onChange={(e) => setInspectorLeadId(e.target.value)}
                    className="h-8 text-xs rounded-lg"
                  />
                  <Button
                    type="submit"
                    disabled={inspecting || !inspectorLeadId.trim()}
                    size="sm"
                    className="h-8 px-3 rounded-lg shrink-0 text-xs"
                  >
                    {inspecting ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : "Inspect"}
                  </Button>
                </div>
              </form>

              {inspectionError && (
                <div className="p-2.5 rounded-lg bg-destructive/10 text-destructive text-xs border border-destructive/20 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{inspectionError}</span>
                </div>
              )}

              {inspectionResult && (
                <div className="p-3 rounded-xl bg-muted/40 border border-border/60 space-y-2.5 animate-in fade-in">
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-bold text-xs text-foreground">
                      {inspectionResult.leadCode}
                    </span>
                    {inspectionResult.isLocked ? (
                      <Badge className="bg-amber-500/10 text-amber-600 border-amber-500/30 text-[10px] flex items-center gap-1 font-semibold">
                        <Lock className="w-3 h-3" /> Call Locked
                      </Badge>
                    ) : (
                      <Badge className="bg-emerald-500/10 text-emerald-600 border-emerald-500/30 text-[10px] flex items-center gap-1 font-semibold">
                        <Unlock className="w-3 h-3" /> Reassignment Open
                      </Badge>
                    )}
                  </div>

                  <div className="space-y-1 text-xs">
                    <div className="flex justify-between py-0.5 border-b border-border/40">
                      <span className="text-muted-foreground">Assigned Counselor:</span>
                      <span className="font-semibold text-foreground">
                        {inspectionResult.counselorName || "Unassigned"}
                      </span>
                    </div>

                    {inspectionResult.lastCallAt && (
                      <div className="flex justify-between py-0.5 border-b border-border/40">
                        <span className="text-muted-foreground">Last Call Logged:</span>
                        <span className="font-medium text-foreground">
                          {new Date(inspectionResult.lastCallAt).toLocaleDateString()} (
                          {inspectionResult.daysSinceCall}d ago)
                        </span>
                      </div>
                    )}

                    {inspectionResult.isLocked && (
                      <div className="flex justify-between py-0.5 border-b border-border/40">
                        <span className="text-muted-foreground">Lock Remaining:</span>
                        <span className="font-bold text-amber-600 dark:text-amber-400">
                          {inspectionResult.daysRemaining} Day(s) Left
                        </span>
                      </div>
                    )}
                  </div>

                  <div
                    className={`p-2 rounded-lg text-[11px] leading-relaxed ${
                      inspectionResult.isLocked
                        ? "bg-amber-500/10 text-amber-800 dark:text-amber-300 border border-amber-500/20"
                        : "bg-emerald-500/10 text-emerald-800 dark:text-emerald-300 border border-emerald-500/20"
                    }`}
                  >
                    {inspectionResult.isLocked ? (
                      <>
                        <strong>Reassignment Restricted:</strong> Only Admins or Team Leaders can reassign this lead; regular counselors receive a 403 policy block.
                      </>
                    ) : (
                      <>
                        <strong>Eligible for Reassignment:</strong> Lead has not been contacted or has passed the {inspectionResult.lockDays || 7}-day lock window.
                      </>
                    )}
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Collapsible Governance Reference Drawer */}
      <details className="bg-card border border-border/80 rounded-xl shadow-2xs group">
        <summary className="px-4 py-2.5 text-xs font-semibold text-foreground cursor-pointer flex items-center justify-between list-none">
          <span className="flex items-center gap-2">
            <HelpCircle className="w-3.5 h-3.5 text-primary" />
            <span>Rule Mechanics, Active Guardrails &amp; Best Practices</span>
          </span>
          <span className="text-[11px] text-muted-foreground font-normal group-open:hidden">
            Click to expand reference
          </span>
        </summary>
        <div className="px-4 pb-3.5 pt-2 border-t border-border/60 grid grid-cols-1 md:grid-cols-3 gap-3 text-[11px] text-muted-foreground leading-relaxed">
          <div className="p-2.5 rounded-lg bg-muted/40 border border-border/50 space-y-1">
            <div className="font-semibold text-foreground flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-primary" />
              <span>Rule Mechanics ({lockDays}d Lock)</span>
            </div>
            <p>
              Logging a call or outcome locks the lead to that counselor for <strong className="text-foreground">{lockDays} days</strong>. Standard counselors are blocked from reassigning; Admin/Team Lead overrides are audit-logged.
            </p>
          </div>
          <div className="p-2.5 rounded-lg bg-muted/40 border border-border/50 space-y-1">
            <div className="font-semibold text-foreground flex items-center justify-between">
              <span className="flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                <span>Counselor Scope Isolation</span>
              </span>
              <Badge className="bg-emerald-500/10 text-emerald-600 border-emerald-500/30 text-[10px]">Active</Badge>
            </div>
            <p>
              Counselors can only view and manage leads assigned to their user ID, preventing cross-pipeline leakage.
            </p>
          </div>
          <div className="p-2.5 rounded-lg bg-muted/40 border border-border/50 space-y-1">
            <div className="font-semibold text-foreground flex items-center justify-between">
              <span className="flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-blue-600" />
                <span>Anti-Duplicate Ingestion Guard</span>
              </span>
              <Badge className="bg-blue-500/10 text-blue-600 border-blue-500/30 text-[10px]">Active</Badge>
            </div>
            <p>
              Prevents duplicate student leads across CSV imports and manual intake via normalized phone and email matching.
            </p>
          </div>
        </div>
      </details>
    </div>
  );
}
