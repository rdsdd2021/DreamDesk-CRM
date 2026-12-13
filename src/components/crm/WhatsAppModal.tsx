"use client";

import React from "react";
import { Lead, User } from "@/types/crm";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { WhatsAppChatPanel } from "@/components/crm/WhatsAppChatPanel";
import { MessageSquare } from "lucide-react";

interface WhatsAppModalProps {
  isOpen: boolean;
  onClose: () => void;
  lead: Lead | null;
  currentUser?: User | null;
  onMessageSent?: (leadId: number, message: string) => void;
  initialManaging?: boolean;
}

export function WhatsAppModal({
  isOpen,
  onClose,
  lead,
  currentUser,
  onMessageSent,
}: WhatsAppModalProps) {
  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-[700px] w-[calc(100vw-24px)] p-0 overflow-hidden rounded-lg border border-border bg-card shadow-lg max-h-[90vh] flex flex-col gap-0">
        <DialogHeader className="px-4 py-3 border-b border-border bg-card shrink-0">
          <div className="flex items-center gap-2.5 min-w-0 pr-6">
            <div className="w-7 h-7 rounded-md border border-border bg-muted/40 text-foreground flex items-center justify-center shrink-0">
              <MessageSquare className="w-3.5 h-3.5" />
            </div>
            <div className="min-w-0">
              <DialogTitle className="text-sm font-semibold truncate">
                WhatsApp · {lead?.name || lead?.phone || "Lead"}
              </DialogTitle>
              <DialogDescription className="text-[11px] truncate">
                {lead?.lead_code} · Integrated Business Chat (No external links)
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        {lead && isOpen && (
          <div className="flex-1 min-h-0 flex flex-col">
            <WhatsAppChatPanel
              lead={lead}
              currentUser={currentUser}
              onClose={onClose}
              onSentDetail={(leadId, message) => {
                onMessageSent?.(leadId, message);
                onClose();
              }}
            />
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
