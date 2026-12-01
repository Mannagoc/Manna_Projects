# ClickUp → ERPNext mapping

The app reproduces ClickUp's hierarchy on top of ERPNext's built-in doctypes.

| ClickUp | ERPNext | Notes |
|---|---|---|
| Workspace | the site | one workspace |
| Space | **Project Type** | coloured letter avatar; projects without a type sit under "General" |
| Folder | (none) | folders are flattened; a folder with a single list becomes one project named after the folder |
| List | **Project** | `project_name`, status Open / On hold / Completed / Cancelled |
| Task | **Task** | subject, status, priority, dates, progress, estimate, description (HTML) |
| Subtask | Task with `parent_task` | the parent becomes a group task; ERPNext also adds each child to the parent's `depends_on` |
| Checklist item | Task with `parent_task` | one subtask per checklist item |
| Status | `Task.status` | to do / not started → Open · in progress → Working · in review → Pending Review · complete → Completed |
| Priority | `Task.priority` | urgent → Urgent · high → High · normal → Medium · low → Low · none → Medium |
| Assignees | ToDo rows (`_assign`) | multiple assignees supported |
| Start / due date | `exp_start_date` / `exp_end_date` | Datetime; a date-only ClickUp date becomes `00:00:00` |
| Time estimate | `expected_time` | hours |
| Time tracked | Timesheet rows | one Draft timesheet per user per day |
| Tags | Frappe Tags | `_user_tags` |
| Dependencies | `Task.depends_on` | |
| Comments | Comment (`comment_type = Comment`) | HTML, with `@mentions` |
| Attachments | File (private) | |
| Watchers | Document Follow | best effort |
| Docs | `Project.notes` | |
| Daily meeting | Event (`event_category = Meeting`) + comments | minutes in `Event.description` |
| Audit trail | Version | after change tracking is enabled |

## The migration of 21 October 2026

All ClickUp content was copied to the live ERPNext site; ClickUp itself was not changed.

| Created | Count |
|---|---|
| Project Types ("Manna Projects", "Manna Day to Day Follow Ups") | 2 |
| Projects PROJ-0002 … PROJ-0017 | 16 |
| Tasks (incl. 167 subtasks) | 222 |
| Checklist items as subtasks | 55 |
| Assignments (ToDo) | 64 |
| People tags on follow-up tasks | 17 |

- Every migrated task description ends with a footer linking to its ClickUp task
  (`app.clickup.com/t/<id>`), which also stops a re-run from creating duplicates.
- ClickUp user "manager" (mannagoc12@gmail.com) had no ERPNext account and was mapped to
  `manager@mannarubber.com` (Saji Kumar) — an assumption to verify.
- Companies: software projects → Manna Group Headquarters; follow-up projects → the matching
  company where one exists (Hi-Tech Pretreads → Hi-Tech Rubber Industries), otherwise
  Manna Group Headquarters.
- Not migrated: two file attachments (noted in the task footers) and watchers. ClickUp held
  no comments.
- The older hand-made project PROJ-0001 "Manna IT Developments" overlaps with the migrated
  data and was left in place for the managers to decide on.
