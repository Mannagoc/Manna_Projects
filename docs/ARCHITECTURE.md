# Manna Projects — Architecture & Build Specification

A ClickUp-style project-management web app for Manna Rubber, built entirely on
ERPNext's **built-in** doctypes (no custom doctypes, no custom fields, no
server code). React SPA; talks to ERPNext only through the Frappe REST/RPC API
via a same-origin proxy (Vite in dev, Cloudflare Pages Functions in prod).

Target platform: **Frappe 16.31 / ERPNext 16.32 on Frappe Cloud**
(`https://mannarubber.m.frappe.cloud`, verified live on 2026-10-18 — see
`docs/LIVE_SITE_FACTS.md`). Wire-level details (field names, Select options,
method signatures) come from `docs/reference/*.md` (generated from
source) and `docs/LIVE_SITE_FACTS.md` (verified against the real site). Where
the two disagree, **LIVE_SITE_FACTS wins**, then REFERENCE, then this document.

---

## 1. Product scope (what the user asked for)

1. Projects, with tasks beneath them and subtasks beneath tasks.
2. Assign one or more people to a task; set start/due dates (with optional time).
3. Deadline breaches are detected and **recorded**: how many days over, who
   was late, how many times the due date was moved and by how many days.
4. When a project completes: a full report — days planned vs worked, days
   extended, every late task and the people responsible, time logged.
5. Per-person performance review (on-time rate, late days, workload).
6. Team members are **view-only**. Only the Projects Manager edits.
7. A **daily work-management meeting** mode: PM walks through every member's
   tasks, updates progress/status/dates, records notes; a meeting record is kept.
8. Looks and feels like ClickUp: List / Board / Calendar / Gantt / Table /
   Workload / Activity views, task detail modal, comments with @mentions, tags,
   dependencies, time tracking, filters/group/sort, Cmd+K, keyboard shortcuts,
   smooth optimistic UI.

Personas: **PM** (role `Projects Manager`, or `System Manager`/`Administrator`)
and **Member** (role `Projects User` without a manager role).

---

## 2. Tech stack (installed — see package.json)

React 19 + TypeScript 6 + Vite 8 · Tailwind CSS 4 (`@tailwindcss/vite`,
`@import "tailwindcss"` + `@theme` tokens) · react-router-dom 7 · TanStack
Query 5 (server state, optimistic mutations) · zustand 5 (UI/session state) ·
axios · date-fns 4 · lucide-react icons · Radix UI primitives (dropdown-menu,
popover, dialog, tooltip, select, checkbox, tabs, switch, scroll-area,
context-menu, toggle-group, avatar, separator) · @dnd-kit (drag & drop) · cmdk
(command palette) · react-day-picker 10 (date picker) · sonner (toasts) ·
recharts 3 (charts) · @tanstack/react-virtual (long lists) · Tiptap 3
(+mention, placeholder, link, suggestion, tippy.js) for description & comment
editors · FullCalendar 7 (calendar view) · dompurify (render HTML from ERPNext
safely) · xlsx (report export, lazy-loaded) · vitest + testing-library.

Path alias `@/` → `src/`. Strict TS (`noUnusedLocals`, `verbatimModuleSyntax`,
`erasableSyntaxOnly` — so **no `enum`**, no parameter properties; use `const`
objects + union types). Lint = oxlint.

---

## 3. Information architecture & routes

ClickUp hierarchy → ERPNext:

| ClickUp | ERPNext built-in | Notes |
|---|---|---|
| Workspace | the site | single workspace ("Manna Rubber") |
| Space | **Project Type** | colored letter avatar; projects without a type live under "General" |
| List | **Project** | `project_name`; status `Open / On hold / Completed / Cancelled` (v16) |
| Task | **Task** | `subject`, `status`, `priority`, dates, `progress`, `expected_time` |
| Subtask | Task with `parent_task` | parent gets `is_group = 1` when its first child is added (REFERENCE says whether required; do it anyway, it is how the site's own data is shaped) |
| Status | `Task.status` | fixed: Open · Working · Pending Review · Overdue · Completed · Cancelled (+Template, hidden). **No default → always send explicitly** |
| Priority | `Task.priority` | Low · Medium · High · Urgent (no default; app default Medium) |
| Assignees | `_assign` (JSON string list of user ids) via `frappe.desk.form.assign_to.add/remove` | ToDo docs underneath |
| Start / Due | `exp_start_date` / `exp_end_date` — **Datetime** on v16 | due time optional; store `YYYY-MM-DD HH:mm:ss`, default `00:00:00`; lateness math compares dates |
| Time estimate | `expected_time` (hours, float) | |
| Time tracked | **Timesheet** + Timesheet Detail rows (`task`, `project`, `hours`, `from_time`, `to_time`, `activity_type`, `description`) | one Draft timesheet per user per day; `employee` from Employee.user_id when available |
| Tags | Frappe Tags (`_user_tags`, `frappe.desk.doctype.tag.tag.add_tag/remove_tag`) | color from hash |
| Dependencies ("waiting on") | `Task.depends_on` child table (**Task Depends On**: `task`) | saved with a full-doc save |
| Comments / @mentions | **Comment** (`comment_type = Comment`, HTML; mention markup per REFERENCE) | |
| Attachments | **File** via `upload_file` (`doctype`, `docname`, `is_private=1`) | |
| Watchers | **Document Follow** (`follow_document`) | best-effort; ignore errors if disabled |
| Checklist | subtasks | |
| Docs | `Project.notes` (rich text) | v1: project notes only |
| Milestone | `Task.is_milestone` | diamond in Gantt |
| Task type | **Task Type** | none exist yet; picker can create |
| Daily meeting | **Event** (`event_category = Meeting`, `event_type = Public`, `send_reminder = 0`, `subject`, `starts_on`, `ends_on`, `status`, `description` = minutes HTML, `reference_doctype/reference_docname` → Project) + per-task Comments | Project Update has no text field → not used |
| Audit trail / deadline history | **Version** docs (`ref_doctype = Task`, `docname`, `data` JSON `changed` pairs) | Task **does not track changes today** → Setup enables it via Property Setter; app comments are the fallback |
| Notifications (Inbox) | **Notification Log** | assignment + mention notifications are created by Frappe itself |
| Saved views / preferences | `frappe.model.utils.user_settings` under our own key, merged with existing blob, plus localStorage fallback | |
| Member visibility restriction | **User Permission** (`allow = Project`, `for_value = <project>`) | optional toggle in Setup; never touch the 37 existing non-Project rows |
| Role enforcement | **Custom DocPerm** via Role Permission Manager API | Setup wizard applies |

### Routes (`src/app/router.tsx`)

```
/login
/                         Home — "My Work": Today · Overdue · Next 7 days · Unscheduled; agenda of meetings
/inbox                    Notifications (Notification Log), mark read
/everything/:view?        All tasks across projects (list|board|calendar|gantt|table|workload)
/space/:projectType       Space overview: project cards with progress, members, due
/project/:name/:view?     overview|list|board|calendar|gantt|table|workload|activity   (default list)
/task/:name               Deep link: redirects to the task's project list with ?task=<name>
/meeting                  Daily work-management meeting (optionally ?project=&date=)
/reports                  Tabs: Projects · People (performance) · Lateness ledger
/reports/project/:name    Project completion report (printable)
/dashboard                Workspace dashboard (widgets)
/setup                    Admin: connection check, permission wizard, members & roles, options
/settings                 Profile, theme, shortcuts, demo reset
```

The task modal is **route-aware**: opening a task sets `?task=<name>` on the
current URL (refresh/back work; links are shareable).

---

## 4. Layout (ClickUp 3.0 look)

* **Sidebar (left, 260px, collapsible to a 56px icon rail):** workspace header
  (logo "Manna Projects" + user avatar menu), search button (⌘K), nav: Home,
  Inbox (unread badge), Everything, Dashboard, Reports, Meeting; "Favorites"
  (starred projects); "Spaces" tree: each Project Type with a colored square
  letter avatar → projects beneath (click = `/project/:name`); hover reveals
  "+" (PM only) and "⋯" menus. Bottom: Setup (admin only), Settings, collapse.
* **Topbar:** breadcrumb (Space / Project), view tabs (List · Board · Calendar
  · Gantt · Table · Workload · Activity), right side: search, "Me mode" toggle,
  filter chips, Group by, Sort, Show closed, Subtasks mode, column chooser,
  "New Task" primary button (PM only).
* **Content:** the active view. Virtualize when > 150 rows.
* **Task modal:** centered, ~1100px wide, two columns: main (title, status
  pill, quick fields row, description, subtasks, dependencies, attachments,
  time tracking) + right activity column (comments feed, activity log,
  comment editor pinned at bottom). Esc closes. ←/→ move to prev/next task.
* **Toasts:** sonner, bottom-right; mutations toast only on error (plus a
  subtle "Undo" toast for status→Completed and deletes).
* **Member view-only mode:** all pickers render as static chips; drag handles
  hidden; quick-add hidden; a slim banner at the top of each view: "View only —
  changes are made by the Project Manager in the daily meeting". Members can
  still comment (if `allowMemberComments`), follow, and log time (probe
  `has_permission` on Timesheet create).

### Design tokens (`src/styles/globals.css`, Tailwind `@theme`)

```
--color-brand: #7b68ee;  --color-brand-hover: #6c5ce7; --color-brand-soft: #efecfd;
--color-bg: #ffffff; --color-bg-subtle: #f7f8f9; --color-bg-hover: #f1f2f4;
--color-border: #e6e9ef; --color-border-strong: #d5d9e2;
--color-text: #292d34; --color-text-2: #656f7d; --color-text-3: #87909e;
status: open #87909e · working #4194f6 · review #f9a825 · overdue #e8384f · completed #6bc950 · cancelled #b5bcc2
priority: urgent #f50000 · high #ffcc00 · medium #6fddff · low #d8d8d8 (flag icon tinted)
radius: 6px (controls) 10px (cards/modals); row height 36px; base font 13.5px Inter; sidebar 14px
dark mode: data-theme="dark" → bg #1f2128, subtle #262930, border #343841, text #e6e8ec
```

Light sidebar by default (ClickUp 3.0); dark theme toggle in Settings.

---

## 5. Permission model

Client-side gate: `canEdit = roles ∩ {Projects Manager, System Manager, Administrator} ≠ ∅`.
Admin gate (Setup page): `System Manager` or `Administrator`.

Roles are read from the user's own User doc (`/api/resource/User/<email>` →
`roles[].role`); if that is forbidden for a member, fall back to
`frappe.client.has_permission(Task, <any task>, write)` to decide `canEdit`.

Server-side enforcement is configured once by the Setup wizard (admin runs it;
every call is a built-in API — exact signatures in REFERENCE):

1. Role Permission Manager (`frappe.core.page.permission_manager.permission_manager.add/update/remove`):
   * Task: **add a `Projects Manager` row** (read/write/create/delete/report/export/share/print/email) — today none exists.
   * `Projects User`: Task, Project → read only (remove write/create/delete; keep report/share/print/email). Project Update → read only. Timesheet: keep create/write but mark `if_owner` (members log their own time) — toggle.
   * `Projects Manager`: full on Project, Task, Timesheet, Project Update, Project Type, Task Type, Event, Note; **read on Version**, **read on ToDo** (lateness reports need historical assignees).
   * Show (not change) other roles with write access (HR User, HR Manager…) with a warning.
2. Property Setter: `track_changes = 1` on Task and Project (doctype-level property setter), then `frappe.client`-level cache clear is automatic on save.
3. Optional: User Permissions per member per project (created/removed when the PM edits project members, if the option is on). Only rows with `allow = Project` are ever created or deleted by the app.

The Setup page shows a live diff: current vs desired, "Apply" per row, and runs
diagnostics: versions, current user roles, Task track_changes, overdue
scheduler evidence, counts of Projects/Tasks, Employee link for current user.

---

## 6. Behaviour rules (the app enforces these on top of ERPNext)

**Status transitions (PM):**
* → `Working`: if `act_start_date` empty → today (field is read-only in meta;
  try `set_value`, ignore a server refusal silently).
* → `Pending Review`: `review_date` = today if empty.
* → `Completed`: `progress = 100`, `completed_on = today`, `completed_by =`
  first current assignee (else current user), `act_end_date = today` (best
  effort), then post a comment `✅ Completed by <names> on <date> — <on time | N day(s) late>`
  (so the record survives ERPNext clearing `_assign` on completion).
  Dependencies must be Completed/Cancelled first — surface the server error as
  a toast and offer to open the blocking task.
* → `Open` (reopen): clear `completed_on`, `completed_by`; keep progress;
  prompt the PM to re-assign (previous assignees pre-filled from
  `completed_by` + the completion comment).
* `Overdue` is a real ERPNext status set nightly by the scheduler; the UI
  additionally shows a red overdue badge for any non-closed task whose
  `exp_end_date < today`, and treats Overdue as "Open (late)" in grouping.

**Due date change (PM):** every change to `exp_end_date` on a task that already
had one opens a small "Why is the deadline moving?" popover (reason optional,
dialog always shown) and posts a comment
`📅 Due date moved from <old> to <new> (+N days) by <PM> — <reason>`. Versions
are the primary source for extension history once tracking is on; the comment
is the fallback readable by everyone.

**Lateness math (`src/domain/deadlines.ts`, unit-tested):**
* `daysLate(task, today)` = Completed: `completed_on − date(exp_end_date)` (≥0,
  calendar days); open: `today − date(exp_end_date)` if positive; null if no due.
* `originalDue(task, versions, comments)` = earliest `exp_end_date` value seen
  (old value of the first Version `changed` entry, else parsed from the first
  "Due date moved" comment) else current.
* `extensions(task, versions, comments)` = [{date, by, from, to, days}];
  `extendedDays` = sum of positive deltas; `extensionCount`.
* `lateVsOriginal` = completed_on − originalDue.
* Responsible people for a task = current `_assign` ∪ `completed_by` ∪
  assignees named in the completion comment ∪ ToDo `allocated_to` (any status)
  when readable.
* Per-person stats: assigned, completed, onTime, late, lateDays, maxLate,
  avgLate, openOverdue, hoursLogged, onTimeRate.
* Project stats: plannedDays (expected_start→expected_end), actualDays
  (min(task act_start/creation) → max(completed_on)), extensionDays
  (actualEnd − expected_end if positive), tasks by status, late tasks, meeting
  count, comments count, hours logged.
* Working-day variant (`businessDays`, weekends excluded); UI shows calendar
  days by default with a toggle.

**Assignment:** assigning a user who is not in `Project.users` adds a Project
User row (PM only). Multi-assignee supported.

**Subtasks:** creating a subtask under a leaf task first sets the parent
`is_group = 1`; subtasks inherit project and company; default due = parent due.

**Time tracking:** global timer (zustand, persisted): start on a task → stop
creates/updates today's Draft Timesheet for the current user (`employee` from
Employee.user_id when one exists; otherwise still try without it and show the
server's message). Manual entry: hours + date + note. Tracked total = sum of
Timesheet Detail hours for the task (docstatus 0 and 1).

**Meeting mode (`/meeting`):** pick date (default today) + project (or all).
"Start meeting" creates an Event (see §3). Screen: left rail = members
(avatar, counts: open / overdue / done since yesterday); main = the selected
member's tasks grouped Overdue · Due today · In progress · Upcoming · Completed
since last meeting; every row has inline status/progress/due/priority pickers
+ a note field that posts a comment prefixed `📋 Daily meeting <date>:`. Right
rail = minutes editor (Tiptap) auto-saved to `Event.description`; "End
meeting" sets Event status Completed and shows a summary. Members may open
`/meeting` read-only.

---

## 7. Views & interactions (ClickUp parity)

**ViewState** (per scope = everything | project name; persisted): `{ view,
groupBy: status|assignee|priority|dueDate|project|tags|none, sortBy, sortDir,
filters: FilterRule[], search, meMode, showClosed, subtasks:
collapsed|expanded|separate, columns[] }`. `src/domain/views.ts` exports pure
`applyFilters`, `sortTasks`, `groupTasks` and the hook `useViewState(scope)`;
views never re-implement them.

* **List:** collapsible colored group headers (count, "+ Add task" at the end
  of each group); rows 36px: hover checkbox, status pill, title (inline edit
  when PM), subtask chevron + count, columns (Assignees, Due with red/amber,
  Priority flag, Tags, Estimate, Tracked, Progress, Project in Everything);
  hover quick actions; multi-select → bulk bar (status, assignee, priority,
  due, tags, delete). Drag rows between status groups. Keyboard ↑/↓, Enter, Space.
* **Board:** columns = groupBy (default status) with counts; cards: title,
  project pill (Everything), assignees, due, priority, tags, subtask progress;
  drag between columns; collapse column; "+ New task" at column bottom.
* **Calendar:** FullCalendar month/week/day; tasks by due date (span
  start→due when both); drag to reschedule (PM); unscheduled tray; click opens
  modal; meetings as a second event source (purple).
* **Gantt:** custom SVG/CSS timeline: day/week/month zoom, today line, weekend
  shading, rows grouped by parent task with collapse, bars by status, progress
  fill, milestone diamonds, drag to move/resize (PM), dependency arrows
  (`depends_on`), critical-path highlight, sticky left table.
* **Table:** spreadsheet-like, all columns, resize/reorder, inline editing,
  sticky header, CSV export.
* **Workload:** rows = members, columns = days (2-week window), cells = hours
  of estimates due that day (spread start→due when both), capacity 8h/day,
  colored under/at/over; click → tasks.
* **Activity:** project-wide feed: comments + Version changes + assignment
  events, filterable.
* **Overview (project):** header (status, progress ring, dates, members,
  type), notes editor (PM), widgets: by-status donut, overdue list, upcoming
  deadlines, recent activity, "Complete project" CTA (enabled when no open
  tasks; opens the completion report flow).
* **Home:** My Work (Today / Overdue / Next / Unscheduled), Agenda, counts,
  recent projects.
* **Inbox:** notification rows (unread bold), click → open referenced task,
  "Mark all read".
* **Reports:** Projects tab; People tab (performance cards + table + charts
  for a date range); Lateness ledger; exports: print-to-PDF (print stylesheet),
  CSV, XLSX.
* **Dashboard:** KPI cards (open, overdue, due this week, completed this
  month, on-time rate), charts: by status, by assignee (stacked), burndown
  (last 30 days), priority breakdown, late days by person, workload next 14
  days; project cards.
* **Command palette (⌘K / Ctrl+K):** tasks, projects, spaces, pages, actions.
  Shortcuts: `t` new task, `/` search, `m` assign me (PM), `esc`, `?` help,
  `g h/i/e/d/r` go to pages.

---

## 8. Code structure & ownership

```
src/
  main.tsx, App.tsx
  app/            router.tsx · providers.tsx · shortcuts.ts
  api/
    frappe/       client.ts (axios instance, CSRF, ApiError), wire.ts (Frappe wire types)
    adapter.ts    DataAdapter interface (§9)
    erpnext/      erpnextAdapter.ts + modules: auth, users, projects, tasks, comments, assignments, tags, files, timesheets, notifications, meetings, versions, settings, admin, search
    mock/         mockAdapter.ts, db.ts (in-memory + localStorage), seed.ts (realistic sample workspace)
    index.ts      getAdapter() → mock | erpnext (session mode)
  domain/         types.ts · constants.ts · deadlines.ts · workload.ts · views.ts · reports.ts · format.ts · __tests__/
  store/          session.ts · ui.ts · timer.ts · favorites.ts
  queries/        keys.ts · useTasks.ts · useTask.ts · useProjects.ts · useUsers.ts · useComments.ts · useTimesheets.ts · useNotifications.ts · useMeetings.ts · useVersions.ts · mutations.ts
  lib/            cn.ts · dates.ts · colors.ts · html.ts · keyboard.ts · debounce.ts · csv.ts · xlsx.ts (lazy) · print.ts
  components/
    ui/           Button, IconButton, Input, Textarea, Select, DropdownMenu, Popover, Dialog, Tooltip, Avatar, AvatarStack, Badge, Chip, Checkbox, Tabs, Switch, Kbd, Skeleton, EmptyState, Spinner, ProgressBar, ProgressRing, ScrollArea, ContextMenu
    pickers/      StatusPicker, PriorityPicker, AssigneePicker, DatePicker (+quick options, time), TagPicker, EstimatePicker, ProjectPicker, TaskTypePicker, ProgressPicker
    layout/       AppShell, Sidebar, SidebarSpaces, Topbar, ViewTabs, ViewToolbar, FilterBuilder, CommandPalette, NotificationsBell, UserMenu, ReadOnlyBanner, TimerWidget
    task/         TaskRow, TaskCard, TaskTitle, TaskQuickAdd, BulkActionBar, GroupHeader, SubtaskList, TaskPanel/ (index, Header, Fields, Description, Subtasks, Dependencies, Attachments, TimeTracking, Activity, CommentEditor, CommentItem), TaskHoverCard
    charts/       Donut, Bars, Line, Sparkline (recharts wrappers using tokens)
  features/
    auth/LoginPage.tsx · home/HomePage.tsx · inbox/InboxPage.tsx · everything/EverythingPage.tsx · space/SpacePage.tsx
    project/ProjectPage.tsx · project/views/{ListView,BoardView,CalendarView,GanttView,TableView,WorkloadView,ActivityView,OverviewView}.tsx
    meeting/MeetingPage.tsx · reports/{ReportsPage,ProjectReport,PeopleReport,LatenessLedger}.tsx · dashboard/DashboardPage.tsx · admin/SetupPage.tsx · settings/SettingsPage.tsx
  styles/globals.css · print.css
functions/   Cloudflare Pages proxy (done) · public/_redirects (done)
docs/        ARCHITECTURE.md · LIVE_SITE_FACTS.md · reference/ (Frappe + ERPNext research notes) · CLICKUP_MAPPING.md · DEPLOY.md · ERPNEXT_SETUP.md · USER_GUIDE.md
```

**Ownership for parallel build agents** (each agent edits only its files; shared
contracts live in foundation files and are frozen once the foundation lands —
if a feature needs a new shared hook/prop, add it inside your own folder and
note it in your report for the integrator):

| Agent | Owns |
|---|---|
| foundation | everything not listed below, incl. compiling stubs of every page/view/panel |
| list-table | features/project/views/ListView*, TableView*, components/task/{TaskRow,TaskQuickAdd,BulkActionBar,GroupHeader,SubtaskList} |
| board | features/project/views/BoardView*, components/task/TaskCard |
| calendar-gantt | features/project/views/CalendarView*, GanttView* |
| task-panel | components/task/TaskPanel/**, components/task/TaskHoverCard |
| home-inbox-space | features/home, features/inbox, features/everything, features/space |
| meeting | features/meeting/** |
| reports-dashboard | features/reports/**, features/dashboard/**, domain/reports.ts, components/charts/** |
| workload-activity-overview | features/project/views/WorkloadView*, ActivityView*, OverviewView*, domain/workload.ts |
| admin-settings | features/admin/**, features/settings/** (adapter admin module is foundation's) |
| docs | docs/DEPLOY.md, ERPNEXT_SETUP.md, USER_GUIDE.md, README.md |

---

## 9. `DataAdapter` (domain-level API; both adapters implement it)

```ts
export interface DataAdapter {
  mode: 'erpnext' | 'mock'
  auth: { login(email, password): Promise<SessionUser>; logout(): Promise<void>; restore(): Promise<SessionUser | null> }
  users: { list(): Promise<AppUser[]>; me(): Promise<SessionUser> }
  spaces: { list(): Promise<Space[]>; create(name: string): Promise<Space> }          // Project Type
  projects: {
    list(q?: { status?: ProjectStatus[]; type?: string }): Promise<Project[]>
    get(name: string): Promise<Project>
    create(input: NewProject): Promise<Project>
    update(name: string, patch: Partial<ProjectFields>): Promise<Project>
    setMembers(name: string, users: string[]): Promise<Project>
    delete(name: string): Promise<void>
  }
  tasks: {
    list(q: TaskQuery): Promise<Task[]>                      // { project?, projects?, assignee?, status?, includeClosed?, modifiedSince?, limit? }
    get(name: string): Promise<TaskDetail>                   // task + comments + versions + assignments + attachments + permissions + tags
    create(input: NewTask): Promise<Task>
    update(name: string, patch: Partial<TaskFields>, opts?: { comment?: string }): Promise<Task>
    bulkUpdate(names: string[], patch: Partial<TaskFields>): Promise<Task[]>
    setStatus(name: string, status: TaskStatus): Promise<Task>   // §6 rules + completion comment
    setDue(name: string, due: string | null, reason?: string): Promise<Task>
    assign(name: string, users: string[]): Promise<Task>
    unassign(name: string, user: string): Promise<Task>
    setDependencies(name: string, dependsOn: string[]): Promise<Task>
    delete(name: string): Promise<void>
    versions(name: string): Promise<VersionEntry[]>
    versionsFor(names: string[]): Promise<Record<string, VersionEntry[]>>   // batch for reports (PM)
    assignmentHistory(names: string[]): Promise<Record<string, string[]>>   // ToDo-based, best-effort
  }
  comments: { list(task): Promise<Comment[]>; add(task, html): Promise<Comment>; update(id, html): Promise<Comment>; remove(id): Promise<void> }
  tags: { list(): Promise<string[]>; add(task, tag): Promise<void>; remove(task, tag): Promise<void> }
  files: { upload(task, file: File): Promise<Attachment>; remove(fileName): Promise<void> }
  time: { list(q: { task?; project?; user?; from?; to? }): Promise<TimeEntry[]>; add(e: NewTimeEntry): Promise<TimeEntry>; remove(id): Promise<void> }
  notifications: { list(): Promise<AppNotification[]>; markRead(id): Promise<void>; markAllRead(): Promise<void> }
  meetings: { list(q: { from; to; project? }): Promise<Meeting[]>; get(id): Promise<Meeting>; create(m: NewMeeting): Promise<Meeting>; update(id, patch): Promise<Meeting> }
  follow: { is(task): Promise<boolean>; set(task, on: boolean): Promise<void> }
  settings: { get<T>(key): Promise<T | null>; set<T>(key, value: T): Promise<void> }     // per-user
  admin: { diagnostics(): Promise<Diagnostics>; permissions(doctype): Promise<PermRow[]>; applyPermissionPlan(plan): Promise<ApplyResult>; ensureTrackChanges(): Promise<void>; userPermissions(user?): Promise<UserPerm[]>; setUserPermission(user, project, on): Promise<void> }
  search(text: string): Promise<SearchHit[]>
}
```

`queries/` wraps these in TanStack Query hooks: keys in `keys.ts`; `staleTime`
30s for lists, 10s for a task detail; refetch on window focus; every mutation
is optimistic against every cached list containing the task (`setQueriesData`
over `keys.tasks.all`) and rolls back on error with a toast; invalidate
`tasks`, `project(name)` after settle. Members never see mutation UI, and the
hooks still guard on `canEdit`.

---

## 10. Mock workspace (demo mode)

`api/mock/seed.ts` builds a believable Manna Rubber workspace: Spaces
"Engineering", "Operations", "Sales & Export", "IT"; 6 projects (e.g. "Crumb
Rubber Grinder Line", "Autoclave Rebuild", "ERPNext Rollout — Phase 2",
"Export Order TR-2026-118", "Factory Maintenance Oct 2026", and one
Completed project with a full history); 9 users (PM "Melvin Mathew"
<melvinmathew@mannarubber.com>; "Eldhose Alias" as System Manager + PM; 7
members); ~80 tasks with subtasks, varied statuses incl. Overdue, late
completions with Version history of moved deadlines, comments with mentions,
tags, dependencies, timesheets, notifications, past meetings + today's. Dates
are generated relative to `today` so the demo never goes stale. Persisted in
localStorage (`manna-projects.demo.v1`), "Reset demo data" in Settings.
Latency 120–250ms. Demo sign-in: any seeded email, password `demo`; the
"Explore demo" button signs in as the PM; a user switcher in the demo shows the
member (view-only) experience. The mock reproduces ERPNext semantics: Overdue
flip for past-due open tasks, `_assign` cleared on completion, Versions written
on field changes, assignment notifications, dependency-completion check.

---

## 11. Frappe client rules (`api/frappe/client.ts`)

* axios, `baseURL: '/'`, `withCredentials: true`, `Accept: application/json`.
* Login: `POST /api/method/login` (form-urlencoded `usr`, `pwd`). Then current
  user via `frappe.auth.get_logged_user`; profile+roles via own User doc.
* CSRF: implement exactly per REFERENCE §auth (scrape token when the session
  has one; send `X-Frappe-CSRF-Token` on non-GET; on `CSRFTokenError` re-scrape
  once and retry).
* Lists: `POST /api/method/frappe.client.get_list` with a JSON body; explicit
  `fields`; `limit_page_length: 0` for "all rows" (verified on v16); never send
  `null` for numeric args; no SQL-function strings in `fields`.
* Errors → `ApiError { message, status, excType, serverMessages }` parsed from
  `_server_messages` / `exception` / `message` (strip HTML). 401 → session
  expired → `/login` with return URL. 403 → permission toast. 417 →
  validation toast with the server's sentence. 409 → "changed by someone else,
  reloaded" and refetch.
* Dates `YYYY-MM-DD`; datetimes `YYYY-MM-DD HH:mm:ss` in site time
  (Asia/Kolkata); never timezone-convert date-only values.
* Never send `ignore_permissions`. Never assume a field that REFERENCE /
  LIVE_SITE_FACTS does not list.

---

## 12. Quality bar

* `npm run typecheck`, `npm run lint`, `npm test`, `npm run build` all clean.
* Unit tests for `domain/deadlines.ts`, `domain/views.ts`, `domain/reports.ts`,
  `api/frappe/client.ts` error parsing, mock adapter semantics.
* Every view renders an empty state, a loading skeleton, and an error state.
* No layout shift on load; interactions < 100ms perceived (optimistic).
* Accessible: focus rings, aria labels on icon buttons, Esc closes overlays.
* Works at 1280px and 1920px; degrades gracefully at 1024px (sidebar collapses).
* No console errors or React warnings in the demo flow.

---

## 13. Type conventions (binding for every agent)

* Domain record types mirror ERPNext **field names exactly (snake_case)**:
  `Task.exp_end_date`, `Project.expected_end_date`, `Task.parent_task`,
  `Task.expected_time`… so a `Partial<TaskFields>` patch can be sent to ERPNext
  unchanged. Check fields are `boolean` in the domain (adapters convert 0/1).
  Derived, parsed helpers are camelCase and read-only: `Task.assignees: string[]`
  (from `_assign`), `Task.tags: string[]` (from `_user_tags`).
* Dates stay strings: `YYYY-MM-DD` for Date fields, `YYYY-MM-DD HH:mm:ss` for
  Datetime fields (`exp_start_date`, `exp_end_date`, Event `starts_on`,
  Timesheet Detail `from_time`/`to_time`). Helpers in `lib/dates.ts`
  (date-fns `parse`/`format`) — never `new Date('2026-10-24')` directly.
* `name` is the identity everywhere (`TASK-2026-00001`, `PROJ-0001`, a user's email).
* `AppUser { name, full_name, user_image: string | null, enabled: boolean }`;
  `SessionUser extends AppUser { roles: string[]; canEdit: boolean; isAdmin: boolean; employee: string | null; mode: 'erpnext' | 'mock' }`.
* `Project` adds `users: ProjectUser[]` (`user, full_name, email, image`) and the
  derived `memberIds: string[]`.
* `Comment { name, content (HTML), comment_email, comment_by, creation, modified, reference_doctype, reference_name, comment_type }`,
  `VersionEntry { name, owner, creation, changed: Array<[field, oldValue, newValue]> }`,
  `Assignment { user, status, assigned_by, date }`, `Attachment { name, file_name, file_url, is_private, file_size }`,
  `TimeEntry { name (timesheet), row (child name), task, project, hours, from_time, to_time, description, user, employee, date }`,
  `AppNotification { name, subject (HTML), type, document_type, document_name, from_user, read, creation }`,
  `Meeting { name, subject, starts_on, ends_on, status, description, project: string | null, participants: string[] }`.

---

## 14. Corrections from source research (BINDING: these override earlier sections)

Detail and citations: `docs/reference/*.md` (frappe-api-core, frappe-desk-apis, frappe-doctypes, permissions-model, erpnext-doctypes, erpnext-behaviour).

**Data rules**
1. **Never write `act_start_date`, `act_end_date`, `actual_time`** on Task or Project. They are read-only and overwritten from submitted Timesheets. The section 6 rules "to Working: set act_start_date" and "to Completed: act_end_date" are withdrawn. "Started" is derived from status history instead.
2. On Completed, v16 fills `completed_on = today` server-side; the app still sends `completed_on` and **must send `completed_by`** (the server never fills it) and `progress: 100`.
3. Always send `status` and `priority` on Task insert (the API default is the first option: Open / **Low**).
4. Project `status` Open/Completed is **derived from percent_complete on every task save**; only `On hold` and `Cancelled` stick. "Complete project" means completing or cancelling its tasks; never set status=Completed on a project below 100%.
5. A subtask is auto-added to its parent's `depends_on`; the parent must be `is_group: 1` before the child is inserted. Saving a task with an end date reschedules dependent tasks, so refetch the project's tasks after a due-date change.
6. Overdue cannot be set by the client (it is reverted on save). The UI "overdue" badge is computed client-side.
7. Completing or cancelling empties `_assign` (ToDos are closed). Historical assignees come from the completion comment (always written) and ToDo rows with `status in [Closed, Cancelled]` (readable by managers after setup).
8. Version `data.changed` values are **display-formatted** (`dd-mm-yyyy`, see LIVE_SITE_FACTS) and Link fields to Project store the **project title**, not its name. `docinfo.versions` is capped at 10, so reports query `Version` via get_list (`ref_doctype`, `docname`, `data`, `owner`, `creation`).
9. Task and Project **do not track changes** until the Setup wizard inserts Property Setters (`{doctype_or_field: "DocType", doc_type: "Task", property: "track_changes", property_type: "Check", value: "1"}`, same for Project). Until then, extension history comes only from the app's own "Due date moved" comments.

**API rules (adapter)**
10. Writes must be POST with a JSON body. A JSON body replaces the query string. GET requests are rolled back server-side.
11. `frappe.client.set_value`: always pass `fieldname` as a dict and omit `value` (a falsy `value` silently writes ""). It returns the whole doc and runs full validation. Passing a child-table array (for example `depends_on`) **replaces** the table.
12. `frappe.client.save` requires the current `modified` (else 417 TimestampMismatchError). Prefer set_value.
13. Lists: `frappe.client.get_list` via POST, `limit_page_length: 0` means all rows, never send `null`. No SQL-function strings in `fields`; aggregates use `{"COUNT": "*", "as": "n"}`. `order_by` accepts only `field asc|desc`. Filter assignees with `["_assign", "like", "%user@x%"]` (the `=` rewrite only exists from 16.50).
14. `frappe.desk.listview.get_group_by_count(doctype, current_filters, field)` returns `[{name, count}]`, a ready-made counts endpoint.
15. **No CSRF token exists** for sessions created by `/api/method/login` (the token is minted only when `/desk` renders). Send `X-Frappe-CSRF-Token` only if one is known; on HTTP 400 `CSRFTokenError` ask the user to sign in again.
16. **Signed-out detection: `status === 401 || body.session_expired === 1`.** On the live 16.31 site an expired session returns **403** with `session_expired: 1`, not 401.
17. Error status map: 417 validation (incl. TimestampMismatch, FrappeTypeError), 403 permission, 404 missing (may arrive as 403), 409 duplicate, 400 CSRF, 429 rate limit, 500 other. Take the message from `_server_messages` (a JSON string of JSON strings, use `.message`), else `_error_message`, else the tail of `exception`, else `message`. Strip HTML.
18. **Roles on 16.31:** `frappe.core.doctype.user.user.get_current_user_roles` exists only from 16.52, so try it, then fall back. Non-System-Managers cannot read their own `roles` (permlevel 1, stripped). Therefore `canEdit` = `frappe.client.has_permission({doctype: "Task", docname: "", perm_type: "write"})` (doctype-level), and `isAdmin` = roles include System Manager when readable, else `has_permission` on "Custom DocPerm" with perm_type "create".
19. Users for pickers: `frappe.client.get_list` on `User` (`name, full_name, user_image, enabled`, filters `enabled=1, user_type="System User"`) works with select permission; `frappe.desk.search.search_link` (POST; GET is HTTP-cached) for type-ahead.

**Collaboration rules**
20. Comments: members **cannot** `get_list` Comment. Read comments from `frappe.desk.form.load.getdoc` then `docinfo.comments` (fields name, owner, creation, content, comment_email, comment_by). Post with `frappe.desk.form.utils.add_comment` (POST; needs only read on the task; `comment_email` and `comment_by` are required strings but ignored). Edit own comment with `frappe.desk.form.utils.update_comment(name, content)`. **Members cannot delete their own comments**; only managers and System Managers see Delete.
21. Mentions: `<span class="mention" data-id="user@x" data-value="Name">@Name</span>`. Recipients must be enabled System Users allowed in mentions.
22. Assignment: `frappe.desk.form.assign_to.add({assign_to: [emails], doctype: "Task", name, description, date, priority})` and `frappe.desk.form.assign_to.remove(doctype, name, assign_to)`. These check only **read** permission, so members could assign through the raw API; the UI hides it and the Setup page documents the limitation.
23. Tags need **write** on the task (`frappe.desk.doctype.tag.tag.add_tag(tag, dt, dn)`, `remove_tag`). `_user_tags` is `"a,b"` (no leading comma; tolerate one).
24. Attachments: `POST /api/method/upload_file` multipart (`file`, `doctype`, `docname`, `is_private=1`, optional `fieldname`); needs write. Remove with `frappe.desk.form.utils.remove_attach(fid, dt, dn)`.
25. Follow/watch: `frappe.desk.form.document_follow.follow_document` silently no-ops unless the doctype tracks changes AND the user enabled document follow in Notification Settings. Treat as best-effort.
26. Notifications: `frappe.desk.doctype.notification_log.notification_log.get_notification_logs(limit)` (POST; GET is cached 60 s), `mark_as_read(docname)`, `mark_all_as_read()`. Unread count via `frappe.client.get_count({doctype: "Notification Log", filters: {read: 0}})` (the permission query scopes it to the current user).
27. Per-user settings: `frappe.model.utils.user_settings.save(doctype="Manna Projects", user_settings=<JSON string>)` merges top-level keys; read with `get(doctype="Manna Projects")`. Persistence runs through an hourly job, so localStorage stays the primary cache.
28. Meetings (Event): `event_type: "Public"`, `event_category: "Meeting"`, `send_reminder: 0`, `starts_on` required; link with `reference_doctype: "Project"`, `reference_docname`. Public events are editable by every Desk User (an ERPNext rule). Event `get_events` returns only `status = Open`, so list meetings via get_list.
29. Timesheet: `employee` optional (fill from `Employee.user_id` when found); `time_logs` rows need `hours` and `from_time`; keep one Draft timesheet per user per day and append rows; overlapping rows for the same user are rejected unless Projects Settings `ignore_user_time_overlap` is on.

**Permission plan (Setup wizard; System Manager only; use permission_manager RPCs, never raw Custom DocPerm inserts)**
30. `frappe.core.page.permission_manager.permission_manager.add(parent, role, permlevel)` then `update(doctype, role, permlevel, ptype, value, if_owner)`. Order matters for validation: when removing rights, clear submit/cancel/amend before write. Rows created by `add` start with read=1 and export=1. `update` locates rows by (doctype, role, permlevel) only.
31. Desired state. Task: add Projects Manager lvl0 (read, write, create, delete, report, export, share, print, email); Projects User lvl0 set write 0, create 0, delete 0. Project: Projects User lvl0 set write 0, create 0, delete 0 (Projects Manager rows are already full). Timesheet: Projects User keeps create and write with if_owner 1 (members who also hold Employee or HR roles keep wider rights). ToDo: add Projects Manager lvl0 read (this lifts ToDo's list restriction for managers). Version: add Projects Manager lvl0 read. Show, but do not change, the HR User / HR Manager rows installed by HRMS.
