# ERPNext Projects-module built-in doctypes: verified schema reference

Topic: `erpnext-doctypes`. Written 2026-10-18 from files fetched in this run from
`raw.githubusercontent.com/frappe/erpnext` and `raw.githubusercontent.com/frappe/frappe`.
Local copies: `C:\Users\eldho\AppData\Local\Temp\claude\C--Users-eldho\b5d0f4f0-4a99-4e43-9d5e-1aa3cfcdc964\scratchpad\research\src\erpnext-doctypes\{v15,v16,develop,v15_py,v16_py,develop_py,frappe_v15,frappe_v16}`.

Every fact below cites `<file> @ <branch>` (line numbers refer to the fetched copy). Nothing is from memory.

## 0. Branches, versions, how to read

| Label | Branch | `__version__` | Source |
|---|---|---|---|
| v15 | `version-15` | `15.123.0` | `erpnext/__init__.py` @ version-15 L8 |
| v16 | `version-16` | `16.51.1` | `erpnext/__init__.py` @ version-16 L10 |
| develop | `develop` | `17.0.0-dev` | `erpnext/__init__.py` @ develop L8 |
| frappe v16 | `version-16` | `16.52.0` | `frappe/__init__.py` @ version-16 L58 |

Important: `develop` is **v17-dev, not v16**. A separate `version-16` branch exists for both erpnext and frappe (GitHub branches API, this run). The target site "v15, maybe v16" therefore maps to `version-15` or `version-16`; develop-only changes are listed separately and should be treated as "future".

Conventions in the field tables:
- Layout fields (Section/Column/Tab Break, HTML) are omitted; the "Field order" line shows where they sit (`[...]`).
- `options`: Select options are written `A | B | C` (in JSON order; the first one matters, see 1.1); Link targets as `→ DocType`; Table child as `⇒ DocType`; Currency options as given.
- Blank cell = key absent in JSON (Frappe treats absent as 0/empty).
- `dep.` column = `depends_on` / `mandatory_depends_on` (`mand.`) / `read_only_depends_on` (`ro-dep.`).

Doctype JSON paths (all `erpnext/projects/doctype/<snake>/<snake>.json`): project, project_user, task, task_depends_on, task_type, project_type, project_update, project_template, project_template_task, projects_settings, activity_type, activity_cost, timesheet, timesheet_detail. All 14 returned HTTP 200 on version-15, version-16 and develop.

## 1. Cross-cutting Frappe behaviours (verified) that change how the schema must be read

### 1.1 A Select field with no `default` gets its FIRST option on insert
`frappe/model/create_new.py` @ version-15 L117-118 (identical in @ version-16 L117-118):
```python
elif df.fieldtype == "Select" and df.options and df.options not in ("[Select]", "Loading..."):
    return df.options.split("\n", 1)[0]
```
This runs in `set_user_and_static_default_values` (L50-77) for every field except the doctype's `title_field` (L72), and is applied to API inserts because `Document.insert()` calls `self._set_defaults()` first (`frappe/model/document.py` @ version-15 L297), which does `frappe.new_doc(self.doctype, as_dict=True)` + `update_if_missing` (L833-847). Consequences: Task.status -> "Open", Task.priority -> "Low", Project.is_active -> "Yes", Project.priority -> "Medium" (v15/v16; develop sets an explicit default) when the client omits them.

### 1.2 `mandatory_depends_on` is NOT enforced server-side
`frappe/model/base_document.py` @ version-15 L739-777 `_get_missing_mandatory_fields` iterates only `self.meta.get("fields", {"reqd": ("=", 1)})`. `grep mandatory_depends_on` over `document.py`, `base_document.py`, `meta.py` @ version-15 and `base_document.py` @ version-16 returns nothing. So `Task.completed_on` (mandatory in the form when status = Completed) and `Project.subject`/`message` (mandatory when collect_progress) are only enforced by the Desk UI, not by `/api/resource`.

### 1.3 Fields with `permlevel > 0` are silently reset, not rejected
`frappe/model/document.py` @ version-15 L783-806 `validate_higher_perm_levels` (called from `insert()` L306 and `_save()` L412): unless the user is Administrator or `ignore_permissions`, every field whose `permlevel` is not in `get_permlevel_access("write")` (L808-816: permlevels of DocPerm rows whose `role` is one of the user's roles and that have `write`) is reset by `base_document.py` @ version-15 L1267-1295: for a new doc to the `frappe.new_doc` default, for an existing doc to the latest DB value (child rows: the matching row of the parent's latest version). No error is raised. Affected here: `Project.users` and `Project.copied_from` (permlevel 1), `Timesheet Detail.billing_hours/billing_rate/billing_amount/costing_rate/costing_amount` (permlevel 1).

### 1.4 Version history exists only when the DocType has `track_changes: 1`
`frappe/model/document.py` @ version-15 L1311-1321 `save_version` returns immediately when `not getattr(self.meta, "track_changes", False)`. **Task and Project JSONs do not set `track_changes`** (both have `track_seen: 1` only; `task.json` @ version-15 L455, `project.json` @ version-15 L608). Therefore no `Version` documents are written for Task or Project edits out of the box; the only built-in doctypes in this set with `track_changes: 1` are Project Update, Task Type, Project Type, Project Template, Project Template Task, Projects Settings.

### 1.5 Child tables use the parent's permissions
`document.py` @ version-15 L824-831 `get_permissions`: for `istable` doctypes the parent doctype's permissions apply. Project User, Task Depends On, Project Template Task, Timesheet Detail all have `"permissions": []`.

## 2. Task  (`erpnext/projects/doctype/task/task.json`)

### 2a. Doctype-level flags
| Flag | v15 | v16 | develop |
|---|---|---|---|
| autoname | `TASK-.YYYY.-.#####` | same | same |
| naming_rule | `Expression (old style)` | `Expression` | `Expression` |
| title_field | `subject` | same | same |
| track_changes | (absent) | (absent) | (absent) |
| track_seen | 1 | 1 | 1 |
| track_views | (absent) | (absent) | (absent) |
| is_tree / nsm_parent_field | 1 / `parent_task` | same | same |
| sort_field / sort_order | `modified` / `DESC` | `creation` / `DESC` | `creation` / `DESC` |
| allow_rename | (absent) | (absent) | (absent) |
| is_submittable | (absent) | (absent) | (absent) |
| document_type | `Setup` | same | same |
| search_fields | `subject` | same | same |
| allow_import / quick_entry | 1 / 1 | 1 / 1 | 1 / 1 |
| max_attachments | 5 | 5 | 5 |
| timeline_field | `project` | same | same |
| show_name_in_global_search / show_preview_popup | 1 / 1 | same | same |
| icon | `fa fa-check` | `list-checks` | `list-checks` |
| row_format | (absent) | `Dynamic` | `Dynamic` |

Source: `task.json` @ version-15 L436-460; diffs @ version-16 / develop. `task.json` @ version-16 is byte-identical to @ develop (0 diff lines).

### 2b. Field order (v15)
`subject, project, issue, type, color, is_group, is_template, [column_break0], status, priority, task_weight, parent_task, completed_by, completed_on, [sb_timeline], exp_start_date, expected_time, start, [column_break_11], exp_end_date, progress, duration, is_milestone, [sb_details], description, [sb_depends_on], depends_on, depends_on_tasks, [sb_actual], act_start_date, actual_time, [column_break_15], act_end_date, [sb_costing], total_costing_amount, [column_break_20], total_billing_amount, [sb_more_info], review_date, closing_date, [column_break_22], department, company, lft, rgt, old_parent, template_task`

v16/develop move `is_template, start, duration` into their own section after `completed_on`, add `dependencies_tab` and `more_info_tab` Tab Breaks, and move `company` before `review_date`.

### 2c. Fields (v15 values; v16/develop differences in the last column)
| fieldname | label | fieldtype | options | reqd | default | read_only | hidden | dep. | in_list_view | fetch_from | other flags / branch diffs |
|---|---|---|---|---|---|---|---|---|---|---|---|
| subject | Subject | Data | | 1 | | | | | | | in_standard_filter, in_global_search, search_index, allow_in_quick_entry |
| project | Project | Link | → Project | | | | | | 1 | | bold, in_standard_filter, in_global_search, search_index, allow_in_quick_entry; v15 only: remember_last_selected_value; v16+: in_import_template |
| issue | Issue | Link | → Issue | | | | | | | | |
| type | Type | Link | → Task Type | | | | | | | | weight is copied from Task Type (see 2e) |
| color | Color | Color | | | | | | | | | |
| is_group | Is Group | Check | | | `0` | | | | 1 | | bold |
| is_template | Is Template | Check | | | `0` | | | | | | v16+: allow_in_quick_entry |
| status | Status | Select | `Open \| Working \| Pending Review \| Overdue \| Template \| Completed \| Cancelled` | | **none** (API insert gets `Open`, see 1.1) | | | | 1 | | bold, in_standard_filter, no_copy; v16+: in_import_template |
| priority | Priority | Select | `Low \| Medium \| High \| Urgent` | | **none** (API insert gets `Low`) | | | | 1 | | in_standard_filter, search_index; v16+: in_import_template |
| task_weight | Weight | Float | | | | | | | | | non_negative |
| parent_task | Parent Task | Link | → Task | | | | | | | | bold, ignore_user_permissions, search_index; nested-set parent |
| completed_by | Completed By | Link | → User | | | | | depends_on `eval: doc.status == "Completed"` | | | no_copy |
| completed_on | Completed On | Date | | | | | | depends_on and mand. `eval: doc.status == "Completed"` (UI only, 1.2) | | | v16+: server fills `today()` when missing (2e) |
| exp_start_date | Expected Start Date | **Date** (v16+: **Datetime**) | | | | | | | | | bold; v16+: in_import_template |
| expected_time | Expected Time (in hours) | Float | | | `0` | | | | | | v16+: in_import_template |
| start | Begin On (Days) | Int | | | | | | depends_on `is_template` | | | template offset from project start |
| exp_end_date | Expected End Date | **Date** (v16+: **Datetime**) | | | | | | | | | bold, search_index; v16+: in_import_template |
| progress | % Progress | Percent | | | | | | | | | no_copy |
| duration | Duration (Days) | Int | | | | | | depends_on `is_template` | | | |
| is_milestone | Is Milestone | Check | | | `0` | | | | 1 | | |
| description | Task Description | Text Editor | | | | | | | | | v16+: in_import_template |
| depends_on | Dependent Tasks | Table | ⇒ Task Depends On | | | | | | | | row = a task THIS task depends on |
| depends_on_tasks | Depends on Tasks | Code | | | | 1 | 1 | | | | server-maintained CSV of `depends_on.task` (2e) |
| act_start_date | Actual Start Date (via Timesheet) | Date | | | | 1 | | | | | no_copy; set from submitted Timesheet rows |
| actual_time | Actual Time in Hours (via Timesheet) | Float | | | | 1 | | | | | no_copy |
| act_end_date | Actual End Date (via Timesheet) | Date | | | | 1 | | | | | no_copy |
| total_costing_amount | Total Costing Amount (via Timesheet) | Currency | `Company:company:default_currency` | | | 1 | | | | | no_copy |
| total_billing_amount | Total Billable Amount (via Timesheet) | Currency | | | | 1 | | | | | no_copy |
| review_date | Review Date | Date | | | | | | depends_on `eval:doc.status == "Completed" \|\| doc.status == "Pending Review"` | | | overdue scheduler honours it (2e) |
| closing_date | Closing Date | Date | | | | | | depends_on `eval:doc.status == "Completed"` | | | never set by server code in task.py |
| department | Department | Link | → Department | | | | | | | | |
| company | Company | Link | → Company | | | | | | | `project.company` | v15 only: remember_last_selected_value |
| lft / rgt | lft / rgt | Int | | | | 1 | 1 | | | | nested-set bounds |
| old_parent | Old Parent | Data | | | | 1 | 1 | | | | ignore_user_permissions |
| template_task | Template Task | Data | | | | | 1 | | | | name of the template Task it was copied from |

Source: `task.json` @ version-15 L55-434; `task.json` @ version-16 (diff).

### 2d. Permissions
| role | permlevel | read | write | create | delete | submit | cancel | amend | report | export | share | print | email | if_owner | select |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Projects User | 0 | 1 | 1 | 1 | 1 | | | | 1 | | 1 | 1 | 1 | | |
| Accounts User | 0 | | | | | | | | | | | | | | 1 |
| Employee | 0 | | | | | | | | | | | | | | 1 |
| Manufacturing User | 0 | | | | | | | | | | | | | | 1 |
| HR User (v16+/develop only) | 0 | | | | | | | | | | | | | | 1 |
| HR Manager (v16+/develop only) | 0 | 1 | 1 | 1 | 1 | | | | | 1 | 1 | | 1 | | |

**The `Projects Manager` role has no DocPerm on Task in any branch** (`task.json` @ version-15 L440-460; @ version-16 L438-478). No `if_owner` rows exist.

### 2e. Controller behaviour that an API client will hit (`task.py` @ version-15 unless noted)
- `validate()` order (L83-96): validate_parent_project, validate_children_project, validate_dates, validate_progress, validate_status, clear_completion_on_reopen, update_depends_on, validate_dependencies_for_template_task, validate_completed_on, set_default_weight, validate_parent_is_group, validate_parent_not_completed, validate_web_form_project_permission. v16 inserts `set_default_end_date_if_missing` after validate_completed_on (`task.py` @ version-16 L121-123): `exp_end_date = exp_start_date + expected_time hours` when start and expected_time are set and end is empty.
- Dates (L98-160): `exp_start_date <= exp_end_date`, `act_start_date <= act_end_date` (`validate_from_to_dates`); a child's `exp_end_date` may not exceed its parent task's `exp_end_date` (L109-124); both exp dates must lie within the Project's `expected_start_date`/`expected_end_date` when those are set (L126-160). Violations raise `frappe.exceptions.InvalidDates` when the doc is new or the field changed; when the save was caused by rescheduling they only `msgprint` (L162-175).
- Status (L177-191): `is_template` forces `status = "Template"`; a submitted `Overdue` is reverted to `Working` (if `actual_time`) else `Open` unless `exp_end_date < today`; changing to `Completed` throws unless every `depends_on` task is `Completed`/`Cancelled`, then `close_all_assignments(doctype, name)` is called. v16 (`task.py` @ version-16 L193-213) additionally resets `Template`→`Open` when `is_template` is off, fills `completed_on = today()` if empty, and passes `ignore_permissions=True`.
- Progress (L193-198): must be 0..100; `Completed` forces `progress = 100`.
- Reopen (L200-208): previous status `Completed` and new status not `Completed`/`Cancelled` -> `completed_on = None`, `completed_by = None`, `progress = 0` (unless progress was changed in the same save).
- `completed_on` may not be in the future (L234-236). `completed_by` is never set by server code in task.py (client responsibility).
- `set_default_weight` (L104-107): when `type` is set and `task_weight` is None (or type changed alone), `task_weight` = `Task Type.weight`.
- Hierarchy (L238-293): `parent_task` must have `is_group = 1` (`ParentIsGroupError`); when parent_task/project changes and the child has no project it inherits the parent's `project` and `company`, otherwise project must match the parent's or it throws; cannot move a task with children into another project; cannot add a non-completed task under a `Completed` parent.
- `update_depends_on` (L295-300): `depends_on_tasks` = comma-joined `depends_on.task` values.
- `on_update` (L305-313): nested-set update, `check_recursion` (circular dependency -> `CircularReferenceError`; v15 BFS capped at depth 15, L346-365; v16/develop use a recursive CTE), `remove_from_previous_parent_depends_on`, `reschedule_dependent_tasks` (L367-397: other tasks in the same project that list this task in `depends_on`, excluding this task's own parent, with status Open/Working/Overdue and `exp_start_date < this end date`, are shifted to start the day after this task's end keeping their duration, saved with `flags.rescheduled`), `update_project` (Project.update_project: percent + costing + db_update), `update_previous_project`, `unassign_todo` (`Completed` -> `close_all_assignments`; `Cancelled` -> `clear`), `populate_depends_on` (L423-430: **a task with a parent_task is automatically appended to the parent's `depends_on` table**, so a group task cannot be completed before its children).
- `on_trash` (L447-452): refuses deletion when child tasks exist.
- `update_status` (L457-463): if status not in (Cancelled, Completed) and `exp_end_date < today` -> `db_set("status", "Overdue", update_modified=False)` and `update_project()`. Called only by the scheduler `set_tasks_as_overdue` (L510-520) for tasks whose status is not Cancelled/Completed/Template, skipping `Pending Review` tasks whose `review_date > today`. Registered in `erpnext/hooks.py` @ version-15 L449 under `daily_maintenance` (same in @ develop L529). Because `update_modified=False`, the `modified` timestamp does not change when a task becomes Overdue.
- `update_time_and_costing` (L321-335, invoked from Timesheet submit/cancel): v15 moves `Open`->`Working` and sets totals/actual dates from submitted `Timesheet Detail` rows (`min(from_time)`, `max(to_time)`, `sum(hours)`, `sum(billing_amount)`, `sum(costing_amount)`). v16/develop no longer change status here; instead `timesheet.py` @ version-16 L194 sets `task.status = get_task_status(task)` (L325-337): `Completed` if any submitted row has `completed = 1`, else `Working` if any rows, else `Open`; a `Completed`/`Cancelled` task is never reopened. develop also sums `base_*` amounts (diff).
- Whitelisted RPCs (all `@frappe.whitelist()` in v15 L466-605 and v16 L493-619; develop restricts `set_multiple_status`, `add_node`, `add_multiple_tasks` to `methods=["POST"]`): `check_if_child_exists(name)`, `get_project(...)` (link search), `set_multiple_status(names, status)` (loads each Task, sets status, `save()` -> full validation), `make_timesheet(source_name, target_doc, ignore_permissions)` (maps a Task to a Timesheet with one time_logs row carrying `hours = actual_time`, `completed = status == "Completed"`), `get_children(doctype, parent, task, project, is_root)`, `add_node()`, `add_multiple_tasks(data, parent, project)`.

## 3. Task Depends On  (`task_depends_on.json`)

Flags: `istable: 1`, `editable_grid: 1`, no autoname, `sort_field: modified` (v16+: `creation`) / `DESC`, `permissions: []`. Source: `task_depends_on.json` @ version-15; v16 == develop.

Field order: `task, [column_break_2], subject, project`

| fieldname | label | fieldtype | options | reqd | default | read_only | hidden | dep. | in_list_view | fetch_from | other |
|---|---|---|---|---|---|---|---|---|---|---|---|
| task | Task | Link | → Task | **(not reqd)** | | | | | 1 | | |
| subject | Subject | Text | | | | 1 | | | 1 | `task.subject` | fetch_if_empty |
| project | Project | Text | | | | 1 | | | | | never filled by task.py |

## 4. Task Type  (`task_type.json`)

Flags: autoname `Prompt`, naming_rule `Set by user`, `track_changes: 1`, `quick_entry: 1`, sort `modified ASC` (v16+: `creation ASC`), no title_field. Source: `task_type.json` @ version-15; v16 == develop.

| fieldname | label | fieldtype | reqd | other |
|---|---|---|---|---|
| weight | Weight | Float | | non_negative; copied into `Task.task_weight` (2e) |
| description | Description | Small Text | | |

Permissions (permlevel 0): System Manager: read, write, create, delete, report, export, share, print, email. Projects Manager: same as System Manager. Projects User: read, report, export, share, print, email (no write/create/delete). v16+/develop add HR Manager: read, write, create, delete.

## 5. Project  (`project.json`)

### 5a. Doctype-level flags
| Flag | v15 | v16 | develop |
|---|---|---|---|
| autoname / naming_rule | `naming_series:` / `By "Naming Series" field` | same | same |
| title_field / show_title_field_in_link | `project_name` / 1 | same | same |
| track_changes / track_views | (absent) / (absent) | same | same |
| track_seen | 1 | 1 | 1 |
| is_tree | (absent) | | |
| sort_field / sort_order | `modified` / `DESC` | `creation` / `DESC` | `creation` / `DESC` |
| allow_rename | 1 | 1 | 1 |
| is_submittable | (absent) | | |
| document_type | `Setup` | same | same |
| search_fields | `project_name,customer, status, priority, is_active` | same | same |
| allow_import / quick_entry | 1 / 1 | same | same |
| max_attachments | 4 | 4 | 4 |
| timeline_field | `customer` | same | same |
| row_format | `Dynamic` | same | same |
| index_web_pages_for_search | 1 | 1 | (removed) |
| icon | `fa fa-puzzle-piece` | `folder-kanban` | `folder-kanban` |

Source: `project.json` @ version-15 L548-611 and diffs.

### 5b. Field order (v15)
`naming_series, project_name, status, project_type, is_active, percent_complete_method, percent_complete, [column_break_5], project_template, expected_start_date, expected_end_date, priority, department, [customer_details], customer, [column_break_14], sales_order, [users_section], users, copied_from, [section_break0], notes, [section_break_18], actual_start_date, actual_time, [column_break_20], actual_end_date, [project_details], estimated_costing, total_costing_amount, total_purchase_cost, company, [column_break_28], total_sales_amount, total_billable_amount, total_billed_amount, total_consumed_material_cost, cost_center, [margin], gross_margin, [column_break_37], per_gross_margin, [monitor_progress], collect_progress, holiday_list, frequency, from_time, to_time, first_email, second_email, daily_time_to_send, day_to_send, weekly_time_to_send, [column_break_45], subject, message`

v16 regroups into tabs (`costing_tab`, `monitor_progress_tab`, `more_info_tab`, `connections_tab`), moves `is_active`/`percent_complete` after `department`, and puts the Timeline section (expected + actual dates) right after the header. develop adds `tasks_tab` + `tasks_html`, `users_tab`, `accounting_section`.

### 5c. Fields
| fieldname | label | fieldtype | options | reqd | default | read_only | hidden | dep. | in_list_view | fetch_from | other flags / branch diffs |
|---|---|---|---|---|---|---|---|---|---|---|---|
| naming_series | Series | Select | `PROJ-.####` | 1 | | | | | | | no_copy, print_hide, set_only_once |
| project_name | Project Name | Data | | 1 | | | | | | | **unique**; v16+: in_global_search |
| status | Status | Select | `Open \| On hold \| Completed \| Cancelled` | | `Open` | | | | | | in_standard_filter, no_copy, search_index; recomputed on save (5e) |
| project_type | Project Type | Link | → Project Type | | | | | | 1 | | in_standard_filter |
| is_active | Is Active | Select | `Yes \| No` | | none (API insert gets `Yes`, 1.1) | | | | | | not referenced by project.py logic |
| percent_complete_method | % Complete Method | Select | `Manual \| Task Completion \| Task Progress \| Task Weight` | | `Task Completion` | | | | | | |
| percent_complete | % Completed | Percent | | | | | | ro-dep. `eval:doc.percent_complete_method != 'Manual'` | v16+: 1 | | bold, no_copy; server-computed unless Manual |
| project_template | From Template | Link | → Project Template | | | | | | | | set_only_once, allow_in_quick_entry |
| expected_start_date | Expected Start Date | Date | | | | | | | v16+: 1 | | bold; defaults to today in `copy_from_template` when a template is used |
| expected_end_date | Expected End Date | Date | | | | | | | 1 | | bold |
| priority | Priority | Select | v15/v16: `Medium \| Low \| High`; develop: `Low \| Medium \| High` | | v15/v16: none (API gets `Medium`); develop: `Medium` | | | | | | in_standard_filter |
| department | Department | Link | → Department | | | | | | | | |
| customer | Customer | Link | → Customer | | | | | | develop: 1 | | no_copy, in_global_search, print_hide, search_index |
| sales_order | Sales Order | Link | → Sales Order | | | | | | | | no_copy |
| users | Users | Table | ⇒ Project User | | | | | | | | **permlevel 1**; description "Project will be accessible on the website to these users" |
| copied_from | Copied From | Data | | | | 1 | 1 | | | | **permlevel 1** |
| notes | Notes | Text Editor | | | | | | | | | |
| actual_start_date | Actual Start Date (via Timesheet) | Date | | | | 1 | | | | | from submitted Timesheet rows |
| actual_time | Actual Time in Hours (via Timesheet) | Float | | | | 1 | | | | | |
| actual_end_date | Actual End Date (via Timesheet) | Date | | | | 1 | | | | | |
| estimated_costing | Estimated Cost | Currency | `Company:company:default_currency` | | | | | | 1 | | |
| total_costing_amount | Total Costing Amount (via Timesheet) | Currency | | | | 1 | | | | | |
| total_purchase_cost | Total Purchase Cost (via Purchase Invoice) | Currency | | | | 1 | | | | | |
| company | Company | Link | → Company | **1** | | | | | | | remember_last_selected_value; v16+: in_standard_filter |
| total_sales_amount | Total Sales Amount (via Sales Order) | Currency | | | | 1 | | | | | |
| total_billable_amount | Total Billable Amount (via Timesheet) | Currency | | | | 1 | | | | | |
| total_billed_amount | Total Billed Amount (via Sales Invoice) | Currency | | | | 1 | | | | | |
| total_consumed_material_cost | Total Consumed Material Cost (via Stock Entry) | Currency | | | | 1 | | | | | |
| cost_center | Default Cost Center | Link | → Cost Center | | | | | | | | |
| gross_margin | Gross Margin | Currency | `Company:company:default_currency` | | | 1 | | | | | |
| per_gross_margin | Gross Margin % | Percent | | | | 1 | | | | | |
| collect_progress | Collect Progress (develop: "Email users for progress updates") | Check | | | `0` | | | | | | search_index |
| holiday_list | Holiday List | Link | → Holiday List | | | | | depends_on `collect_progress` | | | also used to skip holidays in template task dates |
| frequency | Frequency To Collect Progress | Select | `Hourly \| Twice Daily \| Daily \| Weekly` | | | | | depends_on `eval:doc.collect_progress == true` | | | |
| from_time | From Time | Time | | | | | | depends_on `eval:(doc.frequency == "Hourly" && doc.collect_progress)` | | | |
| to_time | To Time | Time | | | | | | same as from_time | | | |
| first_email | First Email | Time | | | | | | depends_on `eval:(doc.frequency == "Twice Daily" && doc.collect_progress == true)` | | | |
| second_email | Second Email | Time | | | | | | same as first_email | | | |
| daily_time_to_send | Daily Time to send | Time | | | | | | depends_on `eval:(doc.frequency == "Daily" && doc.collect_progress == true)` | | | |
| day_to_send | Day to Send | Select | `Monday \| Tuesday \| Wednesday \| Thursday \| Friday \| Saturday \| Sunday` | | | | | depends_on `eval:(doc.frequency == "Weekly" && doc.collect_progress == true)` | | | |
| weekly_time_to_send | Weekly Time to send | Time | | | | | | same as day_to_send | | | |
| subject | Subject | Data | | | | | | depends_on + mand. `collect_progress` (UI only) | | | email subject of progress request |
| message | Message | Text | | | | | | depends_on + mand. `collect_progress` (UI only) | | | email body of progress request |

Source: `project.json` @ version-15 L65-546; diffs @ version-16 / develop.

### 5d. Permissions (v15, JSON order)
| # | role | permlevel | read | write | create | delete | submit | cancel | amend | report | export | share | print | email | if_owner | select |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | Projects Manager | **1** | 1 | 1 | | 1 | | | | 1 | 1 | 1 | 1 | 1 | | |
| 2 | Projects User | 0 | 1 | 1 | 1 | 1 | | | | 1 | | 1 | 1 | 1 | | |
| 3 | Desk User | **1** | 1 | | | | | | | 1 | | | | | | |
| 4 | Projects Manager | 0 | 1 | 1 | 1 | 1 | | | | 1 | 1 | 1 | 1 | 1 | | |
| 5 | Employee | 0 | **no** | | | | | | | 1 | 1 | 1 | 1 | 1 | | 1 |
| 6-23 | Accounts Manager, Accounts User, Delivery Manager, Delivery User, Maintenance Manager, Maintenance User, Manufacturing Manager, Manufacturing User, Purchase Manager, Purchase Master Manager, Purchase User, Quality Manager, Sales Manager, Sales Master Manager, Sales User, Stock Manager, Stock User, Support Team | 0 | | | | | | | | | | | | | | 1 |

v16+/develop add `HR User` (select) and `HR Manager` (select). Source: `project.json` @ version-15 L556-658. Consequence of 1.3: only `Projects Manager` (permlevel-1 write) and Administrator can change `Project.users`; a `Projects User` PUT that includes `users` is accepted but the table is reset to the stored rows.

### 5e. Controller behaviour (`project.py` @ version-15 unless noted)
- `validate()` (L96-103): `control_access_for_project_users` (not for new docs), `send_welcome_email`, `update_costing`, `update_percent_complete`, `validate_from_to_dates` for expected and actual dates. v16 prepends `validate_project_template` (disabled template -> throw; `project.py` @ version-16 L97, L106-112).
- `update_percent_complete` (L222-260): if `status == "Completed"` and the project has no tasks -> `percent_complete_method = "Manual"`, `percent_complete = 100`. `Manual`: Completed -> 100, else must be 0..100, return. Otherwise `total = count(Task where project)`: `Task Completion` (or empty method) -> `count(status in Cancelled, Completed) / total * 100` (2 dp); `Task Progress`/`Task Weight` -> `get_task_progress()` (L276-287: weighted average of `progress`, Completed/Cancelled count as 100, weights = `task_weight` only for Task Weight with a non-zero sum, else 1). If status is `Cancelled` or `On hold` the status is left alone; else `validate_completed_status` (L262-274: a manual change to `Completed` with `percent_complete < 100` throws "Cannot set Project to Completed") and then **`status = "Completed" if percent_complete == 100 else "Open"`** (L260). So `Open`/`Completed` are derived on every save; only `On hold`/`Cancelled` are sticky.
- `update_project()` (L204-208, called from Task.on_update/after_delete and Timesheet): `update_percent_complete`, `update_costing`, `db_update` (no `validate`, no `modified` bump through `save`).
- `update_costing` (L289-312): actual_start/end/time and costing/billable totals from submitted `Timesheet Detail` rows for the project (develop/v16 use `base_*` amounts, `project.py` @ version-16 L309-318); purchase cost, sales amount, billed amount, gross margin.
- `after_insert` (L210-216): `copy_from_template` (L106-129: when `project_template` is set and the project has no tasks, `expected_start_date` defaults to today, `project_type` defaults to the template's; each template task becomes a Task with `status = "Open"`, `exp_start_date = expected_start_date + start days`, `exp_end_date = start + duration days`, both pushed past holidays of `holiday_list` or the company default holiday list; parent/depends_on links are remapped), Sales Order back-link, `control_access_for_project_users` (L401-424: `frappe.share.add_docshare` for every row in `users`, shares removed for rows removed).
- `send_welcome_email` (L379-399): for rows with `welcome_email_sent == 0` whose User is enabled and has an email: sends "Project Collaboration Invitation" and sets `welcome_email_sent = 1`.
- `set_project_status(project, status)` (`@frappe.whitelist()` L800-818; develop: POST-only): status must be `Completed` or `Cancelled`; needs write permission; sets every task of the project that is not already in that status (in dependency order) with `flags.ignore_reschedule`, then the project.
- `create_duplicate_project(prev_doc, project_name)` (L601-627) + `copy_tasks` (L630-653); `create_kanban_board_if_not_exists(project)` (L788-797); `update_costing_and_billing(project)` (L865-870, needs write); `get_users_for_project` (L507-532, link search of enabled Users excluding Guest/Administrator).
- Progress collection (L541-592, L656-774): scheduler jobs only act on Projects with `collect_progress = 1`, `status = "Open"` and the matching `frequency` (L656-663). `send_project_update_email_to_users` (L666-694) skips holidays and projects with no `users`, inserts a `Project Update` (`naming_series = "UPDATE-.project.-.YY.MM.DD.-.####"`, `sent = 0`, `date = today`, `time = now`) and emails `message`/`subject` to the `users` rows' emails with `reply_to` = default incoming Email Account. `collect_project_status` (L697-704) appends email replies to `Project Update.users` rows (`user`, `project_status`).

## 6. Project User  (`project_user.json`)  (child of Project AND of Project Update)

Flags: `istable: 1`, `editable_grid: 1`, no autoname, `permissions: []`, sort `modified DESC` (v16+: `creation DESC`). Source: `project_user.json` @ version-15; v16 differs only in sort_field; develop changes `project_status` to Text Editor.

Field order: `user, email, image, [column_break_2], full_name, welcome_email_sent, view_attachments, hide_timesheets, [section_break_5], project_status`

| fieldname | label | fieldtype | options | reqd | default | read_only | hidden | dep. | in_list_view | fetch_from | other |
|---|---|---|---|---|---|---|---|---|---|---|---|
| user | User | Link | → User | 1 | | | | | 1 | | search_index |
| email | Email | Read Only | | | | | | | | `user.email` | |
| image | Image | Read Only | | | | | 1 | | | `user.user_image` | in_global_search |
| full_name | Full Name | Read Only | | | | | | | 1 | `user.full_name` | |
| welcome_email_sent | Welcome email sent | Check | | | `0` | | | | | | set to 1 by Project.send_welcome_email |
| view_attachments | View attachments | Check | | | `0` | | | | 1 | | columns 2 |
| hide_timesheets | Hide timesheets | Check | | | `0` | | | | | | columns 2 |
| project_status | Project Status | Text (develop: Text Editor) | | | | | | depends_on `eval:parent.doctype == 'Project Update'` | | | free text; filled from email replies by collect_project_status |

## 7. Project Type  (`project_type.json`)

Flags (v15, legacy verbose JSON): autoname `field:project_type`, `allow_rename: 1`, `track_changes: 1`, `track_seen: 0`, `editable_grid: 1`, `quick_entry: 1`, sort `modified DESC`, `document_type: ""`. v16/develop (identical to each other): sort `creation DESC`, `translated_doctype: 1`, icon `tag`, `project_type` gains `unique: 1`.

| fieldname | label | fieldtype | reqd | in_list_view | other |
|---|---|---|---|---|---|
| project_type | Project Type | Data | 1 | 1 | is the document name; v16+: unique |
| description | Description | Text | | | |

Permissions (all permlevel 0, identical v15/v16/develop): System Manager: read, write, create, delete, report, export, share, print, email. Projects Manager: same. Projects User: read, report, export, share, print, email.

## 8. Project Update  (`project_update.json`)

Flags: autoname `naming_series:`, naming_rule `By "Naming Series" field`, **`is_submittable: 1`**, **`track_changes: 1`**, `editable_grid: 1`, sort `modified DESC` (v16+: `creation DESC`), no title_field. Source: `project_update.json` @ version-15; v16 == develop (adds description/icon only).

Field order: `naming_series, project, sent, [column_break_2], date, time, [section_break_5], users, amended_from`

| fieldname | label | fieldtype | options | reqd | default | read_only | hidden | in_list_view | other |
|---|---|---|---|---|---|---|---|---|---|
| naming_series | Series | **Data** (not Select) | `PROJ-UPD-.YYYY.-` | | | | 1 | | server-created updates use `UPDATE-.project.-.YY.MM.DD.-.####` instead (`project.py` @ version-15 L677) |
| project | Project | Link | → Project | 1 | | | | 1 | |
| sent | Sent | Check | | | `0` | 1 | | | |
| date | Date | Date | | | | 1 | | | search_index |
| time | Time | Time | | | | 1 | | | |
| users | Users | Table | ⇒ **Project User** (same child doctype as Project.users) | | | | | | holds `user` + `project_status` text per reply |
| amended_from | Amended From | Link | → Project Update | | | 1 | | | no_copy, print_hide |

Permissions: Projects User (permlevel 0): read, write, create, delete, **submit**, report, export, share, print, email; **no cancel, no amend** (`project_update.json` @ version-15 L87-100). Controller (`project_update.py` @ version-15) has no validation; its legacy `daily_reminder` selects `progress`/`progress_details` columns that do not exist in the JSON (L49-52) and is moved to `erpnext.deprecation_dumpster` in develop.

## 9. Project Template  (`project_template.json`)

Flags: autoname `Prompt` (v16+: naming_rule `Set by user`, `allow_rename: 1`), `track_changes: 1`, `editable_grid: 1`, `quick_entry: 1`, sort `modified DESC` (v16+: `creation DESC`). Source: `project_template.json` @ version-15 and @ version-16 (develop differs only by trailing newline).

Field order: `project_type, tasks` (v16+: `project_type, disabled, tasks`)

| fieldname | label | fieldtype | options | reqd | default | in_list_view | other |
|---|---|---|---|---|---|---|---|
| project_type | Project Type | Link | → Project Type | | | 1 | copied to Project.project_type when empty |
| disabled (v16+/develop only) | Disabled | Check | | | `0` | | disabled template refused by Project.validate_project_template |
| tasks | Tasks | Table | ⇒ Project Template Task | 1 | | | |

Permissions: System Manager: read, write, create, delete, report, export, share, print, email. Projects Manager: read, write, create, select (no delete). Projects User: read, select.

## 10. Project Template Task  (`project_template_task.json`)

Flags: `istable: 1`, `editable_grid: 1`, `track_changes: 1`, `quick_entry: 1`, sort `modified DESC` (v16+: `creation`), `permissions: []`. Field order: `task, subject`.

| fieldname | label | fieldtype | options | reqd | in_list_view | fetch_from | other |
|---|---|---|---|---|---|---|---|
| task | Task | Link | → Task | 1 | 1 | | columns 2; must point at a Task with `is_template = 1` (Task.validate_dependencies_for_template_task) |
| subject | Subject | Read Only | | | 1 | `task.subject` | columns 6 |

## 11. Projects Settings  (`projects_settings.json`)  (Single)

Flags: `issingle: 1`, `track_changes: 1`, `editable_grid: 1`, `quick_entry: 1`, sort `modified DESC` (v16+: `creation`). Field order: `[timesheet_sb], ignore_user_time_overlap, ignore_employee_time_overlap, fetch_timesheet_in_sales_invoice`.

| fieldname | label | fieldtype | default | used by |
|---|---|---|---|---|
| ignore_user_time_overlap | Ignore User Time Overlap | Check | `0` | `timesheet.py` @ version-15 L229-232 |
| ignore_employee_time_overlap | Ignore Employee Time Overlap | Check | `0` | same |
| fetch_timesheet_in_sales_invoice | Fetch Timesheet in Sales Invoice | Check | `0` | Sales Invoice (not in this topic) |

Permissions: System Manager: read, write, create, delete, share, print, email (no report/export).

## 12. Activity Type  (`activity_type.json`)

Flags (v15 legacy JSON): autoname `field:activity_type`, `allow_rename: 1`, `allow_import: 1`, `document_type: Setup`, `track_changes: 0`, `track_seen: 0`, `quick_entry: 1`, `sort_order: ASC` with **no `sort_field`** in v15; v16/develop: `sort_field: creation`, `row_format: Dynamic`, `translated_doctype: 1`, icon `tag`, `activity_type` gains `unique: 1`.

Field order: `activity_type, costing_rate, [column_break_3], billing_rate, disabled`

| fieldname | label | fieldtype | reqd | default | in_list_view | other |
|---|---|---|---|---|---|---|
| activity_type | Activity Type | Data | 1 | | 1 | document name; v16+: unique |
| costing_rate | Default Costing Rate | Currency | | | | fallback rate (14e) |
| billing_rate | Default Billing Rate | Currency | | | | fallback rate |
| disabled | Disabled | Check | | `0` | | disabled type in a Timesheet row throws |

Permissions (v15): System Manager: read, write, create, delete, report, export, import, share, print, email. Projects User: read, write, create, report, share, print, email (no delete, no export). Employee: read only. Accounts User / HR User / Manufacturing User: select. v16+/develop add HR Manager: read, write, create, delete, report, export, share, print, email.

## 13. Activity Cost  (`activity_cost.json`)

Flags: autoname `PROJ-ACC-.#####`, `allow_rename: 1`, `allow_import: 1`, `document_type: Setup`, `title_field: title`, `track_changes: 0`, sort `modified DESC` (v16+: `creation DESC`). v16 == develop.

Field order: `activity_type, employee, [column_break_2], employee_name, department, [section_break_4], billing_rate, [column_break_6], costing_rate, title`

| fieldname | label | fieldtype | options | reqd | default | read_only | hidden | in_list_view | fetch_from | other |
|---|---|---|---|---|---|---|---|---|---|---|
| activity_type | Activity Type | Link | → Activity Type | 1 | | | | 1 | | in_standard_filter |
| employee | Employee | Link | → Employee | | | | | | | in_standard_filter; may be empty (= default for all employees) |
| employee_name | Employee Name | Data | | | | 1 | | | `employee.employee_name` | |
| department | Department | Link | → Department | | | 1 | | | `employee.department` | |
| billing_rate | Billing Rate | Currency | | | `0` | | | | | description "per hour" |
| costing_rate | Costing Rate | Currency | | | `0` | | | | | description "per hour" |
| title | title | Data | | | | 1 | 1 | | | no_copy |

Permissions: Projects User only: read, write, create, delete, report, export, share, print, email.

## 14. Timesheet  (`timesheet.json`)

### 14a. Doctype-level flags
| Flag | v15 | v16 | develop |
|---|---|---|---|
| autoname / naming_rule | `naming_series:` / `By "Naming Series" field` | same | same |
| title_field | `title` | `title` | `employee_name` |
| is_submittable | **1** | 1 | 1 |
| track_changes / track_seen / track_views | (absent) | (absent) | (absent) |
| document_type | `Document` | same | same |
| sort_field / sort_order | `modified` / `ASC` | `creation` / `ASC` | `creation` / `ASC` |
| allow_import / editable_grid | 1 / 1 | same | same |
| allow_rename / search_fields | (absent) / (absent) | | |
| icon | `fa fa-clock-o` | `clock` | `clock` |

### 14b. Field order (v15)
`title, naming_series, company, customer, currency, exchange_rate, sales_invoice, [column_break_3], status, parent_project, [employee_detail], employee, employee_name, department, [column_break_9], user, start_date, end_date, [section_break_5], time_logs, [working_hours], total_hours, [billing_details (permlevel 1 section)], total_billable_hours, base_total_billable_amount, base_total_billed_amount, base_total_costing_amount, [column_break_10], total_billed_hours, total_billable_amount, total_billed_amount, total_costing_amount, per_billed, [section_break_18], note, amended_from`

v16+ moves `user, start_date, end_date` under `parent_project` and adds a `billing_tab` Tab Break.

### 14c. Fields
| fieldname | label | fieldtype | options | reqd | default | read_only | hidden | dep. | in_list_view | fetch_from | other flags / branch diffs |
|---|---|---|---|---|---|---|---|---|---|---|---|
| title | Title | Data | | | `{employee_name}` (removed in develop) | | 1 | | | | allow_on_submit, no_copy, print_hide |
| naming_series | Series | Select | `TS-.YYYY.-` | 1 | | | | | | | set_only_once |
| company | Company | Link | → Company | **(not reqd)** | | | | | | | remember_last_selected_value |
| customer | Customer | Link | → Customer | | | | | | | | |
| currency | Currency | Link | → Currency | | | | | | | `customer.default_currency` | fetch_if_empty |
| exchange_rate | Exchange Rate | Float | | | `1` | | | | | | |
| sales_invoice | Sales Invoice | Link | → Sales Invoice | | | 1 | | | | | no_copy, print_hide |
| status | Status | Select | `Draft \| Submitted \| Partially Billed \| Billed \| Payslip \| Completed \| Cancelled` | | `Draft` | 1 | | | | | in_standard_filter, no_copy, print_hide; server-derived (14e) |
| parent_project | Project | Link | → Project | | | | | | | | when set, every row's `project` must equal it |
| employee | Employee | Link | → Employee | **(not reqd)** | | | | | | | in_standard_filter |
| employee_name | Employee Name | Data | | | | 1 | | depends_on `employee` | | `employee.employee_name` | in_global_search, print_hide |
| department | Department | Link | → Department | | | 1 | | | | `employee.department` | |
| user | User | Link | → User | | | 1 | | | | | in_global_search; server sets it (14e) |
| start_date | Start Date | Date | | | | 1 | | | 1 | | print_hide; server-derived |
| end_date | End Date | Date | | | | 1 | | | | | print_hide; server-derived |
| time_logs | Time Sheets | Table | ⇒ Timesheet Detail | **1** | | | | | | | |
| total_hours | Total Working Hours | Float | | | `0` | 1 | | | | | allow_on_submit |
| total_billable_hours | Total Billable Hours | Float | | | | 1 | | | | | allow_on_submit, print_hide (permlevel 0; only the Section Break carries permlevel 1) |
| base_total_billable_amount | Base Total Billable Amount | Currency | | | | 1 | | | | | print_hide |
| base_total_billed_amount | Base Total Billed Amount | Currency | | | | 1 | | | | | print_hide |
| base_total_costing_amount | Base Total Costing Amount | Currency | | | | 1 | | | | | print_hide |
| total_billed_hours | Total Billed Hours | Float | | | | 1 | | | | | allow_on_submit, print_hide |
| total_billable_amount | Total Billable Amount | Currency | `currency` | | `0` | 1 | | | | | allow_on_submit |
| total_billed_amount | Total Billed Amount | Currency | `currency` | | | 1 | | | | | allow_on_submit, print_hide |
| total_costing_amount | Total Costing Amount | Currency | `currency` | | | 1 | | | | | allow_on_submit, print_hide |
| per_billed | % Amount Billed | Percent | | | | 1 | | | 1 | | allow_on_submit, no_copy, print_hide |
| note | Note | Text Editor | | | | | | | | | |
| amended_from | Amended From | Link | → Timesheet | | | 1 | | | | | no_copy, print_hide, ignore_user_permissions |

Source: `timesheet.json` @ version-15 L48-315.

### 14d. Permissions
| role | permlevel | read | write | create | delete | submit | cancel | amend | report | export | share | print | email | branch |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Projects User | 0 | 1 | 1 | 1 | 1 | 1 | 1 | 1 | 1 | | 1 | 1 | 1 | all |
| HR User | 0 | 1 | 1 | 1 | 1 (v15 only) | 1 | 1 | 1 | 1 | 1 | 1 | 1 | 1 | all (v16+/develop drop delete) |
| Manufacturing User | 0 | 1 | 1 | 1 | 1 | 1 | 1 | 1 | 1 | 1 | 1 | 1 | 1 | all |
| Employee | 0 | 1 | 1 | 1 | | **no** | | | | | | | | all |
| Accounts User | 0 | 1 | 1 | 1 | 1 | 1 | 1 | 1 | 1 | | | | 1 | all |
| Accounts User | **1** | 1 | 1 | | | | | | | | | | | all |
| HR Manager | 0 | 1 | 1 | 1 | 1 | 1 | 1 | 1 | 1 | 1 | 1 | 1 | 1 | v16+/develop only |

No `Projects Manager` row. No `if_owner` rows. Source: `timesheet.json` @ version-15 L329-397; @ version-16 L336-412.

### 14e. Controller behaviour (`timesheet.py` @ version-15 unless noted)
- `validate()` (L78-87): `set_status`, `set_user`, `validate_dates`, `calculate_hours`, `validate_time_logs`, `update_cost`, `calculate_total_amounts`, `calculate_percentage_billed`, `set_dates`. v16 adds `validate_tasks_not_cancelled` (throws if any row's Task is `Cancelled`; `timesheet.py` @ version-16 L82), `on_discard` -> status `Cancelled` (L93), `on_update_after_submit` (L96: re-validates mandatory fields, re-updates tasks/projects, re-validates rows).
- `set_status` (L137-147): `docstatus` 0/1/2 -> `Draft`/`Submitted`/`Cancelled`; `per_billed >= 100` -> `Billed`; `0 < per_billed < 100` -> `Partially Billed`; `sales_invoice` set -> `Completed`. `Payslip` is not set anywhere in this file.
- `set_user` (L149-150): `user = Employee.user_id` when `employee` is set, else `owner`. The client cannot set `user` (read_only; overwritten).
- `calculate_hours` (L89-92): when both `from_time` and `to_time` exist, `hours = to_time - from_time`. `set_to_time` (L221-227): when `from_time` and `hours` exist, `to_time = from_time + hours` (so sending `from_time` + `hours` is enough).
- `validate_dates` (L200-205): `hours >= 0`; `to_time >= from_time`.
- `validate_overlap` (L229-310): for the same `user` and the same `employee`, any other Timesheet row (docstatus < 2) or another row in the same document that overlaps in time throws `OverlapError`, unless Projects Settings `ignore_user_time_overlap` / `ignore_employee_time_overlap`.
- `set_project` (L234-235): row `project` defaults to the Task's project. `validate_project` (L237-243): with `parent_project` set, every row must have the same project. v16/develop add `validate_task_project` (`timesheet_detail.py` @ version-16 L117-126 / @ develop L117-126): the row's Task must belong to the row's Project.
- `validate_activity_type` (L215-219): disabled Activity Type throws.
- `update_cost` (L312-339): when a rate is missing, `_get_activity_cost(employee, activity_type, currency)` (L566-600) looks up `Activity Cost` for (employee, activity_type), then `Activity Cost` with employee unset, then `Activity Type.costing_rate/billing_rate`, converting via exchange rate when `currency` differs from the global default currency; `billing_amount = billing_rate * billing_hours`, `costing_amount = costing_rate * hours`; `base_*` = value * `exchange_rate`. Non-billable rows get `billing_hours = 0` and `billing_rate = 0`; billable rows with `billing_hours == 0` get `billing_hours = hours`.
- `set_dates` (L152-159): `start_date`/`end_date` = min/max of row from/to dates.
- `on_submit` (L167-169): `validate_mandatory_fields` (L171-180): each row needs `from_time` or `to_time`; **`activity_type` is mandatory only when `employee` is set**; `hours` must be > 0. Then `update_task_and_project` (L182-198): each referenced Task gets `update_time_and_costing()` + `save(ignore_permissions=True)` (2e), each referenced Project gets `update_project()` + `save(ignore_permissions=True)`. `on_cancel` does the same (L164-165).
- Whitelisted: `get_projectwise_timesheet_data(project, parent, from_time, to_time)`, `get_timesheet_detail_rate(timelog, currency)`, `get_timesheet(...)` (link search), `get_timesheet_data(name, project)`, `make_sales_invoice(source_name, item_code, customer, currency)`, `get_activity_cost(employee, activity_type, currency)` (requires Timesheet read + Activity Type select/read + Employee select/read), `get_events(start, end, filters)` (calendar/Gantt rows per Timesheet Detail: `name, status(docstatus), parent, start_date, hours, activity_type, project, end_date, title`).

## 15. Timesheet Detail  (`timesheet_detail.json`)

Flags: `istable: 1`, `document_type: Document`, `editable_grid: 1`, `quick_entry: 1`, sort `modified ASC` (v16+: `creation ASC`, plus `allow_bulk_edit: 1`), `permissions: []`. Source: `timesheet_detail.json` @ version-15; v16 == develop.

Field order: `activity_type, from_time, description, [section_break_3 (a Column Break)], expected_hours, to_time, hours, completed, [project_details], project, project_name, [column_break_2], task, [section_break_6], is_billable, sales_invoice, [column_break_8], billing_hours, [section_break_11], base_billing_rate, base_billing_amount, base_costing_rate, base_costing_amount, [column_break_14], billing_rate, billing_amount, costing_rate, costing_amount`

| fieldname | label | fieldtype | options | reqd | default | read_only | hidden | dep. | in_list_view | fetch_from | other |
|---|---|---|---|---|---|---|---|---|---|---|---|
| activity_type | Activity Type | Link | → Activity Type | **(not reqd in JSON)** | | | | | 1 | | required at submit only if Timesheet.employee is set (14e) |
| from_time | From Time | Datetime | | | | | | | 1 | | columns 2 |
| description | Description | Small Text | | | | | | | | | |
| expected_hours | Expected Hrs | Float | | | | | | | | | not used by timesheet.py |
| to_time | To Time | Datetime | | | | | | | | | server-derived from from_time + hours when hours given |
| hours | Hrs | Float | | | | | | | 1 | | columns 1; derived from to_time - from_time when both given |
| completed | Completed | Check | | | `0` | | | | | | v16+: a submitted row with completed=1 marks the Task `Completed` |
| project | Project | Link | → Project | | | | | ro-dep. `eval: parent.parent_project` | 1 | | columns 3; defaults to Task.project |
| project_name | Project Name | Data | | | | 1 | | | | `project.project_name` | |
| task | Task | Link | → Task | | | | | | | | remember_last_selected_value |
| is_billable | Is Billable | Check | | | `0` | | | | 1 | | columns 1, print_hide |
| sales_invoice | Sales Invoice | Link | → Sales Invoice | | | 1 | | | | | no_copy, allow_on_submit, print_hide |
| billing_hours | Billing Hours | Float | | | | | | depends_on `is_billable` | | | **permlevel 1** |
| billing_rate | Billing Rate | Currency | `currency` | | | | | | | | **permlevel 1** |
| billing_amount | Billing Amount | Currency | `currency` | | `0` | 1 | | | | | **permlevel 1** |
| costing_rate | Costing Rate | Currency | `currency` | | | | | | | | **permlevel 1** |
| costing_amount | Costing Amount | Currency | `currency` | | `0` | 1 | | | | | **permlevel 1** |
| base_billing_rate / base_billing_amount / base_costing_rate / base_costing_amount | Billing Rate / Billing Amount / Costing Rate / Costing Amount | Currency | | | | 1 | | | | | print_hide; permlevel 0 |

Because of 1.3 and 1.5, only roles with permlevel-1 write on **Timesheet** (v15: Accounts User) can send `billing_hours`/`billing_rate`/`costing_rate`; for everyone else those values are reset and then recomputed by `update_cost`.

## 16. Scheduler jobs that touch these doctypes (`erpnext/hooks.py` @ version-15 L416-474; same entries @ develop L509-537)
| Frequency | Job | Effect |
|---|---|---|
| hourly | `project.hourly_reminder` | emails progress requests for `frequency = Hourly` projects inside from_time..to_time |
| hourly_maintenance | `project.collect_project_status` | appends email replies to today's unsent Project Updates |
| hourly_maintenance | `project.project_status_update_reminder` | runs daily / twice-daily / weekly reminders |
| daily_maintenance | `task.set_tasks_as_overdue` | sets `Task.status = Overdue` via `db_set` (no `modified` bump, no Version) |
| daily_maintenance | `project.update_project_sales_billing` | refreshes sales/billing totals per Selling Settings frequency |
| daily_maintenance | `project.send_project_status_email_to_users` | sends the collected status digest |

## 17. Version-difference summary that matters to an API client

| Area | v15 | v16 | develop (v17-dev) |
|---|---|---|---|
| Task.exp_start_date / exp_end_date | Date | **Datetime** | Datetime |
| Task.exp_end_date auto-fill from exp_start_date + expected_time | no | yes | yes |
| Task Completed via API without completed_on | stays empty | `completed_on = today()` | same |
| Task status `Template` with is_template off | kept | reset to `Open` | same |
| Task status after Timesheet submit | `Open`->`Working` | derived from rows (`Open`/`Working`/`Completed`) | same |
| Task default list order (sort_field) | `modified DESC` | `creation DESC` | `creation DESC` |
| Task perms | Projects User only (+select roles) | + HR User select, HR Manager CRUD | same |
| Task.naming_rule | `Expression (old style)` | `Expression` | `Expression` |
| Project.priority | `Medium \| Low \| High`, no default | same | `Low \| Medium \| High`, default `Medium` |
| Project.sort_field | `modified` | `creation` | `creation` |
| Project perms | as 5d | + HR User/HR Manager select | same |
| Project Template | no `disabled` | `disabled` + validation | same |
| Project User.project_status | Text | Text | Text Editor |
| Project Type / Activity Type name field | not unique | unique | unique |
| Timesheet.title default / title_field | `{employee_name}` / `title` | same | none / `employee_name` |
| Timesheet perms | HR User full | HR User no delete, + HR Manager full | same |
| Timesheet row validations | project match, overlap, disabled type | + task-must-belong-to-project, no cancelled tasks, update-after-submit | same |
| Projects Settings / Task Depends On / Project Template Task / Activity Cost / Timesheet Detail | - | sort_field `creation` only (plus `allow_bulk_edit` on Timesheet Detail) | same |
| `set_multiple_status`, `add_node`, `add_multiple_tasks`, `set_project_status`, `create_duplicate_project` | any HTTP method | any HTTP method (`task.py` @ version-16 L528-619) | POST only |

## 18. Implications for the planned PM app (facts above, no new claims)
- Deadline breach = `Task.exp_end_date < today` while status not Completed/Cancelled; the server stamps `Overdue` once a day (16) and the API can read `exp_end_date`, `completed_on`, `act_end_date` to compute days late. Nothing in Task stores "who was late": `completed_by` is client-supplied (2c/2e), assignment ToDos are closed/cleared on completion/cancellation (2e), and no Version rows exist for Task/Project unless `track_changes` is turned on (1.4).
- "Days extended" cannot be reconstructed from built-in Task/Project history without `track_changes`; `exp_end_date` has no previous-value field.
- Read-only team members: Task has no `if_owner`/read-only role; every listed role with read also has write (2d). Project `Employee` row grants select but not read (5d).
- The Projects Manager must also hold `Projects User` (or another role present in 2d/14d) to read or edit Tasks and Timesheets (2d, 14d).
- Sub-tasks: `parent_task` requires the parent to be `is_group = 1`; the parent auto-depends on children (2e).
- Progress roll-up: `Project.percent_complete_method` drives `percent_complete`; `Open`/`Completed` statuses are recomputed on every Project save (5e).
- Time tracking: a Timesheet needs `naming_series`, at least one `time_logs` row, and at submit each row needs a time plus `hours > 0`; `employee` is optional and `user` is derived (14c, 14e).

## 19. Unverified / out of scope for this run
- What `frappe.desk.form.assign_to.close_all_assignments` and `clear` do to the ToDo rows (status values, whether `_assign` is emptied): `assign_to.py` was not fetched in this run.
- Who sets `Timesheet.status = "Payslip"` (not in `timesheet.py` @ any branch; presumably HRMS).
- Whether a `Property Setter` on a Frappe Cloud site may set `track_changes` for Task/Project and what the exact mechanics are (Property Setter / Customize Form code not examined).
- The exact ERPNext/Frappe version of `mannarubber.m.frappe.cloud` (not queried).
- `Meta.get_high_permlevel_fields` body (frappe `meta.py` was fetched but that function was not read; assumed to return fields with `permlevel > 0` based on its use in `document.py` L792-806).
- Frappe `version-15` `__version__` (only erpnext v15 and frappe v16 versions were read).
- v16 `Task.is_overdue` property body (`task.py` @ version-16 L484) was not printed; the develop body is `bool(exp_end_date) and getdate(exp_end_date) < getdate()` and the v16->develop diff shows no change in that region, but the line itself was not displayed.
- Behaviour of `Project User.project_status` as Text Editor (develop) on the target site; and whether the legacy `project_update.daily_reminder` is scheduled anywhere (it is not referenced in `hooks.py` @ version-15 by the grep in 16).
- Runtime behaviour on the live site was not tested; everything here is from source.
