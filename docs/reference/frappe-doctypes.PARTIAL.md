# Frappe built-in doctypes: exact schema and behaviour (frappe/frappe `version-15`, diffed against `version-16` and `develop`)

Research topic: `frappe-doctypes`. Written for an API-only React SPA (session cookie, `/api/resource`, `/api/method`) on a Frappe Cloud ERPNext site, where **no custom doctypes/fields/server code** may be added.

## 0. Sources, versions, method

Every fact below was read from files fetched in this run from `https://raw.githubusercontent.com/frappe/frappe/<branch>/<path>`. Copies live under
`C:\Users\eldho\AppData\Local\Temp\claude\C--Users-eldho\b5d0f4f0-4a99-4e43-9d5e-1aa3cfcdc964\scratchpad\research\src\frappe-doctypes\<branch>\` (path separators replaced by `__`). JSON schemas were tabulated with my own script (`scratchpad\research\scripts\schema.py`, run with `python -I`, downloads were never executed).

| Branch | `frappe/__init__.py` `__version__` | Notes |
|---|---|---|
| `version-15` | `15.123.1` | Branch HEAD at fetch time (2026-10-18). Note: the HEAD carries recent backports (e.g. `Notification Type`, chain-aware Comment permissions). The site's installed 15.x release may be older; see §21. |
| `version-16` | `16.52.0` | Treated as "v16" in this document. |
| `develop` | `17.0.0-dev` | `develop` is already v17-dev, so "develop" differences are *beyond* v16. |

Module existence (`frappe/modules.txt`): v15 = `Core Website Workflow Email Custom Geo Desk Integrations Printing Contacts Social Automation`; v16 and develop = `Core Website Workflow Email Custom Geo Desk Integrations Printing Contacts Automation System Build Data Users`. **The `Social` module (Energy Point Log/Rule/Settings, Review Level) does not exist in v16 or develop** (GitHub API returns 404 for `frappe/social` on both).

Citation style: `[v15 frappe/desk/doctype/todo/todo.py]` means branch `version-15`, that path in the frappe/frappe repository. "v16" = branch `version-16`, "dev" = branch `develop`.

Table conventions for field tables: `reqd`, `read_only` are `1` when set; `other` lists non-default flags (`hidden`, `in_list_view`, `depends_on`, `fetch_from`, ...). Layout fields (Section/Column/Tab Break) are included so that `field_order` can be reconstructed.

---

## 1. Cross-cutting behaviour an API client must know

### 1.1 How permission checks are composed (`[v15 frappe/permissions.py]`)

- `has_permission(doctype, ptype="read", doc=None, user=None, ...)` (line 77): Administrator → always True. If a `doc` is given it calls `get_doc_permissions(doc, user, ptype)`; otherwise `get_role_permissions(meta, user)`. If role permission is missing it then tries DocShare (`false_if_not_shared`, only for `read/write/share/submit/email/print`); `select` falls back to `read`.
- `get_doc_permissions(doc, user, ptype)` (line 213): **first** runs `has_controller_permissions(doc, ptype, user)` – if a controller/hook says no, result is `{ptype: 0}`. Then role permissions (`if_owner` rows are merged on top when the user is owner). Then `has_user_permission(doc, user, ptype)` – if User Permissions exclude the doc: owner keeps only `if_owner` perms minus `create`; anyone else gets `{}`.
- `has_controller_permissions` (line 455): iterates `hooks.has_permission[doctype] + hooks.has_permission["*"]` in reverse; the first hook that returns non-`None` decides. **Controllers can only deny; they cannot grant a permission the role system did not give** (docstring, line 458). All `has_permission` functions documented below are such hooks (registered in `[v15 frappe/hooks.py]` lines 131–151).
- `get_valid_perms(doctype, user)` (line 480): loads `DocPerm` rows and `Custom DocPerm` rows for the user's roles; **for any doctype that has at least one `Custom DocPerm` row, all standard `DocPerm` rows of that doctype are ignored** (`if p.parent not in doctypes_with_custom_perms: custom_perms.append(p)`). `get_doctypes_with_read(user)` (line 476) = parents of valid perms with `read`.
- `AUTOMATIC_ROLES = ("Guest", "All", "Desk User", "Administrator")` (lines 30–37). `get_doctype_roles(doctype, access_type)` (line 547) = roles of `meta.permissions` rows with that access type.
- `frappe.only_has_select_perm(doctype, user)` `[v15 frappe/__init__.py:1028]` = role perms have `select` but not `read`. `[v15 frappe/model/db_query.py:905]` list queries then check `select` instead of `read`, and `[v15 frappe/model/__init__.py:245]` restrict returned fields to `meta.default_fields + meta.get_permitted_fieldnames(permission_type="select")`.
- `Document.check_permission(permtype="read")` `[v15 frappe/model/document.py:225]` — default permtype is **read**.
- `frappe.set_value(doctype, docname, fieldname, value)` `[v15 frappe/__init__.py:1188]` delegates to `frappe.client.set_value` (full `doc.save()` → validations, Versions, hooks). `frappe.db.set_value` is the raw UPDATE used by the runtime-column helpers below.

### 1.2 Hook registrations relevant here (`[v15 frappe/hooks.py]` lines 108–151)

| DocType | `permission_query_conditions` | `has_permission` |
|---|---|---|
| Event | `frappe.desk.doctype.event.event.get_permission_query_conditions` | `...event.has_permission` |
| ToDo | `frappe.desk.doctype.todo.todo.get_permission_query_conditions` | `...todo.has_permission` |
| User | `frappe.core.doctype.user.user.get_permission_query_conditions` | `...user.has_permission` |
| Notification Log | `frappe.desk.doctype.notification_log.notification_log.get_permission_query_conditions` | `...notification_log.has_permission` |
| Note | `frappe.desk.doctype.note.note.get_permission_query_conditions` | `...note.has_permission` |
| Kanban Board | `frappe.desk.doctype.kanban_board.kanban_board.get_permission_query_conditions` | `...kanban_board.has_permission` |
| Comment | `frappe.core.doctype.comment.comment.get_permission_query_conditions` | `...comment.has_permission` |
| Communication | `...communication.get_permission_query_conditions_for_communication` | `...communication.has_permission` |
| File | `frappe.core.doctype.file.file.get_permission_query_conditions` | `...file.has_permission` |
| Document Follow | `frappe.email.doctype.document_follow.document_follow.get_permission_query_conditions` | `...document_follow.has_permission` |
| Notification Settings, Dashboard*, Number Card, Contact, Address, Workflow Action, Prepared Report, User Invitation | (also registered) | |

Other v15 hooks: `notification_self_notify_types = ["Alert", "Energy Point"]` (line 81); `doc_events["*"]["on_change"]` includes `frappe.social.doctype.energy_point_rule.energy_point_rule.process_energy_points` (line 197); `require_type_annotated_api_methods = True` (line 164); `standard_queries = {"User": "frappe.core.doctype.user.user.user_query"}` (line 166).

### 1.3 Runtime ("optional") columns on every table (`[v15 frappe/model/__init__.py]`)

`optional_fields = ("_user_tags", "_assign", "_liked_by", "_seen")` (line 98); their meta definitions (lines 154–156): `_user_tags` Data "Tags", `_liked_by` Data "Liked By", `_assign` Text "Assigned To". They are included in `get_permitted_fields` results for `read` (line 251) so `fields=["_assign","_user_tags"]` works in `/api/resource/<DocType>` and `frappe.client.get_list`.

| Column | Writer | Format |
|---|---|---|
| `_assign` | `ToDo.update_in_reference` `[v15 todo.py:87]` | JSON array of user ids (e.g. `["a@x.com","b@x.com"]`) or `""` when none. Written with `update_modified=False`. |
| `_comments` | `comment.update_comment_in_doc` `[v15 comment.py:213]` | JSON array of `{"name": <Comment name>}` (max last 100), only `comment_type == "Comment"` with content; `update_modified=False`. Only feeds the list-view comment count. |
| `_user_tags` | `tag.DocTags.update` `[v15 tag.py:105]` | v15: `"," + ",".join(tags)` i.e. **leading comma** (`",urgent,backend"`); **v16 (`[v16 tag.py:113]`): `",".join(tags)` (no leading comma)**. `""` when no tags. |
| `_liked_by` | `frappe.desk.like.toggle_like(doctype, name, add)` `[v15 frappe/desk/like.py:16]` | JSON array of user ids, `update_modified=False`. |

### 1.4 `frappe.desk.form.load.getdoc` / `get_docinfo` (`[v15 frappe/desk/form/load.py]`)

Whitelisted: `getdoc(doctype, name)` (line 23), `getdoctype(doctype, with_parent=False, cached_timestamp=None)` (67), `get_docinfo(doc=None, doctype=None, name=None)` (100), `get_filtered_attachments(dt, dn, filters)` (218), `get_communications(doctype, name, start=0, limit=20)` (265), `get_user_info_for_viewers(users)` (557). `get_docinfo` requires `read` on the document and fills `frappe.response["docinfo"]` with: `comments`, `shared`, `assignment_logs`, `attachment_logs`, `info_logs`, `like_logs`, `workflow_logs` (split by comment type), `attachments` (File rows: `name,file_name,file_url,file_type,file_size,is_private,attached_to_field,folder`), `communications`, `automated_messages`, `versions` (last 10 `Version` rows `name,owner,creation,data`, only if `meta.track_changes`), `assignments` (open ToDos: `name, allocated_to as owner, description, status`), `permissions`, `shared` (DocShare users), `views`, `energy_point_logs`, `additional_timeline_content`, `milestones`, `is_document_followed`, `tags` (comma-joined Tag Link tags), `document_email`, `user_info`. **This is the only route by which a user who lacks role-level read on `Version`/`Comment` can read a document's versions/comments** (these helpers use `frappe.get_all`, which ignores permissions, after the document-level read check).

---

## 2. ToDo (`frappe/desk/doctype/todo/todo.json` + `todo.py`, module Desk)

### 2.1 DocType flags (`[v15 todo.json]`)
`autoname=hash`, `document_type=Setup`, `email_append_to=1`, `quick_entry=1`, `track_changes=1`, `track_seen=1`, `title_field=description`, `subject_field=description`, `sender_field=sender`, `search_fields=description, reference_type, reference_name`, `sort_field=modified`, `sort_order=DESC`, `icon=fa fa-check`.
v16 (`[v16 todo.json]`): adds `allow_bulk_edit=1`, `naming_rule=Random`, `row_format=Dynamic`, `sort_field=creation`, icon `list-todo`, `documentation` URL. develop = v16 (no field change).

### 2.2 Fields (`[v15 todo.json]`; identical in v16/dev)

| # | fieldname | label | fieldtype | options | reqd | default | read_only | other |
|---|---|---|---|---|---|---|---|---|
| 1 | description_and_status |  | Section Break |  |  |  |  |  |
| 2 | status | Status | Select | Open / Closed / Cancelled |  | Open |  | in_list_view, in_standard_filter, in_global_search |
| 3 | priority | Priority | Select | High / Medium / Low |  | Medium |  | in_list_view, in_standard_filter |
| 4 | column_break_2 |  | Column Break |  |  |  |  |  |
| 5 | color | Color | Color |  |  |  |  |  |
| 6 | date | Due Date | Date |  |  | Today |  | in_list_view, in_standard_filter, allow_in_quick_entry |
| 7 | description_section |  | Section Break |  |  |  |  |  |
| 8 | description | Description | Text Editor |  | 1 |  |  | in_global_search |
| 9 | section_break_6 | Reference | Section Break |  |  |  |  |  |
| 10 | reference_type | Reference Type | Link | DocType |  |  |  | in_list_view |
| 11 | reference_name | Reference Name | Dynamic Link | reference_type |  |  |  |  |
| 12 | column_break_10 |  | Column Break |  |  |  |  |  |
| 13 | role | Role | Link | Role |  |  |  |  |
| 14 | assigned_by | Assigned By | Link | User |  |  |  | ignore_user_permissions |
| 15 | assigned_by_full_name | Assigned By Full Name | Read Only |  |  |  |  | fetch_from=assigned_by.full_name |
| 16 | sender | Sender | Data | Email |  |  |  | hidden |
| 17 | assignment_rule | Assignment Rule | Link | Assignment Rule |  |  | 1 |  |
| 18 | allocated_to | Allocated To | Link | User |  |  |  | in_standard_filter, in_global_search, ignore_user_permissions |

`date` semantics: label **"Due Date"**, defaults to `Today` in the schema; `assign_to.add` sets it to `args.date` or `nowdate()` `[v15 frappe/desk/form/assign_to.py:94]`. Nothing in `todo.py` enforces or reacts to the date (no overdue logic) — it is a plain stored date.

### 2.3 Permissions (`[v15 todo.json]`; unchanged v16/dev)

| role | read | write | create | delete | report | export | share | print | email |
|---|---|---|---|---|---|---|---|---|---|
| All | 1 | 1 | 1 | 1 | 1 |  | 1 | 1 | 1 |
| System Manager | 1 | 1 | 1 |  | 1 | 1 | 1 | 1 | 1 |

Combined with the hooks (§2.5): every logged-in user has role-level CRUD on ToDo; the controller then narrows visibility to own/assigned rows unless the user holds a non-automatic role listed in ToDo's permission rows (stock: only `System Manager`).

### 2.4 Controller behaviour (`[v15 todo.py]`; v16 differs only in docstrings, dev adds `_DOCTYPE_NAME`)

- `exclude_from_linked_with = True` (line 11).
- `validate` (39–65): on insert, prepares an **"Assigned"** comment: `"{assigned_by} self assigned this task: {description}"` when `assigned_by == allocated_to`, else `"{assigned_by full name} assigned {allocated_to full name}: {description}"`. On update, if `status` changed from the DB value, prepares an **"Assignment Completed"** comment: `"{user} removed their assignment."` when `allocated_to == session user`, else `"Assignment of {allocated_to} removed by {session user}"`.
- `on_update` (67): adds that comment on the reference document (`frappe.get_doc(reference_type, reference_name).add_comment(comment_type, text)`, only when reference set) and calls `update_in_reference()`.
- `on_trash` (73): deletes `Communication Link` rows pointing at the ToDo, then `update_in_reference()`.
- `update_in_reference` (87–134): **recomputes the reference document's `_assign`** = `json.dumps(list of allocated_to)` for all ToDos with same `reference_type`/`reference_name`, `status not in ("Cancelled","Closed")` (i.e. **only `Open` counts**) and `allocated_to` set; the list is reversed after fetching; `""` when empty; written with `frappe.db.set_value(..., update_modified=False)` (single doctypes via `set_single_value`). Missing `_assign` column is added on the fly (`add_column(reference_type, "_assign", "Text")`).
- `get_owners(filters)` classmethod (137): `allocated_to` of matching ToDos, parsed through `parse_addr`.
- `on_doctype_update`: index on `(reference_type, reference_name)` (145).
- `get_permission_query_conditions(user)` (148–160), exact code:
  ```python
  todo_roles = frappe.permissions.get_doctype_roles("ToDo")
  todo_roles = set(todo_roles) - set(AUTOMATIC_ROLES)
  if any(check in todo_roles for check in frappe.get_roles(user)):
      return None
  else:
      return """(`tabToDo`.allocated_to = {user} or `tabToDo`.assigned_by = {user} or `tabToDo`.owner = {user})""".format(user=frappe.db.escape(user))
  ```
- `has_permission(doc, ptype="read", user=None)` (163–171), exact code:
  ```python
  todo_roles = frappe.permissions.get_doctype_roles("ToDo", ptype)
  todo_roles = set(todo_roles) - set(AUTOMATIC_ROLES)
  if any(check in todo_roles for check in frappe.get_roles(user)):
      return True
  else:
      return doc.allocated_to == user or doc.assigned_by == user or doc.owner == user
  ```
  With stock perms, `delete` has no non-automatic role, so even System Managers may only delete ToDos they own/assigned/are assigned to; a System Manager can read/write all ToDos.
- `@frappe.whitelist() new_todo(description: str)` (174): inserts a ToDo with only `description` (owner = session user, no `allocated_to`).

### 2.5 Assignment API (`[v15 frappe/desk/form/assign_to.py]`)

| Function | Whitelisted | Signature / args | Behaviour |
|---|---|---|---|
| `get(args)` | no (called by others) | `{doctype, name}` | `ToDo` rows `allocated_to as owner, name` with status not Cancelled/Closed, **`limit=5`** (line 39). |
| `add(args)` | yes | `args = {"assign_to": [users] (JSON ok), "doctype", "name", "description", "priority"?, "date"?, "assigned_by"?, "assignment_rule"?}` | Per assignee: `check_permission()` (read) on the target doc; if an **Open** ToDo for that assignee exists → listed in "Already in the following Users ToDo list" msgprint and skipped; description defaults to `"Assignment for {doctype} {name}"`; inserts ToDo (`ignore_permissions=True`) with `priority` default `Medium`, `status` Open, `date` default `nowdate()`, `assigned_by` default session user; sets `assigned_to` field on the doc if the doctype has one; if assignee lacks permission on the doc: throws when `disable_document_sharing`, else `frappe.share.add(doctype, name, assign_to)` (read share) and msgprint "Shared with the following Users with Read access"; auto-follows if `User.follow_assigned_documents`; `notify_assignment(..., action="ASSIGN", description)`. Returns `get(args)`. |
| `add_multiple(args)` | yes | `args.name` = JSON list of docnames | loops `add`. dev: requires `User.bulk_actions`, reads `frappe.local.form_dict` only. |
| `remove(doctype, name, assign_to)` | yes | | `set_status(status="Cancelled")`. |
| `remove_multiple(doctype, names)` | yes | `names` JSON list | removes all open assignments. dev: requires `User.bulk_actions`. |
| `close(doctype, name, assign_to)` | yes | | throws unless `assign_to == frappe.session.user` ("Only the assignee can complete this to-do."); `set_status(status="Closed")`. |
| `close_all_assignments(doctype, name, ignore_permissions=False)` | no | | Closes all open assignments. |
| `clear(doctype, name, ignore_permissions=False)` | no | | Cancels **all** ToDos of the doc. |
| `set_status(doctype, name, todo=None, assign_to=None, status="Cancelled", ignore_permissions=False)` | no | | `check_permission()` on the doc; finds ToDo with `status != status` for `allocated_to`; `todo.save(ignore_permissions=True)`; `notify_assignment` (CLOSE); clears `assigned_to` field if present. Returns `get(...)`. |
| `notify_assignment(assigned_by, allocated_to, doc_type, doc_name, action="CLOSE", description=None)` | no | | Skips if self-assigned or user disabled. Creates Notification Log `type="Assignment"`, `document_type/document_name`, `from_user=session user`, `email_content=<div>{description}</div>`; subject `"{user} assigned a new task {doctype} {title} to you"` (ASSIGN) or `"Your assignment on {doctype} {title} has been removed by {user}"` (CLOSE), translated to the assignee's language; via `enqueue_create_notification`. |

v16 (`[v16 assign_to.py]`): identical except `follow_document` → `_follow_document`. develop: bulk-action gate on `add_multiple`/`remove_multiple`, `frappe.parse_json` instead of `json.loads`.

---

## 3. Comment (`frappe/core/doctype/comment/comment.json` + `comment.py`, module **Core**)

### 3.1 Flags (`[v15 comment.json]`)
`editable_grid=1`, `quick_entry=1`, `track_changes=1`, `title_field=comment_type`, `sort_field=modified DESC`. v16: `allow_bulk_edit=1`, `row_format=Dynamic`, `sort_field=creation`, icon `message-circle`. dev = v16.

### 3.2 Fields (`[v15 comment.json]`; unchanged in v16/dev)

| # | fieldname | label | fieldtype | options | reqd | default | read_only | other |
|---|---|---|---|---|---|---|---|---|
| 1 | comment_type | Comment Type | Select | Comment / Like / Info / Label / Workflow / Created / Submitted / Cancelled / Updated / Deleted / Assigned / Assignment Completed / Attachment / Attachment Removed / Shared / Unshared / Bot / Relinked / Edit | 1 | Comment |  |  |
| 2 | comment_email | Comment Email | Data |  |  |  |  | in_list_view |
| 3 | subject | Subject | Text |  |  |  |  |  |
| 4 | comment_by | Comment By | Data |  |  |  |  | in_list_view |
| 5 | published | Published | Check |  |  | 0 |  |  |
| 6 | seen | Seen | Check |  |  | 0 |  |  |
| 7 | column_break_5 |  | Column Break |  |  |  |  |  |
| 8 | reference_doctype | Reference Document Type | Link | DocType |  |  |  | in_list_view |
| 9 | reference_name | Reference Name | Dynamic Link | reference_doctype |  |  |  |  |
| 10 | reference_owner | Reference Owner | Data |  |  |  | 1 |  |
| 11 | section_break_10 |  | Section Break |  |  |  |  |  |
| 12 | content | Content | HTML Editor |  |  |  |  | in_list_view, ignore_xss_filter=1 |
| 13 | ip_address | IP Address | Data |  |  |  |  | hidden |

Content format: **HTML**. `validate` (`[v15 comment.py:69]`) always runs `frappe.utils.sanitize_html(content, always_sanitize=True, disallowed_tags=["form","input","button"])` and defaults `comment_email` to the session user.

### 3.3 Permissions (`[v15 comment.json]`; unchanged)

| role | read | write | create | delete | report | export | share | print | email |
|---|---|---|---|---|---|---|---|---|---|
| System Manager | 1 | 1 | 1 | 1 | 1 | 1 | 1 | 1 | 1 |
| Website Manager | 1 | 1 | 1 | 1 | 1 | 1 | 1 | 1 | 1 |

There is **no `All`/`Desk User` row**: a plain user cannot `GET /api/resource/Comment` nor `POST` one directly. Comments for ordinary users are created through `frappe.desk.form.utils.add_comment` (inserts with `ignore_permissions=True`) and read through `getdoc`/`get_docinfo` (§1.4) or `frappe.desk.form.load.get_communications`.

### 3.4 Controller behaviour (`[v15 comment.py]`)
- `no_feed_on_delete = True`.
- `after_insert` (59): `notify_mentions(reference_doctype, reference_name, content, source_doctype="Comment", source_name=name)` then realtime `docinfo_update` (`notify_change("add")`, only for types Like/Assigned/Assignment Completed/Comment/Attachment/Attachment Removed).
- `on_update` (76): `update_comment_in_doc(self)` (updates parent `_comments`, see §1.3) and realtime update when not new. `on_trash` (81): removes itself from parent `_comments`, realtime delete.
- `has_permission(doc, ptype="read", user=None, debug=False)` (125–151): `if ptype != "read": return True` (i.e. write/delete are decided by role perms alone). For read, walks the reference chain (a Comment may reference another Comment, max depth 10, cycle-safe): no reference → True; non-Comment reference → `frappe.has_permission(reference_doctype, ptype="read", doc=reference_name, user=user)`; chain that never reaches a document → False.
- `get_permission_query_conditions(user)` (154–169): Administrator → `""`; else `(reference_doctype IS NULL OR reference_doctype = '' OR reference_doctype IN (<doctypes the user can read per get_doctypes_with_read>))` — doctype-level only, per-document access is left to `has_permission`.
- `get_document_comments(reference_doctype, reference_name, fields, comment_types=None, extra_filters=None, user=None, **kwargs)` (172): the helper `getdoc`/follow digests use; probes `has_controller_permissions` per comment type.
- `update_comment_in_doc`, `get_comments_from_parent`, `update_comments_in_parent` (213–290): see §1.3; `_comments` entries are reduced to `{"name"}` only.
- develop adds `relink_comment_cache(doc, old_reference_doctype, old_reference_name)` (`[dev comment.py:235]`).

### 3.5 Mentions (`[v15 frappe/desk/notifications.py]` lines 390–447; identical in v16 lines ~465–497; dev identical, `bs4` import moved inside the function)
- `extract_mentions(txt)`: parses the HTML with BeautifulSoup and collects every element with **CSS class `mention`**; the user id is the **`data-id` attribute**; if `data-is-group="true"` the `data-id` is a `User Group` name and all its `user_group_members[].user` are added. There is no `@`-text parsing: the SPA must emit `<span class="mention" data-id="user@x.com">@Name</span>` (and optionally `data-is-group="true"`).
- `notify_mentions(ref_doctype, ref_name, content, source_doctype=None, source_name=None)`: recipients = `User.email` for each mention where `enabled=1`, `user_type="System User"`, `allowed_in_mentions=1`; creates Notification Log `type="Mention"`, `document_type/document_name` = the referenced doc, `source_doctype/source_name` = the Comment, subject `"{sender} mentioned you in a comment in {doctype} <b class='subject-title'>{title}</b>"`, `from_user=session user`, `email_content=<the comment HTML>`.

### 3.6 RPC entry points (`[v15 frappe/desk/form/utils.py]`)
- `add_comment(reference_doctype, reference_name, content, comment_email, comment_by)` — `@frappe.whitelist(methods=["POST","PUT"])` (line 26). Requires **read** on the reference doc (`check_permission()`); forces `comment_type="Comment"`, `comment_email=session user`, `comment_by=get_fullname()` (the passed values are ignored); `content = extract_images_from_html(reference_doc, content, is_private=True)` (inline base64 images become private Files); `insert(ignore_permissions=True)`; auto-follow when `User.follow_commented_documents`. Returns the Comment doc.
- `update_comment(name, content)` (53): only `Administrator` or `doc.owner` ("Comment can only be edited by the owner"); requires read on the reference doc; `save(ignore_permissions=True)`.
- `update_comment_publicity(name, publish)` (72): owner or System Manager.
- `remove_attach()` — `methods=["DELETE","POST"]`, deletes File `fid` (19).
- v16: uses `frappe.get_lazy_doc(..., check_permission=True)` and `_follow_document`; `get_next` default sort `creation`. dev: SQLite date handling only.

---

## 4. Version (`frappe/core/doctype/version/version.json` + `version.py`, module Core)

### 4.1 Flags & fields (`[v15 version.json]`)
`autoname=hash`, `document_type=Setup`, `in_create=1` (no manual creation in UI), `quick_entry=1`, `row_format=Compressed`, `track_changes=1`, `title_field=docname`, `sort_field=modified DESC`, icon `fa fa-copy`. v16: `naming_rule=Random`, `allow_bulk_edit=1`, `sort_field=creation`, `ref_doctype.in_standard_filter` removed, icon `rotate-ccw-clock`. dev = v16.

| # | fieldname | label | fieldtype | options | reqd | default | read_only | other |
|---|---|---|---|---|---|---|---|---|
| 1 | ref_doctype | DocType | Link | DocType | 1 |  |  | in_list_view, in_standard_filter (v15 only) |
| 2 | column_break_3 |  | Column Break |  |  |  |  |  |
| 3 | docname | Document Name | Data |  | 1 |  |  | in_list_view |
| 4 | data | Data | Code |  |  |  |  | hidden |
| 5 | section_break_4 |  | Section Break |  |  |  |  |  |
| 6 | table_html | Table HTML | HTML |  |  |  |  |  |

Index: `(ref_doctype, docname)` (`[v15 version.py:205]`).

### 4.2 Permissions (`[v15 version.json]`; unchanged v16/dev)

| role | read | write | create | delete | report | export |
|---|---|---|---|---|---|---|
| System Manager | 1 |  |  |  | 1 | 1 |
| Administrator | 1 |  |  | 1 |  |  |

Only System Managers can list `/api/resource/Version`. Other users get the last 10 versions through `getdoc` docinfo (§1.4). No hook restricts Versions by document permission, so a System Manager can read Versions of documents they otherwise cannot see.

### 4.3 When Versions are written (`[v15 frappe/model/document.py]`)
`Document.save_version()` (1311–1334) runs from `run_post_save_methods` (1200) after `on_update`/`on_update_after_submit` on every `insert`/`save`. It returns without writing when: `not meta.track_changes`, or doctype is `Version`, or `self.flags.ignore_version`, or `frappe.flags.in_install`, or (`no _doc_before_save` and `frappe.flags.in_patch`). `_save` sets `flags.ignore_version = frappe.flags.in_test if ignore_version is None else ignore_version` (397). For an insert the comparison doc is `None` unless `amended_from` is set. `Version.update_version_info(old, new)` → `for_insert` (only writes when `doc.flags.updater_reference` is set) or `set_diff`. After writing, if `User.follow_created_documents`, the saving user auto-follows the document. **Raw `frappe.db.set_value` writes (assignments, tags, likes, Notification Log read flags, `mark_as_read`) never produce Versions.** `frappe.client.set_value` / `frappe.set_value` do (full save).

Property Setter enabling tracking: see §11.4 (`track_changes` is a DocType-level `Check` property — `[v15 frappe/core/doctype/doctype/doctype.json]` field `track_changes`, Check, default 0, "If enabled, changes to the document are tracked and shown in timeline").

### 4.4 `data` JSON shape (`[v15 version.py]` `get_diff`, lines 102–201)
`self.data = frappe.as_json(diff, indent=None, separators=(",", ":"))` (54). Keys of the object (always all present when a diff exists):

| key | element structure | notes |
|---|---|---|
| `changed` | `[fieldname, old, new]` | Parent-level scalar fields. Values are **formatted display strings** for non-blacklisted types (`old.get_formatted(fieldname)` / `new.get_formatted(fieldname)` when truthy, lines 181–183) — e.g. dates in the user's date format, currencies with symbols; blacklisted types (`Markdown Editor`, `Text Editor`, `Code`, `HTML Editor`) keep raw values; Link/Dynamic Link are `cstr`-ed. `name` and `docstatus` changes are appended as `["name", old, new]`/`["docstatus", old, new]`. Falsy old/new values are stored unformatted (may be `None`/`""`/`0`). |
| `added` | `[table_fieldname, row_dict]` | New child rows; `row_dict = row.as_dict()` (dev: minus "Ignore Versioning" fields). |
| `removed` | `[table_fieldname, row_dict]` | Deleted child rows. |
| `row_changed` | `[table_fieldname, row_index, row_name, [[child_fieldname, old, new], ...]]` | **Code appends `(df.fieldname, i, d.name, diff.changed)` (line 171) — index before row name; the docstring (lines 111–113) says the opposite order. Trust the code.** |
| `data_import` | truthy/None | `new.flags.via_data_import` |
| `updater_reference` | dict/None | `new.flags.updater_reference` |
| `impersonated_by`, `audit_user` | user id | only when present in session (`set_impersonator`, 38–45) |

Insert-time version (only with `updater_reference`): `{"creation", "updater_reference", "created_by"}` (+ impersonator keys) (59–73).
Fields of `no_value_fields` that are not tables are ignored; virtual fields ignored (139–141). Datetime: `None` vs `""` treated equal (147–149).
`onload` (78) adds `__onload.html_diffs` (difflib HTML tables) for multiline/long changed values — only when the Version form is loaded, not stored.
v16 (`[v16 version.py:186–209]`): for `Link` fields whose target DocType has `show_title_field_in_link` and a title field other than `name`, `changed` stores the **title values** instead of the link names (`out.changed.append((fieldname, old_title_val, new_title_val))`). dev: `get_diff(..., include_ignored_fields=True)` and `set_diff` passes `False` so fields marked "Ignore Versioning" are skipped.

---

## 5. Event, Event Participants, Event Notifications (module Desk)

### 5.1 Event flags (`[v15 frappe/desk/doctype/event/event.json]`)
`autoname=EV.#####`, `naming_rule=Expression (old style)` (v16: `Expression`), `document_type=Document`, `allow_import=1`, `email_append_to=1`, `grid_page_length=50`, `read_only=1` (list rows not editable inline), `row_format=Dynamic`, `track_changes=1`, `track_seen=1`, `track_views=1`, `title_field=subject`, `subject_field=subject`, `sender_field=sender`, `sort_field=modified DESC`, icon `fa fa-calendar`. v16: `allow_bulk_edit=1`, `sort_field=creation`, icon `calendar-check`, `repeat_on` options gain `Quarterly`, `Half Yearly`. dev = v16 schema.

### 5.2 Event fields (`[v15 event.json]`)

| # | fieldname | label | fieldtype | options | reqd | default | read_only | other |
|---|---|---|---|---|---|---|---|---|
| 1 | details | Details | Section Break |  |  |  |  |  |
| 2 | subject | Subject | Small Text |  | 1 |  |  | in_list_view, in_global_search |
| 3 | event_category | Event Category | Select | Event / Meeting / Call / Sent/Received Email / Other |  |  |  |  |
| 4 | event_type | Event Type | Select | Private / Public | 1 |  |  | in_list_view, in_standard_filter, search_index |
| 5 | send_reminder | Send an email reminder in the morning | Check |  |  | 1 |  |  |
| 6 | repeat_this_event | Repeat this Event | Check |  |  | 0 |  |  |
| 7 | column_break_4 |  | Column Break |  |  |  |  |  |
| 8 | starts_on | Starts on | Datetime |  | 1 |  |  |  |
| 9 | ends_on | Ends on | Datetime |  |  |  |  |  |
| 10 | all_day | All Day | Check |  |  | 0 |  |  |
| 11 | section_break_13 |  | Section Break |  |  |  |  | depends_on=repeat_this_event |
| 12 | repeat_on | Repeat On | Select | "" / Daily / Weekly / Monthly / Yearly (v16: + Quarterly, Half Yearly) |  |  |  | in_global_search, depends_on=repeat_this_event |
| 13 | repeat_till | Repeat Till | Date |  |  |  |  | depends_on=repeat_this_event; "Leave blank to repeat always" |
| 14 | column_break_16 |  | Column Break |  |  |  |  |  |
| 15–21 | monday … sunday | Monday … Sunday | Check |  |  | 0 |  | depends_on=`eval:doc.repeat_this_event && doc.repeat_on==="Weekly"` |
| 22 | section_break_8 |  | Section Break |  |  |  |  |  |
| 23 | color | Color | Color |  |  |  |  |  |
| 24 | description | Description | Text Editor |  |  |  |  | in_global_search |
| 25 | event_participants | Event Participants | Table | Event Participants |  |  |  |  |
| 26 | status | Status | Select | Open / Completed / Closed / Cancelled |  | Open |  | in_list_view, in_standard_filter |
| 27 | sb_00 | Google Calendar | Section Break |  |  |  |  | depends_on sync/pulled; collapsible |
| 28 | google_calendar_id | Google Calendar ID | Data |  |  |  | 1 | fetch_from=google_calendar.google_calendar_id |
| 29 | cb_00 |  | Column Break |  |  |  |  |  |
| 30 | google_calendar_event_id | Google Calendar Event ID | Data |  |  |  | 1 | no_copy, length=320 |
| 31 | sync_with_google_calendar | Sync with Google Calendar | Check |  |  | 0 |  |  |
| 32 | google_calendar | Google Calendar | Link | Google Calendar |  |  |  |  |
| 33 | pulled_from_google_calendar | Pulled from Google Calendar | Check |  |  | 0 | 1 |  |
| 34 | sender | Sender | Data | Email |  |  | 1 |  |
| 35 | add_video_conferencing | Add Video Conferencing | Check |  |  | 0 |  | depends_on sync_with_google_calendar |
| 36 | google_meet_link | Google Meet Link | Small Text |  |  |  | 1 | no_copy |
| 37 | section_break_jlqd |  | Section Break |  |  |  |  |  |
| 38 | links | Links | Table | Dynamic Link |  |  |  |  |
| 39 | reference_doctype | Reference Document Type | Link | DocType |  |  |  |  |
| 40 | column_break_pjkw |  | Column Break |  |  |  |  |  |
| 41 | reference_docname | Reference Doc | Dynamic Link | reference_doctype |  |  |  |  |
| 42 | section_break_qemp |  | Section Break |  |  |  |  |  |
| 43 | notifications_tab | Notifications | Tab Break |  |  |  |  |  |
| 44 | notifications | Notifications | Table | Event Notifications |  |  |  |  |
| 45 | location | Location | Data |  |  |  |  |  |
| 46 | participants_tab | Participants | Tab Break |  |  |  |  |  |
| 47 | links_tab | Links | Tab Break |  |  |  |  |  |
| 48 | attending | Attending | Select | "" / Yes / No / Maybe |  |  |  |  |

### 5.3 Event Participants (child, `[v15 event_participants.json]`): `istable=1`, `track_changes=1`, `row_format=Dynamic`.

| fieldname | label | fieldtype | options | reqd | other |
|---|---|---|---|---|---|
| reference_doctype | Reference Document Type | Link | DocType | 1 | in_list_view |
| reference_docname | Reference Name | Dynamic Link | reference_doctype | 1 | in_list_view |
| email | Email | Data | Email |  | filled by `set_participants_email` from the linked Contact (`[v15 event.py:204]`) |
| attending | Attending | Select | "" / Yes / No / Maybe |  | in_list_view |

### 5.4 Event Notifications (child, `[v15 event_notifications.json]`, present in all three branches): `istable=1`, `allow_rename=1`, `sort_field=creation`.

| fieldname | label | fieldtype | options | default |
|---|---|---|---|---|
| type | Type | Select | Notification / Email | Notification |
| before | Before | Int |  |  |
| interval | Interval | Select | (empty options in JSON) |  |
| time | Time | Time |  |  |

### 5.5 Event permissions (`[v15 event.json]`; unchanged)

| role | read | write | create | delete | report | export | import | share | print | email |
|---|---|---|---|---|---|---|---|---|---|---|
| Desk User | 1 | 1 | 1 |  | 1 |  |  | 1 | 1 | 1 |
| System Manager | 1 | 1 | 1 | 1 | 1 | 1 | 1 | 1 | 1 | 1 |
| All | 1 |  |  |  | 1 | 1 |  | 1 | 1 | 1 |

### 5.6 Event controller (`[v15 event.py]`)
- `validate` (96): `starts_on` defaults to now; `ends_on` set to `None` when equal to `starts_on`; from/to validated; `"Daily Events should finish on the Same Day."`; Google Calendar checks.
- `before_save`: `set_participants_email`; `on_update`: `sync_communication` creates/updates a `Communication` (medium mapped from `event_category`: Event→Event, Meeting→Meeting, Call→Phone, Sent/Received Email→Email, Other→Other; status `Linked`) per participant whose doctype has `allow_events_in_timeline=1`; `on_trash` deletes those Communications and cleans `completedEvents` in user settings.
- `get_permission_query_conditions(user)` (283): `` (`tabEvent`.`event_type`='Public' or `tabEvent`.`owner`=<user>) or exists (select 'x' from `tabEvent Participants` ep where ep.parent=`tabEvent`.name and ep.email=<user>) ``. v16 adds `or `tabEvent`.`name` in (<DocShare-shared events>)`.
- `has_permission(doc, ptype=None, user=None)` (294): `Public` or owner → True; a participant whose `email == user` → True for read-type ptypes, **False for write/create/delete**; otherwise False (so a private event is invisible to non-participants, even System Managers, via this hook — recall hooks can only deny).
- Whitelisted: `update_attending_status(event_name, attendee, status)` (238; non-owner may only set own status), `delete_communication(event, reference_doctype, reference_docname)` (261), `get_events(start, end, user=None, for_reminder=False, filters=None)` (338): `user` other than caller requires System Manager; SQL restricts to `event_type='Public' OR owner=user OR DocShare-shared` **and `status='Open'`**, expands recurrences for the date range (Daily/Weekly with weekday flags/Monthly/Yearly; v16 adds Quarterly/Half Yearly; dev also includes rows where the user is a participant by email). Returns `name, subject, description, color, starts_on, ends_on, owner, all_day, event_type, repeat_*` per occurrence.
- `send_event_digest()` (307): emails users (with `enable_email_event_reminders`) today's events (`send_reminder=1`).

---

## 6. Note + Note Seen By (module Desk)

### 6.1 Note (`[v15 frappe/desk/doctype/note/note.json]`): `autoname=hash`, `naming_rule=Random`, `allow_bulk_edit=1`, `document_type=Document`, `quick_entry=1`, `track_changes=1`, `title_field=title`, `sort_field=modified DESC`. v16: `expire_notification_on` becomes **Datetime**, `grid_page_length=50`, `row_format=Dynamic`, `sort_field=creation`, help text `/desk/note/...`.

| # | fieldname | label | fieldtype | options | reqd | default | other |
|---|---|---|---|---|---|---|---|
| 1 | title | Title | Data |  | 1 |  | in_list_view |
| 2 | public | Public | Check |  |  | 0 | bold, print_hide |
| 3 | notify_on_login | Notify users with a popup when they log in | Check |  |  | 0 | depends_on=public |
| 4 | notify_on_every_login | Notify Users On Every Login | Check |  |  | 0 | depends_on=notify_on_login |
| 5 | expire_notification_on | Expire Notification On | Date (v16: Datetime) |  |  |  | depends_on notify_on_login && public; search_index |
| 6 | content | Content | Text Editor |  |  |  | in_global_search, bold |
| 7 | seen_by_section | Seen By | Section Break |  |  |  | depends_on=notify_on_login; collapsible |
| 8 | seen_by | Seen By Table | Table | Note Seen By |  |  |  |

Note Seen By (`[v15 note_seen_by.json]`): `istable=1`; one field `user` Link User (in_list_view).

Permissions (`[v15 note.json]`):

| role | permlevel | read | write | create | delete | report | export | share | print | email | if_owner |
|---|---|---|---|---|---|---|---|---|---|---|---|
| System Manager | 0 | 1 | 1 | 1 | 1 | 1 | 1 | 1 | 1 | 1 |  |
| System Manager | 1 | 1 | 1 |  |  |  |  |  |  |  |  |
| System Manager | 2 | 1 | 1 |  |  |  |  |  |  |  |  |
| Desk User | 0 | 1 |  |  |  | 1 | 1 |  | 1 |  |  |
| Desk User | 0 |  | 1 | 1 | 1 |  |  | 1 |  | 1 | 1 |
| Desk User | 1 | 1 |  |  |  |  |  |  |  |  |  |

Controller (`[v15 note.py]`): `validate` defaults `expire_notification_on` to creation+7 days when `notify_on_login`; forces `notify_on_login=0` unless `public`; empty content → `<span></span>`; `sanitize_html(always_sanitize=True)`. `get_permission_query_conditions(user)` (70) = `` (`tabNote`.owner = <user> or `tabNote`.public = 1) ``; `has_permission(doc, user)` (77) = `doc.public or doc.owner == user` (v16 wraps in `bool`). Whitelisted: `mark_as_seen(note)` (POST; appends session user to `seen_by` saving as Administrator with `ignore_version=True`), `reset_notes()`. v16 adds `clear_cache` override.

---

## 7. Tag + Tag Link (module Desk)

### 7.1 Schemas
Tag (`[v15 frappe/desk/doctype/tag/tag.json]`): `autoname=Prompt` (name is the tag text), `allow_rename=1`; one field `description` Small Text (in_list_view). v16: `naming_rule=Set by user`, `allow_bulk_edit`, `row_format=Dynamic`, `sort_field=creation`, icon `tag`.
Permissions: System Manager read/write/create/delete/report/export/share/print/email; **All: read/write/create/report/export/share/print/email (no delete)**.

Tag Link (`[v15 tag_link.json]`): doctype `read_only=1`; fields `title` (Data, read_only), `tag` (Link Tag, read_only, in_list_view/std filter), `document_type` (Link DocType, read_only), `document_name` (Dynamic Link document_type, read_only). Permissions identical to Tag (SM full; All all but delete). Index `(document_type, document_name)` (`[v15 tag_link.py:27]`).

### 7.2 API (`[v15 tag.py]`)

| Function | Signature | Behaviour |
|---|---|---|
| `add_tag` (whitelisted) | `add_tag(tag: str, dt: str, dn: str, color: str \| None = None)` | `DocTags(dt).add(dn, tag)`; returns `tag`. |
| `add_tags` (whitelisted) | `add_tags(tags: str \| list[str], dt: str, docs: str \| list[str], color=None)` | bulk; dev requires `User.bulk_actions`. |
| `remove_tag` (whitelisted) | `remove_tag(tag: str, dt: str, dn: str)` | case-insensitive removal from `_user_tags`. |
| `get_tags` (whitelisted) | `get_tags(doctype: str, txt: str)` | `frappe.get_list("Tag", name like %txt%)` → sorted list of tag names containing `txt` (case-insensitive). `doctype` unused. |
| `get_tagged_docs` (whitelisted) | `get_tagged_docs(doctype: str, tag: str)` | requires read on `doctype`; `select name where _user_tags like <tag>` (caller must pass the LIKE pattern). |
| `get_documents_for_tag` (whitelisted) | `get_documents_for_tag(tag: str)` | **strips the first character** (expects `#tag`), returns Tag Link rows as `{doctype, name, content}`. |
| `get_tags_list_for_awesomebar` (whitelisted) | `()` | all Tag names. |
| `DocTags(dt).get_tags(dn)` | | `_user_tags` string, stripped. |
| `DocTags(dt).add/remove/remove_all/update(dn, tl)` | | `update` writes `_user_tags` via `frappe.db.set_value(..., update_modified=False)` then `update_tags(doc, tags)`, which calls **`doc.check_permission("write")`** and syncs `Tag Link` rows (insert `ignore_permissions=True`; delete removed). A missing `_user_tags` column is added (`add_column(dt, "_user_tags", "Data")`). Tag masters are created on demand (`insert(ignore_permissions=True)`). |
| `delete_tags_for_document(doc)` | | deletes Tag Links of a deleted doc. |

Storage format: v15 `tags = "," + ",".join(tl)` (**leading comma**); v16 `",".join(tl)` (no leading comma) `[v16 tag.py:113]`. `update_tags` splits on `,` and strips, so both formats parse; a client reading `_user_tags` must tolerate both. `getdoc` docinfo `tags` is built from Tag Link rows, comma-joined without leading comma (`[v15 load.py:437]`).

---

## 8. File (`frappe/core/doctype/file/file.json` + `file.py`, module Core) and uploads

### 8.1 Flags (`[v15 file.json]`): `allow_import=1`, `default_view=File`, `force_re_route_to_default_view=1`, `track_changes=1`, `title_field=file_name`, `sort_field=modified DESC`, icon `fa fa-file`. v16: `allow_bulk_edit`, `row_format=Dynamic`, `sort_field=creation`, icon `file`, `documentation`. dev adds field `blob` (Link `File Blob`).

### 8.2 Fields (`[v15 file.json]`)

| # | fieldname | label | fieldtype | options | default | read_only | other |
|---|---|---|---|---|---|---|---|
| 1 | file_name | File Name | Data |  |  | 1 | in_global_search |
| 2 | is_private | Is Private | Check |  | 0 |  | depends_on=!is_folder |
| 3 | preview | Preview | Section Break |  |  |  |  |
| 4 | preview_html | Preview HTML | HTML |  |  |  |  |
| 5 | section_break_5 |  | Section Break |  |  |  |  |
| 6 | is_home_folder | Is Home Folder | Check |  | 0 |  | hidden, search_index |
| 7 | is_attachments_folder | Is Attachments Folder | Check |  | 0 |  | hidden |
| 8 | file_size | File Size | Int | File Size |  | 1 | in_list_view, length=20 |
| 9 | column_break_5 |  | Column Break |  |  |  |  |
| 10 | file_url | File URL | Code |  |  | 1 | depends_on=!is_folder |
| 11 | thumbnail_url | Thumbnail URL | Small Text |  |  | 1 |  |
| 12 | folder | Folder | Link | File |  | 1 | hidden, length=255 |
| 13 | is_folder | Is Folder | Check |  | 0 | 1 |  |
| 14 | section_break_8 |  | Section Break |  |  |  | depends_on=!is_folder |
| 15 | attached_to_doctype | Attached To DocType | Link | DocType |  | 1 | in_standard_filter |
| 16 | column_break_10 |  | Column Break |  |  |  |  |
| 17 | attached_to_name | Attached To Name | Data |  |  | 1 |  |
| 18 | attached_to_field | Attached To Field | Data |  |  | 1 |  |
| 19 | old_parent | old_parent | Data |  |  |  | hidden |
| 20 | content_hash | Content Hash | Data |  |  | 1 |  |
| 21 | uploaded_to_dropbox | Uploaded To Dropbox | Check |  | 0 | 1 |  |
| 22 | uploaded_to_google_drive | Uploaded To Google Drive | Check |  | 0 | 1 |  |
| 23 | column_break_7jmm |  | Column Break |  |  |  |  |
| 24 | file_type | File Type | Data |  |  | 1 | in_list_view, in_standard_filter |

Many fields are `read_only` in the form but are set by the controller on insert. `name` is a 10-char hash for files (`autoname`, `[v15 file.py:90]`); folders are named by path.

### 8.3 Permissions (`[v15 file.json]`; unchanged)

| role | read | write | create | delete | report | export | import | share | print | email |
|---|---|---|---|---|---|---|---|---|---|---|
| System Manager | 1 | 1 | 1 | 1 | 1 | 1 | 1 | 1 | 1 | 1 |
| All | 1 | 1 | 1 | 1 |  |  |  |  |  |  |

### 8.4 `has_permission(doc, ptype=None, user=None, debug=False)` (`[v15 file.py:992]`)
1. Administrator → True. 2. (v15 only) `ptype == "create"` → `frappe.has_permission("File", "create", user)`. 3. Public file (`not is_private`) and ptype in (`read`,`select`) → True. 4. Non-Guest owner → True. 5. Non-Guest with a DocShare on the File granting ptype (read/write/share/submit) → True. 6. If attached to a document: load it (missing module/doc → False); **write/create/delete → ref doc `has_permission("write")`, everything else → ref doc `has_permission("read")`**. 7. Else False.
v16 (`[v16 file.py]`): drops step 2 and uses `get_lazy_doc`. dev adds an `ignore_file_permissions` hook short-circuit.

### 8.5 `get_permission_query_conditions(user)` (`[v15 file.py:1034]`; same in v16, dev adds hook)
Administrator → `""`. Users **without the `Desk User` role** → `` `tabFile`.`owner` = <user> `` only. Otherwise an OR of: `is_private = 0`; `attached_to_doctype IS NULL AND owner = user`; `attached_to_doctype IN (<doctypes readable without owner/user-permission constraints>)`; for doctypes readable only `if_owner` → `EXISTS(select 1 from tab<DT> where name = attached_to_name and owner = user)` (plus DocShare-shared names); for doctypes scoped by User Permissions → `EXISTS(...)` with the user-permission link-field conditions. So listing `/api/resource/File?filters=[["attached_to_doctype","=","Task"],["attached_to_name","=",...]]` works for anyone who can read Tasks.

### 8.6 Lifecycle (`[v15 file.py]`)
- `before_insert` (101): unquote `file_url`; `set_folder_name`; `set_is_private` (**`is_private = cint(file_url.startswith("/private"))` whenever `file_url` is set**, line 916); `set_file_name`; `validate_attachment_limit`; `set_file_type`; `validate_file_extension`; `validate_private_file_access` (re-using an existing private `file_url` requires read permission on that File); folders may not have a URL; remote (`http(s)://`) files get `content_hash=None`; otherwise `save_file(content)` writes to disk and computes `content_hash`, then `validate_duplicate_entry`.
- `after_insert` (140) → `create_attachment_record` (898): adds an **"Attachment"** comment on the attached document with the link. `on_trash` (249): adds **"Attachment Removed"** comment; Home/Attachments folders cannot be deleted.
- `validate` (167): `validate_attachment_references` (228: `attached_to_name` must be str/int; `attached_to_field` validated; unless `flags.ignore_permissions`, `check_write_permission(attached_to_doctype, attached_to_name)` → **write permission on the target doc is required to attach**); `enforce_public_file_restrictions` (public upload may be limited to System Managers by System Settings `only_allow_system_managers_to_upload_public_files`); `handle_is_private_changed` moves the file between `/files` and `/private/files`; `file_size` taken from `frappe.form_dict.file_size` if posted.
- Doc-method `optimize_file()` is whitelisted (929).

### 8.7 Upload entry points
`POST /api/method/upload_file` — `@frappe.whitelist(allow_guest=True)` (`[v15 frappe/handler.py:174]`; v16 restricts to `methods=["POST"]`). Multipart form fields read (lines 196–205): `file` (the multipart file; `filename` taken from it), `is_private`, `doctype`, `docname`, `fieldname`, `file_url` (for link-only files), `folder` (default `"Home"`), `method` (alternative whitelisted handler), `file_name`, `optimize` (+ `max_width`, `max_height`, only for `image/*`), `library_file_name` (copy an existing File). Guest uploads only with System Settings `allow_guests_to_upload_files` (+ `allowed_doctypes_for_guest_uploads`). `check_write_permission(doctype, docname)` (265) runs for non-guests: write on the doc, or write on a new doc of that type when `docname` does not exist yet ("new-…" names). Users without desk access (and guests) are limited to `ALLOWED_MIMETYPES` (JPG, PNG, GIF, PDF, TXT, CSV, Microsoft documents). Then it creates `File {attached_to_doctype: doctype, attached_to_name: docname, attached_to_field: fieldname, folder, file_name: filename, file_url, is_private: cint(is_private), content}` and `.save(ignore_permissions=ignore_permissions)` (252–263). **In v15/v16 an omitted `is_private` means `cint(None) = 0`, i.e. a public file; develop changes the default to `is_private=1`** (`[dev handler.py]`: `frappe.form_dict.get("is_private", 1)`). v16 adds chunked uploads (`chunk_index`, `total_chunk_count`, `chunk_byte_offset`, `total_file_size`) and dev adds PDF optimisation plus `after_file_upload` hooks. `uploadfile` (base64 form variant) exists in v15 with a deprecation warning and is **removed in v16**.
`frappe.client.attach_file(filename=None, filedata=None, doctype=None, docname=None, folder=None, decode_base64=False, is_private=None, docfield=None)` (`[v15 frappe/client.py:396]`): JSON/base64 alternative; requires write on the doc; sets the `docfield` on the doc when given.
`download_file(file_url)` (`[v15 handler.py:287]`, `allow_guest=True`): resolves the File by URL and streams it (permission handled inside; not read in this run beyond the entry point).

---

## 9. Notification Log (+ Notification Type, Notification Settings gates), module Desk

### 9.1 Flags (`[v15 frappe/desk/doctype/notification_log/notification_log.json]`): `editable_grid=1`, `hide_toolbar=1`, **`in_create=1`** (cannot be created from the desk UI; API inserts still require `create` permission, which no role has — logs are created server-side with `ignore_permissions`), `track_seen=1`, `title_field=title`, `sort_field=modified DESC`. v16: `row_format=Dynamic`, `sort_field=creation`.

### 9.2 Fields (`[v15 notification_log.json]`, identical in v16/dev)

| # | fieldname | label | fieldtype | options | default | read_only | other |
|---|---|---|---|---|---|---|---|
| 1 | notification_section | Notification | Section Break |  |  |  |  |
| 2 | type | Type | **Link** | **Notification Type** |  |  | in_list_view, in_standard_filter |
| 3 | title | Title | Small Text |  |  |  | in_list_view |
| 4 | description | Description | Text Editor |  |  |  |  |
| 5 | reference_section | Reference Document | Section Break |  |  |  |  |
| 6 | document_type | Document Type | Link | DocType |  |  |  |
| 7 | document_name | Document Name | Data |  |  |  | search_index |
| 8 | source_doctype | Source Document Type | Link | DocType |  | 1 |  |
| 9 | source_name | Source Document Name | Dynamic Link | source_doctype |  | 1 |  |
| 10 | app | App | Select | (dynamic) |  |  | in_standard_filter, search_index |
| 11 | column_break_ref |  | Column Break |  |  |  |  |
| 12 | link | Link | Small Text |  |  |  |  |
| 13 | open_reference_document | Open Reference Document | Button |  |  |  | depends_on link or document |
| 14 | recipient_section | Recipient & Status | Section Break |  |  |  |  |
| 15 | for_user | For User | Link | User |  | 1 | search_index |
| 16 | from_user | From User | Link | User |  | 1 |  |
| 17 | column_break_rec |  | Column Break |  |  |  |  |
| 18 | read | Read | Check |  | 0 |  | ignore_user_permissions |
| 19 | attachment_section | Attachment | Section Break |  |  |  | collapsible, depends_on attached_file |
| 20 | attached_file | Attached File | Code | JSON |  |  | hidden |
| 21 | attachment_link | Attachment Link | HTML |  |  |  |  |
| 22 | email_section | Email | Section Break |  |  |  | collapsible |
| 23 | subject | Subject | Text |  |  |  |  |
| 24 | email_content | Message | Text Editor |  |  |  |  |
| 25 | email_header | Email Header | Data |  |  |  |  |

**Notification Type** (`[v15 frappe/desk/doctype/notification_type/notification_type.json|.py]`, exists in v15 HEAD and v16): `autoname=field:type_name`, fields `type_name` (Data, reqd, unique), `enabled` (Check, default 1); SM-only permissions. Built-ins seeded by `install_notification_types()`: **`Mention`, `Energy Point`, `Assignment`, `Share`, `Alert`** (`BUILTIN_NOTIFICATION_TYPES`, lines 13–19; deletion of built-ins blocked). Whitelisted `get_notification_types()` returns enabled types; `enable_email_for_all_users(notification_type)` (SM). The file header comment states the Select→Link conversion is value-compatible with the historical Select values. (See §21 for the "older 15.x release" caveat.)

### 9.3 Permissions (`[v15 notification_log.json]`; unchanged)

| role | read | write | create | delete | report | export | share | print | email |
|---|---|---|---|---|---|---|---|---|---|
| All | 1 |  |  |  | 1 | 1 | 1 | 1 | 1 |

`get_permission_query_conditions(for_user)` (`[v15 notification_log.py:103]`): Administrator → no condition; else `` (`tabNotification Log`.for_user = <user>) ``. `has_permission(doc, ptype="read", user=None)` (113): `user == "Administrator" or doc.for_user == user`. There is no `write` perm for anyone, so `read` is flipped only through the whitelisted methods below (raw `frappe.db.set_value`).

### 9.4 Behaviour (`[v15 notification_log.py]`)
- `before_insert` (40): mirrors `title`↔`subject` and `description`↔`email_content` when one side is empty; resolves `app` from `document_type`.
- `after_insert` (60): realtime event `"notification"` to `for_user`; sets `Notification Settings.seen = 0`; sends email when `is_email_notifications_enabled_for_type(for_user, type)` (template `new_notification`, link = `link` or form URL of `document_type/document_name`; header per type: Mention "New Mention on {docname}", Assignment "Assignment Update on {docname}", Share "New Document Shared {docname}", Energy Point "Energy Point Update on {docname}", default "New Notification").
- `enqueue_create_notification(users: list[str] | str, doc: dict, dedupe_on: list[str] | None = None)` (131): skips during install; de-duplicates users; enqueues `make_notification_logs` after commit (synchronous in tests). `make_notification_logs` (164): recipients resolved by `User.email in users`, `enabled=1`, and `is_notifications_enabled(user)` (`Notification Settings.enabled`, default True when missing `[v15 notification_settings.py:43]`); **a log is not created when `for_user == from_user` unless `doc.type` is in `notification_self_notify_types` (v15: Alert, Energy Point)**; optional `dedupe_on` field list.
- `clear_old_logs(days=180)` by `modified` (v16: by `creation`).
- Whitelisted methods: `get_notification_logs(limit=20)` (249) → `{"notification_logs": [rows with all fields], "user_info": {user: {fullname, image, name, email, time_zone}}}` via `frappe.db.get_list` (permission-scoped to `for_user`, ordered `modified desc`; v16 `creation desc` + `@http_cache(max_age=60, stale_while_revalidate=3600)`; dev adds `read: int | None` filter and explicit `for_user` filter); `mark_all_as_read()` (265) sets `read=1` for the session user's unread logs; `mark_as_read(docname)` (276) sets `read=1` for `{name: docname, for_user: session user}` (v16 adds `read: 0` to the filter); `trigger_indicator_hide()` (291) realtime only. **No `trigger_notifications` function exists in any branch.**
- Email gates (`[v15 frappe/desk/doctype/notification_settings/notification_settings.py]`): `is_notifications_enabled(user)` (43), `is_email_notifications_enabled(user)` (50), `is_email_enabled_for_feature(user, fieldname)` (57), `is_email_notifications_enabled_for_type(user, notification_type)` (72, allow-list table `email_notification_types`, skip-list hook `notification_skip_email_types`); `create_notification_settings(user)` (103). Notification Settings permission hooks (162, 176): Administrator all, System Manager all but Administrator's, others own only.

---

## 10. User Permission (`frappe/core/doctype/user_permission/user_permission.json` + `.py`, module Core)

### 10.1 Flags/fields (`[v15 user_permission.json]`): `allow_import=1`, `editable_grid=1`, `track_changes=1`, `title_field=user`, `sort_field=modified DESC`. v16: `for_value` loses `ignore_user_permissions`, `grid_page_length=50`, `row_format=Dynamic`, `sort_field=creation`, `documentation`. dev: `allow.search_index=1`.

| # | fieldname | label | fieldtype | options | reqd | default | other |
|---|---|---|---|---|---|---|---|
| 1 | user | User | Link | User | 1 |  | in_list_view, in_standard_filter, search_index |
| 2 | allow | Allow | Link | DocType | 1 |  | in_list_view, in_standard_filter |
| 3 | for_value | For Value | Dynamic Link | allow | 1 |  | in_list_view, in_standard_filter, ignore_user_permissions (v15) |
| 4 | is_default | Is Default | Check |  |  | 0 |  |
| 5 | advanced_control_section | Advanced Control | Section Break |  |  |  |  |
| 6 | apply_to_all_doctypes | Apply To All Document Types | Check |  |  | 1 |  |
| 7 | applicable_for | Applicable For | Link | DocType |  |  | in_list_view, depends_on=!apply_to_all_doctypes |
| 8 | column_break_9 |  | Column Break |  |  |  |  |
| 9 | hide_descendants | Hide Descendants | Check |  |  | 0 | hidden |
| 10 | column_break_3 |  | Column Break |  |  |  |  |

Permissions: **System Manager only** (read/write/create/delete/report/export/share/print/email).

### 10.2 Behaviour (`[v15 user_permission.py]`)
- `validate`: duplicate check on (`allow`, `for_value`, `user`, `applicable_for`, `apply_to_all_doctypes`) → `DuplicateEntryError`; `is_default` overlap check. `on_update`/`on_trash`: clears cache `user_permissions[user]`, realtime `update_user_permissions`.
- Whitelisted:
  - `get_user_permissions(user=None)` (85): when called via RPC with `cmd == "get_user_permissions"` the user is forced to the session user (v15 only; v16 removes that and adds `get_current_user_permissions()`); Administrator/Guest → `{}`; returns `{ <allow doctype>: [ {"doc": for_value, "applicable_for", "is_default", "hide_descendants"}, ... (+ nested-set descendants unless hide_descendants) ] }`, cached.
  - `get_applicable_for_doctype_list(doctype, txt, searchfield, start, page_len, filters)` (159; v16 reads `filters["doctype"]`).
  - `check_applicable_doc_perm(user, doctype, docname)` (193) — SM only; returns applicable doctypes (all linked doctypes if an apply-to-all row exists, else the `applicable_for` values).
  - `clear_user_permissions(user, for_doctype)` (225) — SM only; deletes all and clears cache; returns count.
  - `add_user_permissions(data)` (243) — SM only; `data` (JSON or dict) = `{user, doctype, docname, is_default, hide_descendants, apply_to_all_doctypes, applicable_doctypes: [...]}`; apply-to-all → removes applicable rows and inserts one `apply_to_all_doctypes=1` row; else removes the apply-to-all row and inserts/updates per `applicable_doctypes`. Returns 1/0.
  - v16 adds `get_user_permission_list(allow, txt=None, start=0, page_length=50)` (SM). dev adds `clear_descendant_user_permissions(doctype)` (not whitelisted).
- Effect on access: see §1.1 (`get_doc_permissions`); list queries add link-field conditions (`[v15 frappe/model/db_query.py]`, not read in detail; see File §8.5 for the same logic).

---

## 11. DocPerm, Custom DocPerm, Property Setter (role permissions & customisation)

### 11.1 DocPerm (`[v15 frappe/core/doctype/docperm/docperm.json]`, child table of DocType, `istable=1`, `sort_order=ASC`)

| # | fieldname | label | fieldtype | options | reqd | default | other |
|---|---|---|---|---|---|---|---|
| 1 | role_and_level | Role and Level | Section Break |  |  |  |  |
| 2 | role | Role | Link | Role | 1 |  | in_list_view |
| 3 | if_owner | If user is the owner | Check |  |  | 0 |  |
| 4 | column_break_2 |  | Column Break |  |  |  |  |
| 5 | permlevel | Level | Int |  |  | 0 | in_list_view |
| 6 | section_break_4 | Permissions | Section Break |  |  |  |  |
| 7 | read | Read | Check |  |  | 1 | in_list_view |
| 8 | write | Write | Check |  |  | 1 | in_list_view |
| 9 | create | Create | Check |  |  | 1 | in_list_view |
| 10 | delete | Delete | Check |  |  | 1 | in_list_view |
| 11 | column_break_8 |  | Column Break |  |  |  |  |
| 12 | submit | Submit | Check |  |  | 0 | in_list_view |
| 13 | cancel | Cancel | Check |  |  | 0 | in_list_view |
| 14 | amend | Amend | Check |  |  | 0 |  |
| 15 | additional_permissions | Additional Permissions | Section Break |  |  |  |  |
| 16 | report | Report | Check |  |  | 1 |  |
| 17 | export | Export | Check |  |  | 1 |  |
| 18 | import | Import | Check |  |  | 0 |  |
| 19 | column_break_19 |  | Column Break |  |  |  |  |
| 20 | share | Share | Check |  |  | 1 |  |
| 21 | print | Print | Check |  |  | 1 |  |
| 22 | email | Email | Check |  |  | 1 |  |
| 23 | select | Select | Check |  |  | 0 | in_list_view |

v16 adds `mask` (Check). No permissions block (child table).

### 11.2 Custom DocPerm (`[v15 frappe/core/doctype/custom_docperm/custom_docperm.json]`, standalone doctype): `autoname=hash`, `allow_import=1`, `editable_grid=1`, **`read_only=1`**, `title_field=parent`, `sort_field=modified ASC`. Same fields as DocPerm with different defaults (`read=1`, `write=0`, `create=0`, `delete=0`, `report=0`, `export=1`, `import=0`, `share=0`, `print=0`, `email=0`, `select=0`) plus **`parent`** (label "Reference Document Type", Data, read_only, search_index) = the DocType the rule belongs to. Permissions: **System Manager** read/write/create/delete/report/export/import/share/print/email. `on_update` clears the doctype's meta cache (`[v15 custom_docperm.py:36]`). v16 adds `mask`, `naming_rule=Random`; dev adds `is_app_disabled`.

**Gotcha** (`[v15 frappe/permissions.py:480–496]`): the moment a doctype has one `Custom DocPerm` row, *none* of its standard `DocPerm` rows apply any more. `frappe.permissions.setup_custom_perms(parent)` (line 660) copies all DocPerm rows into Custom DocPerm; `add_permission(doctype, role, permlevel=0, ptype=None)` (667) and `update_permission_property(...)` (634) are the server helpers the Role Permission Manager uses (their page-level whitelisted wrappers were not fetched — see §21). An API client that wants to add a role to, say, `Task` must either call those wrappers or first replicate every existing DocPerm row as Custom DocPerm rows (POST `/api/resource/Custom DocPerm` with `parent`, `role`, `permlevel`, flags) and only then add the new row.

### 11.3 Property Setter (`[v15 frappe/custom/doctype/property_setter/property_setter.json]`, module **Custom**): `document_type=Setup`, `track_changes=1`, `search_fields=doc_type,property`, `sort_field=modified DESC`, icon `fa fa-glass`. v16: `documentation`, `sort_field=creation`; dev adds `is_app_disabled`.

| # | fieldname | label | fieldtype | options | reqd | default | read_only | other |
|---|---|---|---|---|---|---|---|---|
| 1 | help | Help | HTML | (warning text) |  |  |  |  |
| 2 | sb0 |  | Section Break |  |  |  |  |  |
| 3 | doctype_or_field | Applied On | Select | "" / DocField / DocType / DocType Link / DocType Action / DocType State | 1 |  |  | in_list_view, in_standard_filter, read_only after insert |
| 4 | value | Set Value | Small Text |  |  |  |  | in_list_view |
| 5 | column_break0 |  | Column Break |  |  |  |  |  |
| 6 | doc_type | DocType | Link | DocType | 1 |  |  | in_standard_filter, search_index |
| 7 | field_name | Field Name | Data |  |  |  |  | depends_on DocField; search_index |
| 8 | property | Property | Data |  | 1 |  |  | in_standard_filter, search_index |
| 9 | property_type | Property Type | Data |  |  |  |  |  |
| 10 | default_value | Default Value | Data |  |  |  |  |  |
| 11 | row_name | Row Name | Data |  |  |  |  | for DocType Link/Action |
| 12 | module | Module (for export) | Link | Module Def |  |  |  |  |
| 13 | section_break_9 |  | Section Break |  |  |  |  |  |
| 14 | is_system_generated | Is System Generated | Check |  |  | 0 | 1 |  |

Permissions: Administrator and System Manager: read/write/create/delete/report/share/print/email.

Behaviour (`[v15 property_setter.py]`): `autoname` → `"{doc_type}-{field_name or row_name or 'main'}-{property}"` (34–37); `validate` blocks `fieldtype` change of `naming_series`, **deletes any other Property Setter with the same `doc_type`/`property`/`field_name`/`row_name` when inserting** (42–43), clears the doctype cache; `on_update` re-validates the doctype's fields unless `flags.ignore_validate`. Helpers: `make_property_setter(doctype, fieldname, property, value, property_type, for_doctype=False, validate_fields_for_doctype=True, is_system_generated=True)` (64; `doctype_or_field = "DocType" if for_doctype else "DocField"`), `delete_property_setter(...)`, `bulk_delete_property_setters(...)`. `frappe.make_property_setter(args, ...)` (`[v15 frappe/__init__.py:1814]`) defaults `doctype_or_field` to `DocField` and `property_type` to the DocField fieldtype or `Data`.

### 11.4 Doctype-level `track_changes` via Property Setter
Customize Form (`[v15 frappe/custom/doctype/customize_form/customize_form.py]`): `doctype_properties` (line 723) includes `"track_changes": "Check"` (738); `set_property_setters_for_doctype` (310) calls `make_property_setter(prop, value, prop_type)` with no fieldname, so `apply_on = "DocType"` (544) and `frappe.make_property_setter({"doctype": doc_type, "doctype_or_field": "DocType", "fieldname": None, "property": prop, "value": value, "property_type": "Check"}, is_system_generated=False)` (547–558). Resulting record, e.g. for Task: `name = "Task-main-track_changes"`, `doctype_or_field = "DocType"`, `doc_type = "Task"`, `field_name = null`, `property = "track_changes"`, `property_type = "Check"`, `value = "1"`. The same record can be created by `POST /api/resource/Property Setter` as a System Manager; the cache is cleared in `validate`/`on_update`, so the new meta applies to subsequent requests without a migration.

---

## 12. Has Role, Role, User (selected fields)

### 12.1 Has Role (`[v15 frappe/core/doctype/has_role/has_role.json]`): `istable=1`, `autoname=hash`; single field `role` (Link Role, in_list_view). It is the child table behind `User.roles` (and Role Profile/Report/Page roles).

### 12.2 Role (`[v15 frappe/core/doctype/role/role.json]`): `autoname=field:role_name`, `naming_rule=By fieldname`, `allow_rename=1`, `quick_entry=1`, `track_changes=1`, `translated_doctype=1`.

| fieldname | label | fieldtype | options | reqd | default | other |
|---|---|---|---|---|---|---|
| role_name | Role Name | Data |  | 1 |  | unique |
| disabled | Disabled | Check |  |  | 0 | "If disabled, this role will be removed from all users." |
| desk_access | Desk Access | Check |  |  | 1 | in_list_view |
| two_factor_auth | Two Factor Authentication | Check |  |  | 0 |  |
| restrict_to_domain | Restrict To Domain | Link | Domain |  |  |  |
| home_page | Home Page | Data |  |  |  | 'Route: Example "/app"' |
| column_break_4 |  | Column Break |  |  |  |  |
| is_custom | Is Custom | Check |  |  | 0 | in_list_view |

Permissions: System Manager read/write/create/delete/report/share/print/email. **v16 adds `Desk User: select`** and many HTML/Tab fields (role_profiles/users/document/report/pages/workspace tabs). dev = v16.

### 12.3 User (`[v15 frappe/core/doctype/user/user.json]`) — flags: `allow_import=1`, `allow_rename=1`, `quick_entry=1`, `track_changes=1`, `title_field=full_name`, `search_fields=full_name`, `image_field=user_image`, `make_attachments_public=1`, `route=user`, `show_name_in_global_search=1`, `sort_field=modified DESC`. Requested/relevant fields:

| fieldname | label | fieldtype | options | reqd | default | read_only | other |
|---|---|---|---|---|---|---|---|
| name | (document id = email) | | | | | | `autoname` not set in JSON; `email` is the id by controller (not re-verified here) |
| enabled | Enabled | Check |  |  | 1 | 1 |  |
| email | Email | Data | Email | 1 |  |  | no_copy |
| first_name | First Name | Data |  | 1 |  |  |  |
| middle_name | Middle Name | Data |  |  |  |  |  |
| last_name | Last Name | Data |  |  |  |  | bold |
| full_name | Full Name | Data |  |  |  | 1 | in_standard_filter, in_global_search |
| username | Username | Data |  |  |  |  | unique, in_standard_filter |
| language | Language | Link | Language |  |  |  |  |
| time_zone | Time Zone | Autocomplete |  |  |  |  |  |
| user_image | User Image | Attach Image |  |  |  |  | hidden, no_copy, print_hide |
| user_type | User Type | Link | User Type |  | System User |  | in_list_view, in_standard_filter |
| roles | Roles Assigned | Table | Has Role |  |  | 1 | hidden, print_hide |
| role_profile_name | Role Profile | Link | Role Profile |  |  |  | v16: hidden; v16 adds `role_profiles` Table MultiSelect `User Role Profile` |
| allowed_in_mentions | Allowed In Mentions | Check |  |  | 1 |  | gate for @mention notifications |
| document_follow_notify | Send Notifications For Documents Followed By Me | Check |  |  | 0 |  | gate for Document Follow |
| document_follow_frequency | Frequency | Select | Hourly / Daily / Weekly |  | Daily |  |  |
| follow_created_documents / follow_commented_documents / follow_shared_documents / follow_assigned_documents | Auto follow … | Check |  |  | 0 |  | depends_on document_follow_notify |
| thread_notify | Send Notifications For Email Threads | Check |  |  | 1 |  |  |
| bulk_actions | Bulk Actions | Check |  |  | 1 |  | dev: gates `add_multiple`/`remove_multiple`/`add_tags`; dev moves it to permlevel 1 |
| desk_theme | Desk Theme | Select | Light / Dark / Automatic |  |  |  |  |
| last_active | Last Active | Datetime |  |  |  | 1 | search_index |
| api_key / api_secret | | Data / Password |  |  |  | 1 | unique |

Permissions (`[v15 user.json]`): System Manager (level 0) read/write/create/delete/report/export/import/share/print/email; System Manager level 1 read/write; **Desk User: `select` only**. Hooks (`[v15 user.py]`): `get_permission_query_conditions(user)` (1174) hides `STANDARD_USERS = ("Guest", "Administrator")` (`[v15 frappe/__init__.py:89]`) from non-Administrators; `has_permission(doc, user)` (1183) denies non-Administrators access to those two users. Consequence: a non-System-Manager can list users only through "select"-type paths — `frappe.get_list`/`/api/resource/User` with select-only permission restricts fields to `meta.default_fields + fields permitted for select` (`[v15 frappe/model/__init__.py:245]`; exact field set determined by `meta.get_permitted_fieldnames(permission_type="select")`, not read), or via the Link search `standard_queries["User"] = user_query` (`[v15 user.py:1084]`: `enabled=1`, `docstatus<2`, excludes `Website User` unless `ignore_user_type`, matches name/first/middle/last name, returns `name, full_name`). Whitelisted in `user.py`: `get_timezones`, `get_all_roles`, `get_roles(arg)`, `get_current_user_roles`, `get_perm_info(role)`, `update_password`, `test_password_strength`, `has_email_account`, `get_email_awaiting`, `verify_password`, `sign_up`, `reset_password`, `user_query`, `get_role_profile`, `get_module_profile`, `generate_keys(user)`, `switch_theme(theme)`, `impersonate(user, reason)`. v16 schema: adds `send_read_receipt`, `role_profiles`, `code_editor_type`, `show_my_space`, `dock_mode`, `show_absolute_datetime_in_timeline`, `report_split_view`, `active_sessions` table; hides `new_password`/`logout_all_sessions`/`change_password`; `email_signature` becomes Text Editor. dev removes `banner_image`.

---

## 13. Kanban Board + Kanban Board Column (module Desk)

### 13.1 Kanban Board (`[v15 frappe/desk/doctype/kanban_board/kanban_board.json]`): `autoname=field:kanban_board_name`, `naming_rule=By fieldname`, `allow_rename=1`, `editable_grid=1`, `read_only=1`, `track_changes=1`, `sort_field=modified DESC`.

| # | fieldname | label | fieldtype | options | reqd | default | read_only | other |
|---|---|---|---|---|---|---|---|---|
| 1 | kanban_board_name | Kanban Board Name | Data |  | 1 |  |  | unique |
| 2 | reference_doctype | Reference Document Type | Link | DocType | 1 |  |  | in_list_view |
| 3 | field_name | Field Name | Select | (populated client-side) | 1 |  |  | the Select field whose options become columns |
| 4 | section_break_3 |  | Section Break |  |  |  |  |  |
| 5 | columns | Columns | Table | Kanban Board Column |  |  |  |  |
| 6 | filters | Filters | Code | JSON |  |  | 1 | list filters, e.g. `[["Task","project","=","PROJ-0001"]]` |
| 7 | private | Private | Check |  |  | 0 | 1 (v16: editable) |  |
| 8 | fields | Fields | Code | JSON |  |  | 1 | card fields |
| 9 | column_break_4 |  | Column Break |  |  |  |  |  |
| 10 | show_labels | Show Labels | Check |  |  | 0 | 1 |  |

v16 (`[v16 kanban_board.json]`) adds Kanban v2: `card_fields` (Table `Kanban Board Field`), `preview_fields` (Table `Kanban Board Field`), `group_by_fields` (Table `Kanban Board Group Field`), `is_standard` (Select No/Yes), `module` (Link Module Def), `use_kanban_v2` (Check), `title_field` (Autocomplete), `show_assigned_to`, `show_tags_on_card` (Check), `image_field` (Autocomplete), `footer_date_field` (Select Modified/Creation); `allow_bulk_edit`, `sort_field=creation`, icon `square-kanban`. dev = v16.

Kanban Board Column (`[v15 kanban_board_column.json]`, `istable=1`, `track_changes=1`): `column_name` (Data, in_list_view), `status` (Select Active/Archived, default Active), `indicator` (Select Blue/Cyan/Gray/Green/Light Blue/Orange/Pink/Purple/Red/Red/Yellow, default Gray; v16 de-duplicates Red), `order` (Code: JSON list of docnames in display order).

Permissions (`[v15 kanban_board.json]`; unchanged):

| role | read | write | create | delete | report | export | share | print | email | if_owner |
|---|---|---|---|---|---|---|---|---|---|---|
| Desk User | 1 |  |  |  |  |  |  |  |  |  |
| Desk User | 1 | 1 | 1 | 1 |  |  |  |  |  | 1 |
| System Manager | 1 | 1 | 1 | 1 | 1 | 1 | 1 | 1 | 1 |  |

Hooks (`[v15 kanban_board.py:48–65]`, identical in v16/dev): query `` (`tabKanban Board`.private=0 or owner=<user>) `` (Administrator unrestricted); `has_permission(doc, ptype, user)`: `private == 0` or Administrator or owner → True, else False. Private boards are owner-only; public boards readable by all Desk Users but writable only by owner/SM (if_owner).

### 13.2 Whitelisted methods (`[v15 kanban_board.py]`; same names in v16/dev, signatures widened to `str | dict/list`)

| Method | Signature | Behaviour |
|---|---|---|
| `get_kanban_boards` | `(doctype: str)` | `frappe.get_list("Kanban Board", fields=name, filters, reference_doctype, private, filters={reference_doctype})`. |
| `add_column` | `(board_name: str, column_title: str)` | write on board; duplicate title throws; returns `doc.columns`. |
| `archive_restore_column` | `(board_name: str, column_title: str, status: str)` | sets column `status` (`Active`/`Archived`). |
| `update_order` | `(board_name: str, order: str)` | `order` = JSON `{column_name: [docnames...]}`; needs **read** on the board and **write** on the reference doctype (else returns board unchanged); for each card whose field value differs it calls `frappe.set_value(doctype, card, fieldname, col_name)` (full document save → validations/Versions); stores each column's `order`; `board.save(ignore_permissions=True)`; returns `(board, updated_cards)`. |
| `update_order_for_single_card` | `(board_name, docname, from_colname, to_colname, old_index, new_index)` | read on board, write on doctype (throws); moves docname between column `order` lists; `frappe.set_value(doctype, docname, fieldname, to_colname)`; returns board. |
| `add_card` | `(board_name: str, docname: str, colname: str)` | inserts docname at index 0 of the column order. |
| `quick_kanban_board` | `(doctype: str, board_name: str, field_name: str, project: str \| None = None)` | creates a board with one column per option of the Select `field_name`; **`project` sets `filters = [["Task","project","=",project]]` (hard-coded `Task`)**; Note/ToDo boards are private; `doc.save()` (needs create). `before_insert` seeds each column's `order` with the current docnames matching that column value + first filter. |
| `update_column_order` | `(board_name: str, order: str)` | JSON list of column names; rebuilds `columns` in that order. |
| `set_indicator` | `(board_name: str, column_name: str, indicator: str)` | colour. |
| `save_settings` | `(board_name: str, settings: str)` | JSON `{"fields": [...], "show_labels": 0/1}`; returns dict with parsed `fields`. |
| (no `save_filters` method exists in any branch) | | Filters are saved by writing the `filters` field (e.g. `frappe.client.set_value`). |

v16/dev additions (`[v16 kanban_board.py]`, all `@frappe.whitelist() @frappe.read_only()`): `get_kanban_board_data()` (args from `frappe.form_dict` via `get_kanban_reportview_args`: board name, page length, reportview filters; returns `{"columns": {col: {"total", "cards"}}}`), `get_kanban_group_values(board_name, group_by, filters=None)` (lane values incl. `_assign` grouping), `get_kanban_column_page()` (`kanban_start`, page length; returns `{"total","cards"}`). Standard boards (`is_standard=Yes`) are exported to the app in developer mode.

---

## 14. Document Follow (`frappe/email/doctype/document_follow/*`, module **Email**; API in `frappe/desk/form/document_follow.py`)

Schema (`[v15 document_follow.json]`): `editable_grid=1`, **`in_create=1`**, `read_only=1`, `sort_field=modified DESC` (v16: `creation`). Fields: `ref_doctype` (Link DocType, reqd, search_index), `ref_docname` (Dynamic Link ref_doctype, reqd, search_index), `user` (Link User, reqd, search_index). Permissions: System Manager and Desk User both read/write/create/delete/report/export/share/print/email. Hooks (`[v15 email/.../document_follow.py]`): query `` `tabDocument Follow`.`user` = <user> `` unless the user has System Manager; `has_permission`: SM or `doc.user == user`.

API (`[v15 frappe/desk/form/document_follow.py]`):

| v15 signature | v16 signature (`[v16 desk/form/document_follow.py]`) | Behaviour |
|---|---|---|
| `update_follow(doctype: str, doc_name: str \| int, following: bool)` (whitelisted) | `update_follow(doctype: str, doc_name: str, following: bool \| str)` → returns bool | follow/unfollow for the session user. |
| `follow_document(doctype, doc_name, user)` (whitelisted; `user` is an argument) | `follow_document(doctype: str, doc_name: str)` (session user only); internal `_follow_document(doctype, doc_name, user, *, ignore_permissions=False)` | Returns `None`/`False` without error when: doctype in (`Communication`, `ToDo`, `Email Unsubscribe`, `File`, `Comment`, `Email Account`, `Email Domain`) or a log type; doctype has **no `track_changes`**; user is Administrator; user cannot read the document; **`User.document_follow_notify` is 0**. v15: following on behalf of another user needs `write` on Document Follow (Desk Users have it). Creates `Document Follow` with `save(ignore_permissions=True)` (needs `create` perm for that user). v16 adds toasts. |
| `unfollow_document(doctype, doc_name, user)` (whitelisted) → 1/0 | `unfollow_document(doctype, doc_name)` → bool; internal `_unfollow_document(doctype, doc_name, user)` | deletes the row (v16 `force=True`). |
| `is_document_followed(doctype, doc_name, user)` | same | `frappe.db.exists`. |
| `send_document_follow_mails(frequency)` + `send_hourly/daily/weekly_updates` | same | scheduler digests: per user (`document_follow_notify=1`, matching `document_follow_frequency`, enabled) the last 20 followed docs; builds a timeline from `Version` rows (`changed`, `row_changed`, `added`) and Comments (`Like`/`Comment`) not made by the user within the window; drops follows the user can no longer read. |

**`get_follow_users` does not exist in v15, v16 or develop** (grep over all fetched files found no `follow_users` symbol). Followers of a document are obtained by listing `Document Follow` rows (`ref_doctype`, `ref_docname`) — only System Managers see rows of other users.

---

## 15. Energy Point Log / Energy Point Rule (module Social — **v15 only**)

Energy Point Log (`[v15 frappe/social/doctype/energy_point_log/energy_point_log.json]`): `title_field=user`, `sort_field=modified DESC`. Fields: `user` (Link User, reqd, read_only), `type` (Select Auto/Appreciation/Criticism/Review/Revert, read_only), `rule` (Link Energy Point Rule, read_only), `reference_doctype` (Link DocType, read_only), `reference_name` (Data, read_only, search_index), `points` (Int, read_only), `reason` (Text, read_only), `reverted` (Check, hidden), `revert_of` (Link Energy Point Log), `seen` (Check, hidden). Permissions: System Manager read/report; Desk User read/report (no create for anyone — logs are inserted with `ignore_permissions`).

Energy Point Rule (`[v15 energy_point_rule.json]`): `autoname=field:rule_name`, `track_changes=1`. Fields: `enabled` (Check, reqd, default 1), `rule_name` (Data, reqd, unique), `reference_doctype` (Link DocType, reqd), `condition` (Code; Python expression over `doc`, e.g. `doc.status == 'Closed'`), `points` (Int, reqd), `user_field` (Select of fields of the doctype: user who gets the points), `multiplier_field` (Select), `max_points` (Int), `for_doc_event` (Select New/Submit/Cancel/Value Change/Custom, default Custom), `for_assigned_users` (Check: points go to `doc.get_assigned_users()`), `field_to_check` (Select, for Value Change), `apply_only_once` (Check). Permissions: System Manager full.

How points are given (`[v15 energy_point_rule.py]`): `process_energy_points(doc, state)` is hooked on `doc_events["*"]["on_change"]` (`[v15 hooks.py:197]`); skipped during patch/install/migrate/import/setup wizard, for log types, or when Energy Point Settings disables the system; a cancelled submitted doc reverts its `Auto` logs; otherwise every enabled rule for the doctype runs `apply(doc)`: condition per `for_doc_event` (New → no doc_before_save; Submit → docstatus submitted; Cancel; Value Change → `field_to_check` changed and optional condition; Custom → condition via `frappe.safe_eval(condition, None, {"doc": doc.as_dict()})`), points × multiplier (capped by `max_points`), recipients = assigned users or `doc.get(user_field)`, eligible = enabled non-Administrator users, then `create_energy_points_log(ref_doctype, ref_name, {"points","user","rule"}, apply_only_once)` which de-duplicates on (`rule`, `reference_doctype`, `reference_name`, `reverted=0` [, `user` unless apply_only_once]) (`[v15 energy_point_log.py:190–216]`). `after_insert` emits realtime `energy_point_alert` and a Notification Log of type `Energy Point` (if the user's Notification Settings allow). Whitelisted (`[v15 energy_point_log.py]`): `add_review_points(user, points)` (SM), `get_energy_points(user)`, `get_user_energy_and_review_points(user=None, from_date=None, as_dict=True)` (SQL aggregate of `energy_points`, `review_points`, `given_points` per user), `review(doc, points, to_user, reason, review_type="Appreciation")` (deducts the reviewer's review points), `get_reviews(doctype, docname)`, doc method `revert(reason)` (SM; only `Auto` logs). Scheduler: weekly/monthly summaries (`[v15 hooks.py:291,297]`). **Absent in v16/dev** (no `frappe/social`); the v16 Notification Log code drops the `Energy Point` email header (`[v16 notification_log.py]` diff).

---

## 16. Activity Log (`frappe/core/doctype/activity_log/*`, module Core)

Schema (`[v15 activity_log.json]`): `allow_import=1`, `document_type=Setup`, `track_seen=1`, `title_field=subject`, `search_fields=subject`. Fields: `subject` (Small Text, reqd), `content` (Text Editor), `communication_date` (Datetime, default Now), `operation` (Select ""/Login/Logout/Impersonate), `status` (Select ""/Success/Failed/Linked/Closed), `reference_doctype` (Link DocType), `reference_name` (Dynamic Link), `reference_owner` (Read Only, fetch_from reference_name.owner), `timeline_doctype` (Link), `timeline_name` (Dynamic Link), `link_doctype`/`link_name` (read_only), `user` (Link User, default `__user`, read_only, ignore_user_permissions), `full_name` (Data), `ip_address` (Data). Permissions: **System Manager read/report/share/email only**. Controller (`[v15 activity_log.py]`): `before_insert` sets `full_name`; `validate` sets `status="Linked"` when a reference is set, `set_timeline_doc`, IP for Login/Logout; `add_authentication_log(subject, user, operation="Login", status="Success")`; `clear_old_logs(days=90)` by `modified` (v16 `creation`); indexes on (reference_doctype, reference_name) and (timeline_doctype, timeline_name). **develop makes Activity Log `is_virtual=1` backed by a SQLite log database** (`[dev activity_log.json]`, `[dev activity_log.py]` `SQLiteLogDocument`) — ordinary SQL-based list filters on `tabActivity Log` will no longer apply there.

---

## 17. Communication (summary, `frappe/core/doctype/communication/*`, module Core)

Flags (`[v15 communication.json]`): `allow_import=1`, `default_view=List`, `document_type=Setup`, `email_append_to=1`, `make_attachments_public=1`, `row_format=Compressed`, `track_changes=1`, `track_seen=1`, `title_field=subject`, `sender_field=sender`, `subject_field=subject`. Key fields: `subject` (reqd), `communication_medium` (Select ""/Email/Chat/Phone/SMS/Event/Meeting/Visit/Other), `sender` (Data Email), `recipients`/`cc`/`bcc` (Code Email), `phone_no`, `delivery_status`, `content` (Text Editor), `text_content`, `communication_type` (Select Communication/Comment/Chat/Notification/Feedback/Automated Message, reqd, default Communication; **v16: only Communication/Automated Message**), `comment_type` (hidden Select; **removed in v16**), `status` (Select Open/Replied/Closed/Linked, reqd), `sent_or_received` (Select Sent/Received, reqd), `communication_date` (Datetime, default Now), `read_receipt`, `sender_full_name`, `read_by_recipient(_on)`, `reference_doctype`/`reference_name` (Link/Dynamic Link), `reference_owner`, `email_account`, `in_reply_to` (Link Communication), `user` (default `__user`), `unread_notification_sent`, `seen`, `_user_tags`, `message_id`, `uid`, `email_status` (Open/Spam/Trash), `has_attachment`, `rating`/`feedback_request` (**removed in v16**), `email_template`, `timeline_links` (Table Communication Link), `imap_folder`, `send_after`. Permissions: System Manager level 0 read/create/delete/report/share/email (no write at level 0; write at level 2); Inbox User read/create/delete/export/print/email; **All: read/delete/email with `if_owner`**. Hooks (`[v15 communication.py:525–555]`): `has_permission` for read defers to the referenced document (`frappe.has_permission(reference_doctype, "read", doc=reference_name)`), returns `None` (undecided) otherwise; query conditions: Super Email User/System Manager unrestricted, users with linked `User Email` accounts see only those accounts' emails, others see `communication_medium != 'Email'`. Used by Events (§5.6) and by `get_docinfo.communications`.

---

## 18. DocShare and Like (adjacent behaviours used above)

DocShare (`[v15 frappe/core/doctype/docshare/docshare.json]`): `autoname=hash`, `in_create=1`, `read_only=1`, `track_changes=1`; fields `user` (Link User), `share_doctype` (Link DocType, reqd), `share_name` (Dynamic Link, reqd), `read`, `write`, `share`, `everyone`, `submit` (Checks, default 0), `notify_by_email` (Check, default 1); permissions System Manager only. API (`[v15 frappe/share.py]`): `add(doctype, name, user=None, read=1, write=0, submit=0, share=0, everyone=0, notify=0, **kwargs)` (whitelisted, line 21), `set_permission(...)` (94), `get_users(doctype, name)` (144), `_get_users(doc)` (150). `assign_to.add` uses `frappe.share.add(doctype, name, assign_to)` to grant read when the assignee lacks access (§2.5). Sharing can be disabled globally by System Settings `disable_document_sharing` (`[v15 permissions.py:111]`).
Like (`[v15 frappe/desk/like.py:16]`): `toggle_like(doctype: str, name: str, add: str | bool = False)` maintains `_liked_by` (JSON list) with `update_modified=False`.

---

## 19. Consolidated v15 → v16 → develop differences that matter to an API client

| Area | version-15 (15.123.1) | version-16 (16.52.0) | develop (17.0.0-dev) |
|---|---|---|---|
| Default list sort | most of these doctypes `sort_field=modified` | `sort_field=creation` (ToDo, Comment, Version, Event, Note, Tag, Tag Link, Notification Log, User Permission, Custom DocPerm, DocPerm, Property Setter, Has Role, Role, User, Kanban Board/Column, Document Follow, Activity Log, Communication) — pass an explicit `order_by` | same as v16 |
| `_user_tags` format | leading comma `",a,b"` | `"a,b"` | same as v16 |
| Energy Points | present (Social module) | **removed** | removed |
| Notification Log `get_notification_logs` | `limit=20`, `modified desc` | `creation desc`, HTTP-cached 60 s | adds `read` filter, explicit `for_user` filter |
| Notification Log emails | `Energy Point` header/skip logic | removed | same |
| `upload_file` | `is_private` omitted → public; base64 `uploadfile` deprecated | chunked uploads; `uploadfile` removed; POST only | `is_private` defaults to 1; PDF optimisation; `after_file_upload` hooks |
| File `has_permission` | `ptype=="create"` → role check | shortcut removed | `ignore_file_permissions` hook |
| Comment | chain-aware `has_permission` | same | `relink_comment_cache` helper |
| Version diff | formatted values | Link fields with `show_title_field_in_link` store **titles** | "Ignore Versioning" fields excluded |
| Event | Daily/Weekly/Monthly/Yearly; query = public/owner/participant | + Quarterly, Half Yearly; query also includes DocShare-shared | `get_events` SQL also includes participant-by-email |
| Document Follow API | `follow_document(doctype, doc_name, user)` / `unfollow_document(doctype, doc_name, user)` | `follow_document(doctype, doc_name)` / `unfollow_document(doctype, doc_name)` (session user only), return bool | same + type hints |
| Kanban Board | classic board | Kanban v2 fields + `get_kanban_board_data`, `get_kanban_group_values`, `get_kanban_column_page`; `private` editable; standard boards | same |
| User Permission | `get_user_permissions` forces session user when called as RPC | `get_current_user_permissions`, `get_user_permission_list`; `for_value` no longer ignores user perms | `allow` indexed |
| Role | SM only | + Desk User `select`; many HTML tabs | same |
| User | — | new fields (`role_profiles`, `code_editor_type`, …), hidden password fields | `banner_image` removed; `bulk_actions` at permlevel 1 |
| Custom DocPerm / DocPerm | — | `mask` Check | `is_app_disabled` (Custom DocPerm, Property Setter) |
| Activity Log | SQL table | same | virtual, SQLite log DB |
| Communication | `comment_type`, feedback fields | removed; `communication_type` reduced | same |
| `add_multiple`/`remove_multiple`/`add_tags` | open to any user with doc write | same | require `User.bulk_actions` |
| Document class | — | — | `_DOCTYPE_NAME` attribute on controllers (no API effect) |

---

## 20. Quick answers to the task's explicit questions

| Question | Answer (source) |
|---|---|
| ToDo `_assign` recomputation: which statuses count | Only ToDos with `status NOT IN ('Cancelled','Closed')` and `allocated_to` set → i.e. **Open**; JSON list, newest-first after `reverse()`; `""` when none; `update_modified=False` (`[v15 todo.py:87–120]`). |
| ToDo notification on assign | `assign_to.notify_assignment` → Notification Log `type="Assignment"` via `enqueue_create_notification`; none when self-assigned or assignee disabled (`[v15 assign_to.py:269–308]`). |
| ToDo `date` | "Due Date", Date, default Today / `nowdate()` in `assign_to.add`; no server-side overdue logic (`[v15 todo.json]`, `[v15 assign_to.py:94]`). |
| ToDo priority / status options | `High/Medium/Low` (default Medium); `Open/Closed/Cancelled` (default Open) (`[v15 todo.json]`). |
| Comment mentions detection | HTML elements with `class="mention"`, user id in `data-id`; `data-is-group="true"` → User Group members (`[v15 frappe/desk/notifications.py:432–447]`). |
| Who can read comments | Role perms: System Manager/Website Manager only; the `has_permission` hook additionally requires read on the referenced document (chain-aware); query condition limits to readable doctypes; ordinary users read comments via `getdoc` docinfo (`[v15 comment.json]`, `[v15 comment.py:125–169]`, `[v15 load.py]`). |
| Comment content format | HTML (`HTML Editor`, `ignore_xss_filter=1` but always sanitised in `validate`) (`[v15 comment.json]`, `[v15 comment.py:72]`). |
| Version `data` shape | `{"changed": [[field, old, new]], "added": [[table_field, row]], "removed": [[table_field, row]], "row_changed": [[table_field, row_index, row_name, [[child_field, old, new]]]], "data_import", "updater_reference", ("impersonated_by", "audit_user")}`; values are formatted strings except Text Editor/Markdown/Code/HTML Editor (`[v15 version.py:102–201]`). |
| When Versions are written | `Document.save_version()` on every insert/save when `meta.track_changes` (and not ignored); never for raw `frappe.db.set_value` (`[v15 document.py:1311]`). |
| Version readers | System Manager (read/report/export), Administrator (read/delete) (`[v15 version.json]`). |
| Event private vs public | Query: `event_type='Public' OR owner=user OR participant email=user` (v16: or DocShare); `has_permission`: public/owner → all; participant → read only (`[v15 event.py:283–304]`). |
| Tag storage | `_user_tags` comma-separated; v15 with leading comma, v16 without; Tag Link rows mirror it (`[v15 tag.py:105–116]`, `[v16 tag.py:113]`). |
| File upload fields | `file`, `is_private`, `doctype`, `docname`, `fieldname`, `file_url`, `folder`, `method`, `file_name`, `optimize`, `max_width`, `max_height`, `library_file_name` (`[v15 handler.py:196–215]`). |
| Notification Log whitelisted methods | `get_notification_logs(limit=20)`, `mark_all_as_read()`, `mark_as_read(docname)`, `trigger_indicator_hide()`; no `trigger_notifications` (`[v15 notification_log.py:249–293]`). |
| User Permission whitelisted methods | `get_user_permissions(user=None)`, `get_applicable_for_doctype_list(...)`, `check_applicable_doc_perm(user, doctype, docname)`, `clear_user_permissions(user, for_doctype)`, `add_user_permissions(data)`; `remove_applicable(perm_applied_docs, user, doctype, docname)` is **not** whitelisted (`[v15 user_permission.py]`). |
| Property Setter for `track_changes` | `doctype_or_field="DocType"`, `doc_type=<DocType>`, `property="track_changes"`, `property_type="Check"`, `value="1"`, `field_name` empty, name `<DocType>-main-track_changes` (`[v15 property_setter.py:34]`, `[v15 customize_form.py:310–315, 535–558, 738]`). |
| Kanban whitelisted methods | `get_kanban_boards`, `add_column`, `archive_restore_column`, `update_order`, `update_order_for_single_card`, `add_card`, `quick_kanban_board`, `update_column_order`, `set_indicator`, `save_settings` (no `save_filters`) (`[v15 kanban_board.py]`). |
| Document Follow signatures | v15: `follow_document(doctype, doc_name, user)`, `unfollow_document(doctype, doc_name, user)`, `update_follow(doctype, doc_name, following)`; v16: `user` argument removed; `get_follow_users` does not exist (`[v15/v16 frappe/desk/form/document_follow.py]`). |

---

## 21. Unverified / caveats

1. **Installed release vs. branch HEAD.** The site's actual Frappe version was not checked. The `version-15` branch HEAD (15.123.1) contains recent backports: `Notification Type` doctype with `Notification Log.type` as a Link, `title`/`description`/`source_*`/`app` fields on Notification Log, chain-aware Comment `has_permission`, `Event Notifications`, File `validate_private_file_access`, Kanban `update_order` read-only board check. An older 15.x install may still have `Notification Log.type` as a Select (values `Mention/Energy Point/Assignment/Share/Alert`) and lack those fields/behaviours. Verify with `GET /api/method/frappe.utils.change_log.get_versions` or `getdoctype` on the live site.
2. `meta.get_permitted_fieldnames(permission_type="select")` (`frappe/model/meta.py`) was not read; the exact field list a select-only user (Desk User on `User`) receives from list queries is therefore not confirmed.
3. The whitelisted wrappers of the Role Permission Manager page (`frappe/core/page/permission_manager/permission_manager.py`: add/update/remove/reset) and `frappe.permissions.add_permission` behaviour were not fetched; only the gotcha that Custom DocPerm rows replace all DocPerm rows for a doctype was verified.
4. `download_file`/private-file serving permission checks (`frappe/core/doctype/file/utils.py`, `frappe/utils/response.py`) were not read beyond the `download_file` entry point.
5. `frappe/model/db_query.py` user-permission and `if_owner` SQL conditions were not read in full (only the File-side re-implementation and `_set_permission_map`).
6. `User.autoname`/naming by email and `User.validate` were not read (only the schema fields and permission hooks).
7. Scheduler registration of `send_event_digest`, Document Follow digests and Notification Log cleanup in `hooks.py` was not verified (only the Energy Point scheduler lines were seen in the grep).
8. `_user_tags` column length (standard `Data` varchar length) was not verified in this run.
9. ERPNext-side doctypes (Project, Task, Timesheet, Task Depends On, Project User, Project Update…) are out of this topic's scope and were not fetched here.
