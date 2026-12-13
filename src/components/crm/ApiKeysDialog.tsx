"use client";

import React, { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  KeyRound,
  Webhook,
  Plus,
  Copy,
  Check,
  Trash2,
  ExternalLink,
  Send,
  ChevronDown,
  ChevronUp,
} from "lucide-react";

interface ApiKeyItem {
  id: string;
  name: string;
  key_prefix: string;
  user_id: string;
  user_name?: string;
  user_role?: string;
  is_active: number;
  last_used_at?: string | null;
  created_at: string;
}

interface DeliveryLogItem {
  id: number;
  event: string;
  status: number;
  attempt: number;
  payload_preview?: string | null;
  response_preview?: string | null;
  created_at: string;
}

interface WebhookItem {
  id: string;
  name: string;
  url: string;
  events: string[];
  payload_mode: "rich" | "full_360" | "custom";
  payload_sections: string[];
  is_active: number;
  last_status?: number | null;
  last_triggered_at?: string | null;
  created_at: string;
  recent_deliveries?: DeliveryLogItem[];
}

const AVAILABLE_EVENTS = [
  { id: "lead.created", label: "Lead Created" },
  { id: "lead.updated", label: "Lead Updated" },
  { id: "lead.deleted", label: "Lead Deleted" },
  { id: "lead.assigned", label: "Lead Assigned" },
  { id: "disposition.logged", label: "Disposition Logged" },
  { id: "stage.changed", label: "Stage Changed" },
  { id: "callback.scheduled", label: "Callback Scheduled" },
  { id: "call.synced", label: "Call Synced" },
  { id: "whatsapp.received", label: "WhatsApp Received" },
];

const PAYLOAD_SECTIONS = [
  { id: "lead", label: "Lead Profile & Attributes" },
  { id: "event", label: "Raw Event Data" },
  { id: "disposition", label: "Disposition & Notes" },
  { id: "call", label: "Matched Call & Recording" },
  { id: "assigned_user", label: "Assigned Caller" },
  { id: "campaign", label: "Campaign" },
  { id: "activities", label: "Timeline History (25)" },
  { id: "calls", label: "All Calls (25)" },
  { id: "tasks", label: "Follow-up Tasks" },
  { id: "whatsapp", label: "WhatsApp Messages" },
];

interface ApiKeysDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function ApiKeysDialog({ open, onOpenChange }: ApiKeysDialogProps) {
  const [tab, setTab] = useState<"keys" | "webhooks">("keys");

  // API Keys state
  const [keys, setKeys] = useState<ApiKeyItem[]>([]);
  const [loadingKeys, setLoadingKeys] = useState(false);
  const [keyName, setKeyName] = useState("");
  const [creatingKey, setCreatingKey] = useState(false);
  const [newRawKey, setNewRawKey] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  // Webhooks state
  const [webhooks, setWebhooks] = useState<WebhookItem[]>([]);
  const [loadingHooks, setLoadingHooks] = useState(false);
  const [hookName, setHookName] = useState("");
  const [hookUrl, setHookUrl] = useState("");
  const [hookSecret, setHookSecret] = useState("");
  const [hookEvents, setHookEvents] = useState<string[]>([
    "lead.created",
    "disposition.logged",
    "stage.changed",
    "call.synced",
  ]);
  const [payloadMode, setPayloadMode] = useState<"rich" | "full_360" | "custom">("rich");
  const [payloadSections, setPayloadSections] = useState<string[]>([
    "lead",
    "event",
    "disposition",
    "call",
    "assigned_user",
    "campaign",
  ]);
  const [creatingHook, setCreatingHook] = useState(false);
  const [testingHookId, setTestingHookId] = useState<string | null>(null);
  const [expandedLogsId, setExpandedLogsId] = useState<string | null>(null);

  const loadKeys = async () => {
    setLoadingKeys(true);
    try {
      const res = await fetch("/api/api-keys", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setKeys(Array.isArray(data.keys) ? data.keys : []);
      }
    } finally {
      setLoadingKeys(false);
    }
  };

  const loadWebhooks = async () => {
    setLoadingHooks(true);
    try {
      const res = await fetch("/api/webhooks", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setWebhooks(Array.isArray(data.webhooks) ? data.webhooks : []);
      }
    } finally {
      setLoadingHooks(false);
    }
  };

  useEffect(() => {
    if (open) {
      setNewRawKey(null);
      loadKeys();
      loadWebhooks();
    }
  }, [open]);

  const handleCreateKey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!keyName.trim()) return;
    setCreatingKey(true);
    try {
      const res = await fetch("/api/api-keys", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: keyName.trim() }),
      });
      const data = await res.json();
      if (res.ok && data.key?.raw_key) {
        setNewRawKey(data.key.raw_key);
        setKeyName("");
        loadKeys();
      }
    } finally {
      setCreatingKey(false);
    }
  };

  const handleRevokeKey = async (id: string) => {
    const res = await fetch(`/api/api-keys?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    if (res.ok) setKeys((prev) => prev.filter((k) => k.id !== id));
  };

  const handleCopy = (val: string) => {
    navigator.clipboard.writeText(val);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const toggleEvent = (ev: string) => {
    setHookEvents((prev) => (prev.includes(ev) ? prev.filter((x) => x !== ev) : [...prev, ev]));
  };

  const toggleSection = (sec: string) => {
    setPayloadSections((prev) => (prev.includes(sec) ? prev.filter((x) => x !== sec) : [...prev, sec]));
  };

  const handleCreateWebhook = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hookName.trim() || !hookUrl.trim()) return;
    setCreatingHook(true);
    try {
      const res = await fetch("/api/webhooks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: hookName.trim(),
          url: hookUrl.trim(),
          secret: hookSecret.trim() || undefined,
          events: hookEvents.length > 0 ? hookEvents : ["*"],
          payload_mode: payloadMode,
          payload_sections: payloadSections,
        }),
      });
      if (res.ok) {
        setHookName("");
        setHookUrl("");
        setHookSecret("");
        loadWebhooks();
      }
    } finally {
      setCreatingHook(false);
    }
  };

  const handleDeleteWebhook = async (id: string) => {
    const res = await fetch(`/api/webhooks?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    if (res.ok) setWebhooks((prev) => prev.filter((w) => w.id !== id));
  };

  const handleTestWebhook = async (id: string) => {
    setTestingHookId(id);
    try {
      await fetch("/api/webhooks", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id }),
      });
      loadWebhooks();
    } finally {
      setTestingHookId(null);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl w-[calc(100%-1.5rem)] rounded-2xl p-0 overflow-hidden">
        <DialogHeader className="px-5 py-4 border-b border-border/60 bg-muted/30 text-left space-y-2.5">
          <div className="flex items-center justify-between gap-2 pr-6">
            <DialogTitle className="text-base font-bold flex items-center gap-2">
              {tab === "keys" ? (
                <KeyRound className="w-4 h-4 text-primary" />
              ) : (
                <Webhook className="w-4 h-4 text-primary" />
              )}
              <span>API Keys &amp; Outbound Webhooks</span>
            </DialogTitle>
            <a
              href="/api/docs"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
            >
              <span>Open Scalar Docs</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>
          <DialogDescription className="text-xs text-muted-foreground">
            Connect n8n, Zapier, Make, or custom backends using API keys and customizable real-time webhook payloads.
          </DialogDescription>

          <div className="flex items-center gap-1.5 pt-0.5">
            <button
              type="button"
              onClick={() => setTab("keys")}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer flex items-center gap-1.5 ${
                tab === "keys"
                  ? "bg-primary text-primary-foreground"
                  : "bg-background border border-border/70 text-muted-foreground hover:text-foreground"
              }`}
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span>API Keys ({keys.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setTab("webhooks")}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer flex items-center gap-1.5 ${
                tab === "webhooks"
                  ? "bg-primary text-primary-foreground"
                  : "bg-background border border-border/70 text-muted-foreground hover:text-foreground"
              }`}
            >
              <Webhook className="w-3.5 h-3.5" />
              <span>Webhooks ({webhooks.length})</span>
            </button>
          </div>
        </DialogHeader>

        <div className="p-5 space-y-4 max-h-[75vh] overflow-y-auto">
          {tab === "keys" ? (
            <>
              <form onSubmit={handleCreateKey} className="flex gap-2">
                <Input
                  value={keyName}
                  onChange={(e) => setKeyName(e.target.value)}
                  placeholder="Key name (e.g. n8n Lead Sync)"
                  className="h-9 text-xs"
                />
                <Button type="submit" size="sm" disabled={creatingKey || !keyName.trim()} className="h-9 px-3 text-xs gap-1 shrink-0">
                  <Plus className="w-3.5 h-3.5" />
                  <span>{creatingKey ? "Creating..." : "Create Key"}</span>
                </Button>
              </form>

              {newRawKey && (
                <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3 space-y-2">
                  <div className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                    Copy your new API key now — it won&apos;t be shown again:
                  </div>
                  <div className="flex items-center gap-2">
                    <code className="flex-1 text-[11px] font-mono bg-background border border-border rounded px-2.5 py-1.5 break-all">
                      {newRawKey}
                    </code>
                    <Button type="button" size="sm" variant="outline" onClick={() => handleCopy(newRawKey)} className="h-8 px-2.5 shrink-0 gap-1">
                      {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                      <span className="text-xs">{copied ? "Copied" : "Copy"}</span>
                    </Button>
                  </div>
                  <div className="text-[10px] text-muted-foreground font-mono">
                    Header: Authorization: Bearer {newRawKey.slice(0, 14)}... &nbsp;or&nbsp; X-API-Key: ...
                  </div>
                </div>
              )}

              <div className="space-y-2">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Active Keys ({keys.length})
                </div>
                {loadingKeys ? (
                  <div className="text-xs text-muted-foreground py-4 text-center">Loading keys...</div>
                ) : keys.length === 0 ? (
                  <div className="text-xs text-muted-foreground py-4 text-center border border-dashed border-border/70 rounded-xl">
                    No external API keys created yet.
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    {keys.map((k) => (
                      <div
                        key={k.id}
                        className="flex items-center justify-between gap-2 rounded-lg border border-border/70 bg-card px-3 py-2"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-xs font-semibold text-foreground">{k.name}</span>
                            <Badge variant="outline" className="text-[10px] h-4 px-1.5 font-mono">
                              {k.key_prefix}•••
                            </Badge>
                            {k.user_role && (
                              <Badge variant="secondary" className="text-[10px] h-4 px-1.5 capitalize">
                                {k.user_role}
                              </Badge>
                            )}
                          </div>
                          <div className="text-[10px] text-muted-foreground">
                            {k.last_used_at ? `Last used: ${k.last_used_at}` : "Never used"}
                          </div>
                        </div>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          onClick={() => handleRevokeKey(k.id)}
                          className="h-7 w-7 text-muted-foreground hover:text-rose-600 shrink-0"
                          title="Revoke API key"
                         aria-label="Revoke API key">
                          <Trash2 className="w-3.5 h-3.5" />
                        </Button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          ) : (
            <>
              <form onSubmit={handleCreateWebhook} className="space-y-3 rounded-xl border border-border/70 bg-muted/20 p-3.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <Input
                    value={hookName}
                    onChange={(e) => setHookName(e.target.value)}
                    placeholder="Webhook name (e.g. n8n Alerts)"
                    className="h-8 text-xs bg-background"
                  />
                  <Input
                    value={hookSecret}
                    onChange={(e) => setHookSecret(e.target.value)}
                    placeholder="HMAC Secret (optional)"
                    className="h-8 text-xs bg-background"
                  />
                </div>
                <Input
                  value={hookUrl}
                  onChange={(e) => setHookUrl(e.target.value)}
                  placeholder="https://automate.assistt.in/webhook/dreamdesk"
                  className="h-8 text-xs bg-background font-mono"
                />

                <div className="space-y-1">
                  <div className="text-[10px] font-semibold text-muted-foreground">Payload Format:</div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {[
                      { id: "rich", label: "Rich Full-Lead", desc: "Lead + Disposition + Call + Owner" },
                      { id: "full_360", label: "Full 360° Bundle", desc: "+ Timeline, Tasks & WhatsApp" },
                      { id: "custom", label: "Custom Sections", desc: "Pick exact sections" },
                    ].map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setPayloadMode(m.id as any)}
                        className={`p-2 rounded-lg border text-left transition-colors cursor-pointer ${
                          payloadMode === m.id
                            ? "border-primary bg-primary/10 text-foreground"
                            : "border-border/70 bg-background text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        <div className="text-[11px] font-bold">{m.label}</div>
                        <div className="text-[10px] opacity-80">{m.desc}</div>
                      </button>
                    ))}
                  </div>
                </div>

                {payloadMode === "custom" && (
                  <div className="space-y-1">
                    <div className="text-[10px] font-semibold text-muted-foreground">Include Sections:</div>
                    <div className="flex flex-wrap gap-1.5">
                      {PAYLOAD_SECTIONS.map((sec) => {
                        const active = payloadSections.includes(sec.id);
                        return (
                          <button
                            key={sec.id}
                            type="button"
                            onClick={() => toggleSection(sec.id)}
                            className={`px-2 py-0.5 rounded text-[10px] font-medium border transition-colors cursor-pointer ${
                              active
                                ? "border-emerald-500/50 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                                : "border-border/70 bg-background text-muted-foreground"
                            }`}
                          >
                            {sec.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div className="space-y-1">
                  <div className="text-[10px] font-semibold text-muted-foreground">Subscribe to Events:</div>
                  <div className="flex flex-wrap gap-1.5">
                    {AVAILABLE_EVENTS.map((ev) => {
                      const active = hookEvents.includes(ev.id);
                      return (
                        <button
                          key={ev.id}
                          type="button"
                          onClick={() => toggleEvent(ev.id)}
                          className={`px-2 py-1 rounded-md text-[10px] font-semibold border transition-colors cursor-pointer ${
                            active
                              ? "border-primary bg-primary/15 text-primary"
                              : "border-border/70 bg-background text-muted-foreground hover:text-foreground"
                          }`}
                        >
                          {ev.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="flex justify-end">
                  <Button
                    type="submit"
                    size="sm"
                    disabled={creatingHook || !hookName.trim() || !hookUrl.trim()}
                    className="h-8 px-3 text-xs gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{creatingHook ? "Adding..." : "Add Webhook"}</span>
                  </Button>
                </div>
              </form>

              <div className="space-y-2">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Registered Webhooks ({webhooks.length})
                </div>
                {loadingHooks ? (
                  <div className="text-xs text-muted-foreground py-4 text-center">Loading webhooks...</div>
                ) : webhooks.length === 0 ? (
                  <div className="text-xs text-muted-foreground py-4 text-center border border-dashed border-border/70 rounded-xl">
                    No outbound webhooks configured yet.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {webhooks.map((w) => {
                      const okStatus = typeof w.last_status === "number" && w.last_status >= 200 && w.last_status < 300;
                      const logsOpen = expandedLogsId === w.id;
                      const deliveries = w.recent_deliveries || [];
                      return (
                        <div
                          key={w.id}
                          className="rounded-lg border border-border/70 bg-card px-3 py-2.5 space-y-1.5"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0 space-y-0.5">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="text-xs font-semibold text-foreground">{w.name}</span>
                                <Badge variant="outline" className="text-[10px] h-4 px-1.5 font-mono">
                                  {w.payload_mode === "full_360" ? "360° Bundle" : w.payload_mode === "custom" ? "Custom" : "Rich"}
                                </Badge>
                                {w.last_status !== null && w.last_status !== undefined && (
                                  <Badge
                                    variant="outline"
                                    className={`text-[10px] h-4 px-1.5 font-mono ${
                                      okStatus
                                        ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                                        : "border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300"
                                    }`}
                                  >
                                    {w.last_status === 0 ? "Failed" : `HTTP ${w.last_status}`}
                                  </Badge>
                                )}
                              </div>
                              <div className="text-[10px] font-mono text-muted-foreground truncate">{w.url}</div>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                disabled={testingHookId === w.id}
                                onClick={() => handleTestWebhook(w.id)}
                                className="h-7 px-2 text-[10px] gap-1"
                              >
                                <Send className="w-3 h-3" />
                                <span>{testingHookId === w.id ? "Sending..." : "Test"}</span>
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() => setExpandedLogsId(logsOpen ? null : w.id)}
                                className="h-7 px-1.5 text-[10px] gap-0.5 text-muted-foreground"
                                title="Delivery logs"
                              >
                                <span>Logs ({deliveries.length})</span>
                                {logsOpen ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                onClick={() => handleDeleteWebhook(w.id)}
                                className="h-7 w-7 text-muted-foreground hover:text-rose-600"
                                title="Delete webhook"
                               aria-label="Delete webhook">
                                <Trash2 className="w-3.5 h-3.5" />
                              </Button>
                            </div>
                          </div>
                          <div className="flex items-center gap-1 flex-wrap">
                            {w.events.map((ev) => (
                              <Badge key={ev} variant="secondary" className="text-[10px] h-4 px-1.5 font-mono">
                                {ev}
                              </Badge>
                            ))}
                            {w.last_triggered_at && (
                              <span className="text-[10px] text-muted-foreground ml-auto">
                                Last: {w.last_triggered_at}
                              </span>
                            )}
                          </div>

                          {logsOpen && (
                            <div className="mt-2 pt-2 border-t border-border/50 space-y-1.5 max-h-48 overflow-y-auto">
                              {deliveries.length === 0 ? (
                                <div className="text-[10px] text-muted-foreground">No deliveries recorded yet.</div>
                              ) : (
                                deliveries.map((d) => (
                                  <div
                                    key={d.id}
                                    className="rounded border border-border/50 bg-muted/30 p-2 text-[10px] space-y-1"
                                  >
                                    <div className="flex items-center justify-between gap-2">
                                      <span className="font-mono font-semibold">
                                        {d.event} · HTTP {d.status} (Attempt {d.attempt})
                                      </span>
                                      <span className="text-muted-foreground font-mono">{d.created_at}</span>
                                    </div>
                                    {d.payload_preview && (
                                      <pre className="text-[10px] font-mono text-muted-foreground whitespace-pre-wrap break-all max-h-20 overflow-y-auto">
                                        {d.payload_preview}
                                      </pre>
                                    )}
                                  </div>
                                ))
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
