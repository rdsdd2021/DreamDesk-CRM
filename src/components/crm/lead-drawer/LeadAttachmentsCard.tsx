"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useRealtimeEvent } from "@/hooks/useRealtimeEvent";
import { appToast } from "@/components/ui/FeedbackProvider";
import { Download, ExternalLink, Paperclip, Trash2 } from "lucide-react";

interface LeadAttachment {
  id: string;
  lead_id: number;
  label: string | null;
  original_name: string;
  mime_type: string | null;
  size_bytes: number;
  uploaded_by_name: string | null;
  created_at: string;
}

interface LeadAttachmentsCardProps {
  leadId: number;
  canDelete?: boolean;
}

export function LeadAttachmentsCard({
  leadId,
  canDelete = false,
}: LeadAttachmentsCardProps) {
  const [attachments, setAttachments] = useState<LeadAttachment[]>([]);

  const loadAttachments = useCallback(async () => {
    try {
      const res = await fetch(`/api/leads/${leadId}/attachments`, {
        cache: "no-store",
      });
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data?.attachments)) {
        setAttachments(data.attachments);
      }
    } catch {
      // non-fatal
    }
  }, [leadId]);

  useEffect(() => {
    let active = true;
    fetch(`/api/leads/${leadId}/attachments`, { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (active && Array.isArray(data?.attachments)) {
          setAttachments(data.attachments);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [leadId]);

  useRealtimeEvent(
    ["lead_updated"],
    (evt) => {
      if (evt.entityId !== undefined && Number(evt.entityId) !== leadId) return;
      if (
        evt.action === "ATTACHMENT_UPLOADED" ||
        evt.action === "ATTACHMENT_DELETED"
      ) {
        void loadAttachments();
      }
    },
    { debounceMs: 120 }
  );

  const handleDelete = async (attachmentId: string) => {
    try {
      const res = await fetch(
        `/api/leads/${leadId}/attachments/${encodeURIComponent(attachmentId)}`,
        { method: "DELETE" }
      );
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err?.error || "Delete failed");
      }
      setAttachments((prev) => prev.filter((a) => a.id !== attachmentId));
      appToast.success("Attachment removed");
    } catch (err: unknown) {
      appToast.error(err instanceof Error ? err.message : "Delete failed");
    }
  };

  if (attachments.length === 0) return null;

  return (
    <div className="rounded-xl border border-border/80 bg-card p-3 space-y-2 mb-3">
      <div className="flex items-center justify-between">
        <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
          <Paperclip className="w-3 h-3 text-primary" />
          <span>Documents &amp; Attachments ({attachments.length})</span>
        </span>
      </div>
      <div className="space-y-1.5">
        {attachments.map((att) => {
          const url = `/api/leads/${leadId}/attachments/${encodeURIComponent(att.id)}`;
          const sizeLabel =
            att.size_bytes >= 1024 * 1024
              ? `${(att.size_bytes / (1024 * 1024)).toFixed(1)} MB`
              : `${Math.max(1, Math.round(att.size_bytes / 1024))} KB`;
          return (
            <div
              key={att.id}
              className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border border-border/70 bg-muted/20"
            >
              <div className="min-w-0 flex-1">
                <div className="text-xs font-medium text-foreground truncate">
                  {att.label || att.original_name}
                </div>
                <div className="text-[10px] text-muted-foreground truncate">
                  {att.original_name} · {sizeLabel}
                  {att.uploaded_by_name ? ` · ${att.uploaded_by_name}` : ""}
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <a
                  href={url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="p-1.5 rounded-md hover:bg-muted text-muted-foreground hover:text-primary"
                  title="Preview"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
                <a
                  href={`${url}?download=1`}
                  className="p-1.5 rounded-md hover:bg-muted text-muted-foreground hover:text-primary"
                  title="Download"
                >
                  <Download className="w-3.5 h-3.5" />
                </a>
                {canDelete && (
                  <button
                    type="button"
                    onClick={() => void handleDelete(att.id)}
                    className="p-1.5 rounded-md hover:bg-rose-500/10 text-muted-foreground hover:text-rose-600 cursor-pointer"
                    title="Delete"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
