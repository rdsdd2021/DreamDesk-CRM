# 🔐 RBAC, Security, Geolocation & User Management Guide

This guide covers the **Role-Based Access Control (RBAC)**, **Session Security**, **Instant User Deactivation Protocol**, and **Login Geolocation Auditing** in DreamDesk CRM.

---

## 1. Feature Overview & Institutional Governance

Educational institutions manage sensitive student records, parent financial information, and entrance exam percentiles. DreamDesk CRM enforces strict institutional data isolation:
- **Zero Cross-Counselor Data Leakage**: Counselors only see and interact with student leads assigned directly to them.
- **Instant Deactivation**: Departing or compromised staff accounts can be locked out in 1 click, instantly terminating all active browser sessions.
- **Tamper-Evident Audit Trails**: Every login records IP addresses, approximate geographic location, and ISP details.
- **Cryptographic Security**: Passwords use Scrypt key derivation with cryptographically random 16-byte salts.

```mermaid
graph TD
    Client[Browser / Staff Login] --> Scrypt[Scrypt Password Hash + Salt Verification]
    Scrypt --> GeoIP[Login Geolocation & IP Extraction]
    GeoIP --> SessGen[Create Secure SQLite Session]
    SessGen --> Cookie[Set dreamdesk_session HTTP Cookie]
    
    Cookie --> Guard{AuthService.requireAuth Middleware}
    
    Guard -->|Super Admin| FullAccess[Full Access: Users, Deletions, Schema, Policies]
    Guard -->|Team Lead| TLWorkspace[Institutional View: Auto-Distribute, Overrides, Analytics]
    Guard -->|Counselor / Telecaller| PrivateScope[Strict Private Scope: Assigned Leads Only]

    AdminDeact[Admin Deactivates User] --> Flush[DELETE FROM sessions WHERE user_id = ?]
    Flush --> KickedOut[Heartbeat Detects 401: Redirect to Login Screen Instantly]
```

---

## 2. Production Initial Account & Staff Provisioning

The production environment initializes with a single master Super Admin account:
- **Email**: `admin@dreamdesk.in`
- **Default Password**: `password123`
- **Role**: `admin` (Full institutional governance)

### Provisioning New Staff Accounts
All subsequent staff members (Counselors, Telecallers, and Team Leads) are created directly by the Super Admin in the **Team Management** workspace:
1. **Name & Email**: Standard institutional identifiers.
2. **Initial Password**: Admins can specify a custom initial password (min 6 characters) or leave it blank to automatically default to `password123`.
3. **Password Security**: Every password is cryptographically salted with a 16-byte random salt and hashed using Scrypt before persisting to SQLite.

### On-Demand Password Resets
Super Admins can reset credentials for any staff member at any time:
1. Open **Team Management** and click the **"Password"** key icon on the staff card.
2. Enter a new password or click **"Generate Quick Password"** (e.g. `Desk@8291`).
3. Click the copy button to copy credentials to the clipboard.
4. Saving the new password terminates all existing sessions for that user, ensuring immediate revocation across all devices.

---

## 3. 5-Tier Role Hierarchy & Permissions Matrix

*Defined in*: [`src/lib/services/authService.ts`](file:///C:/Users/Ramanuj%20Dey%20Sarkar/Desktop/New%20folder%20%282%29/DreamDesk%20CRM/src/lib/services/authService.ts#L20)

| Permission | Super Admin | Team Lead | Senior Counselor | Counselor | Telecaller |
|---|:---:|:---:|:---:|:---:|:---:|
| **View Institutional Leads (500k+)** | ✅ Yes | ✅ Yes | ❌ Private Only | ❌ Private Only | ❌ Private Only |
| **Export Lead Reports to CSV** | ✅ Yes | ✅ Yes | ❌ Blocked | ❌ Blocked | ❌ Blocked |
| **Delete Leads (Bulk / Single)** | ✅ **Yes** | ❌ Blocked | ❌ Blocked | ❌ Blocked | ❌ Blocked |
| **Manage Custom Schema (Studio)** | ✅ **Yes** | ❌ Blocked | ❌ Blocked | ❌ Blocked | ❌ Blocked |
| **Manage Marketing Campaigns** | ✅ Yes | ✅ Yes | ❌ Blocked | ❌ Blocked | ❌ Blocked |
| **Configure Call Dispositions** | ✅ Yes | ✅ Yes | ❌ Blocked | ❌ Blocked | ❌ Blocked |
| **Staff Management (Add / Deactivate)**| ✅ **Yes** | ❌ Blocked | ❌ Blocked | ❌ Blocked | ❌ Blocked |
| **Data Import (CSV / Excel)** | ✅ Yes | ✅ Yes | ❌ Blocked | ❌ Blocked | ❌ Blocked |
| **Lead Allocation & Auto-Distribute** | ✅ Yes | ✅ Yes | ❌ Blocked | ❌ Blocked | ❌ Blocked |
| **Override 7-Day Policy Lock** | ✅ **Yes** | ✅ **Yes** | ❌ Blocked | ❌ Blocked | ❌ Blocked |
| **System-Wide Activity & Audit Logs** | ✅ **Yes** | ❌ Blocked | ❌ Blocked | ❌ Blocked | ❌ Blocked |

---

## 3. Strict Private Leads Scoping & IDOR Prevention

### How Scoping is Enforced:
When a counselor or telecaller queries leads ([`GET /api/leads`](file:///C:/Users/Ramanuj%20Dey%20Sarkar/Desktop/New%20folder%20%282%29/DreamDesk%20CRM/src/app/api/leads/route.ts)):
1. `AuthService.requireAuth` verifies the session and inspects `session.permissions.canViewAllLeads`.
2. If `canViewAllLeads` is `false`, the query compiler strictly forces:
   ```typescript
   finalAssignedTo = [session.user.id];
   ```
3. Even if the counselor modifies the URL query parameter (`?assigned_to=usr_other`), the backend server overwrites it with their own user ID.
4. **Endpoint IDOR Guard**: All individual mutation endpoints (`/api/leads/[id]/activities`, `/api/leads/[id]/disposition`, `/api/tasks/[id]`) verify that the student belongs to the authenticated user before executing updates.

---

## 4. Instant User Deactivation & Real-Time Session Purging

*Implementation*: [`AuthService.deactivateUser`](file:///C:/Users/Ramanuj%20Dey%20Sarkar/Desktop/New%20folder%20%282%29/DreamDesk%20CRM/src/lib/services/authService.ts#L312) | API: `PATCH /api/users`

### What Happens When an Account is Deactivated:
1. **Status Update**: Marks `users.status = 'inactive'`, records `deactivated_at = CURRENT_TIMESTAMP`, and captures the administrator's identity.
2. **Instant Session Purge**: Executes:
   ```sql
   DELETE FROM sessions WHERE user_id = ?
   ```
   Instantly destroying every active session record across desktop, laptop, and mobile devices.
3. **Real-Time Client Lockout**: The client-side heartbeat detects the resulting `401 Unauthorized` response within seconds and immediately redirects the user to the login screen.
4. **Self-Protection Safeguard**: Administrators cannot deactivate their own account or the primary Super Admin (`usr_admin`).

---

## 5. Login Geolocation & IP Audit Logging

On every staff authentication:
- Captures client IP address (`x-forwarded-for` or socket remote address).
- Resolves approximate city, region, and ISP.
- Updates `users.last_login_at`, `users.last_login_ip`, and `users.last_login_location`.
- Writes a permanent audit record into `activity_logs`:
  `Vikram Malhotra logged in from New Delhi, India (103.21.124.5)`.

---

## 6. 🏫 Real-World Use Case Scenarios

### Scenario A: Terminating Departing Counselor with Zero Data Leakage
- **Context**: A counselor resigns to join a competitor institution. The university must ensure they cannot download or access student phone numbers from home.
- **Workflow**:
  1. Super Admin opens **Team Management**.
  2. Locates counselor account and toggles status to **Inactive**.
  3. The system immediately purges 3 active sessions across the counselor's devices.
  4. The counselor's open browser window immediately kicks them to the login screen.
- **Result**: Immediate zero-trust data protection with full compliance logging.

### Scenario B: Security Review of Remote Login
- **Context**: An administrator notices unusual nighttime activity.
- **Workflow**:
  1. Super Admin opens the **Activity Logs** tab.
  2. Filters by `Action = 'USER_LOGIN'`.
  3. Inspects login locations and timestamps for all staff members.
- **Result**: Complete data provenance and security auditing.

---

## 7. ⚙️ Database Schema Reference

### `users` Table
```sql
CREATE TABLE users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT UNIQUE NOT NULL,
  role TEXT NOT NULL DEFAULT 'counselor',
  status TEXT NOT NULL DEFAULT 'active',      -- 'active', 'inactive'
  avatar_color TEXT DEFAULT '#3b82f6',
  password_hash TEXT,
  salt TEXT,
  last_login_at DATETIME,
  last_login_ip TEXT,
  last_login_location TEXT,
  deactivated_at DATETIME,
  deactivated_by TEXT,
  team_lead_id TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);
```

---

## Team Lead Pod Hierarchy, User Management Suite & External API Keys (`v1.3.6`–`v2.0.0`)

- **Specific Team Lead Assignment (`users.team_lead_id`)**: Assign callers to any specific Team Lead, Senior Counselor, or Admin by name in `TeamWorkspace.tsx`. Team Leads automatically view their own pod on the Live Team Floor and receive task sign-off requests for their callers (with Admin fallback).
- **User Management Suite (`UserManageModal.tsx`, `GET /api/users/[id]/audit`)**:
  - Edit profile (`name`, `email`, `role`, `team_lead_id`, `max_leads_cap`).
  - Configure per-user `permissions_override` on top of role defaults.
  - Inspect active device sessions (IP, location, user agent), check-in history, and security audit logs with **Force Logout All Devices**.
  - Deactivate or permanently delete users with lead handoff choices (**Move to Unassigned**, **Reassign**, or **Leave as-is**).
- **External API Keys (`GET / POST / DELETE /api/api-keys`, `ApiKeysDialog.tsx`)**: Super Admins can issue and revoke `dd_live_*` API keys (inheriting a target CRM user's role/permissions) for `Authorization: Bearer` or `X-API-Key` integrations.
- **View & Search Access Enforcement**: `CommandCenter.tsx` and `src/app/page.tsx` enforce `canAccessView` and role-filtered search results so callers cannot jump to restricted admin views or unowned leads.
- **Caller Task Guardrails**: Callers cannot create, deploy SOP playbooks, or archive/delete work tasks in `WorkTasksBoard.tsx` — only Admins and Team Leads control task creation and playbook deployment.
- **Admin-Only Workspace Config (`PATCH /api/workspace/config`)**: Only `admin` users can update workspace terminology (`WorkspaceConfig`) or apply industry starter packs (`403` otherwise).
- **Supervisor Unmatched-Call Inspection (`GET /api/callsync/unmatched?scope=mine_24h`)**: Admins, Team Leads, and users with `canViewAllLeads` can pass `?userId=<id>` to inspect another counselor's last 24h unmatched CallSync calls; other roles are locked to `session.user.id`.
- **Team KPIs & RBAC `<InfoTip />` Tooltips (`TeamWorkspace.tsx`)**: Interactive tooltips explain **Active Counselors**, **Assigned Leads**, **Unassigned Pool**, **Average Workload**, **Role & Reporting**, **Lead Capacity**, **Last Activity**, and **Active Leads Capacity**.

### `sessions` Table
```sql
CREATE TABLE sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  ip_address TEXT,
  location TEXT,
  user_agent TEXT,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  expires_at DATETIME NOT NULL
);
```
