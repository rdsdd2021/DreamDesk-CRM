type HttpMethod = "get" | "post" | "put" | "patch" | "delete";

interface RouteMeta {
  summary: string;
  description?: string;
  tag: string;
  requestBody?: Record<string, any>;
  parameters?: Array<Record<string, any>>;
  responseExample?: any;
  auth?: boolean;
}

function q(name: string, type: "string" | "integer" | "boolean" = "string", required = false, extra?: Record<string, any>) {
  return {
    name,
    in: "query",
    required,
    schema: { type, ...(extra || {}) },
  };
}

function p(name: string, type: "string" | "integer" = "integer") {
  return {
    name,
    in: "path",
    required: true,
    example: type === "integer" ? 1 : "1",
    schema: { type },
  };
}

function jsonBody(properties: Record<string, any>, required?: string[]) {
  return {
    required: true,
    content: {
      "application/json": {
        schema: {
          type: "object",
          ...(required?.length ? { required } : {}),
          properties,
        },
      },
    },
  };
}

const PATHS: Record<string, Partial<Record<HttpMethod, RouteMeta>>> = {
  // ── Auth ──────────────────────────────────────────────────────────────────
  "/api/auth/login": {
    post: {
      tag: "Auth",
      summary: "Authenticate user & issue session cookie",
      auth: false,
      requestBody: jsonBody(
        {
          email: { type: "string", format: "email" },
          password: { type: "string" },
          locationInfo: { type: "object", additionalProperties: true },
        },
        ["email", "password"]
      ),
    },
  },
  "/api/auth/logout": {
    post: { tag: "Auth", summary: "Clear current session cookie" },
  },
  "/api/auth/me": {
    get: {
      tag: "Auth",
      summary: "Get currently authenticated user & permissions",
      responseExample: {
        authenticated: true,
        user: { id: "usr_admin", name: "Super Admin", email: "admin@dreamdesk.in", role: "admin" },
        permissions: { canViewAllLeads: true },
      },
    },
  },
  "/api/api-keys": {
    get: {
      tag: "Auth",
      summary: "List external API keys (Admin)",
      responseExample: {
        keys: [
          { id: "key_123", name: "n8n Integration", key_prefix: "dd_live_abc123", user_role: "admin", is_active: 1 },
        ],
      },
    },
    post: {
      tag: "Auth",
      summary: "Generate a new external API key (Admin)",
      requestBody: jsonBody(
        {
          name: { type: "string", example: "n8n Integration" },
          user_id: { type: "string", description: "Optional CRM user ID whose role/permissions this key inherits" },
        },
        ["name"]
      ),
    },
    delete: {
      tag: "Auth",
      summary: "Revoke / delete an external API key (Admin)",
      parameters: [q("id", "string", true)],
    },
  },

  // ── Leads ─────────────────────────────────────────────────────────────────
  "/api/leads": {
    get: {
      tag: "Leads",
      summary: "List leads with faceted filtering, search & pagination",
      parameters: [
        q("page", "integer", false, { default: 1 }),
        q("limit", "integer", false, { default: 50 }),
        q("search"),
        q("sortBy"),
        q("sortOrder", "string", false, { enum: ["asc", "desc"] }),
        q("status"),
        q("assigned_to"),
        q("campaign_id"),
        q("disposition_id"),
        q("date_from"),
        q("date_to"),
        q("calling_recency"),
        q("facet_calling_recency"),
        q("reassigned_only", "boolean"),
        q("include_facets", "boolean"),
      ],
      responseExample: {
        leads: [{ id: 6, lead_code: "LD-000003", name: "Kavita Reddy", phone: "+91 9848012345", status: "New" }],
        totalCount: 1,
      },
    },
    post: {
      tag: "Leads",
      summary: "Create a single lead (with E.164 phone normalization & duplicate check)",
      requestBody: jsonBody(
        {
          name: { type: "string", example: "Aarav Sharma" },
          phone: { type: "string", example: "+919876543210" },
          email: { type: "string", format: "email" },
          whatsapp_phone: { type: "string" },
          campaign_id: { type: "string" },
          assigned_to: { type: "string" },
          status: { type: "string", default: "New" },
          tags: { type: "array", items: { type: "string" } },
          attributes: { type: "object", additionalProperties: true },
          alternate_contacts: { type: "array", items: { type: "object", additionalProperties: true } },
          allow_duplicate: { type: "boolean", default: false },
        },
        ["name", "phone"]
      ),
      responseExample: {
        success: true,
        lead: { id: 10, lead_code: "LD-000010", name: "Aarav Sharma", phone: "+91 9876543210", status: "New" },
      },
    },
  },
  "/api/leads/by-phone": {
    get: {
      tag: "Leads",
      summary: "Get full Lead 360° bundle from ANY linked phone number (Primary, WhatsApp, Alternate, or attribute)",
      parameters: [
        q("phone", "string", true, { example: "9820112345" }),
        q("unmask", "boolean", false, { default: false }),
      ],
      responseExample: {
        success: true,
        matched_label: "Primary",
        lead: { id: 4, lead_code: "LD-000001", name: "Rohan Deshmukh", phone: "+91 9820112345" },
        activities: [],
        calls: [],
        tasks: [],
        whatsapp: { conversations: [], recent_messages: [] },
        other_matches: [],
      },
    },
  },
  "/api/leads/upsert": {
    post: {
      tag: "Leads",
      summary: "Create or merge-update a lead by phone number (ideal for web forms, Meta Ads, n8n)",
      requestBody: jsonBody(
        {
          name: { type: "string", example: "Aarav Sharma" },
          phone: { type: "string", example: "+919876543210" },
          email: { type: "string" },
          whatsapp_phone: { type: "string" },
          campaign_id: { type: "string" },
          assigned_to: { type: "string" },
          status: { type: "string" },
          tags: { type: "array", items: { type: "string" } },
          attributes: { type: "object", additionalProperties: true },
          force_overwrite_status: { type: "boolean", default: false },
          force_reassign: { type: "boolean", default: false },
        },
        ["phone"]
      ),
      responseExample: {
        success: true,
        action: "updated",
        matched_label: "Primary",
        lead: { id: 4, lead_code: "LD-000001", name: "Rohan Deshmukh" },
      },
    },
  },
  "/api/leads/{id}": {
    get: {
      tag: "Leads",
      summary: "Get single lead details by numeric ID or lead_code (e.g. LD-265380)",
      parameters: [
        {
          name: "id",
          in: "path",
          required: true,
          example: "LD-000001",
          description: "Numeric lead ID (e.g. 4) or lead_code (e.g. LD-000001)",
          schema: { type: "string" },
        },
      ],
      responseExample: {
        success: true,
        lead: {
          id: 4,
          lead_code: "LD-000001",
          name: "Rohan Deshmukh",
          phone: "+91 9820112345",
          status: "New",
        },
      },
    },
    delete: {
      tag: "Leads",
      summary: "Delete a lead by numeric ID or lead_code (Admin / canDeleteLeads)",
      parameters: [
        {
          name: "id",
          in: "path",
          required: true,
          example: "LD-000001",
          schema: { type: "string" },
        },
      ],
      responseExample: { success: true, deleted_id: 4 },
    },
  },
  "/api/leads/{id}/full": {
    get: {
      tag: "Lead Actions & Timeline",
      summary: "Get Lead 360° bundle (profile, timeline, calls, tasks, WhatsApp history) by ID or lead_code",
      parameters: [
        {
          name: "id",
          in: "path",
          required: true,
          example: "LD-000001",
          schema: { type: "string" },
        },
        q("unmask", "boolean", false, { default: false }),
      ],
      responseExample: {
        success: true,
        lead: { id: 4, lead_code: "LD-000001", name: "Rohan Deshmukh" },
        activities: [],
        calls: [],
        tasks: [],
        whatsapp: { conversations: [], recent_messages: [] },
      },
    },
  },
  "/api/leads/{id}/notes": {
    post: {
      tag: "Lead Actions & Timeline",
      summary: "Shortcut to add a quick note to a lead timeline (by ID or lead_code)",
      parameters: [
        {
          name: "id",
          in: "path",
          required: true,
          example: "LD-000001",
          schema: { type: "string" },
        },
      ],
      requestBody: jsonBody(
        {
          note: { type: "string", example: "Student confirmed campus visit for Monday 11 AM." },
          title: { type: "string", example: "Campus Visit Note" },
        },
        ["note"]
      ),
      responseExample: { success: true, lead_id: 4 },
    },
  },
  "/api/leads/import": {
    post: {
      tag: "Leads",
      summary: "Import leads batch (CSV/JSON)",
      requestBody: jsonBody(
        {
          records: { type: "array", items: { type: "object", additionalProperties: true } },
          sourceName: { type: "string" },
          campaignId: { type: "string" },
          skipDuplicates: { type: "boolean" },
          duplicateMode: { type: "string", enum: ["skip", "update", "merge"] },
          fieldMapping: { type: "object", additionalProperties: { type: "string" } },
          defaultStatus: { type: "string" },
        },
        ["records"]
      ),
    },
  },
  "/api/leads/import/chunk": {
    post: {
      tag: "Leads",
      summary: "Import chunked leads payload with background job tracking",
      requestBody: jsonBody({
        jobId: { type: "string" },
        chunkIndex: { type: "integer" },
        totalChunks: { type: "integer" },
        records: { type: "array", items: { type: "object", additionalProperties: true } },
        sourceName: { type: "string" },
        campaignId: { type: "string" },
      }),
    },
  },
  "/api/leads/generate": {
    post: {
      tag: "Leads",
      summary: "Generate synthetic test leads (Admin)",
      requestBody: jsonBody({ count: { type: "integer", default: 100 } }),
    },
  },
  "/api/leads/duplicates": {
    get: { tag: "Leads", summary: "List detected duplicate lead groups" },
    post: {
      tag: "Leads",
      summary: "Merge or resolve duplicate leads",
      requestBody: jsonBody(
        {
          primary_lead_id: { type: "integer" },
          duplicate_lead_ids: { type: "array", items: { type: "integer" } },
        },
        ["primary_lead_id", "duplicate_lead_ids"]
      ),
    },
  },
  "/api/leads/claim": {
    post: {
      tag: "Leads",
      summary: "Claim unassigned leads from the pool",
      requestBody: jsonBody({
        user_id: { type: "string" },
        count: { type: "integer", default: 10 },
      }),
    },
  },
  "/api/leads/auto-distribute": {
    get: { tag: "Leads", summary: "Preview auto-distribution pool & eligibility" },
    post: {
      tag: "Leads",
      summary: "Auto-distribute unassigned leads to active callers",
      requestBody: jsonBody({ count: { type: "integer" } }),
    },
  },
  "/api/leads/bulk-assign": {
    post: {
      tag: "Leads",
      summary: "Bulk assign leads to a caller or round-robin batch",
      requestBody: jsonBody({
        mode: { type: "string", enum: ["single", "round_robin"] },
        async: { type: "boolean" },
        lead_ids: { type: "array", items: { type: "integer" } },
        apply_to_all_filtered: { type: "boolean" },
        filter_params: { type: "object", additionalProperties: true },
        assigned_to: { type: "string" },
        total_to_assign: { type: "integer" },
        assignment_batch_id: { type: "string" },
        assignment_name: { type: "string" },
      }),
    },
  },
  "/api/leads/bulk-campaign": {
    post: {
      tag: "Leads",
      summary: "Bulk assign leads to a campaign",
      requestBody: jsonBody(
        {
          lead_ids: { type: "array", items: { type: "integer" } },
          campaign_id: { type: "string", nullable: true },
          apply_to_all_filtered: { type: "boolean" },
          filter_params: { type: "object", additionalProperties: true },
          task_config: { type: "object", additionalProperties: true },
        },
        ["campaign_id"]
      ),
    },
  },
  "/api/leads/bulk-status": {
    post: {
      tag: "Leads",
      summary: "Bulk update lead lifecycle status",
      requestBody: jsonBody(
        {
          lead_ids: { type: "array", items: { type: "integer" } },
          status: { type: "string" },
          apply_to_all_filtered: { type: "boolean" },
          filter_params: { type: "object", additionalProperties: true },
        },
        ["status"]
      ),
    },
  },
  "/api/leads/bulk-tags": {
    post: {
      tag: "Leads",
      summary: "Bulk add or remove tags on leads",
      requestBody: jsonBody(
        {
          lead_ids: { type: "array", items: { type: "integer" } },
          action: { type: "string", enum: ["add", "remove", "replace"] },
          tags: { type: "array", items: { type: "string" } },
          apply_to_all_filtered: { type: "boolean" },
          filter_params: { type: "object", additionalProperties: true },
          task_config: { type: "object", additionalProperties: true },
        },
        ["action", "tags"]
      ),
    },
  },
  "/api/leads/bulk-delete": {
    post: {
      tag: "Leads",
      summary: "Bulk delete leads (Admin)",
      requestBody: jsonBody({
        lead_ids: { type: "array", items: { type: "integer" } },
        apply_to_all_filtered: { type: "boolean" },
        filter_params: { type: "object", additionalProperties: true },
      }),
    },
  },
  "/api/leads/target-ids": {
    post: {
      tag: "Leads",
      summary: "Resolve matching lead IDs for current filter criteria",
      requestBody: jsonBody({
        filter_params: { type: "object", additionalProperties: true },
        limit: { type: "integer" },
      }),
    },
  },

  // ── Lead Actions & Timeline ───────────────────────────────────────────────
  "/api/leads/{id}/activities": {
    get: {
      tag: "Lead Actions & Timeline",
      summary: "Get unified chronological lead timeline",
      description:
        "Merges lead_activities, linked callsync_logs, and whatsapp_messages into a single chronological feed while excluding legacy 'Outbound Call Initiated' dial-intent noise.",
      parameters: [p("id", "integer")],
      responseExample: [
        {
          id: 12,
          lead_id: 4,
          activity_type: "call",
          title: "outgoing Call",
          new_value: "24s",
          performed_by_name: "Super Admin",
          created_at: "2026-12-15 01:30:00",
        },
        {
          id: -2000001,
          lead_id: 4,
          activity_type: "whatsapp",
          title: "WhatsApp Sent",
          description: "Hi, sharing the brochure.",
          new_value: "sent",
          performed_by_name: "Super Admin",
          created_at: "2026-12-15 01:25:00",
        },
      ],
    },
    post: {
      tag: "Lead Actions & Timeline",
      summary: "Add a quick note or manual activity to lead timeline",
      parameters: [p("id", "integer")],
      requestBody: jsonBody(
        {
          title: { type: "string" },
          description: { type: "string" },
          activity_type: { type: "string", default: "note" },
          metadata: { type: "object", additionalProperties: true },
        },
        ["description"]
      ),
    },
  },
  "/api/leads/{id}/calls": {
    get: {
      tag: "Lead Actions & Timeline",
      summary: "List recent Linkmy CallSync calls for this lead",
      description:
        "Returns up to 10 recent CallSync logs for the lead with resolved recording_url, duration_tier, and call metadata.",
      parameters: [p("id", "integer")],
      responseExample: {
        calls: [
          {
            id: 42,
            call_type: "outgoing",
            duration_sec: 64,
            duration_tier: "connected",
            ring_sec: 8,
            contact_number: "+919876543210",
            matched_label: "Primary",
            caller_name: "Super Admin",
            user_id: "usr_admin",
            call_timestamp: "2026-12-15 01:30:00",
            call_time_ist: "2026-12-15 07:00:00",
            recording_url: "https://callsync.example.com/play.php?id=42",
            sim_label: "SIM 1",
            contact_name: "Aarav Sharma",
            attempts_after_missed: 1,
            never_attended: false,
            callback_after_sec: 120,
            note: "Discussed fee structure",
            attempt_summary: "Answered on 1st attempt",
            is_already_logged: true,
          },
        ],
      },
    },
  },
  "/api/leads/{id}/disposition": {
    post: {
      tag: "Lead Actions & Timeline",
      summary: "Log call disposition / outcome & link to CallSync call",
      parameters: [p("id", "integer")],
      requestBody: jsonBody({
        disposition_id: { type: "string" },
        sub_disposition_id: { type: "string" },
        call_outcome: { type: "string", enum: ["connected", "answered", "unreachable"] },
        notes: { type: "string" },
        status: { type: "string" },
        callback_at: { type: "string", format: "date-time" },
        call_log_id: { type: "integer", nullable: true },
        call_source: {
          type: "string",
          enum: ["callsync", "other_phone", "whatsapp", "in_person"],
          default: "callsync",
        },
        other_phone_channel: {
          type: "string",
          enum: ["personal_sim", "whatsapp", "alternate_number", "in_person"],
          nullable: true,
        },
      }),
    },
    patch: {
      tag: "Lead Actions & Timeline",
      summary: "Log call disposition / outcome (alias for POST)",
      parameters: [p("id", "integer")],
      requestBody: jsonBody({
        disposition_id: { type: "string" },
        sub_disposition_id: { type: "string" },
        call_outcome: { type: "string", enum: ["connected", "answered", "unreachable"] },
        notes: { type: "string" },
        status: { type: "string" },
        callback_at: { type: "string", format: "date-time" },
        call_log_id: { type: "integer", nullable: true },
        call_source: {
          type: "string",
          enum: ["callsync", "other_phone", "whatsapp", "in_person"],
          default: "callsync",
        },
        other_phone_channel: {
          type: "string",
          enum: ["personal_sim", "whatsapp", "alternate_number", "in_person"],
          nullable: true,
        },
      }),
    },
  },
  "/api/leads/{id}/call-intent": {
    post: {
      tag: "Lead Actions & Timeline",
      summary: "Resolve click-to-call dial URI without logging activity noise",
      description:
        "Validates counselor access and formats the tel: dialUri using the configured default country code without writing an 'Outbound Call Initiated' activity entry.",
      parameters: [p("id", "integer")],
      requestBody: jsonBody({ contactId: { type: "string" } }),
      responseExample: {
        success: true,
        dialUri: "tel:+919876543210",
        maskedPhone: "******3210",
      },
    },
  },
  "/api/leads/{id}/contacts": {
    post: {
      tag: "Lead Actions & Timeline",
      summary: "Add alternate phone/guardian contact to a lead",
      parameters: [p("id", "integer")],
      requestBody: jsonBody(
        {
          phone: { type: "string" },
          label: { type: "string", example: "Father" },
          makePrimary: { type: "boolean" },
        },
        ["phone"]
      ),
    },
    patch: {
      tag: "Lead Actions & Timeline",
      summary: "Update alternate contact on a lead",
      parameters: [p("id", "integer")],
      requestBody: jsonBody(
        {
          contactId: { type: "string" },
          action: { type: "string", enum: ["make_primary", "delete"] },
        },
        ["contactId", "action"]
      ),
    },
  },
  "/api/leads/{id}/field": {
    patch: {
      tag: "Lead Actions & Timeline",
      summary: "Update a single lead field or dynamic attribute",
      parameters: [p("id", "integer")],
      requestBody: jsonBody(
        {
          field: { type: "string" },
          value: { nullable: true },
          override_policy: { type: "boolean" },
        },
        ["field"]
      ),
    },
  },
  "/api/leads/{id}/tags": {
    patch: {
      tag: "Lead Actions & Timeline",
      summary: "Update tags on a lead",
      parameters: [p("id", "integer")],
      requestBody: jsonBody({ tags: { type: "array", items: { type: "string" } } }, ["tags"]),
    },
  },
  "/api/leads/{id}/unmask": {
    post: {
      tag: "Lead Actions & Timeline",
      summary: "Audit-logged unmasking of masked lead phone number",
      parameters: [p("id", "integer")],
    },
  },

  // ── CallSync (Linkmy) ─────────────────────────────────────────────────────
  "/api/callsync/settings": {
    get: { tag: "CallSync", summary: "Get Linkmy CallSync configuration & caller mappings" },
    post: {
      tag: "CallSync",
      summary: "Update CallSync settings & company key",
      requestBody: jsonBody({
        api_url: { type: "string" },
        company_key: { type: "string" },
        is_enabled: { type: "boolean" },
        sync_interval_seconds: { type: "integer" },
      }),
    },
    put: {
      tag: "CallSync",
      summary: "Update CallSync settings (alias)",
      requestBody: jsonBody({
        api_url: { type: "string" },
        company_key: { type: "string" },
        is_enabled: { type: "boolean" },
        sync_interval_seconds: { type: "integer" },
      }),
    },
  },
  "/api/callsync/sync": {
    post: {
      tag: "CallSync",
      summary: "Trigger immediate or historical CallSync pull",
      requestBody: jsonBody({
        from: { type: "string", example: "2026-12-01" },
        to: { type: "string", example: "2026-12-05" },
        onlyUserId: { type: "string" },
      }),
    },
  },
  "/api/callsync/callers": {
    post: {
      tag: "CallSync",
      summary: "Map Linkmy caller_id to a CRM user",
      requestBody: jsonBody(
        {
          mappings: {
            type: "array",
            items: {
              type: "object",
              properties: {
                caller_id: { type: "integer" },
                user_id: { type: "string", nullable: true },
              },
            },
          },
        },
        ["mappings"]
      ),
    },
  },
  "/api/callsync/reconciliation": {
    get: {
      tag: "CallSync",
      summary: "Get reconciliation alerts (unverified dispositions, mismatched dispositions, unlogged calls, missed inbound calls, unknown numbers)",
      responseExample: {
        unverifiedDispositions: [],
        mismatchedDispositions: [],
        unloggedCalls: [],
        missedInboundCalls: [],
        unmatchedCalls: [],
      },
    },
  },
  "/api/callsync/reconcile/resolve": {
    post: {
      tag: "CallSync",
      summary: "Resolve a reconciliation item (confirm other phone, convert to RNR, re-link call, mark unlogged RNR, or dismiss)",
      requestBody: jsonBody(
        {
          action: {
            type: "string",
            enum: [
              "confirm_other_phone",
              "convert_to_rnr",
              "relink_call",
              "mark_unlogged_rnr",
              "dismiss_unlogged_call",
            ],
          },
          activityId: { type: "integer", description: "Required for confirm_other_phone, convert_to_rnr, relink_call" },
          callLogId: { type: "integer", description: "Required for relink_call, mark_unlogged_rnr, dismiss_unlogged_call" },
          otherPhoneChannel: {
            type: "string",
            enum: ["personal_sim", "whatsapp", "alternate_number", "in_person"],
          },
          notes: { type: "string" },
        },
        ["action"]
      ),
      responseExample: { ok: true, action: "confirm_other_phone" },
    },
  },
  "/api/callsync/unmatched": {
    get: {
      tag: "CallSync",
      summary: "List unmatched CallSync phone numbers",
      description:
        "Lists unmatched CallSync calls. Pass scope=mine_24h to restrict to the last 24 hours for the current user (or target userId for Admin / Team Lead / canViewAllLeads).",
      parameters: [
        q("scope", "string", false, { enum: ["mine_24h"] }),
        q("userId", "string", false, {
          description: "Optional user ID to inspect when scope=mine_24h (Admin / Team Lead only)",
        }),
      ],
      responseExample: { calls: [] },
    },
    post: {
      tag: "CallSync",
      summary: "Link unmatched call to existing lead or create new lead",
      requestBody: jsonBody({
        action: { type: "string", enum: ["link", "create_lead"] },
        callId: { type: "integer" },
        leadId: { type: "integer" },
        label: { type: "string" },
      }),
    },
  },

  // ── Dispositions & SOP ────────────────────────────────────────────────────
  "/api/dispositions": {
    get: {
      tag: "Dispositions & SOP",
      summary: "List dispositions (optionally filtered by campaign_id)",
      parameters: [q("campaign_id"), q("id")],
    },
    post: {
      tag: "Dispositions & SOP",
      summary: "Create disposition",
      requestBody: jsonBody(
        {
          name: { type: "string" },
          category: { type: "string", enum: ["positive", "neutral", "negative", "unreachable"] },
          code: { type: "string" },
          color: { type: "string" },
          score: { type: "integer" },
          requires_callback: { type: "boolean" },
          is_active: { type: "boolean" },
          linked_campaign_ids: { type: "array", items: { type: "string" } },
        },
        ["name", "category"]
      ),
    },
    patch: {
      tag: "Dispositions & SOP",
      summary: "Update disposition",
      requestBody: jsonBody({ id: { type: "string" }, name: { type: "string" }, is_active: { type: "boolean" } }, ["id"]),
    },
    delete: {
      tag: "Dispositions & SOP",
      summary: "Delete disposition",
      parameters: [q("id", "string", true)],
    },
  },
  "/api/dispositions/sub": {
    post: {
      tag: "Dispositions & SOP",
      summary: "Create sub-disposition reason",
      requestBody: jsonBody(
        {
          disposition_id: { type: "string" },
          name: { type: "string" },
          code: { type: "string" },
          score: { type: "integer" },
        },
        ["disposition_id", "name"]
      ),
    },
    delete: {
      tag: "Dispositions & SOP",
      summary: "Delete sub-disposition reason",
      parameters: [q("id", "string", true)],
    },
  },
  "/api/dispositions/categories": {
    get: {
      tag: "Dispositions & SOP",
      summary: "List customizable Visual Sales Funnel stages (disposition categories)",
      responseExample: {
        categories: [
          { id: "positive", label: "Progressing Forward", behavior: "positive", color: "emerald", icon: "flame", display_order: 1, is_funnel_stage: 1, recipe_count: 4, lead_count: 120 },
        ],
        totalLeads: 500,
        unloggedLeads: 80,
      },
    },
    post: {
      tag: "Dispositions & SOP",
      summary: "Create a custom sales funnel stage",
      requestBody: jsonBody(
        {
          id: { type: "string" },
          label: { type: "string" },
          subtitle: { type: "string" },
          behavior: { type: "string", enum: ["positive", "neutral", "unreachable", "negative"], default: "neutral" },
          color: { type: "string", default: "emerald" },
          icon: { type: "string", default: "flame" },
          is_funnel_stage: { type: "boolean", default: true },
        },
        ["label"]
      ),
    },
    patch: {
      tag: "Dispositions & SOP",
      summary: "Update a funnel stage or bulk-reorder stages",
      requestBody: jsonBody({
        id: { type: "string", description: "Stage ID when updating a single stage" },
        order: { type: "array", items: { type: "string" }, description: "Ordered array of stage IDs for bulk reorder" },
        label: { type: "string" },
        subtitle: { type: "string" },
        behavior: { type: "string", enum: ["positive", "neutral", "unreachable", "negative"] },
        color: { type: "string" },
        icon: { type: "string" },
        is_funnel_stage: { type: "boolean" },
      }),
    },
    delete: {
      tag: "Dispositions & SOP",
      summary: "Delete a custom funnel stage (optionally reassigning linked dispositions)",
      parameters: [q("id", "string", true), q("reassign_to", "string", false)],
    },
  },
  "/api/dispositions/scoring-config": {
    get: {
      tag: "Dispositions & SOP",
      summary: "Get hybrid lead scoring configuration, campaign overrides, and optional live score preview",
      parameters: [
        q("campaign_id", "string", false),
        q("preview_lead_id", "integer", false),
      ],
    },
    patch: {
      tag: "Dispositions & SOP",
      summary: "Update hybrid scoring configuration, reset campaign override, or dry-run preview lead score",
      requestBody: jsonBody({
        config: { type: "object", additionalProperties: true },
        recalculateAll: { type: "boolean" },
        campaign_id: { type: "string", nullable: true },
        resetToGlobal: { type: "boolean" },
        previewLeadId: { type: "integer" },
      }),
    },
  },
  "/api/dispositions/sop-rules": {
    get: { tag: "Dispositions & SOP", summary: "List automated SOP rules triggered by dispositions" },
    post: {
      tag: "Dispositions & SOP",
      summary: "Create SOP rule",
      requestBody: jsonBody({
        disposition_id: { type: "string" },
        sub_disposition_id: { type: "string" },
        action_type: { type: "string" },
        template_id: { type: "string" },
      }),
    },
    delete: {
      tag: "Dispositions & SOP",
      summary: "Delete SOP rule",
      parameters: [q("id", "string", true)],
    },
  },

  // ── Campaigns & Schema ────────────────────────────────────────────────────
  "/api/campaigns": {
    get: {
      tag: "Campaigns & Schema",
      summary: "List campaigns",
      responseExample: [{ id: "camp_pre_seminar", name: "Pre Seminar", channel: "Meta / Instagram Ads", status: "active" }],
    },
    post: {
      tag: "Campaigns & Schema",
      summary: "Create campaign",
      requestBody: jsonBody(
        {
          name: { type: "string" },
          channel: { type: "string" },
          description: { type: "string" },
          target_audience: { type: "string" },
          status: { type: "string" },
          linked_disposition_ids: { type: "array", items: { type: "string" } },
        },
        ["name"]
      ),
    },
    patch: {
      tag: "Campaigns & Schema",
      summary: "Update campaign",
      requestBody: jsonBody({ id: { type: "string" }, name: { type: "string" }, status: { type: "string" } }, ["id"]),
    },
    delete: {
      tag: "Campaigns & Schema",
      summary: "Delete campaign",
      parameters: [q("id", "string", true)],
    },
  },
  "/api/schema": {
    get: {
      tag: "Campaigns & Schema",
      summary: "Get dynamic lead schema fields",
      parameters: [q("include_counts", "boolean")],
    },
    post: {
      tag: "Campaigns & Schema",
      summary: "Create dynamic lead schema field",
      requestBody: jsonBody(
        {
          key_name: { type: "string" },
          display_label: { type: "string" },
          data_type: { type: "string" },
          is_filterable: { type: "boolean" },
          filter_type: { type: "string" },
          is_visible: { type: "boolean" },
          display_order: { type: "integer" },
        },
        ["key_name", "display_label"]
      ),
    },
    patch: {
      tag: "Campaigns & Schema",
      summary: "Update dynamic lead schema field",
      requestBody: jsonBody({ key_name: { type: "string" }, display_label: { type: "string" } }, ["key_name"]),
    },
    delete: {
      tag: "Campaigns & Schema",
      summary: "Delete dynamic lead schema field",
      parameters: [q("key", "string", true), q("purge", "boolean")],
    },
  },
  "/api/saved-views": {
    get: { tag: "Campaigns & Schema", summary: "List saved filter views" },
    post: {
      tag: "Campaigns & Schema",
      summary: "Save a filter view",
      requestBody: jsonBody(
        {
          name: { type: "string" },
          filters: { type: "object", additionalProperties: true },
          search: { type: "string" },
          visible_columns: { type: "array", items: { type: "string" } },
          sort_by: { type: "string" },
          sort_order: { type: "string" },
        },
        ["name"]
      ),
    },
    delete: {
      tag: "Campaigns & Schema",
      summary: "Delete saved filter view",
      parameters: [q("id", "string", true)],
    },
  },

  // ── Tasks & Work Tasks ────────────────────────────────────────────────────
  "/api/tasks": {
    get: {
      tag: "Tasks & Work Tasks",
      summary: "List lead follow-up tasks",
      parameters: [q("counselor_id"), q("priority"), q("status"), q("search")],
    },
    post: {
      tag: "Tasks & Work Tasks",
      summary: "Create lead follow-up task",
      requestBody: jsonBody(
        {
          lead_id: { type: "integer" },
          assigned_to: { type: "string" },
          title: { type: "string" },
          description: { type: "string" },
          priority: { type: "string", enum: ["low", "normal", "high", "urgent"] },
          due_date: { type: "string", format: "date-time" },
        },
        ["lead_id", "title"]
      ),
    },
  },
  "/api/tasks/{id}": {
    patch: {
      tag: "Tasks & Work Tasks",
      summary: "Update task status or details",
      parameters: [p("id", "integer")],
      requestBody: jsonBody({ status: { type: "string", example: "completed" } }),
    },
  },
  "/api/work-tasks": {
    get: {
      tag: "Tasks & Work Tasks",
      summary: "List internal team work tasks",
      parameters: [q("user_id"), q("task_type"), q("status")],
    },
    post: {
      tag: "Tasks & Work Tasks",
      summary: "Create internal team work task",
      requestBody: jsonBody(
        {
          title: { type: "string" },
          assigned_to: { type: "string" },
          time_limit_minutes: { type: "integer" },
          depends_on_task_id: { type: "integer", nullable: true },
          checklist: { type: "array", items: { type: "object", additionalProperties: true } },
        },
        ["title", "assigned_to"]
      ),
    },
  },
  "/api/work-tasks/report": {
    get: {
      tag: "Tasks & Work Tasks",
      summary: "Get work tasks completion report",
      parameters: [q("from"), q("to"), q("user_id"), q("task_type")],
    },
  },
  "/api/work-tasks/{id}": {
    patch: {
      tag: "Tasks & Work Tasks",
      summary: "Update work task progress or checklist",
      parameters: [p("id", "integer")],
      requestBody: jsonBody({
        progress_pct: { type: "integer" },
        toggle_checklist_id: { type: "string" },
      }),
    },
    delete: {
      tag: "Tasks & Work Tasks",
      summary: "Delete work task",
      parameters: [p("id", "integer")],
    },
  },
  "/api/work-tasks/{id}/nudge": {
    post: {
      tag: "Tasks & Work Tasks",
      summary: "Send nudge notification for a work task",
      parameters: [p("id", "integer")],
    },
  },
  "/api/work-tasks/{id}/review": {
    post: {
      tag: "Tasks & Work Tasks",
      summary: "Submit review decision for a work task",
      parameters: [p("id", "integer")],
      requestBody: jsonBody({
        decision: { type: "string", enum: ["approved", "revision_requested"] },
        notes: { type: "string" },
      }),
    },
  },

  // ── Daily Ops & Broadcasts ────────────────────────────────────────────────
  "/api/daily-ops/checkin": {
    get: { tag: "Daily Ops & Broadcasts", summary: "Get daily check-in status" },
    post: {
      tag: "Daily Ops & Broadcasts",
      summary: "Submit daily check-in",
      requestBody: jsonBody({ status: { type: "string" }, note: { type: "string" } }),
    },
  },
  "/api/daily-ops/floor": {
    get: {
      tag: "Daily Ops & Broadcasts",
      summary: "Get live floor view of callers",
      parameters: [q("team_lead_id")],
    },
  },
  "/api/daily-ops/targets": {
    get: { tag: "Daily Ops & Broadcasts", summary: "Get daily targets" },
    post: {
      tag: "Daily Ops & Broadcasts",
      summary: "Set daily targets",
      requestBody: jsonBody({
        user_id: { type: "string" },
        calls_target: { type: "integer" },
        admissions_target: { type: "integer" },
      }),
    },
  },
  "/api/daily-ops/templates": {
    get: { tag: "Daily Ops & Broadcasts", summary: "List daily ops task templates" },
    post: {
      tag: "Daily Ops & Broadcasts",
      summary: "Create daily ops task template",
      requestBody: jsonBody({
        title: { type: "string" },
        time_limit_minutes: { type: "integer" },
        checklist: { type: "array", items: { type: "string" } },
      }),
    },
    delete: {
      tag: "Daily Ops & Broadcasts",
      summary: "Delete daily ops task template",
      parameters: [q("id", "string", true)],
    },
  },
  "/api/daily-ops/templates/deploy": {
    post: {
      tag: "Daily Ops & Broadcasts",
      summary: "Deploy daily ops template to team",
      requestBody: jsonBody(
        {
          templateIds: { type: "array", items: { type: "integer" } },
          targetUserIds: { type: "array", items: { type: "string" } },
        },
        ["templateIds", "targetUserIds"]
      ),
    },
  },
  "/api/broadcasts": {
    get: { tag: "Daily Ops & Broadcasts", summary: "List team broadcasts" },
    post: {
      tag: "Daily Ops & Broadcasts",
      summary: "Send team broadcast",
      requestBody: jsonBody(
        {
          title: { type: "string" },
          message: { type: "string" },
          target_roles: { type: "array", items: { type: "string" } },
        },
        ["title", "message"]
      ),
    },
  },
  "/api/broadcasts/{id}": {
    get: {
      tag: "Daily Ops & Broadcasts",
      summary: "Get broadcast details",
      parameters: [p("id", "integer")],
    },
  },
  "/api/broadcasts/{id}/respond": {
    post: {
      tag: "Daily Ops & Broadcasts",
      summary: "Acknowledge or respond to a broadcast",
      parameters: [p("id", "integer")],
      requestBody: jsonBody({ response: { type: "string" } }),
    },
  },

  // ── WhatsApp & AI ─────────────────────────────────────────────────────────
  "/api/whatsapp/conversations": {
    get: { tag: "WhatsApp & AI", summary: "List WhatsApp conversations" },
    delete: {
      tag: "WhatsApp & AI",
      summary: "Delete WhatsApp conversation",
      parameters: [q("id", "string")],
    },
  },
  "/api/whatsapp/conversations/{id}": {
    get: {
      tag: "WhatsApp & AI",
      summary: "Get WhatsApp conversation messages",
      parameters: [p("id", "string")],
    },
    patch: {
      tag: "WhatsApp & AI",
      summary: "Update WhatsApp conversation state",
      parameters: [p("id", "string")],
      requestBody: jsonBody({ status: { type: "string" }, unread_count: { type: "integer" } }),
    },
  },
  "/api/whatsapp/send": {
    post: {
      tag: "WhatsApp & AI",
      summary: "Send WhatsApp message or template",
      requestBody: jsonBody({
        lead_id: { type: "integer" },
        conversation_id: { type: "string" },
        to_phone: { type: "string" },
        message_type: { type: "string", enum: ["text", "template", "media"] },
        body: { type: "string" },
        template_name: { type: "string" },
        language_code: { type: "string" },
        template_variables: { type: "array", items: { type: "string" } },
        media_url: { type: "string" },
        media_id: { type: "string" },
      }),
    },
  },
  "/api/whatsapp/media": {
    get: {
      tag: "WhatsApp & AI",
      summary: "Proxy/fetch WhatsApp media",
      parameters: [q("id"), q("url"), q("local"), q("evo_id"), q("jid")],
    },
    post: { tag: "WhatsApp & AI", summary: "Upload/send WhatsApp media (multipart/form-data)" },
  },
  "/api/whatsapp/check": {
    post: {
      tag: "WhatsApp & AI",
      summary: "Check WhatsApp number availability",
      requestBody: jsonBody({ phones: { type: "array", items: { type: "string" } } }),
    },
    patch: {
      tag: "WhatsApp & AI",
      summary: "Batch update WhatsApp check status",
      requestBody: jsonBody({ lead_ids: { type: "array", items: { type: "integer" } } }),
    },
  },
  "/api/whatsapp/settings": {
    get: { tag: "WhatsApp & AI", summary: "Get WhatsApp provider settings (Meta WABA / Evolution)" },
    post: { tag: "WhatsApp & AI", summary: "Save WhatsApp settings", requestBody: jsonBody({}) },
    put: { tag: "WhatsApp & AI", summary: "Update WhatsApp settings", requestBody: jsonBody({}) },
  },
  "/api/whatsapp/evolution": {
    get: { tag: "WhatsApp & AI", summary: "Get Evolution API instance status & QR" },
    post: {
      tag: "WhatsApp & AI",
      summary: "Manage Evolution API instance",
      requestBody: jsonBody({
        evolution_api_key: { type: "string" },
        webhook_url: { type: "string" },
      }),
    },
  },
  "/api/whatsapp/history/sync": {
    post: { tag: "WhatsApp & AI", summary: "Sync historical WhatsApp messages" },
  },
  "/api/whatsapp/templates": {
    get: {
      tag: "WhatsApp & AI",
      summary: "List Meta WABA templates",
      parameters: [q("approved", "boolean")],
    },
    post: { tag: "WhatsApp & AI", summary: "Create Meta WABA template", requestBody: jsonBody({}) },
    delete: {
      tag: "WhatsApp & AI",
      summary: "Delete Meta WABA template",
      parameters: [q("id", "string", true)],
    },
  },
  "/api/whatsapp/templates/sync": {
    post: { tag: "WhatsApp & AI", summary: "Sync templates from Meta WABA" },
  },
  "/api/whatsapp/webhook": {
    get: {
      tag: "WhatsApp & AI",
      summary: "Meta WhatsApp webhook verification",
      auth: false,
      parameters: [q("hub.challenge"), q("hub.verify_token"), q("secret")],
    },
    post: {
      tag: "WhatsApp & AI",
      summary: "Inbound WhatsApp webhook receiver",
      auth: false,
      parameters: [q("secret")],
    },
  },
  "/api/whatsapp-templates": {
    get: { tag: "WhatsApp & AI", summary: "List quick WhatsApp message templates" },
    post: {
      tag: "WhatsApp & AI",
      summary: "Create quick WhatsApp template",
      requestBody: jsonBody({
        name: { type: "string" },
        template_body: { type: "string" },
        category: { type: "string" },
        is_default: { type: "boolean" },
      }),
    },
    put: {
      tag: "WhatsApp & AI",
      summary: "Replace quick WhatsApp template",
      requestBody: jsonBody({ id: { type: "string" }, name: { type: "string" }, template_body: { type: "string" } }),
    },
    patch: {
      tag: "WhatsApp & AI",
      summary: "Update quick WhatsApp template",
      requestBody: jsonBody({ id: { type: "string" }, name: { type: "string" }, template_body: { type: "string" } }),
    },
    delete: {
      tag: "WhatsApp & AI",
      summary: "Delete quick WhatsApp template",
      parameters: [q("id", "string", true)],
    },
  },
  "/api/whatsapp/ai-assist": {
    post: {
      tag: "WhatsApp & AI",
      summary: "Generate AI reply suggestion for WhatsApp chat",
      requestBody: jsonBody({
        conversation_id: { type: "string" },
        lead_id: { type: "integer" },
      }),
    },
  },
  "/api/whatsapp/ai-settings": {
    get: { tag: "WhatsApp & AI", summary: "Get WhatsApp AI assist configuration" },
    post: { tag: "WhatsApp & AI", summary: "Save WhatsApp AI assist configuration", requestBody: jsonBody({}) },
  },
  "/api/ai/command": {
    get: { tag: "WhatsApp & AI", summary: "Get AI command assistant capabilities" },
    post: {
      tag: "WhatsApp & AI",
      summary: "Execute natural-language AI CRM command",
      requestBody: jsonBody({
        action: { type: "string" },
        steps: { type: "array", items: { type: "object", additionalProperties: true } },
        current_view: { type: "object", additionalProperties: true },
        history: { type: "array", items: { type: "object", additionalProperties: true } },
      }),
    },
  },
  "/api/ai/lead-assist": {
    post: {
      tag: "WhatsApp & AI",
      summary: "Generate AI summary & next-action assist for a lead",
      requestBody: jsonBody({ lead_id: { type: "integer" } }),
    },
  },

  // ── Analytics, Users & System ─────────────────────────────────────────────
  "/api/analytics/performance": {
    get: { tag: "Analytics, Users & System", summary: "Get caller & campaign performance metrics" },
  },
  "/api/analytics/report": {
    get: {
      tag: "Analytics, Users & System",
      summary: "Get comprehensive analytics report, Numbers Called drill-down, or CSV export",
      description:
        "Returns summary KPIs, live-filtered funnel & funnelCategories, unloggedLeads, funnelMovement (byCaller & topTransitions), actionable insights, enhanced dispositionBreakdown & counselorBreakdown (audit, unique numbers, ring, and unmatched metrics), CallSync trends, and Numbers Called pagination or CSV export.",
      parameters: [
        q("date_preset"),
        q("date_from"),
        q("date_to"),
        q("assigned_to"),
        q("campaign_id"),
        q("status"),
        q("stream"),
        q("disposition_id"),
        q("min_score", "integer"),
        q("numbers_search"),
        q("numbers_page", "integer"),
        q("numbers_page_size", "integer"),
        q("numbers_sort"),
        q("numbers_direction", "string", false, { enum: ["all", "outbound", "inbound", "missed"] }),
        q("numbers_connected", "string", false, { enum: ["all", "connected", "unconnected"] }),
        q("export", "string", false, { enum: ["numbers_csv"] }),
      ],
      responseExample: {
        summary: { totalLeads: 120, callsLogged: 85, connectedCalls: 48, conversionRate: "12.5%" },
        funnelCategories: [],
        unloggedLeads: 14,
        dispositionBreakdown: [
          {
            id: "disp_1",
            name: "Interested",
            fullName: "Interested",
            count: 22,
            color: "#10b981",
            category: "positive",
            callers: [{ name: "Super Admin", count: 12 }],
            leadsDialled: 20,
            totalDials: 28,
            connectedCalls: 19,
            totalDurationSec: 1840,
            wonCount: 5,
          },
        ],
        counselorBreakdown: [
          {
            counselor_id: "usr_admin",
            name: "Super Admin",
            totalCalls: 42,
            totalDialled: 35,
            totalInbound: 5,
            totalMissed: 2,
            connectedCalls: 26,
            shortDropCalls: 4,
            unansweredCalls: 12,
            uniqueNumbers: 29,
            uniqueConnected: 21,
            totalDurationSec: 2400,
            avgConnectedDurationSec: 92,
            avgRingSec: 7,
            unmatchedCallsCount: 1,
            verifiedCount: 18,
            mismatchCount: 1,
            dispWithoutLogCount: 2,
            logWithoutDispCount: 3,
            leadsDialled: 29,
          },
        ],
        funnelMovement: {
          totalMovedLeads: 18,
          totalTransitions: 24,
          byCaller: [],
          topTransitions: [],
        },
        insights: [
          {
            id: "ins_1",
            severity: "warning",
            title: "Unlogged Leads",
            detail: "14 leads have no logged calls in this period.",
            drilldownType: "unlogged_leads",
          },
        ],
      },
    },
  },
  "/api/analytics/drilldown": {
    get: {
      tag: "Analytics, Users & System",
      summary: "Get paginated drill-down rows for an analytics KPI, audit metric, or funnel movement",
      parameters: [
        q("type", "string", true, {
          enum: [
            "all_calls",
            "connected_calls",
            "short_drop_calls",
            "missed_inbound",
            "unmatched_calls",
            "duration_leads",
            "won_leads",
            "unlogged_leads",
            "leads_dialled",
            "disp_without_log",
            "log_without_disp",
            "mismatch_dials",
            "disposition_dialled",
            "funnel_moves",
            "stage_won_moves",
          ],
        }),
        q("caller_id"),
        q("disposition_id"),
        q("search"),
        q("page", "integer", false, { default: 1 }),
        q("page_size", "integer", false, { default: 25 }),
        q("date_preset"),
        q("date_from"),
        q("date_to"),
        q("assigned_to"),
        q("campaign_id"),
        q("status"),
        q("stream"),
        q("min_score", "integer"),
      ],
      responseExample: {
        type: "connected_calls",
        title: "Connected Calls",
        total: 48,
        page: 1,
        pageSize: 25,
        rows: [],
      },
    },
  },
  "/api/assignments/report": {
    get: { tag: "Analytics, Users & System", summary: "Get lead assignment batch report" },
  },
  "/api/activity": {
    get: { tag: "Analytics, Users & System", summary: "Get global CRM activity log" },
  },
  "/api/users": {
    get: { tag: "Analytics, Users & System", summary: "List CRM users" },
    post: {
      tag: "Analytics, Users & System",
      summary: "Create CRM user",
      requestBody: jsonBody(
        {
          name: { type: "string" },
          email: { type: "string", format: "email" },
          role: { type: "string", enum: ["admin", "team_lead", "telecaller"] },
          password: { type: "string" },
          team_lead_id: { type: "string", nullable: true },
        },
        ["name", "email", "role", "password"]
      ),
    },
    patch: {
      tag: "Analytics, Users & System",
      summary: "Update CRM user, status, password, or reassign leads",
      requestBody: jsonBody(
        {
          userId: { type: "string" },
          action: { type: "string" },
          status: { type: "string" },
          newPassword: { type: "string" },
          team_lead_id: { type: "string", nullable: true },
          name: { type: "string" },
          email: { type: "string" },
          role: { type: "string" },
          max_leads_cap: { type: "integer", nullable: true },
          permissions_override: { type: "object", additionalProperties: true },
          leadAction: { type: "string" },
          reassignToUserId: { type: "string" },
        },
        ["userId"]
      ),
    },
  },
  "/api/users/{id}/audit": {
    get: {
      tag: "Analytics, Users & System",
      summary: "Get audit log for a user",
      parameters: [p("id", "string")],
    },
  },
  "/api/notifications": {
    get: {
      tag: "Analytics, Users & System",
      summary: "Get current user's notifications",
      parameters: [q("user_id"), q("limit", "integer")],
    },
    patch: {
      tag: "Analytics, Users & System",
      summary: "Mark notifications as read",
      requestBody: jsonBody({
        user_id: { type: "string" },
        mark_all: { type: "boolean" },
        id: { type: "integer" },
      }),
    },
  },
  "/api/mobile/push-token": {
    post: {
      tag: "Analytics, Users & System",
      summary: "Register Expo/FCM push token",
      requestBody: jsonBody(
        { token: { type: "string" }, device_name: { type: "string" } },
        ["token"]
      ),
    },
    delete: {
      tag: "Analytics, Users & System",
      summary: "Unregister push token",
      requestBody: jsonBody({ token: { type: "string" } }),
    },
  },
  "/api/workspace/config": {
    get: {
      tag: "Analytics, Users & System",
      summary: "Get workspace domain terminology config and industry starter templates",
      responseExample: {
        config: {
          workspace_name: "DreamDesk CRM",
          domain_preset: "general",
          entity_singular: "Lead",
          entity_plural: "Leads",
          agent_singular: "Agent",
          agent_plural: "Agents",
          won_label: "Won",
          timezone: "Asia/Kolkata",
          currency: "INR",
        },
        templates: [
          {
            id: "general",
            name: "General CRM",
            description: "Clean, domain-neutral pipeline for any sales or service team.",
            config: { domain_preset: "general", entity_singular: "Lead", entity_plural: "Leads" },
          },
        ],
      },
    },
    patch: {
      tag: "Analytics, Users & System",
      summary: "Update workspace terminology config or apply an industry starter template (Admin only)",
      requestBody: jsonBody({
        applyTemplateId: {
          type: "string",
          enum: ["general", "b2b_sales", "real_estate", "healthcare", "admissions"],
          description: "If provided, applies the matching industry starter template (config, stages, and starter fields)",
        },
        workspace_name: { type: "string" },
        domain_preset: {
          type: "string",
          enum: ["general", "b2b_sales", "real_estate", "healthcare", "admissions"],
        },
        entity_singular: { type: "string" },
        entity_plural: { type: "string" },
        agent_singular: { type: "string" },
        agent_plural: { type: "string" },
        won_label: { type: "string" },
        timezone: { type: "string" },
        currency: { type: "string" },
      }),
      responseExample: {
        success: true,
        config: {
          workspace_name: "DreamDesk CRM",
          domain_preset: "b2b_sales",
          entity_singular: "Deal",
          entity_plural: "Deals",
          agent_singular: "Rep",
          agent_plural: "Reps",
          won_label: "Closed Won",
          timezone: "Asia/Kolkata",
          currency: "INR",
        },
      },
    },
  },
  "/api/policies": {
    get: { tag: "Analytics, Users & System", summary: "Get CRM operational policies" },
    patch: {
      tag: "Analytics, Users & System",
      summary: "Update CRM operational policies",
      requestBody: jsonBody({
        id: { type: "string" },
        is_enabled: { type: "boolean" },
        config: { type: "object", additionalProperties: true },
      }),
    },
  },
  "/api/policies/check": {
    get: {
      tag: "Analytics, Users & System",
      summary: "Check policy lock status for a lead",
      parameters: [q("lead_id", "integer", true, { example: 4 })],
      responseExample: { success: true, lock: { isLocked: false, leadId: 4, leadCode: "LD-000001" } },
    },
  },
  "/api/jobs": {
    get: { tag: "Analytics, Users & System", summary: "List background jobs" },
  },
  "/api/jobs/{id}/cancel": {
    post: {
      tag: "Analytics, Users & System",
      summary: "Cancel a running background job",
      parameters: [p("id", "string")],
    },
  },
  "/api/sync/events": {
    get: {
      tag: "Analytics, Users & System",
      summary: "Server-Sent Events (SSE) real-time sync stream",
      parameters: [q("mode"), q("since")],
    },
    post: {
      tag: "Analytics, Users & System",
      summary: "Publish real-time sync event",
      requestBody: jsonBody({ type: { type: "string" }, payload: { type: "object", additionalProperties: true } }),
    },
  },
  "/api/diagnostics": {
    get: { tag: "Analytics, Users & System", summary: "Get SQLite & system diagnostics" },
    delete: { tag: "Analytics, Users & System", summary: "Clear diagnostic caches/logs" },
  },
  "/api/docs": {
    get: { tag: "Analytics, Users & System", summary: "Interactive Scalar OpenAPI 3.1 API Reference UI", auth: false },
  },
  "/api/openapi.json": {
    get: { tag: "Analytics, Users & System", summary: "Machine-readable OpenAPI 3.1 specification JSON", auth: false },
  },
  "/api/admin/db": {
    get: {
      tag: "Analytics, Users & System",
      summary: "Inspect SQLite tables (Admin)",
      parameters: [q("action"), q("table"), q("page", "integer"), q("limit", "integer"), q("search"), q("filterCol"), q("filterVal"), q("pkVal")],
    },
    post: {
      tag: "Analytics, Users & System",
      summary: "Run admin DB maintenance action (Admin)",
      requestBody: jsonBody({
        table: { type: "string" },
        col: { type: "string" },
        pkCol: { type: "string" },
        value: { nullable: true },
        pkVal: { nullable: true },
      }),
    },
  },
  "/api/setup": {
    get: { tag: "Analytics, Users & System", summary: "Check initial CRM setup state", auth: false },
    post: {
      tag: "Analytics, Users & System",
      summary: "Run initial CRM setup",
      auth: false,
      requestBody: jsonBody({
        org_name: { type: "string" },
        default_country_code: { type: "string" },
        timezone: { type: "string" },
        guide_dismissed: { type: "boolean" },
      }),
    },
  },
  "/api/webhooks": {
    get: {
      tag: "Analytics, Users & System",
      summary: "List outbound webhook subscriptions (Admin)",
      responseExample: { webhooks: [] },
    },
    post: {
      tag: "Analytics, Users & System",
      summary: "Register an outbound webhook URL for CRM events (Admin)",
      requestBody: jsonBody(
        {
          name: { type: "string", example: "n8n Event Listener" },
          url: { type: "string", format: "uri", example: "https://n8n.example.com/webhook/dreamdesk" },
          events: {
            type: "array",
            items: { type: "string" },
            example: ["lead.created", "disposition.logged", "call.synced"],
          },
          secret: { type: "string", description: "Optional HMAC-SHA256 signing secret" },
        },
        ["name", "url"]
      ),
      responseExample: {
        success: true,
        webhook: { id: "wh_abc123", name: "n8n Event Listener", url: "https://n8n.example.com/webhook/dreamdesk", events: ["*"] },
      },
    },
    delete: {
      tag: "Analytics, Users & System",
      summary: "Delete an outbound webhook subscription (Admin)",
      parameters: [q("id", "string", true)],
      responseExample: { success: true },
    },
  },
};

export function buildOpenApiSpec(serverUrl?: string) {
  const paths: Record<string, Record<string, any>> = {};

  for (const [pathKey, methods] of Object.entries(PATHS)) {
    paths[pathKey] = {};
    for (const [method, meta] of Object.entries(methods)) {
      if (!meta) continue;
      paths[pathKey][method] = {
        tags: [meta.tag],
        summary: meta.summary,
        ...(meta.description ? { description: meta.description } : {}),
        ...(meta.parameters ? { parameters: meta.parameters } : {}),
        ...(meta.requestBody ? { requestBody: meta.requestBody } : {}),
        ...(meta.auth === false ? { security: [] } : {}),
        responses: {
          "200": {
            description: "Success",
            ...(meta.responseExample !== undefined
              ? {
                  content: {
                    "application/json": {
                      example: meta.responseExample,
                    },
                  },
                }
              : {}),
          },
          "400": { description: "Bad Request" },
          "401": { description: "Unauthorized" },
          "403": { description: "Forbidden" },
        },
      };
    }
  }

  return {
    openapi: "3.1.0",
    info: {
      title: "DreamDesk CRM API",
      version: "2.0.0",
      description:
        "Interactive API reference for DreamDesk CRM — Leads, CallSync (Linkmy), Dispositions & SOP, WhatsApp, Daily Ops, Tasks, and Analytics.",
    },
    ...(serverUrl ? { servers: [{ url: serverUrl, description: "Current Server" }] } : {}),
    components: {
      securitySchemes: {
        bearerAuth: {
          type: "http",
          scheme: "bearer",
          description: "External API Key generated by an Admin in API Keys (Authorization: Bearer dd_live_...)",
        },
        apiKeyAuth: {
          type: "apiKey",
          in: "header",
          name: "X-API-Key",
          description: "External API Key passed via X-API-Key header (dd_live_...)",
        },
        sessionCookie: {
          type: "apiKey",
          in: "cookie",
          name: "dreamdesk_session",
          description: "HTTP-only session cookie set by POST /api/auth/login",
        },
      },
    },
    security: [{ bearerAuth: [] }, { apiKeyAuth: [] }, { sessionCookie: [] }],
    paths,
  };
}
