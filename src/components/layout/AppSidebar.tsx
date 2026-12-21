"use client";

import React from "react";
import { APP_VERSION } from "@/lib/version";
import {
  Users,
  LayoutDashboard,
  Layers,
  Clock,
  LogOut,
  MessageSquare,
  Megaphone,
  Settings,
  Search,
  PanelLeftClose,
  PanelLeftOpen,
  UserCheck,
  Smartphone,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { User, WorkspaceConfig } from "@/types/crm";
import { cn } from "@/lib/utils";
import {
  formatNativeSyncSubtitle,
  getNativePendingCount,
  getNativeSyncHealthTone,
  useNativeAppStatus,
} from "@/lib/nativeBridge";

interface AppSidebarProps {
  currentView: string;
  onSelectView: (view: string) => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
  totalLeadsCount: number;
  unassignedCount: number;
  counselorsCount: number;
  actionNeededCount?: number;
  currentUser?: User | null;
  allowedViews?: string[];
  onLogout?: () => void;
  onOpenCommandCenter?: () => void;
  onOpenUpdates?: () => void;
  onOpenDiagnostics?: () => void;
  onOpenApiKeys?: () => void;
  onOpenWorkspaceSettings?: () => void;
  workspaceConfig?: WorkspaceConfig;
  isMobileDrawer?: boolean;
  onCloseMobileDrawer?: () => void;
  orgName?: string;
}

export function AppSidebar({
  currentView,
  onSelectView,
  collapsed,
  onToggleCollapse,
  totalLeadsCount,
  counselorsCount,
  actionNeededCount,
  currentUser,
  allowedViews,
  onLogout,
  onOpenCommandCenter,
  onOpenUpdates,
  workspaceConfig,
  isMobileDrawer = false,
  onCloseMobileDrawer,
  orgName,
}: AppSidebarProps) {
  const isCollapsed = isMobileDrawer ? false : collapsed;
  const {
    isNative: isNativeShell,
    status: nativeCallSyncStatus,
    openCallSyncSetup,
  } = useNativeAppStatus();
  const nativeSyncTone = getNativeSyncHealthTone(nativeCallSyncStatus);
  const nativePendingCount = getNativePendingCount(nativeCallSyncStatus);
  const nativeSyncSubtitle = formatNativeSyncSubtitle(nativeCallSyncStatus);

  const handleOpenCallSync = () => {
    openCallSyncSetup();
    if (isMobileDrawer && onCloseMobileDrawer) {
      onCloseMobileDrawer();
    }
  };

  const handleItemClick = (id: string) => {
    onSelectView(id);
    if (isMobileDrawer && onCloseMobileDrawer) {
      onCloseMobileDrawer();
    }
  };

  const entityPlural = workspaceConfig?.entity_plural || "Leads";
  const agentPlural = workspaceConfig?.agent_plural || "Team";

  const hasRawAccess = (id: string) =>
    !allowedViews || allowedViews.length === 0 || allowedViews.includes(id);

  const canAccessSettings =
    currentUser?.role === "admin" ||
    hasRawAccess("campaigns") ||
    hasRawAccess("dispositions") ||
    hasRawAccess("fields") ||
    hasRawAccess("import") ||
    hasRawAccess("policies") ||
    hasRawAccess("activity");

  const isAllowed = (id: string) => {
    if (id === "settings") return canAccessSettings;
    return hasRawAccess(id);
  };

  const isItemActive = (id: string) => {
    if (id === "settings") {
      return (
        currentView === "settings" ||
        currentView === "campaigns" ||
        currentView === "dispositions" ||
        currentView === "fields" ||
        currentView === "import" ||
        currentView === "policies" ||
        currentView === "activity"
      );
    }
    return currentView === id;
  };

  const navGroups = [
    {
      id: "workspace",
      label: "Workspace",
      items: [
        {
          id: "leads",
          label: entityPlural,
          icon: Users,
          badge: totalLeadsCount > 0 ? totalLeadsCount.toLocaleString() : undefined,
        },
        {
          id: "whatsapp",
          label: "WhatsApp Inbox",
          icon: MessageSquare,
        },
        {
          id: "tasks",
          label: "Tasks & Callbacks",
          icon: Clock,
          badge:
            actionNeededCount && actionNeededCount > 0
              ? String(actionNeededCount)
              : undefined,
          badgeTone: "orange" as const,
        },
        {
          id: "broadcasts",
          label: "Broadcasts",
          icon: Megaphone,
        },
      ],
    },
    {
      id: "insights",
      label: "Insights & Team",
      items: [
        {
          id: "dashboard",
          label: "Analytics",
          icon: LayoutDashboard,
        },
        {
          id: "assignments",
          label: "Assignments",
          icon: Layers,
        },
        {
          id: "team",
          label: agentPlural,
          icon: UserCheck,
          badge: counselorsCount > 0 ? String(counselorsCount) : undefined,
        },
      ],
    },
  ];

  const brandLabel =
    orgName && orgName !== "DreamDesk CRM" ? orgName : "DreamDesk";

  return (
    <aside
      className={
        isMobileDrawer
          ? "w-full h-full bg-sidebar flex flex-col justify-between select-none"
          : cn(
              "hidden md:flex border-r border-sidebar-border bg-sidebar flex-col justify-between transition-[width] duration-200 ease-out shrink-0 z-20 select-none",
              isCollapsed ? "w-16" : "w-60"
            )
      }
    >
      {/* Top Branding + Search + Navigation */}
      <div className="flex flex-col min-h-0 flex-1">
        <div
          className={cn(
            "px-3 h-14 flex items-center border-b border-sidebar-border shrink-0",
            isCollapsed ? "justify-center" : "justify-between"
          )}
        >
          {!isCollapsed && (
            <div className="flex items-center gap-2.5 overflow-hidden min-w-0">
              <div className="w-8 h-8 rounded-lg bg-[#1A1D21] dark:bg-white text-white dark:text-[#1A1D21] flex items-center justify-center font-bold text-sm shrink-0 shadow-xs">
                {brandLabel.charAt(0).toUpperCase()}
              </div>
              <div className="truncate min-w-0 leading-tight">
                <div className="font-bold text-[13px] tracking-tight text-foreground truncate">
                  {brandLabel}
                </div>
                {onOpenUpdates && isAllowed("settings") ? (
                  <button
                    type="button"
                    onClick={() => {
                      onOpenUpdates();
                      if (isMobileDrawer && onCloseMobileDrawer) onCloseMobileDrawer();
                    }}
                    className="text-[10px] text-muted-foreground hover:text-[var(--brand-orange)] font-medium truncate cursor-pointer transition-colors text-left"
                    title="View Updates & Changelog"
                  >
                    CRM · {APP_VERSION}
                  </button>
                ) : (
                  <div className="text-[10px] text-muted-foreground font-medium truncate">
                    CRM · {APP_VERSION}
                  </div>
                )}
              </div>
            </div>
          )}

          {!isMobileDrawer ? (
            <Button
              variant="ghost"
              size="icon"
              onClick={onToggleCollapse}
              className="h-7 w-7 text-muted-foreground hover:text-foreground shrink-0 rounded-lg"
              title={isCollapsed ? "Expand sidebar" : "Collapse sidebar"}
              aria-label={isCollapsed ? "Expand sidebar" : "Collapse sidebar"}
            >
              {isCollapsed ? (
                <PanelLeftOpen className="w-4 h-4" />
              ) : (
                <PanelLeftClose className="w-4 h-4" />
              )}
            </Button>
          ) : (
            onCloseMobileDrawer && (
              <Button
                variant="ghost"
                size="sm"
                onClick={onCloseMobileDrawer}
                className="h-7 text-xs text-muted-foreground hover:text-foreground rounded-md px-2"
              >
                Close
              </Button>
            )
          )}
        </div>

        {/* Quick Search / Command Palette Trigger */}
        {onOpenCommandCenter && (
          <div className={cn("px-3 pt-3", isCollapsed && "px-2 flex justify-center")}>
            {isCollapsed ? (
              <button
                type="button"
                onClick={onOpenCommandCenter}
                title="Search (⌘K)"
                aria-label="Search"
                className="h-9 w-9 rounded-lg border border-border bg-muted/50 hover:bg-muted text-muted-foreground hover:text-foreground flex items-center justify-center transition-colors cursor-pointer"
              >
                <Search className="w-4 h-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={onOpenCommandCenter}
                className="w-full h-9 px-2.5 rounded-lg border border-border bg-muted/40 hover:bg-muted/80 text-muted-foreground flex items-center justify-between text-xs transition-colors cursor-pointer"
              >
                <span className="flex items-center gap-2">
                  <Search className="w-3.5 h-3.5" />
                  <span>Search...</span>
                </span>
                <kbd className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-card border border-border text-muted-foreground">
                  ⌘K
                </kbd>
              </button>
            )}
          </div>
        )}

        {/* Navigation List */}
        <nav className="p-3 space-y-4 overflow-y-auto flex-1">
          {navGroups.map((group, groupIdx) => {
            const visibleItems = group.items.filter((item) => isAllowed(item.id));
            if (visibleItems.length === 0) return null;

            return (
              <div
                key={group.id}
                className={cn(
                  "space-y-1",
                  groupIdx > 0 && isCollapsed && "pt-3 border-t border-sidebar-border"
                )}
              >
                {!isCollapsed && (
                  <div className="px-2.5 pb-1 text-[10px] font-bold uppercase tracking-[0.08em] text-muted-foreground/75">
                    {group.label}
                  </div>
                )}

                {visibleItems.map((item) => {
                  const isActive = isItemActive(item.id);
                  const Icon = item.icon;

                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleItemClick(item.id)}
                      className={cn(
                        "w-full flex items-center gap-2.5 rounded-xl text-[13px] transition-all duration-150 relative cursor-pointer",
                        isCollapsed
                          ? "justify-center px-0 h-10"
                          : isMobileDrawer
                          ? "px-2.5 h-10"
                          : "px-2.5 h-9",
                        isActive
                          ? "bg-[var(--brand-orange-soft)] text-[var(--brand-orange)] font-semibold"
                          : "text-muted-foreground hover:text-foreground hover:bg-sidebar-accent font-medium"
                      )}
                      title={isCollapsed ? item.label : undefined}
                      aria-label={isCollapsed ? item.label : undefined}
                    >
                      {isActive && !isCollapsed && (
                        <span className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r-full bg-[var(--brand-orange)]" />
                      )}
                      <Icon
                        className={cn(
                          "w-4 h-4 shrink-0 transition-colors",
                          isActive
                            ? "text-[var(--brand-orange)]"
                            : "text-muted-foreground"
                        )}
                      />
                      {!isCollapsed && (
                        <>
                          <span className="truncate flex-1 text-left tracking-tight">
                            {item.label}
                          </span>
                          {item.badge && (
                            <span
                              className={cn(
                                "text-[10px] font-mono tabular-nums px-1.5 py-0.5 rounded-full font-semibold shrink-0",
                                item.badgeTone === "orange"
                                  ? "bg-[var(--brand-orange-soft)] text-[var(--brand-orange)]"
                                  : isActive
                                  ? "bg-[var(--brand-orange)] text-white"
                                  : "bg-muted text-muted-foreground"
                              )}
                            >
                              {item.badge}
                            </span>
                          )}
                        </>
                      )}
                    </button>
                  );
                })}
              </div>
            );
          })}
        </nav>
      </div>

      {/* Bottom Utility: Native Call Sync + Settings + User Profile */}
      <div className="p-3 border-t border-sidebar-border space-y-2 shrink-0">
        {isNativeShell &&
          (!isCollapsed ? (
            <button
              type="button"
              onClick={handleOpenCallSync}
              className={cn(
                "w-full flex items-center gap-2.5 p-2 rounded-xl border text-left transition-colors cursor-pointer",
                nativeSyncTone === "emerald"
                  ? "border-emerald-500/30 bg-emerald-500/10 hover:bg-emerald-500/15"
                  : nativeSyncTone === "amber"
                  ? "border-amber-500/35 bg-amber-500/10 hover:bg-amber-500/15"
                  : "border-rose-500/35 bg-rose-500/10 hover:bg-rose-500/15"
              )}
            >
              <div className="relative w-8 h-8 rounded-lg bg-card border border-border/70 flex items-center justify-center shrink-0">
                <Smartphone className="w-4 h-4 text-foreground" />
                <span
                  className={cn(
                    "absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full ring-2 ring-sidebar",
                    nativeSyncTone === "emerald"
                      ? "bg-emerald-500"
                      : nativeSyncTone === "amber"
                      ? "bg-amber-500 animate-pulse"
                      : "bg-rose-500 animate-pulse"
                  )}
                />
              </div>
              <div className="min-w-0 flex-1 leading-tight">
                <div className="flex items-center justify-between gap-1.5">
                  <span className="text-xs font-semibold text-foreground truncate">
                    Call Sync &amp; Work SIM
                  </span>
                  {nativePendingCount > 0 && (
                    <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded-full bg-amber-500 text-white shrink-0 tabular-nums">
                      {nativePendingCount > 99 ? "99+" : nativePendingCount}
                    </span>
                  )}
                </div>
                <div className="text-[10px] text-muted-foreground truncate mt-0.5">
                  {nativeSyncSubtitle}
                </div>
              </div>
            </button>
          ) : (
            <button
              type="button"
              onClick={handleOpenCallSync}
              title={`Call Sync & Work SIM · ${nativeSyncSubtitle}`}
              aria-label="Call Sync and Work SIM"
              className="w-full h-10 rounded-xl flex items-center justify-center relative text-muted-foreground hover:text-foreground hover:bg-sidebar-accent transition-colors cursor-pointer"
            >
              <Smartphone className="w-4 h-4" />
              <span
                className={cn(
                  "absolute top-2 right-2.5 w-2 h-2 rounded-full",
                  nativeSyncTone === "emerald"
                    ? "bg-emerald-500"
                    : nativeSyncTone === "amber"
                    ? "bg-amber-500 animate-pulse"
                    : "bg-rose-500 animate-pulse"
                )}
              />
            </button>
          ))}

        {isAllowed("settings") && (
          <button
            type="button"
            onClick={() => handleItemClick("settings")}
            className={cn(
              "w-full flex items-center gap-2.5 rounded-xl text-[13px] transition-all duration-150 relative cursor-pointer",
              isCollapsed ? "justify-center px-0 h-10" : "px-2.5 h-9",
              isItemActive("settings")
                ? "bg-[var(--brand-orange-soft)] text-[var(--brand-orange)] font-semibold"
                : "text-muted-foreground hover:text-foreground hover:bg-sidebar-accent font-medium"
            )}
            title={isCollapsed ? "Settings" : undefined}
            aria-label={isCollapsed ? "Settings" : undefined}
          >
            {isItemActive("settings") && !isCollapsed && (
              <span className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r-full bg-[var(--brand-orange)]" />
            )}
            <Settings
              className={cn(
                "w-4 h-4 shrink-0",
                isItemActive("settings")
                  ? "text-[var(--brand-orange)]"
                  : "text-muted-foreground"
              )}
            />
            {!isCollapsed && (
              <span className="truncate flex-1 text-left tracking-tight">
                Settings
              </span>
            )}
          </button>
        )}

        {currentUser &&
          (!isCollapsed ? (
            <div className="flex items-center justify-between gap-2 p-1.5 rounded-xl bg-muted/40 border border-border/70">
              <div className="flex items-center gap-2 overflow-hidden min-w-0">
                <div
                  className="w-7 h-7 rounded-full flex items-center justify-center text-[10px] font-bold text-white shrink-0"
                  style={{
                    backgroundColor: currentUser.avatar_color || "#525FE1",
                  }}
                >
                  {currentUser.name.charAt(0)}
                </div>
                <div className="truncate flex-1 min-w-0 leading-tight">
                  <div className="text-xs font-semibold text-foreground truncate">
                    {currentUser.name}
                  </div>
                  <div className="text-[10px] text-muted-foreground capitalize font-medium truncate">
                    {currentUser.role.replace("_", " ")}
                  </div>
                </div>
              </div>

              {onLogout && (
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={onLogout}
                  className="h-7 w-7 text-muted-foreground hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/20 shrink-0 rounded-lg"
                  title="Sign Out"
                  aria-label="Sign Out"
                >
                  <LogOut className="w-3.5 h-3.5" />
                </Button>
              )}
            </div>
          ) : (
            <button
              type="button"
              onClick={onLogout}
              className="w-8 h-8 rounded-full flex items-center justify-center text-[11px] font-bold text-white mx-auto cursor-pointer hover:ring-2 hover:ring-[var(--brand-orange)]/40 transition-all"
              style={{
                backgroundColor: currentUser.avatar_color || "#525FE1",
              }}
              title={`${currentUser.name} (${currentUser.role}) • Click to Sign Out`}
              aria-label="Sign Out"
            >
              {currentUser.name.charAt(0)}
            </button>
          ))}
      </div>
    </aside>
  );
}
