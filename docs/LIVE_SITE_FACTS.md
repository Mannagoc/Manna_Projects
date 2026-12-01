# Live site facts (verified 2026-10-18 by read-only API probe)

Site: `https://mannarubber.m.frappe.cloud` (Frappe Cloud). Timezone `Asia/Kolkata`.

## Versions
| App | Version |
|---|---|
| Frappe Framework | **16.31.0** |
| ERPNext | **16.32.3** |
| Frappe HR (hrms) | 16.16.0 |
| India Compliance | 16.8.4 |

Python 3.14 on the server; whitelisted methods are **type-validated with pydantic**
(e.g. `limit_page_length` must be `int | str` — sending JSON `null` fails with 417
`FrappeTypeError`; `filters` for `user_query` must be a dict, so send JSON bodies).

## API behaviour confirmed live
* `GET /api/resource/Task?limit_page_length=0` and `POST /api/method/frappe.client.get_list` with
  `limit_page_length: 0` both return **all rows** (15/15). Default (omitted) returned 15 too (≤20).
* API v2 exists: `GET /api/v2/document/Task?fields=["name","status"]&limit=3` →
  `{"has_next_page": true, "data": [...]}`; `GET /api/v2/method/frappe.auth.get_logged_user` → `{"data": "..."}`.
  We still use v1 (`/api/method`, `/api/resource`) everywhere.
* **Aggregates as strings are rejected** in v16: `fields: ["count(name) as n"]` → 417
  "SQL functions are not allowed as strings in SELECT ... Use dict syntax like {'COUNT': '*'}".
  → Do counting/grouping client-side (datasets are small) or use `frappe.client.get_count`.
* `frappe.core.doctype.user.user.get_roles` **does not exist** in v16. Roles come from the
  user's own User doc: `GET /api/resource/User/<email>` → `data.roles[].role` (worked for a
  System Manager; for plain members verify at runtime and fall back to probing
  `frappe.client.has_permission`).
* `frappe.desk.search.search_link` (`doctype=User`, `txt`, `page_length`) works → `[{value,label,description}]`.
* `frappe.model.utils.user_settings.get?doctype=Task` returns the desk's per-user JSON string
  (`{"updated_on", "last_view", "List": {...}, "Report": {...}}`). If we persist view settings there,
  merge under our own key — never overwrite the desk's keys.
* `frappe.desk.doctype.notification_log.notification_log.get_notification_logs?limit=5` →
  `{"notification_logs": [], "user_info": {}}`.
* `frappe.desk.form.load.getdoc` docinfo keys (v16): `additional_timeline_content, assignment_logs,
  assignments, attachment_logs, attachments, automated_messages, comments, communications, doctype,
  document_email, info_logs, is_document_followed, like_logs, milestones, name, permissions, shared,
  tags, user_info, versions, views, workflow_logs`. `permissions` = `{if_owner:{}, has_if_owner_enabled,
  select, read, write, create, delete, submit, cancel, amend, print, email, report, import, export, share}`.
* `frappe.client.has_permission?doctype=Task&docname=X&perm_type=write` → `{"has_permission": true}`.
* `frappe.utils.change_log.get_versions` is callable → use for the diagnostics page.
* Energy Point Settings doctype **does not exist** in v16 (energy points removed) — do not use.
* Error envelope seen: `{"exception": "...", "exc_type": "ValidationError", "exc": "[traceback json]"}`
  and for DoesNotExist: `{"exc_type": "DoesNotExistError", "_server_messages": "[\"{\\\"message\\\": ...}\"]"}`.

## Doctype metadata (v16, from `frappe.desk.form.load.getdoctype`)

### Task — `track_changes=0` (!), `track_seen=1`, `is_tree=1`, autoname `TASK-.YYYY.-.#####`, title `subject`
| field | type | notes |
|---|---|---|
| subject | Data | **reqd** |
| project | Link Project | |
| issue | Link Issue | |
| type | Link Task Type | 0 Task Types exist |
| color | Color | |
| is_group | Check | default 0 |
| status | Select | `Open | Working | Pending Review | Overdue | Template | Completed | Cancelled`, **no default** → always send explicitly |
| priority | Select | `Low | Medium | High | Urgent`, no default |
| task_weight | Float | |
| parent_task | Link Task | |
| completed_by | Link User | |
| completed_on | Date | |
| is_template | Check | |
| start | Int | |
| duration | Int | |
| exp_start_date | **Datetime** | values like `2026-10-24 00:00:00` |
| expected_time | Float | default 0 (hours) |
| exp_end_date | **Datetime** | due date **with time** |
| progress | Percent | |
| is_milestone | Check | |
| description | Text Editor | HTML |
| depends_on | Table Task Depends On | |
| depends_on_tasks | Code | read-only, hidden |
| act_start_date | Date | **read_only=1** in meta |
| actual_time | Float | read-only (from timesheets) |
| act_end_date | Date | **read_only=1** in meta |
| review_date, closing_date | Date | |
| company, department | Link | |
| lft, rgt, old_parent, template_task | | internal |

Standard+custom permissions on Task right now: HR User (rwcd), **Projects User (rwcd)**, HR Manager (rwcd), Employee Self Service (export only).
**There is no "Projects Manager" row on Task** — managers edit tasks only because they also hold "Projects User".

### Project — `track_changes=0`, autoname `naming_series:` (`PROJ-.####`), title `project_name`
| field | type | notes |
|---|---|---|
| naming_series | Select | reqd, `PROJ-.####` |
| project_name | Data | reqd |
| status | Select | `Open | On hold | Completed | Cancelled` (default Open) — **v16 adds "On hold"** |
| project_type | Link Project Type | existing: External, Internal, Other |
| percent_complete_method | Select | `Manual | Task Completion | Task Progress | Task Weight` (default Task Completion) |
| project_template | Link | |
| priority | Select | `Medium | Low | High` |
| department | Link | |
| is_active | Select | `Yes | No` |
| percent_complete | Percent | |
| expected_start_date / expected_end_date | Date | |
| actual_start_date / actual_end_date / actual_time | | read-only (from timesheets) |
| company | Link Company | **reqd** — existing project uses `Manna Group Headquarters` |
| cost_center, customer, sales_order, estimated_costing, totals… | | finance, ignore |
| collect_progress, holiday_list, frequency, from_time, to_time, first_email, second_email, daily_time_to_send, day_to_send, weekly_time_to_send, subject, message | | progress-collection emails |
| users | Table Project User | |
| notes | Text Editor | |

Permissions on Project now: Employee (no read), Projects Manager (lvl0 rwcd + lvl1), HR Manager (rwcd), Projects User (rwcd), HR User (rwcd), Desk User (lvl1 read), Employee Self Service.

### Project User (child): `user` (Link User, reqd), `email`, `image`, `full_name` (Read Only fieldtype), `welcome_email_sent`, `view_attachments`, `hide_timesheets`, `project_status` (Text).

### Timesheet — submittable, autoname `TS-.YYYY.-`, title default `{employee_name}`
`company`, `customer`, `currency`, `exchange_rate`, `sales_invoice`(ro), `salary_slip`(ro), `status` (ro; Draft default; `Draft|Submitted|Partially Billed|Billed|Payslip|Completed|Cancelled`), `parent_project` (Link Project), `user` (ro Link User), `start_date`/`end_date` (ro, computed), `employee` (Link Employee, **not reqd in meta**), `department`(ro), `employee_name`(ro), `time_logs` (**reqd** Table Timesheet Detail), totals (ro), `note` (Text Editor).
Permissions now: Projects User (full incl. submit), Manufacturing User, Accounts User, HR Manager, Employee (rwc, no delete), HR User, Employee Self Service.

### Timesheet Detail (child): `activity_type` (Link, not reqd in meta), `from_time` (Datetime), `description`, `expected_hours`, `to_time` (Datetime), `hours` (Float), `completed` (Check), `project`, `project_name`(ro), `task` (Link Task), `is_billable`, `billing_hours`, rates/amounts.

### Task Depends On (child): `task` (Link Task), `subject` (ro), `project` (ro).

### Event — `track_changes=1`, autoname `EV.#####`
`subject` (reqd), `event_category` (`Event|Meeting|Call|Sent/Received Email|Other`), `event_type` (**reqd** `Private|Public`), `color`, `repeat_this_event`, `location`, `starts_on` (**reqd** Datetime), `ends_on`, `status` (`Open|Completed|Closed|Cancelled`, default Open), `all_day`, `description` (Text Editor), `event_participants` (Table Event Participants), `reference_doctype` + `reference_docname` (Dynamic Link), `links` (Table Dynamic Link), `send_reminder` (default **1** → set 0), `notifications` (Table).
Permissions: Desk User (rwc), System Manager (rwcd), All (read).

### Project Update — submittable, `project` reqd, `users` Table Project User, `sent/date/time` read-only; **no free-text field** → not useful for minutes; we use Event + Comments instead.

## Data on the site today
* 1 Project: `PROJ-0001` "Manna IT Developments" (Open, High, 2026-08-01 → 2026-12-31, company Manna Group Headquarters, percent_complete_method Task Completion, users: it@mannarubber.com "Paul sunny", mail@mannarubber.com "Eldhose Alias").
* 15 Tasks: 6 top-level group tasks (is_group=1: Field Sales App, Manna CMMS Application, Research & Development System, Fleet Management System, Label Printing System, Manna HRM) with children; statuses Open/Working/Pending Review; `_assign` holds JSON like `["it@mannarubber.com", "mail@mannarubber.com"]`; several due dates already in the past (overdue candidates). 15 ToDos (assigned_by null, `date` = due).
* 0 Timesheets, 0 Events, 0 Notes, 0 Comments on tasks, **0 Versions** (track_changes off), 0 Property Setters on Task/Project, 0 Notification Logs, 0 Kanban Boards, 0 Task Types, 5 Activity Types, 3 Project Types.
* 55 enabled System Users; 175 active Employees, 13 of them linked to a User (`user_id`). Users holding Projects roles: integration@, itmrppl@gmail.com (Paul), melvinmathew@ (Melvin), it@ (Paul sunny), mail@ (Eldhose Alias — also System Manager). `melvinmathew@mannarubber.com` has **no Employee record linked** (timesheets will need one, or manual-hours fallback).
* 37 User Permissions exist already (Company / Employee / CMMS Plant restrictions for various users) — our app must never touch those; only add/remove `allow = Project` rows it created.
* 20 Custom DocPerm rows already exist for Project/Task/Timesheet (Role Permission Manager was used on 2026-08-22). HR User / HR Manager currently have full write on Task & Project — the Setup wizard must show this and let the admin decide.

## Consequences for the app
1. Target **v16** semantics everywhere; keep v15 compatibility only where free.
2. Due/start are Datetime → support optional due **time** (ClickUp-style); lateness math compares calendar dates.
3. The Setup wizard must (a) add a Projects Manager row on Task, (b) reduce Projects User to read-only on Task/Project (keep report/print/email/share), (c) enable `track_changes` on Task and Project via Property Setter (`doctype_or_field=DocType`, `property=track_changes`, `property_type=Check`, `value=1`), (d) give Projects Manager read on Version and ToDo, (e) optionally restrict members to their projects with User Permissions on Project.
4. Until track_changes is on, extension history relies on the app's own comments — so the app always writes a comment when a due date moves.
5. New tasks must send `status: "Open"` explicitly (no default) and `project`, `company` (copy from project) when available.
6. Project creation must send `naming_series: "PROJ-.####"`, `company` (default the first/only company or `Manna Group Headquarters`), `percent_complete_method`, `is_active: "Yes"`, `status: "Open"`.
7. Meetings: Event needs `event_type: "Public"` (so members can see it), `send_reminder: 0`, `event_category: "Meeting"`, `starts_on`.

## Findings from the ERPNext source research (branch version-16; full detail in docs/reference/erpnext-doctypes.md and erpnext-behaviour.md)
* GitHub `develop` is already 17.0.0-dev. **v16 lives on the `version-16` branch** (erpnext 16.51.x / frappe 16.52.x); the live site is 16.32 / 16.31.
* `Task.status` / `Task.priority` have no JSON default; through the API the first Select option wins → status **Open**, priority **Low** (not Medium). Always send both explicitly.
* In v16 the server fills `completed_on = today()` when a task is saved as Completed (v15 never did). `completed_by` is never filled by the server → the app sets it.
* `exp_end_date` auto-fills from `exp_start_date + expected_time` hours when left empty (v16).
* A child task is **automatically appended to its parent's `depends_on`** (populate_depends_on) and the parent must be `is_group = 1`; so a parent cannot be Completed before all children are Completed/Cancelled, and creating a subtask requires write permission on the parent.
* Saving a task that has an end date **reschedules dependent tasks in the same project** (reschedule_dependent_tasks) — expect expected dates of dependants (incl. group parents with dates) to move.
* `Overdue` is set only by the daily scheduler via db_set (modified unchanged). A client cannot set Overdue unless `exp_end_date` is already past; otherwise it reverts to Open/Working.
* Completing closes all ToDos and empties `_assign`; cancelling clears them too. Historical assignees must come from ToDo rows (status Closed/Cancelled) or from the app's own completion comment.
* `Project.status` Open/Completed is **derived from percent_complete on every save** (non-Manual methods) via a direct db_update that bypasses permissions; only `On hold` and `Cancelled` stick. Manually setting Completed below 100% is refused; completing a project with zero tasks flips `percent_complete_method` to Manual.
* Task/Project `act_start_date`, `act_end_date`, `actual_time` are derived from **submitted Timesheets** and overwritten — the app must not store its own actual dates there.
* Neither Task nor Project has `track_changes` → no Version history until a Property Setter enables it (mechanics still to verify in the frappe research).
* `Project.users` is a **permlevel-1** table: a Projects User can write a Project except the users table (silently dropped). Projects Manager has permlevel-1 write (seen live). Project User rows create a DocShare on the Project and gate portal/email features only; they do not grant task access.
* Projects Manager has no DocPerm on Task or Timesheet in standard JSON; managers rely on also holding Projects User (matches live).
* Timesheet: `employee` optional; `user` read-only (from Employee.user_id or owner); `activity_type` mandatory only at submit when an employee is set; the Employee role can create/edit but not submit. Without an Employee the overlap check keys on the creating user, so one manager logging hours for many people collides unless Projects Settings `ignore_user_time_overlap` is on. In v16 a submitted row with `completed = 1` marks the task Completed.
* Project Update has no text body; it is a scheduler email artefact — not used.
* Default list ordering is `creation desc` in v16 (was `modified desc`) — always pass `order_by` explicitly.
* `mandatory_depends_on` rules (e.g. completed_on when Completed) are Desk-only; the API accepts documents without them.

## System Settings (read via Composio, 2026-10-19)
| setting | value | consequence |
|---|---|---|
| date_format | `dd-mm-yyyy` | Version `data` stores display-formatted values; parse old/new dates in Version diffs with this format |
| time_format | `HH:mm:ss` | |
| number_format | `#,##,###.##` (Indian grouping) | format hours/amounts with en-IN |
| float_precision | 3 | |
| first_day_of_the_week | Sunday | calendar/workload weeks start Sunday |
| apply_strict_user_permissions | 0 | a Project User Permission still shows Tasks with an empty `project` |
| session_expiry | `170:00` (170 h) | |
| allow_error_traceback | 1 | error bodies include `exception`/`exc` |
| enable_scheduler | 1 | the daily Overdue flip runs |
| max_file_size | 0, so the default 25 MB applies | |
| time_zone | Asia/Kolkata | |

Companies (Project.company is **required**): Hi-Tech Rubber Industries (HRI), Manna Group Headquarters (MGHQ, used by PROJ-0001), Manna Rubber Products Private Limited (MRPPL), Manna Treads (MT), Manna Tyre Retreads (MTR), Manna Tyre UAE (MRU, AED). The new-project dialog must offer a company picker defaulting to Manna Group Headquarters.
