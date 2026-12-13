"use client";

import React, { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { CheckCircle2, AlertTriangle, Info, X } from "lucide-react";

type ToastType = "success" | "error" | "info";

interface ToastItem {
  id: string;
  type: ToastType;
  message: string;
}

interface ConfirmOptions {
  title?: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
}

let pushToastFn: ((type: ToastType, message: string) => void) | null = null;
let openConfirmFn: ((opts: ConfirmOptions) => Promise<boolean>) | null = null;

export const appToast = {
  success: (message: string) => {
    if (pushToastFn) pushToastFn("success", message);
  },
  error: (message: string) => {
    if (pushToastFn) pushToastFn("error", message);
  },
  info: (message: string) => {
    if (pushToastFn) pushToastFn("info", message);
  },
};

export function appConfirm(opts: ConfirmOptions | string): Promise<boolean> {
  const normalized: ConfirmOptions = typeof opts === "string" ? { description: opts } : opts;
  if (openConfirmFn) return openConfirmFn(normalized);
  if (typeof window !== "undefined") return Promise.resolve(window.confirm(normalized.description));
  return Promise.resolve(false);
}

export function FeedbackProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [confirmState, setConfirmState] = useState<{
    opts: ConfirmOptions;
    resolve: (val: boolean) => void;
  } | null>(null);

  useEffect(() => {
    pushToastFn = (type, message) => {
      const id = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-4), { id, type, message }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4500);
    };

    openConfirmFn = (opts) =>
      new Promise<boolean>((resolve) => {
        setConfirmState({ opts, resolve });
      });

    return () => {
      pushToastFn = null;
      openConfirmFn = null;
    };
  }, []);

  const handleConfirmClose = (accepted: boolean) => {
    if (!confirmState) return;
    confirmState.resolve(accepted);
    setConfirmState(null);
  };

  return (
    <>
      {children}

      {/* Accessible Non-Blocking Toast Stack */}
      <div
        aria-live="polite"
        aria-atomic="true"
        className="fixed bottom-4 right-4 z-[100] flex flex-col gap-2 max-w-sm w-[calc(100%-2rem)] pointer-events-none"
      >
        {toasts.map((t) => (
          <div
            key={t.id}
            role="status"
            className={`pointer-events-auto flex items-start gap-2.5 rounded-xl border px-3.5 py-2.5 shadow-lg backdrop-blur-md text-xs font-medium transition-all ${
              t.type === "error"
                ? "bg-rose-50/95 dark:bg-rose-950/95 border-rose-500/40 text-rose-900 dark:text-rose-100"
                : t.type === "success"
                ? "bg-emerald-50/95 dark:bg-emerald-950/95 border-emerald-500/40 text-emerald-900 dark:text-emerald-100"
                : "bg-card/95 border-border text-foreground"
            }`}
          >
            {t.type === "error" ? (
              <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
            ) : t.type === "success" ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
            ) : (
              <Info className="w-4 h-4 text-primary shrink-0 mt-0.5" />
            )}
            <span className="flex-1 leading-relaxed">{t.message}</span>
            <button
              type="button"
              aria-label="Dismiss notification"
              onClick={() => setToasts((prev) => prev.filter((x) => x.id !== t.id))}
              className="p-0.5 rounded hover:bg-black/10 dark:hover:bg-white/10 shrink-0 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        ))}
      </div>

      {/* Accessible Confirmation Dialog */}
      <Dialog
        open={Boolean(confirmState)}
        onOpenChange={(open) => {
          if (!open) handleConfirmClose(false);
        }}
      >
        {confirmState && (
          <DialogContent className="max-w-md w-[calc(100%-1.5rem)] rounded-2xl p-5 space-y-4">
            <DialogHeader className="text-left space-y-1.5">
              <DialogTitle className="text-base font-bold text-foreground">
                {confirmState.opts.title || "Confirm Action"}
              </DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground leading-relaxed">
                {confirmState.opts.description}
              </DialogDescription>
            </DialogHeader>
            <div className="flex items-center justify-end gap-2 pt-1">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => handleConfirmClose(false)}
                className="h-9 px-4 text-xs font-semibold"
              >
                {confirmState.opts.cancelLabel || "Cancel"}
              </Button>
              <Button
                type="button"
                variant={confirmState.opts.destructive !== false ? "destructive" : "default"}
                size="sm"
                onClick={() => handleConfirmClose(true)}
                className="h-9 px-4 text-xs font-semibold"
              >
                {confirmState.opts.confirmLabel || "Confirm"}
              </Button>
            </div>
          </DialogContent>
        )}
      </Dialog>
    </>
  );
}
