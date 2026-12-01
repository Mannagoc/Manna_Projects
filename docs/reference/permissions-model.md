# Frappe v16 permission model and the manna-projects read-only member plan

Sources: frappe/frappe, frappe/erpnext, frappe/hrms branch **`version-16`** fetched 2026-10-19 (frappe `16.52.0`, erpnext `16.51.1`, hrms `16.51.0`; live site 16.31.0 / 16.32.3 / 16.16.0). Local copies and citation style as in `frappe-doctypes.md` §0 (`path@version-16:line`). Live facts come from `docs/LIVE_SITE_FACTS.md` (LSF). Nothing here was executed against the live site.

---

## 1. `frappe/permissions.py@version-16` — the engine

### 1.1 `has_permission(doctype, ptype="read", doc=None, user=None, *, parent_doctype=None, print_logs=True, debug=False, ignore_share_permissions=False)` (81-226)
1. `user == "Administrator"` → `return True` (108-110) — **Administrator bypasses everything** (also `get_role_permissions` → `allow_everything`, 306-308; `get_roles` returns every Role name, 551-552; User Permissions are `{}` for Administrator/Guest, `user_permission.py:100-101`).
2. `ptype == "share"` and System Settings `disable_document_sharing` → False (112-114).
3. Child doctypes → `has_child_permission` (121-130, 817-911): needs the parent doctype; for a child row at `permlevel > 0` the parent's `get_permlevel_access(ptype)` must include that level (883-896), then the parent document's permission decides.
4. With a `doc` (string → `frappe.get_lazy_doc`): `perm = get_doc_permissions(doc, user, ptype).get(ptype)` (138-153). Without a doc: `submit` needs `is_submittable`, `import` needs `allow_import` (155-161), then `perm = get_role_permissions(meta, user).get(ptype)` (163-177).
5. If still false and not `ignore_share_permissions`: `false_if_not_shared()` — only for `read, write, share, submit, email, print` (+custom ptypes); `email`/`print` map to a `read` share; with a doc the DocShare for that name is checked, without a doc "at least one shared doc of that type" counts (179-211).
6. `select` falls back to `read` (214-224). Returns `bool(perm)`.

### 1.2 `get_doc_permissions(doc, user=None, ptype=None, debug=False)` (229-281) — the dict the SPA sees
```python
if not has_controller_permissions(doc, ptype, user=user, debug=debug):   # hooks can only deny
    return {ptype: 0}
permissions = copy.deepcopy(get_role_permissions(meta, user=user, is_owner=is_user_owner(), debug=debug))
if not cint(meta.is_submittable): permissions["submit"] = 0
if not cint(meta.allow_import):   permissions["import"] = 0
if permissions.get("has_if_owner_enabled"):
    permissions.update(permissions.get("if_owner", {}))          # owner perms applied on top
if not has_user_permission(doc, user, debug=debug, ptype=ptype):
    if is_user_owner():
        permissions = permissions.get("if_owner", {}); permissions["create"] = 0
    else:
        permissions = {}
```
`has_controller_permissions` (483-500) iterates `hooks.has_permission[doctype] + hooks["*"]` in reverse; the first falsy result denies. Docstring: *"Controllers can only deny permission, they can not explicitly grant any permission that wasn't already present."*

### 1.3 `get_role_permissions(doctype_meta, user=None, is_owner=None)` (284-344) — if_owner and permlevel semantics
- Only rows whose `role` is in `frappe.get_roles(user)` **and `permlevel == 0`** are considered: `is_perm_applicable = perm.role in roles and cint(perm.permlevel) == 0` (316-317). **Higher permlevels never grant document access; they only gate fields** (§1.7).
- For each right in `std_rights = ("select","read","write","create","delete","submit","cancel","amend","print","email","report","import","export","share")` (13-28): `perms[ptype] = cint(any(p.get(ptype) for p in applicable_permissions))`.
- `if_owner` (330-340): when some applicable row has `if_owner=1` and the right is granted **only** by if_owner rows and `ptype != "create"` → `perms["if_owner"][ptype] = cint(pvalue and is_owner)` and `perms[ptype] = 1 if ptype in ("select","read") else 0`. Consequences: `create` is never owner-restricted (a role with an if_owner row that has create=1 can create); doctype-level `read` stays 1 so lists work (the query adds `owner = user`, §1.8); doctype-level `write` is 0 (so `frappe.has_permission("Timesheet","write")` without a doc is False for an if_owner-only role; `check_write_permission(doctype, None)` in `upload_file` fails for new docs). Result shape: `{"if_owner": {...}, "has_if_owner_enabled": bool, "select":0|1, "read":…, …}` cached per (doctype, user, is_owner) in `frappe.local.role_permissions`.
- `meta.permissions` itself: `Meta.set_custom_permissions` (`frappe/model/meta.py@version-16:640-653`): *"Reset `permissions` with Custom DocPerm if exists"* — `custom_perms = frappe.get_all("Custom DocPerm", fields="*", filters=dict(parent=self.name)); if custom_perms: self.permissions = [Document(d) for d in custom_perms]`.

### 1.4 `get_valid_perms(doctype=None, user=None, roles=None)` (507-527) — the all-or-nothing rule, quoted
```python
perms = get_perms_for(roles, filters=filters)                       # DocPerm, permlevel 0 only (585-592)
custom_perms = get_perms_for(roles, "Custom DocPerm", filters=filters)
doctypes_with_custom_perms = get_doctypes_with_custom_docperms()    # distinct `parent` of ALL Custom DocPerm rows (595-599)
if doctype and doctype not in doctypes_with_custom_perms:
    custom_perms.extend(perms)
elif not doctype:
    for p in perms:
        if p["parent"] not in doctypes_with_custom_perms:
            custom_perms.append(p)
return custom_perms
```
**Yes — all-or-nothing per doctype**: as soon as one Custom DocPerm row exists for a doctype (for *any* role), every standard DocPerm row of that doctype is ignored, both here (`get_doctypes_with_read`, 503-504, feeds the File/Comment/Tag Link query hooks) and in `meta.permissions` (§1.3). `get_all_perms(role)` (530-539) uses the same rule for the Role Permission Manager listing.

### 1.5 Custom DocPerm helpers (668-756) and the whitelisted Role Permission Manager page (`frappe/core/page/permission_manager/permission_manager.py@version-16`)
- `setup_custom_perms(parent)` (695-699): `if not frappe.db.exists("Custom DocPerm", dict(parent=parent)): copy_perms(parent)` — `copy_perms` (742-747) copies **every** DocPerm row of the doctype (all roles, all permlevels) into Custom DocPerm with `insert(ignore_permissions=True)`. This is what keeps the standard rows alive when you customise one role.
- `add_permission(doctype, role, permlevel=0, ptype=None)` (702-739): `setup_custom_perms`; if a row `(parent, role, permlevel, if_owner=0)` exists → msgprint "Rule for this doctype, role, permlevel and if-owner combination already exists." and return (idempotent); else inserts `{"doctype":"Custom DocPerm","parent":doctype,"parenttype":"DocType","parentfield":"permissions","role":role,"permlevel":permlevel, (ptype or "read"): 1}` with `.save()` (caller needs create on Custom DocPerm = System Manager) — **Custom DocPerm JSON defaults apply: `read=1`, `export=1`, everything else 0** (`custom_docperm.json`); then `validate_permissions_for_doctype(doctype)`.
- `update_permission_property(doctype, role, permlevel, ptype, value=None, validate=True, if_owner=0)` (668-692): `setup_custom_perms`; `custom_docperm = frappe.db.get_value("Custom DocPerm", dict(parent=doctype, role=role, permlevel=permlevel))` — **the lookup ignores `if_owner`** (first matching row wins; harmless when a role has one row per level); `update_custom_docperm(name, {ptype: value})`; `validate_permissions_for_doctype`.
- `reset_perms(doctype)` (750-756) deletes all Custom DocPerm rows of the doctype (back to standard).
- Page RPCs, **all `frappe.only_for("System Manager")`** (`frappe/__init__.py@version-16:551-571`: Administrator passes, otherwise `PermissionError`):

| RPC (`frappe.core.page.permission_manager.permission_manager.<name>`) | Signature (pydantic-validated) | Behaviour |
|---|---|---|
| `get_roles_and_doctypes()` | — | doctypes (non-table) + roles; for a non-Administrator caller the roles of custom User Types ("Employee Self Service") and `AUTOMATIC_ROLES` are hidden (51-55) |
| `get_permissions(doctype=None, role=None)` | `str\|None, str\|None` | by role → `get_all_perms(role)`; by doctype → Custom DocPerm rows if any else DocPerm rows, ordered by permlevel, **rows of `is_custom=1` roles hidden from non-Administrator callers** (90-92) — "Employee Self Service" is `is_custom=1` (`hrms/setup.py:690-694`), so a System Manager will not see those live rows; adds `linked_doctypes`, `is_submittable`, `in_create` (98-110) |
| `add(parent, role, permlevel)` | `str, str, int` | `add_permission(parent, role, permlevel)` → new row read=1 (+export=1 default); returns null |
| `update(doctype, role, permlevel, ptype, value=None, if_owner=0)` | `str, str, int, str, str\|int\|None, str\|int` | throws `"Cannot set 'Report' permission if 'Only If Creator' permission is set"` when `ptype=="report" and value=="1" and if_owner=="1"` (string compare, 148-149); `update_permission_property(...)`; **when `ptype=="if_owner" and value=="1"` it also sets `report="0"`** (153-154); schedules `frappe.clear_cache(doctype=doctype)` after commit; returns `"refresh"` if the Custom DocPerm copies were just created, else null |
| `remove(doctype, role, permlevel, if_owner=0)` | `str, str, int, str\|int` | `setup_custom_perms`; deletes rows `(parent, role, permlevel, if_owner)`; throws `"There must be atleast one permission rule."` if none remain; `validate_permissions_for_doctype(for_remove=True, alert=True)` |
| `reset(doctype)` | `str` | `reset_perms` + `clear_permissions_cache` — **do not use on Task/Project/Timesheet** (would also delete the HR rows hrms installed) |
| `get_users_with_role(role)`, `get_standard_permissions(doctype)` | `str` | users holding a role; the JSON `permissions` block from the app file |

Validation after every call — `validate_permissions_for_doctype` (`frappe/core/doctype/doctype/doctype.py@version-16:1833-1842`) → `validate_permissions` (1854-1964): each row needs at least one of select/read/write/submit/cancel/create (1868-1870); only one row per (role, permlevel, if_owner) (1872-1887); **a row at `permlevel > 0` requires a level-0 row for the same role, except roles `All`/`Desk User`**, and create/submit/cancel/amend are zeroed at higher levels (1889-1906); `cancel` needs `submit`; `submit/cancel/amend` need `write`; `import` needs `create` (1908-1917); singles lose report/import/export; `submit`/`amend` need `is_submittable`, `import` needs `allow_import` (1929-1937). Then `clear_permissions_cache(doctype)` (1845-1851) = `frappe.clear_cache(doctype=…)` + `clear_user_cache()` for all users (`frappe/cache_manager.py@version-16:92-106`). **No separate cache-clear RPC is needed after the permission calls.**

### 1.6 User Permissions
- `get_user_permissions(user)` (`frappe/core/doctype/user_permission/user_permission.py@version-16:95-149`): `{}` for Administrator/Guest; cached `frappe.cache.hget("user_permissions", user)`; `{allow: [{"doc": for_value, "applicable_for", "is_default", "hide_descendants"}, …]}`; nested-set descendants of `for_value` are added unless `hide_descendants` (137-140). Project is not a nested set, so `hide_descendants` is irrelevant for us.
- Document check `has_user_permission(doc, user, ptype)` (`permissions.py:353-480`): no rules → True. `apply_strict_user_permissions = frappe.get_system_settings("apply_strict_user_permissions")` (System Settings Check, default 0; never for singles; skipped for unsaved docs on read/write, 368-381). **Step 1**: if `doc.doctype` itself is restricted (`"Project" in user_permissions`), the doc's `name` must be in `get_allowed_docs_for_doctype` = rows whose `applicable_for` is empty or equals the doctype (790-806); tree `create` may pass via an allowed ancestor (394-400). **Step 2**: for every Link field of the doc (and of every child row, 476-478) that is not `ignore_user_permissions`: `if not d.get(field.fieldname) and not apply_strict_user_permissions: continue` (431-433) — **an empty link passes unless strict**; `if field.options not in user_permissions: continue`; `allowed_docs` filtered by `applicable_for` (empty or == the *document's* doctype, 439); value not in allowed → False with the message *"You are not allowed to access this {Task} record because it is linked to {Project} '{PROJ-0002}' in field {Project}"*.
  So a User Permission `allow=Project, for_value=PROJ-0001, apply_to_all_doctypes=1` on a member filters: Project (by name), **Task via `Task.project`**, Timesheet via `parent_project` and via child `Timesheet Detail.project`, Project Update via `project`, and any other doctype with a Link to Project. Dynamic Links (ToDo/Comment/Event participants) are not Link fields → unaffected.
- `apply_to_all_doctypes` vs `applicable_for`: a row with `applicable_for = "Task"` only restricts documents of doctype Task (both the `name` case and link-field case compare `applicable_for` with the doctype being accessed, 801, 1556-1566); to restrict the Project list itself you need `applicable_for` empty (apply_to_all) or a second row with `applicable_for = "Project"`. `is_default` only pre-fills link fields in the desk (`filter_allowed_docs_for_doctype(..., with_default_doc=True)`), no access effect.
- `get_doc_permissions` failure mode (266-275): if the user-permission check fails, a non-owner gets `{}` (no rights at all, **including read**), the owner keeps only the `if_owner` rights minus create.

### 1.7 Permlevels (field-level), incl. `Project.users`
- `Project.users` (Table Project User) and `Project.copied_from` are **permlevel 1** (`erpnext/projects/doctype/project/project.json@version-16`). Standard rows at level 1: `Projects Manager` read/write/delete/report/export/share/print/email and `Desk User` read/report (live: "Projects Manager lvl1", "Desk User lvl1 read" — LSF).
- Read side: `Document.apply_fieldlevel_read_permissions` (`frappe/model/document.py@version-16:959-989`, called by `getdoc`) deletes fields whose `permlevel` is not in `get_permlevel_access("read")` = permlevels of rows (role in user's roles, right set) (1048-1056, `meta.py:734-742`). Child tables: a permlevel-1 **table field** is removed as a whole; child-row fields with their own permlevel are removed per field.
- Write side: `validate_higher_perm_levels` (1023-1046, skipped for Administrator) → `reset_values_if_no_permlevel_access` (`frappe/model/base_document.py@version-16:1487-1512`): fields at inaccessible permlevels are **silently reset** to the DB value (existing doc) or default (new doc). Hence LSF "a Projects User can write a Project except the users table (silently dropped)". The "Desk User lvl1 read" row means every System User who can read a Project at level 0 also reads `users`; it grants nothing at level 0 and nothing to Website Users (they lack the Desk User role).
- Listing a child table directly (`/api/resource/Project User?parent=Project` or `frappe.client.get_list("Project User", parent="Project")`) goes through `has_child_permission` (§1.1 step 3): level 1 must be in the parent's accessible permlevels for `read` (Desk User → yes for System Users).

### 1.8 List queries (`frappe/database/query.py@version-16` Engine, used by `frappe.get_list` via `frappe/model/qb_query.py@version-16:213`)
`add_permission_conditions` (1589-1629) docstring: *"If no role permissions with read/select exist: apply only share permissions. If role permissions with read/select exist: apply (if_owner constraints OR user permissions), AND apply permission query conditions. If … constraints are applied, final condition = (existing conditions) OR (share condition)"*. `get_permission_conditions` (1631-1667): no read/select → only DocShare names, else PermissionError; `requires_owner_constraint(role_permissions)` (1729-1745: has_if_owner_enabled and neither select nor read is available without if_owner) → `table.owner == user` **and user permissions are skipped**; else `get_user_permission_conditions` (1531-1578): for `name` plus every non-`ignore_user_permissions` Link field with rules → `field IN (docs)` when strict, otherwise `IfNull(field,'') == '' OR field IN (docs)` (1570-1576); plus hook conditions `permission_query_conditions[doctype] + ["*"]` and Server-Script `permission_query` (1679-1707); shared docs OR-ed in. The field list is restricted by `get_permitted_fields` (`frappe/model/__init__.py@version-16:217-262`: select-only users get `default_fields + search_fields`). `frappe.model.db_query.DatabaseQuery` (1041-1197) implements the same rules for callers that still use it.

### 1.9 System Manager
Not special inside `has_permission`; it matters through (a) standard DocPerm rows (SM has rows on Comment, Version, Custom DocPerm, Property Setter, User Permission, DocShare, Role, User…), (b) `frappe.only_for("System Manager")` gates (permission_manager, `add_user_permissions`, `clear_user_permissions`, `check_applicable_doc_perm`, `get_user_permission_list`, `get_events(user≠caller)`), (c) `can_import`/`can_export` shortcuts (648-665), (d) hooks that whitelist SM (Document Follow, Communication, Notification Settings), (e) `check_app_permission` = System User **and** System Manager (962-966), (f) `update_comment_publicity`. A non-Administrator SM is additionally hidden the custom-User-Type roles in the RPM (§1.5).

---

## 2. Permission hooks with exact condition code (`frappe/hooks.py@version-16:116-164`; ERPNext/HRMS: none)

| DocType | `permission_query_conditions(user)` (list filter) | `has_permission(doc, ptype, user)` (document check) |
|---|---|---|
| **ToDo** (`todo.py:149-172`) | `todo_roles = set(get_doctype_roles("ToDo")) - set(AUTOMATIC_ROLES)`; any of them held → `None` (no filter); else `` (`tabToDo`.allocated_to = {user} or `tabToDo`.assigned_by = {user} or `tabToDo`.owner = {user}) `` | same role test with `get_doctype_roles("ToDo", ptype)` → True; else `doc.allocated_to == user or doc.assigned_by == user or doc.owner == user` |
| **Comment** (`comment.py:125-169`) | Administrator `""`; else `` (`tabComment`.`reference_doctype` IS NULL OR `tabComment`.`reference_doctype` = '' OR `tabComment`.`reference_doctype` IN ('Task','Project',…readable doctypes)) `` | `if ptype != "read": return True`; read → `frappe.has_permission(reference_doctype, "read", doc=reference_name, user)` following Comment→Comment chains (max 10) |
| **Note** (`note.py:74-82`) | `` (`tabNote`.owner = {user} or `tabNote`.public = 1) `` | `bool(doc.public or doc.owner == user)` |
| **Event** (`event.py:286-308`) | `` (`tabEvent`.`event_type`='Public' or `tabEvent`.`owner`={user}) [or `tabEvent`.`name` in (shared…)] or exists (select 'x' from `tabEvent Participants` ep where ep.parent=`tabEvent`.name and ep.email={user}) `` | Public or owner → True; participant by email → False for `write/create/delete`, True otherwise; else False |
| **File** (`file.py:1020-1110`) | no `Desk User` role → `` `tabFile`.`owner` = {user} ``; else `(is_private = 0) OR (attached_to_doctype IS NULL AND owner = user) OR attached_to_doctype IN (readable) OR per-doctype EXISTS(owner/user-permission scoped) [OR shared names]` | Administrator True; public & read/select True; owner True; DocShare True; attached → ref doc `has_permission("write")` for write/create/delete else `"read"`; else False |
| **Communication** (`communication.py:495-530`) | SM/Super Email User → None; users with `User Email` accounts → `` `tabCommunication`.email_account in (…) ``; else `` `tabCommunication`.communication_medium!='Email' `` | read → `frappe.has_permission(reference_doctype, "read", doc=reference_name)`; other ptypes True |
| **User** (`user.py:1324-1337`) | `` (`tabUser`.name not in ('Guest', 'Administrator')) `` (Administrator `""`) | non-Administrator and `doc.name in ("Guest","Administrator")` → False |
| **Notification Log** (`notification_log.py:104-117`) | `` (`tabNotification Log`.for_user = {user}) `` | `user == "Administrator" or doc.for_user == user` |
| **Notification Settings** (`notification_settings.py:160-186`) | SM → `` (`tabNotification Settings`.name != 'Administrator') ``; else `` (`tabNotification Settings`.name = {user}) `` | Administrator all; SM all but Administrator; else `doc.name == user` |
| **Kanban Board** (`kanban_board.py:255-272`) | `` (`tabKanban Board`.private=0 or `tabKanban Board`.owner={user}) `` | `doc.private == 0 or user == "Administrator" or user == doc.owner` |
| **Tag Link** (`tag_link.py:35-45`) | `` `tabTag Link`.`document_type` in (readable doctypes) `` (`" 1 = 0 "` when none) | — |
| **Document Follow** (`document_follow.py:8-24`) | SM → None; else `` `tabDocument Follow`.`user` = {user} `` | SM or `doc.user == user` |
| **Version** | — (none) | — (none): any role with read lists all Versions |
| **Project, Task, Timesheet, Project Update, Employee, Activity Type …** | **none** in `erpnext/hooks.py@version-16` (only `has_upload_permission["Employee"]`, line 337: own `user_id` may upload to own Employee, `employee.py:554-559`) | none |

ERPNext controller-level checks that matter: `Task.validate_web_form_project_permission` only applies when `frappe.flags.in_web_form` (`erpnext/projects/doctype/task/task.py@version-16:432-445`); `get_cost_center_name(project)` needs `select` on Project (`project.py:544-547`); timesheet helpers check `read` on Timesheet and `select` on Activity Type/Employee (`timesheet.py:538-550`).

---

## 3. User types

- `AUTOMATIC_ROLES = ("Guest", "All", "Desk User", "Administrator")` (`permissions.py:33-40`). `get_roles(user)` (542-576): `Has Role` rows of the User (excluding automatic roles) + `["All","Guest"]` + **`"Desk User"` only `if is_system_user(user)`** = `User.user_type == "System User"` (566-567, 914-915). "Desk User" (`SYSTEM_USER_ROLE`) is therefore derived from `user_type`, never from Has Role, although a Role record named "Desk User" exists (created by `make_module_and_roles`, `doctype.py:2006-2014`).
- `User.validate` → `set_system_user()` (`user.py@version-16:226-267, 413-424`): for the standard types `user_type = "System User" if self.has_desk_access() else "Website User"`; `has_desk_access` = count of assigned roles with `Role.desk_access = 1` (441-450). Non-standard User Types (hrms "Employee Self Service") instead reset the roles to the type's single role (426-439). `Role.on_update` re-evaluates every holder when `desk_access` flips (`role.py:67-88`); `User.on_update` kills sessions when `user_type` changes (367-368). LSF: `frappe.core.doctype.user.user.get_roles` is absent; v16 HEAD offers `get_current_user_roles()` (953-960) — verify on 16.31.
- **Must a Projects User be a System User?** Effectively yes: "Projects User"/"Projects Manager" are created with `desk_access=1` (`doctype.py:2010-2012`, default of `Role.desk_access`), so saving a User holding either role makes it a System User. Only if an admin turns `desk_access` off on the role do holders become Website Users (and lose everything below).
- What "Desk User" gates for us: Event write/create (Desk User row), Note create/edit own, Kanban Board, Document Follow create, Role/User `select` (so `search_link` on User), File listing beyond own files (`file.py:1065-1066`), upload of arbitrary MIME types (`handler.py:214-217`), `check_app_permission` (apps screen), mentions (`notify_mentions` requires `user_type="System User"`, `notifications.py:455-462`). Website Users still call `/api/method` and `/api/resource` (no user-type gate in `frappe/api/v1.py@version-16`; `auth.py:197-200` only sets a `system_user=no` cookie and answers "No App" at login) but have roles `All` + `Guest` + their explicit roles, so they can read Task/Project only through roles like Projects User — and such a role flips them back to System User on the next User save.
- "Employee" role (standard JSON grep, §4): Project `select` + report/export/share/print/email, Task `select`, Timesheet read/write/create (no delete/submit), Activity Type read, Employee read/report/print/email. `validate_employee_role` (hooked on `User.validate` by both erpnext and hrms, `employee.py:349-364`) **removes the Employee and Employee Self Service roles from any user without an Employee record whose `user_id` is that user** (msgprint "Removed Employee role as there is no mapped employee"). There is no Employee permission hook in v16; "own employee only" comes from User Permissions on Employee (the 37 live rows; hrms adds them for ESS users via `apply_permissions_for_non_standard_user_type`, `user_type.py:264-303`).

---

## 4. Where "Projects Manager" / "Projects User" come from, and every doctype that grants them

Origin: `make_module_and_roles` (`frappe/core/doctype/doctype/doctype.py@version-16:1976-2014`), run when a DocType is synced: `roles = [p.role for p in doc.get("permissions") or []] + list(AUTOMATIC_ROLES)` → for each missing role `Role(role_name=role, desk_access=1)` inserted with `ignore_permissions`. No fixture names them: `erpnext/setup/install.py@version-16` only creates "Analytics"/"Accounts Manager" explicitly and sets `desk_access=0` for Customer/Supplier (278-281); `erpnext/setup/setup_wizard/operations/install_fixtures.py` has no Role records; hrms creates only "Employee Self Service" (`is_custom=1`, `desk_access=1`, `hrms/setup.py:690-694`). So both roles have `is_custom=0`, `desk_access=1`.

Grep of every `*.json` under `doctype/` in the three version-16 tarballs (frappe: 0 hits, hrms: 0 hits):

| DocType (erpnext) | Projects User | Projects Manager |
|---|---|---|
| Project | lvl0 rwcd + report/share/print/email | lvl0 rwcd + report/export/share/print/email; **lvl1** read/write/delete/report/export/share/print/email |
| Task | rwcd + report/share/print/email | **none** |
| Timesheet | rwcd + submit/cancel/amend + report/share/print/email | none |
| Project Update | rwcd + submit + report/export/share/print/email | none |
| Project Type | read + report/export/share/print/email | full (rwcd + report/export/share/print/email) |
| Task Type | read + report/export/share/print/email | full |
| Activity Type | read/write/create + report/share/print/email | none |
| Activity Cost | rwcd + report/export/share/print/email | none |
| Project Template | select + read | select + read/write/create |
| Company | read | none |
| Cost Center, Customer, Sales Order, Department, Holiday List | select | select |
| Employee, Issue | select | none |

Other roles on the three core doctypes (standard JSON): Task — HR User select, HR Manager rwcd+export/share/email, Accounts User/Employee/Manufacturing User select; Project — Desk User lvl1 read/report, Employee select+report/export/share/print/email, HR User/HR Manager and ~18 other roles select; Timesheet — Manufacturing User full, Employee rwc, Accounts User full (+lvl1 read/write), HR User (no delete), HR Manager full. **The live "HR User / HR Manager rwcd on Task and Project" rows are not standard: `hrms/setup.py@version-16:873-901 add_default_hr_permissions` adds them at HRMS install via `add_permission` + `update_permission_property` ("Project and Task perms are needed for the Employee Onboarding / Separation flow … assign_to.add() does a read check on Task, and on_cancel deletes the Project and its Tasks")** — this, plus the ESS User Type (`select` rows on Task/Project, Timesheet full), is why the 20 Custom DocPerm rows exist.

---

## 5. THE PLAN (Setup wizard, run by a System Manager)

Conventions: every call is `POST /api/method/<dotted.path>` with a JSON body; `PM = frappe.core.page.permission_manager.permission_manager`; values as strings `"1"`/`"0"` (the RPC compares strings in its guards). All PM/User-Permission RPCs and Property Setter/Custom DocPerm/User Permission CRUD require **System Manager** (`only_for`, DocPerm rows). Never insert Custom DocPerm rows via `/api/resource` (§1.4/§1.5): on ToDo, Version, Event, Note, Comment, Project Update, Activity Type that would wipe the `All`/`Desk User`/`System Manager` rows; `PM.add`/`PM.update` copy them first.

### 5.0 Read before write
`PM.get_permissions({"doctype": "Task"})`, same for Project, Timesheet, Project Update, Activity Type, Event, Note, ToDo, Version, Comment → rows `{role, permlevel, if_owner, read, write, …}` (Custom DocPerm if any, else DocPerm; `is_custom=1` roles hidden unless Administrator). Skip any `update` whose target value already holds. Show HR User / HR Manager rows and let the admin decide (reducing them breaks the hrms onboarding flow).

### 5.1 Task — Projects User read-only; Projects Manager full (new row)
```
PM.add    {"parent":"Task","role":"Projects Manager","permlevel":0}            # read=1, export=1 by default
PM.update {"doctype":"Task","role":"Projects Manager","permlevel":0,"ptype":"write","value":"1"}
PM.update {… "ptype":"create","value":"1"}   {… "ptype":"delete","value":"1"}
PM.update {… "ptype":"report","value":"1"}   {… "ptype":"share","value":"1"}   {… "ptype":"print","value":"1"}   {… "ptype":"email","value":"1"}
(optional) {… "ptype":"import","value":"1"}                                   # Task allow_import=1; needs create
PM.update {"doctype":"Task","role":"Projects User","permlevel":0,"ptype":"write","value":"0"}
PM.update {… "Projects User" … "ptype":"create","value":"0"}   {… "ptype":"delete","value":"0"}
```
Keep report/share/print/email (already 1 in the live row); `select` stays 0 (read implies select). Task is not submittable → no ordering constraints.

### 5.2 Project — both permlevels
```
PM.update {"doctype":"Project","role":"Projects User","permlevel":0,"ptype":"write","value":"0"}
PM.update {… "ptype":"create","value":"0"}   {… "ptype":"delete","value":"0"}
if get_permissions shows a row (role="Projects User", permlevel=1):  PM.remove {"doctype":"Project","role":"Projects User","permlevel":1}   # or update write→"0"
verify Projects Manager lvl0 rwcd+report/export/share/print/email and lvl1 read/write (live: present) — fill gaps with PM.update
leave "Desk User" lvl1 read (members need it to read `users`) and "Employee"/ESS rows alone
```

### 5.3 Project Update (submittable; first call copies the single standard row)
```
PM.update {"doctype":"Project Update","role":"Projects User","permlevel":0,"ptype":"submit","value":"0"}   # BEFORE write (submit needs write)
PM.update {… "ptype":"write","value":"0"}   {… "ptype":"create","value":"0"}   {… "ptype":"delete","value":"0"}
PM.add    {"parent":"Project Update","role":"Projects Manager","permlevel":0}
PM.update {… "Projects Manager" …} write "1", create "1", delete "1", submit "1" (after write), cancel "1" (after submit), amend "1", report "1", share "1", print "1", email "1"
```

### 5.4 Timesheet — members create/write own; managers full
```
PM.update {"doctype":"Timesheet","role":"Projects User","permlevel":0,"ptype":"cancel","value":"0"}   # cancel before submit
PM.update {… "ptype":"amend","value":"0"}
PM.update {… "ptype":"submit","value":"0"}      # OPTION A (draft only). OPTION B: keep submit "1" so members can submit their own sheets — only submitted
                                                 # timesheets feed Task/Project actual_time and a completed=1 row marks the Task Completed (LSF)
PM.update {… "ptype":"delete","value":"0"}
PM.update {"doctype":"Timesheet","role":"Projects User","permlevel":0,"ptype":"if_owner","value":"1"}   # also forces report="0" (PM.update:153-154)
PM.add    {"parent":"Timesheet","role":"Projects Manager","permlevel":0}
PM.update {… "Projects Manager" …} write "1", create "1", delete "1", submit "1", cancel "1", amend "1", report "1", share "1", print "1", email "1"
```
Effect for a member (§1.3): `create` unconditional; `read`/`write` (and submit if kept) only on `owner = user`; the list query adds `owner = user` (requires_owner_constraint) so members see only their own timesheets. **Caveat**: a member who also holds `Employee` (standard rows: read/write/create without if_owner) or HR roles is not owner-restricted (`has_permission_without_if_owner_enabled`); the wizard must display that.

### 5.5 Masters, Event, Note, Version, ToDo (Projects Manager)
```
Project Type, Task Type: standard already grants Projects Manager full → no call (optionally PM.get_permissions to confirm)
Activity Type:  PM.add {"parent":"Activity Type","role":"Projects Manager","permlevel":0}; PM.update write/create/delete/report/share/print/email "1"
Event:          PM.add {"parent":"Event","role":"Projects Manager","permlevel":0}; PM.update write/create/delete/report/share/print/email "1"
                (Desk User already gives every System User write/create; delete is the only new right; Private events stay owner/participant-only via the hook)
Note:           PM.add {"parent":"Note","role":"Projects Manager","permlevel":0}; PM.update write/create/delete/report/share/print/email "1"
                PM.add {"parent":"Note","role":"Projects Manager","permlevel":1}; PM.update {"doctype":"Note","role":"Projects Manager","permlevel":1,"ptype":"write","value":"1"}
                (level 1 = `public`/`notify_*`; level-0 row must exist first; the Note hook still hides other users' private notes)
Version:        PM.add {"parent":"Version","role":"Projects Manager","permlevel":0}            # read (+export default); optionally report "1"
ToDo:           PM.add {"parent":"ToDo","role":"Projects Manager","permlevel":0}               # read only
```

### 5.6 Does Projects Manager `read` on ToDo bypass ToDo's permission query? — **Yes.**
`todo.py@version-16:149-161`: `todo_roles = frappe.permissions.get_doctype_roles("ToDo")` (= roles of `meta.permissions` rows with `read`, now `All`, `System Manager`, `Projects Manager`), `todo_roles = set(todo_roles) - set(AUTOMATIC_ROLES)` → `{"System Manager","Projects Manager"}`; `if any(check in todo_roles for check in frappe.get_roles(user)): return None` → no list condition: a manager lists every ToDo on the site. `has_permission` (164-172) uses `get_doctype_roles("ToDo", ptype)`: with `read` only, managers read any ToDo but `write`/`delete` on other people's ToDos still require `allocated_to/assigned_by/owner == user` (give `write` too if the SPA edits ToDo rows directly; `assign_to.*` never needs it). Members keep the own/assigned filter. For the SPA this means: managers can query `/api/resource/ToDo?filters=[["reference_type","=","Task"]]` across tasks; members must take assignees from `Task._assign` or docinfo.

### 5.7 Comments for a read-only member
`frappe.desk.form.utils.add_comment` (`form/utils.py@version-16:26-49`): `reference_doc = frappe.get_lazy_doc(reference_doctype, reference_name, check_permission=True)` — the default permtype of `Document.check_permission` is `read` (`document.py:398`) — then `comment.insert(ignore_permissions=True)`. **No Comment DocPerm is needed**; read on the Task suffices (also for mentions → Notification Log "Mention"). Reading comments: docinfo `comments` (§1.4 of frappe-doctypes.md), not `/api/resource/Comment` (SM/Website Manager only). Editing own: `update_comment(name, content)` → `frappe.session.user in ["Administrator", doc.owner]` + read on the reference → allowed. Deleting own: no RPC; `frappe.client.delete("Comment", name)` → `doc.check_permission("delete")` → Comment hook returns True for non-read ptypes (`comment.py:127-128`) → role perms → **members cannot delete** (managers neither unless given a Comment row). Options: (a) "delete" = `update_comment(name, "")`/a tombstone text; (b) `PM.add {"parent":"Comment","role":"Projects User","permlevel":0}` + `PM.update … "if_owner","1"` + `… "write","1"` + `… "delete","1"` → own-comment delete (and `GET /api/resource/Comment` limited to own rows by the owner constraint); (c) `PM.add {"parent":"Comment","role":"Projects Manager","permlevel":0}` + write/delete "1" → managers moderate any comment. `update_comment_publicity` stays owner/SM.

### 5.8 What the "Desk User" rows on Project mean for members
Only a **permlevel-1 read (+report)** row (§1.7, standard JSON and live). It cannot grant access to a Project (level-0 rights come from Projects User/Manager); it lets every System User who already reads a Project also read `users`/`copied_from` (`apply_fieldlevel_read_permissions` keeps them; `has_child_permission` accepts `Project User` listings). Members still cannot change `users` (reset by `validate_higher_perm_levels`). Removing that row would blank the member list in the SPA for members; keep it.

### 5.9 Property Setter: `track_changes` on Task and Project
`POST /api/resource/Property Setter` (System Manager) — one per doctype:
```json
{"doctype_or_field":"DocType","doc_type":"Task","field_name":null,"property":"track_changes","property_type":"Check","value":"1","is_system_generated":0}
{"doctype_or_field":"DocType","doc_type":"Project","field_name":null,"property":"track_changes","property_type":"Check","value":"1","is_system_generated":0}
```
Resulting names `Task-main-track_changes` / `Project-main-track_changes` (`property_setter.py:34-37`); identical to what Customize Form writes (`customize_form.py:540-563`, `doctype_properties["track_changes"]="Check"` 744). `validate` deletes any older setter for the same property and runs **`frappe.clear_cache(doctype=self.doc_type)`** (39-45) → `clear_doctype_cache` + `reset_metadata_version` (`cache_manager.py:297-308`); `Meta.apply_property_setters` then sets `meta.track_changes = 1` on the next meta load (`meta.py:443-444`). **No cache RPC is needed**: `frappe.clear_cache` is not whitelisted (it is `frappe.cache_manager.clear_cache` imported into `frappe`, `frappe/__init__.py:1590`; nothing in `cache_manager.py` is whitelisted); `frappe.sessions.clear` (`sessions.py:29-34`) is whitelisted but only clears the caller's user cache. From then on every `save` of a Task/Project writes a Version (`document.py:1591-1614`), docinfo returns `versions`, and Document Follow becomes possible (`_follow_document` requires `track_changes`). Existing documents get no retroactive Version. Idempotency: `GET /api/resource/Property Setter/Task-main-track_changes` (404 → create). To undo: `DELETE /api/resource/Property Setter/Task-main-track_changes` (cache cleared in `on_trash`).

### 5.10 Optional per-project member restriction (User Permissions)
Add (System Manager): `POST /api/method/frappe.core.doctype.user_permission.user_permission.add_user_permissions` with
```json
{"data": {"user": "member@mannarubber.com", "doctype": "Project", "docname": "PROJ-0001", "is_default": 0, "hide_descendants": 0, "apply_to_all_doctypes": 1, "applicable_doctypes": []}}
```
→ inserts one `User Permission {user, allow: "Project", for_value: "PROJ-0001", apply_to_all_doctypes: 1}` (`user_permission.py:286-351`), returns 1 (0 if it already existed); repeat per allowed project. Effect (§1.6/§1.8): Project list/doc limited to the allowed names; Task list `(ifnull(project,'')='' OR project IN (…))`, Timesheet via `parent_project` and `Timesheet Detail.project`, Project Update via `project`; `has_user_permission` denies documents linked to other projects (non-owner → `{}`: not even read). With System Settings **`apply_strict_user_permissions=1`** the empty-link escape disappears: Tasks with no `project` become invisible to restricted members (list: `project IN (…)` only; doc: `str(None) not in allowed_docs` → False), and child rows are checked too. Default is 0 (LSF does not report it — read `frappe.client.get_single_value("System Settings","apply_strict_user_permissions")` in the wizard). Narrower variant: `"apply_to_all_doctypes": 0, "applicable_doctypes": ["Project","Task","Timesheet"]` → one row per doctype with `applicable_for` set (the Project list itself is only filtered when `applicable_for == "Project"` is present).
List the app's rows: `GET /api/resource/User Permission?filters=[["user","=",u],["allow","=","Project"]]&fields=["name","for_value","applicable_for","apply_to_all_doctypes","is_default"]&limit_page_length=0`. Remove: `DELETE /api/resource/User Permission/<name>` per row (`on_trash` clears `user_permissions[user]` cache, 42-44). Do **not** use `clear_user_permissions(user, "Project")` unless you accept deleting Project rows other tools created, and never touch rows with `allow` ≠ "Project" (the 37 Company/Employee/CMMS Plant rows). Interplay: a member restricted to Company X (existing rows) only sees Tasks/Projects whose `company` is X or empty — the app copies `company` from the project (LSF §Consequences 5), so cross-company projects would vanish for such members; Employee-restricted members only see Timesheets of their own Employee (`Timesheet.employee` link), which is the intended ERPNext behaviour. `is_default` must stay 0 unless only one project is allowed (overlap validation 64-79).

### 5.11 Sequence summary and who runs it
1. Pre-flight (SM): `PM.get_permissions` for the 10 doctypes; `frappe.client.get_single_value("System Settings","apply_strict_user_permissions")`; `GET Property Setter` ×2.
2. 5.1 Task → 5.2 Project → 5.3 Project Update → 5.4 Timesheet → 5.5 Activity Type/Event/Note/Version/ToDo → (5.7 optional Comment rows).
3. 5.9 Property Setters ×2.
4. 5.10 User Permissions (optional, per member/project).
5. Post-check as a member (§6). No cache calls. Every step is idempotent (`add` no-ops on existing rows; `update` is a plain set; Property Setter insert replaces).

---

## 6. Self-detecting read-only mode in the SPA (no role reading required)

`POST /api/method/frappe.client.get_doc_permissions {"doctype":"Task","docname":"TASK-2026-00001"}` → `{"message": {"permissions": {...}}}` (`client.py:335-343`) — the same dict as `getdoc` docinfo `permissions` (`load.py:125`) and `frappe.permissions.get_doc_permissions` (§1.2). Keys: `select, read, write, create, delete, submit, cancel, amend, print, email, report, import, export, share` (0/1), `if_owner` (dict of owner-only rights, usually `{}`), `has_if_owner_enabled` (bool). After the plan:

| Caller | Task (any) | Project (any) | Own Timesheet | Other's Timesheet |
|---|---|---|---|---|
| Projects User only | `read 1, write 0, create 0, delete 0, report 1, share 1, print 1, email 1, export 0, select 0, submit 0, cancel 0, amend 0, import 0, if_owner {}, has_if_owner_enabled false` | same | `read 1, write 1, create 1, delete 0, submit (A:0 / B:1), …, if_owner {read:1, write:1, submit…}, has_if_owner_enabled true` | `read 0, write 0, …` (never reached: `getdoc` already fails) |
| Projects Manager (+User) | `read 1, write 1, create 1, delete 1, report 1, share 1, print 1, email 1, export 1, import (as set), submit 0, cancel 0, amend 0` | same (+ lvl1 is not reflected here; permlevel access shows up as `users` being present in `getdoc`) | all 1 incl. submit/cancel/amend | same |
| any user + HR User/HR Manager | write 1 (live HR rows) — the wizard must warn | | | |
| DocShare write recipient | `frappe.client.has_permission(...,"write")` → true via `false_if_not_shared`; `get_doc_permissions` itself does **not** include shares | | | |

`frappe.client.has_permission(doctype, docname, perm_type)` (`client.py:324-332`) returns the single bool including the share fallback and `select→read`. Rules of thumb for the SPA: read-only mode ⇔ `permissions.write == 0` on a sample Task (or on the task being viewed); "can create tasks" ⇔ `create == 1` on any task the user can read (`create` is never owner-restricted); for a new document use any readable docname of the same doctype. Keep `docinfo.permissions` from `getdoc` as the per-document truth (it also reflects User Permissions: a document outside the member's allowed projects returns `{}` or raises on `getdoc`). Roles are not needed; if wanted, `frappe.core.doctype.user.user.get_current_user_roles` exists on v16 HEAD (verify on 16.31; `GET /api/resource/User/<me>` works through the self-DocShare `user.py:452-458`, but `roles` is permlevel 1 and `getdoc` strips it for non-System-Managers).

---

## 7. Unverified / assumptions
1. The live site runs 16.31; everything is read from branch HEAD 16.52. Items most likely to differ: `frappe.client.get_doc_permissions`, `get_current_user_roles`, `permission_manager.update`'s `if_owner` argument (if absent on 16.31, set `if_owner` with `update(..., ptype="if_owner", value="1")` which is the historic path anyway), the query Engine.
2. The exact set of live Custom DocPerm rows (LSF lists 18 of the 20) — `PM.get_permissions` as Administrator shows all; as a plain System Manager the `is_custom=1` "Employee Self Service" rows are hidden (§1.5).
3. `frappe.get_lazy_doc(..., check_permission=True)` mapping `True` to permtype `read` was inferred from `Document.check_permission`'s default and from `check_write_permission` passing the string `"write"`; `frappe/__init__.py get_lazy_doc` itself was not read.
4. `user_cache_keys` contents (whether `clear_user_cache()` drops the `roles` and `user_permissions` hashes) were not read; the plan does not depend on it because Custom DocPerm changes clear the doctype meta directly.
5. `frappe/api/v1.read_doc` field-level stripping (whether `/api/resource/User/<me>` exposes `roles` to non-SMs) was not read beyond lines 74-80.
6. Whether 16.31 already contains hrms `add_default_hr_permissions` with the Project/Task block (the live rows suggest yes).
7. System Settings `apply_strict_user_permissions` value on the live site is unknown.
