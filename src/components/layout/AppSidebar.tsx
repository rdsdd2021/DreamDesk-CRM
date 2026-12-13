"use client";

import React from "react";
import { APP_VERSION } from "@/lib/version";
import {
  GraduationCap,
  LayoutDashboard,
  Kanban,
  Target,
  Users,
  SlidersHorizontal,
  Upload,
  History,
  ChevronLeft,
  ChevronRight,
  Database,
  ShieldCheck,
  Activity,
  Layers,
  Clock,
  Tag,
  Sparkles,
  LogOut,
  MessageSquare,
  Smartphone,
  Download,
  Megaphone,
  KeyRound,
  BookOpen,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { User } from "@/types/crm";

interface AppSidebarProps {
  currentView: string;
  onSelectView: (view: string) => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
  totalLeadsCount: number;
  unassignedCount: number;
  counselorsCount: number;
  currentUser?: User | null;
  allowedViews?: string[];
  onLogout?: () => void;
  onOpenDiagnostics?: () => void;
  onOpenApiKeys?: () => void;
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
  unassignedCount,
  counselorsCount,
  currentUser,
  allowedViews,
  onLogout,
  onOpenDiagnostics,
  onOpenApiKeys,
  isMobileDrawer = false,
  onCloseMobileDrawer,
  orgName,
}: AppSidebarProps) {
  const isCollapsed = isMobileDrawer ? false : collapsed;

  const handleItemClick = (id: string) => {
    onSelectView(id);
    if (isMobileDrawer && onCloseMobileDrawer) {
      onCloseMobileDrawer();
    }
  };
  const navItems = [
    {
      id: "leads",
      label: "Leads Workspace",
      icon: GraduationCap,
      badge: totalLeadsCount > 0 ? totalLeadsCount.toLocaleString() : undefined,
    },
    {
      id: "tasks",
      label: "Scheduled Tasks",
      icon: Clock,
    },
    {
      id: "dashboard",
      label: "Dashboard & Analytics",
      icon: LayoutDashboard,
    },
    {
      id: "campaigns",
      label: "Campaigns & Sources",
      icon: Target,
    },
    {
      id: "dispositions",
      label: "Admissions Playbook",
      icon: Sparkles,
    },
    {
      id: "whatsapp",
      label: "WhatsApp Inbox",
      icon: MessageSquare,
    },
    {
      id: "fields",
      label: "Dynamic Schema Studio",
      icon: SlidersHorizontal,
    },
    {
      id: "team",
      label: "Counselors & Team",
      icon: Users,
      badge: counselorsCount > 0 ? String(counselorsCount) : undefined,
    },
    {
      id: "assignments",
      label: "Assignment Reports",
      icon: Layers,
    },
    {
      id: "broadcasts",
      label: "Broadcasts",
      icon: Megaphone,
    },
    {
      id: "import",
      label: "Batch CSV Import",
      icon: Upload,
    },
    {
      id: "activity",
      label: "Audit & Activity Log",
      icon: History,
    },
    {
      id: "policies",
      label: "Governance & Policies",
      icon: ShieldCheck,
    },
  ];

  return (
    <aside
      className={
        isMobileDrawer
          ? "w-full h-full bg-sidebar flex flex-col justify-between select-none"
          : `hidden md:flex border-r border-border/80 bg-sidebar flex-col justify-between transition-[color,background-color,border-color,opacity,transform] duration-150 ease-out shrink-0 z-20 select-none ${
              isCollapsed ? "w-16" : "w-60"
            }`
      }
    >
      {/* Top Branding */}
      <div>
        <div className="p-3.5 border-b border-border/60 flex items-center justify-between h-14">
          {!isCollapsed && (
            <div className="flex items-center gap-2.5 overflow-hidden">
              <img
                src="/logo.png"
                alt="DreamDesk CRM"
                className="w-8 h-8 rounded-lg object-contain shrink-0 bg-card/90 p-0.5 shadow-sm ring-1 ring-border/50"
              />
              <div className="truncate flex items-center gap-1.5">
                <span className="font-bold text-xs tracking-tight text-foreground truncate">
                  {orgName && orgName !== "DreamDesk CRM" ? orgName : "DreamDesk"}
                </span>
                {(!orgName || orgName === "DreamDesk CRM") && (
                  <span className="text-[10px] font-mono font-bold tracking-widest px-1.5 py-0.2 rounded bg-primary/10 text-primary border border-primary/20">
                    CRM
                  </span>
                )}
              </div>
            </div>
          )}

          {isCollapsed && (
            <img
              src="/logo.png"
              alt="DreamDesk CRM"
              className="w-7 h-7 rounded-lg object-contain mx-auto bg-card/90 p-0.5 shadow-xs ring-1 ring-border/50"
            />
          )}

          {!isMobileDrawer ? (
            <Button
              variant="ghost"
              size="icon"
              onClick={onToggleCollapse}
              className="h-6 w-6 text-muted-foreground hover:text-foreground shrink-0 hidden md:flex rounded-md"
              title={isCollapsed ? "Expand sidebar" : "Collapse sidebar"}
              aria-label={isCollapsed ? "Expand sidebar" : "Collapse sidebar"}>
              {isCollapsed ? <ChevronRight className="w-3 h-3" /> : <ChevronLeft className="w-3 h-3" />}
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

        {/* Navigation List */}
        <nav className="p-2 space-y-0.5">
          {!isCollapsed && (
            <div className="px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground/70">
              Workspace
            </div>
          )}

          {navItems
            .filter((item) => !allowedViews || allowedViews.length === 0 || allowedViews.includes(item.id))
            .map((item) => {
            const isActive = currentView === item.id;
            const Icon = item.icon;

            return (
              <button
                key={item.id}
                onClick={() => handleItemClick(item.id)}
                className={`w-full flex items-center gap-2.5 px-2.5 ${isMobileDrawer ? "py-2.5 h-10" : "py-1.5"} rounded-lg text-xs transition-[color,background-color,border-color,opacity,transform] duration-150 ease-out relative ${
                  isActive
                    ? "bg-primary/10 text-primary font-semibold border border-primary/20 shadow-2xs"
                    : "text-muted-foreground hover:text-foreground hover:bg-muted/60 font-medium"
                } ${isCollapsed ? "justify-center px-0 h-9" : isMobileDrawer ? "h-10" : "h-8"}`}
                title={isCollapsed ? item.label : undefined}
                aria-label={isCollapsed ? item.label : undefined}
              >
                {isActive && !isCollapsed && (
                  <span className="w-1 h-3.5 rounded-full bg-primary absolute -left-1" />
                )}
                <Icon
                  className={`w-4 h-4 shrink-0 transition-colors ${
                    isActive ? "text-primary" : "text-muted-foreground/80"
                  }`}
                />
                {!isCollapsed && (
                  <>
                    <span className="truncate flex-1 text-left tracking-tight">
                      {item.label}
                    </span>
                    {item.badge && (
                      <span
                        className={`text-[10px] font-mono tabular-nums px-1.5 py-0.2 rounded-md font-semibold shrink-0 border ${
                          isActive
                            ? "bg-primary text-primary-foreground border-primary"
                            : "bg-muted/80 text-muted-foreground border-border/60"
                        }`}
                      >
                        {item.badge}
                      </span>
                    )}
                  </>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      {/* Bottom User Profile & Performance Widget */}
      <div className="p-3 border-t border-border/60 bg-muted/20 space-y-2">
        {currentUser?.role === "admin" && !isCollapsed && (
          <div className="flex items-center gap-1.5">
            {onOpenApiKeys && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={onOpenApiKeys}
                className="flex-1 h-7 px-2 text-[11px] gap-1 justify-center bg-card"
              >
                <KeyRound className="w-3 h-3 text-primary" />
                <span>API &amp; Hooks</span>
              </Button>
            )}
            <a
              href="/api/docs"
              target="_blank"
              rel="noreferrer"
              className="flex-1 h-7 px-2 text-[11px] gap-1 inline-flex items-center justify-center rounded-md border border-border bg-card hover:bg-accent hover:text-accent-foreground font-medium transition-colors"
            >
              <BookOpen className="w-3 h-3 text-primary" />
              <span>API Docs</span>
            </a>
          </div>
        )}
        {currentUser && (
          !isCollapsed ? (
            <div className="flex items-center justify-between gap-2 p-1.5 rounded-lg bg-card border border-border/70">
              <div className="flex items-center gap-2 overflow-hidden min-w-0">
                <div
                  className="w-7 h-7 rounded-full flex items-center justify-center text-[10px] font-bold text-white shrink-0 shadow-2xs"
                  style={{ backgroundColor: currentUser.avatar_color || "#3b82f6" }}
                >
                  {currentUser.name.charAt(0)}
                </div>
                <div className="truncate flex-1 min-w-0">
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
                  className="h-6 w-6 text-muted-foreground hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/20 shrink-0"
                  title="Sign Out"
                 aria-label="Sign Out">
                  <LogOut className="w-3 h-3" />
                </Button>
              )}
            </div>
          ) : (
            <div
              className="w-7 h-7 rounded-full flex items-center justify-center text-[10px] font-bold text-white mx-auto shadow-2xs cursor-pointer hover:ring-2 hover:ring-primary/40 transition-[color,background-color,border-color,opacity,transform] duration-150 ease-out"
              style={{ backgroundColor: currentUser.avatar_color || "#3b82f6" }}
              title={`${currentUser.name} (${currentUser.role}) • Click to Sign Out`}
              onClick={onLogout}
            >
              {currentUser.name.charAt(0)}
            </div>
          )
        )}
      </div>
    </aside>
  );
}
