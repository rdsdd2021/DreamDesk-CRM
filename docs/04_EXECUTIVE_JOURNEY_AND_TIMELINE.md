# 📜 Smart Executive Journey & Multi-Density Lead Timeline Guide

This guide covers the redesigned **Smart Executive Journey & Multi-Density Lead Timeline** (`LeadTimeline.tsx`) in DreamDesk CRM, designed to eliminate vertical scrolling fatigue and provide counselors with an instant 3-second briefing before placing admissions consultation calls.

---

## 1. Feature Overview & Problem Solved

### The Problem with Traditional CRM Activity Feeds:
When a student has been in the admissions funnel for 3 months, their activity log can easily grow to 50+ entries (status changes, automated emails, tag edits, call attempts). In traditional CRMs:
- Activity feeds are giant 3,000px vertical card stacks.
- Telecallers spend 45 seconds scrolling through system noise trying to find the one important note left by the previous counselor.
- Phone calls are placed without knowing the student's true context.

### The DreamDesk CRM Solution:
DreamDesk CRM transforms student history into a **high-density executive briefing**:

```mermaid
graph TD
    subgraph 1. Executive Briefing Strip
        Card1[Intake & Pipeline Age]
        Card2[Call Engagement & Last Contact]
        Card3[Counselor Ownership & Policy Lock]
        Card4[Current Admissions Stage & Disposition]
    end

    subgraph 2. Pinned Latest Remark Banner
        Banner[Pinned: Latest Counselor Remark / Note at Top]
    end

    subgraph 3. Quick Note Composer
        Chips[One-Touch Preset Chips: Parent requested follow-up, Fee structure shared, etc.]
    end

    subgraph 4. High-Signal Filter & Search
        Filters[Filter Chips: All / Calls & Notes / Stages / System]
        Search[In-Timeline Instant Search Bar]
    end

    subgraph 5. Dual-Density Timeline Stream
        Compact[Compact Mode: 75% Space Reduction + Expandable Details]
        Detailed[Detailed Mode: Full Compliance Audit Cards]
    end

    Briefing --> Banner --> QuickNote --> Filters --> Stream
```

---

## 2. Component 1: Executive Journey Highlights Strip

At the top of the student's timeline, four high-density metric cards provide an instant 3-second overview:

| Card | Information Displayed | Operational Value |
|---|---|---|
| **Intake & Pipeline Age** | `X Days Active` (or `New Today`) + Origin Campaign (e.g. *Delhi Education Fair*) | Know if the student is a fresh lead or has been waiting for weeks |
| **Call Engagement** | Total Calls Logged + Time since last contact + Last Disposition Outcome | Know immediately if the student has never been called or was called yesterday |
| **Counselor Ownership** | Assigned Counselor Name + 🛡️ Policy Protection Status | Know who owns the student relationship and if ownership is locked |
| **Admissions Stage** | Current Status (e.g. *Interested*) + Sub-Disposition (*Campus Visit Booked*) | Instant context on where the student sits in the enrollment pipeline |

---

## 3. Component 2: Pinned Latest Remark Banner

The most critical piece of information before placing a call is: *“What did the student or parent say the last time we spoke?”*
- The timeline automatically extracts the most recent counselor consultation remark or call observation.
- Pins it in a prominent banner right below the executive strip.
- Telecallers can read the latest remark in 1 second before pressing the call button.

---

## 4. Component 3: Dual-Density Stream Modes

Counselors can toggle between two density views in the upper right corner:

### A. `Compact` Mode (Default — 2-Pass Call-Outcome-Stage Merging & 3-Tier Session Cards)
In `EnhancedLeadDrawer.tsx`, the Overview tab no longer renders a duplicate `Recent Activity` preview; all chronological history lives in **`Activity -> All`**, where `LeadsService.getLeadActivities` unifies `lead_activities`, `callsync_logs` (deduplicated by `call_log_id`), and `whatsapp_messages`, while excluding dial-intent noise (`title NOT LIKE 'Outbound Call Initiated%'`).

In `LeadTimeline.tsx` (`pairIntoSessions`), events are normalized to UTC (`toUtcMs`) and grouped in two merging passes plus a noise-collapsing pass:
- **Pass 1 — CallSync Call + Outcome + Side-Effects**: Every `call` event (from CallSync) pairs with its matching `disposition` or `call_attempt` outcome (by exact `call_log_id`, or within a ±2-hour fallback window) and claims any `stage_change` / `callback_scheduled` side-effects within ±30 seconds (`foldMs`).
- **Pass 2 — Standalone Outcome Folding**: Unpaired `disposition` / `call_attempt` outcomes claim their ±30s `stage_change` and `callback_scheduled` side-effects into unified session cards.
- **Pass 3 — Legacy Noise Cleanup (`isSystemNoise`)**: Consecutive `field_update`, `tag`, and legacy `Outbound Call Initiated...` events are collapsed into expandable system-noise stacks so high-signal consultations stay front and center.
- **6 Call-Type Visual States (`getCallTypeVisual`)**:
  - `Outgoing` (`durationSec >= 5`, emerald `PhoneOutgoing`)
  - `Short Drop` (`1 <= durationSec < 5`, amber `PhoneOutgoing`)
  - `Not Picked` (`durationSec === 0`, blue `PhoneOutgoing`)
  - `Incoming` (`incoming`/`inbound`, sky `PhoneIncoming`)
  - `Missed` (`miss`, rose `PhoneMissed`)
  - `Rejected` (`reject`, rose `PhoneMissed`)
- **3-Tier Session Card Layout**:
  1. **Tier 1 (Primary Call & Outcome Signal)**: Call-type pill, `Talk <dur>` / `No Answer` + `Ring <s>` badge, **`<matched_label> #`** badge (e.g. `Primary #`, `WhatsApp #`, `Alternate #`), disposition/value badge (`getActivityValueLabel`: `old → new` or event type badge), cross-caller attribution badge (`Called by ... · Assigned to ...`), **`Never Attended`** badge (`never_attended === 1`), and CallSync **`VerificationPill`**.
  2. **Tier 2 (Actors, Stage Transition, Callback, Metadata & Recording)**: Caller name, contact number + `contact_name`, **`sim_label`** chip, **`Callback in <dur>`** (`callback_after_sec`), **`<n>x retry`** (`attempts_after_missed`), separate outcome actor (if different), `old → new` stage transition pill, formatted callback badge, and inline **Play Recording** / **Hide Recording** `<audio>` player (resolved from `play.php` relative URLs via `CallSyncService.resolveRecordingUrl`).
  3. **Tier 3 (Outcome Notes & Remarks)**: Always-visible bordered remark block showing disposition notes and phone notes, plus expandable `attempt_summary` stats.
- **Contextual `<InfoTip />` Tooltips**: Interactive info tooltips explain **Priority Score** (formula + breakdown) and **7-Day Ownership Lock** / **Call Verification** in `EnhancedLeadDrawer.tsx`, as well as **Timeline Verification Pills** (`VerificationPill`) and **Matched Phone Number** (`Primary #`) in `LeadTimeline.tsx`.

### B. `Detailed` Mode
- Full card layout displaying complete remarks, old-to-new transition pills, and ISO timestamps permanently expanded.
- Ideal for administrative compliance audits and deep counseling reviews.

---

## 5. Component 4: Smart Chronological Date Bucketing

Historical events are automatically organized into sticky date dividers:
- 📌 **Today**
- 📌 **Yesterday**
- 📌 **Day of Week** (e.g. *Monday, Oct 6*)
- 📌 **Earlier History** (grouped by month and year)

Eliminates date confusion and highlights the recency of student interactions.

---

## 6. Component 5: High-Signal Filtering & In-Timeline Search

Counselors can cut through system noise using one-click filter chips:

| Filter Chip | What It Shows |
|---|---|
| **`All`** | Complete, unabridged chronological audit log. |
| **`📞 Calls & Notes`** | **High-signal view**: Displays exclusively phone calls, counseling remarks, and WhatsApp conversations. Skips automated system tags and background edits. |
| **`🔄 Stages`** | Pipeline stage shifts and counselor assignment transfers. |
| **`⚙️ System`** | Bulk campaign switches, tag additions, schema field updates, and imports. |

- **In-Timeline Search Bar**: Real-time filtering across titles, counselor remarks, staff names, old/new values, and tags with instantaneous highlighting.

---

## 7. Component 6: Quick Note Composer with One-Touch Preset Chips

Located right above the timeline, counselors can log consultation notes in seconds:

### One-Touch Template Chips:
Clicking any chip automatically inserts standardized notes into the text area:
- `+ Parent requested follow-up call`
- `+ Fee structure shared with student`
- `+ Awaiting document submission`
- `+ Call unanswered / phone switched off`
- `+ Interested in physical campus visit`
- `+ Confirmed application admission intent`

Counselors can add specific notes (e.g., *"Father requested 10% sibling discount"*) and click **"Post Note"** to commit to the timeline immediately.

---

## 8. 🏫 Real-World Use Case Scenarios

### Scenario A: 3-Second Pre-Call Briefing
- **Context**: Telecaller Aditya has 80 calls to make today. He opens Student #204.
- **Workflow**:
  1. Looks at the **Executive Strip**: *Active 14 Days • 2 Calls Logged • Last contacted 3 days ago • Stage: Interested*.
  2. Looks at the **Pinned Latest Remark Banner**: *“Father requested weekend campus visit pass.”*
  3. Presses <kbd>c</kbd> to call.
  4. Greets parent: *"Hello Mr. Sharma, calling from DreamDesk University regarding your weekend campus visit request..."*
- **Result**: Highly personalized, confident call without spending 5 minutes reading through logs.

### Scenario B: Leadership Quality & Compliance Audit
- **Context**: Team Lead Vikram is reviewing why an applicant marked as *High Intent* did not enroll.
- **Workflow**:
  1. Switches timeline density to **Detailed Mode**.
  2. Clicks filter chip: **`📞 Calls & Notes`**.
  3. Inspects full transcripts of all 4 recorded interactions between the student and Counselor Rohit.
  4. Identifies that the student asked about hostel facilities, but no follow-up was provided.
- **Result**: Rapid root-cause discovery for training and admissions quality improvement.
