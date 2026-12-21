"use client";

import React, { useState, useEffect } from "react";
import { APP_VERSION } from "@/lib/version";
import { Campaign, SchemaMeta, User, WorkspaceConfig } from "@/types/crm";
import { CampaignsWorkspace } from "@/components/crm/CampaignsWorkspace";
import { PlaybookStudioWorkspace } from "@/components/crm/PlaybookStudioWorkspace";
import { SchemaStudioWorkspace } from "@/components/crm/SchemaStudioWorkspace";
import { ImportWorkspace } from "@/components/crm/ImportWorkspace";
import { WhatsAppInboxWorkspace } from "@/components/crm/WhatsAppInboxWorkspace";
import { PoliciesWorkspace } from "@/components/crm/PoliciesWorkspace";
import { ActivityWorkspace } from "@/components/crm/ActivityWorkspace";
import { UpdatesChangelogPanel } from "@/components/crm/UpdatesChangelogPanel";
import { Button } from "@/components/ui/button";
import {
  Target,
  Sparkles,
  SlidersHorizontal,
  Upload,
  MessageSquare,
  KeyRound,
  ShieldCheck,
  History,
  Building2,
  Rocket,
  BookOpen,
  ExternalLink,
  ArrowUpRight,
} from "lucide-react";
import { cn } from "@/lib/utils";

export type SettingsTab =
  | "campaigns"
  | "outcomes"
  | "fields"
  | "import"
  | "whatsapp_setup"
  | "api"
  | "policies"
  | "activity"
  | "workspace"
  | "updates";

interface SettingsHubWorkspaceProps {
  initialTab?: SettingsTab;
  currentUser: User | null;
  users: User[];
  canAccessView: (view: string) => boolean;
  campaigns: Campaign[];
  schemaMeta: SchemaMeta[];
  totalLeadsCount: number;
  workspaceConfig?: WorkspaceConfig;
  onFilterByCampaign: (campaignId: string, campaignName: string) => void;
  onFilterByDisposition: (dispName: string) => void;
  onSchemaChange: () => void;
  onImportComplete: (count: number, newHeaders: string[]) => void;
  onNavigateToLeads: () => void;
  onShowToast?: (text: string, type?: "success" | "error") => void;
  onOpenWorkspaceSettings?: () => void;
  onOpenApiKeys?: () => void;
  onOpenDiagnostics?: () => void;
  onTabChange?: (tab: SettingsTab) => void;
}

interface SettingsNavItem {
  id: SettingsTab;
  group: "crm" | "channels" | "governance" | "system";
  label: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
  badge?: string;
  visible: boolean;
}

export function SettingsHubWorkspace({
  initialTab = "campaigns",
  currentUser,
  users,
  canAccessView,
  campaigns,
  schemaMeta,
  totalLeadsCount,
  workspaceConfig,
  onFilterByCampaign,
  onFilterByDisposition,
  onSchemaChange,
  onImportComplete,
  onNavigateToLeads,
  onShowToast,
  onOpenWorkspaceSettings,
  onOpenApiKeys,
  onTabChange,
}: SettingsHubWorkspaceProps) {
  const isAdmin = currentUser?.role === "admin";

  const allItems: SettingsNavItem[] = [
    {
      id: "campaigns",
      group: "crm",
      label: "Campaigns",
      description: "Manage lead sources, ad campaigns, budgets, and attribution.",
      icon: Target,
      visible: canAccessView("campaigns"),
    },
    {
      id: "outcomes",
      group: "crm",
      label: "Funnel & Call Outcomes",
      description: "Configure pipeline stages, call dispositions, scoring weights, and auto-RNR rules.",
      icon: Sparkles,
      visible: canAccessView("dispositions"),
    },
    {
      id: "fields",
      group: "crm",
      label: "Custom Fields",
      description: "Define lead attributes, filterable facets, and table display fields.",
      icon: SlidersHorizontal,
      visible: canAccessView("fields"),
    },
    {
      id: "import",
      group: "crm",
      label: "CSV Import",
      description: "Upload bulk student sheets, map columns, and handle duplicate records.",
      icon: Upload,
      visible: canAccessView("import"),
    },
    {
      id: "whatsapp_setup",
      group: "channels",
      label: "WhatsApp Setup",
      description: "Connect Meta Cloud API or Evolution API, webhooks, and AI Copilot.",
      icon: MessageSquare,
      visible: isAdmin,
    },
    {
      id: "api",
      group: "channels",
      label: "API & Webhooks",
      description: "Generate API keys, configure outbound webhooks, and browse REST docs.",
      icon: KeyRound,
      visible: isAdmin,
    },
    {
      id: "policies",
      group: "governance",
      label: "Policies & Locks",
      description: "Enforce counselor ownership locks, masking, and daily ops rules.",
      icon: ShieldCheck,
      visible: canAccessView("policies"),
    },
    {
      id: "activity",
      group: "governance",
      label: "Activity Log",
      description: "Audit trail of assignments, stage moves, imports, and supervisor overrides.",
      icon: History,
      visible: canAccessView("activity"),
    },
    {
      id: "workspace",
      group: "system",
      label: "Workspace & Terminology",
      description: "Customize organization name, entity/team labels, timezone, and currency.",
      icon: Building2,
      visible: isAdmin,
    },
    {
      id: "updates",
      group: "system",
      label: "Updates & Changelog",
      description: "Release notes, automated DB maintenance runs, and live system health.",
      icon: Rocket,
      badge: APP_VERSION,
      visible: isAdmin,
    },
  ];

  const visibleItems = allItems.filter((item) => item.visible);

  const resolveValidTab = (candidate?: SettingsTab): SettingsTab => {
    if (candidate && visibleItems.some((t) => t.id === candidate)) return candidate;
    return visibleItems[0]?.id || "updates";
  };

  const [activeTab, setActiveTab] = useState<SettingsTab>(() =>
    resolveValidTab(initialTab)
  );

  useEffect(() => {
    setActiveTab(resolveValidTab(initialTab));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialTab]);

  const handleSelect = (tab: SettingsTab) => {
    setActiveTab(tab);
    onTabChange?.(tab);
  };

  const activeItem =
    visibleItems.find((i) => i.id === activeTab) || visibleItems[0];

  const groups: Array<{ id: SettingsNavItem["group"]; label: string }> = [
    { id: "crm", label: "CRM & Pipeline" },
    { id: "channels", label: "Channels & API" },
    { id: "governance", label: "Governance & Audit" },
    { id: "system", label: "System" },
  ];

  return (
    <div className="flex flex-col lg:flex-row gap-6 items-start">
      {/* Mobile Horizontal Pill Bar (< lg) */}
      <div className="flex lg:hidden w-full overflow-x-auto pb-1">
        <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-muted/70 border border-border shrink-0">
          {visibleItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelect(item.id)}
                className={cn(
                  "flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer whitespace-nowrap",
                  isActive
                    ? "bg-card text-[var(--brand-orange)] shadow-xs border border-border/70"
                    : "text-muted-foreground hover:text-foreground border border-transparent"
                )}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Desktop Grouped Left Settings Rail (lg+) */}
      <aside className="hidden lg:flex lg:w-60 shrink-0 flex-col gap-4 rounded-2xl border border-border/80 bg-card p-3 sticky top-4">
        {groups.map((grp) => {
          const groupItems = visibleItems.filter((i) => i.group === grp.id);
          if (groupItems.length === 0) return null;

          return (
            <div key={grp.id} className="space-y-1">
              <div className="px-2.5 pb-1 text-[10px] font-bold uppercase tracking-[0.08em] text-muted-foreground/80">
                {grp.label}
              </div>
              {groupItems.map((item) => {
                const Icon = item.icon;
                const isActive = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelect(item.id)}
                    className={cn(
                      "w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl text-[13px] transition-colors cursor-pointer text-left",
                      isActive
                        ? "bg-[var(--brand-orange-soft)] text-[var(--brand-orange)] font-semibold"
                        : "text-muted-foreground hover:text-foreground hover:bg-muted/60 font-medium"
                    )}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Icon
                        className={cn(
                          "w-4 h-4 shrink-0",
                          isActive
                            ? "text-[var(--brand-orange)]"
                            : "text-muted-foreground"
                        )}
                      />
                      <span className="truncate">{item.label}</span>
                    </span>
                    {item.badge && (
                      <span
                        className={cn(
                          "text-[10px] font-mono px-1.5 py-0.5 rounded-full shrink-0",
                          isActive
                            ? "bg-[var(--brand-orange)] text-white"
                            : "bg-muted text-muted-foreground"
                        )}
                      >
                        {item.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          );
        })}
      </aside>

      {/* Right Settings Content Canvas */}
      <div className="flex-1 min-w-0 w-full space-y-4">
        {activeItem && (
          <div className="pb-3 border-b border-border/80 flex items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold tracking-tight text-foreground">
                {activeItem.label}
              </h2>
              <p className="text-xs text-muted-foreground mt-0.5">
                {activeItem.description}
              </p>
            </div>
          </div>
        )}

        {activeTab === "campaigns" && canAccessView("campaigns") && (
          <CampaignsWorkspace
            onFilterByCampaign={onFilterByCampaign}
            totalLeadsCount={totalLeadsCount}
          />
        )}

        {activeTab === "outcomes" && canAccessView("dispositions") && (
          <PlaybookStudioWorkspace onFilterByDisposition={onFilterByDisposition} />
        )}

        {activeTab === "fields" && canAccessView("fields") && (
          <SchemaStudioWorkspace
            schemaMeta={schemaMeta}
            onSchemaChange={onSchemaChange}
            totalLeadsCount={totalLeadsCount}
          />
        )}

        {activeTab === "import" && canAccessView("import") && (
          <ImportWorkspace
            campaigns={campaigns}
            schemaMeta={schemaMeta}
            onImportComplete={onImportComplete}
            onNavigateToLeads={onNavigateToLeads}
          />
        )}

        {activeTab === "whatsapp_setup" && isAdmin && (
          <WhatsAppInboxWorkspace
            currentUser={currentUser}
            users={users}
            onShowToast={onShowToast}
            mode="setup"
          />
        )}

        {activeTab === "api" && isAdmin && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {onOpenApiKeys && (
              <div className="bento-card p-5 flex flex-col justify-between gap-4">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-xl bg-indigo-500/10 text-[#525FE1] flex items-center justify-center shrink-0">
                    <KeyRound className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-sm font-semibold text-foreground">
                      API Keys &amp; Webhooks
                    </h3>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      Create scoped API keys and configure outbound webhooks for external lead ingestion and CRM events.
                    </p>
                  </div>
                </div>
                <Button
                  type="button"
                  variant="brand"
                  size="sm"
                  onClick={onOpenApiKeys}
                  className="self-start rounded-xl gap-1.5 text-xs"
                >
                  <span>Manage API &amp; Hooks</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </Button>
              </div>
            )}

            <div className="bento-card p-5 flex flex-col justify-between gap-4">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-sky-500/10 text-sky-600 flex items-center justify-center shrink-0">
                  <BookOpen className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-foreground">
                    REST API Documentation
                  </h3>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Interactive OpenAPI reference covering all CRM endpoints, filters, webhooks, and payloads.
                  </p>
                </div>
              </div>
              <a
                href="/api/docs"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-border bg-card hover:bg-accent text-xs font-medium text-foreground transition-colors self-start"
              >
                <span>Open API Docs</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          </div>
        )}

        {activeTab === "policies" && canAccessView("policies") && (
          <PoliciesWorkspace />
        )}

        {activeTab === "activity" && canAccessView("activity") && (
          <ActivityWorkspace />
        )}

        {activeTab === "workspace" && isAdmin && (
          <div className="bento-card p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-[var(--brand-orange-soft)] text-[var(--brand-orange)] flex items-center justify-center shrink-0">
                  <Building2 className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-foreground">
                    {workspaceConfig?.workspace_name || "DreamDesk CRM"}
                  </h3>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Customize organization branding, entity/agent terminology, timezone, and currency.
                  </p>
                </div>
              </div>
              {onOpenWorkspaceSettings && (
                <Button
                  type="button"
                  variant="brand"
                  size="sm"
                  onClick={onOpenWorkspaceSettings}
                  className="rounded-xl gap-1.5 text-xs shrink-0"
                >
                  <span>Edit Terminology</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </Button>
              )}
            </div>

            {workspaceConfig && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-2 border-t border-border/60 text-xs">
                <div className="rounded-xl bg-muted/40 p-2.5">
                  <div className="text-[10px] text-muted-foreground uppercase">Records</div>
                  <div className="font-semibold text-foreground mt-0.5">
                    {workspaceConfig.entity_singular} / {workspaceConfig.entity_plural}
                  </div>
                </div>
                <div className="rounded-xl bg-muted/40 p-2.5">
                  <div className="text-[10px] text-muted-foreground uppercase">Team Label</div>
                  <div className="font-semibold text-foreground mt-0.5">
                    {workspaceConfig.agent_singular} / {workspaceConfig.agent_plural}
                  </div>
                </div>
                <div className="rounded-xl bg-muted/40 p-2.5">
                  <div className="text-[10px] text-muted-foreground uppercase">Timezone</div>
                  <div className="font-semibold text-foreground mt-0.5 font-mono">
                    {workspaceConfig.timezone}
                  </div>
                </div>
                <div className="rounded-xl bg-muted/40 p-2.5">
                  <div className="text-[10px] text-muted-foreground uppercase">Currency</div>
                  <div className="font-semibold text-foreground mt-0.5 font-mono">
                    {workspaceConfig.currency}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {activeTab === "updates" && isAdmin && <UpdatesChangelogPanel />}
      </div>
    </div>
  );
}
