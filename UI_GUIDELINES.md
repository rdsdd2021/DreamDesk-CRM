# UI Guidelines — Attio-Inspired High-Density CRM

Reference screenshots saved locally at `C:\Users\Ramanuj Dey Sarkar\Desktop\attio-crm-references\` (`01`–`08`).

## 1. Visual Hierarchy & Layout Shell
- **Global Shell**: Left fixed sidebar (`240px`, `border-r border-slate-200`, subtle `#F9FAFB` surface) + fluid pure-white main canvas (`#FFFFFF`).
- **3-Tier Compact Header** (total `~128px` max, each separated by `border-b border-slate-200`):
  1. **Title Bar (`h-11` / `44px`)**: Object icon + page title (`14px`–`15px` semibold) + optional info icon; right-aligned avatar/actions.
  2. **View & Actions Bar (`h-11` / `44px`)**: Active view switcher dropdown on left (`rounded-md border border-slate-200`); `View settings`, `Import / Export` outlined buttons on right.
  3. **Sort & Filter Bar (`h-10` / `40px`)**: `Sorted by …` and `Filter` compact pills (`h-7`, `rounded-md border border-dashed border-slate-200` or solid `border-slate-200` when active).
- **Split-View Record Detail**: Left pinned attribute rail (`320px`, `border-r border-slate-200`) + right tabbed canvas (`Overview | Activity | Emails | Notes | Tasks | Files | Calls`) with `border-b-2 border-slate-900` active underline.
- **Reports Layout**: Expansive white chart canvas on left + `280px`–`320px` configuration panel on right (`border-l border-slate-200`).
- **Elevation Discipline**: Flat 1px hairline borders everywhere. Reserve soft shadows (`shadow-lg`) strictly for floating popovers, filter builders, and the bottom bulk-action dock.

## 2. Color Palette (Strict Monochrome + Earned Accents)
| Role | Hex | Tailwind Equivalent | Usage |
|---|---|---|---|
| **Primary Canvas** | `#FFFFFF` | `bg-white` | Main workspace, table cells, cards, chart area |
| **Secondary Surface** | `#F9FAFB` | `bg-slate-50` | Sidebar rail, subtle hover rows, active nav item (`#F1F5F9`) |
| **Hairline Border** | `#E2E8F0` | `border-slate-200` | Every divider, table cell gridline, card border, input outline |
| **Strong Active Border** | `#CBD5E1` | `border-slate-300` | Focused inputs, hovered outlined buttons |
| **Primary Text** | `#0F172A` | `text-slate-900` | Record names, headings, key numbers, active tabs |
| **Secondary Text** | `#475569` | `text-slate-600` | Column values, descriptions, sidebar labels |
| **Muted / Meta Text** | `#64748B` | `text-slate-500` | Attribute labels, timestamps, footer counts, placeholders |
| **Subtle Icon / Hint** | `#94A3B8` | `text-slate-400` | Row/header icons, `+ Add calculation`, empty state text |
| **Selected Row Tint** | `#EFF6FF` | `bg-blue-50/70` | Checked table rows (`ring-1 ring-blue-500` on active cell) |
| **Link / Domain Pill** | `#2563EB` | `text-blue-600` | Clickable domains/URLs (`border-blue-100 bg-blue-50/40`) |
| **Destructive Only** | `#DC2626` | `text-red-600` | Delete buttons, error banners, overdue alerts |
| **Chart Series (Reports Only)** | `#4DAEE8` / `#2F66E8` | Sky / Royal Blue | Stacked report bars, funnel stages (only on analytics views) |

### Status & Category Tints (Low-Saturation Only)
- **Inline Status Indicator (Preferred for Tables)**: Plain text + `6px` dot (`h-1.5 w-1.5 rounded-full`) — e.g. `emerald-500` (Very strong / Won), `sky-500` (Good), `rose-400` (Very weak), `slate-300` (No communication).
- **Soft Category Chips (Kanban / Multi-Select Only)**: Ultra-soft pastel fills (`100` bg, `700`/`800` text, `0`–`1px` border): `rose-50`, `amber-50`, `emerald-50`, `sky-50`, `violet-50`, `slate-100`. Never saturate operational tables with loud solid pills.
- **Subtle Call-Type Pill Tokens (`LeadTimeline.tsx`)**: Use translucent `/10` tint + `/20` border with semantic text (`dark:*-400` in dark mode):
  - **Outgoing (Connected ≥5s)**: `bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/20`
  - **Incoming**: `bg-sky-500/10 text-sky-700 dark:text-sky-400 border-sky-500/20`
  - **Short Drop (1–4s)**: `bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/20`
  - **Not Picked (0s)**: `bg-blue-500/10 text-blue-700 dark:text-blue-400 border-blue-500/20`
  - **Missed / Rejected**: `bg-rose-500/10 text-rose-700 dark:text-rose-400 border-rose-500/20`

## 3. Typography Scale & Hierarchy
- **Font Family**: Clean geometric sans (`Inter` / `Geist` / `Source Sans 3`) + `tabular-nums` on all counts, dates, currency, and durations.
- **Page Title**: `14px`–`15px` (`text-[15px] font-semibold tracking-tight text-slate-900`)
- **Section Heading** (`Highlights`, `Activity`, `Records`): `12px`–`13px` (`text-xs font-medium text-slate-500`)
- **Table Header**: `12px` (`text-xs font-medium text-slate-500`) + `14px` outline icon (`text-slate-400`)
- **Table / Detail Body**: `13px` (`text-[13px] font-normal text-slate-700`, record name `font-medium text-slate-900`)
- **Badges / Pills / Chips**: `11px`–`12px` (`text-[11px] font-medium leading-none`)
- **Micro Labels / Timestamps / Counters**: `11px` (`text-[11px] text-slate-400 tabular-nums`)

## 4. Spacing, Density & Border Rules
- **Table Row Height**: `36px`–`38px` (`py-1.5 px-3`), **full 1px grid** (`border-b border-r border-slate-200` on cells, `border-r-0` on last col).
- **Table Selection Checkbox Column (`LeadsTable.tsx`)**: Use `w-12 min-w-[44px] !px-3 text-center` with an inner `flex items-center justify-center` wrapper across header, skeleton, and body cells so checkboxes stay centered and never clip.
- **Calculation Tooltips (`<InfoTip />`, `src/components/ui/InfoTip.tsx`)**: Compact `12px` (`w-3 h-3`) `Info` icon trigger (`text-muted-foreground/70 hover:text-foreground cursor-help`, `onClick={(e) => e.stopPropagation()}`) opening a `max-w-[260px]` tooltip with optional bold `label`, monospace `formula` chip, and `description`. Use on analytics KPIs, audit headers, and derived metrics.
- **Sticky Summary Footer**: `34px` height, `border-t border-slate-200`, `text-xs text-slate-500 tabular-nums` (`697 count` + `+ Add calculation`).
- **Sidebar Nav Item**: `28px`–`30px` height (`py-1 px-2 rounded-md text-[13px]`), `16px` gap between groups (`Records`, `Lists`, `Chats`).
- **Buttons & Inputs**: `28px`–`32px` height (`h-7` / `h-8`), `rounded-md`, `px-2.5 text-xs font-medium border border-slate-200`.
- **Highlight / Metric Cards**: `rounded-lg border border-slate-200 bg-white px-3.5 py-2.5` (3×2 grid, `gap-2.5`, single subtle corner icon, zero nested borders or heavy padding).
- **Kanban Cards**: `rounded-lg border border-slate-200 bg-white p-3 space-y-2` with icon+value rows (`12px`–`13px`) and slim metadata footer.
- **Border Radius**: `rounded-md` (`6px`) for buttons, inputs, chips, nav rows; `rounded-lg` (`8px`) for cards, Kanban tiles, filter groups; `rounded-xl` (`12px`) for floating popovers & bulk-action dock.
- **Filter Builder Groups**: Nested `rounded-lg border border-slate-200 p-2.5 space-y-2` with inline `Where` / `And` / `Or` connectors (`h-7`).

## 5. Do's & Don'ts
- **Do** use `1px border-slate-200` hairlines for structure instead of shadows or tinted box backgrounds.
- **Do** keep `6px` status dots + crisp dark text in dense tables; save pastel chips for Kanban & multi-tag cells.
- **Do** float bulk actions in a bottom dock (`2 selected | Actions…`) instead of pushing the table down.
- **Don't** double-pad cards (e.g., never stack `p-4` inside a `py-4 gap-4` Card wrapper).
- **Don't** use full-color saturated pill badges, giant hero banners, or multi-line prose subtitles on operational pages.
