"use client";

import React, { useState, useEffect } from "react";
import { Lead } from "@/types/crm";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { appToast } from "@/components/ui/FeedbackProvider";
import { ApiClient } from "@/lib/api/apiClient";
import { Phone, Save, Loader2 } from "lucide-react";

export interface LeadContactsModalProps {
  leadId: number;
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  onLeadUpdated?: (updatedLead: Lead, isAdvancing?: boolean) => void;
  onContactSaved: (toastMessage: string) => void;
}

const CONTACT_LABELS = ["Student", "Guardian", "Father", "Mother", "Sibling", "Alternate"];

export function LeadContactsModal({
  leadId,
  isOpen,
  onOpenChange,
  onLeadUpdated,
  onContactSaved,
}: LeadContactsModalProps) {
  const [newContactPhone, setNewContactPhone] = useState("");
  const [newContactLabel, setNewContactLabel] = useState<string>("Student");
  const [makeNewContactPrimary, setMakeNewContactPrimary] = useState<boolean>(true);
  const [savingContact, setSavingContact] = useState(false);
  const [duplicateContactNotice, setDuplicateContactNotice] = useState<string | null>(null);

  useEffect(() => {
    setNewContactPhone("");
    setNewContactLabel("Student");
    setMakeNewContactPrimary(true);
    setDuplicateContactNotice(null);
  }, [leadId]);

  const handleSaveContactHandoff = async () => {
    if (!leadId) return;
    const trimmed = newContactPhone.trim();
    if (!trimmed) {
      appToast.error("Please enter a phone number.");
      return;
    }
    setSavingContact(true);
    setDuplicateContactNotice(null);
    try {
      const { data, error } = await ApiClient.fetchJson<{
        success: boolean;
        lead: Lead;
        duplicateMatches?: Array<{ id: number; lead_code: string; name: string | null }>;
      }>(`/api/leads/${leadId}/contacts`, {
        method: "POST",
        body: JSON.stringify({
          phone: trimmed,
          label: newContactLabel,
          makePrimary: makeNewContactPrimary,
        }),
      });
      if (error || !data?.lead) {
        throw new Error(error?.message || "Failed to save contact number");
      }
      if (onLeadUpdated) {
        onLeadUpdated(data.lead, false);
      }
      setNewContactPhone("");
      if (data.duplicateMatches && data.duplicateMatches.length > 0) {
        const codes = data.duplicateMatches
          .map((m) => `${m.lead_code}${m.name ? ` (${m.name})` : ""}`)
          .join(", ");
        setDuplicateContactNotice(`Saved! Note: This number also appears on ${codes}.`);
      } else {
        onOpenChange(false);
      }
      onContactSaved(
        makeNewContactPrimary
          ? `Saved ${newContactLabel} number as Primary (previous number kept in Alternate Contacts).`
          : `Added ${newContactLabel} number to Alternate Contacts.`
      );
    } catch (err: any) {
      appToast.error(err.message || "Failed to save contact number");
    } finally {
      setSavingContact(false);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={onOpenChange}>
      <DialogContent className="p-0 gap-0 w-[calc(100%-1.5rem)] max-w-md flex flex-col rounded-lg border border-border shadow-lg">
        <DialogHeader className="px-4 py-3 border-b border-border bg-card text-left">
          <DialogTitle className="text-sm font-semibold text-foreground flex items-center gap-2 pr-8">
            <Phone className="w-4 h-4 text-muted-foreground shrink-0" />
            <span>Save New Contact Number</span>
          </DialogTitle>
          <DialogDescription className="text-xs text-muted-foreground">
            Add student, guardian, or family numbers without losing the existing number.
          </DialogDescription>
        </DialogHeader>

        <div className="p-4 space-y-3.5">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-foreground">Phone Number</label>
            <Input
              type="tel"
              inputMode="tel"
              placeholder="Enter 10-digit mobile number..."
              value={newContactPhone}
              onChange={(e) => setNewContactPhone(e.target.value)}
              className="h-8 text-xs bg-background border-border rounded-md font-mono tabular-nums"
            />
          </div>

          <div className="space-y-1.5">
            <div className="text-xs font-medium text-foreground">Who owns this number?</div>
            <div className="flex flex-wrap gap-1.5">
              {CONTACT_LABELS.map((lbl) => {
                const active = newContactLabel === lbl;
                return (
                  <button
                    key={lbl}
                    type="button"
                    onClick={() => {
                      setNewContactLabel(lbl);
                      setMakeNewContactPrimary(lbl === "Student");
                    }}
                    className={cn(
                      "px-2.5 h-7 rounded-md text-xs font-medium border transition-colors cursor-pointer",
                      active
                        ? "bg-foreground text-background border-foreground"
                        : "bg-background border-border text-foreground hover:bg-muted"
                    )}
                  >
                    {lbl}
                  </button>
                );
              })}
            </div>
          </div>

          <label className="flex items-start gap-2.5 text-xs text-foreground cursor-pointer select-none p-2.5 rounded-lg bg-muted/30 border border-border">
            <Checkbox
              checked={makeNewContactPrimary}
              onCheckedChange={(checked) => setMakeNewContactPrimary(Boolean(checked))}
              className="mt-0.5 h-4 w-4 rounded"
            />
            <span className="leading-snug">
              <strong className="font-medium">Make Primary number</strong>{" "}
              <span className="text-muted-foreground">
                (keeps current number in Alternate Contacts)
              </span>
            </span>
          </label>

          {duplicateContactNotice && (
            <div className="p-2.5 rounded-lg bg-muted/40 border border-border text-foreground text-xs font-medium">
              {duplicateContactNotice}
            </div>
          )}
        </div>

        <div className="px-4 py-3 border-t border-border bg-muted/20 flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            className="h-8 px-3 text-xs font-medium rounded-md border-border shadow-none cursor-pointer"
          >
            Cancel
          </Button>
          <Button
            type="button"
            disabled={savingContact || !newContactPhone.trim()}
            onClick={handleSaveContactHandoff}
            className="flex-1 h-8 px-3 text-xs font-medium gap-1.5 bg-foreground hover:bg-foreground/90 text-background rounded-md shadow-none cursor-pointer"
          >
            {savingContact ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Save className="w-3.5 h-3.5" />
            )}
            <span>{savingContact ? "Saving..." : "Save Number"}</span>
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
