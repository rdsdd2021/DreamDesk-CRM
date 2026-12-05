type HttpMethod = "get" | "post" | "put" | "patch" | "delete";

interface RouteMeta {
  summary: string;
  description?: string;
  tag: string;
  requestBody?: Record<string, any>;
  parameters?: Array<Record<string, any>>;
  auth?: boolean;
}

const PATHS: Record<string, Partial<Record<HttpMethod, RouteMeta>>> = {
  // ── Auth ──────────────────────────────────────────────────────────────────
  "/api/auth/login": {
    post: {
      tag: "Auth",
      summary: "Authenticate user & issue session cookie",
      auth: false,
      requestBody: {
        required: true,
        content: {
          "application/json": {
            schema: {
              type: "object",
              required: ["email", "password"],
              properties: {
                email: { type: "string", format: "email" },
                password: { type: "string" },
              },
            },
          },
        },
      },
    },
  },
  "/api/auth/logout": {
    post: { tag: "Auth", summary: "Clear current session cookie" },
  },
  "/api/auth/me": {
    get: { tag: "Auth", summary: "Get currently authenticated user & permissions" },
  },

  // ── Leads ─────────────────────────────────────────────────────────────────
  "/api/leads": {
    get: {
      tag: "Leads",
      summary: "List leads with faceted filtering, search & pagination",
      parameters: [
        { name: "page", in: "query", schema: { type: "integer", default: 1 } },
        { name: "limit", in: "query", schema: { type: "integer", default: 50 } },
        { name: "search", in: "query", schema: { type: "string" } },
        { name: "status", in: "query", schema: { type: "string" } },
        { name: "assigned_to", in: "query", schema: { type: "string" } },
        { name: "campaign_id", in: "query", schema: { type: "string" } },
      ],
    },
  },
  "/api/leads/{id}": {
    get: {
      tag: "Leads",
      summary: "Get single lead details by ID",
      parameters: [{ name: "id", in: "path", required: true, schema: { type: "integer" } }],
    },
  },
  "/api/leads/import": {
    post: { tag: "Leads", summary: "Import leads batch (CSV/JSON)" },
  },
  "/api/leads/import/chunk": {
    post: { tag: "Leads", summary: "Import chunked leads payload with background job tracking" },
  },
  "/api/leads/generate": {
    post: { tag: "Leads", summary: "Generate synthetic test leads (Admin)" },
  },
  "/api/leads/duplicates": {
    get: { tag: "Leads", summary: "List detected duplicate lead groups" },
    post: { tag: "Leads", summary: "Merge or resolve duplicate leads" },
  },
  "/api/leads/claim": {
    post: { tag: "Leads", summary: "Claim an unassigned lead from the pool" },
  },
  "/api/leads/auto-distribute": {
    get: { tag: "Leads", summary: "Preview auto-distribution pool & eligibility" },
    post: { tag: "Leads", summary: "Auto-distribute unassigned leads to active callers" },
  },
  "/api/leads/bulk-assign": {
    post: { tag: "Leads", summary: "Bulk assign leads to a caller or round-robin batch" },
  },
  "/api/leads/bulk-campaign": {
    post: { tag: "Leads", summary: "Bulk assign leads to a campaign" },
  },
  "/api/leads/bulk-status": {
    post: { tag: "Leads", summary: "Bulk update lead lifecycle status" },
  },
  "/api/leads/bulk-tags": {
    post: { tag: "Leads", summary: "Bulk add or remove tags on leads" },
  },
  "/api/leads/bulk-delete": {
    post: { tag: "Leads", summary: "Bulk delete leads (Admin)" },
  },
  "/api/leads/target-ids": {
    post: { tag: "Leads", summary: "Resolve matching lead IDs for current filter criteria" },
  },

  // ── Lead Actions & Timeline ───────────────────────────────────────────────
  "/api/leads/{id}/activities": {
    get: {
      tag: "Lead Actions & Timeline",
      summary: "Get chronological lead timeline activities",
      parameters: [{ name: "id", in: "path", required: true, schema: { type: "integer" } }],
    },
    post: {
      tag: "Lead Actions & Timeline",
      summary: "Add a quick note or manual activity to lead timeline",
      parameters: [{ name: "id", in: "path", required: true, schema: { type: "integer" } }],
    },
  },
  "/api/leads/{id}/calls": {
    get: {
      tag: "Lead Actions & Timeline",
      summary: "List recent Linkmy CallSync calls for this lead",
      parameters: [{ name: "id", in: "path", required: true, schema: { type: "integer" } }],
    },
  },
  "/api/leads/{id}/disposition": {
    post: {
      tag: "Lead Actions & Timeline",
      summary: "Log call disposition / outcome & link to CallSync call",
      parameters: [{ name: "id", in: "path", required: true, schema: { type: "integer" } }],
      requestBody: {
        content: {
          "application/json": {
            schema: {
              type: "object",
              properties: {
                disposition_id: { type: "string" },
                sub_disposition_id: { type: "string" },
                call_outcome: { type: "string", enum: ["connected", "unreachable"] },
                notes: { type: "string" },
                status: { type: "string" },
                callback_at: { type: "string", format: "date-time" },
                call_log_id: { type: "integer", nullable: true },
              },
            },
          },
        },
      },
    },
    patch: {
      tag: "Lead Actions & Timeline",
      summary: "Log call disposition / outcome (alias for POST)",
      parameters: [{ name: "id", in: "path", required: true, schema: { type: "integer" } }],
    },
  },
  "/api/leads/{id}/call-intent": {
    post: {
      tag: "Lead Actions & Timeline",
      summary: "Record click-to-call intent",
      parameters: [{ name: "id", in: "path", required: true, schema: { type: "integer" } }],
    },
  },
  "/api/leads/{id}/contacts": {
    post: {
      tag: "Lead Actions & Timeline",
      summary: "Add alternate phone/guardian contact to a lead",
      parameters: [{ name: "id", in: "path", required: true, schema: { type: "integer" } }],
    },
    patch: {
      tag: "Lead Actions & Timeline",
      summary: "Update alternate contact on a lead",
      parameters: [{ name: "id", in: "path", required: true, schema: { type: "integer" } }],
    },
  },
  "/api/leads/{id}/field": {
    patch: {
      tag: "Lead Actions & Timeline",
      summary: "Update a single lead field or dynamic attribute",
      parameters: [{ name: "id", in: "path", required: true, schema: { type: "integer" } }],
    },
  },
  "/api/leads/{id}/tags": {
    patch: {
      tag: "Lead Actions & Timeline",
      summary: "Update tags on a lead",
      parameters: [{ name: "id", in: "path", required: true, schema: { type: "integer" } }],
    },
  },
  "/api/leads/{id}/unmask": {
    post: {
      tag: "Lead Actions & Timeline",
      summary: "Audit-logged unmasking of masked lead phone number",
      parameters: [{ name: "id", in: "path", required: true, schema: { type: "integer" } }],
    },
  },

  // ── CallSync (Linkmy) ─────────────────────────────────────────────────────
  "/api/callsync/settings": {
    get: { tag: "CallSync", summary: "Get Linkmy CallSync configuration & caller mappings" },
    post: { tag: "CallSync", summary: "Update CallSync settings & company key" },
    put: { tag: "CallSync", summary: "Update CallSync settings (alias)" },
  },
  "/api/callsync/sync": {
    post: {
      tag: "CallSync",
      summary: "Trigger immediate or historical CallSync pull",
      requestBody: {
        content: {
          "application/json": {
            schema: {
              type: "object",
              properties: {
                from: { type: "string", example: "2026-12-01" },
                to: { type: "string", example: "2026-12-05" },
                days: { type: "integer", example: 7 },
              },
            },
          },
        },
      },
    },
  },
  "/api/callsync/callers": {
    post: { tag: "CallSync", summary: "Map Linkmy caller_id to a CRM user" },
  },
  "/api/callsync/reconciliation": {
    get: {
      tag: "CallSync",
      summary: "Get reconciliation alerts (unverified dispositions, unlogged calls, unknown numbers)",
    },
  },
  "/api/callsync/unmatched": {
    get: { tag: "CallSync", summary: "List unmatched CallSync phone numbers" },
    post: { tag: "CallSync", summary: "Link unmatched call to existing lead or create new lead" },
  },

  // ── Dispositions & SOP ────────────────────────────────────────────────────
  "/api/dispositions": {
    get: { tag: "Dispositions & SOP", summary: "List dispositions (optionally filtered by campaign_id)" },
    post: { tag: "Dispositions & SOP", summary: "Create disposition" },
    patch: { tag: "Dispositions & SOP", summary: "Update disposition" },
    delete: { tag: "Dispositions & SOP", summary: "Delete disposition" },
  },
  "/api/dispositions/sub": {
    post: { tag: "Dispositions & SOP", summary: "Create sub-disposition reason" },
    delete: { tag: "Dispositions & SOP", summary: "Delete sub-disposition reason" },
  },
  "/api/dispositions/scoring-config": {
    get: { tag: "Dispositions & SOP", summary: "Get disposition scoring configuration" },
    patch: { tag: "Dispositions & SOP", summary: "Update disposition scoring configuration" },
  },
  "/api/dispositions/sop-rules": {
    get: { tag: "Dispositions & SOP", summary: "List automated SOP rules triggered by dispositions" },
    post: { tag: "Dispositions & SOP", summary: "Create SOP rule" },
    delete: { tag: "Dispositions & SOP", summary: "Delete SOP rule" },
  },

  // ── Campaigns & Schema ────────────────────────────────────────────────────
  "/api/campaigns": {
    get: { tag: "Campaigns & Schema", summary: "List campaigns" },
    post: { tag: "Campaigns & Schema", summary: "Create campaign" },
    patch: { tag: "Campaigns & Schema", summary: "Update campaign" },
    delete: { tag: "Campaigns & Schema", summary: "Delete campaign" },
  },
  "/api/schema": {
    get: { tag: "Campaigns & Schema", summary: "Get dynamic lead schema fields" },
    post: { tag: "Campaigns & Schema", summary: "Create dynamic lead schema field" },
    patch: { tag: "Campaigns & Schema", summary: "Update dynamic lead schema field" },
    delete: { tag: "Campaigns & Schema", summary: "Delete dynamic lead schema field" },
  },
  "/api/saved-views": {
    get: { tag: "Campaigns & Schema", summary: "List saved filter views" },
    post: { tag: "Campaigns & Schema", summary: "Save a filter view" },
    delete: { tag: "Campaigns & Schema", summary: "Delete saved filter view" },
  },

  // ── Tasks & Work Tasks ────────────────────────────────────────────────────
  "/api/tasks": {
    get: { tag: "Tasks & Work Tasks", summary: "List lead follow-up tasks" },
    post: { tag: "Tasks & Work Tasks", summary: "Create lead follow-up task" },
  },
  "/api/tasks/{id}": {
    patch: {
      tag: "Tasks & Work Tasks",
      summary: "Update task status or details",
      parameters: [{ name: "id", in: "path", required: true, schema: { type: "integer" } }],
    },
  },
  "/api/work-tasks": {
    get: { tag: "Tasks & Work Tasks", summary: "List internal team work tasks" },
    post: { tag: "Tasks & Work Tasks", summary: "Create internal team work task" },
  },
  "/api/work-tasks/report": {
    get: { tag: "Tasks & Work Tasks", summary: "Get work tasks completion report" },
  },
  "/api/work-tasks/{id}": {
    patch: {
      tag: "Tasks & Work Tasks",
      summary: "Update work task",
      parameters: [{ name: "id", in: "path", required: true, schema: { type: "integer" } }],
    },
    delete: {
      tag: "Tasks & Work Tasks",
      summary: "Delete work task",
      parameters: [{ name: "id", in: "path", required: true, schema: { type: "integer" } }],
    },
  },
  "/api/work-tasks/{id}/nudge": {
    post: {
      tag: "Tasks & Work Tasks",
      summary: "Send nudge notification for a work task",
      parameters: [{ name: "id", in: "path", required: true, schema: { type: "integer" } }],
    },
  },
  "/api/work-tasks/{id}/review": {
    post: {
      tag: "Tasks & Work Tasks",
      summary: "Submit review decision for a work task",
      parameters: [{ name: "id", in: "path", required: true, schema: { type: "integer" } }],
    },
  },

  // ── Daily Ops & Broadcasts ────────────────────────────────────────────────
  "/api/daily-ops/checkin": {
    get: { tag: "Daily Ops & Broadcasts", summary: "Get daily check-in status" },
    post: { tag: "Daily Ops & Broadcasts", summary: "Submit daily check-in" },
  },
  "/api/daily-ops/floor": {
    get: { tag: "Daily Ops & Broadcasts", summary: "Get live floor view of callers" },
  },
  "/api/daily-ops/targets": {
    get: { tag: "Daily Ops & Broadcasts", summary: "Get daily targets" },
    post: { tag: "Daily Ops & Broadcasts", summary: "Set daily targets" },
  },
  "/api/daily-ops/templates": {
    get: { tag: "Daily Ops & Broadcasts", summary: "List daily ops task templates" },
    post: { tag: "Daily Ops & Broadcasts", summary: "Create daily ops task template" },
    delete: { tag: "Daily Ops & Broadcasts", summary: "Delete daily ops task template" },
  },
  "/api/daily-ops/templates/deploy": {
    post: { tag: "Daily Ops & Broadcasts", summary: "Deploy daily ops template to team" },
  },
  "/api/broadcasts": {
    get: { tag: "Daily Ops & Broadcasts", summary: "List team broadcasts" },
    post: { tag: "Daily Ops & Broadcasts", summary: "Send team broadcast" },
  },
  "/api/broadcasts/{id}": {
    get: {
      tag: "Daily Ops & Broadcasts",
      summary: "Get broadcast details",
      parameters: [{ name: "id", in: "path", required: true, schema: { type: "integer" } }],
    },
  },
  "/api/broadcasts/{id}/respond": {
    post: {
      tag: "Daily Ops & Broadcasts",
      summary: "Acknowledge or respond to a broadcast",
      parameters: [{ name: "id", in: "path", required: true, schema: { type: "integer" } }],
    },
  },

  // ── WhatsApp & AI ─────────────────────────────────────────────────────────
  "/api/whatsapp/conversations": {
    get: { tag: "WhatsApp & AI", summary: "List WhatsApp conversations" },
    delete: { tag: "WhatsApp & AI", summary: "Delete WhatsApp conversation" },
  },
  "/api/whatsapp/conversations/{id}": {
    get: {
      tag: "WhatsApp & AI",
      summary: "Get WhatsApp conversation messages",
      parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
    },
    patch: {
      tag: "WhatsApp & AI",
      summary: "Update WhatsApp conversation state",
      parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
    },
  },
  "/api/whatsapp/send": {
    post: { tag: "WhatsApp & AI", summary: "Send WhatsApp message or template" },
  },
  "/api/whatsapp/media": {
    get: { tag: "WhatsApp & AI", summary: "Proxy/fetch WhatsApp media" },
    post: { tag: "WhatsApp & AI", summary: "Upload/send WhatsApp media" },
  },
  "/api/whatsapp/check": {
    post: { tag: "WhatsApp & AI", summary: "Check WhatsApp number availability" },
    patch: { tag: "WhatsApp & AI", summary: "Batch update WhatsApp check status" },
  },
  "/api/whatsapp/settings": {
    get: { tag: "WhatsApp & AI", summary: "Get WhatsApp provider settings (Meta WABA / Evolution)" },
    post: { tag: "WhatsApp & AI", summary: "Save WhatsApp settings" },
    put: { tag: "WhatsApp & AI", summary: "Update WhatsApp settings" },
  },
  "/api/whatsapp/evolution": {
    get: { tag: "WhatsApp & AI", summary: "Get Evolution API instance status & QR" },
    post: { tag: "WhatsApp & AI", summary: "Manage Evolution API instance" },
  },
  "/api/whatsapp/history/sync": {
    post: { tag: "WhatsApp & AI", summary: "Sync historical WhatsApp messages" },
  },
  "/api/whatsapp/templates": {
    get: { tag: "WhatsApp & AI", summary: "List Meta WABA templates" },
    post: { tag: "WhatsApp & AI", summary: "Create Meta WABA template" },
    delete: { tag: "WhatsApp & AI", summary: "Delete Meta WABA template" },
  },
  "/api/whatsapp/templates/sync": {
    post: { tag: "WhatsApp & AI", summary: "Sync templates from Meta WABA" },
  },
  "/api/whatsapp/webhook": {
    get: { tag: "WhatsApp & AI", summary: "Meta WhatsApp webhook verification", auth: false },
    post: { tag: "WhatsApp & AI", summary: "Inbound WhatsApp webhook receiver", auth: false },
  },
  "/api/whatsapp-templates": {
    get: { tag: "WhatsApp & AI", summary: "List quick WhatsApp message templates" },
    post: { tag: "WhatsApp & AI", summary: "Create quick WhatsApp template" },
    put: { tag: "WhatsApp & AI", summary: "Replace quick WhatsApp template" },
    patch: { tag: "WhatsApp & AI", summary: "Update quick WhatsApp template" },
    delete: { tag: "WhatsApp & AI", summary: "Delete quick WhatsApp template" },
  },
  "/api/whatsapp/ai-assist": {
    post: { tag: "WhatsApp & AI", summary: "Generate AI reply suggestion for WhatsApp chat" },
  },
  "/api/whatsapp/ai-settings": {
    get: { tag: "WhatsApp & AI", summary: "Get WhatsApp AI assist configuration" },
    post: { tag: "WhatsApp & AI", summary: "Save WhatsApp AI assist configuration" },
  },
  "/api/ai/command": {
    get: { tag: "WhatsApp & AI", summary: "Get AI command assistant capabilities" },
    post: { tag: "WhatsApp & AI", summary: "Execute natural-language AI CRM command" },
  },
  "/api/ai/lead-assist": {
    post: { tag: "WhatsApp & AI", summary: "Generate AI summary & next-action assist for a lead" },
  },

  // ── Analytics, Users & System ─────────────────────────────────────────────
  "/api/analytics/performance": {
    get: { tag: "Analytics, Users & System", summary: "Get caller & campaign performance metrics" },
  },
  "/api/analytics/report": {
    get: { tag: "Analytics, Users & System", summary: "Get comprehensive analytics report" },
  },
  "/api/assignments/report": {
    get: { tag: "Analytics, Users & System", summary: "Get lead assignment batch report" },
  },
  "/api/activity": {
    get: { tag: "Analytics, Users & System", summary: "Get global CRM activity log" },
  },
  "/api/users": {
    get: { tag: "Analytics, Users & System", summary: "List CRM users" },
    post: { tag: "Analytics, Users & System", summary: "Create CRM user" },
    patch: { tag: "Analytics, Users & System", summary: "Update CRM user" },
  },
  "/api/users/{id}/audit": {
    get: {
      tag: "Analytics, Users & System",
      summary: "Get audit log for a user",
      parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
    },
  },
  "/api/notifications": {
    get: { tag: "Analytics, Users & System", summary: "Get current user's notifications" },
    patch: { tag: "Analytics, Users & System", summary: "Mark notifications as read" },
  },
  "/api/mobile/push-token": {
    post: { tag: "Analytics, Users & System", summary: "Register Expo/FCM push token" },
    delete: { tag: "Analytics, Users & System", summary: "Unregister push token" },
  },
  "/api/policies": {
    get: { tag: "Analytics, Users & System", summary: "Get CRM operational policies" },
    patch: { tag: "Analytics, Users & System", summary: "Update CRM operational policies" },
  },
  "/api/policies/check": {
    get: { tag: "Analytics, Users & System", summary: "Check policy lock status for a lead" },
  },
  "/api/jobs": {
    get: { tag: "Analytics, Users & System", summary: "List background jobs" },
  },
  "/api/jobs/{id}/cancel": {
    post: {
      tag: "Analytics, Users & System",
      summary: "Cancel a running background job",
      parameters: [{ name: "id", in: "path", required: true, schema: { type: "string" } }],
    },
  },
  "/api/sync/events": {
    get: { tag: "Analytics, Users & System", summary: "Server-Sent Events (SSE) real-time sync stream" },
    post: { tag: "Analytics, Users & System", summary: "Publish real-time sync event" },
  },
  "/api/diagnostics": {
    get: { tag: "Analytics, Users & System", summary: "Get SQLite & system diagnostics" },
    delete: { tag: "Analytics, Users & System", summary: "Clear diagnostic caches/logs" },
  },
  "/api/admin/db": {
    get: { tag: "Analytics, Users & System", summary: "Inspect SQLite tables (Admin)" },
    post: { tag: "Analytics, Users & System", summary: "Run admin DB maintenance action (Admin)" },
  },
  "/api/setup": {
    get: { tag: "Analytics, Users & System", summary: "Check initial CRM setup state", auth: false },
    post: { tag: "Analytics, Users & System", summary: "Run initial CRM setup", auth: false },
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
          "200": { description: "Success" },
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
      version: "1.0.0",
      description:
        "Interactive API reference for DreamDesk CRM — Leads, CallSync (Linkmy), Dispositions & SOP, WhatsApp, Daily Ops, Tasks, and Analytics.",
    },
    ...(serverUrl ? { servers: [{ url: serverUrl, description: "Current Server" }] } : {}),
    components: {
      securitySchemes: {
        sessionCookie: {
          type: "apiKey",
          in: "cookie",
          name: "dreamdesk_session",
          description: "HTTP-only session cookie set by POST /api/auth/login",
        },
      },
    },
    security: [{ sessionCookie: [] }],
    paths,
  };
}
