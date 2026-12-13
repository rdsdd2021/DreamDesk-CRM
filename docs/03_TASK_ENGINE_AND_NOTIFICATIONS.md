# 🔔 Prioritized Bulk Task Engine & Notification Center Guide

This guide covers the **Actionable Bulk Task Engine** and **In-App Notification Center** in DreamDesk CRM, designed to bridge administrative batch operations directly to counselor call workflows with dynamic Service Level Agreements (SLAs).

---

## 1. Feature Overview & Architecture

When admissions leaders take bulk actions (reassigning cohorts, launching marketing campaigns, or tagging high-scoring students), telecallers and counselors need to know **who to call**, **why to call**, and **by when to call**.

DreamDesk CRM automatically generates prioritized CRM tasks and delivers real-time notifications directly into the caller's interface:

```mermaid
flowchart TD
    Admin[Admin / Team Leader] --> Action[Bulk Operation: Assign / Campaign / Tags]
    Action --> TaskToggle{"Schedule Follow-up Tasks Checked?"}
    
    TaskToggle -->|Yes| SLAConfig[Configure Priority & SLA: Urgent 4h / High 12h / Normal 24h / Low 48h]
    SLAConfig --> Engine[TasksService.createBulkTasksForLeads]
    
    Engine --> TaskRows[(crm_tasks: Lead ID + Due Date + Priority)]
    Engine --> NotifRows[(user_notifications: Real-time Alert)]
    Engine --> AuditRows[(lead_activities: Task Scheduled Entry)]
    
    NotifRows --> Bell[Notification Bell: Unread Badge & Sound]
    TaskRows --> Workspace[Tasks & Callbacks Command Center]
    
    Workspace --> Caller([Counselor / Telecaller])
    Caller --> Complete[1-Click Done: Idempotent Completion + Timeline Update]
```

---

## Daily Team Operations, SOP Playbooks & Team Lead Hierarchy (`v1.3.4`–`v1.3.6`)

- **Team Lead Pod Hierarchy (`users.team_lead_id`)**: Assign callers to a specific Team Lead in `TeamWorkspace.tsx`. Approvals, EOD visibility, and Team Floor views automatically scope to each Team Lead's pod (Admin retains full cross-team oversight).
- **Live Presence & Morning Check-In (`DailyCheckinBanner.tsx`, `MorningCheckinGate.tsx`)**: Top-bar `DropdownMenu` status pill (`Available`, `On Calls`, `Busy`, `Break`, `Wrap Up`), full-screen mandatory Morning Check-In gate for callers on login, and auto-computed End-of-Day (EOD) summaries.
- **Admin Check-In & Attendance Log (`TeamFloorPanel.tsx`)**: Dedicated table view in the **Team** tab showing exact check-in timestamps, live statuses, morning focus messages, and EOD status.
- **Daily Targets (`daily_targets`)**: Team-wide default quotas (`Calls`, `Connected`, `WhatsApp`, `Tasks Done`, `Conversions`) with optional per-caller overrides.
- **SOP Playbooks (`work_task_templates`, `SopPlaybookModal.tsx`)**: Reusable Morning/Midday/Evening SOP checklists deployable by Admins/Team Leads in 1 click. Callers cannot create, deploy, or delete work tasks.
- **Task Proof, Sign-Off & Overdue Nudges (`WorkTasksBoard.tsx`)**: Supports mandatory completion proof notes, Team Lead `Approve` / `Revise` review flow, and overdue `Nudge` escalations.

---

## Broadcasts, Dynamic Action Buttons & Mobile Push (`v1.5.0`)

- **Team Broadcasts (`BroadcastsService`, `BroadcastModal.tsx`, `/api/broadcasts`)**: Admins and Team Leads can dispatch high-priority announcements or directives to all staff, specific roles, or selected users with customizable **Action Buttons** (e.g., `Acknowledge`, `On It`, custom replies).
- **Read & Response Audit Log**: Tracks per-recipient delivery, read timestamps, and exact button responses in real time.
- **Android Push & System Notification-Bar Actions (`mobile/App.tsx`, `/api/mobile/push-token`, `/api/broadcasts/[id]/respond`)**: Hybrid Expo mobile app registers device Expo push tokens on login and surfaces interactive action buttons directly in the Android notification shade — tapping **Acknowledge** posts back to `/api/broadcasts/:id/respond` without even opening the app.

---

## 2. Dynamic Priority & SLA Tiers

When scheduling tasks from any bulk modal or manual entry, tasks feature automated SLA due dates:

| Priority | Visual Pill | Default SLA Window | Target Student Cohorts | Example Action |
|---|---|---|---|---|
| **Urgent** | 🔴 `URGENT` | **4 Hours** | Hot admissions inquiries, provisional admission offers, scholarship deadlines | Call within 4 hours before student selects another college |
| **High** | 🟠 `HIGH` | **12 Hours** | Campus visit requests, parent fee structure queries, entrance test qualifiers | Same-day outbound counseling follow-up |
| **Normal** | 🔵 `NORMAL` | **24 Hours** | Fresh website inquiries, general campaign lead intake, regional expo inquiries | Standard 24-hour admissions SLA |
| **Low** | ⚪ `LOW` | **48 Hours** | General informational brochures, newsletter subscribers, cold re-engagements | Follow up within 2 business days |

---

## 3. Bulk Actions That Trigger Task Generation

### A. Bulk Lead Allocation (`BulkAssignModal.tsx`)
- Whenever a manager assigns or auto-balances leads among counselors, checking *"Create Follow-up Task"* creates individual tasks for each recipient.
- Counselors immediately receive alerts showing how many fresh students were added to their queue with their SLA deadline.

### B. Bulk Campaign Switcher (`BulkCampaignModal.tsx`)
- Moving 500 students to a specialized campaign (e.g., *"Medical Scholarship Drive 2026"*).
- The modal allows managers to schedule campaign-specific tasks:
  - *Task Title*: `"Introduce 25% Merit Scholarship to NEET applicants"`
  - *Priority*: `High (12 Hours)`

### C. Bulk Tag Studio (`BulkTagsModal.tsx`)
- Tagging students with `"Hostel Required"` or `"Awaiting 12th Board Results"`.
- Schedules targeted follow-ups specifically addressing the tagged criterion.

---

## 4. In-App Notification Center (`NotificationBell.tsx`)

Located prominently in the top right navigation header:

1. **Live Counter Badge**: Displays the current count of unread notifications in real-time.
2. **Priority Indicator**: Dropdown list highlights notifications with colored priority markers (🔴 Urgent, 🟠 High, 🔵 Normal).
3. **1-Click Mark Read**:
   - Click an individual notification to mark it as read.
   - Click **"Mark all as read"** to clear the unread badge in one click.
4. **Direct Navigation**: Clicking any task notification immediately navigates to the **Tasks & Callbacks** workspace with the relevant lead in focus.

---

## 5. Tasks & Callbacks Workspace (`TasksWorkspace.tsx`)

A consolidated productivity dashboard merging general CRM tasks and scheduled phone callbacks:

### Key Workspace Controls:
- **Priority Filter Tabs**: Filter by `All`, `Urgent`, `High`, `Normal`, or `Low`.
- **Time Buckets**:
  - ⚠️ **Overdue**: Tasks past their SLA due date (highlighted in red).
  - 📅 **Due Today**: Tasks requiring action before end-of-day.
  - ⏩ **Upcoming**: Tasks scheduled for later in the week.
  - ✅ **Completed**: Historical archive of finished tasks.
- **1-Click "Done" Button**:
  - Optimistically updates the UI in under 10ms.
  - Automatically appends a `Task Completed` audit entry to the student's timeline.
  - Built-in **idempotency guard** prevents duplicate completion logs if clicked multiple times.

---

## 6. 🏫 Real-World Use Case Scenarios

### Scenario A: Scholarship Deadline Blitz (Urgent 4h SLA)
- **Context**: 85 students qualified for a 50% tuition waiver that expires at 5:00 PM today.
- **Execution**:
  1. Team Lead filters for `Exam Score >= 90%` and `Status = 'Interested'`.
  2. Selects all 85 leads and launches **Bulk Campaign Modal**.
  3. Re-attributes them to *"Merit Waiver 2026"*.
  4. Checks *"Create Follow-up Task"* with **Priority: Urgent (4h SLA)**.
  5. Title: `"Urgent: Explain 5:00 PM scholarship waiver deadline to parent"`.
- **Result**: All assigned counselors receive high-priority alerts with 4-hour countdowns on their screens.

### Scenario B: Scheduled Parent Callbacks
- **Context**: A counselor speaks with a student at 11:00 AM who says: *"My father is at work. Please call back at 7:30 PM."*
- **Execution**:
  1. Counselor selects disposition: `Callback Requested`.
  2. Sets callback timestamp for `Today, 7:30 PM`.
- **Result**: The callback appears in the counselor's **Due Today** queue. At 7:30 PM, the counselor clicks the direct phone link from the Tasks Workspace.

---

## 7. ⚙️ Technical Database Schema

### `crm_tasks` Table
```sql
CREATE TABLE crm_tasks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  lead_id INTEGER NOT NULL REFERENCES leads(id) ON DELETE CASCADE,
  assigned_to TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  description TEXT,
  priority TEXT NOT NULL DEFAULT 'normal',  -- 'urgent', 'high', 'normal', 'low'
  due_date DATETIME NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',    -- 'pending', 'completed'
  created_by TEXT DEFAULT 'Admin',
  source_action TEXT DEFAULT 'bulk_action', -- 'bulk_assign', 'bulk_campaign', 'bulk_tags', 'callback'
  completed_at DATETIME,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
```

### `user_notifications` Table
```sql
CREATE TABLE user_notifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  type TEXT NOT NULL DEFAULT 'task',        -- 'task', 'policy', 'lead_assignment', 'system'
  priority TEXT NOT NULL DEFAULT 'normal',
  metadata TEXT,                            -- JSON payload with lead_id, task_id
  is_read INTEGER DEFAULT 0,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
```

### `work_tasks` & `work_task_templates` Tables (`v1.3.6`–`v2.0.0`)
```sql
CREATE TABLE IF NOT EXISTS work_tasks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  description TEXT,
  task_type TEXT NOT NULL DEFAULT 'one_time', -- 'one_time' | 'recurring' | 'timed'
  recurrence_rule TEXT,                       -- 'daily' | 'weekdays' | 'weekly' | 'monthly' | NULL
  time_limit_minutes INTEGER,
  started_at DATETIME,
  due_at DATETIME,
  status TEXT NOT NULL DEFAULT 'todo',        -- 'todo' | 'in_progress' | 'done'
  progress_pct INTEGER NOT NULL DEFAULT 0,
  priority TEXT NOT NULL DEFAULT 'normal',    -- 'urgent' | 'high' | 'normal' | 'low'
  assigned_to TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_by TEXT NOT NULL,
  depends_on_task_id INTEGER REFERENCES work_tasks(id) ON DELETE SET NULL,
  last_completed_at DATETIME,
  is_archived INTEGER NOT NULL DEFAULT 0,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS work_task_templates (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  description TEXT,
  task_type TEXT NOT NULL DEFAULT 'one_time',
  recurrence_rule TEXT,
  time_limit_minutes INTEGER,
  priority TEXT NOT NULL DEFAULT 'normal',
  requires_proof INTEGER NOT NULL DEFAULT 0,
  requires_approval INTEGER NOT NULL DEFAULT 0,
  playbook_slot TEXT NOT NULL DEFAULT 'morning', -- 'morning' | 'midday' | 'evening' | 'custom'
  checklist_json TEXT NOT NULL DEFAULT '[]',
  is_active INTEGER NOT NULL DEFAULT 1,
  created_by TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
```

### `daily_targets` Table
```sql
CREATE TABLE IF NOT EXISTS daily_targets (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT, -- NULL = team-wide default, non-null = per-caller override
  calls_target INTEGER NOT NULL DEFAULT 50,
  connected_target INTEGER NOT NULL DEFAULT 15,
  whatsapp_target INTEGER NOT NULL DEFAULT 15,
  tasks_target INTEGER NOT NULL DEFAULT 5,
  conversions_target INTEGER NOT NULL DEFAULT 1,
  updated_by TEXT,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
```

### `broadcasts` & `broadcast_recipients` Tables
```sql
CREATE TABLE IF NOT EXISTS broadcasts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  priority TEXT NOT NULL DEFAULT 'normal',
  target_type TEXT NOT NULL DEFAULT 'all', -- 'all' | 'roles' | 'users'
  target_values TEXT NOT NULL DEFAULT '[]',
  action_buttons TEXT NOT NULL DEFAULT '[]',
  require_ack INTEGER NOT NULL DEFAULT 0,
  created_by TEXT NOT NULL,
  created_by_name TEXT NOT NULL,
  created_by_role TEXT NOT NULL,
  total_recipients INTEGER NOT NULL DEFAULT 0,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS broadcast_recipients (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  broadcast_id INTEGER NOT NULL REFERENCES broadcasts(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  notification_id INTEGER,
  delivered_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  read_at DATETIME,
  response_action_id TEXT,
  response_action_label TEXT,
  response_note TEXT,
  responded_at DATETIME,
  UNIQUE(broadcast_id, user_id)
);
```
