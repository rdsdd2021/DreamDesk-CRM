"use client";

import React, { useMemo, useState } from "react";
import { WhatsAppSettings, WhatsAppTemplate } from "@/types/crm";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  CheckCircle2,
  Circle,
  Copy,
  Check,
  ExternalLink,
  Loader2,
  RefreshCw,
  Send,
  ShieldCheck,
  ArrowRight,
  ArrowLeft,
  Webhook,
  KeyRound,
  Smartphone,
  Sparkles,
} from "lucide-react";

interface MetaWabaSetupWizardProps {
  settings: WhatsAppSettings;
  onChangeSettings: (next: WhatsAppSettings) => void;
  webhookUrl: string;
  templates: WhatsAppTemplate[];
  onRefreshSettings: () => Promise<void> | void;
  onShowToast?: (text: string, type: "success" | "error") => void;
}

const STEPS = [
  { id: 1, title: "1. Meta App" },
  { id: 2, title: "2. Phone & WABA ID" },
  { id: 3, title: "3. Token & Verify" },
  { id: 4, title: "4. Webhook" },
  { id: 5, title: "5. Test & Templates" },
];

export function MetaWabaSetupWizard({
  settings,
  onChangeSettings,
  webhookUrl,
  templates,
  onRefreshSettings,
  onShowToast,
}: MetaWabaSetupWizardProps) {
  const [step, setStep] = useState<number>(1);
  const [saving, setSaving] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [verifyResult, setVerifyResult] = useState<{
    ok: boolean;
    message: string;
    details?: {
      verifiedName?: string | null;
      displayPhoneNumber?: string | null;
      qualityRating?: string | null;
      wabaOk?: boolean;
      wabaError?: string | null;
    };
  } | null>(null);

  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [checkingWebhook, setCheckingWebhook] = useState(false);

  const [syncingTemplates, setSyncingTemplates] = useState(false);
  const [syncedCount, setSyncedCount] = useState<number | null>(null);

  const [testPhone, setTestPhone] = useState("");
  const [testTemplate, setTestTemplate] = useState("hello_world");
  const [testText, setTestText] = useState("Hello from DreamDesk CRM! Your Meta WABA is connected.");
  const [sendingTest, setSendingTest] = useState(false);
  const [testSendResult, setTestSendResult] = useState<{ ok: boolean; text: string } | null>(null);

  const copyText = (key: string, value: string) => {
    navigator.clipboard.writeText(value);
    setCopiedField(key);
    onShowToast?.("Copied to clipboard", "success");
    setTimeout(() => setCopiedField(null), 1800);
  };

  const saveSettings = async (override?: Partial<WhatsAppSettings>) => {
    setSaving(true);
    try {
      const payload = { ...settings, ...override, provider: "meta_direct" as const };
      const res = await fetch("/api/whatsapp/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save Meta settings");
      if (data.settings) onChangeSettings(data.settings);
      return true;
    } catch (err: any) {
      onShowToast?.(err?.message || "Failed to save settings", "error");
      return false;
    } finally {
      setSaving(false);
    }
  };

  const handleVerifyMeta = async () => {
    setVerifying(true);
    setVerifyResult(null);
    try {
      const saved = await saveSettings();
      if (!saved) return;
      const res = await fetch("/api/whatsapp/settings", { method: "PUT" });
      const data = await res.json();
      setVerifyResult(data);
      if (res.ok && data.ok) {
        onShowToast?.(data.message || "Meta WABA verified!", "success");
        await onRefreshSettings();
      } else {
        onShowToast?.(data.message || "Verification failed", "error");
      }
    } catch (err: any) {
      setVerifyResult({ ok: false, message: err?.message || "Verification error" });
    } finally {
      setVerifying(false);
    }
  };

  const handleCheckWebhook = async () => {
    setCheckingWebhook(true);
    try {
      await onRefreshSettings();
      onShowToast?.("Refreshed webhook verification status", "success");
    } finally {
      setCheckingWebhook(false);
    }
  };

  const handleSyncTemplates = async () => {
    setSyncingTemplates(true);
    try {
      const res = await fetch("/api/whatsapp/templates/sync", { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Template sync failed");
      setSyncedCount(Number(data.synced || 0));
      onShowToast?.(`Synced ${data.synced || 0} template(s) from Meta`, "success");
      await onRefreshSettings();
    } catch (err: any) {
      onShowToast?.(err?.message || "Failed to sync templates", "error");
    } finally {
      setSyncingTemplates(false);
    }
  };

  const handleSendTest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!testPhone.trim()) {
      onShowToast?.("Enter your WhatsApp phone number with country code (e.g. +9198XXXXXXXX)", "error");
      return;
    }
    setSendingTest(true);
    setTestSendResult(null);
    try {
      const isTemplate = testTemplate !== "__text__";
      const res = await fetch("/api/whatsapp/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          isTemplate
            ? {
                to_phone: testPhone.trim(),
                message_type: "template",
                template_name: testTemplate,
                language_code: "en_US",
                body: `[Test Template: ${testTemplate}]`,
              }
            : {
                to_phone: testPhone.trim(),
                message_type: "text",
                body: testText.trim(),
              }
        ),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to send test message");
      const wamid = data?.message?.external_message_id || data?.message?.kapso_message_id || "sent";
      setTestSendResult({ ok: true, text: `Delivered to Meta Graph API (ID: ${wamid})` });
      onShowToast?.("Test WhatsApp message sent!", "success");
    } catch (err: any) {
      setTestSendResult({ ok: false, text: err?.message || "Send failed" });
      onShowToast?.(err?.message || "Send failed", "error");
    } finally {
      setSendingTest(false);
    }
  };

  const stepDone = useMemo(() => {
    const s2 = Boolean(settings.phone_number_id && settings.business_account_id);
    const s3 = Boolean(settings.has_meta_token || (settings.meta_access_token && !settings.meta_access_token.includes("••••")));
    const s4 = Boolean(settings.last_webhook_at);
    const s5 = Boolean(templates.length > 0 || testSendResult?.ok);
    return { 1: true, 2: s2, 3: s3 && settings.is_connected, 4: s4, 5: s5 };
  }, [settings, templates.length, testSendResult]);

  const effectiveVerifyToken =
    settings.webhook_secret && !settings.webhook_secret.includes("••••")
      ? settings.webhook_secret
      : settings.webhook_secret || "dreamdesk_wa_verify_2026";

  return (
    <div className="space-y-4">
      {/* Stepper Pills */}
      <div className="flex flex-wrap gap-1.5">
        {STEPS.map((s) => {
          const active = step === s.id;
          const done = stepDone[s.id as keyof typeof stepDone];
          return (
            <button
              key={s.id}
              type="button"
              onClick={() => setStep(s.id)}
              className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border transition-all cursor-pointer ${
                active
                  ? "border-emerald-600 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                  : done
                  ? "border-emerald-500/30 bg-emerald-500/5 text-foreground"
                  : "border-border bg-background text-muted-foreground hover:text-foreground"
              }`}
            >
              {done && s.id > 1 ? (
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
              ) : (
                <Circle className="w-3 h-3 shrink-0 opacity-60" />
              )}
              <span>{s.title}</span>
            </button>
          );
        })}
      </div>

      {/* STEP 1 */}
      {step === 1 && (
        <div className="rounded-xl border border-border/80 bg-muted/20 p-4 space-y-3 text-xs">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="font-bold text-sm text-foreground">Step 1: Create a Meta App &amp; Add WhatsApp</div>
            <a
              href="https://developers.facebook.com/apps/"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-emerald-600 hover:underline font-semibold"
            >
              <span>Open Meta Developers</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
          <ol className="list-decimal list-inside space-y-1.5 text-muted-foreground leading-relaxed">
            <li>
              Go to <strong>developers.facebook.com → My Apps → Create App</strong> (choose <strong>Business</strong> type).
            </li>
            <li>
              Scroll down to <strong>Add products to your app</strong>, find <strong>WhatsApp</strong>, and click <strong>Set Up</strong>.
            </li>
            <li>
              Select your existing <strong>Meta Business Portfolio</strong> (where your WABA / phone number lives).
            </li>
          </ol>
          <div className="rounded-lg bg-background border border-border/60 p-2.5 text-[11px] text-muted-foreground">
            Already have a Meta App &amp; WABA from before? You can skip straight to Step 2.
          </div>
          <div className="flex justify-end">
            <Button type="button" size="sm" onClick={() => setStep(2)} className="h-8 text-xs gap-1.5">
              <span>Next: Phone &amp; WABA IDs</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Button>
          </div>
        </div>
      )}

      {/* STEP 2 */}
      {step === 2 && (
        <div className="rounded-xl border border-border/80 bg-muted/20 p-4 space-y-3 text-xs">
          <div className="flex items-center gap-2 font-bold text-sm text-foreground">
            <Smartphone className="w-4 h-4 text-emerald-600" />
            <span>Step 2: Copy Phone Number ID &amp; WABA ID</span>
          </div>
          <p className="text-muted-foreground leading-relaxed">
            In Meta Developers, open <strong>WhatsApp → API Setup</strong> (left sidebar). Select your business phone number in the dropdown and copy both IDs below:
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="font-semibold text-foreground">Phone Number ID *</label>
              <Input
                value={settings.phone_number_id || ""}
                onChange={(e) => onChangeSettings({ ...settings, phone_number_id: e.target.value })}
                placeholder="e.g. 914726425066695"
                className="h-9 text-xs font-mono"
              />
            </div>
            <div className="space-y-1">
              <label className="font-semibold text-foreground">WhatsApp Business Account ID (WABA) *</label>
              <Input
                value={settings.business_account_id || ""}
                onChange={(e) => onChangeSettings({ ...settings, business_account_id: e.target.value })}
                placeholder="e.g. 1935684570732729"
                className="h-9 text-xs font-mono"
              />
            </div>
            <div className="space-y-1 sm:col-span-2">
              <label className="font-semibold text-foreground">Display Phone Number (Optional)</label>
              <Input
                value={settings.display_phone_number || ""}
                onChange={(e) => onChangeSettings({ ...settings, display_phone_number: e.target.value })}
                placeholder="+91 98XXXXXXXX (auto-filled during verification)"
                className="h-9 text-xs font-mono"
              />
            </div>
          </div>

          <div className="flex justify-between pt-1">
            <Button type="button" size="sm" variant="outline" onClick={() => setStep(1)} className="h-8 text-xs gap-1">
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back</span>
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={saving}
              onClick={async () => {
                if (await saveSettings()) {
                  onShowToast?.("IDs saved", "success");
                  setStep(3);
                }
              }}
              className="h-8 text-xs gap-1.5"
            >
              <span>{saving ? "Saving..." : "Save & Next: Permanent Token"}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Button>
          </div>
        </div>
      )}

      {/* STEP 3 */}
      {step === 3 && (
        <div className="rounded-xl border border-border/80 bg-muted/20 p-4 space-y-3 text-xs">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2 font-bold text-sm text-foreground">
              <KeyRound className="w-4 h-4 text-emerald-600" />
              <span>Step 3: Permanent System User Token &amp; Verify</span>
            </div>
            <a
              href="https://business.facebook.com/settings/system-users"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-emerald-600 hover:underline font-semibold"
            >
              <span>Open System Users</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>

          <ol className="list-decimal list-inside space-y-1 text-muted-foreground leading-relaxed">
            <li>
              Click <strong>Add</strong> to create a System User (Role: <strong>Admin</strong>) — or select an existing one.
            </li>
            <li>
              Click <strong>Assign Assets</strong> → assign both your <strong>App</strong> (Full Control) and your <strong>WhatsApp Account</strong>.
            </li>
            <li>
              Click <strong>Generate New Token</strong> → choose your App → set Expiration to <strong>Never</strong> → check{" "}
              <code className="px-1 rounded bg-muted">whatsapp_business_messaging</code> and{" "}
              <code className="px-1 rounded bg-muted">whatsapp_business_management</code>.
            </li>
          </ol>

          <div className="space-y-1">
            <label className="font-semibold text-foreground">Meta Permanent Access Token *</label>
            <Input
              type="password"
              value={settings.meta_access_token || ""}
              onChange={(e) => onChangeSettings({ ...settings, meta_access_token: e.target.value })}
              placeholder="EAA... (paste your permanent System User token)"
              className="h-9 text-xs font-mono"
            />
          </div>

          {verifyResult && (
            <div
              className={`rounded-lg border p-3 space-y-1.5 ${
                verifyResult.ok
                  ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-900 dark:text-emerald-200"
                  : "border-rose-500/40 bg-rose-500/10 text-rose-800 dark:text-rose-200"
              }`}
            >
              <div className="font-semibold flex items-center gap-1.5">
                {verifyResult.ok ? <ShieldCheck className="w-4 h-4 text-emerald-600" /> : null}
                <span>{verifyResult.message}</span>
              </div>
              {verifyResult.details && (
                <div className="flex flex-wrap gap-2 pt-1 text-[11px]">
                  {verifyResult.details.verifiedName && (
                    <Badge variant="outline">Business: {verifyResult.details.verifiedName}</Badge>
                  )}
                  {verifyResult.details.displayPhoneNumber && (
                    <Badge variant="outline">Phone: {verifyResult.details.displayPhoneNumber}</Badge>
                  )}
                  {verifyResult.details.qualityRating && (
                    <Badge variant="outline">Quality: {verifyResult.details.qualityRating}</Badge>
                  )}
                  <Badge variant="outline">
                    WABA Templates: {verifyResult.details.wabaOk ? "Verified" : verifyResult.details.wabaError || "Not verified"}
                  </Badge>
                </div>
              )}
            </div>
          )}

          <div className="flex justify-between pt-1 flex-wrap gap-2">
            <Button type="button" size="sm" variant="outline" onClick={() => setStep(2)} className="h-8 text-xs gap-1">
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back</span>
            </Button>
            <div className="flex gap-2">
              <Button
                type="button"
                size="sm"
                variant="default"
                disabled={verifying || saving}
                onClick={handleVerifyMeta}
                className="h-8 text-xs bg-emerald-600 hover:bg-emerald-700 text-white gap-1.5"
              >
                {verifying ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ShieldCheck className="w-3.5 h-3.5" />}
                <span>Save &amp; Verify with Meta</span>
              </Button>
              <Button type="button" size="sm" variant="outline" onClick={() => setStep(4)} className="h-8 text-xs gap-1">
                <span>Next: Webhook</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* STEP 4 */}
      {step === 4 && (
        <div className="rounded-xl border border-border/80 bg-muted/20 p-4 space-y-3 text-xs">
          <div className="flex items-center gap-2 font-bold text-sm text-foreground">
            <Webhook className="w-4 h-4 text-emerald-600" />
            <span>Step 4: Connect Webhook (Inbound Messages &amp; Ticks)</span>
          </div>

          <ol className="list-decimal list-inside space-y-1 text-muted-foreground leading-relaxed">
            <li>
              Enter or keep the <strong>Verify Token</strong> below and click <strong>Save Verify Token</strong> first.
            </li>
            <li>
              In <strong>Meta Developers → WhatsApp → Configuration → Webhook → Edit</strong>, paste the <strong>Callback URL</strong> and <strong>Verify Token</strong>, then click <strong>Verify and Save</strong>.
            </li>
            <li>
              Under <strong>Webhook fields</strong>, click <strong>Manage</strong> and subscribe to{" "}
              <code className="px-1 rounded bg-muted">messages</code>.
            </li>
          </ol>

          <div className="space-y-2">
            <div className="space-y-1">
              <label className="font-semibold text-foreground">1. Callback URL (Paste in Meta)</label>
              <div className="flex gap-2">
                <code className="flex-1 bg-background border border-border rounded-lg px-2.5 py-1.5 font-mono text-[11px] truncate">
                  {webhookUrl}
                </code>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => copyText("cb", webhookUrl)}
                  className="h-8 text-xs gap-1"
                >
                  {copiedField === "cb" ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>Copy</span>
                </Button>
              </div>
            </div>

            <div className="space-y-1">
              <label className="font-semibold text-foreground">2. Webhook Verify Token</label>
              <div className="flex gap-2">
                <Input
                  value={settings.webhook_secret || ""}
                  onChange={(e) => onChangeSettings({ ...settings, webhook_secret: e.target.value })}
                  placeholder="e.g. dreamdesk_wa_verify_2026"
                  className="h-8 text-xs font-mono"
                />
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => copyText("vt", effectiveVerifyToken)}
                  className="h-8 text-xs gap-1"
                >
                  {copiedField === "vt" ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>Copy</span>
                </Button>
                <Button
                  type="button"
                  size="sm"
                  disabled={saving}
                  onClick={async () => {
                    const val = settings.webhook_secret?.trim() || "dreamdesk_wa_verify_2026";
                    if (await saveSettings({ webhook_secret: val })) {
                      onShowToast?.("Verify token saved", "success");
                    }
                  }}
                  className="h-8 text-xs shrink-0"
                >
                  Save Token
                </Button>
              </div>
            </div>
          </div>

          <div className="rounded-lg border border-border/70 bg-background p-3 flex items-center justify-between gap-2 flex-wrap">
            <div className="space-y-0.5">
              <div className="font-semibold text-foreground">Live Webhook Verification Status</div>
              <div className="text-[11px] text-muted-foreground">
                {settings.last_webhook_at
                  ? `Verified (${settings.last_webhook_event || "ping"}) at ${new Date(settings.last_webhook_at).toLocaleString()}`
                  : "Waiting for Meta Verify & Save ping (your CRM must be reachable via HTTPS on the internet)."}
              </div>
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={checkingWebhook}
              onClick={handleCheckWebhook}
              className="h-8 text-xs gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${checkingWebhook ? "animate-spin" : ""}`} />
              <span>Check Webhook Status</span>
            </Button>
          </div>

          <div className="flex justify-between pt-1">
            <Button type="button" size="sm" variant="outline" onClick={() => setStep(3)} className="h-8 text-xs gap-1">
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back</span>
            </Button>
            <Button type="button" size="sm" onClick={() => setStep(5)} className="h-8 text-xs gap-1.5">
              <span>Next: Test &amp; Templates</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Button>
          </div>
        </div>
      )}

      {/* STEP 5 */}
      {step === 5 && (
        <div className="rounded-xl border border-border/80 bg-muted/20 p-4 space-y-4 text-xs">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2 font-bold text-sm text-foreground">
              <Sparkles className="w-4 h-4 text-emerald-600" />
              <span>Step 5: Sync Templates &amp; Send Test Message</span>
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={syncingTemplates}
              onClick={handleSyncTemplates}
              className="h-8 text-xs gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncingTemplates ? "animate-spin" : ""}`} />
              <span>{syncingTemplates ? "Syncing..." : "Sync Templates from Meta"}</span>
            </Button>
          </div>

          {syncedCount !== null && (
            <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-emerald-800 dark:text-emerald-200 font-medium">
              Synced {syncedCount} template(s) from your WABA!
            </div>
          )}

          <form onSubmit={handleSendTest} className="rounded-lg border border-border/70 bg-background p-3.5 space-y-3">
            <div className="font-semibold text-foreground">Send a Real Test WhatsApp Message</div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <label className="text-[11px] font-medium text-muted-foreground">Recipient WhatsApp Number *</label>
                <Input
                  value={testPhone}
                  onChange={(e) => setTestPhone(e.target.value)}
                  placeholder="+9198XXXXXXXX"
                  className="h-8 text-xs font-mono"
                />
              </div>
              <div className="space-y-1">
                <label className="text-[11px] font-medium text-muted-foreground">Message / Template</label>
                <select
                  value={testTemplate}
                  onChange={(e) => setTestTemplate(e.target.value)}
                  className="w-full h-8 rounded-md border border-input bg-background px-2 text-xs"
                >
                  <option value="hello_world">Meta Default: hello_world (Template)</option>
                  {templates.map((t) => (
                    <option key={t.id} value={t.name}>
                      Template: {t.name} ({t.status})
                    </option>
                  ))}
                  <option value="__text__">Free-form Text (only if 24h window open)</option>
                </select>
              </div>
            </div>

            {testTemplate === "__text__" && (
              <Input
                value={testText}
                onChange={(e) => setTestText(e.target.value)}
                className="h-8 text-xs"
              />
            )}

            {testSendResult && (
              <div
                className={`rounded-md px-3 py-2 text-[11px] font-medium ${
                  testSendResult.ok
                    ? "bg-emerald-500/10 text-emerald-800 dark:text-emerald-200 border border-emerald-500/30"
                    : "bg-rose-500/10 text-rose-800 dark:text-rose-200 border border-rose-500/30"
                }`}
              >
                {testSendResult.text}
              </div>
            )}

            <div className="flex justify-between items-center">
              <Button type="button" size="sm" variant="outline" onClick={() => setStep(4)} className="h-8 text-xs gap-1">
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Back</span>
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={sendingTest}
                className="h-8 text-xs bg-emerald-600 hover:bg-emerald-700 text-white gap-1.5"
              >
                {sendingTest ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                <span>{sendingTest ? "Sending..." : "Send Test Message"}</span>
              </Button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
