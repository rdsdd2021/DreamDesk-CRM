# 🎓 DreamDesk CRM

> **Next-Generation, High-Density Admissions & Higher-Education CRM**  
> Engineered for 500,000+ student records with sub-30ms query latency, zero external database bloat, dynamic schema discovery, counselor ownership protection, and strict role-based access control.

[![Next.js 16](https://img.shields.io/badge/Next.js-16%20(App%20Router)-black?style=flat&logo=next.js)](https://nextjs.org)
[![React 19](https://img.shields.io/badge/React-19-blue?style=flat&logo=react)](https://react.dev)
[![SQLite WAL](https://img.shields.io/badge/SQLite-WAL%20Engine-003B57?style=flat&logo=sqlite)](https://sqlite.org)
[![Tailwind CSS v4](https://img.shields.io/badge/Tailwind-v4-38B2AC?style=flat&logo=tailwind-css)](https://tailwindcss.com)
[![License: Proprietary](https://img.shields.io/badge/License-Proprietary-red)](#-license)

---

## ⚡ Tech Stack & Architecture

- **Framework**: [Next.js 16 (App Router + Turbopack)](https://nextjs.org) with React 19
- **Database Engine**: Embedded **SQLite with WAL Mode** (`better-sqlite3`), 64MB memory cache tuning, sub-30ms queries across 500k records, and normalized indexed JSON metadata
- **Services Architecture**: Decoupled domain service layer (`authService`, `leadsService`, `policyService`, `tasksService`, `kapsoWhatsappService`, `broadcastsService`, `callSyncService`, `scoringService`, `webhookService`, `aiCopilotService`, `workspaceConfigService`)
- **WhatsApp & Mobile**: Integrated **Kapso Cloud API** + **Evolution API v2.3.7** + **Direct Meta Cloud API** WhatsApp Inbox, Meta Template Studio (5-step WABA wizard), 24h window guard, Broadcasts with Android notification-bar actions, and **Hybrid Expo WebView Mobile App (`v2.0.0`)**
- **Styling**: Tailwind CSS v4 + Radix UI / Base UI accessible primitives
- **Analytics & Data Viz**: Recharts 3 + Lucide Icons + CmdK Command Center
- **Security & RBAC**: Scrypt password hashing with cryptographically random salts, instant session revocation, IP & Geolocation tracking
- **Task & Notification Engine**: Priority-based task generator with dynamic SLAs (Urgent 4h, High 12h, Normal 24h, Low 48h) and real-time in-app notification center

```mermaid
graph TD
    Client[Next.js 16 Web Client / CmdK Hotkeys / Facets] -->|REST & Server Actions| API[App Router API Routes]
    API -->|Session & RBAC Middleware| Auth[Auth Engine: Scrypt + Session Purge]
    API -->|Domain Services| Services[Service Layer: Policy / Tasks / Leads / Auth]
    Services -->|Dynamic Query Compiler| DB[(SQLite 3 WAL Engine / 64MB Cache)]
    DB --> Users[Users & Active Sessions]
    DB --> Leads[Leads & Raw JSON Attributes]
    DB --> Tasks[Tasks & Counselor Notifications]
    DB --> Policies[Ownership Lock Policies]
    DB --> Campaigns[Campaigns & Dispositions]
    DB --> Logs[Audit Trail & Activity Timeline]
```

---

## 🔐 Role-Based Access Control (RBAC) & Production Authentication

DreamDesk CRM enforces strict institutional data boundaries: counselors only access student leads assigned directly to them, while Team Leads and Admins maintain full institutional oversight.

### Master Super Admin Account

In production mode, the application initializes with a clean single master administrative account. Additional counselors, telecallers, and team leads can be added directly via the **Team Management** workspace by an administrator.

| Role | Name | Email | Default Password | Permissions & Workspace Scope |
|---|---|---|---|---|
| **Super Admin** | Super Admin | `admin@dreamdesk.in` | `password123` | Full System Access: User Management, Instant Deactivation, Schema Studio, Campaigns, Bulk Lead Dock, Policy Overrides, Activity Logs |

> [!NOTE]
> It is strongly recommended to update the default Super Admin password immediately upon initial production deployment via the profile or security settings.

---

## ✨ Key Enterprise Features

### 1. 🚀 Zero-Latency Embedded Database (500k+ Leads)
Unlike traditional CRMs requiring separate Postgres, Redis, and Elasticsearch clusters that desynchronize, DreamDesk CRM runs directly on an optimized SQLite WAL (Write-Ahead Logging) storage engine:
- Sub-30ms facet compilation across 500,000+ student records.
- In-memory temporary stores and high-density indexing on phones, statuses, campaigns, and counselors.
- Zero external database installation or cloud maintenance required.

### 2. 🛡️ 7-Day Counselor Ownership Policy & Anti-Poaching Governance
Student-counselor relationships are critical for conversion. DreamDesk CRM prevents accidental lead poaching and conflicting consultations:
- **7-Day Call Lock**: Leads contacted via logged call, disposition, or consultation note within the past 7 days are automatically locked to that counselor.
- **Bulk Protection Guard**: During bulk reassignments or auto-distribution, locked leads are automatically segregated and skipped.
- **Admin & Team Lead Override**: Authorized managers can explicitly bypass the lock using an administrative reason logged directly to the audit trail.
- **Visual Protection Badges**: Real-time lock indicators on lead cards and drawers show counselor ownership and days remaining until unlock.

### 3. 🔔 Prioritized Bulk Task Engine & In-App Notification Center
Administrative actions directly trigger actionable caller workflows:
- **Automatic Task Generation**: Bulk operations (Assignment, Campaign Re-attribution, Tagging) can instantly spawn prioritized follow-up tasks for counselors.
- **Dynamic SLA Timers**: Tasks feature built-in SLA deadlines:
  - 🔴 **Urgent**: 4 hours
  - 🟠 **High**: 12 hours
  - 🔵 **Normal**: 24 hours
  - ⚪ **Low**: 48 hours
- **Top Navigation Notification Bell**: Real-time unread badge counter, priority pills, and 1-click navigation to caller tasks.
- **Unified Tasks & Callback Command Center**: Consolidated view of follow-ups and scheduled callbacks with 1-click completion and optimistic UI updates.

### 4. 📜 Smart Executive Journey & Multi-Density Lead Timeline
Replaces bloated, 3,000px vertical activity feeds with an intelligent, high-density briefing:
- **Executive Journey Highlights Strip**: 4-card at-a-glance briefing displaying *Intake & Pipeline Age*, *Call Engagement & Last Contact*, *Counselor Ownership*, and *Current Admissions Stage*.
- **Pinned Latest Remark Banner**: Instantly highlights the most recent consultation remark at the top of the timeline.
- **Dual Density Modes**:
  - **`Compact` (Default)**: 75% vertical space reduction with single-line rows, colored action chips, truncated remarks, and expandable old/new state transitions.
  - **`Detailed`**: Full card view for deep institutional audit inspection.
- **Smart Date Bucketing**: Automatically organizes historical events into *Today*, *Yesterday*, *Day of Week*, and *Earlier History*.
- **Signal Filtering & Search**: Instant filter pills (`All`, `📞 Calls & Notes`, `🔄 Stages`, `⚙️ System`) and real-time in-timeline search bar.
- **Quick Note Composer**: 1-click preset chips for instant consultation logging (e.g. `+ Parent requested follow-up`, `+ Fee structure shared`).

### 5. 🎯 Bulk Operations Engine (Campaign Switcher, Tag Studio & Reassignment)
- **Bulk Campaign Switcher (`BulkCampaignModal`)**: Move selected cohorts between campaigns with optional priority follow-up tasks and caller notifications.
- **Bulk Tag Studio (`BulkTagsModal`)**: Add or remove tags across hundreds of student records simultaneously.
- **Bulk Reassignment (`BulkAssignModal`)**: Reallocate cohorts to specific counselors with policy check validation and task creation.
- **Bulk Lifecycle Stage Updater**: Transition student admissions stages in mass.
- **Duplicate Detection & Merging**: Merge duplicate student inquiries while consolidating contact history.

### 6. ⚖️ Intelligent Lead Distribution & Auto-Balancing
- **Round-Robin Auto-Balancing**: Evenly split hundreds of unassigned leads among active counselors in 1 click.
- **Custom Quota Allocation**: Assign specific lead volumes to team members based on capacity and shift schedules.
- **Sequential Stepper**: Use <kbd>&uarr;</kbd> / <kbd>&darr;</kbd> or <kbd>j</kbd> / <kbd>k</kbd> to step through student profiles without opening and closing drawers.

### 7. 🧩 Dynamic Schema Studio
- Create, rename, hide, and reorder custom student attributes on the fly without database migrations.
- Dynamic attributes (e.g. *JEE Percentile*, *Preferred Stream*, *Hostel Required*, *Parent Phone*) are stored as queryable JSON documents with automatic faceted filter discovery.

### 8. 🎓 Admissions Playbook, Smart Outcomes Studio & Telecalling Cadence
- **Admissions Playbook & Smart Outcomes (`PlaybookStudioWorkspace.tsx`)**: Replaced complex telecom jargon (dispositions, codes, weightings) with 4 unmistakable human reaction trays:
  - 🌟 **Progressing Forward**: High intent admission steps (Enrolled, Campus Visit Scheduled, Ready to Apply). Automatically awards lead priority points.
  - ⏳ **Needs Follow-up**: Active student considerations (Parent Review, Fee Structure, Awaiting Results) with mandatory callback scheduling.
  - 📵 **Couldn't Connect**: 1-tap fast retry logging (RNR, Switched Off, Busy) that enforces cooling-off periods without falsely marking contact.
  - 🛑 **Closed / Dropped**: Ineligible or opted-out leads safely archived.
- **1-Click Starter Playbook Packs**: Pre-configured playbooks for *Undergrad & College*, *Engineering & STEM*, and *MBA / Business Schools*.
- **Frictionless Outcome Recipe Modal (`PlaybookOutcomeModal.tsx`)**: Single-column, clean layout with integrated click-to-pick emoji popover, 1-click popular presets (`🔥 Interested`, `🎓 Admitted`, `⏳ Follow-up`, etc.), automatic smart defaults, and 1-click sub-reason tags.
- **"Unreachable is an Attempt, Not Contact Proof"**: Ringing No Answer, Busy, Switched Off, and Invalid Number increment `attempt_count` and enforce an automated cooling-off window (3h cooldown) without falsely marking the student as *Contacted*.
- **Supervisory Lifecycle Stage Locking**: Counselors cannot arbitrarily jump admission stages; stages are calculated automatically by CRM rules based on validated call outcomes. Manual stage overrides are locked and restricted to Supervisors (`Admin` / `Team Lead`) with full audit trail logging.

### 9. 🎯 Telecaller Focus Mode Cockpit
- **Distraction-Free Dialing (`FocusModeWorkspace.tsx`)**: Streamlined single-screen workflow for telecallers, locking down administrative CRM settings to maximize call throughput.
- **Call Navigation Gatekeeper**: Prevents callers from advancing or skipping records while a call is active until an outcome is logged.
- **Auto-Advancing Stepper**: Automatically advances to the next candidate in the queue upon outcome submission across paginated and filtered datasets.

### 10. 💬 1-Click WhatsApp & Phone Softphone Integration
- Integrated WhatsApp message drawer with dynamic variable interpolation (`{name}`, `{stream}`, `{school}`, `{counselor_name}`, `{lead_code}`, `{callback_at}`).
- **In-App WhatsApp Template Editor**: Integrated template management modal allowing counselors and administrators to create, update, delete, set default outreach templates, and insert placeholder tokens with 1 click.
- Pre-built templates for Admission Brochures, Counseling Confirmations, Scholarship Tests, and Follow-ups.
- Direct `tel:` links for desktop softphones and mobile click-to-call.

### 11. 🛑 Instant User Deactivation & Real-Time Session Lockout
- Admins can instantly deactivate compromised or departing counselors from the Team Management tab.
- Instantly flushes all active SQLite sessions for that user.
- Periodic client heartbeat detects the 401 status and redirects the deactivated user to the login screen immediately.

### 12. 🌍 Login Geolocation & IP Audit Logging
- Automatically logs user IP address, approximate city, country, and ISP on every login.
- Displays last login metadata in the Staff Management table and writes tamper-evident audit records in `activity_logs`.

### 13. 📊 Executive Dashboard, Caller Audit, Drill-Downs & "Uncalled Today" Queue
- **Daily Calling & Outreach Velocity Trend**: Dynamic hourly and daily charts tracking outbound call volume, connect ratios, and progression trends throughout the admissions cycle.
- **Funnel Movement, Caller Audit Matrix & Drill-Down Drawer (`AnalyticsDrilldownDrawer.tsx`, `/api/analytics/drilldown`)**: Inspect per-caller stage transitions, won conversions (`is_won`), and call-vs-disposition discrepancies across 15 drill-down views with `<InfoTip />` formula tooltips.
- **Workspace Domain & Terminology (`WorkspaceSettingsModal.tsx`, `/api/workspace/config`)**: Customize entity/agent/won terminology and apply Phase 1 Industry Packs (`general`, `b2b_sales`, `real_estate`, `healthcare`, `admissions`).
- **CallSync Auto-Relink & Recording Playback (`callSyncService.ts`, `LeadTimeline.tsx`)**: Automatically relinks unmatched `callsync_logs` on sync/import, renders full call states (`Outgoing`, `Incoming`, `Short Drop`, `Not Picked`, `Missed`, `Rejected`), and plays call recordings inline.
- **"Uncalled Today" Dialing Queue**: Dedicated quick-access tab isolating leads that have not yet received an outreach attempt today, eliminating accidental double-dialing.
- **Real-Time Data Reflection**: Immediate SQLite activity synchronization ensuring every telecaller call reflects instantly in executive reports and dashboards.
- **Multi-Dimensional Filtering**: Filter entire analytics datasets by Date Presets (Today, Yesterday, Last 7/30 Days, Custom Range), Counselor Workloads, Marketing Campaigns, and Academic Boards.
- **1-Click CSV Export**: Download filtered lead reports directly from the dashboard.

### 14. 🔒 Enterprise Student Contact Security & Masking (Zero-Exposure Click-to-Dial)
- **Strict Server-Side Phone Sanitization**: Contact numbers are sanitized before leaving the server. Counselors and Telecallers receive masked phone numbers (`+91 ••••• ••421`) across all queries, preventing client-side scraping, browser extension harvesting, and DevTools inspection.
- **On-Demand Click-to-Dial Intent (`/api/leads/[id]/call-intent`)**: Clicking "Call" or pressing <kbd>c</kbd> requests an on-demand dial URI (`tel:+91...`), instantly launching the native dialer while logging the outreach attempt in SQLite and starting the active call timer.
- **Server-Assisted WhatsApp Launch (`/api/leads/[id]/whatsapp-intent`)**: Launches WhatsApp Web with pre-filled templates without displaying or exposing raw phone numbers in the CRM.
- **Role-Based Admin Unmasking (`/api/leads/[id]/unmask`)**: Admins and Team Leads can click "Reveal" next to masked numbers with mandatory compliance audit logging; counselors are strictly barred (`403 Forbidden`).
- **Protected CSV Exports**: Staff CSV downloads contain masked numbers; unmasked phone exports are restricted to Supervisors.

### 15. 🚀 Live Allocation Cockpit, SQLite Concurrency Hardening & 3-Layer Error Handling
- **Telemetry-Driven Progress Cockpit (`BulkAssignModal.tsx`)**: Real-time batch progress bar driven by SQLite commit confirmations, displaying live speed (`leads/s`), dynamic ETA, counselor distribution counters, policy lock preservation tally, pause/stop controls, and interactive batch retry recovery.
- **SQLite Concurrency & Lock Resilience (`database.ts`)**: Embedded SQLite configured with `{ timeout: 15000 }` and `PRAGMA busy_timeout = 15000` alongside an automatic exponential backoff retry decorator (`withDbRetry`) eliminating `SQLITE_BUSY: database is locked`.
- **Set-Based Query Optimization**: Reduced bulk policy validation times from 1,200ms to <8ms across 5,000 leads via set-based SQL chunking.
- **3-Layer Error Defense**:
  - *Layer 1 (Database)*: Persistent `system_errors` table with stack traces and automatic 1,000-entry pruning.
  - *Layer 2 (API Safety)*: Safe client (`ApiClient.fetchJson`) preventing JSON parse crashes on reverse proxy HTML 502/504 timeout pages.
  - *Layer 3 (UI Isolation)*: Isolated `WorkspaceErrorBoundary` guards wrapping individual tabs so workspace errors never crash the entire CRM.
- **System Diagnostics Drawer (`SystemDiagnosticsDrawer.tsx`, `/api/diagnostics`)**: Live SQLite WAL health inspector, database/WAL storage metrics, and server error log browser.

### 16. 🛡️ Production Readiness, Enterprise Login & Zero Developer Backdoors
- **Streamlined Enterprise Login Card (`/login`)**: Centered, distraction-free authentication card with email & password, password visibility toggle, remember me checkbox, encrypted session badge, and dark/light mode toggle. Zero demo tabs or public marketing counters.
- **Pristine Production Database**: Purged of all synthetic demo leads, dummy staff accounts, and test activities. Sequences reset to begin fresh student inquiries from #1 (`DDM-0001`).
- **VACUUM Optimized**: Database file rebuilt to ~248KB (99.8% reduction from 137.5MB) ensuring instant SQLite engine startup.
- **Zero Developer Backdoors**: Removed all `quickLogin` bypasses, user impersonation switchers, and synthetic lead generation triggers from the UI. Lead generation endpoint guarded with 403 Forbidden in production environments.

---

## 🌐 Complete REST API Reference

The CRM exposes **94** optimized Next.js App Router REST endpoints with strict session authentication, External API Key (`Bearer` / `X-API-Key`) support, and RBAC validation. Interactive OpenAPI 3.1 documentation is available at `/api/docs` (Scalar) and `/api/openapi.json`.

| Category | Method | Endpoint | Description | Access |
|---|---|---|---|---|
| **Auth & Keys** | `POST` | `/api/auth/login` | Staff authentication with Scrypt & session cookie | Public |
| | `POST` | `/api/auth/logout` | Session invalidation and cookie purge | Authenticated |
| | `GET` | `/api/auth/me` | Current user profile, role, and workspace scope | Authenticated |
| | `GET / POST / DELETE` | `/api/api-keys` | Manage External API Keys (`dd_live_...`) | Super Admin |
| | `GET / POST / PATCH / DELETE` | `/api/webhooks` | Configure outbound webhooks, payloads & delivery logs | Super Admin |
| **Leads & 360** | `GET` | `/api/leads` | Paginated lead queries with faceted filters | Role-scoped |
| | `POST` | `/api/leads` | Create single student lead record | Authenticated |
| | `GET` | `/api/leads/by-phone` | Lookup lead by normalized E.164 phone number | Role-scoped |
| | `POST` | `/api/leads/upsert` | Idempotent create-or-update lead by phone/code | Role-scoped |
| | `GET` | `/api/leads/[id]/full` | Full Lead 360 profile (details, activities, calls, tasks) | Role-scoped |
| | `GET` | `/api/leads/[id]/calls` | CallSync & dialer call history for a lead | Role-scoped |
| | `GET / POST / PATCH / DELETE` | `/api/leads/[id]/contacts` | Multi-contact & channel routing (`Set Primary` / `Set WA`) | Role-scoped |
| | `POST` | `/api/leads/[id]/notes` | Append consultation note to lead timeline | Role-scoped |
| | `POST` | `/api/leads/import` | Streaming 60MB+ CSV/Excel batch lead ingestion | Admin / TL |
| | `POST` | `/api/leads/import/chunk` | Chunked CSV row ingestion endpoint | Admin / TL |
| | `POST` | `/api/leads/generate` | Mock lead generation for testing | Super Admin |
| | `POST` | `/api/leads/claim` | Self-claim unassigned lead from public queue | Counselor |
| | `POST` | `/api/leads/duplicates` | Merge duplicate records and consolidate history | Admin / TL |
| | `GET` | `/api/leads/[id]/activities` | Retrieve lead activity history & timeline | Role-scoped |
| | `POST` | `/api/leads/[id]/disposition` | Log call disposition, notes & scheduled callbacks | Role-scoped |
| | `POST` | `/api/leads/[id]/call-intent` | Secure one-time click-to-dial trigger (`tel:...`) with audit | Role-scoped |
| | `POST` | `/api/leads/[id]/unmask` | Compliance unmask of student contact number | Admin / TL |
| | `PATCH` | `/api/leads/[id]/field` | Update single custom schema field | Role-scoped |
| | `PATCH` | `/api/leads/[id]/tags` | Add or remove tags on a single lead | Role-scoped |
| **CallSync** | `GET / POST` | `/api/callsync/sync` | Trigger Linkmy CallSync pull & view sync status | Authenticated |
| | `GET / POST` | `/api/callsync/settings` | Configure Linkmy CallSync credentials & auto-RNR rules | Admin / TL |
| | `GET` | `/api/callsync/callers` | List Linkmy caller mappings to CRM users | Admin / TL |
| | `GET` | `/api/callsync/reconciliation` | Fetch calls pending disposition reconciliation | Role-scoped |
| | `POST` | `/api/callsync/reconcile/resolve` | Resolve/dismiss call reconciliation items | Role-scoped |
| | `GET` | `/api/callsync/unmatched` | View unmatched external call logs | Admin / TL |
| **WhatsApp & AI** | `POST` | `/api/whatsapp/send` | Send Kapso/Evolution/Meta WhatsApp message, media, or template | Role-scoped |
| | `GET / POST` | `/api/whatsapp/conversations` | Role-scoped WhatsApp Inbox & thread history | Role-scoped |
| | `GET / POST` | `/api/whatsapp/templates` | Meta/Kapso template studio & sync (`/sync`) | Admin / TL |
| | `GET / POST / DELETE` | `/api/whatsapp/evolution` | Evolution API v2.3.7 instance, QR & messaging | Admin / TL |
| | `GET / POST` | `/api/whatsapp/settings` | Configure WhatsApp provider (Kapso / Evolution / Meta) | Admin / TL |
| | `POST` | `/api/whatsapp/history/sync` | Sync historical WhatsApp threads | Admin / TL |
| | `POST` | `/api/whatsapp/check` | Verify 24h customer service window & number status | Role-scoped |
| | `POST` | `/api/whatsapp/ai-assist` | Gemini AI Copilot reply & draft suggestions | Role-scoped |
| | `GET / POST` | `/api/whatsapp/ai-settings` | Configure WhatsApp AI Knowledge Base & prompts | Admin / TL |
| | `POST` | `/api/ai/command` | Global AI Copilot command execution & adaptive UI | Authenticated |
| | `POST` | `/api/ai/lead-assist` | Pre-Call AI Brief & Rough Notes parser | Role-scoped |
| **Bulk & Jobs** | `POST` | `/api/leads/target-ids` | High-speed filtered ID array resolution (<15ms) | Authenticated |
| | `POST` | `/api/leads/bulk-assign` | Bulk reallocate with 7-day policy check & task engine | Admin / TL |
| | `POST` | `/api/leads/auto-distribute` | Round-robin auto-distribution among active counselors | Admin / TL |
| | `POST` | `/api/leads/bulk-campaign` | Re-attribute leads to campaign with optional tasks | Admin / TL |
| | `POST` | `/api/leads/bulk-tags` | Batch tag insertion/removal across selected leads | Admin / TL |
| | `POST` | `/api/leads/bulk-status` | Batch admissions lifecycle stage transition | Admin / TL |
| | `POST` | `/api/leads/bulk-delete` | Permanent soft/hard purge of selected leads | Super Admin |
| **Tasks & Ops** | `GET / POST` | `/api/tasks` | Fetch or create counselor tasks and scheduled callbacks | Authenticated |
| | `PATCH` | `/api/tasks/[id]` | Mark task complete or update status | Assigned / Admin |
| | `GET / POST` | `/api/work-tasks` | Operational work tasks (`/[id]`, `/nudge`, `/review`) | Role-scoped |
| | `GET / POST` | `/api/daily-ops/checkin` | Morning check-in, presence status & EOD (`floor`, `targets`, `templates`) | Authenticated |
| | `POST` | `/api/broadcasts` | Team broadcasts with dynamic action buttons (`/[id]/respond`) | Admin / TL |
| | `POST` | `/api/mobile/push-token` | Register Expo mobile push notification token | Authenticated |
| | `GET / PATCH` | `/api/notifications` | Fetch unread alerts & mark read | Authenticated |
| | `GET` | `/api/sync/events` | Real-time Server-Sent Events (SSE) stream | Authenticated |
| **Governance** | `GET` | `/api/policies` | Retrieve active ownership and assignment policies | Authenticated |
| | `POST` | `/api/policies/check` | Pre-flight validation of 7-day ownership lock | Authenticated |
| **Schema & Meta** | `GET / POST` | `/api/schema` | Custom field definition studio (JSON metadata) | Super Admin |
| | `GET / POST` | `/api/campaigns` | Marketing campaign creation and tracking | Admin / TL |
| | `GET / POST / PATCH / DELETE` | `/api/dispositions/categories` | Customizable Visual Sales Funnel stages (`disposition_categories`) | Admin / TL |
| | `GET / POST` | `/api/dispositions` | Root disposition & outcome recipe configuration | Admin / TL |
| | `GET / POST` | `/api/dispositions/sub` | Nested 2-level sub-disposition & tag management | Admin / TL |
| | `GET / PATCH` | `/api/dispositions/scoring-config` | Hybrid scoring weights, campaign overrides & live preview | Admin / TL |
| | `GET / POST / DELETE` | `/api/dispositions/sop-rules` | Automated disposition-triggered SOP task rules | Admin / TL |
| | `GET / POST / PUT / DELETE` | `/api/whatsapp-templates` | Manage, create, and update WhatsApp message templates & variables | Admin / TL |
| | `GET / POST` | `/api/saved-views` | Custom counselor filter views and column sets | Authenticated |
| **Analytics & Admin** | `GET` | `/api/analytics/report` | Multi-dimensional analytics, Numbers Called drill-down & `numbers_csv` export | Admin / TL |
| | `GET` | `/api/analytics/drilldown` | Paginated, searchable drill-down across 15 call, audit & funnel views | Role-scoped |
| | `GET / PATCH` | `/api/workspace/config` | Workspace domain terminology & Industry Pack configuration | Authenticated / Admin |
| | `GET` | `/api/analytics/performance` | Counselor workload & throughput metrics | Admin / TL |
| | `GET` | `/api/assignments/report` | Named assignment batch progress report | Admin / TL |
| | `GET` | `/api/activity` | System-wide administrative audit trail | Super Admin |
| | `GET / POST / PATCH` | `/api/users` | Staff user management, pods, audit (`/[id]/audit`) & deactivation | Super Admin |
| | `GET / DELETE` | `/api/diagnostics` | SQLite WAL health, database storage metrics & error logs | Admin / TL |
| | `GET / POST` | `/api/admin/db` | Live SQLite DB Admin query & schema console | Super Admin |
| | `GET` | `/api/docs` | Interactive Scalar OpenAPI 3.1 API Reference UI | Public / Auth |
| | `GET` | `/api/openapi.json` | Machine-readable OpenAPI 3.1 specification | Public / Auth |

---

## ⌨️ Productivity Hotkeys

| Hotkey | Action |
|---|---|
| <kbd>Ctrl</kbd> + <kbd>K</kbd> / <kbd>⌘</kbd> + <kbd>K</kbd> | Open Global Command Center |
| <kbd>j</kbd> / <kbd>k</kbd> or <kbd>&darr;</kbd> / <kbd>&uarr;</kbd> | Navigate to next / previous student lead |
| <kbd>x</kbd> | Toggle checkbox selection on active row |
| <kbd>c</kbd> | Quick call active student lead |
| <kbd>w</kbd> | Open WhatsApp drawer for active student |
| <kbd>/</kbd> | Focus global search bar |
| <kbd>Esc</kbd> | Close drawer or modal dialog |

---

## 🛠️ Getting Started

### 1. Prerequisites
- **Node.js**: `18.18+` or `20.x` or `24.x`
- **npm** / **yarn** / **pnpm**

### 2. Clone and Install
```bash
git clone https://github.com/rdsdd2021/DreamDesk-CRM.git
cd "DreamDesk CRM"
npm install
```

### 3. Populate Seed Data
DreamDesk CRM includes a self-contained seeder script that provisions all staff accounts, campaigns, disposition codes, routing rules, WhatsApp templates, and realistic student leads:

```bash
# Safe seed (preserves existing data or creates initial records)
npm run seed

# Full reset & rebuild (drops and re-populates clean database)
npm run seed:reset
```

### 4. Run Development Server
```bash
npm run dev
```
Open [http://localhost:3000](http://localhost:3000) in your browser.

---

## 🐳 Production Deployment

### Option A: Docker & Docker Compose (Recommended)

DreamDesk CRM is fully containerized with a lightweight multi-stage Docker build and persistent storage volume:

```bash
# 1. Copy production environment template
cp .env.example .env

# 2. Build and launch container in background
docker compose up -d --build

# 3. (Optional) Run seed script inside the running container
docker compose exec crm npm run seed
```

Access the CRM at `http://<your-server-ip>:3000`. Database files will persist safely in `./data` on your host machine.

### Option B: PM2 / Direct Node.js Deployment

```bash
# 1. Set environment variables
export NODE_ENV=production
export PORT=3000
export DATABASE_DIR=/var/data/dreamdesk
export DATABASE_PATH=/var/data/dreamdesk/crm.db

# 2. Build Next.js application
npm run build

# 3. Seed database
npm run seed

# 4. Start with PM2
pm2 start npm --name "dreamdesk-crm" -- start
```

---

## ⚙️ Environment Variables

| Variable | Default | Description |
|---|---|---|
| `NODE_ENV` | `development` | Set to `production` in production environments |
| `PORT` | `3000` | Port on which the HTTP server listens |
| `DATABASE_DIR` | `./data` | Directory where SQLite `.db` and WAL files are stored |
| `DATABASE_PATH` | `./data/crm.db` | Absolute or relative path to the SQLite database |
| `SESSION_EXPIRY_DAYS` | `7` | Duration in days before staff sessions expire |

---

## 📁 Project Directory Structure

```
DreamDesk CRM/
├── CHANGELOG.md                 # Granular release history and architectural log
├── Dockerfile                   # Multi-stage production container configuration
├── docker-compose.yml           # Production Compose specification with volume mapping
├── package.json
├── README.md
├── mobile/                      # Hybrid Expo SDK 58 WebView Mobile App & Push Notifications
├── scripts/
│   └── seed.mjs                 # CLI seeder with realistic higher-ed cohorts
├── src/
│   ├── app/
│   │   ├── api/                 # 94 App Router REST Endpoints
│   │   │   ├── activity/        # System-wide audit log endpoints
│   │   │   ├── admin/db/        # Live SQLite DB Admin query & schema API
│   │   │   ├── ai/              # Global AI Copilot & Pre-Call Lead Assist
│   │   │   ├── analytics/       # Performance, IST Call Sync & Numbers Called reports
│   │   │   ├── api-keys/        # External API Key management (Bearer / X-API-Key)
│   │   │   ├── auth/            # Scrypt login, logout & session validation
│   │   │   ├── callsync/        # Linkmy CallSync sync, reconciliation, callers & settings
│   │   │   ├── campaigns/       # Campaign management
│   │   │   ├── daily-ops/       # Check-in, live team floor, daily targets & SOP playbooks
│   │   │   ├── dispositions/    # Dispositions, funnel categories, scoring & SOP rules
│   │   │   ├── docs/            # Scalar OpenAPI 3.1 Interactive API Reference UI
│   │   │   ├── jobs/            # Background job queue status & logs
│   │   │   ├── leads/           # Leads, Lead 360, bulk actions, streaming 60MB+ import & dedup
│   │   │   ├── notifications/   # Counselor in-app notification center
│   │   │   ├── openapi.json/    # Machine-readable OpenAPI 3.1 spec
│   │   │   ├── policies/        # 7-day counselor ownership protection
│   │   │   ├── schema/          # Dynamic Schema Studio definitions
│   │   │   ├── tasks/           # Priority follow-up & callback task engine
│   │   │   ├── users/           # Staff accounts, Team Lead pods & instant deactivation
│   │   │   ├── webhooks/        # Outbound webhooks & delivery logs
│   │   │   └── work-tasks/      # Operational tasks, proof/sign-off & overdue nudges
│   │   ├── login/               # Enterprise SaaS Login Screen
│   │   └── page.tsx             # High-Density Admissions Workspace
│   ├── components/
│   │   ├── crm/                 # Core CRM Modules
│   │   │   ├── AnalyticsWorkspace.tsx       # Calling Velocity & Admissions Dashboard
│   │   │   ├── BulkActionBar.tsx            # Floating multi-select operations dock
│   │   │   ├── BulkAssignModal.tsx          # Policy-aware lead reallocation modal
│   │   │   ├── BulkCampaignModal.tsx        # Campaign switcher with priority tasks
│   │   │   ├── BulkTagsModal.tsx            # Multi-tag batch editor
│   │   │   ├── EnhancedLeadDrawer.tsx       # Student deep-dive profile & call drawer
│   │   │   ├── FocusModeWorkspace.tsx       # Distraction-free telecaller dialing cockpit
│   │   │   ├── LeadsTable.tsx               # High-density keyboard-navigable table
│   │   │   ├── LeadTimeline.tsx             # Executive Journey & Multi-Density log
│   │   │   ├── NotificationBell.tsx         # Real-time alert bell & task counter
│   │   │   ├── PipelineKanbanView.tsx       # Admissions pipeline board
│   │   │   ├── PlaybookOutcomeModal.tsx     # Single-column friction-free outcome popup
│   │   │   ├── PlaybookStudioWorkspace.tsx  # Visual Admissions Playbook & Smart Recipes
│   │   │   ├── PoliciesWorkspace.tsx        # Governance & 7-day lock manager
│   │   │   ├── TasksWorkspace.tsx           # Priority tasks & callback center
│   │   │   └── ...
│   │   └── ui/                  # Radix UI / Base UI accessible primitives
│   └── lib/
│       ├── auth/                # Session encryption & scrypt authentication
│       ├── db/                  # SQLite WAL connection, migrations & indexes
│       └── services/            # Decoupled domain service layer
│           ├── authService.ts       # User & session security operations
│           ├── dailyOpsService.ts   # Check-in, EOD, targets, team floor & SOP playbooks
│           ├── jobsService.ts       # Non-blocking server background jobs & logs
│           ├── leadsService.ts      # Lead querying, filtering, batches & mutations
│           ├── policyService.ts     # 7-day call lock & ownership governance
│           ├── tasksService.ts      # Prioritized callback task creation & notifications
│           └── workTasksService.ts  # Operational tasks, proof/sign-off & nudges
```

---

## 📋 Detailed Changelog & Release Notes

For an in-depth, granular log of all schema additions, API expansions, and UI redesigns across every release, refer to:
👉 **[CHANGELOG.md](./CHANGELOG.md)**

### Release Highlights
- **v2.1.0 (2026-12-14)**: Workspace Domain & Terminology (Phase 1 Industry Packs + `is_won`, `WorkspaceSettingsModal.tsx`, `/api/workspace/config`); Analytics Funnel Movement & Caller Audit Matrix + `AnalyticsDrilldownDrawer.tsx` (`/api/analytics/drilldown`) + `<InfoTip />` formula tooltips; Unified Activity Timeline with CallSync recording playback & full call states; Auto-relink unmatched calls on sync/import; Leads Table quick Log Call Outcome modal & centered checkbox column.
- **v2.0.0 (2026-12-13)**: Linkmy CallSync Integration, Auto-RNR State Machine & Reconciliation UI; Unified IST Call Sync Analytics, Numbers Called Drill-Down & `numbers_csv` Export; Customizable Visual Sales Funnel (`disposition_categories`); Hybrid Lead Scoring Engine (`leads.priority_score`, custom `ScoringRule`s, campaign overrides, live preview); Evolution API v2.3.7 + 5-Step Meta WABA Wizard; Gemini AI Copilot & Pre-Call Briefs; OpenAPI 3.1 (`/api/docs`, `/api/openapi.json`), External API Keys, Lead 360 & Outbound Webhooks; App-Wide Compact 13-Workspace UX Redesign, UI-Skills Polish (self-hosted `Lexend` + `Source_Sans_3`, nested radii, GPU motion, WCAG a11y) & `leads_fts` Self-Heal.
- **v1.5.0 (2026-11-28)**: Kapso Cloud API WhatsApp Inbox, Meta Template Studio with drag-and-drop CRM placeholders, 24h Customer Service Window Guard, E.164 Phone Normalization, 3-Mode Multi-Contact Deduplication, 2-Layer Lead Timeline Compaction, Broadcasts with Android notification-bar actions, and Hybrid Expo Mobile App.
- **v1.3.9–v1.4.4 (2026-11-27)**: Mandatory Morning Check-In Gate, Live Presence Dropdown, Disposition → SOP Automation Rules (`disposition_sop_rules`), Full DB Phone Search, User Management Suite (`permissions_override`, Force Logout All Devices), and Background Job Crash Recovery + Cancel.
- **v1.3.6 (2026-11-27)**: Team Lead Pod Hierarchy (`users.team_lead_id`), Live Team Floor & Daily Targets (`TeamFloorPanel.tsx`), Morning Check-In & Auto-Computed EOD (`DailyCheckinBanner.tsx`), SOP Playbooks (`SopPlaybookModal.tsx`), Proof/Sign-Off/Overdue Nudges (`WorkTasksBoard.tsx`), and strict caller task-creation guardrails.
- **v1.3.5 (2026-11-27)**: Streaming 60MB+ CSV Uploads (`FormData` + 500-row server chunking) and Persistent Background Job Task Log Console (`BackgroundJobsTracker.tsx`, `JobsService`).
- **v1.3.0–v1.3.3 (2026-11-26)**: Named Assignment Batches & Caller Reports, Reassigned Lead Handoff Banner, Non-Blocking Background Jobs Engine, Thumb-Friendly Call/WhatsApp Actions Beside Student Name, Zero-Diary Multi-Contact (`alternate_contacts`), and Mobile Swipe Lead Navigation.
- **v2.13.0 (2026-10-28)**: Low-End Android Optimization, OOM Crash Elimination (15 leads/page on mobile), Full-Width Word-Wrapped School Cards, Zero-Blur GPU De-Throttling, and Lazy-Mounted Drawer Tabs.
- **v2.12.1 (2026-10-28)**: Mobile Lead Details Drawer Layout Refactoring: 3-Tier Flexbox with Pinned Header, Independently Scrollable Body, and Docked Bottom Action Bar.
- **v2.12.0 (2026-10-28)**: In-App WhatsApp Template Editor & Token Builder, Removal of Legacy Demo Auto-Tagging & Modulo Mutations on Imported Leads.
- **v2.11.0 (2026-10-27)**: Production Readiness, Modernized Enterprise Login Page, Complete Dummy Data & Mock Account Purge, Autoincrement Reset to #1, Database VACUUM (248KB), and Removal of Developer Backdoors.
- **v2.10.0 (2026-10-27)**: Enterprise Student Contact Security, Phone Masking (`+91 ••••• ••421`), On-Demand Click-to-Dial Intent (`/api/leads/[id]/call-intent`), Server-Assisted WhatsApp Launch, and Audited Supervisor Reveal.
- **v2.9.0 (2026-10-27)**: Resilient Batch Lead Allocation Cockpit with Real Progress, Speed & Dynamic ETA, SQLite Concurrency Hardening (15s busy timeout + `withDbRetry`), Micro-Chunking, Isolated Workspace Error Boundaries, and System Diagnostics Drawer.
- **v2.8.0 (2026-10-16)**: Admissions Playbook & Smart Outcomes Studio with 4 Human Reaction Trays and Single-Column Recipe Modal (`PlaybookStudioWorkspace.tsx`, `PlaybookOutcomeModal.tsx`).
- **v2.7.0 (2026-10-15)**: Real-Time Dashboard Call Reporting, Daily Calling & Outreach Velocity Trend, and "Uncalled Today" Queue (`AnalyticsWorkspace.tsx`).
- **v2.6.0 (2026-10-14)**: Telecaller Focus Mode Cockpit, Dynamic SQLite Dispositions, and Composite Lead Ranking Engine (`FocusModeWorkspace.tsx`).
- **v2.5.0 (2026-10-08)**: Enterprise Security Hardening, Zero-Data-Loss Deduplication & Hotkey Synchronization.
- **v2.4.0 (2026-10-08)**: Redesigned Lead History into Smart Executive Journey & Multi-Density Timeline (`LeadTimeline.tsx`).
- **v2.3.0 (2026-10-07)**: Bulk Action Task Engine & Priority Notification System (`tasksService.ts`, `NotificationBell.tsx`, `BulkCampaignModal.tsx`).
- **v2.2.0 (2026-10-06)**: 7-Day Counselor Ownership Policy Protection & Anti-Poaching Governance (`policyService.ts`, `PoliciesWorkspace.tsx`).
- **v2.1.0 (2026-10-05)**: Comprehensive Audit Trail & Activity Logging Engine across all endpoints.
- **v2.0.0 (2026-10-01)**: Next.js 16 + Embedded SQLite WAL Platform Foundation with 500k+ lead capability.

---

## 📄 License
Private & Proprietary — Built for DreamDesk Education Solutions.
