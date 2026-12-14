import { getDatabase } from "@/lib/db/database";
import { WorkspaceConfig } from "@/types/crm";

export const DEFAULT_WORKSPACE_CONFIG: WorkspaceConfig = {
  workspace_name: "DreamDesk CRM",
  domain_preset: "general",
  entity_singular: "Lead",
  entity_plural: "Leads",
  agent_singular: "Agent",
  agent_plural: "Agents",
  won_label: "Won",
  timezone: "Asia/Kolkata",
  currency: "INR",
};

export interface IndustryTemplateDef {
  id: string;
  name: string;
  description: string;
  config: Partial<WorkspaceConfig>;
  stages: Array<{
    id: string;
    label: string;
    subtitle: string;
    behavior: "positive" | "neutral" | "unreachable" | "negative";
    color: string;
    icon: string;
    is_funnel_stage: number;
    is_won: number;
    target_status: string | null;
  }>;
  fields: Array<{
    key_name: string;
    display_label: string;
    data_type: "string" | "number" | "date" | "boolean";
    filter_type: "faceted" | "range" | "search";
  }>;
}

export const INDUSTRY_TEMPLATES: IndustryTemplateDef[] = [
  {
    id: "general",
    name: "General CRM",
    description: "Clean, domain-neutral pipeline for any sales or service team.",
    config: {
      domain_preset: "general",
      entity_singular: "Lead",
      entity_plural: "Leads",
      agent_singular: "Agent",
      agent_plural: "Agents",
      won_label: "Won",
    },
    stages: [
      { id: "positive", label: "Qualified / Progressing", subtitle: "High intent & moving forward", behavior: "positive", color: "emerald", icon: "flame", is_funnel_stage: 1, is_won: 1, target_status: "Won" },
      { id: "neutral", label: "Follow-up", subtitle: "Needs callback or evaluation", behavior: "neutral", color: "amber", icon: "clock", is_funnel_stage: 1, is_won: 0, target_status: "Follow-up" },
      { id: "unreachable", label: "Unreachable", subtitle: "No answer / busy", behavior: "unreachable", color: "blue", icon: "phone", is_funnel_stage: 1, is_won: 0, target_status: null },
      { id: "negative", label: "Closed / Lost", subtitle: "Not interested or disqualified", behavior: "negative", color: "rose", icon: "x-circle", is_funnel_stage: 0, is_won: 0, target_status: "Not Interested" },
    ],
    fields: [
      { key_name: "city", display_label: "City / Region", data_type: "string", filter_type: "faceted" },
      { key_name: "source", display_label: "Lead Source", data_type: "string", filter_type: "faceted" },
    ],
  },
  {
    id: "b2b_sales",
    name: "B2B Sales & SaaS",
    description: "Deals, demos, proposals, and account executives.",
    config: {
      domain_preset: "b2b_sales",
      entity_singular: "Deal",
      entity_plural: "Deals",
      agent_singular: "Rep",
      agent_plural: "Reps",
      won_label: "Closed Won",
    },
    stages: [
      { id: "positive", label: "Demo & Proposal", subtitle: "Discovery, demo, or commercial proposal", behavior: "positive", color: "emerald", icon: "target", is_funnel_stage: 1, is_won: 1, target_status: "Won" },
      { id: "neutral", label: "Nurturing / Evaluation", subtitle: "Stakeholder review or budget check", behavior: "neutral", color: "amber", icon: "clock", is_funnel_stage: 1, is_won: 0, target_status: "Follow-up" },
      { id: "unreachable", label: "No Answer", subtitle: "Auto-retry queue", behavior: "unreachable", color: "blue", icon: "phone", is_funnel_stage: 1, is_won: 0, target_status: null },
      { id: "negative", label: "Closed Lost", subtitle: "Disqualified or lost to competitor", behavior: "negative", color: "rose", icon: "x-circle", is_funnel_stage: 0, is_won: 0, target_status: "Not Interested" },
    ],
    fields: [
      { key_name: "company", display_label: "Company", data_type: "string", filter_type: "search" },
      { key_name: "deal_value", display_label: "Deal Value", data_type: "number", filter_type: "range" },
      { key_name: "industry", display_label: "Industry", data_type: "string", filter_type: "faceted" },
    ],
  },
  {
    id: "real_estate",
    name: "Real Estate",
    description: "Property inquiries, site visits, and bookings.",
    config: {
      domain_preset: "real_estate",
      entity_singular: "Inquiry",
      entity_plural: "Inquiries",
      agent_singular: "Advisor",
      agent_plural: "Advisors",
      won_label: "Booked",
    },
    stages: [
      { id: "positive", label: "Site Visit & Booking", subtitle: "Visit scheduled or unit booked", behavior: "positive", color: "emerald", icon: "award", is_funnel_stage: 1, is_won: 1, target_status: "Won" },
      { id: "neutral", label: "Shortlisting / Finance", subtitle: "Comparing units or loan check", behavior: "neutral", color: "amber", icon: "clock", is_funnel_stage: 1, is_won: 0, target_status: "Follow-up" },
      { id: "unreachable", label: "Unreachable", subtitle: "Callback retry", behavior: "unreachable", color: "blue", icon: "phone", is_funnel_stage: 1, is_won: 0, target_status: null },
      { id: "negative", label: "Dropped", subtitle: "Budget mismatch or purchased elsewhere", behavior: "negative", color: "rose", icon: "x-circle", is_funnel_stage: 0, is_won: 0, target_status: "Not Interested" },
    ],
    fields: [
      { key_name: "property_type", display_label: "Property Type", data_type: "string", filter_type: "faceted" },
      { key_name: "budget", display_label: "Budget", data_type: "number", filter_type: "range" },
      { key_name: "preferred_location", display_label: "Preferred Location", data_type: "string", filter_type: "faceted" },
    ],
  },
  {
    id: "healthcare",
    name: "Healthcare & Clinics",
    description: "Patients, consultations, and appointment bookings.",
    config: {
      domain_preset: "healthcare",
      entity_singular: "Patient",
      entity_plural: "Patients",
      agent_singular: "Coordinator",
      agent_plural: "Coordinators",
      won_label: "Booked",
    },
    stages: [
      { id: "positive", label: "Consultation Booked", subtitle: "Appointment confirmed or visited", behavior: "positive", color: "emerald", icon: "check", is_funnel_stage: 1, is_won: 1, target_status: "Won" },
      { id: "neutral", label: "Callback / Reports", subtitle: "Awaiting reports or reschedule", behavior: "neutral", color: "amber", icon: "clock", is_funnel_stage: 1, is_won: 0, target_status: "Follow-up" },
      { id: "unreachable", label: "No Response", subtitle: "Retry queue", behavior: "unreachable", color: "blue", icon: "phone", is_funnel_stage: 1, is_won: 0, target_status: null },
      { id: "negative", label: "Cancelled / Opt-out", subtitle: "Did not proceed", behavior: "negative", color: "rose", icon: "x-circle", is_funnel_stage: 0, is_won: 0, target_status: "Not Interested" },
    ],
    fields: [
      { key_name: "department", display_label: "Specialty / Dept", data_type: "string", filter_type: "faceted" },
      { key_name: "location", display_label: "Branch / City", data_type: "string", filter_type: "faceted" },
    ],
  },
  {
    id: "admissions",
    name: "Education & Admissions",
    description: "Students, campus visits, counseling, and enrollments.",
    config: {
      domain_preset: "admissions",
      entity_singular: "Student",
      entity_plural: "Students",
      agent_singular: "Counselor",
      agent_plural: "Counselors",
      won_label: "Admitted",
    },
    stages: [
      { id: "positive", label: "Progressing", subtitle: "High intent & applied", behavior: "positive", color: "emerald", icon: "flame", is_funnel_stage: 1, is_won: 1, target_status: "Admitted" },
      { id: "neutral", label: "Follow-up", subtitle: "Needs another call", behavior: "neutral", color: "amber", icon: "clock", is_funnel_stage: 1, is_won: 0, target_status: "Follow-up" },
      { id: "unreachable", label: "Unreachable", subtitle: "No answer / busy", behavior: "unreachable", color: "blue", icon: "phone", is_funnel_stage: 1, is_won: 0, target_status: null },
      { id: "negative", label: "Closed", subtitle: "Not interested / lost", behavior: "negative", color: "rose", icon: "x-circle", is_funnel_stage: 0, is_won: 0, target_status: "Not Interested" },
    ],
    fields: [
      { key_name: "stream", display_label: "Course / Program", data_type: "string", filter_type: "faceted" },
      { key_name: "city", display_label: "City", data_type: "string", filter_type: "faceted" },
    ],
  },
];

export class WorkspaceConfigService {
  static getConfig(): WorkspaceConfig {
    const db = getDatabase();
    try {
      const row = db
        .prepare("SELECT config FROM crm_policies WHERE id = 'workspace_settings'")
        .get() as { config: string } | undefined;
      if (!row?.config) return { ...DEFAULT_WORKSPACE_CONFIG };
      const parsed = typeof row.config === "string" ? JSON.parse(row.config) : row.config;
      return { ...DEFAULT_WORKSPACE_CONFIG, ...parsed };
    } catch {
      return { ...DEFAULT_WORKSPACE_CONFIG };
    }
  }

  static updateConfig(updates: Partial<WorkspaceConfig>, performedBy = "Admin"): WorkspaceConfig {
    const db = getDatabase();
    const current = this.getConfig();
    const merged: WorkspaceConfig = {
      ...current,
      ...updates,
      workspace_name: String(updates.workspace_name ?? current.workspace_name).trim() || DEFAULT_WORKSPACE_CONFIG.workspace_name,
      entity_singular: String(updates.entity_singular ?? current.entity_singular).trim() || "Lead",
      entity_plural: String(updates.entity_plural ?? current.entity_plural).trim() || "Leads",
      agent_singular: String(updates.agent_singular ?? current.agent_singular).trim() || "Agent",
      agent_plural: String(updates.agent_plural ?? current.agent_plural).trim() || "Agents",
      won_label: String(updates.won_label ?? current.won_label).trim() || "Won",
    };

    db.prepare(`
      INSERT INTO crm_policies (id, name, description, policy_type, is_enabled, config, updated_at)
      VALUES (
        'workspace_settings',
        'Workspace Terminology & Domain Config',
        'Customizable business domain, entity labels, and workspace defaults.',
        'workspace_settings',
        1,
        @config,
        CURRENT_TIMESTAMP
      )
      ON CONFLICT(id) DO UPDATE SET
        config = @config,
        updated_at = CURRENT_TIMESTAMP
    `).run({ config: JSON.stringify(merged) });

    db.prepare(`
      INSERT INTO activity_logs (action_type, description, affected_count, metadata, performed_by)
      VALUES ('workspace_config_update', @desc, 0, @meta, @by)
    `).run({
      desc: `Updated workspace terminology (${merged.entity_plural} / ${merged.agent_plural} / ${merged.won_label})`,
      meta: JSON.stringify(merged),
      by: performedBy,
    });

    return merged;
  }

  static applyIndustryTemplate(templateId: string, performedBy = "Admin"): WorkspaceConfig {
    const tpl = INDUSTRY_TEMPLATES.find((t) => t.id === templateId);
    if (!tpl) throw new Error(`Unknown template: ${templateId}`);

    const db = getDatabase();
    const updatedConfig = this.updateConfig(tpl.config, performedBy);

    // Upsert the 4 core stage labels/behaviors/is_won/target_status without wiping custom user stages
    const upsertStage = db.prepare(`
      INSERT INTO disposition_categories (id, label, subtitle, behavior, color, icon, display_order, is_funnel_stage, is_won, target_status)
      VALUES (@id, @label, @subtitle, @behavior, @color, @icon, @display_order, @is_funnel_stage, @is_won, @target_status)
      ON CONFLICT(id) DO UPDATE SET
        label = excluded.label,
        subtitle = excluded.subtitle,
        color = excluded.color,
        icon = excluded.icon,
        is_won = excluded.is_won,
        target_status = excluded.target_status,
        updated_at = CURRENT_TIMESTAMP
    `);

    const upsertField = db.prepare(`
      INSERT OR IGNORE INTO lead_schema_meta (id, key_name, display_label, data_type, filter_type, is_filterable, is_visible, display_order)
      VALUES (@id, @key_name, @display_label, @data_type, @filter_type, 1, 1, @display_order)
    `);

    const tx = db.transaction(() => {
      tpl.stages.forEach((s, idx) => {
        upsertStage.run({ ...s, display_order: idx + 1 });
      });
      tpl.fields.forEach((f, idx) => {
        upsertField.run({
          id: `meta_${f.key_name}`,
          key_name: f.key_name,
          display_label: f.display_label,
          data_type: f.data_type,
          filter_type: f.filter_type,
          display_order: 20 + idx,
        });
      });
    });
    tx();

    return updatedConfig;
  }
}
