"use client";

import React, { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { KeyRound, Plus, Copy, Check, Trash2, ExternalLink } from "lucide-react";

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

interface ApiKeysDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function ApiKeysDialog({ open, onOpenChange }: ApiKeysDialogProps) {
  const [keys, setKeys] = useState<ApiKeyItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [name, setName] = useState("");
  const [creating, setCreating] = useState(false);
  const [newRawKey, setNewRawKey] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const loadKeys = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/api-keys", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setKeys(Array.isArray(data.keys) ? data.keys : []);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open) {
      setNewRawKey(null);
      loadKeys();
    }
  }, [open]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setCreating(true);
    try {
      const res = await fetch("/api/api-keys", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.trim() }),
      });
      const data = await res.json();
      if (res.ok && data.key?.raw_key) {
        setNewRawKey(data.key.raw_key);
        setName("");
        loadKeys();
      }
    } finally {
      setCreating(false);
    }
  };

  const handleRevoke = async (id: string) => {
    const res = await fetch(`/api/api-keys?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    if (res.ok) {
      setKeys((prev) => prev.filter((k) => k.id !== id));
    }
  };

  const handleCopy = (val: string) => {
    navigator.clipboard.writeText(val);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg w-[calc(100%-1.5rem)] rounded-2xl p-0 overflow-hidden">
        <DialogHeader className="px-5 py-4 border-b border-border/60 bg-muted/30 text-left">
          <div className="flex items-center justify-between gap-2 pr-6">
            <DialogTitle className="text-base font-bold flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-primary" />
              <span>External API Keys</span>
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
            Generate Bearer / X-API-Key tokens to connect n8n, Zapier, webhooks, or external apps.
          </DialogDescription>
        </DialogHeader>

        <div className="p-5 space-y-4 max-h-[75vh] overflow-y-auto">
          <form onSubmit={handleCreate} className="flex gap-2">
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Key name (e.g. n8n Lead Sync)"
              className="h-9 text-xs"
            />
            <Button type="submit" size="sm" disabled={creating || !name.trim()} className="h-9 px-3 text-xs gap-1 shrink-0">
              <Plus className="w-3.5 h-3.5" />
              <span>{creating ? "Creating..." : "Create Key"}</span>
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
            {loading ? (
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
                        <Badge variant="outline" className="text-[9px] h-4 px-1.5 font-mono">
                          {k.key_prefix}•••
                        </Badge>
                        {k.user_role && (
                          <Badge variant="secondary" className="text-[9px] h-4 px-1.5 capitalize">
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
                      onClick={() => handleRevoke(k.id)}
                      className="h-7 w-7 text-muted-foreground hover:text-rose-600 shrink-0"
                      title="Revoke API key"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
