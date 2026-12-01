# ERPNext Projects module — server-side behaviour (version-15, diffed against develop / v16)

Research date: 2026-10-18. Every statement below was read from a file fetched in this run; the file,
branch and line numbers are given after each fact as `file (branch) Lx-y`. Downloaded sources live under
`C:\Users\eldho\AppData\Local\Temp\claude\C--Users-eldho\b5d0f4f0-4a99-4e43-9d5e-1aa3cfcdc964\scratchpad\research\src\erpnext-behaviour\`
(`v15\`, `develop\`, `frappe15\`, `hrms\`). Nothing was executed.

## 0. Sources fetched

| Repo / path | Branches | Notes |
|---|---|---|
| `erpnext/projects/doctype/task/task.py`, `task.js`, `task_tree.js`, `task_list.js`, `task_calendar.js`, `task.json`, `task_dashboard.py` | version-15, develop | all 200 OK |
| `erpnext/projects/doctype/project/project.py`, `project.js`, `project.json`, `project_list.js`, `project_dashboard.py` | version-15, develop | |
| `erpnext/projects/doctype/timesheet/timesheet.py`, `timesheet.js`, `timesheet.json`; `timesheet_detail/timesheet_detail.py`, `.json` | version-15, develop | |
| `erpnext/projects/doctype/project_update/project_update.py`, `.js`, `.json` | version-15, develop | |
| `erpnext/projects/doctype/projects_settings/*`, `project_user/*`, `task_depends_on/*` | version-15 (+ develop json/py) | |
| `erpnext/hooks.py`, `erpnext/projects/utils.py`, `erpnext/controllers/queries.py`, `erpnext/templates/pages/projects.py` | version-15 (hooks/utils also develop) | |
| `erpnext/projects/report/*` (all 7 directories, .py/.json/.js) | version-15, develop | directory listings via GitHub contents API |
| `hrms/hr/report/employee_hours_utilization_based_on_timesheet/*`, `hrms/hr/report/project_profitability/*` | version-15, develop | these two reports are NOT in ERPNext |
| `frappe/desk/form/assign_to.py`, `frappe/desk/doctype/todo/todo.py`, `frappe/model/base_document.py`, `frappe/model/document.py`, `frappe/desk/query_report.py`, `frappe/desk/calendar.py`, `frappe/desk/notifications.py`, `frappe/utils/data.py`, `frappe/public/js/frappe/form/dashboard.js` | version-15 | only to settle questions the ERPNext code delegates to Frappe |

`erpnext/projects/doctype/task/task_tree.js` exists in both branches (`task_tree.js (version-15) L1-90`).

---

## 1. `Task.validate` — every rule (version-15)

Call order: `task.py (version-15) L83-96`:
`validate_parent_project → validate_children_project → validate_dates → validate_progress → validate_status → clear_completion_on_reopen → update_depends_on → validate_dependencies_for_template_task → validate_completed_on → set_default_weight → validate_parent_is_group → validate_parent_not_completed → validate_web_form_project_permission`.

| # | Rule | Behaviour | Citation |
|---|---|---|---|
| 1 | Parent's project is inherited / must match | Runs only when `parent_task` is set and `parent_task` or `project` changed. If the task has no `project` it copies `project` and `company` from the parent task; otherwise a mismatch throws "Parent Task {0} is not in Project {1}…". | `task.py (version-15) L248-264` |
| 2 | Cannot move a group out of its children's project | On an existing task whose `project` changed, if any child task (`parent_task = self.name`) has a different project → throw "Task {0} has child tasks in another project…". | `L266-279` |
| 3 | `exp_start_date <= exp_end_date` | `self.validate_from_to_dates("exp_start_date", "exp_end_date")` (Frappe base-class helper; message/exception not fetched). | `L98-99` |
| 4 | `act_start_date <= act_end_date` | same helper for the actual dates. | `L100` |
| 5 | Child end date within parent | If `parent_task` has an `exp_end_date`, child's `exp_end_date` must be `<=` it, else `report_date_conflict(...)`. There is **no** start-date check against the parent (the method is `validate_parent_expected_end_date`; no `validate_parent_expected_dates` exists). | `L109-124` |
| 6 | Task dates within project window | For `exp_start_date` and `exp_end_date`: each must not be after `Project.expected_end_date` nor before `Project.expected_start_date` (only the bounds the project actually has). Skipped in tests. | `L126-160` |
| 7 | How date conflicts are reported | `report_date_conflict`: if the doc is new or one of the named fields changed → `frappe.throw(..., frappe.exceptions.InvalidDates)`; if unchanged → silently returns; if `flags.rescheduled` (set by `reschedule_dependent_tasks`) → only `frappe.msgprint` "Schedule Conflict" (orange). | `L162-175` |
| 8 | Progress bounds | `0 <= progress <= 100` else throw "Progress % for a task must be between 0 and 100." | `L193-195` |
| 9 | Completed ⇒ progress 100 | `if self.status == "Completed": self.progress = 100` | `L197-198` |
| 10 | Template status | `is_template` ⇒ status forced to `"Template"`. (v15 does **not** reset a non-template task that carries status Template; develop does, see §11.) | `L178-179` |
| 11 | Manual "Overdue" is refused unless really overdue | If `status == "Overdue"` and `exp_end_date` is empty or not `< today` → status becomes `"Working"` if `actual_time` else `"Open"`. | `L180-181` |
| 12 | Dependencies must be done before completing | On a status **change** to `Completed` (`self.status != self.get_db_value("status")`), every row in `depends_on` must point to a task whose status is `Completed` or `Cancelled`, else throw "Cannot complete task {0} as its dependant task {1} are not completed / cancelled." | `L182-189` |
| 13 | Completing closes assignments (already in validate) | Same branch then calls `close_all_assignments(self.doctype, self.name)` (no `ignore_permissions` in v15 → Frappe does `frappe.get_doc(doctype, name).check_permission()` = read permission, `assign_to.py (frappe version-15) L212-216`, `document.py L225-228`). | `L191` |
| 14 | Reopening clears completion data | If the status before save was `Completed` and the new status is neither `Completed` nor `Cancelled`: `completed_on = None`, `completed_by = None`, and `progress = 0` unless `progress` itself was changed in the same save. | `L200-208` |
| 15 | Template tasks: parent and dependencies must be templates | If `is_template`: `parent_task` must be a template task; every `depends_on.task` must be a template task. | `L210-232` |
| 16 | `completed_on` not in the future | `completed_on > today` → throw "Completed On cannot be greater than Today". No other server validation of `completed_on`/`completed_by` (nothing makes them mandatory server-side, see §4). | `L234-236` |
| 17 | Default task weight | If `type` set and (`task_weight` is None or only `type` changed) → `task_weight = Task Type.weight`. | `L104-107` |
| 18 | Parent must be a group | `parent_task` must have `is_group = 1`, else `ParentIsGroupError`. | `L238-246` |
| 19 | No open task under a completed parent | If `parent_task` changed and the parent's status is `Completed` and this task is not Completed/Cancelled → throw. | `L281-293` |
| 20 | `depends_on_tasks` denormalised | `depends_on_tasks` = comma-joined, de-duplicated task names from `depends_on`, trailing comma included (`"TASK-A,TASK-B,"`). | `L295-300` |
| 21 | Web-form project permission | Only when `frappe.flags.in_web_form` (not set for REST): creator must have write on the Project or be in `Project User`. Irrelevant for `/api/resource`. | `L399-421` |

Not in validate but relevant: `progress` is a `Percent` field, `status` options are `Open, Working, Pending Review, Overdue, Template, Completed, Cancelled` (`task.json (version-15) L113-121`); `exp_start_date`/`exp_end_date` are **Date** in v15 (`task.json L157-158, L183-184`) and **Datetime** in develop (`develop/task.json L165-166, L193-194`).

---

## 2. Task hooks: `on_update`, `on_trash`, `after_delete` (no `after_insert` exists)

`on_update` order: `update_nsm_model → check_recursion → remove_from_previous_parent_depends_on → reschedule_dependent_tasks → update_project → update_previous_project → unassign_todo → populate_depends_on` (`task.py (version-15) L305-313`). There is **no** `after_insert`/`before_insert`/`before_save` in Task (grep of the file).

| Hook step | What it does | Citation |
|---|---|---|
| `update_nsm_model` | `frappe.utils.nestedset.update_nsm(self)` – maintains `lft/rgt` (Task is a NestedSet, `nsm_parent_field = "parent_task"`). | `L75, L302-303` |
| `check_recursion` | BFS over `Task Depends On` in both directions (`task→parent`, `parent→task`); if it reaches `self.name` → `CircularReferenceError` "Circular Reference Error". Depth cap: stops after 15 iterations. Skipped when `flags.ignore_recursion_check`. | `L346-365` |
| `remove_from_previous_parent_depends_on` | If `parent_task` changed, removes this task's row from the **old parent's** `depends_on` table and saves the old parent with `ignore_permissions=True`. | `L432-445` |
| `reschedule_dependent_tasks` | `end_date = exp_end_date or act_end_date`; if none or `flags.ignore_reschedule` → return. Finds `Task Depends On` rows with `task = self.name` whose `parent != self.parent_task` (i.e. every task that depends on this one, except this task's own group parent), restricted to the **same project**. Each such task that has both exp dates, `exp_start_date < end_date` and status in (`Open`, `Working`, `Overdue`) is shifted: new `exp_start_date = end_date + 1 day`, `exp_end_date = new start + old duration`; saved with `flags.ignore_recursion_check`, `flags.rescheduled` and `ignore_permissions=self.flags.ignore_permissions` (False for a normal REST save → the caller needs write permission on the dependents). | `L367-397` |
| `update_project` | `frappe.get_cached_doc("Project", self.project).update_project()` unless `flags.from_project`. `Project.update_project` = `update_percent_complete(); update_costing(); db_update()` → direct DB write, no Project permission check, no Project.validate. | `L337-339`; `project.py (version-15) L205-209` |
| `update_previous_project` | If `project` changed, the previous project is recalculated too. | `L341-344` |
| `unassign_todo` | `status == "Completed"` → `close_all_assignments(doctype, name)` (ToDo status → `Closed`); `status == "Cancelled"` → `clear(doctype, name)` (ToDo status → `Cancelled`). | `L315-319`; `assign_to.py (frappe version-15) L159-178, L244-266` |
| `populate_depends_on` | If `parent_task` set: loads the parent, and if this task is not already in the parent's `depends_on`, appends `{task: self.name, subject: self.subject}` and `parent.save()` (**no** `ignore_permissions` → creator of a subtask needs write permission on the parent task). Consequence: a group task "depends on" all its children, so rule 12 means a group cannot be completed until all children are Completed/Cancelled. | `L423-430` |
| `on_trash` | Refuses deletion if any task has `parent_task = self.name` ("Child Task exists for this Task…"); removes itself from the parent's `depends_on`; updates NSM. | `L447-452` |
| `after_delete` | `update_project()` (recalculates % complete / costing). | `L454-455` |

### Does completing a task wipe `_assign`?

Yes. `close_all_assignments` sets each open ToDo (`status not in (Cancelled, Closed)`) for the task to `Closed` via `set_status` (`assign_to.py (frappe version-15) L159-178, L212-241`). Saving the ToDo runs `ToDo.on_update → update_in_reference`, which rewrites the reference document's `_assign` column to the JSON list of **still-open** allocations (`status not in ("Cancelled","Closed")`) or `""` when none remain (`todo.py (frappe version-15) L87-120`). So after completion `Task._assign` is empty; the historical assignee survives only as `ToDo` rows with `reference_type="Task"`, `reference_name=<task>`, `status="Closed"` (`allocated_to`, `assigned_by`, `date`). Cancelling a task does the same with status `Cancelled`. `set_status` also emits `notify_assignment` (`L233`). The `close_all_assignments` call in `validate_status` happens **before** the save (`L191`), `unassign_todo` repeats it after (`L317`); the second call is a no-op because no open ToDo remains.

---

## 3. `set_tasks_as_overdue`

`task.py (version-15) L510-520`:

```python
def set_tasks_as_overdue():
    tasks = frappe.get_all("Task", filters={"status": ["not in", ["Cancelled", "Completed", "Template"]]},
                           fields=["name", "status", "review_date"])
    for task in tasks:
        if task.status == "Pending Review":
            if getdate(task.review_date) > getdate(today()):
                continue
        frappe.get_doc("Task", task.name).update_status()
```

`update_status` (`L457-463`): if `status not in ("Cancelled","Completed")` and `exp_end_date` set and `exp_end_date < today` → `db_set("status", "Overdue", update_modified=False)` then `update_project()`. `db_set` bypasses `validate`/`on_update` (no reschedule, no ToDo change, `modified` untouched, and no Version even if tracking were on).

* Statuses that can be flipped: `Open`, `Working`, `Pending Review`, and `Overdue` itself (re-set). `Pending Review` is skipped only while `review_date > today`; an empty `review_date` evaluates to today (`getdate(None)` returns today's date, `frappe/utils/data.py (version-15) L85-93`) so it is **not** skipped.
* Scheduled in `daily_maintenance` (`hooks.py (version-15) L449` inside `scheduler_events`), i.e. once a day; identical in develop (`hooks.py (develop) L529`).
* Nothing ever flips a task back from Overdue automatically except a save that goes through `validate_status` (§1 rule 11) with a non-past `exp_end_date`.
* Develop: same scheduler, `update_status` uses an `is_overdue` property (`getdate(exp_end_date) < getdate()`), and `validate_status` uses the same property (`task.py (develop)` diff hunks at `validate_status`/`update_status`).

---

## 4. Does the server auto-set `completed_on`, `completed_by`, `act_start_date`, `act_end_date`?

| Field | version-15 | develop (v16) |
|---|---|---|
| `completed_on` | **Never set** by `task.py`; only cleared on reopen (`task.py (version-15) L200-208`) and validated not-in-future (`L234-236`). `task.js` never touches it (`task.js (version-15) L1-71`). `task.json` has `"mandatory_depends_on": "eval: doc.status == \"Completed\""` on it (`task.json (version-15) L390-393`) — Frappe evaluates that **only in the browser**: the server mandatory check loops over `meta.get("fields", {"reqd": ("=", 1)})` only, and the string `mandatory_depends_on` does not occur in `base_document.py` or `document.py` (`base_document.py (frappe version-15) L739-786`, `document.py L946-967`, grep count 0). ⇒ A REST client can complete a task without `completed_on`; the Delayed Tasks Summary then reports `delay = 0` for it (§10). | Auto-set: in `validate_status`, on the transition to Completed, `if not self.completed_on: self.completed_on = today()` with the comment "the form asks for it, but the list's bulk action and the Kanban board don't" (`task.py (develop)` diff, `validate_status`). |
| `completed_by` | Never set anywhere (py or js) in either branch; plain `Link → User`, `no_copy` (`task.json (version-15) L364-368`). Cleared on reopen (`L206`). | same |
| `act_start_date`, `act_end_date`, `actual_time`, `total_costing_amount`, `total_billing_amount` | Set **only** by `Task.update_time_and_costing` from submitted `Timesheet Detail` rows (`min(from_time)`, `max(to_time)`, `sum(hours)`, sums of amounts, `docstatus=1`), and that method also flips `Open → Working` (`task.py (version-15) L321-335`). It is called from `Timesheet.update_task_and_project` on submit and on cancel, followed by `task.save(ignore_permissions=True)` (`timesheet.py (version-15) L164-169, L182-189`). All four are `read_only: 1`, `no_copy: 1` in the schema (`task.json (version-15) L245-258, L265-271`). | Same source; amounts switch to `base_*` sums and the `Open → Working` line is removed; the status is instead computed by `timesheet.get_task_status` (§7 / §11). |

Quote (v15):

```python
def update_time_and_costing(self):
    tl = frappe.db.sql("""select min(from_time) as start_date, max(to_time) as end_date,
        sum(billing_amount) as total_billing_amount, sum(costing_amount) as total_costing_amount,
        sum(hours) as time from `tabTimesheet Detail` where task = %s and docstatus=1""", self.name, as_dict=1)[0]
    if self.status == "Open":
        self.status = "Working"
    self.total_costing_amount = tl.total_costing_amount
    self.total_billing_amount = tl.total_billing_amount
    self.actual_time = tl.time
    self.act_start_date = tl.start_date
    self.act_end_date = tl.end_date
```
(`task.py (version-15) L321-335`)

Consequence for the SPA: "actual" dates on a Task mean *timesheet* dates. To record *when a task was really finished* and *who finished it*, the SPA must write `completed_on` (and `completed_by`) itself in the same PUT that sets `status = "Completed"`; otherwise, in v15, both stay empty.

---

## 5. Project

### 5.1 Lifecycle hooks

| Hook | Behaviour | Citation |
|---|---|---|
| `onload` | `__onload.activity_summary` = hours grouped by `activity_type` from `Timesheet Detail` (`docstatus < 2`) for this project. | `project.py (version-15) L80-91` |
| `validate` | `control_access_for_project_users()` (only for existing docs) → `send_welcome_email()` → `update_costing()` → `update_percent_complete()` → `validate_from_to_dates(expected_start_date, expected_end_date)` → `validate_from_to_dates(actual_start_date, actual_end_date)`. **No** `validate_project_name` method exists in either branch (grep); `project_name` is `reqd: 1, unique: 1` in the schema (`project.json (version-15) L70-75`). | `L96-103` |
| `after_insert` | `copy_from_template()`; if `sales_order` set: back-links the Sales Order's `project`, recomputes `total_sales_amount` and `db_set`s it; `control_access_for_project_users()`. | `L211-217` |
| `on_update` | **Does not exist** (grep `def on_update` in `project.py` v15 and develop: none). Welcome email + sharing happen in `validate`/`after_insert`. | — |
| `on_trash` | Clears `project` on Sales Orders pointing here. | `L219-220` |
| `after_rename` | Fixes `copied_from` if it pointed at the old name. | `L371-373` |
| `update_project` ("Called externally by Task") | `update_percent_complete(); update_costing(); db_update()`. | `L205-209` |

### 5.2 `update_percent_complete` — formulas and status side effects (`project.py (version-15) L222-260`)

| Step | Rule |
|---|---|
| 0 | If `status == "Completed"` and the project has **no tasks** → `percent_complete_method = "Manual"`, `percent_complete = 100` (L223-228). |
| Manual | If `status == "Completed"` → `percent_complete = 100`; else `percent_complete` must be within 0..100 or throw "% Complete must be between 0 and 100"; then **return** — status is never auto-changed and `validate_completed_status` is **not** applied (L230-235). |
| total = count of tasks in project | If 0 → `percent_complete = 0` (L237-240). |
| Task Completion (or empty method) | `percent_complete = round(count(status in ('Cancelled','Completed')) / total * 100, 2)` (L242-250). |
| Task Progress | `percent_complete = round(average over tasks of (100 if status in (Completed, Cancelled) else progress), 2)`; weights all 1 (L252-253, L276-288). |
| Task Weight | Same average weighted by `task_weight`; falls back to equal weights when the weights sum to 0 (L276-288). |
| Status guard | If `status in ("Cancelled", "On hold")` → return, status untouched (L255-257). |
| `validate_completed_status` | If a **saved** doc exists, its status was not Completed, the new status is Completed and `percent_complete < 100` → throw "Project {0} is only {1} complete. Complete or cancel its tasks first." (L259, L262-274). In the `update_project` path (from Task) `get_doc_before_save()` is None, so this is skipped. |
| Auto status | `self.status = "Completed" if self.percent_complete == 100 else "Open"` (L260). ⇒ for non-Manual methods the project becomes **Completed automatically** when all tasks are Completed/Cancelled (triggered by a task save, through `Task.update_project`) and **reverts to Open** automatically when a task is reopened. |

`is_active` (`Select Yes/No`, `project.json (version-15) L100-105`) has **no server logic** in `project.py` (only the type annotation at L54); it is a search field (`project.json L601`) and a filter in the Project Summary report JS (`project_summary.js (version-15) L14-20`, default "Yes"). The Project link search (`erpnext.controllers.queries.get_project_name`) filters by `status not in (Completed, Cancelled, On hold)`, not by `is_active` (`controllers/queries.py (version-15) L302`).

### 5.3 `update_costing` — where actual dates/time come from (`project.py (version-15) L290-316`)

From submitted `Timesheet Detail` rows with `project = self.name`: `actual_start_date = min(from_time)`, `actual_end_date = max(to_time)`, `actual_time = sum(hours)`, `total_costing_amount = sum(costing_amount)`, `total_billable_amount = sum(billing_amount)` (L294-311). Then `update_purchase_costing` (submitted Purchase Invoice Items, L331-333, L852-862), `update_sales_amount` (submitted Sales Orders `base_net_total`, L335-342), `update_billed_amount` (Sales Invoice (Item) `base_net_amount`, L344-369), `calculate_gross_margin` (L318-329). Because `validate` calls `update_costing`, **every Project save overwrites `actual_start_date`/`actual_end_date`/`actual_time`** from timesheets; they are `read_only` in the schema (`project.json (version-15) L241-262`). The SPA cannot store its own "actual" project dates there.

### 5.4 Users, welcome email, access control

* `send_welcome_email` (L375-395): for each `users` row with `welcome_email_sent == 0` whose User is enabled and has an email → `frappe.sendmail(subject="Project Collaboration Invitation")`, then `welcome_email_sent = 1`. Runs on **every validate** (new rows get mailed on the save that adds them).
* `control_access_for_project_users` (L397-423): computes added/removed users against `get_doc_before_save()` and calls `frappe.share.add_docshare(doctype, name, user=user)` / `frappe.share.remove(...)` — i.e. it creates **DocShare** records on the Project (not User Permissions, and not on the project's Tasks). Share level (read/write) is whatever `add_docshare`'s defaults are (not fetched → unverified).
* `get_users_for_project` (L507-532) is a `@frappe.whitelist()` + `@frappe.validate_and_sanitize_search_inputs` link-search query: enabled Users excluding Guest/Administrator, matched on `searchfield`/`full_name`, ordered by relevance; signature `(doctype, txt, searchfield, start, page_len, filters)`.
* `Project User` child fields: `user` (reqd), `email`/`full_name`/`image` fetched from User, `welcome_email_sent`, `view_attachments`, `hide_timesheets`, `project_status` (Text) (`project_user.json (version-15)`).
* `hide_timesheets` / `view_attachments` are consumed **only by the website portal page** `erpnext/templates/pages/projects.py (version-15) L21-25, L104-107`: a portal user listed in `Project User` with `hide_timesheets` cannot load the project's timesheets, and sees attachments only with `view_attachments`. No effect on `/api/resource`.

### 5.5 Progress-collection emails (`collect_progress` flow)

| Function | Schedule (`hooks.py (version-15)`) | Behaviour | Citation |
|---|---|---|---|
| `hourly_reminder` | `hourly` (L430) | Projects with `collect_progress=1, frequency="Hourly", status="Open"`; if now is between `from_time`/`to_time` (window may cross midnight) → `send_project_update_email_to_users`. | `project.py (version-15) L541-555, L656-663` |
| `project_status_update_reminder` | `hourly_maintenance` (L438) | Runs `daily_reminder`, `twice_daily_reminder`, `weekly_reminder`: for frequency Daily/Twice Daily/Weekly, counts send-times already passed today minus today's existing Project Updates (`get_due_project_updates`) and sends the missing ones (weekly only on `day_to_send`). | `L558-598` |
| `send_project_update_email_to_users(project)` | called by the above | Returns if today is a holiday on the project's `holiday_list` or the project has no `users`. Inserts a **Project Update** `{project, sent: 0, date: today, time: nowtime, naming_series: "UPDATE-.project.-.YY.MM.DD.-.####"}` and emails all enabled project users `doc.message`/`doc.subject` with `reference_doctype/name = Project Update` and `reply_to` = default incoming Email Account. | `L666-694` |
| `collect_project_status` | `hourly_maintenance` (L437) | For every Project Update with `date = today, sent = 0`: reads received `Communication`s referencing it, parses each reply (`EmailReplyParser`, markdown→HTML, sanitised, linkified), maps sender email → User, and appends `{user, full_name, image, project_status}` rows to the update's `users` table (de-duplicated against rows already present), saved with `ignore_permissions`. | `L697-751` |
| `send_project_status_email_to_users` | `daily_maintenance` (L457) | For every Project Update with `date = yesterday, sent = 0`: emails the project's users the `daily_project_summary` template ("Daily Project Summary for {name}") built from `doc.users`, then `db_set("sent", 1)`. | `L754-773` |
| `update_project_sales_billing` | `daily_maintenance` (L456) | Depending on `Selling Settings.sales_update_frequency` (Each Transaction → skip; Monthly → only on the 1st; else daily) **re-saves every non-cancelled Project** (`frappe.get_doc(...).save()`), which re-runs validate (welcome emails, costing, percent complete, status auto-flip). | `L776-785` |

### 5.6 Templates, duplication, status, dashboard

* `copy_from_template` (L105-129, run from `after_insert`): if `project_template` set and the project has no tasks: `expected_start_date` defaults to today and `project_type` to the template's — in v15 these two defaults are set on the in-memory doc **after insert and not persisted** (develop adds `db_set` for both, `project.py (develop)` diff of `copy_from_template`). Each template task becomes a Task with `status="Open"`, `exp_start_date = expected_start_date + task.start days` moved forward past holidays, `exp_end_date = start + task.duration days` moved past holidays, copying subject/description/weight/type/issue/is_group/color/priority and `template_task` (L131-166). Then `dependency_mapping` re-creates `depends_on` rows and `parent_task` links between the copies (L168-192).
* `create_duplicate_project(prev_doc, project_name)` — `@frappe.whitelist()`; v15 requires `prev_doc` as a JSON **string** (`json.loads`, L606), read permission on the source, a different `project_name`; copies the doc with `name = project_name`, `project_template = ""`, inserts, copies all tasks (`copy_tasks`, parents and dependencies remapped, L630-653) and finally `db_set("project_template", …)` (L601-627). Develop accepts str or dict (`frappe.parse_json`) and is `methods=["POST"]`.
* `set_project_status(project, status)` — whitelisted; `status` must be `Completed` or `Cancelled`; needs write on the project; walks the project's tasks that are not already in that status **in dependency order** (`graphlib.TopologicalSorter` over `Task Depends On`, L821-833) and saves each with the status, `flags.ignore_reschedule = True`, `ignore_permissions=True`; then sets and saves the project (L800-818). Because it goes through `Task.save`, in v15 `completed_on` stays empty for all those tasks (§4) and ToDos get closed (§2).
* `create_kanban_board_if_not_exists(project)` — whitelisted, read permission; v15 creates a Kanban Board named `project_name` on Task by `status` filtered on the project if none with that name exists, returns `True` (L788-797). Develop returns the board name and detects an existing board by its filter on the project (`project.py (develop)` diff).
* `update_costing_and_billing(project)` — whitelisted, write permission; recomputes costing and `db_update()` (L865-870).
* `get_cost_center_name(project)` — whitelisted, needs `select` permission (L535-538).
* `get_timeline_data(doctype, name)` (L426-439): per-day count of `Timesheet Detail` rows (`from_time` within last year, `docstatus < 2`) keyed by unix timestamp → the form heatmap. It is **not whitelisted**; the desk reaches it through `frappe.desk.notifications.get_open_count(doctype, name, items)` which calls `module.get_timeline_data` when the doctype module defines it (`notifications.py (frappe version-15) L244-252, L309-312`; `dashboard.js L430-441`).
* `project_dashboard.py (version-15) L1-19`: `heatmap: True`, `fieldname: "project"`, transactions: Project → Task, Timesheet, Issue, Project Update; Material → Material Request, BOM, Stock Entry; Sales → Sales Order, Delivery Note, Sales Invoice; Purchase → Purchase Order, Purchase Receipt, Purchase Invoice; Manufacture → Work Order. `task_dashboard.py`: Activity → Timesheet (`fieldname: "task"`). `timesheet_dashboard.py`: References → Sales Invoice (`fieldname: "time_sheet"`).
* `project.js (version-15) L1-228` only wires buttons (Duplicate, Update Costing and Billing, Set Project Status dialog → `set_project_status`, Gantt route, Kanban via `create_kanban_board_if_not_exists`) and defaults `subject` client-side when `collect_progress` is ticked (L206-210). No server rules live in it.

---

## 6. Project Update

* Controller is empty: `class ProjectUpdate(Document): pass` (`project_update.py (version-15) L9-29`). No validate/on_submit logic.
* Schema (`project_update.json (version-15)`): `is_submittable: 1`, `track_changes: 1`, `autoname: naming_series` with `naming_series` Data default `"PROJ-UPD-.YYYY.-"`; fields `project` (Link, **reqd**), `sent` (Check, read_only), `date` (Date, read_only), `time` (Time, read_only), `users` (Table → Project User: `user` reqd, `project_status` Text, fetched name/email/image), `amended_from`. Permissions block shows role `Projects User` with create/delete/read/submit/write (grep showed the first role block only; other roles unverified).
* Client script sets `naming_series = "UPDATE-.project.-.YY.MM.DD.-.####"` on load and stamps `time`/`date` on validate (`project_update.js (version-15) L7-14`) — client-side only.
* Creation path in the product: only `send_project_update_email_to_users` inserts them (§5.5, `project.py (version-15) L672-681`); replies are collected hourly into `users[].project_status`; the next day's `send_project_status_email_to_users` mails the summary and sets `sent = 1`.
* The whitelisted `daily_reminder()` (`project_update.py (version-15) L32-53`) is legacy: it selects `progress, progress_details` from `tabProject Update`, columns that do not exist in the v15 schema (field list above), and mails every project's users; in develop both functions are re-exported from `erpnext.deprecation_dumpster` (`project_update.py (develop) L8, L34-35`). Do not call it.
* As a "meeting minutes" record: it offers only `project`, `date`, `time`, a per-user `project_status` text per row and submit/cancel semantics; no free-text body of its own. Caveat: the schedulers act on any Project Update with `sent = 0` — hourly reply collection (harmless) and, the following day, an email of its `users` rows to all `Project.users` followed by `sent = 1` (`L754-773`). Whether a REST insert can pre-set the read-only `sent`/`date`/`time` fields is unverified (Frappe `read_only` enforcement not checked).

---

## 7. Timesheet

### 7.1 Validate (`timesheet.py (version-15) L78-87`)

Order: `set_status → set_user → validate_dates → calculate_hours → validate_time_logs → update_cost → calculate_total_amounts → calculate_percentage_billed → set_dates`.

| Rule | Behaviour | Citation |
|---|---|---|
| Employee required? | **No.** `employee` is an optional Link (`timesheet.json (version-15) L104-108`, no `reqd`). Only `naming_series` (L60-64) and `time_logs` (L160-164) are `reqd: 1` on Timesheet; **no field** of Timesheet Detail is `reqd` (`timesheet_detail.json (version-15)`, no `reqd` key on any field). | |
| `user` | `user = Employee.user_id if employee else owner` — always overwritten server-side (`read_only` in schema, L133-138). | `L149-150` |
| Hours from times | `hours = time_diff_in_hours(to_time, from_time)` whenever both are set (overrides a supplied `hours`). | `L89-92` |
| `to_time` from hours | `set_to_time`: if `from_time` and `hours` → `to_time = from_time + hours` (when it differs by ≥1s). | `L221-227` |
| Negative / inverted | `hours < 0` → throw; `to_time < from_time` → throw "To date cannot be before from date". | `L200-205` |
| Overlap | `validate_overlap_for("user", …, self.user, Projects Settings.ignore_user_time_overlap)` and `("employee", …, self.employee, …ignore_employee_time_overlap)`: throws `OverlapError` "Row {0}: From Time and To Time of {1} is overlapping with {2}" if another non-cancelled timesheet (`docstatus < 2`) with the same `user`/`employee` has a row overlapping the interval, or if two rows of this timesheet overlap. Skipped when the value is empty or the toggle is on. Projects Settings fields: `ignore_user_time_overlap`, `ignore_employee_time_overlap`, `fetch_timesheet_in_sales_invoice`, all default 0 (`projects_settings.json (version-15)`). | `L229-310` |
| Project from task | `data.project = data.project or Task.project`. | `L234-235` |
| Parent project | If `parent_project` set, each row's `project` must equal it, else throw. (v15 does **not** check that the row's task belongs to the row's project; develop adds `validate_task_project`.) | `L237-243` |
| Activity Type | Disabled Activity Type → throw. | `L215-219` |
| Costing | `update_cost`: billing hours default to `hours` when billable (warning if billing_hours > hours), rates looked up only when `activity_type` is set **and** a rate is missing (`Activity Cost` for employee+activity → employee-less Activity Cost → `Activity Type` defaults; currency conversion throws only if no exchange rate exists), amounts = rate × hours; base amounts × `exchange_rate` (default 1). Rates are **not required**: without Activity Type the amounts are simply 0. | `L312-343, L566-600` |
| Totals | `total_hours`, `total_billable_hours/amount`, `total_costing_amount`, `total_billed_*` (billed = rows with `sales_invoice`), `per_billed`. | `L94-122` |
| Dates | `start_date`/`end_date` = min/max of the rows' `from_time`/`to_time` dates (`docstatus < 2`); an empty `from_time` counts as today because `getdate(None)` returns today (`frappe/utils/data.py (version-15) L92-93`). | `L152-158` |

### 7.2 Status lifecycle

`set_status` (`L137-147`): base status from `docstatus` → `{"0": "Draft", "1": "Submitted", "2": "Cancelled"}`; then `Billed` if `per_billed >= 100`, `Partially Billed` if `0 < per_billed < 100`, `Completed` if `sales_invoice` is set. `status` is `read_only` (`timesheet.json L89-96`). `before_cancel` recomputes it (`L161-162`). `Payslip` exists in the options but nothing in these files sets it.

### 7.3 Submit / cancel requirements and effects

* `on_submit` → `validate_mandatory_fields()` then `update_task_and_project()` (`L167-169`). `validate_mandatory_fields` (`L171-180`): per row, throws if **both** `from_time` and `to_time` are empty, if `activity_type` is empty **and the timesheet has an employee**, or if `hours == 0`.
* `on_cancel` → `update_task_and_project()` (`L164-165`).
* `update_task_and_project` (`L182-198`): for each distinct `task` → `task.update_time_and_costing()` + `task.save(ignore_permissions=True)` (writes `actual_time`, `act_start_date`, `act_end_date`, amounts, `Open → Working`; the save runs full Task validate/on_update, incl. reschedule and project update); for each distinct `project` → `project_doc.update_project()` + `project_doc.save(ignore_permissions=True)` (full Project validate: welcome emails, costing, % complete, auto status).
* Draft save with only `task` + `hours`: allowed by the rules above (no `reqd` on rows; `from_time` only needed at submit; `project` auto-filled from the task; overlap check is a no-op without times). Not inferred further than the code shows.
* `docstatus 0 → 1` is the normal Frappe submit (`is_submittable: 1`, `timesheet.json L311`). After submit v15 has no `on_update_after_submit` (develop adds one, §11).

### 7.4 Whitelisted Timesheet functions — see §8.

---

## 8. `@frappe.whitelist()` functions usable by a client (version-15)

All are called as `POST /api/method/<dotted.path>` (GET also accepted in v15; develop restricts the ones marked POST-only). Link-search queries (marked *search*) take `(doctype, txt, searchfield, start, page_len, filters)` and are decorated with `@frappe.validate_and_sanitize_search_inputs`.

| Dotted path | Signature | What it does / permission | Citation |
|---|---|---|---|
| `erpnext.projects.doctype.task.task.check_if_child_exists` | `(name)` | read on the task; returns list of HTML links of child tasks. | `task.py (version-15) L466-471` |
| `…task.task.get_project` | *search* | Project link search (name + search fields, user match conditions). | `L474-498` |
| `…task.task.set_multiple_status` | `(names: JSON list str, status)` | `task.status = status; task.save()` for each (full validate → dependency rule, assignments). POST-only in develop. | `L501-507` |
| `…task.task.make_timesheet` | `(source_name, target_doc=None, ignore_permissions=False)` | Returns an **unsaved** Timesheet doc mapped from the task: `parent_project`, one `time_logs` row `{hours: actual_time, completed: status=="Completed", project, task}`. | `L523-546` |
| `…task.task.get_children` | `(doctype, parent, task=None, project=None, is_root=False)` | Tree nodes via `frappe.get_list` (permission-aware): `[{value: name, title: subject, expandable: is_group}]`; `task` → children of that task; `parent` (not root) → children of `parent`; else root tasks (`parent_task` empty); optional `project` filter; `docstatus < 2`; ordered by name. | `L549-572` |
| `…task.task.add_node` | `()` — reads `frappe.form_dict` (`doctype`, `subject` as name field, `parent_task`, `project`, …) via `frappe.desk.treeview.make_tree_args` | Inserts a Task; `parent_task` of `"All Tasks"` or equal to the project is treated as root. POST-only in develop. | `L575-586` |
| `…task.task.add_multiple_tasks` | `(data: JSON list of {subject}, parent, project=None)` | Inserts one Task per subject under `parent` (or as project roots when `parent in ("All Tasks", project)`), project taken from the parent task otherwise. POST-only in develop. | `L589-604` |
| `erpnext.projects.doctype.project.project.get_users_for_project` | *search* | Enabled users excluding Guest/Administrator. | `project.py (version-15) L507-532` |
| `…project.project.get_cost_center_name` | `(project)` | `select` permission; returns `cost_center`. | `L535-538` |
| `…project.project.create_duplicate_project` | `(prev_doc: JSON str, project_name)` | See §5.6. POST-only in develop. | `L601-627` |
| `…project.project.create_kanban_board_if_not_exists` | `(project)` | See §5.6. | `L788-797` |
| `…project.project.set_project_status` | `(project, status)` | See §5.6. POST-only in develop. | `L800-818` |
| `…project.project.update_costing_and_billing` | `(project=None)` | write; recompute costing. | `L865-870` |
| `erpnext.projects.doctype.project_update.project_update.daily_reminder` | `()` | Legacy, references non-existent columns (§6). | `project_update.py (version-15) L32-53` |
| `erpnext.projects.doctype.timesheet.timesheet.get_projectwise_timesheet_data` | `(project=None, parent=None, from_time=None, to_time=None)` | Submitted, billable, un-invoiced Timesheet Detail rows the user may read (filtered through `frappe.get_list` of Timesheet and Project). | `timesheet.py (version-15) L346-394` |
| `…timesheet.timesheet.get_timesheet_detail_rate` | `(timelog, currency)` | Billing amount of one row converted to `currency`. | `L397-430` |
| `…timesheet.timesheet.get_timesheet` | *search* | Submitted/Payslip timesheets with billable amount (optional `filters.project`). | `L433-465` |
| `…timesheet.timesheet.get_timesheet_data` | `(name, project=None)` | `{billing_hours, billing_amount, timesheet_detail}` for invoicing. | `L468-486` |
| `…timesheet.timesheet.make_sales_invoice` | `(source_name, item_code=None, customer=None, currency=None)` | Unsaved Sales Invoice from un-billed billable rows. | `L489-543` |
| `…timesheet.timesheet.get_activity_cost` | `(employee=None, activity_type=None, currency=None)` | `{costing_rate, billing_rate}`; needs read on Timesheet and select/read on Activity Type (and Employee). | `L546-563` |
| `…timesheet.timesheet.get_events` | `(start, end, filters=None)` | Calendar/Gantt rows from Timesheet Detail (`name`, `status`=docstatus, `parent`, `start_date`=from_time, `end_date`=to_time, `hours`, `activity_type`, `project`, `title` "TS-… (n hrs)") for `docstatus < 2` timesheets overlapping `[start, end]`, plus Timesheet user-permission match conditions; `filters` is passed to `json.loads`, so send a JSON string. | `L603-629` |
| `erpnext.projects.utils.query_task` | *search* | `[name, subject]` of Tasks, with Task match conditions. | `utils.py (version-15) L10-32` |
| `erpnext.templates.pages.projects.get_task_html` / `get_timesheet_html` | `(project, start=0, item_status=None)` / `(project, start=0)` | Portal HTML fragments; require project read (or website permission) and, for timesheets, a `Project User` row without `hide_timesheets`. | `templates/pages/projects.py (version-15) L60-73, L101-113` |

Frappe endpoints the Task views rely on (read for completeness):

| Dotted path | Signature | Citation |
|---|---|---|
| `frappe.desk.calendar.get_events` | `(doctype, start, end, field_map: JSON str, filters: JSON str=None, fields=None)` → `frappe.get_list(doctype, fields, filters + [start_field ifnull '0001-01-01' <= end, end_field ifnull '2199-12-31' >= start])` — tasks **without** dates always match. The Task calendar/Gantt uses `field_map = {start: exp_start_date, end: exp_end_date, id: name, title: subject, allDay, progress}` and `gantt: true`. | `calendar.py (frappe version-15) L33-68`; `task_calendar.js (version-15) L4-23` |
| `frappe.desk.query_report.run` | `(report_name, filters=None, user=None, ignore_prepared_report=False, custom_columns=None, is_tree=False, parent_field=None, are_default_filters=True) -> dict`, `@frappe.read_only()`. | `query_report.py (frappe version-15) L245-266` |
| `frappe.desk.form.assign_to.add` | `(args={assign_to: [users], doctype, name, description?, priority?, date?, assigned_by?, assignment_rule?})`: per user, checks the caller's permission on the document, skips users who already have an Open ToDo, inserts a ToDo (`status: Open`, default description "Assignment for {doctype} {name}"), shares the doc with the assignee if they lack permission (unless sharing is disabled → throw), notifies; returns the open assignments. `remove(doctype, name, assign_to)` → ToDo Cancelled; `close(doctype, name, assign_to)` → only the assignee may close; `add_multiple`, `remove_multiple`. | `assign_to.py (frappe version-15) L26-60, L58-144, L181-209` |
| `frappe.desk.notifications.get_open_count` | `(doctype, name, items=None)`; includes `timeline_data` for Project. | `notifications.py (frappe version-15) L244-252, L309-312` |

---

## 9. hooks.py entries touching projects / tasks / timesheets

`hooks.py (version-15)`:

| Hook | Entry | Line |
|---|---|---|
| `calendars` | `["Task", "Work Order", "Sales Order", "Holiday List", "ToDo"]` | L110 |
| `scheduler_events.hourly` | `erpnext.projects.doctype.project.project.hourly_reminder` | L430 |
| `scheduler_events.hourly_maintenance` | `…project.project.collect_project_status`, `…project.project.project_status_update_reminder` | L437-438 |
| `scheduler_events.daily_maintenance` | `erpnext.projects.doctype.task.task.set_tasks_as_overdue` | L449 |
| `scheduler_events.daily_maintenance` | `…project.project.update_project_sales_billing`, `…project.project.send_project_status_email_to_users` | L456-457 |
| `doc_events` | **No** Project/Task/Timesheet/ToDo entries. Only `"*": validate → service_level_agreement.apply, transaction_deletion_record.check_for_running_deletion_job` applies to every doctype (doc_events block L1-7 of the extracted block). | — |
| `has_website_permission` | `Timesheet`, `Project` → `erpnext.controllers.website_list_for_contact.has_website_permission` (portal only) | L301-302 |
| portal routes | `/timesheets`, `/project`, `/tasks` | L197, L207-208 |

Develop (`hooks.py (develop)`) keeps the same project entries at L144, L509, L516-517, L529, L536-537; the only additions in those blocks are unrelated (bank rules, stock reposting, company restriction validate).

---

## 10. Built-in reports (`erpnext/projects/report`, version-15)

Directory listing (GitHub contents API, version-15): `billing_summary.py`, `daily_timesheet_summary`, `delayed_tasks_summary`, `employee_billing_summary`, `project_billing_summary`, `project_summary`, `project_wise_stock_tracking`, `timesheet_billing_summary`. Develop: `daily_timesheet_summary`, `delayed_tasks_summary`, `project_summary`, `project_wise_stock_tracking`, `timesheet_billing_summary` (Employee/Project Billing Summary and `billing_summary.py` are gone).

| Report (`report_name`) | ref_doctype / type / roles | Filters (from the .js / .py) | Computes | Citation |
|---|---|---|---|---|
| **Delayed Tasks Summary** | Task / Script Report / Projects User, Projects Manager | `project`, `from_date`, `to_date`, `priority` (Low/Medium/High/Urgent), `status` (Open/Working/Pending Review/Overdue/Completed) | see query below | `delayed_tasks_summary.py/.json/.js (version-15)` |
| **Project Summary** | Project / Script Report / Projects User, Projects Manager | JS: `company` (reqd), `is_active` (default Yes), `status` (default Open), `project_type`, `priority`; the .py passes `filters` straight into `frappe.get_list("Project", filters=filters)` so any Project field works | per project: `total_tasks`, `completed_tasks` (status Completed), `overdue_tasks` (status Overdue), `percent_complete`, dates, type; stacked bar chart; summary cards Average Completion / Total / Completed / Overdue | `project_summary.py (version-15) L9-154`, `.js L4-41` |
| **Daily Timesheet Summary** | Timesheet / Script / Projects User, HR User, Manufacturing User, Accounts User | `from_date`, `to_date` (both default today) | one row per **submitted** Timesheet Detail (`docstatus = 1`) with `from_time` in `[from_date 00:00, to_date 24:00)`: Timesheet, Employee, Employee Name, From/To Datetime, Hours, Activity Type, Task, Project, Status; Timesheet user-permission match conditions applied | `daily_timesheet_summary.py L10-65`, `.json`, `.js` |
| **Employee Billing Summary** | Timesheet / Script / Projects User, HR User, Manufacturing User, Employee, Accounts User | `employee` (reqd), `from_date`, `to_date` (reqd), `include_draft_timesheets` | shared `billing_summary.py`: per timesheet overlapping the range → working hours, billable hours and billing amount **clipped to the date range** (`hours × billing_rate` pro-rated); draft timesheets included only with the checkbox | `billing_summary.py L10-153`, `employee_billing_summary.py/.js/.json` |
| **Project Billing Summary** | Timesheet / Script / same roles | `project`, `from_date`, `to_date`, `include_draft_timesheets` (filters from .js not fetched for this one; `.py` is identical to the employee variant, `project` filter handled in `billing_summary.get_timesheet_details`) | same engine | `project_billing_summary.py`, `billing_summary.py L117-121` |
| **Project wise Stock Tracking** | Project / Script / Projects User, Projects Manager | none | per project: cost of purchased / issued / delivered items, status, company, customer, estimated cost, dates | `project_wise_stock_tracking.py L9-40`, `.json` |
| Timesheet Billing Summary | **v15: not a report** — the directory contains only `timesheet_billing_summary.py` (no `.json`, so no `Report` record; `frappe.desk.query_report.run("Timesheet Billing Summary")` cannot resolve it). In develop it is a full report (Timesheet; roles Projects User, Employee, Accounts User, Manufacturing User, HR User, Employee Self Service) with `group_by` date/project/employee, filters employee/project/from_date/to_date/include_draft_timesheets, using `base_billing_amount`. | | | directory listing; `timesheet_billing_summary.py/.json (develop)` |
| Employee Hours Utilization Based On Timesheet | **HRMS app**, module HR, ref Timesheet (`hrms/hr/report/.../*.json (version-15)`); needs `HR Settings.standard_working_hours`; per employee: billed / non-billed hours from submitted-or-not Timesheet Detail (no docstatus filter in the SQL) whose Timesheet `start_date`/`end_date` fall inside the range, untracked hours, % utilisation | | | `employee_hours_utilization_based_on_timesheet.py (hrms version-15) L10-254` |
| Project Profitability | **HRMS app**; joins Salary Slip Timesheet + Sales Invoice Timesheet with Timesheet; utilisation = billed hours / (working days × standard hours); profit = invoice total − gross pay × utilisation | | | `project_profitability.py (hrms version-15) L9-127` |

### 10.1 Delayed Tasks Summary — exact query (`delayed_tasks_summary.py (version-15) L18-68`)

```python
conditions = frappe._dict(is_template=0, status=["!=", "Cancelled"])
for key in ["priority", "status", "project"]:
    if filters.get(key): conditions[key] = filters.get(key)
if filters.get("from_date"): conditions.exp_end_date = [">=", filters.get("from_date")]
if filters.get("to_date"):   conditions.exp_start_date = ["<=", filters.get("to_date")]
tasks = frappe.get_list("Task", filters=conditions,
        fields=["name","subject","project","exp_start_date","exp_end_date","status","priority","completed_on","progress"],
        order_by="creation")
for task in tasks:
    if task.exp_end_date:
        if task.completed_on:            task.delay = date_diff(task.completed_on, task.exp_end_date)
        elif task.status == "Completed": task.delay = 0      # completed but completed_on not set
        else:                            task.delay = date_diff(nowdate(), task.exp_end_date)
    else:                                task.delay = 0
tasks.sort(key=lambda x: x["delay"], reverse=True)
```

Columns: Task, Subject, Project, Status, Priority, Progress (%), Expected Start Date, Expected End Date, **Actual End Date = `completed_on`**, Delay (In Days) (`L103-131`). Chart: percentage On Track (delay ≤ 0) vs Delayed (delay > 0) (`L71-100`). `frappe.get_list` applies the caller's Task permissions. Because v15 never sets `completed_on` (§4), tasks completed through the API/bulk action/Kanban report `delay = 0` unless the client wrote `completed_on`. Identical in develop (empty diff; the develop JSON only adds `documentation_url`).

### 10.2 Project Summary — exact query (`project_summary.py (version-15) L9-50`)

```python
data = frappe.get_list("Project", filters=filters,
       fields=["name","project_name","status","percent_complete","expected_start_date","expected_end_date","project_type"],
       order_by="expected_end_date")
task_counts = frappe.get_all("Task", filters={"project": ["in", [p.name for p in data]]},
              fields=["project","status","count(*) as count"], group_by="project, status")
# per project: total_tasks = sum(counts), completed_tasks = counts["Completed"], overdue_tasks = counts["Overdue"]
```

`overdue_tasks` counts the **status** `Overdue`, i.e. depends on the daily `set_tasks_as_overdue` job (§3), not on dates. Summary: `avg_completion` (green if > 50), totals (`L120-154`). Develop differs only in the count expression syntax (`{"COUNT": "*", "as": "count"}`).

---

## 11. version-15 vs develop (v16) differences that matter to an API client

| Area | version-15 | develop | Citation |
|---|---|---|---|
| Task expected dates | `exp_start_date`, `exp_end_date` are **Date** | **Datetime** (`DF.Datetime`); `set_default_end_date_if_missing`: `exp_end_date = exp_start_date + expected_time hours` when end is empty; `reschedule_dependent_tasks` compares with `get_datetime` | `task.json (version-15) L157-187`; `develop/task.json L165-194`; `task.py (develop)` diff |
| `completed_on` | never auto-set | set to `today()` on transition to Completed when empty | `task.py (develop)` diff, `validate_status` |
| Status "Template" on a non-template | left as is | reset to `Open` | same diff |
| Assignment closing | `close_all_assignments(doctype, name)` / `clear(...)` with permission check | `ignore_permissions=True` on both | same diff, `unassign_todo` |
| `update_time_and_costing` | sets `Open → Working`; amounts = `costing_amount`/`billing_amount` sums | no status change; amounts = `base_*` sums; `Timesheet.update_task_and_project` sets `task.status = get_task_status(task)`: `Completed` if **any** submitted log for the task has `completed = 1`, else `Working` if logs exist, else `Open`; never reopens Completed/Cancelled | `task.py (develop)` diff; `timesheet.py (develop)` diff (`get_task_status`) |
| Circular dependency check | BFS, depth cap 15 | recursive CTE, no cap | `task.py (develop)` diff `check_recursion` |
| HTTP method restriction | all whitelisted functions accept GET/POST | `set_multiple_status`, `add_node`, `add_multiple_tasks`, `create_duplicate_project`, `set_project_status` are `methods=["POST"]` | diffs of task.py / project.py |
| JSON args | `set_multiple_status(names)`, `add_multiple_tasks(data)`, `create_duplicate_project(prev_doc)` use `json.loads` (string required) | `frappe.parse_json` (string or list/dict) | same |
| Timesheet | — | `validate_tasks_not_cancelled` (throw when logging on a Cancelled task); `validate_task_project` (row task must belong to row project); `on_update_after_submit` (editable after submit: mandatory check, task/project update, time-log validation); `on_discard → status Cancelled`; row logic moved to `TimesheetDetail` (`set_to_time`, `set_project`, `calculate_hours`, `update_billing_hours`, `update_cost`, `validate_dates`, …) | `timesheet.py (develop)` diff; `timesheet_detail.py (develop) L46-141` |
| Timesheet `get_events` | raw SQL, `json.loads(filters)` | query builder, `frappe.parse_json(filters) if filters else {}` | `timesheet.py (develop)` diff |
| Project template | — | `validate_project_template` refuses a disabled template; `copy_from_template` persists `expected_start_date`/`project_type` with `db_set` | `project.py (develop)` diff |
| Project costing | `total_costing_amount`/`total_billable_amount` from `costing_amount`/`billing_amount`; purchase cost = all submitted Purchase Invoice Items | from `base_*`; purchase cost = non-stock items minus capitalised landed cost; new `total_consumed_material_cost` from Stock Ledger; `update_costing_and_billing` also recomputes consumed material | same diff |
| Sales Order link | always overwritten | only if the SO is not linked to another project (`link_with_sales_order`) | same diff |
| Kanban helper | returns `True`, board named `project_name` | returns board name; reuses an existing board filtered on the project; name de-duplicated | same diff |
| `get_users_for_project`, `get_project`, `query_task` | raw SQL | `frappe.qb.get_query` (same signatures, permissions applied through the query builder) | diffs |
| Project `priority` options order | `Medium, Low, High` | `Low, Medium, High` | `project.json (version-15) L158`; `project.py (develop)` types |
| Project Update legacy functions | in module | re-exported from `erpnext.deprecation_dumpster` | `project_update.py (develop) L8, L34-35` |
| Reports | Employee/Project Billing Summary exist; Timesheet Billing Summary is only a stray `.py` | Employee/Project Billing Summary removed; Timesheet Billing Summary is a real report using `base_billing_amount` | directory listings; `timesheet_billing_summary.py` diff |
| Hooks | — | same project entries | `hooks.py` both |

---

## 12. Facts that shape the SPA design (all derived from the citations above)

1. **Version tracking is off** for Task, Project and Timesheet: none of their JSONs contain `"track_changes": 1` (grep count 0 in `task.json`, `project.json`, `timesheet.json` (version-15); `project_update.json` has it). Frappe writes a `Version` only when `meta.track_changes` is truthy (`document.py (frappe version-15) L1311-1322`). A Property Setter on the DocType property `track_changes` would be needed before the Version doctype can be used to audit task changes (schema topic; behaviour fact only).
2. **`_assign` is emptied when a task is Completed or Cancelled** (§2). "Who was late" must be read from `ToDo` (`reference_type = "Task"`, any status) or captured by the SPA before completion.
3. **`completed_on`/`completed_by` are client responsibilities in v15** (§4); the Delayed Tasks Summary's delay for completed tasks is entirely driven by `completed_on` (§10.1).
4. **"Overdue" is a daily-scheduler status** (§3), not a live computation; the Project Summary's "Tasks Overdue" counts that status. A manual `status = "Overdue"` is rejected unless `exp_end_date < today` (§1 rule 11). Live breach detection should compare `exp_end_date` with today client-side.
5. **Completing a task requires all `depends_on` tasks to be Completed/Cancelled** (§1 rule 12), and because `populate_depends_on` makes a parent depend on each child (§2), a group task cannot be completed before its subtasks.
6. **Creating a subtask writes the parent task** (`parent.save()` without ignore_permissions, §2), and saving a task with an end date can rewrite the dates of dependent tasks in the same project (§2 `reschedule_dependent_tasks`), with the caller's permissions.
7. **Project status auto-flips** to Completed/Open from task saves for non-Manual `percent_complete_method` (§5.2); Manual keeps the status under the user's control but then `percent_complete` must be maintained by hand.
8. **Project/Task "actual" dates and `actual_time` come only from submitted Timesheets** and are overwritten on every save (§4, §5.3).
9. **Timesheets need neither an Employee nor Activity Type rates** to be saved and submitted (Activity Type becomes mandatory on submit only when `employee` is set); without an Employee, `user = owner`, so overlap checks compare all timesheets created by the same login unless `Projects Settings.ignore_user_time_overlap` is on (§7.1).
10. **Project User membership is not an API permission mechanism**: it only drives DocShare of the Project itself, welcome emails, progress-collection emails and the website portal (§5.4). Task access for team members has to come from role permissions / User Permissions / shares (schema-and-permissions topic).
11. **Task calendar/Gantt queries include tasks that have no dates** (`ifnull` defaults in `frappe.desk.calendar.get_events`, §8).
12. **Project Updates are mailed out by the scheduler** the day after creation while `sent = 0` (§5.5, §6); reusing them for meeting minutes requires neutralising that (e.g. `sent = 1`, if the read-only field can be set via REST — unverified).

---

## 13. Unverified (not confirmed from fetched files)

* Whether Frappe REST writes honour `read_only` fields (`Task.act_*`, `Timesheet.user/status/start_date`, `Project Update.date/time/sent`, `Project.actual_*`) — Frappe's REST handler was not fetched; only the controllers above were.
* `frappe.share.add_docshare` default share level (read vs write) used by `control_access_for_project_users`.
* `Document.validate_from_to_dates` exact message/exception class (Frappe base class, not fetched).
* The exact `form_dict` keys `frappe.desk.treeview.make_tree_args` consumes for `add_node`.
* Whether `frappe.desk.query_report.run` enforces the report's `roles` and the exact shape of its return dict (`_run` body not read).
* Whether `create_duplicate_project`'s `project.name = project_name` survives the `naming_series` autoname on insert (the develop JS comment says the duplicate is named by the series).
* Whether the HRMS app (and therefore "Employee Hours Utilization Based On Timesheet" / "Project Profitability") is installed on the target site, and which ERPNext version the site runs.
* That `ProjectUpdate.daily_reminder` fails at runtime (inferred from the missing `progress`/`progress_details` columns in `project_update.json`).
* Whether empty-string filter values are stripped before `execute(filters)` in `query_report.run`.
* Whether `project_update.json` grants roles beyond "Projects User" (grep showed the first permission block only).
* Whether `frappe.sendmail` with an empty recipient list is a no-op (affects Project Update emails for projects without users).
* The `Task Depends On.project` column: a read-only Text field in the child schema; no fetched code populates it.
