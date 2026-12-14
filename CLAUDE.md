@AGENTS.md

## Architecture & Key File Inventory (Recent Additions)

- **Workspace Domain & Terminology**:
  - `src/lib/services/workspaceConfigService.ts`: `WorkspaceConfigService` and `INDUSTRY_TEMPLATES` (`general`, `b2b_sales`, `real_estate`, `healthcare`, `admissions`), managing workspace naming, entity/agent/won labels, and `is_won` stage seeding in `crm_policies` (`workspace_settings`).
  - `src/app/api/workspace/config/route.ts`: `GET` / `PATCH` endpoint to fetch workspace config/templates and apply presets or custom terminology (Admin-only for `PATCH`).
  - `src/components/crm/WorkspaceSettingsModal.tsx`: Admin modal for switching Industry Packs and editing workspace terminology.
- **Analytics Drill-Down & Calculation Tooltips**:
  - `src/app/api/analytics/drilldown/route.ts`: `GET` endpoint supporting 15 `AnalyticsDrilldownType` modes (`all_calls`, `connected_calls`, `short_drop_calls`, `missed_inbound`, `unmatched_calls`, `duration_leads`, `won_leads`, `unlogged_leads`, `leads_dialled`, `disp_without_log`, `log_without_disp`, `mismatch_dials`, `disposition_dialled`, `funnel_moves`, `stage_won_moves`).
  - `src/components/crm/AnalyticsDrilldownDrawer.tsx`: Paginated, searchable slide-over drawer for inspecting lead/call/funnel drill-down records.
  - `src/components/ui/InfoTip.tsx`: Reusable `<InfoTip />` tooltip component displaying metric label, monospace formula, and description.
