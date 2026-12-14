# 📞 Linkmy CallSync & Call Reconciliation Guide

This guide covers the **Linkmy CallSync Integration**, **30-Second Auto-Sync & 30-Day Chunked Backfill**, **Multi-Number Phone Matching & Cross-Caller Notifications**, **Call Verification (`MIN_CONNECTED_SEC = 5`)**, the **Auto-RNR State Machine**, **4-Tab Reconciliation Workspace**, and all `/api/callsync/*` endpoints in DreamDesk CRM.

---

## 1. Feature Overview

Telecallers often dial students from mobile SIMs using the Linkmy companion app. Without automated call ingestion, CRMs suffer from unlogged calls, false "Connected" outcomes on 0-second missed rings, and manual reconciliation gaps. DreamDesk CRM's **CallSync** engine bridges mobile telephony with lead timelines and disposition verification:

```mermaid
flowchart TD
    Linkmy["Linkmy Cloud API<br/>(company_report.php)"] -->|30s Auto-Sync / Manual Backfill| Engine["CallSyncService.syncNow"]
    Engine -->|SHA-256 call_hash Dedup| Logs[("callsync_logs")]
    Engine -->|Build Phone Index| Match{"Phone Match?"}

    Match -->|No Match| Unmatched["Unmatched Calls Queue<br/>(Link to Lead or Create Lead)"]
    Match -->|Matched Lead| Timeline["Insert 'call' Activity +<br/>Dispatch 'call.synced' Webhook"]

    Timeline --> CrossCheck{"Caller != Lead Owner?"}
    CrossCheck -->|Yes| Notify["Notify Owner, Caller & Supervisors<br/>(In-App + SSE + Web Push)"]
    CrossCheck -->|No| Reconcile["Reconcile Pending Dispositions"]
    Notify --> Reconcile

    Reconcile --> AutoRNR["Auto-RNR State Machine<br/>(Burst Coalescing + Cooldown)"]
```

---

## 2. Configuration & Caller Mapping

*Technical Implementation*: [`CallSyncService`](file:///c:/Users/Ramanuj%20Dey%20Sarkar/Desktop/New%20folder%20(2)/DreamDesk%20CRM/src/lib/services/callSyncService.ts#L141) | UI Component: [`CallSyncPanel.tsx`](file:///c:/Users/Ramanuj%20Dey%20Sarkar/Desktop/New%20folder%20(2)/DreamDesk%20CRM/src/components/crm/CallSyncPanel.tsx)

### Connection Settings (`callsync_settings`)
- **API Endpoint**: Defaults to `https://linkmy.in/backend/company_report.php` (configurable).
- **Authentication**: Uses the `X-Company-Key` header (falls back to `process.env.LINKMY_COMPANY_KEY` if not saved in DB). Keys are masked in public responses (`xxxx••••••••yyyy`).
- **Auto-Sync Interval**: Configurable via `sync_interval_seconds` (clamped between `15` and `3600` seconds; default `30` seconds).
- **Background Poller**: [`CallSyncService.ensureAutoSyncStarted`](file:///c:/Users/Ramanuj%20Dey%20Sarkar/Desktop/New%20folder%20(2)/DreamDesk%20CRM/src/lib/services/callSyncService.ts#L1954-L1968) registers a singleton `setInterval` (`__dreamdeskCallSyncTimer`) every `30_000` ms, syncing today's IST date whenever `is_enabled = 1` and `sync_interval_seconds` has elapsed.

### Caller-to-User Mapping (`callsync_caller_map`)
- **Test & Discovery**: `PUT /api/callsync/settings` calls [`CallSyncService.testAndListCallers`](file:///c:/Users/Ramanuj%20Dey%20Sarkar/Desktop/New%20folder%20(2)/DreamDesk%20CRM/src/lib/services/callSyncService.ts#L239-L293) for today's IST date, returning Linkmy callers (`caller_id`, `name`, `employee_id`, `is_online`, `last_sync_ist`).
- **Auto-Match by Name**: Unmapped Linkmy callers whose `name` matches a CRM user's `name` (case-insensitive) are automatically mapped in `callsync_caller_map`.
- **Manual Override & Log Backfill**: Admins can explicitly map or unmap any `caller_id` to a CRM `user_id` via `POST /api/callsync/callers` (`CallSyncService.saveCallerMappings`), which also backfills `callsync_logs.user_id` for all historical rows matching `caller_id`.

---

## 3. Sync Pipeline, Deduplication & 30-Day Chunked Backfill

*Technical Implementation*: [`CallSyncService.syncNow`](file:///c:/Users/Ramanuj%20Dey%20Sarkar/Desktop/New%20folder%20(2)/DreamDesk%20CRM/src/lib/services/callSyncService.ts#L585-L808) | API: `POST /api/callsync/sync`

1. **IST-to-UTC Normalization**: Linkmy timestamps (`"YYYY-MM-DD HH:mm:ss"` or `"03 Dec 2026, 02:48 PM"` in IST) are converted to ISO-8601 UTC (`call_timestamp`) via [`parseIstToIso`](file:///c:/Users/Ramanuj%20Dey%20Sarkar/Desktop/New%20folder%20(2)/DreamDesk%20CRM/src/lib/services/callSyncService.ts#L66-L111).
2. **30-Day Chunked Backfill**: When `from` and `to` span more than 30 days, `syncNow` automatically splits the range into sequential 30-day windows (`29 * 86400 * 1000` ms increments) to prevent Linkmy API timeouts.
3. **SHA-256 Deduplication**: Every call is fingerprinted using:
   ```typescript
   sha256(`${callerId}|${phoneKey}|${callTimeIst}|${callType}|${durationSec}`)
   ```
   Stored in `callsync_logs.call_hash` (`UNIQUE`), ensuring idempotent re-syncs and safe historical backfills.
4. **Role-Scoped Manual Sync**: Telecallers triggering `POST /api/callsync/sync` are automatically scoped to `onlyUserId = session.user.id`; Admins and Team Leads can sync all callers or filter by `onlyUserId`.
5. **Automatic Unmatched Re-Linking (`relinkUnmatchedCalls`)**: Runs automatically at the end of `syncNow` and after lead ingestion (`importLeads`, `createManualLead`, `upsertLeadByPhone`) to link previously unmatched `callsync_logs` (`lead_id IS NULL`) to matching leads.
6. **Recording URL Resolution & Timeline Hygiene**: `CallSyncService.resolveRecordingUrl` resolves relative `play.php` recording URLs against `callsync_settings.api_url`, while `LeadsService.getLeadActivities` excludes legacy `Outbound Call Initiated%` dial-intent noise from the unified timeline.

---

## 4. Multi-Number Phone Matching & Cross-Caller Notifications

### Phone Index Construction
[`CallSyncService.buildLeadNumberIndex`](file:///c:/Users/Ramanuj%20Dey%20Sarkar/Desktop/New%20folder%20(2)/DreamDesk%20CRM/src/lib/services/callSyncService.ts#L314-L369) indexes every lead's phone numbers normalized via `normalizeAndValidatePhone` (falling back to the last 10 digits, minimum 7 digits):
- **Primary** (`leads.phone`)
- **WhatsApp** (`leads.whatsapp_phone`)
- **Alternate Contacts** (`leads.alternate_contacts` JSON array, preserving custom labels such as `Guardian`, `Father`, `Mother`)
- **Dynamic Attributes** (`leads.raw_attributes` keys matching `/phone|mobile|contact|whatsapp|tel|father|mother|guardian|cell|number/i`)

### Ownership-Aware Target Resolution
[`CallSyncService.resolveMatchingLeads`](file:///c:/Users/Ramanuj%20Dey%20Sarkar/Desktop/New%20folder%20(2)/DreamDesk%20CRM/src/lib/services/callSyncService.ts#L371-L396) deduplicates candidate leads by `leadId`:
1. If any matching lead is assigned to the calling user (`assigned_to === callerUserId`), all such assigned leads are returned.
2. Otherwise, it falls back to the single most recently updated matching lead (`ORDER BY updated_at DESC`).

### Cross-Caller Notifications (`notifyCrossCallerCall`)
When a matched lead is assigned to a *different* user (`leadRow.assigned_to !== params.userId`), [`CallSyncService.notifyCrossCallerCall`](file:///c:/Users/Ramanuj%20Dey%20Sarkar/Desktop/New%20folder%20(2)/DreamDesk%20CRM/src/lib/services/callSyncService.ts#L512-L583) logs the call on the lead's timeline without reassigning ownership and dispatches `cross_caller_call` alerts (DB `user_notifications`, SSE `SyncService.publish`, and Web Push `PushNotificationService.sendToUser`) to:
- **Lead Owner**: *"Colleague Call on Your Lead"*
- **Calling User**: *"Cross-Caller Logged"*
- **Active Supervisors** (`admin` and `team_lead`): *"Cross-Caller Activity"*

---

## 5. Call Verification Engine (`MIN_CONNECTED_SEC = 5`)

DreamDesk CRM verifies every telecaller `disposition` and `call_attempt` activity against `callsync_logs` using [`CallSyncService.reconcileDispositionsForLead`](file:///c:/Users/Ramanuj%20Dey%20Sarkar/Desktop/New%20folder%20(2)/DreamDesk%20CRM/src/lib/services/callSyncService.ts#L852-L986):

- **Constants**:
  - `MIN_CONNECTED_SEC = 5` seconds (imported from `@/lib/utils/callAnalytics`)
  - `MATCH_WINDOW_MS = 20 * 60 * 1000` (±20 minutes)
  - `SYNC_GRACE_MS = 15 * 60 * 1000` (15-minute grace period for Linkmy mobile sync delay)
- **Scoring-Based Matching**: Unclaimed calls within ±20 minutes are scored by time proximity (`-1 pt/min`), caller match (`+50 pts`), duration alignment (`+40 pts` for `>= 5s` on connected outcomes; `+35 pts` for `0s` on unreachable outcomes), and pre-disposition timing (`+15 pts` if call occurred before `dispMs + 2m`).
- **Verification Flags (`computeVerificationFlag`)**:
  - `mismatch_unanswered`: Connected disposition logged, but matched call has `duration_sec === 0`.
  - `mismatch_short_call`: Connected disposition logged, but matched call has `0 < duration_sec < 5`.
  - `mismatch_connected_rnr`: Unreachable (`RNR` / `call_attempt`) logged, but matched call has `duration_sec >= 5`.
  - `call_verified: false`: No CallSync log found within ±20 minutes after the 15-minute grace period.
  - `call_verified: "exempt"`: Explicitly confirmed as made from another phone/channel.
- **Provisional Upgrade**: If a disposition is provisionally linked to a `0–4s` call (`mismatch_unanswered` or `mismatch_short_call`) and an unlogged `>= 5s` call later arrives within `[dispMs - 5m, dispMs + 2m]`, it automatically upgrades `call_log_id` and clears `verification_flag`.

---

## 6. Auto-RNR State Machine & Inbound Cooldown Clearing

*Technical Implementation*: [`CallSyncService.autoProcessUnloggedCalls`](file:///c:/Users/Ramanuj%20Dey%20Sarkar/Desktop/New%20folder%20(2)/DreamDesk%20CRM/src/lib/services/callSyncService.ts#L1018-L1248)

```mermaid
stateDiagram-v2
    [*] --> CandidateScan: Sync completes (calls 15m..24h old)
    CandidateScan --> ClearCooldown: Inbound call >= 5s\n(clears cooldown_until)
    CandidateScan --> GuardCheck: Outgoing 0s call\n(not dismissed, no disposition in ±20m,\nno >0s call in ±20m)

    GuardCheck --> Skipped: Protected stage (Admitted, Interested,\nNot Interested, Lost, Unreachable)\nor future callback_at
    GuardCheck --> BurstCoalesce: Eligible Lead

    BurstCoalesce --> IncrementAttempt: Group 0s calls within 20m\ninto 1 chronological burst
    IncrementAttempt --> ActiveCooldown: attempt_count < max_attempts (default 3)\nApply cooldown_hours (default 3h)
    IncrementAttempt --> Exhausted: attempt_count >= max_attempts\nTransition status to 'Unreachable'
```

### Key Safeguards
- **Policy-Driven Limits**: Reads `max_attempts` (default `3`) and `cooldown_hours` (default `3`) from `crm_policies` (`id = 'dialer_retry_policy'`).
- **Protected Stages**: Never overwrites leads in `Admitted`, `Interested`, `Not Interested`, `Lost`, or `Unreachable`, nor leads with a future `callback_at`.
- **20-Minute Burst Coalescing**: Multiple rapid `0s` redials within 20 minutes are coalesced into a single `call_attempt` activity (`coalesced_call_ids`), preventing inflated `attempt_count`.
- **Inbound Answer Recovery**: Any synced inbound call with `duration_sec >= 5` in the last 24 hours automatically clears `leads.cooldown_until`.

---

## 7. The 4 Reconciliation Tabs & Resolution Actions

In [`CallSyncPanel.tsx`](file:///c:/Users/Ramanuj%20Dey%20Sarkar/Desktop/New%20folder%20(2)/DreamDesk%20CRM/src/components/crm/CallSyncPanel.tsx#L54), reconciliation items are surfaced across **4 tabs** backed by `GET /api/callsync/reconciliation`:

| Tab Key | Data Source (`getReconciliationSummary`) | Purpose & Available Actions |
|---|---|---|
| `unmatched` | `unmatchedCalls` (`lead_id IS NULL`) | Synced calls whose phone number matched no lead. Actions: **Link to Existing Lead** (adds to `alternate_contacts` & retroactively links all matching calls) or **Create New Lead** (`LD-xxxxxx`, `POST /api/callsync/unmatched`). |
| `unlogged` | `unloggedCalls` (excluding `0s` inbound/missed) | Matched calls with no `disposition` or `call_attempt` within ±20m. Actions: **Mark as RNR** (`mark_unlogged_rnr`) or **Dismiss** (`dismiss_unlogged_call` into `callsync_dismissed_calls`). |
| `unverified` | `unverifiedDispositions` + `mismatchedDispositions` | Dispositions with `call_verified = false` or `verification_flag` mismatch. Actions: **Confirm Other Phone** (`confirm_other_phone` -> `exempt`), **Convert to RNR** (`convert_to_rnr`, reverts stage & applies cooldown), or **Re-link Call** (`relink_call`). |
| `missed_inbound` | `missedInboundCalls` (`0s` inbound/missed) | Missed incoming calls from known leads requiring callback follow-up, with **Mark RNR** or **Dismiss** actions. |

---

## 8. API Reference (`/api/callsync/*`)

| Method & Endpoint | Auth / Role | Purpose & Key Payload / Response |
|---|---|---|
| `GET /api/callsync/settings` | `admin`, `team_lead` | Ensures background auto-sync timer is running; returns masked `settings`. |
| `POST /api/callsync/settings` | `admin` only | Updates `api_url`, `company_key`, `is_enabled`, `sync_interval_seconds`. |
| `PUT /api/callsync/settings` | `admin`, `team_lead` | Tests Linkmy connection for today (IST), auto-matches callers, returns `{ ok, companyName, callers, message }`. |
| `POST /api/callsync/callers` | `admin` only | Saves `mappings: [{ caller_id, caller_name, employee_id, user_id }]` to `callsync_caller_map`. |
| `POST /api/callsync/sync` | Any authenticated user | Triggers `CallSyncService.syncNow({ from, to, onlyUserId })`. Telecallers are locked to their own `user.id`. |
| `GET /api/callsync/unmatched` | Any authenticated user | Lists unmatched `callsync_logs` scoped by `canViewAllLeads`; `?scope=mine_24h` returns the caller's last 24h unmatched calls (`admin`/`team_lead`/`canViewAllLeads` may pass `&userId=` to inspect a specific counselor). |
| `POST /api/callsync/unmatched` | Any authenticated user | Links `callId` to `leadId` (with `label`) or creates a new lead when `action: "create_lead"`. |
| `GET /api/callsync/reconciliation` | Any authenticated user | Returns `{ unverifiedDispositions, mismatchedDispositions, unloggedCalls, missedInboundCalls, unmatchedCalls }`. |
| `POST /api/callsync/reconcile/resolve` | Any authenticated user (ownership-checked) | Executes `confirm_other_phone`, `convert_to_rnr`, `relink_call`, `mark_unlogged_rnr`, or `dismiss_unlogged_call`. |

---

## 9. ⚙️ Database Schema (`callsync_*` Tables)

Defined in [`database.ts`](file:///c:/Users/Ramanuj%20Dey%20Sarkar/Desktop/New%20folder%20(2)/DreamDesk%20CRM/src/lib/db/database.ts#L644-L712):

```sql
CREATE TABLE IF NOT EXISTS callsync_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  api_url TEXT NOT NULL DEFAULT 'https://linkmy.in/backend/company_report.php',
  company_key TEXT,
  is_enabled INTEGER NOT NULL DEFAULT 0,
  sync_interval_seconds INTEGER NOT NULL DEFAULT 30,
  last_synced_at DATETIME,
  last_sync_status TEXT,
  last_sync_count INTEGER NOT NULL DEFAULT 0,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS callsync_caller_map (
  caller_id INTEGER PRIMARY KEY,
  caller_name TEXT,
  employee_id TEXT,
  user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS callsync_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  call_hash TEXT NOT NULL UNIQUE,
  caller_id INTEGER NOT NULL,
  caller_name TEXT,
  user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  lead_id INTEGER REFERENCES leads(id) ON DELETE SET NULL,
  matched_label TEXT,
  contact_number TEXT NOT NULL,
  phone_digits TEXT NOT NULL,
  call_type TEXT NOT NULL,
  call_time_ist TEXT NOT NULL,
  call_timestamp DATETIME NOT NULL,
  duration_sec INTEGER NOT NULL DEFAULT 0,
  ring_sec INTEGER,
  note TEXT,
  attempt_summary TEXT,
  recording_url TEXT,
  remote_call_id INTEGER,
  contact_name TEXT,
  sim_label TEXT,
  attempts_after_missed INTEGER,
  never_attended INTEGER DEFAULT 0,
  callback_after_sec INTEGER,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS callsync_dismissed_calls (
  call_log_id INTEGER PRIMARY KEY,
  dismissed_by TEXT,
  dismissed_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
```

### 6 CallSync Call States & Synced Metadata Fields
- **6 Call States (`LeadTimeline.tsx`)**: `Outgoing` (`>=5s`), `Short Drop` (`1–4s`), `Not Picked` (`0s`), `Incoming`, `Missed`, and `Rejected`.
- **14 Synced Metadata Fields**: `call_log_id`, `call_type`, `duration_sec`, `ring_sec`, `contact_number`, `matched_label`, `caller_name`, `recording_url`, `note`, `attempt_summary`, `sim_label`, `contact_name`, `attempts_after_missed`, `never_attended`, `callback_after_sec`.
