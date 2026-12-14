# 📊 Executive Analytics Dashboard & Reporting Guide

This guide covers the **Multi-Dimensional Analytics Dashboard & Reporting Suite** in DreamDesk CRM, designed to provide institutional leadership with real-time visibility into admissions velocity, counselor productivity, and campaign conversion rates.

---

## 1. Feature Overview & Architecture

Higher-education marketing and admissions involve multi-channel campaigns (Google Ads, Facebook, school expos, alumni referrals). Leadership must know:
- Which marketing channels produce paying enrollments vs dead inquiries?
- Which counselors maintain the highest consultation velocity and conversion ratios?
- Where are students dropping out in the admissions funnel?

DreamDesk CRM features an **Executive Analytics Dashboard** powered by sub-30ms aggregation queries across 500,000+ student records:

```mermaid
graph TD
    DB[(SQLite 3 Database: 500k+ Records)] --> AggEngine[Dynamic Analytics Aggregation Engine]
    
    Filters[Multi-Dimensional Filter Bar: Date Presets, Counselors, Campaigns, Streams] --> AggEngine

    AggEngine --> KPI[1. Executive KPI Summary Cards: Total Inflow, Conversion Rate, Enrolled, Revenue]
    AggEngine --> Funnel[2. Visual Admissions Pipeline Funnel: New -> Contacted -> Interested -> Admitted]
    AggEngine --> Velocity[3. Counselor Workload & Velocity Leaderboard]
    AggEngine --> Channel[4. Marketing Campaign ROI & Attribution Chart]
    AggEngine --> Demographics[5. Academic Streams & Board Breakdown]

    AggEngine --> CSV[1-Click Filtered CSV Export: Immediate Management Reports]
```

---

## 2. Multi-Dimensional Filter Controls

The dashboard features multi-dimensional filtering, allowing management to slice analytics datasets:

### A. Date Presets, Custom Date Ranges & Outcome Filters
- 📅 **Presets**: `All`, `Today`, `Yesterday`, `Last 7D`, `Last 30D`, `This Month`, `Last Month`, and **Custom** (date + time range picker).
- 🎯 **Call Outcome (`disposition_id`) Filter**: Supported in `/api/analytics/report` and `/api/analytics/drilldown` alongside counselor, campaign, stage, stream, and minimum score filters.

### B. Counselor Workload Scope
- Filter by individual counselors or compare team cohorts against each other.

### C. Campaign Attribution
- Filter by specific marketing initiatives (e.g. *Delhi Fair 2026*, *Google Search STEM*, *Direct Walk-ins*).

### D. Academic Stream & Board Filters
- Segment performance by academic board (CBSE, ICSE, State Board) and discipline (Engineering, Medical, Commerce, Arts).

---

## 3. Core Analytics Visualizations & 3-Tab Dashboard Layout

The Analytics Dashboard (`AnalyticsWorkspace.tsx` / `AnalyticsDashboard.tsx`) features an **Actionable Insights Strip** (severity-coded cards linking directly to drill-downs), `<InfoTip />` metric/formula tooltips across all tables and cards, **`AnalyticsDrilldownDrawer`** (`GET /api/analytics/drilldown` supporting 15 `AnalyticsDrilldownType` modes), and a **3-Tab Layout** (**Visual Presentation**, **Call Sync & Numbers**, and **Data Breakdowns**):

### 1. Executive KPI Metrics Cards & Unified CallSync Metrics (`IST +05:30`)
- **Unified CallSync & CRM Tallying (`callsync_logs`, `src/lib/utils/callAnalytics.ts`)**: Joins `callsync_caller_map` via `COALESCE(cs.user_id, ccm.user_id)` so synced calls always resolve to their mapped CRM user, using consistent **IST (`+05:30`)** day boundaries and **`is_won` parity** (`leads.status IN ('Admitted', 'Converted', 'Won') OR wdc.is_won = 1`).
- **Total Outreach**: Total calls and contact attempts logged within the selected period.
- **Connection Rate**: Percentage of dialed calls that connected (`>= 5s`) with leads.
- **Conversion Velocity**: Percentage of inquiries successfully converted to Won / Admitted status.
- **Active Pipeline**: Total leads currently in `Interested` or `Follow-up` stages.
- **Average Response Latency**: Time elapsed between lead generation and first logged call.

### 2. Daily Calling & Outreach Velocity Trend
*(Replaced the legacy static lead intake trend, as student cohorts are uploaded in bulk at the start of enrollment sessions).*
- **Hourly Call Velocity (Bar Chart)**:
  - Tracks call volume distribution across working hours (9:00 AM to 7:00 PM).
  - Highlights peak candidate connection windows (typically 11:30 AM–1:00 PM and 4:30 PM–6:30 PM).
- **Daily Outreach & Connect Trend (Area Chart)**:
  - Visualizes daily call throughput, connected conversations, and positive outcome progression across 7-day and 30-day windows.
- **Disposition Mix**: Real-time breakdown of Progressing vs Follow-up vs Unreachable vs Dropped outcomes.

### 3. Live-Filtered Visual Sales Funnel & Funnel Movement
- **Live-Filtered `VisualSalesFunnel.tsx`**: Renders `funnelCategories` (`is_funnel_stage = 1`) and `unloggedLeads` computed dynamically under active dashboard filters.
- **Funnel Movement (by Caller) & Top Stage Transitions**: Tracks `Moved Leads`, `Progressed`, `Won Moves`, `Lost Moves`, and `Disp. Updates` per caller alongside top `from → to` stage transitions.

### 3a. Dialling vs. Call Log Audit Matrix (by Caller)
14-metric per-caller reconciliation table (clicking any cell opens `AnalyticsDrilldownDrawer`):
- `Calls`, `Dialled`, `Connected >=5s`, `Unique Clients`, `Unique Conn.`, `Total Duration`, `Avg Ring`, `Missed In`, `Leads Dialled`, `Verified OK`, `Disp w/o Log`, `Log w/o Disp`, `Mismatch`, `Unmatched`.

### 3b. Leads Dialled by Disposition (with Callers)
Breaks down `Disposition`, `Callers`, `Leads Dialled`, `Total Dials`, `Connected (>=5s)`, `Talk Duration`, and `Won` (clickable rows opening `disposition_dialled` in `AnalyticsDrilldownDrawer`).

### 6. Numbers Called Drill-Down (`GET /api/analytics/report`)
Paginated per-phone-number call audit table supporting server-side search, sorting, and connection filtering:
- **Query Parameters**: `numbers_search`, `numbers_page`, `numbers_page_size`, `numbers_sort`, `numbers_direction` (`asc`/`desc`), `numbers_connected` (`all`/`connected`/`unconnected`).
- **Metrics per Number**: Total Calls, Dialled, Inbound, Missed, Connected, Short Drop, Unanswered, Total/Avg Duration (s), Total Ring (s), Last Call At/Type/Disposition.

### 4. Counselor Throughput & Velocity Leaderboard
Comparative staff performance table:
- Calls Logged per Day & Hour
- Average Call Duration
- Connection Rate (%)
- Progressing Outcomes Generated
- Overdue Callback Count

### 5. Marketing Campaign Conversion Chart
Bar and pie charts displaying:
- Inquiry Volume per Campaign
- Confirmed Enrollments per Campaign
- Cost per Enrolled Student (ROI)

---

## 4. Real-Time Data Reflection & The "Uncalled Today" Queue

### A. Real-Time SQLite Activity Synchronization
A core technical improvement in DreamDesk CRM is immediate, zero-lag query execution:
- Every call outcome logged by a telecaller or counselor in `EnhancedLeadDrawer` or `FocusModeWorkspace` is recorded in SQLite with an immediate transaction commit.
- Dashboard queries aggregate fresh `lead_activities` directly, ensuring analytics cards, velocity charts, and counselor leaderboards reflect calls the instant they happen.

### B. The "Uncalled Today" Dialing Queue
To ensure telecallers don't repeatedly dial the same candidate multiple times in a single day:
- A dedicated **"Uncalled Today"** queue tab is available in the main workspace and Speed Dialer.
- Evaluates `last_attempt_at` and logs from today's calendar date:
  - If a student received a call attempt today (whether connected, busy, or unanswered), they are immediately excluded from the uncalled queue.
  - Telecallers working through the queue are guaranteed fresh candidates who have not yet been contacted today.

---

## 5. 1-Click CSV Export & Numbers Called CSV (`export=numbers_csv`)

*Endpoint*: `GET /api/analytics/report`

At any time, leadership can download a customized admissions or call-audit report:
1. Apply desired filters (e.g., *Last 30 Days • Engineering • Campaign: Google Ads*).
2. Click **"Export CSV"** in the upper right corner (or pass `export=numbers_csv` to export the full **Numbers Called** drill-down dataset with up to 100,000 rows).
3. The server generates a clean, formatted CSV with all student details, call tallies, durations, and counselor attributions in under 1 second.

---

## 6. 🏫 Real-World Use Case Scenarios

### Scenario A: Weekly Executive Dean's Review
- **Context**: The Dean of Admissions meets with the Chancellor every Monday at 9:00 AM to review progress against enrollment targets.
- **Workflow**:
  1. Opens the **Analytics Dashboard**.
  2. Selects date preset: **Last 7 Days**.
  3. Reviews total inquiries (1,240) and confirmed admissions (84).
  4. Clicks **Export CSV** to generate the executive report for the Chancellor's binder.
- **Result**: Immediate data-backed strategic visibility without waiting for manual Excel preparation.

### Scenario B: Counselor Incentive & Bonus Calculations
- **Context**: End-of-month counselor commission distribution based on conversion rate and call volume.
- **Workflow**:
  1. Team Lead filters by date: **This Month**.
  2. Inspects the **Counselor Throughput Leaderboard**.
  3. Counselor Sneha Rao ranks #1 with 480 calls logged and a 22.4% conversion rate.
- **Result**: Transparent, tamper-evident performance ranking.

---

## 7. ⚙️ Technical Engine Reference

- **Aggregations**: Calculated directly inside optimized SQLite indexed queries with memory caching.
- **Response Latency**: <30ms query time across 500,000+ lead records.
- **Recharts Integration**: Responsive SVG/Canvas rendering with tooltips and smooth transitions.
