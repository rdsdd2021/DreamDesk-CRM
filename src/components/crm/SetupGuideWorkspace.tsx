"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  Circle,
  Compass,
  RefreshCw,
  Building2,
  Users,
  SlidersHorizontal,
  Target,
  MessageSquare,
  Sparkles,
  Upload,
  ArrowRight,
  Copy,
  Check,
  Terminal,
  Save,
  Loader2,
  ChevronDown,
  ChevronUp,
  KeyRound,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";

interface SetupChecklist {
  usersCount: number;
  counselorsCount: number;
  schemaCount: number;
  campaignsCount: number;
  dispositionsCount: number;
  leadsCount: number;
  whatsapp: {
    provider: string;
    isConnected: boolean;
    displayPhoneNumber: string | null;
    hasEvolutionUrl: boolean;
    hasMetaToken: boolean;
    hasKapsoKey: boolean;
  };
  ai: {
    isEnabled: boolean;
    hasGeminiKey: boolean;
    hasKnowledgeBase: boolean;
    model: string;
  };
}

interface CrmSettings {
  org_name: string;
  default_country_code: string;
  timezone: string;
  guide_dismissed: number;
  updated_at?: string;
}

interface SetupGuideWorkspaceProps {
  onNavigateView: (view: string) => void;
  onOrgNameChange?: (orgName: string) => void;
  currentUserId?: string;
}

const DOCKER_CMD = "docker compose up -d --build";
const ENV_SNIPPET = `# Optional Server Boot Defaults (all CRM, WhatsApp & AI settings can be configured in the UI above)
NODE_ENV=production
PORT=3000
DATABASE_DIR=./data
SESSION_EXPIRY_DAYS=7`;

export function SetupGuideWorkspace({
  onNavigateView,
  onOrgNameChange,
  currentUserId,
}: SetupGuideWorkspaceProps) {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [settings, setSettings] = useState<CrmSettings>({
    org_name: "DreamDesk CRM",
    default_country_code: "+91",
    timezone: "Asia/Kolkata",
    guide_dismissed: 0,
  });
  const [checklist, setChecklist] = useState<SetupChecklist | null>(null);

  const [orgName, setOrgName] = useState("DreamDesk CRM");
  const [countryCode, setCountryCode] = useState("+91");
  const [timezone, setTimezone] = useState("Asia/Kolkata");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // Inline expandable panels
  const [showPasswordPanel, setShowPasswordPanel] = useState(false);
  const [newPassword, setNewPassword] = useState("");
  const [savingPassword, setSavingPassword] = useState(false);

  const [showWaPanel, setShowWaPanel] = useState(false);
  const [waProvider, setWaProvider] = useState<"evolution" | "meta">("evolution");
  const [evoUrl, setEvoUrl] = useState("");
  const [evoKey, setEvoKey] = useState("");
  const [evoInstance, setEvoInstance] = useState("dreamdesk");
  const [metaToken, setMetaToken] = useState("");
  const [metaPhoneId, setMetaPhoneId] = useState("");
  const [metaWabaId, setMetaWabaId] = useState("");
  const [metaWebhookSecret, setMetaWebhookSecret] = useState("");
  const [savingWa, setSavingWa] = useState(false);

  const [showAiPanel, setShowAiPanel] = useState(false);
  const [aiEnabled, setAiEnabled] = useState(true);
  const [geminiKey, setGeminiKey] = useState("");
  const [aiModel, setAiModel] = useState("gemini-2.5-flash");
  const [aiTone, setAiTone] = useState("Warm, helpful, concise admissions counselor");
  const [aiKnowledgeBase, setAiKnowledgeBase] = useState("");
  const [savingAi, setSavingAi] = useState(false);

  const showNotice = (type: "success" | "error", text: string) => {
    setNotice({ type, text });
    setTimeout(() => setNotice((prev) => (prev?.text === text ? null : prev)), 3500);
  };

  const fetchSetup = useCallback(async () => {
    setLoading(true);
    try {
      const [setupRes, waRes, aiRes] = await Promise.all([
        fetch("/api/setup", { cache: "no-store" }),
        fetch("/api/whatsapp/settings", { cache: "no-store" }),
        fetch("/api/whatsapp/ai-settings", { cache: "no-store" }),
      ]);

      const data = await setupRes.json();
      if (!setupRes.ok) throw new Error(data.error || "Failed to load setup status");
      if (data.settings) {
        setSettings(data.settings);
        setOrgName(data.settings.org_name || "DreamDesk CRM");
        setCountryCode(data.settings.default_country_code || "+91");
        setTimezone(data.settings.timezone || "Asia/Kolkata");
      }
      if (data.checklist) {
        setChecklist(data.checklist);
      }

      if (waRes.ok) {
        const waData = await waRes.json();
        const s = waData?.settings;
        if (s) {
          setWaProvider(s.provider === "meta" ? "meta" : "evolution");
          setEvoUrl(s.evolution_api_url || "");
          setEvoInstance(s.evolution_instance || "dreamdesk");
          setMetaPhoneId(s.phone_number_id || "");
          setMetaWabaId(s.business_account_id || "");
        }
      }

      if (aiRes.ok) {
        const aiData = await aiRes.json();
        const a = aiData?.settings;
        if (a) {
          setAiEnabled(Boolean(a.is_enabled));
          setAiModel(a.model || "gemini-2.5-flash");
          setAiTone(a.tone || "Warm, helpful, concise admissions counselor");
          setAiKnowledgeBase(a.knowledge_base || "");
        }
      }
    } catch (err: any) {
      showNotice("error", err?.message || "Could not load setup checklist");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchSetup();
  }, [fetchSetup]);

  const handleSaveOrg = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!orgName.trim()) {
      showNotice("error", "Organization name is required.");
      return;
    }
    setSaving(true);
    try {
      const res = await fetch("/api/setup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          org_name: orgName.trim(),
          default_country_code: countryCode.trim() || "+91",
          timezone: timezone.trim() || "Asia/Kolkata",
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save organization settings");
      setSettings(data.settings);
      onOrgNameChange?.(data.settings.org_name);
      showNotice("success", "Organization settings saved.");
    } catch (err: any) {
      showNotice("error", err?.message || "Failed to save settings");
    } finally {
      setSaving(false);
    }
  };

  const handleUpdatePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUserId) {
      showNotice("error", "Unable to detect current user ID.");
      return;
    }
    if (newPassword.trim().length < 6) {
      showNotice("error", "Password must be at least 6 characters.");
      return;
    }
    setSavingPassword(true);
    try {
      const res = await fetch("/api/users", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "reset_password",
          userId: currentUserId,
          newPassword: newPassword.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to update password");
      setNewPassword("");
      setShowPasswordPanel(false);
      showNotice("success", "Admin password updated successfully.");
    } catch (err: any) {
      showNotice("error", err?.message || "Failed to update password");
    } finally {
      setSavingPassword(false);
    }
  };

  const handleSaveWa = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingWa(true);
    try {
      const payload: Record<string, any> = { provider: waProvider };
      if (waProvider === "evolution") {
        payload.evolution_api_url = evoUrl.trim();
        payload.evolution_instance = evoInstance.trim() || "dreamdesk";
        if (evoKey.trim()) payload.evolution_api_key = evoKey.trim();
      } else {
        payload.phone_number_id = metaPhoneId.trim();
        payload.business_account_id = metaWabaId.trim();
        if (metaToken.trim()) payload.meta_access_token = metaToken.trim();
        if (metaWebhookSecret.trim()) payload.webhook_secret = metaWebhookSecret.trim();
      }
      const res = await fetch("/api/whatsapp/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save WhatsApp settings");
      setEvoKey("");
      setMetaToken("");
      setMetaWebhookSecret("");
      showNotice("success", "WhatsApp settings saved. Open WhatsApp Setup to scan QR or verify webhook.");
      fetchSetup();
    } catch (err: any) {
      showNotice("error", err?.message || "Failed to save WhatsApp settings");
    } finally {
      setSavingWa(false);
    }
  };

  const handleSaveAi = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingAi(true);
    try {
      const payload: Record<string, any> = {
        is_enabled: aiEnabled,
        model: aiModel.trim() || "gemini-2.5-flash",
        tone: aiTone.trim(),
        knowledge_base: aiKnowledgeBase,
      };
      if (geminiKey.trim()) payload.gemini_api_key = geminiKey.trim();
      const res = await fetch("/api/whatsapp/ai-settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save AI settings");
      setGeminiKey("");
      showNotice("success", "Gemini AI & Knowledge Base settings saved.");
      fetchSetup();
    } catch (err: any) {
      showNotice("error", err?.message || "Failed to save AI settings");
    } finally {
      setSavingAi(false);
    }
  };

  const handleCopy = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      showNotice("success", "Copied to clipboard");
      setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      showNotice("error", "Copy failed");
    }
  };

  const stepStates = useMemo(() => {
    const step1 = Boolean(
      settings.org_name && settings.org_name.trim() !== "" && settings.org_name !== "DreamDesk CRM"
    );
    const step2 = Boolean(checklist && checklist.counselorsCount > 0);
    const step3 = Boolean(checklist && checklist.schemaCount >= 3);
    const step4 = Boolean(checklist && checklist.campaignsCount > 0 && checklist.dispositionsCount > 0);
    const step5 = Boolean(checklist?.whatsapp?.isConnected);
    const step6 = Boolean(checklist?.ai?.hasGeminiKey && checklist?.ai?.hasKnowledgeBase);
    const step7 = Boolean(checklist && checklist.leadsCount > 0);
    const items = [step1, step2, step3, step4, step5, step6, step7];
    const completed = items.filter(Boolean).length;
    return {
      items,
      completed,
      total: 7,
      pct: Math.round((completed / 7) * 100),
    };
  }, [settings, checklist]);

  const providerLabel = useMemo(() => {
    const p = checklist?.whatsapp?.provider;
    if (p === "evolution") return "Evolution API (QR)";
    if (p === "meta") return "Direct Meta Cloud API";
    if (p === "kapso") return "Kapso";
    return p || "Evolution API (QR)";
  }, [checklist]);

  return (
    <div className="h-full overflow-y-auto bg-background p-4 sm:p-6">
      <div className="max-w-5xl mx-auto space-y-6">
        {notice && (
          <div
            className={`rounded-lg border px-3.5 py-2.5 text-xs font-medium ${
              notice.type === "error"
                ? "border-destructive/40 bg-destructive/10 text-destructive"
                : "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
            }`}
          >
            {notice.text}
          </div>
        )}

        {/* Progress Header */}
        <div className="rounded-xl border border-border/80 bg-card p-5 shadow-xs">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <div className="h-8 w-8 rounded-lg bg-primary/10 text-primary flex items-center justify-center">
                  <Compass className="w-4 h-4" />
                </div>
                <h1 className="text-lg font-bold tracking-tight text-foreground">
                  CRM Setup & Self-Service Configurator
                </h1>
                <Badge variant="outline" className="text-[11px] font-semibold">
                  {stepStates.completed} / {stepStates.total} Configured
                </Badge>
              </div>
              <p className="text-xs text-muted-foreground">
                Everything is configurable directly from the UI — no code or `.env` edits needed. Follow these 7 steps to customize your CRM.
              </p>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={fetchSetup}
              disabled={loading}
              className="gap-1.5 self-start sm:self-auto"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
              Refresh Status
            </Button>
          </div>

          <div className="mt-4">
            <div className="h-2 w-full rounded-full bg-muted overflow-hidden">
              <div
                className="h-full bg-primary transition-all duration-300"
                style={{ width: `${stepStates.pct}%` }}
              />
            </div>
          </div>
        </div>

        {/* Step 1: Organization & Defaults (Inline Form) */}
        <div className="rounded-xl border border-border/80 bg-card p-5 shadow-xs space-y-4">
          <div className="flex items-start gap-3">
            {stepStates.items[0] ? (
              <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0 mt-0.5" />
            ) : (
              <Circle className="w-5 h-5 text-muted-foreground shrink-0 mt-0.5" />
            )}
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <Building2 className="w-4 h-4 text-primary" />
                <h2 className="text-sm font-semibold">1. Organization & Regional Defaults</h2>
                <Badge variant={stepStates.items[0] ? "default" : "secondary"} className="text-[10px]">
                  {stepStates.items[0] ? "Customized" : "Using Default"}
                </Badge>
              </div>
              <p className="text-xs text-muted-foreground mt-1">
                Set your institution or company name (updates the sidebar), default phone country code (used for imports & WhatsApp), and timezone.
              </p>
            </div>
          </div>

          <form onSubmit={handleSaveOrg} className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
            <div className="space-y-1">
              <label className="text-[11px] font-medium text-muted-foreground">
                Institution / Company Name
              </label>
              <Input
                value={orgName}
                onChange={(e) => setOrgName(e.target.value)}
                placeholder="e.g. Apex Admissions"
                className="h-9 text-xs"
              />
            </div>
            <div className="space-y-1">
              <label className="text-[11px] font-medium text-muted-foreground">
                Default Country Code
              </label>
              <Input
                value={countryCode}
                onChange={(e) => setCountryCode(e.target.value)}
                placeholder="+91"
                className="h-9 text-xs"
              />
            </div>
            <div className="space-y-1">
              <label className="text-[11px] font-medium text-muted-foreground">
                Timezone
              </label>
              <Input
                value={timezone}
                onChange={(e) => setTimezone(e.target.value)}
                placeholder="Asia/Kolkata"
                className="h-9 text-xs"
              />
            </div>
            <div className="sm:col-span-3 flex justify-end">
              <Button type="submit" size="sm" disabled={saving} className="gap-1.5">
                {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                Save Organization Defaults
              </Button>
            </div>
          </form>
        </div>

        {/* Steps 2 - 7 Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Step 2: Team & Counselors */}
          <div className="rounded-xl border border-border/80 bg-card p-5 shadow-xs flex flex-col justify-between gap-4">
            <div className="space-y-3">
              <div className="flex items-start gap-2.5">
                {stepStates.items[1] ? (
                  <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0 mt-0.5" />
                ) : (
                  <Circle className="w-5 h-5 text-muted-foreground shrink-0 mt-0.5" />
                )}
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <Users className="w-4 h-4 text-indigo-500" />
                    <h3 className="text-sm font-semibold">2. Team & Admin Security</h3>
                    <Badge variant="outline" className="text-[10px]">
                      {checklist ? `${checklist.usersCount} users • ${checklist.counselorsCount} counselors` : "Loading..."}
                    </Badge>
                  </div>
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    Create Team Lead & Counselor logins, set capacity caps, and update your default Admin password.
                  </p>
                </div>
              </div>

              {showPasswordPanel && (
                <form onSubmit={handleUpdatePassword} className="rounded-lg border border-border/70 bg-muted/30 p-3 space-y-2">
                  <label className="text-[11px] font-medium text-muted-foreground block">
                    New Admin Password (min 6 characters)
                  </label>
                  <div className="flex gap-2">
                    <Input
                      type="password"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="Enter new password"
                      className="h-8 text-xs"
                    />
                    <Button type="submit" size="sm" disabled={savingPassword} className="h-8 text-xs shrink-0">
                      {savingPassword ? "Saving..." : "Update"}
                    </Button>
                  </div>
                </form>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setShowPasswordPanel((v) => !v)}
                className="justify-between text-xs"
              >
                <span className="flex items-center gap-1.5">
                  <KeyRound className="w-3.5 h-3.5" />
                  Admin Password
                </span>
                {showPasswordPanel ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => onNavigateView("team")}
                className="justify-between text-xs"
              >
                <span>Open Team</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Button>
            </div>
          </div>

          {/* Step 3: Lead Fields (Schema) */}
          <div className="rounded-xl border border-border/80 bg-card p-5 shadow-xs flex flex-col justify-between gap-4">
            <div className="space-y-2">
              <div className="flex items-start gap-2.5">
                {stepStates.items[2] ? (
                  <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0 mt-0.5" />
                ) : (
                  <Circle className="w-5 h-5 text-muted-foreground shrink-0 mt-0.5" />
                )}
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <SlidersHorizontal className="w-4 h-4 text-emerald-500" />
                    <h3 className="text-sm font-semibold">3. Lead Fields (Dynamic Schema)</h3>
                    <Badge variant="outline" className="text-[10px]">
                      {checklist ? `${checklist.schemaCount} visible fields` : "Loading..."}
                    </Badge>
                  </div>
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    Add custom columns (e.g., Course, State, 12th Score, Intake Year), mark required fields, and control what counselors see.
                  </p>
                </div>
              </div>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => onNavigateView("fields")}
              className="w-full justify-between text-xs"
            >
              <span>Open Dynamic Schema Studio</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Button>
          </div>

          {/* Step 4: Campaigns & Call Outcomes */}
          <div className="rounded-xl border border-border/80 bg-card p-5 shadow-xs flex flex-col justify-between gap-4">
            <div className="space-y-2">
              <div className="flex items-start gap-2.5">
                {stepStates.items[3] ? (
                  <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0 mt-0.5" />
                ) : (
                  <Circle className="w-5 h-5 text-muted-foreground shrink-0 mt-0.5" />
                )}
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <Target className="w-4 h-4 text-blue-500" />
                    <h3 className="text-sm font-semibold">4. Campaigns & Call Outcomes</h3>
                    <Badge variant="outline" className="text-[10px]">
                      {checklist
                        ? `${checklist.campaignsCount} campaigns • ${checklist.dispositionsCount} dispositions`
                        : "Loading..."}
                    </Badge>
                  </div>
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    Define your lead sources/campaigns and configure call dispositions, sub-dispositions, and follow-up SOP rules.
                  </p>
                </div>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => onNavigateView("campaigns")}
                className="justify-between text-xs"
              >
                <span>Campaigns</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => onNavigateView("dispositions")}
                className="justify-between text-xs"
              >
                <span>Playbook</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Button>
            </div>
          </div>

          {/* Step 7: Import Leads & Go Live */}
          <div className="rounded-xl border border-border/80 bg-card p-5 shadow-xs flex flex-col justify-between gap-4">
            <div className="space-y-2">
              <div className="flex items-start gap-2.5">
                {stepStates.items[6] ? (
                  <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0 mt-0.5" />
                ) : (
                  <Circle className="w-5 h-5 text-muted-foreground shrink-0 mt-0.5" />
                )}
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <Upload className="w-4 h-4 text-amber-500" />
                    <h3 className="text-sm font-semibold">7. Import Leads & Go Live</h3>
                    <Badge variant="outline" className="text-[10px]">
                      {checklist ? `${checklist.leadsCount.toLocaleString()} leads in CRM` : "Loading..."}
                    </Badge>
                  </div>
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    Upload any CSV export. DreamDesk automatically maps columns, normalizes phone numbers using your country code, and skips duplicates.
                  </p>
                </div>
              </div>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => onNavigateView("import")}
              className="w-full justify-between text-xs"
            >
              <span>Open Batch CSV Import</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Button>
          </div>
        </div>

        {/* Step 5: Inline WhatsApp Configurator */}
        <div className="rounded-xl border border-border/80 bg-card p-5 shadow-xs space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="flex items-start gap-2.5">
              {stepStates.items[4] ? (
                <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0 mt-0.5" />
              ) : (
                <Circle className="w-5 h-5 text-muted-foreground shrink-0 mt-0.5" />
              )}
              <div className="space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <MessageSquare className="w-4 h-4 text-emerald-500" />
                  <h3 className="text-sm font-semibold">5. WhatsApp Integration</h3>
                  <Badge variant={checklist?.whatsapp?.isConnected ? "default" : "secondary"} className="text-[10px]">
                    {providerLabel} • {checklist?.whatsapp?.isConnected ? "Connected" : "Not Connected"}
                  </Badge>
                </div>
                <p className="text-xs text-muted-foreground">
                  Choose <strong>Evolution API (Free QR, No Limits)</strong> or <strong>Direct Meta Cloud API</strong> and save credentials right here.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <Button
                variant="outline"
                size="sm"
                onClick={() => setShowWaPanel((v) => !v)}
                className="text-xs gap-1.5"
              >
                {showWaPanel ? "Hide Form" : "Configure Here"}
                {showWaPanel ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => onNavigateView("whatsapp")}
                className="text-xs gap-1.5"
              >
                <span>Open Inbox / QR</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Button>
            </div>
          </div>

          {showWaPanel && (
            <form onSubmit={handleSaveWa} className="rounded-lg border border-border/70 bg-muted/20 p-4 space-y-3">
              <div className="flex gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant={waProvider === "evolution" ? "default" : "outline"}
                  onClick={() => setWaProvider("evolution")}
                  className="text-xs"
                >
                  Evolution API (QR, Free)
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={waProvider === "meta" ? "default" : "outline"}
                  onClick={() => setWaProvider("meta")}
                  className="text-xs"
                >
                  Direct Meta Cloud API
                </Button>
              </div>

              {waProvider === "evolution" ? (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="space-y-1">
                    <label className="text-[11px] font-medium text-muted-foreground">Evolution API URL</label>
                    <Input
                      value={evoUrl}
                      onChange={(e) => setEvoUrl(e.target.value)}
                      placeholder="http://evolution-api:8080"
                      className="h-8 text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-medium text-muted-foreground">Evolution API Key</label>
                    <Input
                      type="password"
                      value={evoKey}
                      onChange={(e) => setEvoKey(e.target.value)}
                      placeholder="Leave blank to keep existing"
                      className="h-8 text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-medium text-muted-foreground">Instance Name</label>
                    <Input
                      value={evoInstance}
                      onChange={(e) => setEvoInstance(e.target.value)}
                      placeholder="dreamdesk"
                      className="h-8 text-xs"
                    />
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-[11px] font-medium text-muted-foreground">Meta Permanent Access Token</label>
                    <Input
                      type="password"
                      value={metaToken}
                      onChange={(e) => setMetaToken(e.target.value)}
                      placeholder="Leave blank to keep existing"
                      className="h-8 text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-medium text-muted-foreground">Phone Number ID</label>
                    <Input
                      value={metaPhoneId}
                      onChange={(e) => setMetaPhoneId(e.target.value)}
                      placeholder="e.g. 123456789012345"
                      className="h-8 text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-medium text-muted-foreground">WhatsApp Business Account ID (WABA)</label>
                    <Input
                      value={metaWabaId}
                      onChange={(e) => setMetaWabaId(e.target.value)}
                      placeholder="e.g. 987654321098765"
                      className="h-8 text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] font-medium text-muted-foreground">Webhook Verify Secret</label>
                    <Input
                      type="password"
                      value={metaWebhookSecret}
                      onChange={(e) => setMetaWebhookSecret(e.target.value)}
                      placeholder="Leave blank to keep existing"
                      className="h-8 text-xs"
                    />
                  </div>
                </div>
              )}

              <div className="flex justify-end">
                <Button type="submit" size="sm" disabled={savingWa} className="gap-1.5 text-xs">
                  {savingWa ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                  Save WhatsApp Config
                </Button>
              </div>
            </form>
          )}
        </div>

        {/* Step 6: Inline Gemini AI Copilot Configurator */}
        <div className="rounded-xl border border-border/80 bg-card p-5 shadow-xs space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="flex items-start gap-2.5">
              {stepStates.items[5] ? (
                <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0 mt-0.5" />
              ) : (
                <Circle className="w-5 h-5 text-muted-foreground shrink-0 mt-0.5" />
              )}
              <div className="space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <Sparkles className="w-4 h-4 text-violet-500" />
                  <h3 className="text-sm font-semibold">6. Gemini AI Copilot & Knowledge Base</h3>
                  <Badge variant="outline" className="text-[10px]">
                    {checklist?.ai?.hasGeminiKey ? "API Key Set" : "Key Missing"} •{" "}
                    {checklist?.ai?.hasKnowledgeBase ? "KB Ready" : "KB Empty"}
                  </Badge>
                </div>
                <p className="text-xs text-muted-foreground">
                  Paste your Gemini API key and institution courses/fees/FAQs right here to power AI replies and the CRM Copilot.
                </p>
              </div>
            </div>

            <Button
              variant="outline"
              size="sm"
              onClick={() => setShowAiPanel((v) => !v)}
              className="text-xs gap-1.5 self-start sm:self-auto"
            >
              {showAiPanel ? "Hide Form" : "Configure Here"}
              {showAiPanel ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </Button>
          </div>

          {showAiPanel && (
            <form onSubmit={handleSaveAi} className="rounded-lg border border-border/70 bg-muted/20 p-4 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-muted-foreground">Gemini API Key</label>
                  <Input
                    type="password"
                    value={geminiKey}
                    onChange={(e) => setGeminiKey(e.target.value)}
                    placeholder="Leave blank to keep existing"
                    className="h-8 text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-muted-foreground">Gemini Model</label>
                  <Input
                    value={aiModel}
                    onChange={(e) => setAiModel(e.target.value)}
                    placeholder="gemini-2.5-flash"
                    className="h-8 text-xs"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] font-medium text-muted-foreground">Counselor Tone</label>
                  <Input
                    value={aiTone}
                    onChange={(e) => setAiTone(e.target.value)}
                    placeholder="Warm, helpful admissions counselor"
                    className="h-8 text-xs"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-medium text-muted-foreground">
                  Institution Knowledge Base (courses, fees, eligibility, campus info)
                </label>
                <textarea
                  value={aiKnowledgeBase}
                  onChange={(e) => setAiKnowledgeBase(e.target.value)}
                  rows={4}
                  placeholder="Paste your programs, fee structure, scholarship rules, and FAQs here..."
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-ring"
                />
              </div>

              <div className="flex items-center justify-between gap-2">
                <label className="flex items-center gap-2 text-xs text-muted-foreground cursor-pointer">
                  <input
                    type="checkbox"
                    checked={aiEnabled}
                    onChange={(e) => setAiEnabled(e.target.checked)}
                    className="rounded border-input"
                  />
                  Enable AI Copilot & Auto-Draft
                </label>
                <Button type="submit" size="sm" disabled={savingAi} className="gap-1.5 text-xs">
                  {savingAi ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                  Save AI Config
                </Button>
              </div>
            </form>
          )}
        </div>

        {/* Optional Server Boot Reference */}
        <div className="rounded-xl border border-border/80 bg-card p-5 shadow-xs space-y-3">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2">
              <Terminal className="w-4 h-4 text-primary" />
              <h2 className="text-sm font-semibold">Server Boot Only (Optional)</h2>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => handleCopy("docker", DOCKER_CMD)}
              className="h-7 text-[11px] gap-1.5"
            >
              {copiedKey === "docker" ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
              Copy Docker Command
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            You do <strong>not</strong> need to edit code or `.env` files to configure DreamDesk CRM — everything above is saved in SQLite from the UI. This snippet is only for first-time server boot.
          </p>
          <div className="relative">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => handleCopy("env", ENV_SNIPPET)}
              className="absolute top-2 right-2 h-7 text-[11px] gap-1"
            >
              {copiedKey === "env" ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
              Copy
            </Button>
            <pre className="rounded-lg bg-muted/60 border border-border/60 p-3.5 text-[11px] font-mono overflow-x-auto text-foreground/90 leading-relaxed">
              {ENV_SNIPPET}
            </pre>
          </div>
        </div>
      </div>
    </div>
  );
}
