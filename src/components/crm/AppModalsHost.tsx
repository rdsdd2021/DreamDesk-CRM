"use client";

import React from "react";
import {
  Lead,
  SchemaMeta,
  User,
  Disposition,
  DispositionCategory,
  FilterParams,
  LeadSummaryStats,
  Campaign,
  WorkspaceConfig,
} from "@/types/crm";
import { AppSidebar } from "@/components/layout/AppSidebar";
import { MobileBottomNav } from "@/components/layout/MobileBottomNav";
import { CommandCenter } from "@/components/crm/CommandCenter";
import { WorkQueueId } from "@/components/crm/WorkQueueTabs";
import { KeyboardShortcutsModal } from "@/components/crm/KeyboardShortcutsModal";
import { BulkActionBar } from "@/components/crm/BulkActionBar";
import { BulkAssignModal } from "@/components/crm/BulkAssignModal";
import { BulkTagsModal } from "@/components/crm/BulkTagsModal";
import { BulkCampaignModal } from "@/components/crm/BulkCampaignModal";
import { BulkFieldModal } from "@/components/crm/BulkFieldModal";
import { ChangeImpactWarningModal, LeadImpactPreview } from "@/components/crm/ChangeImpactWarningModal";
import { EnhancedLeadDrawer } from "@/components/crm/EnhancedLeadDrawer";
import { TasksModal } from "@/components/crm/TasksModal";
import { DuplicatesModal } from "@/components/crm/DuplicatesModal";
import { WhatsAppModal } from "@/components/crm/WhatsAppModal";
import { TeamModal } from "@/components/crm/TeamModal";
import { BackgroundJobsTracker } from "@/components/crm/BackgroundJobsTracker";
import { SystemDiagnosticsDrawer } from "@/components/crm/SystemDiagnosticsDrawer";
import { WorkspaceSettingsModal } from "@/components/crm/WorkspaceSettingsModal";
import { ApiKeysDialog } from "@/components/crm/ApiKeysDialog";
import { GlobalAiCopilotDrawer } from "@/components/crm/GlobalAiCopilotDrawer";
import { AddLeadModal } from "@/components/crm/AddLeadModal";
import { Sheet, SheetContent, SheetTitle, SheetDescription } from "@/components/ui/sheet";

export interface InlineImpactState {
  leadId: number;
  field: string;
  value: any;
  targetLabel: string;
  preview: LeadImpactPreview;
}

export interface AppModalsHostProps {
  currentUser: User | null;
  permissions: any;
  canAccessView: (viewId: string) => boolean;
  currentView: string;
  setCurrentView: (view: string) => void;
  orgName: string;
  setOrgName: (name: string) => void;
  workspaceConfig: WorkspaceConfig;
  setWorkspaceConfig: (config: WorkspaceConfig) => void;
  onLogout: () => void;
  roleMode: "admin" | "counselor";
  activeCounselorId: string;

  leads: Lead[];
  setLeads: React.Dispatch<React.SetStateAction<Lead[]>>;
  users: User[];
  schemaMeta: SchemaMeta[];
  campaigns: Campaign[];
  dispositions: Disposition[];
  dispositionCategories: DispositionCategory[];
  stageOptions: string[];
  totalCount: number;
  totalFilteredCount: number;
  setTotalFilteredCount: React.Dispatch<React.SetStateAction<number>>;
  summary: LeadSummaryStats;
  globalSummary: LeadSummaryStats;
  selectedFacets: Record<string, string[]>;
  setSelectedFacets: React.Dispatch<React.SetStateAction<Record<string, string[]>>>;
  setSearch: (s: string) => void;
  setPage: (p: number) => void;

  isTelecaller: boolean;
  selectedLeadIds: number[];
  isAllFilteredSelected: boolean;
  filterParamsObject: FilterParams;
  onSelectAllFiltered: () => void;
  onClearSelection: () => void;
  onBulkStatusChange: (status: string) => void;
  onBulkDelete: () => void;
  onExportCsv: () => void;
  onBulkCampaignChange: (campaignId: string | null) => void;
  onAssignComplete: (affected: number, message: string) => void;
  onBulkTagsApplied: (message: string) => void;

  isCommandCenterOpen: boolean;
  setIsCommandCenterOpen: (open: boolean) => void;
  isAssignModalOpen: boolean;
  setIsAssignModalOpen: (open: boolean) => void;
  isAddLeadModalOpen: boolean;
  setIsAddLeadModalOpen: (open: boolean) => void;
  isBulkTagsModalOpen: boolean;
  setIsBulkTagsModalOpen: (open: boolean) => void;
  isBulkCampaignModalOpen: boolean;
  setIsBulkCampaignModalOpen: (open: boolean) => void;
  isBulkFieldModalOpen: boolean;
  setIsBulkFieldModalOpen: (open: boolean) => void;
  isTasksModalOpen: boolean;
  setIsTasksModalOpen: (open: boolean) => void;
  isTeamModalOpen: boolean;
  setIsTeamModalOpen: (open: boolean) => void;
  isShortcutsOpen: boolean;
  setIsShortcutsOpen: (open: boolean) => void;
  isDuplicatesModalOpen: boolean;
  setIsDuplicatesModalOpen: (open: boolean) => void;
  isMobileNavOpen: boolean;
  setIsMobileNavOpen: (open: boolean) => void;
  isDiagnosticsOpen: boolean;
  setIsDiagnosticsOpen: (open: boolean) => void;
  isWorkspaceSettingsOpen: boolean;
  setIsWorkspaceSettingsOpen: (open: boolean) => void;
  isApiKeysOpen: boolean;
  setIsApiKeysOpen: (open: boolean) => void;
  isAiCopilotOpen: boolean;
  setIsAiCopilotOpen: (open: boolean) => void;

  inlineImpactState: InlineImpactState | null;
  setInlineImpactState: React.Dispatch<React.SetStateAction<InlineImpactState | null>>;
  inlineImpactLoading: boolean;
  setInlineImpactLoading: React.Dispatch<React.SetStateAction<boolean>>;
  executeInlineFieldUpdate: (leadId: number, field: string, value: any) => Promise<void>;

  selectedLeadForDetail: Lead | null;
  setSelectedLeadForDetail: React.Dispatch<React.SetStateAction<Lead | null>>;
  whatsAppTargetLead: Lead | null;
  setWhatsAppTargetLead: React.Dispatch<React.SetStateAction<Lead | null>>;
  onUpdateLeadStatus: (leadId: number, status: string) => Promise<void>;
  onAssignSingleLead: (leadId: number, userId: string) => Promise<void>;
  onNextLead: () => void;
  onPrevLead: () => void;
  hasPrevLead: boolean;
  hasNextLead: boolean;
  currentLeadIndex: number;
  globalLeadIndex: number;
  effectiveTotalCount: number;
  activeQueue: WorkQueueId;
  lastLocalMutationRef: React.MutableRefObject<number>;

  showToast: (text: string, type?: "success" | "error") => void;
  fetchLeads: (silent?: boolean) => Promise<void>;
  refreshUsers: () => Promise<void>;
  refreshCampaigns: () => Promise<void>;
  loadMetaAndUsers: () => Promise<void>;
}

/**
 * Hosts all global modals, drawers, command palettes, bulk action bars,
 * and mobile navigation sheets outside the main workspace layout.
 */
export function AppModalsHost({
  currentUser,
  permissions,
  canAccessView,
  currentView,
  setCurrentView,
  orgName,
  setOrgName,
  workspaceConfig,
  setWorkspaceConfig,
  onLogout,
  roleMode,
  activeCounselorId,
  leads,
  setLeads,
  users,
  schemaMeta,
  campaigns,
  dispositions,
  dispositionCategories,
  stageOptions,
  totalCount,
  totalFilteredCount,
  setTotalFilteredCount,
  summary,
  globalSummary,
  selectedFacets,
  setSelectedFacets,
  setSearch,
  setPage,
  isTelecaller,
  selectedLeadIds,
  isAllFilteredSelected,
  filterParamsObject,
  onSelectAllFiltered,
  onClearSelection,
  onBulkStatusChange,
  onBulkDelete,
  onExportCsv,
  onBulkCampaignChange,
  onAssignComplete,
  onBulkTagsApplied,
  isCommandCenterOpen,
  setIsCommandCenterOpen,
  isAssignModalOpen,
  setIsAssignModalOpen,
  isAddLeadModalOpen,
  setIsAddLeadModalOpen,
  isBulkTagsModalOpen,
  setIsBulkTagsModalOpen,
  isBulkCampaignModalOpen,
  setIsBulkCampaignModalOpen,
  isBulkFieldModalOpen,
  setIsBulkFieldModalOpen,
  isTasksModalOpen,
  setIsTasksModalOpen,
  isTeamModalOpen,
  setIsTeamModalOpen,
  isShortcutsOpen,
  setIsShortcutsOpen,
  isDuplicatesModalOpen,
  setIsDuplicatesModalOpen,
  isMobileNavOpen,
  setIsMobileNavOpen,
  isDiagnosticsOpen,
  setIsDiagnosticsOpen,
  isWorkspaceSettingsOpen,
  setIsWorkspaceSettingsOpen,
  isApiKeysOpen,
  setIsApiKeysOpen,
  isAiCopilotOpen,
  setIsAiCopilotOpen,
  inlineImpactState,
  setInlineImpactState,
  inlineImpactLoading,
  setInlineImpactLoading,
  executeInlineFieldUpdate,
  selectedLeadForDetail,
  setSelectedLeadForDetail,
  whatsAppTargetLead,
  setWhatsAppTargetLead,
  onUpdateLeadStatus,
  onAssignSingleLead,
  onNextLead,
  onPrevLead,
  hasPrevLead,
  hasNextLead,
  currentLeadIndex,
  globalLeadIndex,
  effectiveTotalCount,
  activeQueue,
  lastLocalMutationRef,
  showToast,
  fetchLeads,
  refreshUsers,
  refreshCampaigns,
  loadMetaAndUsers,
}: AppModalsHostProps) {
  return (
    <>
      {/* Global Command Center (Ctrl+K) */}
      <CommandCenter
        open={isCommandCenterOpen}
        onOpenChange={setIsCommandCenterOpen}
        allowedViews={permissions?.allowedViews}
        canImportLeads={Boolean(permissions?.canImportLeads)}
        onSelectView={(v) => {
          if (!canAccessView(v)) return;
          setCurrentView(v);
        }}
        onSelectLead={(l) => setSelectedLeadForDetail(l)}
        onOpenImport={() => {
          if (canAccessView("import") && permissions?.canImportLeads) {
            setCurrentView("import");
          }
        }}
        onOpenAddLead={
          currentUser?.role === "admin"
            ? () => setIsAddLeadModalOpen(true)
            : undefined
        }
      />

      {/* Admin Add Single Lead Modal */}
      <AddLeadModal
        isOpen={isAddLeadModalOpen}
        onClose={() => setIsAddLeadModalOpen(false)}
        users={users}
        campaigns={campaigns}
        schemaMeta={schemaMeta}
        stageOptions={stageOptions}
        entityLabel={workspaceConfig.entity_singular || "Lead"}
        onLeadCreated={(created, keepOpen) => {
          showToast(
            `${workspaceConfig.entity_singular || "Lead"} ${created.lead_code} (${created.name}) added`,
            "success"
          );
          fetchLeads(true);
          if (!keepOpen) {
            setSelectedLeadForDetail(created);
          }
        }}
        onOpenExistingLead={(existing) => {
          setSelectedLeadForDetail(existing);
        }}
      />

      {/* Floating Sticky Bulk Actions Bar */}
      {!isTelecaller && (
        <BulkActionBar
          selectedCount={selectedLeadIds.length}
          totalFilteredCount={totalFilteredCount}
          isAllFilteredSelected={isAllFilteredSelected}
          onSelectAllFiltered={onSelectAllFiltered}
          onClearSelection={onClearSelection}
          onOpenAssignModal={permissions?.canAssignLeads ? () => setIsAssignModalOpen(true) : undefined}
          onBulkStatusChange={onBulkStatusChange}
          stageOptions={stageOptions}
          onBulkDelete={permissions?.canDeleteLeads ? onBulkDelete : undefined}
          onExportCsv={permissions?.canExportLeads ? onExportCsv : undefined}
          campaigns={campaigns}
          onBulkCampaignChange={onBulkCampaignChange}
          onOpenBulkCampaignModal={() => setIsBulkCampaignModalOpen(true)}
          onOpenBulkTagsModal={() => setIsBulkTagsModalOpen(true)}
          onOpenBulkFieldModal={currentUser?.role === "admin" ? () => setIsBulkFieldModalOpen(true) : undefined}
        />
      )}

      {/* Bulk Assignment Modal */}
      <BulkAssignModal
        isOpen={isAssignModalOpen}
        onClose={() => setIsAssignModalOpen(false)}
        users={users}
        selectedLeadIds={selectedLeadIds}
        totalFilteredCount={totalFilteredCount}
        isAllFilteredSelected={isAllFilteredSelected}
        currentFilterParams={filterParamsObject}
        currentUser={currentUser}
        onAssignComplete={onAssignComplete}
      />

      {/* Bulk Tags Modal */}
      <BulkTagsModal
        isOpen={isBulkTagsModalOpen}
        onClose={() => setIsBulkTagsModalOpen(false)}
        selectedLeadIds={selectedLeadIds}
        totalFilteredCount={totalFilteredCount}
        isAllFilteredSelected={isAllFilteredSelected}
        currentFilterParams={filterParamsObject}
        onTagsApplied={onBulkTagsApplied}
      />

      {/* Bulk Campaign Re-attribution Modal */}
      <BulkCampaignModal
        isOpen={isBulkCampaignModalOpen}
        onClose={() => setIsBulkCampaignModalOpen(false)}
        campaigns={campaigns}
        selectedLeadIds={selectedLeadIds}
        totalFilteredCount={totalFilteredCount}
        isAllFilteredSelected={isAllFilteredSelected}
        currentFilterParams={filterParamsObject}
        onCampaignApplied={(msg) => {
          showToast(msg, "success");
          onClearSelection();
          fetchLeads(true);
          refreshCampaigns();
        }}
      />

      <ChangeImpactWarningModal
        isOpen={Boolean(inlineImpactState)}
        onClose={() => {
          if (!inlineImpactLoading) setInlineImpactState(null);
        }}
        onConfirm={async () => {
          if (!inlineImpactState) return;
          setInlineImpactLoading(true);
          try {
            await executeInlineFieldUpdate(
              inlineImpactState.leadId,
              inlineImpactState.field,
              inlineImpactState.value
            );
            setInlineImpactState(null);
          } finally {
            setInlineImpactLoading(false);
          }
        }}
        loading={inlineImpactLoading}
        action="assign_change"
        targetLabel={inlineImpactState?.targetLabel || ""}
        sourceContext="table_inline"
        preview={inlineImpactState?.preview || null}
      />

      {/* Admin Bulk Edit Field Modal */}
      <BulkFieldModal
        isOpen={isBulkFieldModalOpen}
        onClose={() => setIsBulkFieldModalOpen(false)}
        schemaMeta={schemaMeta}
        selectedLeadIds={selectedLeadIds}
        totalFilteredCount={totalFilteredCount}
        isAllFilteredSelected={isAllFilteredSelected}
        currentFilterParams={filterParamsObject}
        onComplete={(msg) => {
          showToast(msg, "success");
          onClearSelection();
          fetchLeads(true);
        }}
        onError={(err) => showToast(err, "error")}
      />

      {/* Enhanced Multi-Tab Lead Drawer */}
      <EnhancedLeadDrawer
        lead={selectedLeadForDetail}
        isOpen={Boolean(selectedLeadForDetail)}
        onClose={() => {
          setSelectedLeadForDetail(null);
        }}
        users={users}
        schemaMeta={schemaMeta}
        campaigns={campaigns}
        currentUser={currentUser}
        initialDispositions={dispositions}
        initialCategories={dispositionCategories}
        onUpdateLeadStatus={onUpdateLeadStatus}
        onAssignLead={onAssignSingleLead}
        onLeadUpdated={(rawUpdatedLead, isAdvancing, options) => {
          if (!rawUpdatedLead) return;
          if (!options?.passiveSync) {
            lastLocalMutationRef.current = Date.now();
          }
          const updatedLead: Lead = (rawUpdatedLead as any).lead || rawUpdatedLead;
          if (!updatedLead || !updatedLead.id) return;

          if (!isAdvancing) {
            setSelectedLeadForDetail((prev) =>
              prev && String(prev.id) === String(updatedLead.id) ? updatedLead : prev
            );
          }

          const isUncalledTodayQueue =
            activeQueue === "uncalled_today" ||
            selectedFacets.calling_recency?.[0] === "uncalled_today";
          const shouldEvictFromUncalledToday =
            isUncalledTodayQueue &&
            !options?.passiveSync &&
            (Number(updatedLead.attempt_count || 0) > 0 || Boolean(updatedLead.disposition_id));

          if (shouldEvictFromUncalledToday) {
            setLeads((prev) => prev.filter((l) => String(l.id) !== String(updatedLead.id)));
            setTotalFilteredCount((prev) => Math.max(0, prev - 1));
          } else {
            setLeads((prev) =>
              prev.map((l) => (String(l.id) === String(updatedLead.id) ? updatedLead : l))
            );
          }
        }}
        onNextLead={onNextLead}
        onPrevLead={onPrevLead}
        hasPrevLead={hasPrevLead}
        hasNextLead={hasNextLead}
        nextLeadId={currentLeadIndex >= 0 && currentLeadIndex < leads.length - 1 ? leads[currentLeadIndex + 1]?.id : undefined}
        prevLeadId={currentLeadIndex > 0 ? leads[currentLeadIndex - 1]?.id : undefined}
        leadIndex={globalLeadIndex}
        totalLeadsCount={effectiveTotalCount}
      />

      {/* Scheduled Tasks & Callbacks Modal */}
      <TasksModal
        isOpen={isTasksModalOpen}
        onClose={() => setIsTasksModalOpen(false)}
        roleMode={roleMode}
        activeCounselorId={activeCounselorId}
        onSelectLeadById={async (leadId) => {
          const found = leads.find((l) => l.id === leadId);
          if (found) {
            setSelectedLeadForDetail(found);
          } else {
            try {
              const res = await fetch(`/api/leads?search=${leadId}&limit=1&include_facets=0`);
              const data = await res.json();
              if (data.leads && data.leads.length > 0) {
                setSelectedLeadForDetail(data.leads[0]);
              }
            } catch (e) {
              console.error("Failed to load lead by id:", e);
            }
          }
          setIsTasksModalOpen(false);
        }}
      />

      {/* Team Modal */}
      <TeamModal
        isOpen={isTeamModalOpen}
        onClose={() => setIsTeamModalOpen(false)}
        users={users}
        totalAssignedLeads={summary.assignedCount}
        currentUser={currentUser}
        canManageTeam={permissions?.canManageTeam}
        onUserAdded={() => {
          refreshUsers();
          showToast("Counselor added to team successfully", "success");
        }}
        onUserUpdated={() => {
          refreshUsers();
        }}
      />

      {/* Keyboard Shortcuts Cheat Sheet Modal */}
      <KeyboardShortcutsModal
        isOpen={isShortcutsOpen}
        onClose={() => setIsShortcutsOpen(false)}
      />

      {/* Duplicates Radar & Merge Modal */}
      <DuplicatesModal
        isOpen={isDuplicatesModalOpen}
        onClose={() => setIsDuplicatesModalOpen(false)}
        onMergeComplete={(mergedCount) => {
          showToast(`Successfully merged ${mergedCount} duplicate record${mergedCount === 1 ? "" : "s"}`, "success");
          fetchLeads(true);
        }}
      />

      {/* Shared WhatsApp Template Messenger Modal */}
      <WhatsAppModal
        isOpen={whatsAppTargetLead !== null}
        onClose={() => setWhatsAppTargetLead(null)}
        lead={whatsAppTargetLead}
        currentUser={users.find((u) => u.id === activeCounselorId) || null}
      />

      {/* Mobile Navigation Drawer Sheet */}
      <Sheet open={isMobileNavOpen} onOpenChange={setIsMobileNavOpen}>
        <SheetContent side="right" className="p-0 w-72 sm:w-80 border-l border-border/80" showCloseButton={false}>
          <SheetTitle className="sr-only">Navigation Menu</SheetTitle>
          <SheetDescription className="sr-only">Main CRM navigation and workspace switcher</SheetDescription>
          <AppSidebar
            currentView={currentView}
            onSelectView={(v) => {
              setCurrentView(v);
              setIsMobileNavOpen(false);
            }}
            collapsed={false}
            onToggleCollapse={() => {}}
            totalLeadsCount={totalCount}
            unassignedCount={globalSummary.unassignedCount || summary.unassignedCount}
            counselorsCount={users.length}
            currentUser={currentUser}
            allowedViews={permissions?.allowedViews}
            onLogout={onLogout}
            orgName={orgName}
            onOpenDiagnostics={() => {
              setIsMobileNavOpen(false);
              setIsDiagnosticsOpen(true);
            }}
            onOpenApiKeys={() => {
              setIsMobileNavOpen(false);
              setIsApiKeysOpen(true);
            }}
            isMobileDrawer={true}
            onCloseMobileDrawer={() => setIsMobileNavOpen(false)}
          />
        </SheetContent>
      </Sheet>

      {/* Ergonomic Mobile Bottom Navigation Bar (Visible only on mobile screens) */}
      <MobileBottomNav
        currentView={currentView}
        onSelectView={(v) => setCurrentView(v)}
        onOpenSearch={() => setIsCommandCenterOpen(true)}
        onOpenMobileMenu={() => setIsMobileNavOpen(true)}
        pendingTasksCount={summary.statusBreakdown["Follow-up"] || 0}
        myLeadsCount={summary.totalLeads}
        allowedViews={permissions?.allowedViews}
      />

      {/* System Diagnostics & Database Health Drawer */}
      <SystemDiagnosticsDrawer
        isOpen={isDiagnosticsOpen}
        onClose={() => setIsDiagnosticsOpen(false)}
      />

      {/* Workspace Domain & Terminology Modal */}
      <WorkspaceSettingsModal
        isOpen={isWorkspaceSettingsOpen}
        onClose={() => setIsWorkspaceSettingsOpen(false)}
        currentConfig={workspaceConfig}
        onSaved={(updated) => {
          setWorkspaceConfig(updated);
          if (updated.workspace_name) setOrgName(updated.workspace_name);
          loadMetaAndUsers();
        }}
      />

      {/* External API Keys Management Modal */}
      <ApiKeysDialog
        open={isApiKeysOpen}
        onOpenChange={setIsApiKeysOpen}
      />

      {/* Global CRM-Wide AI Copilot Drawer */}
      <GlobalAiCopilotDrawer
        isOpen={isAiCopilotOpen}
        onOpenChange={setIsAiCopilotOpen}
        currentUser={currentUser}
        currentView={currentView}
        onApplyFilters={(filters) => {
          if (filters.view && canAccessView(filters.view)) {
            setCurrentView(filters.view);
          } else {
            setCurrentView("leads");
          }
          if (filters.search !== undefined) setSearch(filters.search);
          const nextFacets: Record<string, string[]> = {};
          if (filters.facets && typeof filters.facets === "object") {
            for (const [k, vals] of Object.entries(filters.facets)) {
              if (Array.isArray(vals) && vals.length > 0) nextFacets[k] = vals;
            }
          }
          if (filters.status && filters.status.length > 0) nextFacets.status = filters.status;
          if (filters.campaign && filters.campaign.length > 0) nextFacets.campaign_id = filters.campaign;
          if (filters.campaign_id && filters.campaign_id.length > 0) nextFacets.campaign_id = filters.campaign_id;
          if (filters.assigned_to && filters.assigned_to.length > 0) nextFacets.assigned_to = filters.assigned_to;
          if (filters.disposition_id && filters.disposition_id.length > 0) nextFacets.disposition_id = filters.disposition_id;
          if (filters.tags && filters.tags.length > 0) nextFacets.tags = filters.tags;
          if (filters.calling_recency) nextFacets.calling_recency = [filters.calling_recency];
          if (Object.keys(nextFacets).length > 0) {
            setSelectedFacets(nextFacets);
          }
          setPage(1);
        }}
        onActionExecuted={(_actionType, message) => {
          showToast(message, "success");
          fetchLeads(true);
          refreshUsers();
        }}
      />

      {/* Non-Blocking Server Background Jobs Tracker */}
      <BackgroundJobsTracker
        onJobCompleted={() => {
          fetchLeads(true);
          refreshUsers();
        }}
      />
    </>
  );
}
