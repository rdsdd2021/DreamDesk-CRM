import type { SettingsTab } from "@/components/crm/SettingsHubWorkspace";

export interface ParsedNavState {
  hasUrlView: boolean;
  view: string | null;
  tab: SettingsTab | null;
  settingsMode: "directory" | "detail";
  leadId: number | null;
}

const VALID_SETTINGS_TABS = new Set<string>([
  "campaigns",
  "outcomes",
  "fields",
  "import",
  "whatsapp_setup",
  "api",
  "policies",
  "activity",
  "workspace",
  "updates",
]);

export function parseNavFromSearch(search: string): ParsedNavState {
  const params = new URLSearchParams(search || "");
  const rawView = params.get("view");
  const rawTab = params.get("tab");
  const rawLead = params.get("lead");

  const validTab =
    rawTab && VALID_SETTINGS_TABS.has(rawTab) ? (rawTab as SettingsTab) : null;
  const parsedLead = rawLead ? Number(rawLead) : NaN;
  const leadId =
    Number.isInteger(parsedLead) && parsedLead > 0 ? parsedLead : null;

  return {
    hasUrlView: Boolean(rawView),
    view: rawView || null,
    tab: validTab,
    settingsMode: validTab ? "detail" : "directory",
    leadId,
  };
}

export function buildNavUrl(state: {
  view: string;
  settingsSubTab: SettingsTab;
  settingsViewMode: "directory" | "detail";
  leadId?: number | null;
}): string {
  const params = new URLSearchParams();
  const isDefaultLeads = state.view === "leads";

  if (!isDefaultLeads || state.leadId) {
    params.set("view", state.view || "leads");
  }
  if (state.view === "settings" && state.settingsViewMode === "detail" && state.settingsSubTab) {
    params.set("tab", state.settingsSubTab);
  }
  if (state.leadId && Number.isFinite(state.leadId) && state.leadId > 0) {
    params.set("lead", String(state.leadId));
  }

  const qs = params.toString();
  return qs ? `/?${qs}` : "/";
}
