# 🔌 OpenAPI, Webhooks & Gemini AI Copilot Guide

This guide covers DreamDesk CRM's **OpenAPI 3.1 Specification & Scalar API Reference**, **External API Key Authentication**, **Lead 360 Integration Endpoints**, **Outbound Webhooks (`webhookService.ts`)**, and **Gemini AI Copilot Surfaces** (`GlobalAiCopilotDrawer`, `LeadAiCopilotBar`, `WhatsAppAiCopilotPanel`).

---

## 1. Feature Overview

DreamDesk CRM is designed as an automation-ready admissions platform. External systems (n8n, Zapier, Make, custom portals) can inspect the live OpenAPI schema, authenticate with scoped API keys, query or upsert Lead 360 bundles, and subscribe to signed outbound webhook events—while counselors and team leads leverage Google Gemini inside the CRM UI.

```mermaid
flowchart LR
    Ext["External Tools<br/>(n8n, Zapier, Portals)"] -->|Bearer / X-API-Key| Auth["AuthService.requireAuth"]
    Auth --> LeadsAPI["Lead 360 APIs<br/>(by-phone, full, upsert, notes)"]
    LeadsAPI -->|Events| WH["WebhookService.dispatch"]
    WH -->|HMAC-SHA256 + Retry| Hooks["Subscribed Endpoints<br/>(9 CRM Events)"]

    Docs["Scalar UI (/api/docs)"] -->|Fetches| Spec["OpenAPI 3.1 (/api/openapi.json)"]
    AI["Gemini 2.5 Flash"] --> Global["GlobalAiCopilotDrawer<br/>(/api/ai/command)"]
    AI --> LeadBar["LeadAiCopilotBar<br/>(/api/ai/lead-assist)"]
    AI --> WA["WhatsAppAiCopilotPanel"]
```

---

## 2. OpenAPI 3.1 & Scalar API Reference

- **OpenAPI 3.1 JSON Spec**: [`GET /api/openapi.json`](file:///c:/Users/Ramanuj%20Dey%20Sarkar/Desktop/New%20folder%20(2)/DreamDesk%20CRM/src/app/api/openapi.json/route.ts)
  - Built dynamically by [`buildOpenApiSpec`](file:///c:/Users/Ramanuj%20Dey%20Sarkar/Desktop/New%20folder%20(2)/DreamDesk%20CRM/src/lib/openapi/spec.ts) with `Cache-Control: no-store`.
  - Automatically resolves the public `origin` from `x-forwarded-host` / `x-forwarded-proto` / `host` headers (falling back to `"/"` behind internal reverse proxies so Scalar resolves `window.location.origin`).
- **Interactive Scalar API Reference**: [`GET /api/docs`](file:///c:/Users/Ramanuj%20Dey%20Sarkar/Desktop/New%20folder%20(2)/DreamDesk%20CRM/src/app/api/docs/route.ts)
  - Powered by `@scalar/nextjs-api-reference` (`theme: "kepler"`, `darkMode: true`), pointing to `/api/openapi.json`.

### Key Workspace, Analytics & CallSync Endpoints in OpenAPI
- **Workspace Config (`GET` & `PATCH /api/workspace/config`)**: Returns `WorkspaceConfig` (`workspace_name`, `domain_preset`, `entity_singular`/`plural`, `agent_singular`/`plural`, `won_label`, `timezone`, `currency`) and industry starter `templates`. `PATCH` is Admin-only and accepts either `applyTemplateId` (`general`, `b2b_sales`, `real_estate`, `healthcare`, `admissions`) or partial `WorkspaceConfig` updates.
- **Analytics Report (`GET /api/analytics/report`)**: Returns `summary`, live-filtered `funnel` & `funnelCategories`, `unloggedLeads`, `funnelMovement` (`byCaller`, `topTransitions`), actionable `insights`, enhanced `dispositionBreakdown` (`leadsDialled`, `totalDials`, `connectedCalls`, `totalDurationSec`, `wonCount`, `callers`), and `counselorBreakdown` (audit, unique numbers, ring, and unmatched counts).
- **Analytics Drilldown (`GET /api/analytics/drilldown`)**: Paginated drill-down (`page`, `page_size`, `caller_id`, `disposition_id`, `search`, plus standard report filters) across all 15 `AnalyticsDrilldownType` values (`all_calls`, `connected_calls`, `short_drop_calls`, `missed_inbound`, `unmatched_calls`, `duration_leads`, `won_leads`, `unlogged_leads`, `leads_dialled`, `disp_without_log`, `log_without_disp`, `mismatch_dials`, `disposition_dialled`, `funnel_moves`, `stage_won_moves`).
- **CallSync Unmatched (`GET /api/callsync/unmatched`)**: Supports `scope=mine_24h` for the last 24 hours of unmatched calls, with optional `userId` inspection for Admin, Team Lead, or `canViewAllLeads` sessions.

---

## 3. External API Keys (`Bearer` & `X-API-Key`)

*Technical Implementation*: [`/api/api-keys/route.ts`](file:///c:/Users/Ramanuj%20Dey%20Sarkar/Desktop/New%20folder%20(2)/DreamDesk%20CRM/src/app/api/api-keys/route.ts) | Auth Resolution: [`AuthService`](file:///c:/Users/Ramanuj%20Dey%20Sarkar/Desktop/New%20folder%20(2)/DreamDesk%20CRM/src/lib/services/authService.ts#L258-L274)

### Key Lifecycle & Security
1. **Creation (`POST /api/api-keys`, Admin only)**:
   - Accepts `{ name, user_id? }`. Inherits the role and permissions of `user_id` (defaults to the creating Admin).
   - Generates a key prefixed with `dd_live_` (`dd_live_<48-char hex>`), stores only the `key_prefix` (first 16 chars) and SHA-256 `key_hash` in `api_keys`, and returns `raw_key` **once** upon creation.
2. **Listing & Revocation (Admin only)**:
   - `GET /api/api-keys`: Lists keys with `key_prefix`, bound user details, `is_active`, and `last_used_at`.
   - `DELETE /api/api-keys?id=<key_id>`: Revokes and deletes the key.
3. **Request Authentication**:
   - External callers pass either `Authorization: Bearer dd_live_...` or `X-API-Key: dd_live_...`.
   - [`AuthService`](file:///c:/Users/Ramanuj%20Dey%20Sarkar/Desktop/New%20folder%20(2)/DreamDesk%20CRM/src/lib/services/authService.ts#L603-L615) hashes the incoming token with SHA-256, validates `is_active = 1` and `u.status = 'active'`, updates `last_used_at`, and synthesizes a session (`apikey:<api_key_id>`).

---

## 4. Lead 360 Integration Endpoints

Designed for external dialers, WhatsApp bots, and admission portals to read/write complete lead context in a single call:

| Endpoint | Method | Purpose & Behavior |
|---|---|---|
| [`/api/leads/by-phone`](file:///c:/Users/Ramanuj%20Dey%20Sarkar/Desktop/New%20folder%20(2)/DreamDesk%20CRM/src/app/api/leads/by-phone/route.ts) | `GET` | Queries `?phone=...&unmask=true\|false`. Resolves matching leads via `LeadsService.resolveLeadsByPhone`, returns the primary `getLeadFullBundle` + `matched_label` and `other_matches`. |
| [`/api/leads/[id]/full`](file:///c:/Users/Ramanuj%20Dey%20Sarkar/Desktop/New%20folder%20(2)/DreamDesk%20CRM/src/app/api/leads/%5Bid%5D/full/route.ts) | `GET` | Accepts numeric ID or `lead_code` (e.g., `LD-000003`) via `LeadsService.resolveLeadId`. Returns full Lead 360 bundle (`getLeadFullBundle`). Supports `?unmask=true`. |
| [`/api/leads/upsert`](file:///c:/Users/Ramanuj%20Dey%20Sarkar/Desktop/New%20folder%20(2)/DreamDesk%20CRM/src/app/api/leads/upsert/route.ts) | `POST` | Idempotent phone-based create-or-update (`LeadsService.upsertLeadByPhone`). Requires `phone`; supports `name`, `email`, `whatsapp_phone`, `campaign_id`, `assigned_to`, `status`, `tags`, `attributes`, `force_overwrite_status`, `force_reassign`. |
| [`/api/leads/[id]/notes`](file:///c:/Users/Ramanuj%20Dey%20Sarkar/Desktop/New%20folder%20(2)/DreamDesk%20CRM/src/app/api/leads/%5Bid%5D/notes/route.ts) | `POST` | Appends a `note` activity to `lead_activities` via `LeadsService.logLeadActivity` (`{ note, title? }`). |
| [`/api/leads/[id]/calls`](file:///c:/Users/Ramanuj%20Dey%20Sarkar/Desktop/New%20folder%20(2)/DreamDesk%20CRM/src/app/api/leads/%5Bid%5D/calls/route.ts) | `GET` | Lists recent CallSync calls for a lead with resolved `recording_url`, `sim_label`, `contact_name`, `attempts_after_missed`, `never_attended`, `callback_after_sec`, and `note`. |
| [`/api/leads/[id]/activities`](file:///c:/Users/Ramanuj%20Dey%20Sarkar/Desktop/New%20folder%20(2)/DreamDesk%20CRM/src/app/api/leads/%5Bid%5D/activities/route.ts) | `GET` / `POST` | `GET` returns a unified timeline merging `lead_activities`, `callsync_logs`, and `whatsapp_messages` (excluding legacy `Outbound Call Initiated` noise). `POST` logs a manual activity/note. |
| [`/api/leads/[id]/call-intent`](file:///c:/Users/Ramanuj%20Dey%20Sarkar/Desktop/New%20folder%20(2)/DreamDesk%20CRM/src/app/api/leads/%5Bid%5D/call-intent/route.ts) | `POST` | Resolves and returns `{ success, dialUri, maskedPhone }` for click-to-call without writing activity noise. |

---

## 5. Outbound Webhooks (`webhookService.ts`)

*Technical Implementation*: [`WebhookService`](file:///c:/Users/Ramanuj%20Dey%20Sarkar/Desktop/New%20folder%20(2)/DreamDesk%20CRM/src/lib/services/webhookService.ts#L30) | API: [`/api/webhooks/route.ts`](file:///c:/Users/Ramanuj%20Dey%20Sarkar/Desktop/New%20folder%20(2)/DreamDesk%20CRM/src/app/api/webhooks/route.ts)

### Supported CRM Events (9 CRM Events + Test Ping)
`WebhookService.dispatch` supports `"*"` (wildcard) or any subset of:
1. `lead.created`
2. `lead.updated`
3. `lead.deleted`
4. `lead.assigned`
5. `disposition.logged`
6. `stage.changed`
7. `callback.scheduled`
8. `call.synced`
9. `whatsapp.received`
*(Plus `webhook.test` emitted by `sendTestPing`.)*

### Enriched Payload Modes
- **`rich`** (default): Includes `lead`, `event` (`data`), `disposition`, `call`, `assigned_user`, and `campaign`.
- **`full_360`**: Adds `activities`, `calls` (up to 25), `tasks` (up to 25), and `whatsapp` (`conversations` + `recent_messages`).
- **`custom`**: Includes only the sections specified in `payload_sections`.

### Signing, Retry & Delivery Logs
- **HMAC-SHA256 Signing**: When `secret` is configured, requests include:
  - `X-DreamDesk-Event: <event>`
  - `X-DreamDesk-Signature: sha256=<hmac_sha256_hex>`
- **Timeout & Automatic Retry**: `sendOnce` uses an `8000` ms `AbortSignal.timeout`. On network error (`status === 0`) or `5xx` (`status >= 500`) on `attempt === 1`, it waits `2000` ms and retries once (`attempt = 2`).
- **Delivery Audit (`webhook_deliveries`)**: Logs `event`, `status`, `attempt`, `payload_preview` (first 1500 chars), and `response_preview` (first 500 chars), automatically pruning history beyond the latest **20** deliveries per webhook.
- **Management Endpoints (`/api/webhooks`, Admin only)**:
  - `GET /api/webhooks`: Lists configured webhooks with their latest 20 `recent_deliveries`.
  - `POST /api/webhooks`: Creates a webhook (`name`, `url`, `events`, `secret`, `payload_mode`, `payload_sections`).
  - `PATCH /api/webhooks`: Updates `payload_mode` / `payload_sections` (`action: "update"`), or triggers [`WebhookService.sendTestPing`](file:///c:/Users/Ramanuj%20Dey%20Sarkar/Desktop/New%20folder%20(2)/DreamDesk%20CRM/src/lib/services/webhookService.ts#L345-L370) against the latest lead.
  - `DELETE /api/webhooks?id=<webhook_id>`: Deletes the webhook and cascades delivery logs.

---

## 6. Gemini AI Copilot Architecture

*Configuration Service*: [`AiCopilotService`](file:///c:/Users/Ramanuj%20Dey%20Sarkar/Desktop/New%20folder%20(2)/DreamDesk%20CRM/src/lib/services/aiCopilotService.ts#L13)
- Uses Google Gemini (`generativelanguage.googleapis.com/v1beta/models`, default model `gemini-2.5-flash`) configured in `ai_settings` (with `process.env.GEMINI_API_KEY` fallback).
- Injects institutional `tone`, `knowledge_base`, and `guardrails` so replies never fabricate fee amounts, scholarships, or deadlines.

### Surface 1: Global AI Copilot Drawer
- **Component**: [`GlobalAiCopilotDrawer.tsx`](file:///c:/Users/Ramanuj%20Dey%20Sarkar/Desktop/New%20folder%20(2)/DreamDesk%20CRM/src/components/crm/GlobalAiCopilotDrawer.tsx)
- **API**: [`/api/ai/command`](file:///c:/Users/Ramanuj%20Dey%20Sarkar/Desktop/New%20folder%20(2)/DreamDesk%20CRM/src/app/api/ai/command/route.ts) (`AiCommandService`)
  - `GET /api/ai/command`: Generates a role-aware Shift Brief (`getShiftBrief`).
  - `POST /api/ai/command`:
    - Default: Plans natural-language queries, filter suggestions (`applyFilters`), or proposed CRM actions (`planCommand`), scoped by user role (telecallers are restricted to their own `assigned_to`).
    - `mode: "execute"`: Executes a single approved action (`executeAction`).
    - `mode: "execute_workflow"`: Executes multi-step workflows (`executeWorkflow`, e.g., distribute leads + tag + create tasks).

### Surface 2: Lead AI Copilot Bar (Inside Lead Drawer)
- **Component**: [`LeadAiCopilotBar.tsx`](file:///c:/Users/Ramanuj%20Dey%20Sarkar/Desktop/New%20folder%20(2)/DreamDesk%20CRM/src/components/crm/LeadAiCopilotBar.tsx)
- **API**: [`/api/ai/lead-assist`](file:///c:/Users/Ramanuj%20Dey%20Sarkar/Desktop/New%20folder%20(2)/DreamDesk%20CRM/src/app/api/ai/lead-assist/route.ts) (`AiLeadCopilotService`)
  - `mode: "brief"` (default): Calls `generatePreCallBrief` using the lead's attributes, last 10 `lead_activities`, last 8 `whatsapp_messages`, and pending `crm_tasks` to return `{ summary, talkingPoints, recommendedAction, riskOrObjection }`.
  - `mode: "parse_notes"`: Calls `parseRoughNotes` to structure rough call notes into suggested disposition, sub-disposition, callback timing, and extracted lead fields.

### Surface 3: WhatsApp AI Copilot Panel
- **Component**: [`WhatsAppAiCopilotPanel.tsx`](file:///c:/Users/Ramanuj%20Dey%20Sarkar/Desktop/New%20folder%20(2)/DreamDesk%20CRM/src/components/crm/WhatsAppAiCopilotPanel.tsx)
- **Service**: [`AiCopilotService.generateWhatsAppAssist`](file:///c:/Users/Ramanuj%20Dey%20Sarkar/Desktop/New%20folder%20(2)/DreamDesk%20CRM/src/lib/services/aiCopilotService.ts#L110)
- **Capabilities**: Analyzes the last 20 WhatsApp messages in a conversation to classify student intent (`hot`, `warm`, `fee_inquiry`, `callback_requested`, `cold`, `not_interested`), draft a context-aware reply or template, extract profile fields (`PATCH /api/leads/[id]/field`), and create follow-up tasks directly from chat.

---

## 7. ⚙️ Database Schema (`api_keys`, `outbound_webhooks`, `webhook_deliveries`)

Defined in [`database.ts`](file:///c:/Users/Ramanuj%20Dey%20Sarkar/Desktop/New%20folder%20(2)/DreamDesk%20CRM/src/lib/db/database.ts#L485-L523):

```sql
CREATE TABLE IF NOT EXISTS api_keys (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  key_prefix TEXT NOT NULL,
  key_hash TEXT UNIQUE NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  is_active INTEGER NOT NULL DEFAULT 1,
  last_used_at DATETIME,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS outbound_webhooks (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  url TEXT NOT NULL,
  secret TEXT,
  events TEXT NOT NULL DEFAULT '[]',
  payload_mode TEXT NOT NULL DEFAULT 'rich',
  payload_sections TEXT NOT NULL DEFAULT '["lead","event","disposition","call","assigned_user","campaign"]',
  is_active INTEGER NOT NULL DEFAULT 1,
  last_status INTEGER,
  last_triggered_at DATETIME,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS webhook_deliveries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  webhook_id TEXT NOT NULL REFERENCES outbound_webhooks(id) ON DELETE CASCADE,
  event TEXT NOT NULL,
  status INTEGER NOT NULL,
  attempt INTEGER NOT NULL DEFAULT 1,
  payload_preview TEXT,
  response_preview TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
```
