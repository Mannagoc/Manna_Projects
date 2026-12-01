# Frappe built-in doctypes: exact schema and behaviour (frappe/frappe `version-16`)

Written for the manna-projects React SPA (session cookie, `/api/resource`, `/api/method`) on a Frappe Cloud ERPNext site (**live: Frappe 16.31.0 / ERPNext 16.32.3 / HRMS 16.16.0**, see `docs/LIVE_SITE_FACTS.md`). No custom doctypes, fields or server code may be added. Companion document: `permissions-model.md` (permission engine, hooks, the setup plan).

## 0. Sources, versions, method

Every fact below was read from files fetched on 2026-10-19 from `https://raw.githubusercontent.com/frappe/<repo>/version-16/<path>` (plus the `version-16` tarballs of frappe/erpnext/hrms for the role grep). Copies: `C:\Users\eldho\AppData\Local\Temp\claude\C--Users-eldho\b5d0f4f0-4a99-4e43-9d5e-1aa3cfcdc964\scratchpad\research\src\doctypes-perms\<repo>\<path>`. JSON schemas were tabulated with `scratchpad\research\scripts\schema.py` (run with `python -I`; downloads were never executed).

| Repo | `__version__` at branch HEAD | Live site |
|---|---|---|
| frappe/frappe `version-16` | `16.52.0` (`frappe/__init__.py@version-16`) | 16.31.0 |
| frappe/erpnext `version-16` | `16.51.1` | 16.32.3 |
| frappe/hrms `version-16` | `16.51.0` | 16.16.0 |

The branch HEAD is ~20 minor releases ahead of the live site; anything that smells recent is listed in §19 "Unverified". Citation style: `frappe/desk/doctype/todo/todo.py@version-16:149` = that file in frappe/frappe, branch version-16, line 149. ERPNext/HRMS files are prefixed `erpnext/…` / `hrms/…`.

Field tables: layout fields (Section/Column/Tab Break) are omitted; `reqd`/`read_only` show `1` when set; "other" lists non-default flags. Permission tables show the standard JSON `permissions` block (what `Custom DocPerm` rows replace once any exist, see `permissions-model.md` §1.4). Corrections to the earlier v15-based PARTIAL document are marked **[v16 correction]**.

---

## 1. Cross-cutting behaviour an API client must know

### 1.1 Permission composition (summary; details in permissions-model.md)
- `frappe.has_permission(doctype, ptype, doc)` → Administrator always True; with a `doc` → `get_doc_permissions` (controller `has_permission` hooks can only **deny**, then role perms, `if_owner` merge, User Permissions); without a doc → `get_role_permissions`; then DocShare fallback for `read/write/share/submit/email/print`; `select` falls back to `read` (`frappe/permissions.py@version-16:81-226`).
- `meta.permissions` **is replaced by the doctype's Custom DocPerm rows whenever at least one exists** (`frappe/model/meta.py@version-16:640-653`); `get_valid_perms` applies the same all-or-nothing rule per doctype (`frappe/permissions.py@version-16:507-527`).
- List queries (`frappe.get_list`, `/api/resource/<DocType>`, `frappe.client.get_list`) run through `frappe.model.qb_query.DatabaseQuery` → `frappe.qb.get_query` (`frappe/__init__.py@version-16:1363-1383`, `frappe/model/qb_query.py@version-16:213`), whose `Engine.add_permission_conditions` applies (`if_owner` constraint OR User-Permission conditions) AND the `permission_query_conditions` hooks, OR DocShare names (`frappe/database/query.py@version-16:1589-1667`). **[v16 correction]** `frappe/model/db_query.py` still exists but is no longer what `frappe.get_list` calls.

### 1.2 Hook registrations (`frappe/hooks.py@version-16:116-164`)

| DocType | `permission_query_conditions` | `has_permission` |
|---|---|---|
| Event | `frappe.desk.doctype.event.event.get_permission_query_conditions` | `…event.has_permission` |
| ToDo | `frappe.desk.doctype.todo.todo.get_permission_query_conditions` | `…todo.has_permission` |
| User | `frappe.core.doctype.user.user.get_permission_query_conditions` | `…user.has_permission` |
| Notification Log | `…notification_log.get_permission_query_conditions` | `…notification_log.has_permission` |
| Notification Settings | `…notification_settings.get_permission_query_conditions` | `…notification_settings.has_permission` |
| Note | `frappe.desk.doctype.note.note.get_permission_query_conditions` | `…note.has_permission` |
| Kanban Board | `…kanban_board.get_permission_query_conditions` | `…kanban_board.has_permission` |
| Comment | `frappe.core.doctype.comment.comment.get_permission_query_conditions` | `…comment.has_permission` |
| Communication | `…communication.get_permission_query_conditions_for_communication` | `…communication.has_permission` |
| File | `frappe.core.doctype.file.file.get_permission_query_conditions` | `…file.has_permission` |
| **Tag Link** (new in v16) | `frappe.desk.doctype.tag_link.tag_link.get_permission_query_conditions` | — |
| Document Follow | `…document_follow.get_permission_query_conditions` | `…document_follow.has_permission` |
| Prepared Report, Dashboard*, Number Card, Contact, Address, Workflow Action, User Invitation, Custom Sidebar, Dock | also registered | |

**ERPNext v16 registers no `permission_query_conditions` and no `has_permission` hooks at all** (`erpnext/hooks.py@version-16`: only `has_upload_permission = {"Employee": …}` line 337 and portal `has_website_permission` lines 339-351). HRMS has them commented out (`hrms/hooks.py@version-16:145-151`). Project, Task, Timesheet and Employee are therefore governed purely by role perms + User Permissions + DocShare.

Other v16 hook facts: `notification_self_notify_types = ["Alert"]` (line 87; **[v16 correction]** no "Energy Point"); `email_append_to = ["Event","ToDo","Communication"]` (91); `require_type_annotated_api_methods = True` (177); `standard_queries = {"User": "frappe.core.doctype.user.user.user_query"}` (179); `doc_events["*"]["on_update"]` includes `frappe.core.doctype.user_type.user_type.apply_permissions_for_non_standard_user_type` and `frappe.core.doctype.permission_log.permission_log.make_perm_log` (188-189); scheduler: `send_event_digest` daily (289), document-follow digests (280/291/305).

### 1.3 Runtime columns (`frappe/model/__init__.py@version-16:98`)
`optional_fields = ("_user_tags", "_assign", "_liked_by", "_seen")`; `get_permitted_fields` always adds those that exist as columns (lines 250-253), so `fields=["_assign","_user_tags"]` is allowed in list queries. `_assign` = JSON list written by `ToDo.update_in_reference` (§2.4); `_comments` = JSON `[{"name": …}]` of the last 100 `Comment`-type comments (`comment.py@version-16:257-283`); `_user_tags` = `",".join(tags)` with **no leading comma** (`tag.py@version-16:113`); `_liked_by` JSON list. All written with `update_modified=False` and never produce Versions.

### 1.4 `getdoc` / `get_docinfo` (`frappe/desk/form/load.py@version-16`)
`getdoc(doctype, name)` (24-59): `doc.check_permission("read")`, `apply_fieldlevel_read_permissions()` (strips permlevel fields the user can't read), `add_viewed`, `get_docinfo`, `add_seen`. `get_docinfo(doc|doctype,name)` (94-138) → `frappe.response["docinfo"]` = `comments, shared, assignment_logs, attachment_logs, info_logs, like_logs, workflow_logs` (split by `comment_type`, 141-175; rows carry `name, creation, content, owner, comment_type, published`; `content` of type Comment is run through `frappe.utils.markdown`), `attachments`, `communications`, `automated_messages`, `versions` (last 10 `Version` rows `name, owner, creation, data` via `frappe.get_all`, **only if `meta.track_changes`**, 243-252), `assignments` (open ToDos `name, allocated_to as owner, description, status`, 400-410), `permissions` (= `frappe.permissions.get_doc_permissions(doc)`, line 125), `shared`, `views`, `additional_timeline_content`, `milestones`, `is_document_followed`, `tags` (comma-joined Tag Link rows, 434-447), `document_email`, `user_info`. Because these helpers use `frappe.get_all` after the document-level read check, this is the route by which a user **without role-level read on Version/Comment/ToDo** sees a document's versions, comments and assignees. `get_communications(doctype, name, start=0, limit=20)` is also whitelisted (255-261).

### 1.5 `frappe.client` entry points (`frappe/client.py@version-16`)
`get_list(doctype, fields, filters, group_by, order_by, limit_start, limit_page_length=20, parent, debug, as_dict, or_filters, expand)` (26-40); `set_value(doctype, name, fieldname|dict, value)` → full `doc.save()` (183-217; standard fields refused); `insert(doc)` (220); `save(doc)` (245); `submit`, `cancel`, `delete(doctype, name)` (296) → `frappe.delete_doc` → `doc.check_permission("delete")` (`frappe/model/delete_doc.py@version-16:291-297`); `has_permission(doctype, docname, perm_type="read")` → `{"has_permission": bool}` (324-332); **`get_doc_permissions(doctype, docname)` → `{"permissions": get_doc_permissions(doc)}`** (335-343, the full evaluated dict); `attach_file(filename, filedata, doctype, docname, folder, decode_base64, is_private, docfield)` (369-411; read via `get_lazy_doc(check_permission=True)` plus File validation = write on the target). REST `/api/resource` (`frappe/api/v1.py@version-16:12-80`) maps to `frappe.client.get_list`, `new_doc(...).insert()`, `doc.save()`, `frappe.delete_doc`, `doc.check_permission("read")`; no user-type gate in that file.

---

## 2. ToDo (`frappe/desk/doctype/todo/todo.json|.py@version-16`, module Desk)

Flags: `autoname=hash`, `naming_rule=Random`, `document_type=Setup`, `email_append_to=1`, `quick_entry=1`, `track_changes=1`, `track_seen=1`, `allow_bulk_edit=1`, `row_format=Dynamic`, `title_field=description`, `subject_field=description`, `sender_field=sender`, `search_fields=description, reference_type, reference_name`, `sort_field=creation DESC`.

| fieldname | type | options | reqd | default | read_only | other |
|---|---|---|---|---|---|---|
| status | Select | Open / Closed / Cancelled |  | Open |  | in_list_view, in_standard_filter |
| priority | Select | High / Medium / Low |  | Medium |  | in_list_view |
| color | Color |  |  |  |  |  |
| date | Date (label "Due Date") |  |  | Today |  | in_list_view, allow_in_quick_entry |
| description | Text Editor |  | 1 |  |  | in_global_search |
| reference_type | Link | DocType |  |  |  | in_list_view |
| reference_name | Dynamic Link | reference_type |  |  |  |  |
| role | Link | Role |  |  |  |  |
| assigned_by | Link | User |  |  |  | ignore_user_permissions |
| assigned_by_full_name | Read Only |  |  |  |  | fetch_from=assigned_by.full_name |
| sender | Data | Email |  |  |  | hidden |
| assignment_rule | Link | Assignment Rule |  |  | 1 |  |
| allocated_to | Link | User |  |  |  | in_standard_filter, ignore_user_permissions |

Permissions: **All** read/write/create/delete/report/share/print/email; **System Manager** read/write/create/report/export/share/print/email (no delete).

### 2.4 Controller (`todo.py@version-16`)
- `validate` (40-66): new ToDo → prepares an **"Assigned"** comment `"{assigned_by} self assigned this task: {description}"` (assigned_by == allocated_to) or `"{assigned_by} assigned {allocated_to}: {description}"`; on update with a changed `status` → **"Assignment Completed"** comment `"{user} removed their assignment."` (allocated_to == session user) or `"Assignment of {allocated_to} removed by {session user}"`.
- `on_update` (68-72): adds that comment on the reference document (`frappe.get_doc(...).add_comment`, 78-82) then `update_in_reference()`. `on_trash` (74-76): deletes `Communication Link` rows then `update_in_reference()`.
- `update_in_reference` (88-135), **how `_assign` is recomputed**: `assignments = frappe.db.get_values("ToDo", {"reference_type", "reference_name", "status": ("not in", ("Cancelled","Closed")), "allocated_to": ("is","set")}, "allocated_to", pluck=True, for_update=True); assignments.reverse()` → `frappe.db.set_value(reference_type, reference_name, "_assign", json.dumps(assignments) if assignments else "", update_modified=False)` (singles via `set_single_value`). **Only `Open` ToDos with an assignee count**; a missing `_assign` column is added on the fly (`add_column(..., "_assign", "Text")`).
- `get_permission_query_conditions(user)` (149-161), exact:
  ```python
  todo_roles = frappe.permissions.get_doctype_roles("ToDo")
  todo_roles = set(todo_roles) - set(AUTOMATIC_ROLES)
  if any(check in todo_roles for check in frappe.get_roles(user)):
      return None
  else:
      return """(`tabToDo`.allocated_to = {user} or `tabToDo`.assigned_by = {user} or `tabToDo`.owner = {user})""".format(user=frappe.db.escape(user))
  ```
- `has_permission(doc, ptype="read", user=None)` (164-172), exact:
  ```python
  todo_roles = frappe.permissions.get_doctype_roles("ToDo", ptype)
  todo_roles = set(todo_roles) - set(AUTOMATIC_ROLES)
  if any(check in todo_roles for check in frappe.get_roles(user)):
      return True
  else:
      return doc.allocated_to == user or doc.assigned_by == user or doc.owner == user
  ```
  `get_doctype_roles` reads `meta.permissions` (= Custom DocPerm rows once any exist) for rows having that ptype (`permissions.py@version-16:579-582`); `AUTOMATIC_ROLES = ("Guest","All","Desk User","Administrator")` (33-40). With stock rows only `System Manager` survives the subtraction, so everybody else sees own/assigned ToDos only. Giving a role `read` on ToDo lifts the list condition entirely for that role (permissions-model.md §5.6).
- `new_todo(description)` whitelisted (175-177). Index `(reference_type, reference_name)` (145-146).

### 2.5 Assignment API (`frappe/desk/form/assign_to.py@version-16`)
`add(args)` (43-55) → `_add` (58-144): per assignee, **`frappe.get_doc(doctype, name).check_permission()` = read** (72-73); an existing Open ToDo for that user → "Already in the following Users ToDo list"; otherwise inserts ToDo `{allocated_to, reference_type, reference_name, description (default "Assignment for {doctype} {name}"), priority (default Medium), status Open, date (default nowdate()), assigned_by (default session user), assignment_rule}` with **`ignore_permissions=True`** (85-98); sets an `assigned_to` field if the doctype has one; if the assignee lacks permission on the doc → `frappe.share.add(doctype, name, assign_to)` (read share) unless System Settings `disable_document_sharing` (then throws) (106-118); auto-follow when `User.follow_assigned_documents`; `notify_assignment(... action="ASSIGN")`; returns `get(args)` = open ToDos (`allocated_to as owner, name`, **limit 5**, 26-40). `remove(doctype, name, assign_to)` (181-187) → `set_status(status="Cancelled")`; `close(doctype, name, assign_to)` (204-209) throws unless `assign_to == session user`; `set_status` (212-241) checks **read** on the doc, saves the ToDo with `ignore_permissions=True`, notifies. `notify_assignment` (269-308): skipped when self-assigned or user disabled; Notification Log `type="Assignment"`, subject `"{user} assigned a new task {doctype} {title} to you"` (ASSIGN) / `"Your assignment on {doctype} {title} has been removed by {user}"` (CLOSE), `email_content=<div>{description}</div>`. **Consequence: a user with only read on Task can still add/remove assignments** (the SPA must hide the controls; the server will not stop them).

---

## 3. Comment (`frappe/core/doctype/comment/comment.json|.py@version-16`, module Core)

Flags: `editable_grid=1`, `quick_entry=1`, `track_changes=1`, `allow_bulk_edit=1`, `row_format=Dynamic`, `title_field=comment_type`, `sort_field=creation DESC`.

| fieldname | type | options | reqd | default | read_only | other |
|---|---|---|---|---|---|---|
| comment_type | Select | Comment / Like / Info / Label / Workflow / Created / Submitted / Cancelled / Updated / Deleted / Assigned / Assignment Completed / Attachment / Attachment Removed / Shared / Unshared / Bot / Relinked / Edit | 1 | Comment |  |  |
| comment_email | Data |  |  |  |  | in_list_view |
| subject | Text |  |  |  |  |  |
| comment_by | Data |  |  |  |  | in_list_view |
| published | Check |  |  | 0 |  |  |
| seen | Check |  |  | 0 |  |  |
| reference_doctype | Link | DocType |  |  |  | in_list_view |
| reference_name | Dynamic Link | reference_doctype |  |  |  |  |
| reference_owner | Data |  |  |  | 1 |  |
| content | HTML Editor |  |  |  |  | in_list_view, ignore_xss_filter |
| ip_address | Data |  |  |  |  | hidden |

Permissions: **System Manager** and **Website Manager** only (read/write/create/delete/report/export/share/print/email). No `All`/`Desk User` row.

Behaviour: `validate` (69-74) defaults `comment_email` to the session user and always runs `frappe.utils.sanitize_html(content, always_sanitize=True, disallowed_tags=["form","input","button"])`. `after_insert` (59-67) → `notify_mentions(reference_doctype, reference_name, content, source_doctype="Comment", source_name=name)` and realtime `docinfo_update` (only for Like/Assigned/Assignment Completed/Comment/Attachment/Attachment Removed, 85-104). `on_update` (76-79) → `update_comment_in_doc` (`_comments`, only `comment_type == "Comment"` with content, 213-230). `on_trash` (81-83) removes itself from `_comments`.

`has_permission(doc, ptype="read", user=None, debug=False)` (125-151): **`if ptype != "read": return True`** — write/delete are decided by role perms alone. For read it walks the reference chain (max depth 10, cycle-safe): no reference → True; non-Comment reference → `frappe.has_permission(reference_doctype, ptype="read", doc=reference_name, user=user)`; a chain never reaching a document → False.
`get_permission_query_conditions(user)` (154-169): Administrator → `""`; else `` (`tabComment`.`reference_doctype` IS NULL OR `tabComment`.`reference_doctype` = '' OR `tabComment`.`reference_doctype` IN (<get_doctypes_with_read(user)>)) `` — doctype-level only. `get_document_comments(reference_doctype, reference_name, fields, comment_types=None, extra_filters=None, user=None)` (172-210) is the helper `getdoc` uses (probes the hook per comment type, then `frappe.get_all`).

Mentions (`frappe/desk/notifications.py@version-16:440-497`): `extract_mentions(txt)` parses the HTML with BeautifulSoup and takes every element with **CSS class `mention`**; the user id is the **`data-id` attribute**; `data-is-group="true"` → `data-id` is a `User Group` and all its `user_group_members[].user` are added. The SPA must emit `<span class="mention" data-id="user@x.com">@Name</span>`. `notify_mentions` creates a Notification Log `{"type": "Mention", "document_type", "document_name", "source_doctype", "source_name", "subject": "<b>{sender}</b> mentioned you in a comment in <b>{doctype}</b> <b class='subject-title'>{title}</b>", "from_user", "email_content": <comment HTML>}` for mentioned users that are `enabled=1`, `user_type="System User"`, `allowed_in_mentions=1` (455-462).

RPC entry points (`frappe/desk/form/utils.py@version-16`): `add_comment(reference_doctype, reference_name, content, comment_email, comment_by)` (26-49, POST/PUT): `reference_doc = frappe.get_lazy_doc(reference_doctype, reference_name, check_permission=True)` (= **read**), forces `comment_type="Comment"`, `comment_email=session user`, `comment_by=get_fullname()`, `content = extract_images_from_html(reference_doc, content, is_private=True)`, **`comment.insert(ignore_permissions=True)`**, auto-follow if `User.follow_commented_documents`; returns the Comment. `update_comment(name, content)` (52-67): only `Administrator` or `doc.owner` ("Comment can only be edited by the owner"), read on the reference doc, `save(ignore_permissions=True)`. `update_comment_publicity(name, publish)` (70-77): owner or System Manager. There is **no whitelisted delete**; `frappe.client.delete("Comment", …)` needs role-level `delete` on Comment (hook returns True for non-read ptypes) → ordinary users cannot delete their own comments.

---

## 4. Version (`frappe/core/doctype/version/version.json|.py@version-16`, module Core)

Flags: `autoname=hash`, `naming_rule=Random`, `document_type=Setup`, **`in_create=1`**, `quick_entry=1`, `row_format=Compressed`, `track_changes=1`, `allow_bulk_edit=1`, `title_field=docname`, `sort_field=creation DESC`.

| fieldname | type | options | reqd | default | read_only | other |
|---|---|---|---|---|---|---|
| ref_doctype | Link | DocType | 1 |  |  | in_list_view |
| docname | Data |  | 1 |  |  | in_list_view |
| data | Code |  |  |  |  | hidden |
| table_html | HTML |  |  |  |  |  |

Permissions: **System Manager** read/report/export; **Administrator** read/delete. No hooks → a role with read lists every Version regardless of document permissions. Index `(ref_doctype, docname)` (228-229).

When written (`frappe/model/document.py@version-16:1591-1614`): `save_version()` runs after every insert/save (`run_post_save_methods`) and returns without writing when `not meta.track_changes`, doctype is Version, `self.flags.ignore_version`, `frappe.flags.in_install`, or (no `_doc_before_save` and `in_patch`); `_save` sets `flags.ignore_version = frappe.in_test if ignore_version is None else ignore_version` (577). Compare doc = `_doc_before_save` (or the `amended_from` doc); an insert produces a Version only when `flags.updater_reference` is set (1610-1611, `version.py:59-73`). Raw `frappe.db.set_value` writes (assignments, tags, likes, `mark_as_read`) never create Versions; `frappe.client.set_value`/`save`/`PUT /api/resource` do. `track_changes` is the DocType-level Check "Track Changes" (`frappe/core/doctype/doctype/doctype.json@version-16` field 9) — enabled per doctype via Property Setter (§11.2).

`data` JSON shape (`version.py@version-16:47-57, 102-225`): `self.data = frappe.as_json(diff, indent=None, separators=(",",":"))`; keys always present when a diff exists:

| key | element | notes |
|---|---|---|
| `changed` | `[fieldname, old, new]` | parent scalar fields; for fieldtypes **not** in `["Markdown Editor","Text Editor","Code","HTML Editor"]` the values are **formatted display strings** (`old.get_formatted(fieldname)` when truthy, 180-183); Link/Dynamic Link `cstr`-ed; `name`/`docstatus` changes appended (213-219). For a `Link` whose target has `show_title_field_in_link` and a title field ≠ `name`, the **title values** are stored instead of the ids (190-209) — Project has `show_title_field_in_link=1` (`erpnext/projects/doctype/project/project.json@version-16`), so `Task.project` changes show project names. |
| `added` | `[table_fieldname, row.as_dict()]` | new child rows (173) |
| `removed` | `[table_fieldname, row.as_dict()]` | deleted child rows (176-178) |
| `row_changed` | `(table_fieldname, row_index, row_name, [[child_fieldname, old, new], …])` | code order is **index before row name** (171); the docstring (111-113) says the opposite — trust the code |
| `data_import`, `updater_reference` | flags | 131-132 |
| `impersonated_by`, `audit_user` | user id | only when in session (38-45) |

Datetime: `None` vs `""` treated equal (147-149); virtual fields and no-value fieldtypes ignored (139-141). `onload` (78-99) adds `__onload.html_diffs` only when the Version form loads.

---

## 5. Event, Event Participants, Event Notifications (`frappe/desk/doctype/event/*@version-16`, module Desk)

Flags: `autoname=EV.#####`, `naming_rule=Expression`, `document_type=Document`, `allow_import=1`, `allow_bulk_edit=1`, `email_append_to=1`, `grid_page_length=50`, `read_only=1` ("User Cannot Search" flag), `row_format=Dynamic`, `track_changes=1`, `track_seen=1`, `track_views=1`, `title_field=subject`, `subject_field=subject`, `sender_field=sender`, `sort_field=creation DESC`.

| fieldname | type | options | reqd | default | read_only | other |
|---|---|---|---|---|---|---|
| subject | Small Text |  | 1 |  |  | in_list_view |
| event_category | Select | Event / Meeting / Call / Sent/Received Email / Other |  |  |  |  |
| event_type | Select | Private / Public | 1 |  |  | in_list_view, search_index |
| send_reminder | Check |  |  | **1** |  | "Send an email reminder in the morning" |
| repeat_this_event | Check |  |  | 0 |  |  |
| starts_on | Datetime |  | 1 |  |  |  |
| ends_on | Datetime |  |  |  |  |  |
| all_day | Check |  |  | 0 |  |  |
| repeat_on | Select | "" / Daily / Weekly / Monthly / Quarterly / Half Yearly / Yearly |  |  |  | depends_on=repeat_this_event |
| repeat_till | Date |  |  |  |  | depends_on=repeat_this_event |
| monday … sunday | Check ×7 |  |  | 0 |  | depends_on repeat_on==="Weekly" |
| color | Color |  |  |  |  |  |
| description | Text Editor |  |  |  |  | in_global_search |
| event_participants | Table | Event Participants |  |  |  |  |
| status | Select | Open / Completed / Closed / Cancelled |  | Open |  | in_list_view |
| google_calendar_id | Data |  |  |  | 1 | fetch_from=google_calendar.google_calendar_id |
| google_calendar_event_id | Data |  |  |  | 1 | no_copy, length=320 |
| sync_with_google_calendar | Check |  |  | 0 |  |  |
| google_calendar | Link | Google Calendar |  |  |  |  |
| pulled_from_google_calendar | Check |  |  | 0 | 1 |  |
| sender | Data | Email |  |  | 1 |  |
| add_video_conferencing | Check |  |  | 0 |  |  |
| google_meet_link | Small Text |  |  |  | 1 | no_copy |
| links | Table | Dynamic Link |  |  |  |  |
| reference_doctype | Link | DocType |  |  |  |  |
| reference_docname | Dynamic Link | reference_doctype |  |  |  |  |
| notifications | Table | Event Notifications |  |  |  |  |
| location | Data |  |  |  |  |  |
| attending | Select | "" / Yes / No / Maybe |  |  |  |  |

**Event Participants** (child, `track_changes=1`): `reference_doctype` Link DocType reqd; `reference_docname` Dynamic Link reqd; `email` Data Email (filled from the linked Contact by `set_participants_email`, `event.py:207-221`); `attending` Select ""/Yes/No/Maybe. **Event Notifications** (child): `type` Select Notification/Email (default Notification), `before` Int, `interval` Select (empty options), `time` Time.

Permissions: **Desk User** read/write/create/report/share/print/email (no delete); **System Manager** all incl. delete/import/export; **All** read/report/export/share/print/email.

Controller (`event.py@version-16`): `validate` (99-119): `starts_on` defaults to now; `ends_on=None` when equal to `starts_on`; from/to validated; `"Daily Events should finish on the Same Day."`; Google checks. `before_save` → `set_participants_email`; `on_update` → `sync_communication` (Communications for participants whose doctype has `allow_events_in_timeline`); `on_trash` deletes those Communications and user-settings entries (127-136).
- `get_permission_query_conditions(user)` (286-295), exact: `` (`tabEvent`.`event_type`='Public' or `tabEvent`.`owner`=<user>) `` + `` or `tabEvent`.`name` in (<DocShare-shared names>) `` (only if any) + `` or exists (select 'x' from `tabEvent Participants` ep where ep.parent=`tabEvent`.name and ep.email=<user>) ``.
- `has_permission(doc, ptype=None, user=None)` (298-308): `event_type == "Public" or owner == user` → True; a participant whose `email == user` → **False for write/create/delete, True otherwise**; else False. A hook can only deny, so a Private event is invisible even to System Managers unless owner/participant/shared. Public events are writable by anyone whose role has write (Desk User → every System User).
- `update_attending_status(event_name, attendee, status)` (241-261): another user's status needs owner or write. `delete_communication(event, reference_doctype, reference_docname)` (264).
- `get_events(start: str|date, end: str|date, user: str|None=None, for_reminder: bool=False, filters: str|list|dict|None=None) -> list` (342-432), `@http_cache(max_age=300)`: `user` other than caller → `frappe.only_for("System Manager")`; SQL restricts to `event_type='Public' OR owner=user OR EXISTS DocShare` **AND `status='Open'`** (409-420), `AND send_reminder = 1` when `for_reminder` (424); recurrences expanded per occurrence.
- `send_event_digest()` (311-339, daily scheduler): for every enabled System User with `enable_email_event_reminders` (`is_email_enabled_for_feature`), emails today's `get_events(..., for_reminder=True)` → only events with `send_reminder=1`. **Set `send_reminder: 0` on app-created meetings.**

---

## 6. Note + Note Seen By (`frappe/desk/doctype/note/*@version-16`, module Desk)

Flags: `autoname=hash`, `naming_rule=Random`, `document_type=Document`, `quick_entry=1`, `track_changes=1`, `allow_bulk_edit=1`, `grid_page_length=50`, `row_format=Dynamic`, `title_field=title`, `sort_field=creation DESC`.

| fieldname | type | options | reqd | default | permlevel | other |
|---|---|---|---|---|---|---|
| title | Data |  | 1 |  | 0 | in_list_view |
| public | Check |  |  | 0 | **1** | bold, print_hide |
| notify_on_login | Check |  |  | 0 | **1** | depends_on=public |
| notify_on_every_login | Check |  |  | 0 | **1** | depends_on=notify_on_login |
| expire_notification_on | Datetime |  |  |  | **1** | search_index |
| content | Text Editor |  |  |  | 0 | in_global_search |
| seen_by | Table | Note Seen By |  |  | **2** |  |

Note Seen By (child): `user` Link User (permlevel 2). **[v16 correction]** `public`/`notify_*` are permlevel-1 fields.

Permissions: System Manager lvl0 full, lvl1 read/write, lvl2 read/write; **Desk User** lvl0 read/report/export/print, lvl0 `if_owner` write/create/delete/share/email, lvl1 read only. So a Desk User can create/edit/delete **own** notes but **cannot set `public`** (permlevel-1 write is System Manager only; the value is silently reset by `validate_higher_perm_levels`, `document.py@version-16:1023-1046`).

Controller (`note.py@version-16`): `validate` (29-39): `expire_notification_on` = creation + 7 days when `notify_on_login`; `notify_on_login=0` unless `public`; empty content → `<span></span>`; `sanitize_html(always_sanitize=True)`. `get_permission_query_conditions(user)` (74-78) = `` (`tabNote`.owner = <user> or `tabNote`.public = 1) ``; `has_permission(doc, user)` (81-82) = `bool(doc.public or doc.owner == user)` for every ptype; role perms then decide (Desk User write is `if_owner` → owner only; a role with plain write can edit public notes). Whitelisted: `mark_as_seen(note)` (POST, 57-71: read check, saves as Administrator with `ignore_version=True`), `reset_notes()` (94-97).

---

## 7. Tag + Tag Link (`frappe/desk/doctype/tag/*`, `tag_link/*@version-16`, module Desk)

Tag: `autoname=Prompt` (name = tag text), `naming_rule=Set by user`, `allow_rename=1`, `allow_bulk_edit=1`; one field `description` Small Text. Permissions: System Manager full; **All** read/write/create/report/export/share/print/email (no delete).
Tag Link: doctype `read_only=1`; fields `title` Data ro, `tag` Link Tag ro, `document_type` Link DocType ro, `document_name` Dynamic Link ro. Permissions identical to Tag. Index `(document_type, document_name)` (`tag_link.py:31-32`). **New v16 hook** `get_permission_query_conditions(user)` (`tag_link.py@version-16:35-45`): Administrator → `""`; no readable doctypes → `" 1 = 0 "`; else `` `tabTag Link`.`document_type` in (<get_doctypes_with_read(user)>) ``.

API (`tag.py@version-16`): `add_tag(tag, dt, dn, color=None)` (35-41), `add_tags(tags, dt, docs, color=None)` (43), `remove_tag(tag, dt, dn)` (53), `get_tagged_docs(doctype, tag)` (59-63, `_user_tags like <tag>` — caller passes the LIKE pattern), `get_tags(doctype, txt)` (66), `get_documents_for_tag(tag)` (178, strips the first character: expects `#tag`), `get_tags_list_for_awesomebar()` (201). `DocTags(dt).update(dn, tl)` (106-115) writes `_user_tags = ",".join(tl)` with `update_modified=False`, then `update_tags(doc, tags)` (147-152) which calls **`doc.check_permission("write")`** and syncs Tag Link rows (insert `ignore_permissions=True`). Missing `_user_tags` column added via `add_column(dt, "_user_tags", "Data")` (129-133).

---

## 8. File (`frappe/core/doctype/file/file.json|.py@version-16`, module Core) and uploads

Flags: `allow_import=1`, `allow_bulk_edit=1`, `default_view=File`, `force_re_route_to_default_view=1`, `row_format=Dynamic`, `track_changes=1`, `title_field=file_name`, `sort_field=creation DESC`.

| fieldname | type | options | default | read_only | other |
|---|---|---|---|---|---|
| file_name | Data |  |  | 1 | in_global_search |
| is_private | Check |  | 0 |  | depends_on=!is_folder |
| is_home_folder / is_attachments_folder | Check |  | 0 |  | hidden |
| file_size | Int | File Size |  | 1 | in_list_view |
| file_url | Code |  |  | 1 |  |
| thumbnail_url | Small Text |  |  | 1 |  |
| folder | Link | File |  | 1 | hidden, length=255 |
| is_folder | Check |  | 0 | 1 |  |
| attached_to_doctype | Link | DocType |  | 1 | in_standard_filter |
| attached_to_name | Data |  |  | 1 |  |
| attached_to_field | Data |  |  | 1 |  |
| old_parent | Data |  |  |  | hidden |
| content_hash | Data |  |  | 1 |  |
| uploaded_to_dropbox / uploaded_to_google_drive | Check |  | 0 | 1 |  |
| file_type | Data |  |  | 1 | in_list_view, in_standard_filter |

Permissions: **System Manager** all; **All** read/write/create/delete (no report/export/share/print/email).

`has_permission(doc, ptype=None, user=None, debug=False)` (1020-1057): Administrator → True; `not is_private and ptype in ("read","select")` → True; non-Guest owner → True; non-Guest with a DocShare granting `read/write/share/submit` → True; attached to a document → `frappe.get_lazy_doc` (missing module/doc → False) then **write/create/delete → `ref_doc.has_permission("write")`, everything else → `ref_doc.has_permission("read")`**; else False. **[v16 correction]** the v15 `ptype == "create"` role shortcut is gone.
`get_permission_query_conditions(user)` (1060-1110): Administrator → `""`; users **without the `Desk User` role → `` `tabFile`.`owner` = <user> ``** only; otherwise OR of `(is_private = 0)`, `(attached_to_doctype IS NULL AND owner = user)`, `attached_to_doctype IN (<openly readable doctypes>)`, per if_owner-only doctype an `EXISTS(... owner = user)` (+ shared names), per User-Permission-scoped doctype an `EXISTS(...)` with the link-field conditions (1098-1108). So `GET /api/resource/File?filters=[["attached_to_doctype","=","Task"],["attached_to_name","=",…]]` works for anyone with read on Task.

Rules: `set_is_private` (941-946): `is_private = cint(file_url.startswith("/private"))` when not already private; `validate_attachment_references` (198-216): `attached_to_name` must be str/int, then unless `flags.ignore_permissions` → `frappe.handler.check_write_permission(attached_to_doctype, attached_to_name)` → **write on the target document is required to attach**; `enforce_public_file_restrictions` (218): public files may be limited to System Managers by System Settings `only_allow_system_managers_to_upload_public_files`.

Upload entry point `POST /api/method/upload_file` (`frappe/handler.py@version-16:129-237`, `allow_guest=True, methods=["POST"]`): multipart fields `file`, `is_private`, `doctype`, `docname`, `fieldname`, `file_url`, `folder` (default "Home"), `method`, `file_name`, `optimize` (+`max_width`,`max_height`, images only), `library_file_name`, chunking `chunk_index`/`total_chunk_count`/`chunk_byte_offset`/`total_file_size` (182-200). Non-guests: `check_write_permission(doctype, docname)` (175-176; `frappe.get_lazy_doc(doctype, name, check_permission="write")`, or doctype-level write when no name, 240-250). Users **without desk access** (and guests) are limited to `ALLOWED_MIMETYPES` (JPG, PNG, GIF, PDF, TXT, CSV, Microsoft documents) (214-217). Creates `File {attached_to_doctype, attached_to_name, attached_to_field, folder, file_name, file_url, is_private: cint(is_private), content}` (225-237) → **omitted `is_private` = public file**. `uploadfile` (base64) does not exist in v16.

---

## 9. Notification Log (+ Notification Type, Notification Settings) (`frappe/desk/doctype/notification_log/*@version-16`, module Desk)

Flags: `editable_grid=1`, `hide_toolbar=1`, **`in_create=1`**, `row_format=Dynamic`, `track_seen=1`, `title_field=title`, `sort_field=creation DESC`.

| fieldname | type | options | default | read_only | other |
|---|---|---|---|---|---|
| type | Link | **Notification Type** |  |  | in_list_view, in_standard_filter |
| title | Small Text |  |  |  | in_list_view |
| description | Text Editor |  |  |  |  |
| document_type | Link | DocType |  |  |  |
| document_name | Data |  |  |  | search_index |
| source_doctype | Link | DocType |  | 1 |  |
| source_name | Dynamic Link | source_doctype |  | 1 |  |
| app | Select | (dynamic) |  |  | in_standard_filter |
| link | Small Text |  |  |  |  |
| for_user | Link | User |  | 1 | search_index |
| from_user | Link | User |  | 1 |  |
| read | Check |  | 0 |  | ignore_user_permissions |
| attached_file | Code | JSON |  |  | hidden |
| subject | Text |  |  |  |  |
| email_content | Text Editor |  |  |  |  |
| email_header | Data |  |  |  |  |

Notification Type (`notification_type.json`): `autoname=field:type_name`, fields `type_name` (Data reqd unique), `enabled` (Check default 1); System Manager only. Permissions on Notification Log: **All** read/report/export/share/print/email (nobody has write/create — logs are inserted server-side with `ignore_permissions`).

`get_permission_query_conditions(for_user)` (104-111): Administrator → None; else `` (`tabNotification Log`.for_user = <user>) ``. `has_permission(doc, ptype="read", user=None)` (114-117): `user == "Administrator" or doc.for_user == user`.
Behaviour: `before_insert` (41-59) mirrors `title↔subject`, `description↔email_content`, resolves `app`; `after_insert` (61-68) realtime `notification`, marks Notification Settings `seen=0`, emails when `is_email_notifications_enabled_for_type(for_user, type)`. `enqueue_create_notification(users, doc, dedupe_on=None)` (132-162) → `make_notification_logs` (165-177): recipients = enabled Users with those emails that pass `is_notifications_enabled` (193-197); **no log when `for_user == from_user` unless `type` in `notification_self_notify_types` (= `["Alert"]`)**. `clear_old_logs(days=180)` by `creation`. Email gates (`notification_settings.py@version-16:41-98`): `enabled` (default True when missing), `enable_email_notifications`, per-type allow-list table `email_notification_types` (new users seeded with all enabled types, 101-122; an empty table = no emails), per-feature checks `enable_email_event_reminders`, `enable_email_threads_on_assigned_document`. Notification Settings: `autoname=Prompt` (name = user), `in_create=1`, permissions All read/write/create; hooks (160-186): Administrator all, System Manager all but Administrator's, others own only.
Whitelisted: `get_notification_logs(limit=20)` (253-267, `@http_cache(max_age=60)`, `frappe.db.get_list` ordered `creation desc`, returns `{"notification_logs": [all fields], "user_info": {user: {...}}}`); `mark_all_as_read()` (270-278); `mark_as_read(docname)` (281-292, filter `{name, for_user: session user, read: 0}`); `trigger_indicator_hide()`. No `trigger_notifications`.
What creates logs: `assign_to.notify_assignment` (type Assignment), `notify_mentions` (Mention), `frappe.share.notify_assignment` (Share), Notification rules (Alert), apps via `enqueue_create_notification`.

---

## 10. User Permission (`frappe/core/doctype/user_permission/*@version-16`, module Core)

Flags: `allow_import=1`, `editable_grid=1`, `grid_page_length=50`, `row_format=Dynamic`, `track_changes=1`, `title_field=user`, `sort_field=creation DESC`.

| fieldname | type | options | reqd | default | other |
|---|---|---|---|---|---|
| user | Link | User | 1 |  | in_list_view, search_index |
| allow | Link | DocType | 1 |  | in_list_view |
| for_value | Dynamic Link | allow | 1 |  | in_list_view (**[v16 correction]** no `ignore_user_permissions`) |
| is_default | Check |  |  | 0 |  |
| apply_to_all_doctypes | Check |  |  | 1 |  |
| applicable_for | Link | DocType |  |  | depends_on=!apply_to_all_doctypes |
| hide_descendants | Check |  |  | 0 | hidden |

Permissions: **System Manager only**. `validate` (34-79): duplicate on (`allow`,`for_value`,`user`,`applicable_for`,`apply_to_all_doctypes`) → `DuplicateEntryError`; `is_default` overlap check. `on_update`/`on_trash` → `frappe.cache.hdel("user_permissions", user)` + realtime `update_user_permissions`.
Whitelisted: `get_current_user_permissions()` (89-92) → `{<allow doctype>: [{"doc", "applicable_for", "is_default", "hide_descendants"}, …]}` (nested-set descendants added unless `hide_descendants`, 137-140) — **[v16 correction]** `get_user_permissions(user)` is no longer whitelisted; `get_applicable_for_doctype_list(doctype, txt, searchfield, start, page_len, filters)` (163-185, reads `filters["doctype"]`); `check_applicable_doc_perm(user, doctype, docname)` (198-227, SM); `clear_user_permissions(user, for_doctype)` (230-245, SM; deletes all `allow=for_doctype` rows of that user, `frappe.clear_cache()`); `get_user_permission_list(allow, txt=None, start=0, page_length=50)` (248-283, SM); `add_user_permissions(data)` (286-334, SM; `data` JSON/dict `{user, doctype, docname, is_default, hide_descendants, apply_to_all_doctypes, applicable_doctypes: [...]}`; apply-to-all → removes applicable rows and inserts one row; else removes the apply-to-all row and inserts/updates per `applicable_doctypes`; returns 1/0). Server helpers `add_user_permission`/`remove_user_permission` (`permissions.py@version-16:602-636`) are not whitelisted. Effect on access: permissions-model.md §1.6.

---

## 11. DocPerm, Custom DocPerm, Property Setter

### 11.1 DocPerm (`frappe/core/doctype/docperm/docperm.json@version-16`, child table of DocType) and Custom DocPerm (`custom_docperm.json`, standalone, module Core)

| fieldname | type | DocPerm default | Custom DocPerm default | notes |
|---|---|---|---|---|
| role | Link Role (reqd) |  |  | in_list_view |
| if_owner | Check | 0 | 0 |  |
| permlevel | Int | 0 | 0 |  |
| select | Check | 0 | 0 |  |
| read | Check | 1 | **1** |  |
| write | Check | 1 | 0 |  |
| create | Check | 1 | 0 |  |
| delete | Check | 1 | 0 |  |
| submit / cancel / amend | Check | 0 | 0 |  |
| mask | Check | 0 | 0 | new in v16 |
| report | Check | 1 | 0 |  |
| export | Check | 1 | **1** |  |
| import | Check | 0 | 0 |  |
| share / print / email | Check | 1 | 0 |  |
| parent | Data (Custom DocPerm only) |  |  | read_only, search_index = the DocType |

Custom DocPerm flags: `autoname=hash`, `naming_rule=Random`, `allow_import=1`, `editable_grid=1`, **`read_only=1`**, `title_field=parent`, `sort_field=creation ASC`; permissions **System Manager** all. `on_update` → `frappe.clear_cache(doctype=self.parent)` (`custom_docperm.py@version-16:37-38`); `update_custom_docperm(docperm, values)` (44-47) saves with `ignore_permissions`. **A row inserted directly with `POST /api/resource/Custom DocPerm` gets `read=1, export=1` and silently disables every standard DocPerm row of that doctype** (meta.py:640-653) — always go through `frappe.core.page.permission_manager.permission_manager.add/update/remove` (permissions-model.md §1.5), which first copies the standard rows (`setup_custom_perms`, `permissions.py@version-16:695-747`).

### 11.2 Property Setter (`frappe/custom/doctype/property_setter/*@version-16`, module Custom)
Flags: `document_type=Setup`, `track_changes=1`, `search_fields=doc_type,property`, `sort_field=creation DESC`.

| fieldname | type | options | reqd | default | read_only | other |
|---|---|---|---|---|---|---|
| doctype_or_field | Select | "" / DocField / DocType / DocType Link / DocType Action / DocType State | 1 |  |  | read_only after insert |
| value | Small Text |  |  |  |  | in_list_view |
| doc_type | Link | DocType | 1 |  |  | search_index |
| field_name | Data |  |  |  |  | depends_on DocField |
| property | Data |  | 1 |  |  | search_index |
| property_type | Data |  |  |  |  |  |
| default_value | Data |  |  |  |  |  |
| row_name | Data |  |  |  |  | for DocType Link/Action/State |
| module | Link | Module Def |  |  |  |  |
| is_system_generated | Check |  |  | 0 | 1 |  |

Permissions: **Administrator** and **System Manager** read/write/create/delete/report/share/print/email.
Behaviour (`property_setter.py@version-16`): `autoname` (34-37) → `"{doc_type}-{field_name or row_name or 'main'}-{property}"`; `validate` (39-45): `naming_series` fieldtype change blocked; **on insert deletes any other Property Setter with the same `doc_type`/`property`/`field_name`/`row_name`** (43 → `delete_property_setter`, 103-114); **`frappe.clear_cache(doctype=self.doc_type)`** (45); `on_trash` clears the cache too (47-48); `on_update` (54-61) re-validates fields only when `flags.validate_fields_for_doctype` is set (not via REST). Helper `make_property_setter(doctype, fieldname, property, value, property_type, for_doctype=False, …)` (74-100). Application: `Meta.process` → `apply_property_setters` (`meta.py@version-16:165-181, 428-444`): rows with `doctype_or_field == "DocType"` do `self.set(ps.property, cast(ps.property_type, ps.value))` — so a DocType-level setter changes `meta.track_changes` for all subsequent requests after the cache clear. Customize Form produces exactly this (`customize_form.py@version-16:312-319, 540-563`, `doctype_properties["track_changes"] = "Check"` at 744): `{"doctype_or_field": "DocType", "doc_type": "Task", "field_name": null, "property": "track_changes", "value": "1", "property_type": "Check", "is_system_generated": 0}` → name `Task-main-track_changes`.

---

## 12. Document Follow (`frappe/email/doctype/document_follow/*@version-16`, module Email; API `frappe/desk/form/document_follow.py`)
Schema: `editable_grid=1`, **`in_create=1`**, `read_only=1`, `sort_field=creation`. Fields `ref_doctype` Link DocType reqd, `ref_docname` Dynamic Link reqd, `user` Link User reqd (all search_index). Permissions: **System Manager** and **Desk User** full (read/write/create/delete/report/export/share/print/email). Hooks: query `` `tabDocument Follow`.`user` = <user> `` unless System Manager (8-15); `has_permission` = SM or `doc.user == user` (18-24).
API: `update_follow(doctype, doc_name, following: bool|str)` (12), `follow_document(doctype, doc_name)` (23-26, session user only), `unfollow_document(doctype, doc_name)` (82-85). `_follow_document` (28-80) returns False (toast) when: doctype in (Communication, ToDo, Email Unsubscribe, File, Comment, Email Account, Email Domain) or a log type; **doctype has no `track_changes`** ("Can't follow since changes are not tracked."); Administrator; no read on the doc; `User.document_follow_notify` is 0 ("Document follow is not enabled for this user."); needs `create` on Document Follow. Scheduler digests build timelines from Version + Comment rows (123-350). No `get_follow_users` exists.

---

## 13. Role, Has Role, User, User Type

### 13.1 Role (`frappe/core/doctype/role/role.json|.py@version-16`)
`autoname=field:role_name`, `naming_rule=By fieldname`, `allow_rename=1`, `quick_entry=1`, `track_changes=1`, `translated_doctype=1`. Fields: `role_name` Data reqd unique; `home_page` Data; `restrict_to_domain` Link Domain; `disabled` Check 0; `is_custom` Check 0; **`desk_access` Check default 1**; `two_factor_auth` Check 0 (+ HTML/Tab fields). Permissions: System Manager read/write/create/delete/report/share/print/email; **Desk User `select`**. `STANDARD_ROLES = ("Administrator","System Manager","Script Manager","All","Guest")` (10). `validate` → disabled roles are removed from all users (`remove_roles`, 63-65); Guest forced `desk_access=0`. **`on_update`: when `desk_access` changed, every user holding the role is re-evaluated with `User.set_system_user()` and saved if its `user_type` flips** (67-88). `replicate_role(cur_role, new_role)` whitelisted doc method (SM). Roles named in a DocType's permission block are created automatically with `desk_access=1` at install (`frappe/core/doctype/doctype/doctype.py@version-16:1976-2014`).

### 13.2 Has Role (`has_role.json`): `istable=1`, `autoname=hash`; single field `role` Link Role. Child table behind `User.roles` (hidden, permlevel 1, read_only).

### 13.3 User (`frappe/core/doctype/user/user.json|.py@version-16`) — client-relevant fields
Flags: `allow_import`, `allow_rename`, `quick_entry`, `track_changes`, `title_field=full_name`, `search_fields=full_name`, `image_field=user_image`, `make_attachments_public=1`, `route=user`, `sort_field=creation DESC`. `autoname`: name = lower-cased `email` (199-205).

| fieldname | type | options | reqd | default | read_only | permlevel/other |
|---|---|---|---|---|---|---|
| enabled | Check |  |  | 1 | 1 |  |
| email | Data | Email | 1 |  |  | no_copy |
| first_name | Data |  | 1 |  |  |  |
| middle_name / last_name | Data |  |  |  |  |  |
| full_name | Data |  |  |  | 1 | in_standard_filter |
| username | Data |  |  |  |  | unique |
| language | Link | Language |  |  |  |  |
| time_zone | Autocomplete |  |  |  |  |  |
| user_image | Attach Image |  |  |  |  | hidden |
| user_type | Link | User Type |  | System User |  | **permlevel 1**, in_list_view |
| roles | Table | Has Role |  |  | 1 | hidden, **permlevel 1** |
| role_profiles | Table MultiSelect | User Role Profile |  |  |  | permlevel 1 |
| allowed_in_mentions | Check |  |  | 1 |  | mention gate |
| document_follow_notify | Check |  |  | 0 |  | follow gate |
| document_follow_frequency | Select | Hourly / Daily / Weekly |  | Daily |  |  |
| follow_created/commented/shared/assigned_documents | Check |  |  | 0 |  |  |
| thread_notify | Check |  |  | 1 |  |  |
| bulk_actions | Check |  |  | 1 |  |  |
| desk_theme | Select | Light / Dark / Automatic |  |  |  |  |
| last_active | Datetime |  |  |  | 1 |  |
| api_key / api_secret | Data / Password |  |  |  | 1 | permlevel 1 |
| mobile_no, phone, gender, birth_date, location, bio | misc |  |  |  |  |  |

Permissions: **System Manager** lvl0 all (incl. import), lvl1 read/write; **Desk User `select` only** → non-System-Managers list users only via select-type paths (fields limited to `meta.default_fields + search_fields`, `meta.py@version-16:710-711`, `model/__init__.py:246-247`) or `frappe.desk.search.search_link`/`user_query` (`user.py:1232-1262`: `enabled=1`, `docstatus<2`, excludes `Website User` unless `ignore_user_type`, returns `name, full_name`). Hooks (1324-1337): `` (`tabUser`.name not in ('Guest','Administrator')) `` for non-Administrators; `has_permission` denies those two. `validate` (226-267) calls **`set_system_user()`** (413-424): for standard user types `user_type = "System User" if has_desk_access() else "Website User"` where `has_desk_access` = any assigned role with `desk_access=1` (441-450); non-standard types (e.g. "Employee Self Service") reset roles to the type's role (426-439). `on_update` clears sessions when `user_type` changed (367-368). Whitelisted (v16): `get_all_roles()` (929), **`get_current_user_roles()`** (953-960, returns `frappe.get_roles()`), `get_perm_info(role)`, `update_password`, `verify_password`, `user_query`, `switch_theme`, `impersonate`, `generate_keys`, `clear_session`. **[v16 correction]** `get_roles(arg)` is gone (matches LIVE_SITE_FACTS); `get_current_user_roles` exists at branch HEAD — verify on 16.31.

### 13.4 User Type (`frappe/core/doctype/user_type/*@version-16`)
`autoname=Prompt`, `track_changes=1`; fields `is_standard` Check, `user_doctypes` Table User Document Type, `role` Link Role, `select_doctypes` Table (hidden, computed), `apply_user_permission_on` Link DocType, `user_id_field` Select, `user_type_modules` Table, `custom_select_doctypes` Table. Permissions: Administrator read/write/create, System Manager read/write. `on_update` (47-55) for non-standard types: `add_role_permissions_for_user_doctypes` (97-103: `add_permission(doctype, role)` then `update_custom_docperm` with read/write/create/submit/cancel/amend/delete/print/email/share from the row), `add_role_permissions_for_select_doctypes` (133-137: every Link target of those doctypes gets a Custom DocPerm `{select: 1, read: 0, create: 0, write: 0}` — `export` keeps the Custom DocPerm default 1), `add_role_permissions_for_file` (read/create/write on File), `update_users`, `remove_permission_for_deleted_doctypes`. HRMS defines the "Employee Self Service" type with `Timesheet: read/write/create/delete/submit/cancel/amend` (`hrms/setup.py@version-16:639-679`) → this is where the live "Employee Self Service" rows on Task/Project (select + export) and Timesheet come from. `apply_permissions_for_non_standard_user_type` (264-303, hooked on every `on_update`) creates an Employee User Permission for such users.

---

## 14. Kanban Board (+ Column) (`frappe/desk/doctype/kanban_board/*@version-16`, brief)
Flags: `autoname=field:kanban_board_name`, `allow_rename=1`, `editable_grid=1`, `read_only=1`, `track_changes=1`, `allow_bulk_edit=1`. Fields: `kanban_board_name` Data reqd unique; `reference_doctype` Link DocType reqd; `field_name` Select reqd; `columns` Table Kanban Board Column; `card_fields`/`preview_fields` Table Kanban Board Field; `group_by_fields` Table Kanban Board Group Field ("Swimlanes"); `filters` Code JSON (read_only in form); `is_standard` Select No/Yes; `module` Link; `private` Check 0 (editable); `fields` Code JSON ro; `show_labels` Check ro; `use_kanban_v2` Check 0; `title_field` Autocomplete; `show_assigned_to` Check 1; `show_tags_on_card` Check 0; `image_field` Autocomplete; `footer_date_field` Select Modified/Creation. Column (child, `track_changes=1`): `column_name` Data, `status` Select Active/Archived (Active), `indicator` Select Blue/Cyan/Gray/Green/Light Blue/Orange/Pink/Purple/Red/Yellow (Gray), `order` Code (JSON list of docnames).
Permissions: Desk User read; Desk User `if_owner` read/write/create/delete; System Manager full. Hooks (255-272): query `` (`tabKanban Board`.private=0 or `tabKanban Board`.owner=<user>) ``; `has_permission`: `private == 0` or Administrator or owner → True. Whitelisted (275-733): `get_kanban_boards(doctype)`, `get_kanban_board_data()` (form_dict args), `get_kanban_group_values(board_name, group_by, filters=None)`, `get_kanban_column_page()`, `add_column(board_name, column_title)`, `archive_restore_column(board_name, column_title, status)`, `update_order(board_name, order)`, `update_order_for_single_card(...)`, `add_card(board_name, docname, colname)`, `quick_kanban_board(doctype, board_name, field_name, project=None)`, `update_column_order`, `set_indicator`, `save_settings`. Card moves call `frappe.set_value` → full document save (needs write on the card's doctype).

## 15. Activity Log (`frappe/core/doctype/activity_log/*@version-16`, brief)
Flags: `allow_import=1`, `allow_bulk_edit=1`, `document_type=Setup`, `row_format=Dynamic`, `track_seen=1`, `title_field=subject`, `search_fields=subject`, `sort_field=creation DESC` (a normal SQL table in v16). Fields: `subject` Small Text reqd; `content` Text Editor; `communication_date` Datetime (Now); `operation` Select ""/Login/Logout/Impersonate; `status` Select ""/Success/Failed/Linked/Closed; `reference_doctype` Link, `reference_name` Dynamic Link, `reference_owner` Read Only (fetch_from reference_name.owner); `timeline_doctype`/`timeline_name`; `link_doctype`/`link_name` ro; `user` Link User (default `__user`, ro, ignore_user_permissions); `full_name` Data; `ip_address` Data. Permissions: **System Manager read/report/share/email only**. Controller: `before_insert` sets `full_name`; `validate` sets status/IP; `clear_old_logs(days)`; `add_authentication_log(subject, user, operation="Login", status="Success")` (72). Not useful to the SPA (SM-only, login audit).

## 16. Adjacent: DocShare, Communication
DocShare (`docshare.json@version-16`): `autoname=hash`, `in_create=1`, `read_only=1`, `track_changes=1`; fields `user` Link User, `share_doctype` Link DocType reqd, `share_name` Dynamic Link reqd, `read/write/share/everyone/submit` Check 0, `notify_by_email` Check 1; permissions System Manager only. API (`frappe/share.py@version-16`): `add(doctype, name, user=None, read=1, write=0, submit=0, share=0, everyone=0, notify=0)` whitelisted (21-46) → `check_share_permission` (231-265): caller needs `share` on the doc and may only grant rights it holds (`read/write/submit`); `set_permission`, `get_users(doctype, name)` whitelisted. Shared documents are OR-ed into every list query and into `has_permission` (`false_if_not_shared`).
Communication hooks (`communication.py@version-16:495-530`): read defers to the referenced document (`frappe.has_permission(reference_doctype, "read", doc=reference_name)`), True otherwise; query conditions: Super Email User/System Manager unrestricted, users with `User Email` accounts see those accounts' emails, others `` `tabCommunication`.communication_medium!='Email' ``. (Communication fields were not re-tabulated in this run.)

---

## 17. Quick answers

| Question | Answer (source) |
|---|---|
| `_assign` recomputation / statuses | `status NOT IN ('Cancelled','Closed')` and `allocated_to` set → Open only; reversed list; `""` when none; `update_modified=False` (`todo.py@version-16:88-121`) |
| Who sees which ToDos | own/assigned/created unless the user holds a non-automatic role with `read` in ToDo's (custom) perms (`todo.py:149-172`) |
| Assign without write | `assign_to.add/remove/close` check **read** on the target (`assign_to.py:72-73, 212-216`) |
| Comment: who can post | anyone with read on the reference doc; insert ignores Comment perms (`form/utils.py:26-49`) |
| Comment: edit/delete own | edit via `update_comment` (owner); delete needs role `delete` on Comment (`form/utils.py:52-67`, `comment.py:125-128`, `delete_doc.py:291-297`) |
| Mention markup | element with class `mention` and `data-id=<user>` (`notifications.py:482-497`) |
| Version written when | `meta.track_changes` and a real save; never for `db.set_value` (`document.py:1591-1614`) |
| Version `data` | `{"changed":[[f,old,new]],"added":[[tf,row]],"removed":[[tf,row]],"row_changed":[[tf,idx,rowname,[[f,old,new]]]],"data_import","updater_reference"}` (`version.py:102-225`) |
| Event visibility | Public, owner, participant-by-email, DocShare (`event.py:286-308`); `get_events` adds `status='Open'` (420) |
| Event reminder | `send_reminder` default 1 → daily `send_event_digest` email (`event.py:311-339`) |
| Note public | permlevel-1 field; Desk User cannot set it (`note.json`, `document.py:1023-1046`) |
| File attach | write on the target doc (`file.py:198-216`, `handler.py:175-176, 240-250`); `is_private` omitted → public |
| Notification Log methods | `get_notification_logs(limit=20)`, `mark_all_as_read()`, `mark_as_read(docname)`, `trigger_indicator_hide()` (`notification_log.py:253-297`) |
| User Permission methods | `add_user_permissions(data)`, `clear_user_permissions(user, for_doctype)`, `check_applicable_doc_perm`, `get_user_permission_list`, `get_current_user_permissions()` (`user_permission.py`) |
| Property Setter for track_changes | `doctype_or_field=DocType, doc_type=<DT>, property=track_changes, property_type=Check, value="1"` → `<DT>-main-track_changes`; cache cleared in `validate` (`property_setter.py:34-45`, `meta.py:443-444`) |
| Custom DocPerm rule | any row for a doctype replaces all standard rows (`meta.py:640-653`, `permissions.py:507-527`) |
| Roles → user type | a role with `desk_access=1` makes its holders System Users on save (`user.py:413-450`, `role.py:67-88`) |
| Evaluated perms RPC | `frappe.client.get_doc_permissions(doctype, docname)` / docinfo `permissions` (`client.py:335-343`, `load.py:125`) |

## 18. Differences vs the PARTIAL (v15-based) document
`_user_tags` no leading comma; Energy Points absent (`notification_self_notify_types=["Alert"]`); File create shortcut removed; `get_user_permissions` not whitelisted (use `get_current_user_permissions`); `User.get_roles` gone, `get_current_user_roles` added; Note `public` is permlevel 1; Tag Link has a permission query hook; list queries use `qb_query`/`database.query.Engine`; `frappe.client.get_doc_permissions` exists; ERPNext has no permission hooks; Custom DocPerm/DocPerm have `mask`; Event `repeat_on` has Quarterly/Half Yearly; Document Follow signatures take no `user`; Kanban v2 fields; `permission_manager.update` has an `if_owner` argument.

## 19. Unverified
1. Branch HEAD (16.52.0) vs live 16.31.0: `frappe.client.get_doc_permissions`, `User.get_current_user_roles`, the `Tag Link` query hook, Comment chain-aware `has_permission`, Notification Type as Link, `get_notification_logs` http_cache and the `qb_query` engine may post-date 16.31 — probe each at runtime.
2. `frappe/model/db_query.py` is still present; which code path 16.31 uses for `get_list` was not determined (both apply the same if_owner/user-permission/hook rules).
3. `frappe/api/v2` handlers, `frappe/auth.py` beyond `set_user_info`, `download_file`/private file serving (`file/utils.py`, `utils/response.py`) were not read.
4. Communication field table not re-tabulated for v16.
5. `Meta.get_permitted_fieldnames` lines beyond 720 (exact field set for select-only users) not read in full.
6. `frappe/core/doctype/permission_type` custom ptypes not analysed (none are known to exist on the live site).
