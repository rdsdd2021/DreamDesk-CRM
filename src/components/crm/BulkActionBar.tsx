"use client";

import React from "react";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Campaign } from "@/types/crm";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  UserCheck,
  Tag,
  Download,
  Trash2,
  X,
  CheckCircle2,
  Users,
  Target,
  Bookmark,
  Pencil,
} from "lucide-react";

interface BulkActionBarProps {
  selectedCount: number;
  totalFilteredCount: number;
  isAllFilteredSelected: boolean;
  onSelectAllFiltered: () => void;
  onClearSelection: () => void;
  onOpenAssignModal?: () => void;
  onBulkStatusChange: (status: string) => void;
  stageOptions?: string[];
  onBulkDelete?: () => void;
  onExportCsv?: () => void;
  campaigns?: Campaign[];
  onBulkCampaignChange?: (campaignId: string | null) => void;
  onOpenBulkCampaignModal?: () => void;
  onOpenBulkTagsModal?: () => void;
  onOpenBulkFieldModal?: () => void;
}

export function BulkActionBar({
  selectedCount,
  totalFilteredCount,
  isAllFilteredSelected,
  onSelectAllFiltered,
  onClearSelection,
  onOpenAssignModal,
  onBulkStatusChange,
  stageOptions = ["New"],
  onBulkDelete,
  onExportCsv,
  campaigns = [],
  onBulkCampaignChange,
  onOpenBulkCampaignModal,
  onOpenBulkTagsModal,
  onOpenBulkFieldModal,
}: BulkActionBarProps) {
  if (selectedCount === 0 && !isAllFilteredSelected) {
    return null;
  }

  const effectiveCount = isAllFilteredSelected ? totalFilteredCount : selectedCount;

  return (
    <div className="fixed bottom-20 md:bottom-5 left-1/2 -translate-x-1/2 z-50 max-w-[calc(100vw-24px)] animate-in fade-in slide-in-from-bottom-4 duration-200">
      <div className="flex items-center gap-1.5 bg-card/95 backdrop-blur-md border border-border shadow-[0_16px_40px_-10px_rgba(15,23,42,0.22)] px-3 py-2 rounded-2xl overflow-x-auto max-w-full">
        {/* Selection Pill */}
        <div className="flex items-center gap-2 pr-2.5 border-r border-border shrink-0 whitespace-nowrap">
          <div className="inline-flex items-center gap-1.5 text-xs font-medium text-foreground tabular-nums">
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-[var(--brand-orange)]" />
            <span className="font-semibold">{effectiveCount.toLocaleString()}</span>
            <span className="text-muted-foreground">selected</span>
          </div>

          {!isAllFilteredSelected && totalFilteredCount > selectedCount && (
            <button
              type="button"
              onClick={onSelectAllFiltered}
              className="text-[11px] font-semibold text-[var(--brand-orange)] hover:bg-[var(--brand-orange-soft)] border border-[var(--brand-orange)]/30 px-2.5 py-0.5 rounded-full transition-[color,background-color,transform] duration-150 active:scale-[0.97] cursor-pointer whitespace-nowrap tabular-nums"
            >
              Select all {totalFilteredCount.toLocaleString()}
            </button>
          )}
        </div>

        {/* Single-Row Action Dock */}
        <div className="flex items-center gap-1 shrink-0 whitespace-nowrap">
          {onOpenAssignModal && (
            <Button
              size="sm"
              variant="brand"
              onClick={onOpenAssignModal}
              className="h-7 px-3 gap-1.5 text-xs font-semibold rounded-lg whitespace-nowrap cursor-pointer transition-[color,background-color,transform] duration-150 active:scale-[0.97]"
            >
              <UserCheck className="w-3.5 h-3.5" />
              <span>Assign</span>
            </Button>
          )}

          <DropdownMenu>
            <DropdownMenuTrigger
              className={cn(
                buttonVariants({ variant: "outline", size: "sm" }),
                "h-7 px-2.5 gap-1.5 text-xs font-medium rounded-md border-border shadow-none whitespace-nowrap cursor-pointer transition-[color,background-color,transform] duration-150 active:scale-[0.97]"
              )}
            >
              <Tag className="w-3.5 h-3.5 text-muted-foreground" />
              <span>Status</span>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="center" className="w-44">
              <DropdownMenuLabel className="text-xs">Select New Status</DropdownMenuLabel>
              <DropdownMenuSeparator />
              {stageOptions.map((status) => (
                <DropdownMenuItem
                  key={status}
                  onClick={() => onBulkStatusChange(status)}
                  className="text-xs cursor-pointer"
                >
                  {status}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>

          {onOpenBulkCampaignModal ? (
            <Button
              variant="outline"
              size="sm"
              onClick={onOpenBulkCampaignModal}
              className="h-7 px-2.5 gap-1.5 text-xs font-medium rounded-md border-border shadow-none whitespace-nowrap cursor-pointer transition-[color,background-color,transform] duration-150 active:scale-[0.97]"
            >
              <Target className="w-3.5 h-3.5 text-muted-foreground" />
              <span>Campaign</span>
            </Button>
          ) : onBulkCampaignChange && (
            <DropdownMenu>
              <DropdownMenuTrigger
                className={cn(
                  buttonVariants({ variant: "outline", size: "sm" }),
                  "h-7 px-2.5 gap-1.5 text-xs font-medium rounded-md border-border shadow-none whitespace-nowrap cursor-pointer transition-[color,background-color,transform] duration-150 active:scale-[0.97]"
                )}
              >
                <Target className="w-3.5 h-3.5 text-muted-foreground" />
                <span>Campaign</span>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="center" className="w-52 max-h-64 overflow-y-auto">
                <DropdownMenuLabel className="text-xs">Re-attribute to Campaign</DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onClick={() => onBulkCampaignChange(null)}
                  className="text-xs text-muted-foreground cursor-pointer italic"
                >
                  None (Clear Campaign)
                </DropdownMenuItem>
                {campaigns.map((camp) => (
                  <DropdownMenuItem
                    key={camp.id}
                    onClick={() => onBulkCampaignChange(camp.id)}
                    className="text-xs cursor-pointer font-medium"
                  >
                    {camp.name}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          )}

          {onOpenBulkTagsModal && (
            <Button
              variant="outline"
              size="sm"
              onClick={onOpenBulkTagsModal}
              className="h-7 px-2.5 gap-1.5 text-xs font-medium rounded-md border-border shadow-none whitespace-nowrap cursor-pointer transition-[color,background-color,transform] duration-150 active:scale-[0.97]"
            >
              <Bookmark className="w-3.5 h-3.5 text-muted-foreground" />
              <span>Tags</span>
            </Button>
          )}

          {onOpenBulkFieldModal && (
            <Button
              variant="outline"
              size="sm"
              onClick={onOpenBulkFieldModal}
              className="h-7 px-2.5 gap-1.5 text-xs font-medium rounded-md border-border shadow-none whitespace-nowrap cursor-pointer transition-[color,background-color,transform] duration-150 active:scale-[0.97]"
            >
              <Pencil className="w-3.5 h-3.5 text-muted-foreground" />
              <span>Edit Field</span>
            </Button>
          )}

          {onExportCsv && (
            <Button
              variant="outline"
              size="sm"
              onClick={onExportCsv}
              className="h-7 px-2.5 gap-1.5 text-xs font-medium rounded-md border-border shadow-none whitespace-nowrap cursor-pointer transition-[color,background-color,transform] duration-150 active:scale-[0.97]"
            >
              <Download className="w-3.5 h-3.5 text-muted-foreground" />
              <span>Export</span>
            </Button>
          )}

          {onBulkDelete && (
            <>
              <div className="h-4 w-px bg-border mx-0.5 shrink-0" />
              <Button
                variant="ghost"
                size="sm"
                onClick={onBulkDelete}
                className="h-7 px-2.5 gap-1.5 text-xs font-medium rounded-md text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 hover:text-red-600 dark:hover:text-red-400 whitespace-nowrap cursor-pointer transition-[color,background-color,transform] duration-150 active:scale-[0.97]"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete</span>
              </Button>
            </>
          )}

          <button
            type="button"
            onClick={onClearSelection}
            className="h-7 w-7 inline-flex items-center justify-center text-muted-foreground hover:text-foreground rounded-md hover:bg-muted transition-[color,background-color,transform] duration-150 active:scale-[0.97] ml-0.5 shrink-0 cursor-pointer"
            title="Clear selection"
            aria-label="Clear selection"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
