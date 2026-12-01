# Frappe v16 desk API playbook (Manna Projects)

Source of truth: `github.com/frappe/frappe`, branch **version-16**, raw files fetched 2026-10-19
(live site runs Frappe 16.31 — see `docs/LIVE_SITE_FACTS.md`; nothing below was run against the site).
Citations are `path@version-16` (+ line numbers of the fetched file). Everything not read from a fetched
file is listed under **Unverified** at the end.

## 0. Transport conventions that every call below relies on

| Rule | Source |
|---|---|
| `POST /api/method/<dotted.path>` with a JSON body (`Content-Type: application/json`) + session cookie; GET also works unless the method is declared `methods=[...]` (then only those verbs). Response envelope: `{"message": ...}` plus optional top-level `docs`, `docinfo`, `_server_messages`, `_link_titles`; errors: `{"exc_type", "exception", "_server_messages"}`. | `frappe/__init__.py@version-16` L439-492 (`whitelist(allow_guest, xss_safe, methods)`) |
| `frappe.call(fn, **form_dict)` drops keys that are not parameters of the method (`get_newargs`), unless the method has `**kwargs`. Unknown keys are silently ignored; methods that take no params read `frappe.local.form_dict` directly. | `frappe/__init__.py@version-16` L1143-1193; `frappe/handler.py@version-16` L66-87 |
| **Argument types are enforced with pydantic (lax mode)**: a param annotated `str` rejects a JSON object (417 `FrappeTypeError`), `int` accepts `"5"`, `bool` accepts 0/1/true, JSON `null` is accepted only when the parameter's default is `None` (the default's type is added to the allowed union). Params typed `str | int` accept either. | `frappe/utils/typing_validations.py@version-16` L22, L91-170 |
| `frappe.get_lazy_doc(dt, dn, check_permission=True)` checks **read**; `check_permission="write"` checks write. `Document.check_permission()` defaults to **read**. | `frappe/model/document.py@version-16` L166-192, L398-401 |
| `frappe.only_for("System Manager")` raises `PermissionError` unless Administrator or the role is held. | `frappe/__init__.py@version-16` L551-571 |
| `@http_cache(max_age=N)` on a method means a GET response carries cache headers (browser may serve it for N s): `search_link` (60 s), `get_notification_logs` (60 s), `event.get_events` (300 s), `get_notification_types` (300 s). Use POST for these when freshness matters. | `frappe/desk/search.py@version-16` L37-38; `frappe/desk/doctype/notification_log/notification_log.py@version-16` L253-254; `frappe/desk/doctype/event/event.py@version-16` L342-343 |
| Role vocabulary: `AUTOMATIC_ROLES = ("Guest", "All", "Desk User", "Administrator")` — these are excluded from several "does the user hold a real role" checks (ToDo, Permission Manager role list, `get_all_roles`). | `frappe/permissions.py@version-16` L33-40 |
| Current user's roles: **`frappe.core.doctype.user.user.get_current_user_roles`** (whitelisted, returns `["Projects User", ...]`). `GET /api/resource/User/<me>` works for members only through the self-DocShare and **strips permlevel-1 fields (`roles`, `user_type`)** for non-System-Managers. | `frappe/core/doctype/user/user.py@version-16` L953-960, L452-458; `frappe/client.py@version-16` L95-117; `frappe/model/document.py@version-16` L959-988; `frappe/core/doctype/user/user.json@version-16` (roles permlevel 1; perms: System Manager rwcd, Desk User `select` only) |
| Avatars/full names for arbitrary users without User read permission: `frappe.desk.form.load.get_user_info_for_viewers(users=[...])` returns `{user: {fullname, image, name, email, time_zone}}` (uses `frappe.get_all`, no permission check). | `frappe/desk/form/load.py@version-16` L544-550; `frappe/utils/__init__.py@version-16` L1087-1110 |

---

## 1. Assignments — `frappe/desk/form/assign_to.py@version-16`

Whitelisted: `add`, `add_multiple`, `remove`, `remove_multiple`, `close`. **Not** whitelisted (plain functions): `get`, `set_status`, `clear`, `close_all_assignments` (L26, L159, L212, L244).

### `add(args)` (L43-144)
| Aspect | Fact |
|---|---|
| Signature | `add(args: dict[str, Any] | None = None)`; if `args` is omitted the method reads `frappe.local.form_dict`, so both `{"args": {...}}` and flat top-level keys work (L58-60). |
| Keys read | `assign_to` (JSON list or list — `frappe.parse_json`, L65), `doctype`, `name`, `description` (HTML; empty → `"Assignment for {doctype} {name}"`, L80-83), `priority` (default `"Medium"`; ToDo Select `High/Medium/Low`), `date` (default today), `assigned_by` (default session user — overridable, L95), `assignment_rule`. **`re_assign`, `bulk_assign`, `notify` are not read in v16** (silently ignored). |
| Permission | Per assignee: `frappe.get_doc(doctype, name).check_permission()` → **read** on the document (L72-73). |
| Duplicate | Existing ToDo with `status == "Open"` for the same (doctype, name, allocated_to) → skipped, `msgprint` "Already in the following Users ToDo list" as an alert (HTTP 200, text in `_server_messages`, L66-76, L140-142). Closed/Cancelled ToDos do not block; a new ToDo is created. |
| ToDo created | `{allocated_to, reference_type, reference_name: str(name), description, priority, status: "Open", date, assigned_by, assignment_rule}` with `insert(ignore_permissions=True)` (L85-98). |
| `_assign` | Not touched here; `ToDo.on_update → update_in_reference` rewrites `<doctype>._assign` as a JSON list of `allocated_to` for ToDos whose status is **not in (Cancelled, Closed)** and `allocated_to` is set, reversed, `""` when none, `update_modified=False` (`frappe/desk/doctype/todo/todo.py@version-16` L88-121). The Task's `modified` does not change. |
| Access for assignee | If the assignee cannot read the doc: auto `frappe.share.add(doctype, name, assign_to)` (read share) and msgprint "Shared with the following Users with Read access"; if System Settings `disable_document_sharing` → throws "Missing Permission" (L106-118). |
| Follow | If `User.follow_assigned_documents` → follow (L120-122). |
| Comment | `ToDo.validate` adds a Comment of type `Assigned` "{assigner} assigned {assignee}: {description}" (or "self assigned") on the reference doc (`todo.py` L40-66, L78-82). |
| Notification | Notification Log `type: "Assignment"`, subject "{user} assigned a new task {doctype} {title} to you", `email_content` = description; skipped when self-assigned or assignee disabled (L269-308). |
| Return | `get(args)` → `[{"owner": "<user>", "name": "<ToDo name>"}]` of open ToDos, **max 5** (L26-40). |

```http
POST /api/method/frappe.desk.form.assign_to.add
{"doctype":"Task","name":"TASK-2026-00012","assign_to":["it@mannarubber.com","mail@mannarubber.com"],
 "description":"<p>Please review the spec</p>","date":"2026-10-24","priority":"High"}
→ {"message":[{"owner":"it@mannarubber.com","name":"0f3a9c7e21"},{"owner":"mail@mannarubber.com","name":"6b1d..."}]}
```

### Other methods
| Method | Behaviour | Source |
|---|---|---|
| `remove(doctype: str, name: str|int, assign_to: str)` | `set_status(status="Cancelled")`: read permission on doc; picks the ToDo for that user with `status != "Cancelled"` (a Closed one gets Cancelled too), saves it (→ `_assign` recomputed, Comment `Assignment Completed` "Assignment of X removed by Y" / "X removed their assignment."), notification "Your assignment on {doctype} {title} has been removed by {user}"; returns remaining open assignments. | L181-241, `todo.py` L54-66 |
| `close(doctype, name, assign_to)` | Only when `assign_to == session user` ("Only the assignee can complete this to-do."), sets `Closed`. | L204-209 |
| `remove_multiple(doctype, names)` | `names` must be a **JSON string** list. | L190-201 |
| `add_multiple(args)` | `args["name"]` must be a JSON string list; returns null. | L147-156 |

Gotchas: assignment needs only *read* on the Task; one failed assignee (e.g. sharing disabled) rolls back the whole request; `date` is never null for ToDos we create (ERPNext-created ones on the live site have `assigned_by` null — ours will not).

---

## 2. Form load — `frappe/desk/form/load.py@version-16`

| Method | Permission | Returns | Side effects |
|---|---|---|---|
| `getdoc(doctype: str, name: str|int)` (L23-59) | `doc.check_permission("read")`; a missing doc → `check_doctype_permission` then **`message: []` with HTTP 200** (L34-39) | top-level **`docs: [doc]`** (with `__onload`, field-level read perms applied) and **`docinfo`** (below); `_link_titles` | `run_onload`, `add_viewed` (View Log only if `track_views`), **`add_seen`** (Task `track_seen=1` → `_seen` JSON gets the user, `update_modified=False`) |
| `get_docinfo(doc=None, doctype=None, name=None)` (L93-138) | read (`get_lazy_doc(..., check_permission=True)`) | top-level `docinfo` only (`message` null) | none |
| `getdoctype(doctype: str, with_parent: int|bool=False)` (L62-79) | **no permission check in the function** | top-level `docs: [meta, child-table metas…]`, `user_settings` (JSON string), optional `parent_dt` | none |
| `get_communications(doctype, name, start=0, limit=20)` | read | Communication rows | |
| `get_filtered_attachments(dt, dn, filters)` | read | File rows | |
| `get_user_info_for_viewers(users)` | none | `{user: info}` | |

`getdoctype` has **no `cached_timestamp` parameter in v16**. Meta dict = DocType + `fields[]` (DocField dicts incl. `options` — newline-separated for Select, target doctype for Link), **`permissions[]` = Custom DocPerm rows (each has `doctype: "Custom DocPerm"`) when any exist for the doctype, otherwise DocPerm rows** (`frappe/model/meta.py@version-16` L640-653), Property Setters already applied (`meta.py` L428-468, DocType-level ones via `self.set(property, cast(property_type, value))`), plus `__js`, `__css`, `__list_js`, `__print_formats`, `__workflow_docs`, `__dashboard`, `__kanban_column_fields`, `__custom_js`, … and `masked_fields` (`frappe/desk/form/meta.py@version-16` L14-30, L71-81).

### `docinfo` keys (L112-134, `add_comments` L141-175)
| Key | Item shape | Notes |
|---|---|---|
| `doctype`, `name` | strings | |
| `comments` | `{name, creation, content, owner, comment_type:"Comment", published}` | **`content` is passed through `frappe.utils.markdown`** (HTML); all rows, default Comment order (`creation desc`); only types the user may read (per-type `has_permission` probe) |
| `assignment_logs` | same shape, `comment_type ∈ {Assigned, Assignment Completed}` | |
| `attachment_logs` | `Attachment` / `Attachment Removed` | |
| `info_logs` | `Info` / `Edit` / `Label` | |
| `like_logs` | `Like` | |
| `workflow_logs` | `Workflow` | |
| `shared` | **DocShare rows** `{name, user, read, write, share, submit, everyone, notify_by_email, owner, creation, …}` | `add_comments` first fills Shared/Unshared comments, then `docinfo.update` **overwrites `shared` with `frappe.share._get_users(doc)`** (L116-126); `[]` if the caller cannot read |
| `attachments` | `{name, file_name, file_url, file_type, file_size, is_private, attached_to_field, folder}` | all attachments (no permission filter) |
| `communications` | up to **21** Communication rows (name, communication_type, medium, date, content, sender, cc, bcc, subject, delivery_status, `_liked_by`, reference_*, read_by_recipient, recipients, `attachments` JSON string) excluding "Automated Message" | L104-110, L295-307 |
| `automated_messages` | Communication rows of type Automated Message | |
| `versions` | `{name, owner, creation, data}` | **limit 10**, `creation desc`; `[]` when `meta.track_changes` is off (L243-252) |
| `assignments` | `{name, owner (=allocated_to), description, status}` | ToDos not Cancelled/Closed, `allocated_to` set (L400-410) |
| `permissions` | `get_doc_permissions(doc)` → `{read, write, create, delete, submit, cancel, amend, print, email, report, import, export, share, select, if_owner:{}, has_if_owner_enabled}` | `frappe/permissions.py@version-16` L229-283 |
| `views` | `{name, creation, owner}` | only if `track_views` else `[]` |
| `additional_timeline_content` | list from `additional_timeline_content` hooks | |
| `milestones` | `{name, creation, owner, track_field, value}` | all (limit 0) |
| `is_document_followed` | Document Follow name or `None` | |
| `tags` | `"tag1,tag2"` string | `""` when the doctype has no Tag Link rows at all (L434-447) |
| `document_email` | `"inbox+Task=TASK-…@domain"` or `null` | |
| `user_info` | `{user: {fullname, image, name, email, time_zone}}` | owner, modified_by, commenters, assignees, sharers, viewers, version owners, senders |

```http
GET /api/method/frappe.desk.form.load.getdoc?doctype=Task&name=TASK-2026-00012
→ {"docs":[{...task, "__onload":{...}}], "docinfo":{...}, "_link_titles":{...}}
```

---

## 3. Form utils — `frappe/desk/form/utils.py@version-16`

| Method | Permission | Returns | Notes |
|---|---|---|---|
| `add_comment(reference_doctype, reference_name, content, comment_email, comment_by)` — `methods=["POST","PUT"]` (L26-49) | **read** on the reference doc (`get_lazy_doc(check_permission=True)`) | the **Comment doc as dict** (raw sanitized HTML `content`, `name`, `owner`, `creation`, `comment_type`, …) | `comment_email` and `comment_by` are required strings but **ignored** — server uses session user + `get_fullname()` (L39-40). Data-URI images in `content` are extracted into private File docs attached to the reference doc (L41, `frappe/core/doctype/file/utils.py@version-16` L237-282). Follows the doc if `User.follow_commented_documents`. |
| `update_comment(name: str|int, content: str)` (L52-67) | caller must be the **comment owner or Administrator** (`PermissionError` "Comment can only be edited by the owner"), plus read on the reference doc | `null` | saved with `ignore_permissions`; Comment `track_changes=1` → a Version row per edit |
| `update_comment_publicity(name, publish: bool)` | owner or System Manager | null | |
| `remove_attach()` — `methods=["DELETE","POST"]` (L19-23) | `frappe.delete_doc("File", fid)` → File **delete** right: role (All has create/read/write/delete on File) + hook: owner, or write on the attached doc (`frappe/core/doctype/file/file.py@version-16` L1020-1057; `file.json` perms) | null | reads only `fid` from `form_dict`; `dt`/`dn` are ignored. Deleting adds Comment `Attachment Removed` on the doc (`file.py` L261-268). |
| `get_next(doctype, value, prev, filters=None, sort_order="desc", sort_field="creation")` | list permission | next/prev name | |
| `get_pdf_link(...)` | **not whitelisted** in v16 (L150) | | build the URL yourself (section 14) |
| `add_attachment` | **does not exist** | | use `frappe.handler.upload_file` or `frappe.client.attach_file` (section 3b) |

```http
POST /api/method/frappe.desk.form.utils.add_comment
{"reference_doctype":"Task","reference_name":"TASK-2026-00012","content":"<div>Due moved to Friday <span class=\"mention\" data-id=\"it@mannarubber.com\">@Paul sunny</span></div>","comment_email":"x","comment_by":"x"}
→ {"message":{"name":"a3f...","comment_type":"Comment","content":"<div>…</div>","owner":"melvinmathew@mannarubber.com", ...}}
```

### 3b. Attachments
| Method | Facts | Source |
|---|---|---|
| `frappe.handler.upload_file` (`POST` multipart, `allow_guest`) | form fields: `file` (binary), `doctype`, `docname`, `fieldname` (optional), `is_private` (1/0), `folder` (default Home), `file_name`, `file_url` (instead of binary), `optimize`, `max_width`/`max_height`, chunking (`chunk_index`, `total_chunk_count`, `chunk_byte_offset`, `total_file_size`), `library_file_name`. Non-guests: **`check_write_permission(doctype, docname)` → write on the Task** (L175-176, L240-254). Users without desk access are limited to `ALLOWED_MIMETYPES` (L29-44). Returns the File doc (`message`: `{name, file_url, file_name, is_private, …}`). `File.after_insert` adds Comment `Attachment` (`file.py` L149-151, L923-931); `max_attachments` on the doctype enforced (`file.py` L415-441). | `frappe/handler.py@version-16` L129-237 |
| `frappe.client.attach_file(filename, filedata, doctype, docname, folder, decode_base64, is_private, docfield)` | JSON alternative: `filedata` = base64 string with `decode_base64: 1`; requires read on doc (lazy doc) then `File.save()` → File create hook → **write on the doc**; returns File doc. | `frappe/client.py@version-16` L369-413 |
| Reading private files | `GET /private/files/<name>` with the session cookie (File `has_permission`: owner, share, or read on the attached doc). | `file.py` L1020-1057 |

---

## 4. Comment doctype & @mentions — `frappe/core/doctype/comment/comment.py@version-16`, `frappe/desk/notifications.py@version-16`

| Fact | Source |
|---|---|
| `comment_type` Select: `Comment, Like, Info, Label, Workflow, Created, Submitted, Cancelled, Updated, Deleted, Assigned, Assignment Completed, Attachment, Attachment Removed, Shared, Unshared, Bot, Relinked, Edit` (default Comment). Fields: `comment_email`, `comment_by`, `subject`, `published`, `seen`, `reference_doctype`, `reference_name` (Dynamic Link), `reference_owner`, `content` (HTML Editor), `ip_address`. `track_changes=1`. | `comment.json@version-16` |
| **Role permissions: only System Manager and Website Manager (rwcd).** Hooks can only deny, so a plain member gets `PermissionError` from `frappe.client.get_list("Comment")` / `insert` / `delete`. Members read comments **only via `getdoc`/`get_docinfo`** (which use `frappe.get_all` = no role check, then the per-type hook). | `comment.json` perms; `frappe/permissions.py@version-16` L81-228, L483-501; `comment.py` L172-210 |
| `has_permission` hook: for `ptype == "read"` a comment is readable iff the referenced document is readable (following Comment→Comment chains, max depth 10); any other ptype → `True` (role check still applies). `get_permission_query_conditions`: `reference_doctype IN (doctypes the user can read)` (per-document access is *not* enforced in list queries). | `comment.py` L119-169 |
| `validate`: `comment_email` defaults to session user; `content` is `sanitize_html(always_sanitize=True, disallowed_tags=["form","input","button"])`. `after_insert`: `notify_mentions(...)` then realtime `docinfo_update`. `on_update`: parent `_comments` JSON updated to `[{"name": …}]` (last 100, `update_modified=False`). | L59-83, L213-231, L257-283 |
| **Mention markup**: any element with **`class="mention"`** whose **`data-id`** is the User name (email). `<span class="mention" data-id="it@mannarubber.com">@Paul sunny</span>`. `data-is-group="true"` + `data-id="<User Group>"` expands to its members. `data-label`/visible text are cosmetic. | `desk/notifications.py` L482-497 |
| Recipients must be `enabled=1`, `user_type="System User"`, **`allowed_in_mentions=1`** (User field, default 1). Notification Log: `type "Mention"`, subject "{sender} mentioned you in a comment in {doctype} {title}", `email_content` = full comment HTML, `source_doctype "Comment"`, `source_name` = comment name, `from_user` = session user. Self-mentions are dropped (`for_user == from_user`). Email per Notification Settings allow-list. | `desk/notifications.py` L440-479; `notification_log.py` L165-177 |
| **Delete**: desk calls `frappe.client.delete("Comment", name)` and shows the button only when `frappe.model.can_delete("Comment")` (role delete) and (owner or System Manager). `delete_doc` → `check_permission("delete")`. ⇒ members cannot delete their own comments; System Managers can delete any. | `frappe/public/js/frappe/form/footer/form_timeline.js@version-16` L623-636, L746-757; `frappe/model/delete_doc.py@version-16` L291-297 |
| **Edit**: `update_comment` → owner/Administrator only (section 3). | |

---

## 5. Save / cancel — `frappe/desk/form/save.py@version-16`, `frappe/client.py@version-16`

| Method | Facts |
|---|---|
| `savedocs(doc: str, action: str)` — `methods=["POST","PUT"]` (L15-51) | **`doc` must be a JSON *string*** (`json.loads(doc)`; pydantic rejects an object → 417). `action ∈ {Save, Submit, Update, Cancel}` sets `docstatus` (0/1/1/2). `doc.save()` (or `submit()`), full validation, write/create permission, `modified` conflict check. Response: `message` null; top-level **`docs: [saved doc + __onload]`**, `docinfo`, `_server_messages: ["Saved"]`. New docs: `__islocal: 1` and `name: "new-task-…"` (temporary names are relinked for attachments). |
| `cancel(doctype, name, workflow_state_fieldname=None, workflow_state=None)` | `doc.cancel()`; `docs` in response. |
| `discard(doctype, name)` | `doc.discard()`. |
| `frappe.client.save(doc: str|dict)` (client.py L245-258) | accepts dict **or** string; returns the saved doc in `message`. Same validation. Simpler for the SPA. |
| `frappe.client.set_value(doctype, name, fieldname: str|dict, value=None)` (L183-219) | loads the doc, `doc.update(values)`, `doc.save()`; returns the doc. **Passing a child-table array replaces the table**: `BaseDocument.set/update` reset the list and append rows, and `update_child_table` deletes rows whose names are not in the submitted list (`frappe/model/base_document.py@version-16` L280-302, L348-361, L420-427; `frappe/model/document.py@version-16` L658-692). Standard fields (`name`, `owner`, `parent`…) are refused. |

Document JSON format (any of the three): top-level fields + child tables as arrays of row dicts. Existing rows carry `doctype`, `name`, `parent`, `parentfield`, `parenttype`, `idx`; new rows need only `doctype` (optional) and the data fields (`idx` auto-assigned). Rows omitted are deleted.

```http
POST /api/method/frappe.client.set_value
{"doctype":"Task","name":"TASK-2026-00012",
 "fieldname":{"depends_on":[{"name":"3f2a1b","doctype":"Task Depends On","task":"TASK-2026-00003"},
                            {"doctype":"Task Depends On","task":"TASK-2026-00009"}]}}
→ {"message":{...full Task...}}
```
(Note `fieldname` is the dict; `value` is omitted. ERPNext's `Task.validate` still runs — circular-dependency and group checks apply.)

---

## 6. Tags — `frappe/desk/doctype/tag/tag.py@version-16`

| Method | Permission | Returns / effect |
|---|---|---|
| `add_tag(tag: str, dt: str, dn: str, color: str|None=None)` (L35-40) | **write** on the doc (`update_tags` → `doc.check_permission("write")`, L152) | returns `tag`. Creates the `Tag` master if missing (ignore perms), rewrites `_user_tags` = `"tag1,tag2"` (comma-joined, no leading comma, `update_modified=False`, L106-116), inserts a `Tag Link` row `{document_type, document_name, title, tag}` (L162-171). `color` is ignored. Duplicate tag → no-op. |
| `remove_tag(tag, dt, dn)` (L53-56) | write | null; case-insensitive removal; Tag Link row deleted |
| `add_tags(tags, dt, docs)` | write per doc | bulk |
| `get_tags(doctype, txt)` (L66-71) | read on Tag (role **All** has read) | sorted list of Tag names containing `txt` (`doctype` unused) |
| `get_tagged_docs(doctype, tag)` (L59-63) | read on doctype | `[[name], …]` where `_user_tags LIKE tag` — **no wildcards added**: pass `"%urgent%"` |
| `get_documents_for_tag("#tag")` | Tag Link list perms (readable doctypes) | `[{doctype, name, content}]` |
| `get_tags_list_for_awesomebar()` | | all Tag names |

Doctypes: `Tag` (autoname Prompt → name is the tag text, `description`; perms All rwc, SM rwcd). `Tag Link` (`document_type`, `document_name`, `tag`, `title`; perms All rwc; `get_permission_query_conditions` limits to readable doctypes) (`tag.json`, `tag_link.json`, `tag_link.py@version-16` L35-45). Filtering: `frappe.client.get_list("Task", filters=[["Task","_user_tags","like","%urgent%"]])`. Tag storage column `_user_tags` is a standard optional column (`frappe/model/__init__.py@version-16` L98).

```http
POST /api/method/frappe.desk.doctype.tag.tag.add_tag   {"tag":"urgent","dt":"Task","dn":"TASK-2026-00012"}  → {"message":"urgent"}
```

---

## 7. Link search — `frappe/desk/search.py@version-16`

`search_link(doctype: str, txt: str, query=None, filters: str|dict|list|None=None, page_length: int=10, searchfield=None, reference_doctype=None, ignore_user_permissions=False, *, link_fieldname=None) -> [{value, description, label?}]` (L37-62, `build_for_autosuggest` L395-421). `@http_cache(max_age=60)`.

| Fact | Source |
|---|---|
| Permission: `frappe.get_list(doctype)` → needs **`select` or `read`** on the doctype (`frappe/model/db_query.py@version-16` L619-639; `frappe/__init__.py` L591-600). With select-only, returned columns are limited to the doctype's search fields (`frappe/model/meta.py@version-16` L705-709). User grants **Desk User `select`** → every desk user can search Users; results carry `name` + `full_name` only. | `user.json` perms |
| `doctype=User` uses the standard query `frappe.core.doctype.user.user.user_query` (hooks `standard_queries`): filters `enabled=1`, `docstatus<2`; **`user_type != "Website User"` is added only when a non-empty `filters` dict is passed**; search on `name` + first/middle/last name; fields `name, full_name`; order `name asc`; `page_len`. Extra keys in `filters` are added as list filters (e.g. `{"user_type":"System User"}`); `ignore_user_type` special key. | `frappe/hooks.py@version-16` L179; `user.py` L1234-1263 |
| `page_length <= 0` → 25,000 (effectively "all"). `txt` is stripped; `""` returns the first page without relevance sort. | L19, L110-112, L249 |
| `search_widget(...)` returns raw lists (`as_dict=False` default) — use `search_link`. `filters` may be a dict, list-of-lists, or JSON string. | L77-297 |

```http
POST /api/method/frappe.desk.search.search_link
{"doctype":"User","txt":"","page_length":200,"filters":{"user_type":"System User"}}
→ {"message":[{"value":"it@mannarubber.com","description":"Paul sunny","label":"Paul sunny"}, ...]}
```
(`label` is present when `show_title_field_in_link` is set on the doctype; for User expect `value` + `description`.)

---

## 8. Notifications — `frappe/desk/doctype/notification_log/notification_log.py@version-16`, `notification_settings.py@version-16`

| Method | Facts |
|---|---|
| `get_notification_logs(limit: int = 20)` (L253-267) | `frappe.db.get_list("Notification Log", fields=["*"], limit, order_by="creation desc")` with the permission query **`for_user = session user`** → `{"notification_logs": [...], "user_info": {from_user: {...}}}`. `@http_cache(60 s)` → call with POST. |
| `mark_as_read(docname: str)` (L281-292) | sets `read=1` only where `name=docname AND for_user=session user AND read=0`; returns null. |
| `mark_all_as_read()` (L270-278) | all unread of the session user. |
| `trigger_indicator_hide()` | realtime only. |
| Unread count | no dedicated method: `frappe.client.get_count("Notification Log", {"read": 0})` (permission query applies). |
| `notification_settings.set_seen_value(value: int, user: str)` | sets the caller's `Notification Settings.seen` (user arg ignored). |
| `notification_settings.get_subscribed_documents()`, `get_emailable_notification_types()`, `notification_type.get_notification_types()` | lists. |

Notification Log fields (`notification_log.json`): `type` (**Link → `Notification Type`** in v16; built-ins `Mention, Energy Point, Assignment, Share, Alert` seeded by `install_notification_types`), `title`, `description`, `subject`, `email_content`, `email_header`, `document_type`, `document_name`, `source_doctype`, `source_name`, `app`, `link`, `for_user`, `from_user`, `read` (0/1), `attached_file`. `title/subject` and `description/email_content` mirror each other on insert (L41-53). Perms: role **All: read/report/export/print/email/share only** (no create/write/delete); `has_permission`: `for_user == user` (L104-117).

Creation paths (all `enqueue_create_notification` → background job after commit, `ignore_permissions`; skipped when `for_user == from_user`, when the user is disabled, or when `Notification Settings.enabled = 0` — `is_notifications_enabled`, L132-197): assignment add/remove (section 1), @mention in a Comment (section 4), `frappe.share.add(..., notify=1)` (type `Share`, section 13), Notification rules (`Alert`). Energy Points: the type is still seeded, but the feature is gone (see LIVE_SITE_FACTS). Email per log: `is_email_notifications_enabled_for_type` → `enable_email_notifications` AND type present in the user's `email_notification_types` allow-list (new users are seeded with all types) (`notification_settings.py` L70-98). `Notification Settings` (name = user; perms All rwc; own doc only unless SM): `enabled`, `enable_email_notifications`, `email_notification_types` (Table MultiSelect), legacy checks `enable_email_mention/assignment/share`, `enable_email_event_reminders`, `enable_email_threads_on_assigned_document`, `seen`, `subscribed_documents`.

```http
POST /api/method/frappe.desk.doctype.notification_log.notification_log.get_notification_logs   {"limit": 50}
POST /api/method/frappe.desk.doctype.notification_log.notification_log.mark_as_read            {"docname": "8c2f…"}
```

---

## 9. Role Permission Manager — `frappe/core/page/permission_manager/permission_manager.py@version-16` + `frappe/permissions.py@version-16`

Every method starts with `frappe.only_for("System Manager")`.

| Method | Effect | Returns |
|---|---|---|
| `get_roles_and_doctypes()` (L29-76) | | `{doctypes:[{label,value}], roles:[…], doctype_ptype_map}` (custom roles / automatic roles hidden for non-Administrator) |
| `get_permissions(doctype=None, role=None)` (L79-112) | Custom DocPerm rows for the doctype if any exist, else DocPerm rows; each row gains `linked_doctypes`, `is_submittable`, `in_create`. **Non-Administrator callers do not see rows whose role has `is_custom=1`.** | list of perm dicts (`role, permlevel, if_owner, read, write, create, delete, submit, cancel, amend, report, export, import, share, print, email, select, mask, parent, name, …`) |
| `add(parent: str, role: str, permlevel: int)` (L115-118) | `add_permission`: `setup_custom_perms` then inserts a Custom DocPerm `{parent, parenttype:"DocType", parentfield:"permissions", role, permlevel, read:1}`; if a row with that role/permlevel/if_owner=0 exists → **msgprint alert, no error**; then `validate_permissions_for_doctype` | **null** (the wrapper discards the name) |
| `update(doctype, role, permlevel: int, ptype, value=None, if_owner=0)` (L121-158) | `update_permission_property` → `setup_custom_perms(doctype)` → finds the Custom DocPerm by **(parent, role, permlevel)** (`if_owner` is *not* in the lookup, `permissions.py` L682-684) → `update_custom_docperm(name, {ptype: value})` (save, `on_update` clears the doctype cache) → `validate_permissions_for_doctype`; `after_commit` clears cache again. Refuses `report=1` with `if_owner=1`; setting `if_owner=1` also zeroes `report`. | `"refresh"` if custom perms were created by this call, else null |
| `remove(doctype, role, permlevel, if_owner=0)` (L161-175) | deletes matching Custom DocPerm rows (`force`); throws if the doctype would be left with no rule | null |
| `reset(doctype)` (L178-182) | deletes **all** Custom DocPerm rows of the doctype → standard DocPerm rows apply again; clears caches | null |
| `get_users_with_role(role)`, `get_standard_permissions(doctype)` (from the JSON file) | | lists |

The rule (`permissions.py` L507-529 `get_valid_perms`, L695-701 `setup_custom_perms`, L742-748 `copy_perms`): the first edit on a doctype copies **every** DocPerm row into Custom DocPerm; from then on, for that doctype, *only* Custom DocPerm rows count (`if p["parent"] not in doctypes_with_custom_perms: custom_perms.append(p)`) and the meta's `permissions` list is replaced by them (`meta.py` L640-653). The live site already has 20 Custom DocPerm rows for Project/Task/Timesheet, so those doctypes are fully custom already.

Validation (`frappe/core/doctype/doctype/doctype.py@version-16` L1854-1960): each row needs at least one of select/read/write/create/submit/cancel; one row per (role, permlevel, if_owner); permlevel>0 needs a level-0 row for the same role (except All/Desk User); cancel⇒submit, submit/cancel/amend⇒write, import⇒create, submit only on submittable doctypes. Cache: `Custom DocPerm.on_update` → `frappe.clear_cache(doctype=parent)`; `validate_permissions_for_doctype` → `clear_permissions_cache` → `frappe.clear_cache(doctype)` + `clear_user_cache()` (L1833-1851). Role permissions are computed per request (`frappe.local.role_permissions`), so changes apply to the next request.

Direct alternative: `frappe.client.insert({"doctype":"Custom DocPerm","parent":"Task","parenttype":"DocType","parentfield":"permissions","role":"Projects Manager","permlevel":0,"read":1,...})` works for System Managers (`custom_docperm.json` perms) but skips `validate_permissions` — prefer the page methods.

```http
POST /api/method/frappe.core.page.permission_manager.permission_manager.add     {"parent":"Task","role":"Projects Manager","permlevel":0}
POST /api/method/frappe.core.page.permission_manager.permission_manager.update  {"doctype":"Task","role":"Projects Manager","permlevel":0,"ptype":"write","value":1}
POST /api/method/frappe.core.page.permission_manager.permission_manager.update  {"doctype":"Task","role":"Projects User","permlevel":0,"ptype":"delete","value":0}
```

---

## 10. User Permissions — `frappe/core/doctype/user_permission/user_permission.py@version-16`, `frappe/permissions.py@version-16`, `frappe/model/db_query.py@version-16`

| Method | Permission | Facts |
|---|---|---|
| `add_user_permissions(data: str|dict)` (L286-334) | System Manager | `data = {user, doctype (=allow), docname (=for_value), apply_to_all_doctypes: 1|0, applicable_doctypes: [...], is_default, hide_descendants}`; returns `1` when something was inserted, `0` otherwise; with `apply_to_all_doctypes=1` it also deletes `applicable_for` rows for the same value. |
| `clear_user_permissions(user, for_doctype)` (L230-245) | SM | deletes **all** User Permission rows of that user for `allow=for_doctype` (also ones we did not create) and `frappe.clear_cache()`; returns the count. |
| `check_applicable_doc_perm(user, doctype, docname)` (L198-227) | SM | list of applicable doctypes. |
| `get_user_permission_list(allow, txt=None, start=0, page_length=50)` (L248-283) | SM | rows with `name, user, for_value, applicable_for, apply_to_all_doctypes, full_name, user_image`. |
| `get_current_user_permissions()` (L89-92) | any user | own `{allow: [{doc, applicable_for, is_default, hide_descendants}]}` |
| **Not whitelisted in v16**: `remove_applicable`, module-level `get_user_permissions`, `frappe.permissions.add_user_permission(doctype, name, user, ignore_permissions=False, applicable_for=None, is_default=0, hide_descendants=0)`, `remove_user_permission(doctype, name, user, ignore_permissions=False)` (`permissions.py` L602-638). | | |
| Create/delete rows directly | SM (`user_permission.json` perms: System Manager only) | `frappe.client.insert({"doctype":"User Permission","user":u,"allow":"Project","for_value":"PROJ-0001","apply_to_all_doctypes":1})` (duplicate → `DuplicateEntryError`, L46-62); `frappe.client.delete("User Permission", name)`. `on_update/on_trash` drop the user's cached permissions immediately (L38-44). |

Fields: `user` (reqd), `allow` (DocType, reqd), `for_value` (Dynamic Link, reqd), `is_default`, `apply_to_all_doctypes` (default 1), `applicable_for` (DocType; only when `apply_to_all_doctypes=0`), `hide_descendants` (`user_permission.json`).

How a Project permission filters Task (`db_query.py` L1041-1171 `build_match_conditions`/`add_user_permissions`): for a user with any User Permission, every **Link field of Task whose `options` has permissions** (here `project`), plus Task itself (`name`) if a Task permission exists, gets a condition; the conditions are **AND**ed: `((ifnull(tabTask.project,'')='' or tabTask.project in ('PROJ-0001')))`. With System Settings **`apply_strict_user_permissions=1` the empty-value clause is dropped** → tasks without a project disappear (L1135-1141). Rows with `applicable_for` count only when `applicable_for == "Task"` (L1143-1157). Fields flagged `ignore_user_permissions` are skipped (L1128). Documents shared with the user are OR-ed back in (L1081-1101). Doc-level (`permissions.py` L353-482 `has_user_permission`): step 1 checks the doc's own doctype, step 2 every Link field of the doc **and of its child rows** (`get_all_children`); empty values pass unless strict; a tree doctype's `create` is allowed under an allowed ancestor unless `hide_descendants`; failure leaves only `if_owner` rights (or none). Effects elsewhere: Timesheet (`parent_project`) and Timesheet Detail rows (`project`) are filtered/checked the same way; ToDo, Comment, Version have no Project link → unaffected. Users are never restricted when they are Administrator. `is_default` only feeds default values; `hide_descendants` matters only for nested-set doctypes (Task is one; Project is not).

---

## 11. Per-user view settings — `frappe/model/utils/user_settings.py@version-16`, `frappe/desk/listview.py@version-16`

| Method | Facts |
|---|---|
| `save(doctype: str, user_settings: str)` (L77-81) | `user_settings` must be a **JSON string**; it is `json.loads`-ed and **merged with `dict.update` at the top level** into the cached settings (`update_user_settings`, L30-43): keys you send replace those keys wholesale, keys you omit are kept. Returns the parsed object you sent. Stored in Redis (`_user_settings` hash) and flushed to the `__UserSettings` table by the **`hourly_maintenance`** scheduler job `sync_user_settings` (`frappe/hooks.py@version-16` L276-278). No permission check and **no validation that `doctype` is a real DocType** (L13-27: cache key + SQL on `__UserSettings`). |
| `get(doctype: str)` (L84-86) | returns the JSON **string** (`"{}"` when empty). |
| `listview.set_list_settings(doctype, values)` / `get_list_settings(doctype)` | **global** `List View Settings` document per doctype (not per user) — do not use for per-user state. |
| `frappe.client.set_default` / `get_default` | **do not exist in v16** (`client.py` whitelisted index; `frappe/defaults.py@version-16` has no whitelisted functions). |

Recommendation: namespace our state under our own pseudo-doctype key, e.g. `save("Manna Projects", "{\"views\":{...},\"version\":1}")` / `get("Manna Projects")` — this never touches the desk's `Task`/`Project` settings (`List`, `Report`, `last_view`, `updated_on`). Fallback if a future release validates the doctype: `save("Task", "{\"manna_projects\": {...}}")`, which still only replaces our top-level key. Expect up to ~1 h before the value is durable in the DB (Redis holds it meanwhile; a Redis flush before sync loses it).

```http
POST /api/method/frappe.model.utils.user_settings.save
{"doctype":"Manna Projects","user_settings":"{\"views\":{\"PROJ-0001\":{\"mode\":\"board\",\"groupBy\":\"status\"}}}"}
GET  /api/method/frappe.model.utils.user_settings.get?doctype=Manna%20Projects   → {"message":"{\"views\":{...}}"}
```

---

## 12. Enabling `track_changes` and reading Versions

### (a) Property Setter — `frappe/custom/doctype/property_setter/property_setter.py@version-16`
| Fact | Source |
|---|---|
| Insert via `frappe.client.insert({"doctype":"Property Setter","doctype_or_field":"DocType","doc_type":"Task","property":"track_changes","property_type":"Check","value":"1"})`. Perms: **Administrator / System Manager only** (`property_setter.json`). | |
| `autoname` → `"{doc_type}-{field_name or row_name or 'main'}-{property}"` = **`Task-main-track_changes`**. | L34-37 |
| `validate`: on insert, deletes any existing Property Setter with the same `doc_type`+`property`(+`field_name`/`row_name`) → re-insert is a replace; then **`frappe.clear_cache(doctype=doc_type)`**. `on_trash` clears the cache too. `on_update` field validation runs only with an explicit flag (not for API inserts). | L39-61 |
| Meta applies it on next load: `self.set(ps.property, cast(ps.property_type, ps.value))` → `property_type` must be `"Check"` so `"1"` becomes `1`. | `frappe/model/meta.py@version-16` L428-442 |
| Takes effect on the next request: `Document.save_version` reads `self.meta.track_changes`. Revert: `frappe.client.delete("Property Setter", "Task-main-track_changes")`. | `document.py` L1591-1611 |

### (b) Customize Form — `frappe/custom/doctype/customize_form/customize_form.py@version-16`
`fetch_to_customize` (L101-121) and `save_customization` (L228-268) are whitelisted **instance** methods of the Single doctype, invoked through `POST /api/method/frappe.handler.run_doc_method` with `{"docs": <entire Customize Form document incl. its fields table>, "method": "save_customization"}` (`frappe/handler.py@version-16` L292-350; `run_doc_method` is exempt from the whitelist check in `execute_cmd`, L83). `save_customization` diffs every entry of `doctype_properties` (L728-764: `track_changes`, `track_views`, `max_attachments`, `title_field`, `search_fields`, `sort_field`, `sort_order`, `default_view`, `quick_entry`, `allow_import`, `show_title_field_in_link`, …) against the meta and creates Property Setters, then `validate_fields_for_doctype`, `clear_cache`. Permission: the Customize Form doc perms (System Manager) via `get_doc(docs, check_permission=True)`. Heavy (needs the full field table round-trip) — use (a).

### Version — `frappe/core/doctype/version/version.py@version-16`, `frappe/model/document.py@version-16`
| Fact | Source |
|---|---|
| Written in `run_post_save_methods → save_version` when `meta.track_changes` and the doc existed before (`_doc_before_save`); inserts are versioned only with `flags.updater_reference`. Not written for `frappe.db.set_value`/`db_set` paths (ToDo→`_assign`, tags, likes, `_seen`, ERPNext's `Overdue` scheduler). | `document.py` L1448-1470, L1591-1611 |
| `data` JSON: `{"changed":[[fieldname, old, new], …], "added":[[table_fieldname, {row}], …], "removed":[[table_fieldname, {row}], …], "row_changed":[[table_fieldname, row_index, row_name, [[child_fieldname, old, new], …]], …], "data_import": null, "updater_reference": null}` (+ `impersonated_by`/`audit_user` when impersonating). **Code order for `row_changed` is (fieldname, idx, name, changes)** (L171) even though the docstring says name before idx. `name`/`docstatus` changes are appended to `changed`. | L102-225 |
| **Values are display-formatted**: for every fieldtype except `Markdown Editor, Text Editor, Code, HTML Editor`, old/new go through `get_formatted()` → strings in the site's formats (Date/Datetime per System Settings `date_format`/`time_format`, floats per `number_format`); Link values become the target's title when `show_title_field_in_link`; Text Editor (Task `description`) is stored raw. Layout fieldtypes and virtual fields are skipped; `Date/Datetime` `None` vs `""` normalised. | L120, L139-210; `frappe/model/__init__.py@version-16` L46, L53-65 |
| Doctype: `ref_doctype`, `docname`, `data` (Code); `in_create=1`; perms **System Manager read/export/report, Administrator delete**; no permission query/hook → any role with read sees all Versions. | `version.json` |
| `getdoc` returns only the latest 10; full history: `frappe.client.get_list("Version", filters=[["ref_doctype","=","Task"],["docname","=",name]], fields=["name","owner","creation","data"], order_by="creation asc", limit_page_length=0)`. | `load.py` L243-252 |

Lateness report recipe: filter Versions with `["data","like","%exp_end_date%"]`, parse `changed` for `exp_end_date`, and parse the formatted strings using the site's `date_format` (System Settings read needs read permission on System Settings → `frappe.client.get_single_value("System Settings","date_format")` works for System Managers; otherwise ship the format from the Setup wizard).

---

## 13. Sharing — `frappe/share.py@version-16`, `frappe/core/doctype/docshare/docshare.py@version-16`

| Method | Permission | Effect |
|---|---|---|
| `add(doctype, name, user=None, read=1, write=0, submit=0, share=0, everyone=0, notify=0, **kwargs)` (L21-90) | **`share`** on the document + each right being granted (`check_share_permission` L231-265) | upserts the DocShare (read is always 1); Comment `Shared` on the doc; Notification Log `type "Share"` only when `notify=1`; follow if `User.follow_shared_documents`; returns the DocShare doc |
| `set_permission(doctype, name, user, permission_to, value=1, everyone=0)` (L100-147) | share (+ the right) | `value=0` on `read` clears all rights and **deletes** the share; creates the share when missing and value=1 |
| `get_users(doctype, name)` (L150-167) | read on the doc (else `[]`) | DocShare rows (all fields) |
| `remove(...)` | **not whitelisted** (L93) | use `set_permission(..., "read", 0)` or `frappe.client.delete("DocShare", name)` (DocShare perms: System Manager only) |

Share effects: list queries OR-in shared names when the role has no/`if_owner`/user-permission-restricted access (`db_query.py` L1053-1101); doc-level `has_permission` falls back to shares for `read/write/share/submit/email/print` (`permissions.py` L179-215). System Settings `disable_document_sharing` blocks sharing everywhere (incl. the auto-share in `assign_to.add`). `DocShare.validate` re-checks share permission unless `ignore_share_permission`; `after_insert`/`on_trash` add `Shared`/`Unshared` comments (`docshare.py` L34-92). Every User gets a self-share (`write=1, share=1`) on its own User doc (`user.py` L452-458).

---

## 14. Reports, calendar/Event, follow, like, PDF

| Method | Signature / facts | Source |
|---|---|---|
| `frappe.desk.query_report.run(report_name, filters=None, user=None, ignore_prepared_report=False, custom_columns=None, is_tree=False, parent_field=None, are_default_filters=True, js_filters=None)` | requires **`report`** permission on the report's `ref_doctype` (msgprint + `PermissionError`); returns `{result: [rows], columns: [...], message, chart, report_summary, skip_total_row, status, execution_time, add_total_row}`; `filters` dict or JSON string | `frappe/desk/query_report.py@version-16` L251-330, L160-167 |
| `frappe.desk.calendar.get_events(doctype, start, end, field_map (JSON string `{start, end, title}`), filters=None, fields=None, order_by=None)` | permission-aware `frappe.get_list` within the window (`IfNull(start,end) <= end AND IfNull(end,start) >= start`); returns rows with start/end/title/name/color | `frappe/desk/calendar.py@version-16` L34-77 |
| `frappe.desk.doctype.event.event.get_events(start, end, user=None, for_reminder=False, filters=None)` | rows `{name, subject, description, color, starts_on, ends_on, owner, all_day, event_type, repeat_this_event, repeat_on, repeat_till}` with recurring instances expanded (`original_starts_on`), **only `status='Open'`**, only events that are Public, owned by, or DocShare'd to the target user; `user ≠ caller` needs SM; `@http_cache(300 s)` | `event.py` L342-527 |
| Event permissions | list query: `event_type='Public' OR owner=user OR shared OR exists Event Participants.email=user` (L286-296); `has_permission` hook: Public or owner → allowed for **any** ptype (so every Desk User — role rwc — can edit any Public event), participant by `email` → read only, else denied (then DocShare may still grant) (L298-308). Doctype perms: Desk User rwc (no delete), System Manager rwcd, All read. `track_changes=1`, autoname `EV.#####`. | `event.json` |
| Event fields | `subject` (reqd), `event_type` (reqd `Private/Public`), `starts_on` (reqd; defaults to now), `ends_on` (nulled when equal to `starts_on`; must be ≥ start), `event_category` (`Event/Meeting/Call/Sent/Received Email/Other`), `status` (`Open/Completed/Closed/Cancelled`, default Open), `all_day`, `color`, `description`, `send_reminder` (**default 1** → daily "Upcoming Events for Today" email to users with `enable_email_event_reminders`; send 0), `repeat_this_event/repeat_on/repeat_till/weekdays`, `event_participants` (child `Event Participants`: `reference_doctype` (reqd), `reference_docname` (reqd), `email`, `attending` ` /Yes/No/Maybe`), `links` (Dynamic Link table), `reference_doctype/_docname`, `notifications`. `before_save` fills a participant's `email` only from a Contact (`get_default_contact`) — **for `User` participants send `email` explicitly** so the participant read rule works. `on_update` syncs a Communication per participant only for doctypes with `allow_events_in_timeline`. | `event.py` L99-135, L138-222, `event_participants.json` |
| `update_attending_status(event_name, attendee, status)` | owner sets `Event.attending`; a participant row's `attending` is set by email; others need write | `event.py` L241-262 |
| `frappe.desk.form.document_follow.update_follow(doctype, doc_name, following: bool)` → bool; `follow_document(doctype, doc_name)` → Document Follow doc or `false`; `unfollow_document(doctype, doc_name)` | `_follow_document` refuses (returns False + toast in `_server_messages`) unless: doctype has **`track_changes`**, user ≠ Administrator, user can read the doc, **`User.document_follow_notify = 1`** (default 0), and user can create Document Follow (Desk User can). No whitelisted follower-list method: `frappe.client.get_list("Document Follow", filters={"ref_doctype":"Task","ref_docname":name})` — System Managers see all rows, others only their own (`document_follow.py` perm query). | `frappe/desk/form/document_follow.py@version-16` L12-95, L269-272; `frappe/email/doctype/document_follow/document_follow.py@version-16` L8-24 |
| `frappe.desk.like.toggle_like(doctype, name, add)` | **read** on the doc; `add == "Yes"` likes (Comment `Like` + `_liked_by` JSON appended), anything else unlikes (deletes the user's Like comment); returns null; `update_modified=False` | `frappe/desk/like.py@version-16` L15-67 |
| `GET /api/method/frappe.utils.print_format.download_pdf?doctype=Task&name=<n>&format=Standard&no_letterhead=1[&letterhead=…&language=en&pdf_generator=wkhtmltopdf]` | `allow_guest` + `concurrent_limit`; `validate_print_permission` passes with **read or print**; returns `application/pdf` (`response.type="pdf"`, filename `<name>.pdf`); `pdf_generator ∈ wkhtmltopdf|chrome|Typst|WeasyPrint` (default wkhtmltopdf) | `frappe/utils/print_format.py@version-16` L371-405; `frappe/www/printview.py@version-16` L507-521 |

```http
POST /api/method/frappe.client.insert
{"doc":{"doctype":"Event","subject":"Sprint review","event_category":"Meeting","event_type":"Public","starts_on":"2026-10-24 10:00:00","ends_on":"2026-10-24 11:00:00","send_reminder":0,"status":"Open","description":"<p>Agenda…</p>","reference_doctype":"Project","reference_docname":"PROJ-0001",
 "event_participants":[{"reference_doctype":"User","reference_docname":"it@mannarubber.com","email":"it@mannarubber.com"}]}}
```

---

## 15. ToDo — `frappe/desk/doctype/todo/todo.py@version-16`, `todo.json@version-16`

| Field | Type | Notes |
|---|---|---|
| `status` | Select `Open/Closed/Cancelled` | default Open |
| `priority` | Select `High/Medium/Low` | default Medium |
| `date` | Date | default Today |
| `description` | Text Editor | **reqd** |
| `reference_type` / `reference_name` | Link DocType / Dynamic Link | |
| `allocated_to`, `assigned_by` | Link User | `assigned_by_full_name` read-only |
| `color`, `role`, `sender`, `assignment_rule` | | |
| meta | autoname hash, `track_changes=1`, `track_seen=1`, title `description`, sort `creation desc` | |

Permissions: DocPerm **All: create/read/write/delete/report/share/email/print**; System Manager: create/read/write/report/share/export/email/print (no delete).

```python
# todo.py L149-172
def get_permission_query_conditions(user):
	todo_roles = frappe.permissions.get_doctype_roles("ToDo")
	todo_roles = set(todo_roles) - set(AUTOMATIC_ROLES)
	if any(check in todo_roles for check in frappe.get_roles(user)):
		return None
	else:
		return """(`tabToDo`.allocated_to = {user} or `tabToDo`.assigned_by = {user} or `tabToDo`.owner = {user})"""...

def has_permission(doc, ptype="read", user=None):
	todo_roles = frappe.permissions.get_doctype_roles("ToDo", ptype)
	todo_roles = set(todo_roles) - set(AUTOMATIC_ROLES)
	if any(check in todo_roles for check in frappe.get_roles(user)):
		return True
	else:
		return doc.allocated_to == user or doc.assigned_by == user or doc.owner == user
```
⇒ A user holding any **non-automatic** role that has `read` on ToDo (System Manager out of the box; or a Custom DocPerm row such as "Projects Manager: read") sees **all** ToDos; everyone else only rows where they are assignee, assigner or owner. Granting a role read on ToDo therefore bypasses the condition for that role — intended for the Setup wizard step (d).

`on_update` / `on_trash` → `update_in_reference` recomputes `_assign` (statuses counted: everything **not in (Cancelled, Closed)**, i.e. `Open`; `allocated_to` must be set; JSON list, reversed; `""` when empty; `update_modified=False`) (L68-76, L88-121). `validate` emits the `Assigned` / `Assignment Completed` comments (L40-66). Members can delete their own ToDo via `frappe.client.delete("ToDo", name)` (All has delete + hook) and can create ToDos directly (`All` create) — that bypasses `assign_to.add`'s permission/share/notification logic; don't. Assignees per Task are also readable from `Task._assign` by anyone who can read the Task.

---

## Recommended calls for Manna Projects

| App operation | Call | Body / notes |
|---|---|---|
| Assign user(s) | `POST frappe.desk.form.assign_to.add` | `{"doctype":"Task","name":n,"assign_to":[users],"description":"<p>…</p>","date":due,"priority":"Medium"}`; needs read on Task; returns ≤5 open assignments → re-read `_assign` from the Task afterwards. Alert "Already in the following Users ToDo list" means duplicate (not an error). |
| Unassign | `POST frappe.desk.form.assign_to.remove` | `{"doctype":"Task","name":n,"assign_to":user}`; cancels the ToDo (comment + notification). Self-complete instead: `assign_to.close`. |
| Assignment history | `POST frappe.client.get_list` | `{"doctype":"ToDo","filters":[["reference_type","=","Task"],["reference_name","=",n]],"fields":["allocated_to","assigned_by","status","date","creation","modified"],"limit_page_length":0}` — full history only for roles with ToDo read (SM / Projects Manager after wizard); members see their own rows. |
| Load a task with timeline | `GET frappe.desk.form.load.getdoc?doctype=Task&name=n` | `docs[0]` + `docinfo` (comments markdown-rendered, assignments, attachments, versions≤10, shared, permissions, tags string). Side effect: `_seen`. |
| Comment (with mention) | `POST frappe.desk.form.utils.add_comment` | `{"reference_doctype":"Task","reference_name":n,"content":"<div>text <span class=\"mention\" data-id=\"user@x\">@Name</span></div>","comment_email":me,"comment_by":myName}` (last two ignored but required). Mentioned users need `allowed_in_mentions=1`. |
| Edit comment | `POST frappe.desk.form.utils.update_comment` | `{"name":commentName,"content":html}`; owner or Administrator only. |
| Delete comment | `POST frappe.client.delete` | `{"doctype":"Comment","name":commentName}` — works only for System Managers (Comment delete right). For members: offer "edit to ‹deleted›" via `update_comment`, or route deletes to an admin. |
| List comments (members) | use `getdoc`/`get_docinfo` only | `frappe.client.get_list("Comment")` fails for non-SM (no role read on Comment). |
| Tag add / remove | `POST frappe.desk.doctype.tag.tag.add_tag` / `remove_tag` | `{"tag":"urgent","dt":"Task","dn":n}`; needs write on the Task. Tag suggestions: `get_tags` with `{"doctype":"Task","txt":"ur"}`. Filter: `_user_tags like %tag%`. |
| Upload attachment | `POST frappe.handler.upload_file` (multipart) | fields `file`, `doctype=Task`, `docname=n`, `is_private=1`; needs write on the Task. JSON alternative `frappe.client.attach_file` with base64 + `decode_base64:1`. Remove: `POST frappe.desk.form.utils.remove_attach` `{"fid":fileName}` (owner or write on the Task). |
| Follow / unfollow | `POST frappe.desk.form.document_follow.update_follow` | `{"doctype":"Task","doc_name":n,"following":true}`; only after track_changes is on **and** the user has `document_follow_notify=1`; `false` + toast otherwise. |
| Like | `POST frappe.desk.like.toggle_like` | `{"doctype":"Task","name":n,"add":"Yes"}` / `"No"`. |
| Notifications inbox | `POST …notification_log.get_notification_logs` `{"limit":50}`; unread badge `frappe.client.get_count` `{"doctype":"Notification Log","filters":{"read":0}}`; `mark_as_read` `{"docname":id}`; `mark_all_as_read` | own rows only (permission query). Use POST to dodge the 60 s HTTP cache. |
| Current user's roles | `POST frappe.core.doctype.user.user.get_current_user_roles` | `{"message":["Projects User",…]}`; do not rely on `/api/resource/User/<me>.roles` (stripped for non-SM). |
| User picker / members list | `POST frappe.desk.search.search_link` | `{"doctype":"User","txt":q,"page_length":50,"filters":{"user_type":"System User"}}` → `value`/`description`; avatars via `frappe.desk.form.load.get_user_info_for_viewers` `{"users":[...]}`. |
| Save view settings | `POST frappe.model.utils.user_settings.save` | `{"doctype":"Manna Projects","user_settings":"<JSON string>"}`; read with `get?doctype=Manna Projects`. Never write the desk's `Task` keys. |
| Enable track_changes (wizard, SM) | `POST frappe.client.insert` | `{"doc":{"doctype":"Property Setter","doctype_or_field":"DocType","doc_type":"Task","property":"track_changes","property_type":"Check","value":"1"}}` (repeat with `doc_type:"Project"`); name becomes `Task-main-track_changes`; cache cleared automatically. Verify with `getdoctype` → `docs[0].track_changes == 1`. |
| Permission plan (wizard, SM) | `permission_manager.get_permissions {"doctype":"Task"}` → show rows; `permission_manager.add {"parent":"Task","role":"Projects Manager","permlevel":0}` then `update` per right (`write`,`create`,`delete`,`report`,`print`,`email`,`share`,`export` = 1); `update {"doctype":"Task","role":"Projects User","permlevel":0,"ptype":"write","value":0}` (and `create`, `delete`); same for Project; `add {"parent":"Version","role":"Projects Manager","permlevel":0}` and `add {"parent":"ToDo","role":"Projects Manager","permlevel":0}` (read is set by `add`). | Each `update` returns `"refresh"`/null; `add` returns null (alert if the row already exists). Caches clear immediately; re-fetch `getdoctype` afterwards. HR User/HR Manager rows are shown by `get_permissions` for the admin to decide. |
| Restrict a member to projects (wizard, SM) | `POST frappe.client.insert` `{"doc":{"doctype":"User Permission","user":u,"allow":"Project","for_value":"PROJ-0001","apply_to_all_doctypes":1}}`; remove with `frappe.client.delete` `{"doctype":"User Permission","name":rowName}` (find our rows with `frappe.client.get_list` on `User Permission` filtered by `allow=Project` and `user`) | never use `clear_user_permissions` (would wipe rows we did not create); warn that tasks with an empty `project` stay visible unless `apply_strict_user_permissions` is on. |
| Meeting create / update | `POST frappe.client.insert` / `frappe.client.set_value` on `Event` | see section 14 example: `event_type:"Public"`, `event_category:"Meeting"`, `send_reminder:0`, `status:"Open"`, participants with explicit `email`. List: `frappe.client.get_list("Event", filters=[["starts_on","between",[from,to]],["status","=","Open"]])` (permission query applies) or `event.get_events`. |
| Print PDF | `GET /api/method/frappe.utils.print_format.download_pdf?doctype=Task&name=n&format=Standard&no_letterhead=1` | open in a new tab / `fetch` as blob; read permission suffices. |
| Update dependencies | `POST frappe.client.set_value` | `{"doctype":"Task","name":n,"fieldname":{"depends_on":[{"name":existingRowName,"task":"TASK-…"},{"task":"TASK-…"}]}}` — replaces the table; or `savedocs` with the full doc as a JSON string. |
| Version history (lateness) | `POST frappe.client.get_list` | `{"doctype":"Version","filters":[["ref_doctype","=","Task"],["data","like","%exp_end_date%"]],"fields":["docname","owner","creation","data"],"order_by":"creation asc","limit_page_length":0}`; needs Version read (SM / Projects Manager after wizard); parse `changed` with display-formatted dates. |

---

## Unverified (not readable from the fetched v16 sources, or site-specific)

1. Whether the live site (16.31.0) matches the fetched `version-16` head for every line cited (the branch is 16.52.x per LIVE_SITE_FACTS; e.g. `get_current_user_roles`, `Notification Type` Link, `get_user_permission_list` may post-date 16.31 — verify with one call each at runtime).
2. Exact string produced by `get_formatted()` for Date/Datetime/Percent in Version `data` on the live site (depends on System Settings `date_format`/`time_format`/`number_format`, which I could not read).
3. Whether any Custom DocPerm rows exist on the live site for Comment, ToDo, Version, Event, File, Notification Log (would change the member-permission conclusions above).
4. `@http_cache` behaviour through the SPA's same-origin proxy (whether the proxy forwards/obeys `Cache-Control`).
5. Pydantic coercion of `"1"`/`"0"` strings into `bool`-typed params (`update_follow.following`; `toggle_like.add` is a str so unaffected) — send real booleans.
6. ERPNext-side hooks on Task/Project save (`reschedule_dependent_tasks`, Project status derivation) interacting with `frappe.client.set_value` for `depends_on` — covered in the ERPNext research docs, not re-read here.
7. `frappe.client.get_list` field stripping for select-only doctypes when requesting `user_image` on `User` (expected to be dropped silently per `apply_fieldlevel_read_permissions`; not executed).
8. Whether the File `All` role row is still intact on the live site (standard JSON gives All create/read/write/delete) — `remove_attach` relies on it.
