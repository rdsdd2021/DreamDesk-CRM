"use client";

import React, { useState, useRef, useEffect } from "react";
import { APP_VERSION } from "@/lib/version";
import { Campaign, SchemaMeta, User, WorkspaceConfig } from "@/types/crm";
import { CampaignsWorkspace } from "@/components/crm/CampaignsWorkspace";
import { FlowStudioWorkspace } from "@/components/crm/flow-studio/FlowStudioWorkspace";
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
  ArrowLeft,
  ChevronDown,
  ChevronRight,
  Search,
  Check,
  X,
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
  viewMode?: "directory" | "detail";
  onViewModeChange?: (mode: "directory" | "detail") => void;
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
  iconBg: string;
  iconColor: string;
  badge?: string;
  visible: boolean;
}

export function SettingsHubWorkspace({
  initialTab,
  viewMode: controlledViewMode,
  onViewModeChange,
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
      description: "Lead sources, ad campaigns, budgets, and attribution.",
      icon: Target,
      iconBg: "bg-orange-500/10",
      iconColor: "text-orange-600 dark:text-orange-400",
      badge: campaigns.length > 0 ? `${campaigns.length}` : undefined,
      visible: canAccessView("campaigns"),
    },
    {
      id: "outcomes",
      group: "crm",
      label: "Flow Studio",
      description: "Calling flows, funnel stages, 1-tap outcomes, actions, and simulator.",
      icon: Sparkles,
      iconBg: "bg-violet-500/10",
      iconColor: "text-violet-600 dark:text-violet-400",
      visible: canAccessView("dispositions"),
    },
    {
      id: "fields",
      group: "crm",
      label: "Custom Fields",
      description: "Lead attributes, filterable facets, and table display fields.",
      icon: SlidersHorizontal,
      iconBg: "bg-sky-500/10",
      iconColor: "text-sky-600 dark:text-sky-400",
      badge: schemaMeta.length > 0 ? `${schemaMeta.length}` : undefined,
      visible: canAccessView("fields"),
    },
    {
      id: "import",
      group: "crm",
      label: "CSV Import",
      description: "Upload bulk sheets, map columns, and deduplicate records.",
      icon: Upload,
      iconBg: "bg-emerald-500/10",
      iconColor: "text-emerald-600 dark:text-emerald-400",
      visible: canAccessView("import"),
    },
    {
      id: "whatsapp_setup",
      group: "channels",
      label: "WhatsApp Setup",
      description: "Meta Cloud API or Evolution API, webhooks, and AI Copilot.",
      icon: MessageSquare,
      iconBg: "bg-green-500/10",
      iconColor: "text-green-600 dark:text-green-400",
      visible: isAdmin,
    },
    {
      id: "api",
      group: "channels",
      label: "API & Webhooks",
      description: "Scoped API keys, outbound webhooks, and REST OpenAPI docs.",
      icon: KeyRound,
      iconBg: "bg-indigo-500/10",
      iconColor: "text-indigo-600 dark:text-indigo-400",
      visible: isAdmin,
    },
    {
      id: "policies",
      group: "governance",
      label: "Policies & Locks",
      description: "Ownership locks, contact masking, and daily ops guardrails.",
      icon: ShieldCheck,
      iconBg: "bg-amber-500/10",
      iconColor: "text-amber-600 dark:text-amber-400",
      visible: canAccessView("policies"),
    },
    {
      id: "activity",
      group: "governance",
      label: "Activity Log",
      description: "Audit trail of assignments, stage moves, imports, and overrides.",
      icon: History,
      iconBg: "bg-slate-500/10",
      iconColor: "text-slate-600 dark:text-slate-300",
      visible: canAccessView("activity"),
    },
    {
      id: "workspace",
      group: "system",
      label: "Workspace & Terminology",
      description: "Organization name, record/team labels, timezone, and currency.",
      icon: Building2,
      iconBg: "bg-rose-500/10",
      iconColor: "text-rose-600 dark:text-rose-400",
      visible: isAdmin,
    },
    {
      id: "updates",
      group: "system",
      label: "Updates & Changelog",
      description: "Release notes, DB maintenance runs, and system health.",
      icon: Rocket,
      iconBg: "bg-cyan-500/10",
      iconColor: "text-cyan-600 dark:text-cyan-400",
      badge: APP_VERSION,
      visible: isAdmin,
    },
  ];

  const visibleItems = allItems.filter((item) => item.visible);

  const resolveValidTab = (candidate?: SettingsTab): SettingsTab => {
    if (candidate && visibleItems.some((t) => t.id === candidate)) return candidate;
    return visibleItems[0]?.id || "updates";
  };

  const [internalViewMode, setInternalViewMode] = useState<"directory" | "detail">("directory");
  const viewMode = controlledViewMode ?? internalViewMode;
  const setViewMode = (mode: "directory" | "detail") => {
    setInternalViewMode(mode);
    onViewModeChange?.(mode);
  };
  const [internalActiveTab, setInternalActiveTab] = useState<SettingsTab>(() =>
    resolveValidTab(initialTab)
  );
  const activeTab =
    controlledViewMode !== undefined && initialTab
      ? resolveValidTab(initialTab)
      : internalActiveTab;
  const setActiveTab = (tab: SettingsTab) => {
    setInternalActiveTab(tab);
  };
  const [searchQuery, setSearchQuery] = useState("");
  const [jumpOpen, setJumpOpen] = useState(false);
  const jumpRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!jumpOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (jumpRef.current && !jumpRef.current.contains(e.target as Node)) {
        setJumpOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setJumpOpen(false);
    };
    document.addEventListener("mousedown", onOutside);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onOutside);
      window.removeEventListener("keydown", onKey);
    };
  }, [jumpOpen]);

  const handleOpenItem = (tab: SettingsTab) => {
    setActiveTab(tab);
    setViewMode("detail");
    setJumpOpen(false);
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

  const filteredItems = searchQuery.trim()
    ? visibleItems.filter((item) => {
        const q = searchQuery.toLowerCase();
        return (
          item.label.toLowerCase().includes(q) ||
          item.description.toLowerCase().includes(q)
        );
      })
    : visibleItems;

  // DIRECTORY VIEW: Full-width Bento Card Hub (Zero Double Sidebar)
  if (viewMode === "directory") {
    return (
      <div className="w-full space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-4 border-b border-border/70">
          <div>
            <h1 className="text-xl font-bold tracking-tight text-foreground">
              Settings
            </h1>
            <p className="text-xs text-muted-foreground mt-1">
              Configure your CRM, calling flows, integrations, and workspace rules.
            </p>
          </div>
          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search settings..."
              className="w-full h-9 pl-8.5 pr-8 rounded-xl border border-border bg-card text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary/50 transition-all"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
                aria-label="Clear search"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {groups.map((grp) => {
          const groupItems = filteredItems.filter((i) => i.group === grp.id);
          if (groupItems.length === 0) return null;

          return (
            <section key={grp.id} className="space-y-3">
              <h2 className="text-[11px] font-bold uppercase tracking-[0.08em] text-muted-foreground px-0.5">
                {grp.label}
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5">
                {groupItems.map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleOpenItem(item.id)}
                      className="group text-left rounded-2xl border border-border/80 bg-card p-4 hover:border-primary/40 hover:shadow-sm transition-all cursor-pointer flex flex-col justify-between gap-3"
                    >
                      <div className="space-y-3">
                        <div className="flex items-start justify-between gap-2">
                          <span
                            className={cn(
                              "w-9 h-9 rounded-xl flex items-center justify-center shrink-0 transition-transform group-hover:scale-105",
                              item.iconBg,
                              item.iconColor
                            )}
                          >
                            <Icon className="w-4 h-4" />
                          </span>
                          {item.badge ? (
                            <span className="text-[10px] font-mono font-semibold px-2 py-0.5 rounded-full bg-muted text-muted-foreground">
                              {item.badge}
                            </span>
                          ) : (
                            <ChevronRight className="w-4 h-4 text-muted-foreground/40 group-hover:text-primary group-hover:translate-x-0.5 transition-all" />
                          )}
                        </div>
                        <div>
                          <div className="text-sm font-semibold text-foreground group-hover:text-primary transition-colors">
                            {item.label}
                          </div>
                          <p className="text-xs text-muted-foreground mt-1 leading-relaxed line-clamp-2">
                            {item.description}
                          </p>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          );
        })}

        {filteredItems.length === 0 && (
          <div className="rounded-2xl border border-dashed border-border bg-card/50 p-12 text-center space-y-2">
            <p className="text-sm font-medium text-foreground">
              No settings match &ldquo;{searchQuery}&rdquo;
            </p>
            <button
              type="button"
              onClick={() => setSearchQuery("")}
              className="text-xs font-semibold text-primary hover:underline cursor-pointer"
            >
              Clear search
            </button>
          </div>
        )}
      </div>
    );
  }

  // FOCUS MODE: 100% Full-Width Tool Workspace with Breadcrumb + Quick Jump Switcher
  return (
    <div className="w-full space-y-4">
      <div className="pb-3 border-b border-border/70 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => setViewMode("directory")}
            className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg border border-border bg-card hover:bg-muted/60 text-xs font-medium text-muted-foreground hover:text-foreground transition-colors cursor-pointer shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>All Settings</span>
          </button>

          <span className="text-muted-foreground/40 text-sm">/</span>

          {activeItem && (
            <div className="flex items-center gap-2 min-w-0">
              <span
                className={cn(
                  "w-7 h-7 rounded-lg flex items-center justify-center shrink-0",
                  activeItem.iconBg,
                  activeItem.iconColor
                )}
              >
                <activeItem.icon className="w-3.5 h-3.5" />
              </span>
              <div className="min-w-0">
                <h2 className="text-sm font-bold text-foreground truncate leading-tight">
                  {activeItem.label}
                </h2>
                <p className="text-[11px] text-muted-foreground truncate hidden sm:block">
                  {activeItem.description}
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Quick Jump Dropdown */}
        <div className="relative shrink-0" ref={jumpRef}>
          <button
            type="button"
            onClick={() => setJumpOpen((v) => !v)}
            className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border border-border bg-card hover:bg-muted/60 text-xs font-medium text-foreground transition-colors cursor-pointer"
          >
            <span>Switch</span>
            <ChevronDown className="w-3.5 h-3.5 text-muted-foreground" />
          </button>

          {jumpOpen && (
            <div className="absolute right-0 top-full mt-1.5 w-64 rounded-2xl border border-border bg-popover shadow-xl z-40 p-2 max-h-80 overflow-y-auto space-y-2">
              {groups.map((grp) => {
                const groupItems = visibleItems.filter((i) => i.group === grp.id);
                if (groupItems.length === 0) return null;
                return (
                  <div key={grp.id} className="space-y-0.5">
                    <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                      {grp.label}
                    </div>
                    {groupItems.map((item) => {
                      const Icon = item.icon;
                      const isActive = item.id === activeTab;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => handleOpenItem(item.id)}
                          className={cn(
                            "w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs cursor-pointer text-left transition-colors",
                            isActive
                              ? "bg-muted text-foreground font-semibold"
                              : "text-muted-foreground hover:text-foreground hover:bg-muted/60"
                          )}
                        >
                          <span className="flex items-center gap-2 min-w-0">
                            <Icon className="w-3.5 h-3.5 shrink-0" />
                            <span className="truncate">{item.label}</span>
                          </span>
                          {isActive && <Check className="w-3.5 h-3.5 shrink-0 text-primary" />}
                        </button>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* 100% Full-Width Content Canvas */}
      <div className="w-full min-w-0">
        {activeTab === "campaigns" && canAccessView("campaigns") && (
          <CampaignsWorkspace
            onFilterByCampaign={onFilterByCampaign}
            totalLeadsCount={totalLeadsCount}
          />
        )}

        {activeTab === "outcomes" && canAccessView("dispositions") && (
          <FlowStudioWorkspace onFilterByDisposition={onFilterByDisposition} />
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
