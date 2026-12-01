# Frappe v16 API core — playbook for the PM SPA

Sources: `github.com/frappe/frappe` branch **version-16** (HEAD = `__version__ = "16.52.0"`, `frappe/__init__.py@version-16`), diffed against tag **v16.31.0** (the live site). Tags between: v16.32.0 33.0 33.1 34.0 35.0 35.1 36.0 36.1 49.0 50.0 51.0 51.1 52.0. Every fact below is from a fetched file, cited as `path@version-16`; "≥16.xx" marks behaviour the live 16.31 site does NOT have yet (bisected per tag). Live-verified facts live in `docs/LIVE_SITE_FACTS.md`.

## 0. Request pipeline (what happens to every call)

| Step | Behaviour | Source |
|---|---|---|
| Site resolution | `X-Frappe-Site-Name` header, else `Host` → the proxy must send the site host (or that header) upstream | `frappe/app.py@version-16` `init_request` |
| Body size | `request.max_content_length = conf.max_file_size or 25 MB`; only `/api/method/upload_file*` paths get `get_max_file_size()` (System Settings `max_file_size` MB → conf → 25 MB) | `app.py` `init_request`; `frappe/core/api/file.py` `get_max_file_size` |
| Arg parsing | **JSON body (`Content-Type: application/json`) replaces the whole arg set — query-string params are ignored**; otherwise `request.args` + `request.form` merged (strings only; repeated keys → first value); a JSON *list* body lands in `form_dict.data`; invalid JSON → `DataError` 417 | `app.py` `make_form_dict` |
| Auth order | `HTTPRequest()`: cookies → `LoginManager` (login if path `== /api/method/login` or `cmd=login`, else resume `sid` cookie / `sid` form param) → `validate_csrf_token()` → cookies re-emitted; **then** `validate_auth()` (Authorization `Basic`/`token api_key:api_secret`, `Bearer` OAuth) | `frappe/auth.py` `HTTPRequest.__init__`, `validate_auth`; `app.py` `application` |
| Client IP | first entry of `X-Forwarded-For` (login-failure lock-out is keyed per IP → forward the real client IP through the proxy) | `auth.py` `set_request_ip`, `get_login_attempt_tracker` |
| Routing | `/api/method/<dotted>` → `handler.handle()`; `/api/resource/...` v1; `/api/v1/...` = v1; `/api/v2/...` v2; a bare `cmd=` param still works but logs a v17 deprecation | `frappe/api/__init__.py` `API_URL_MAP`; `app.py` |
| Whitelist check | `is_whitelisted(method)` (guest/non-guest) + `is_valid_http_method` (verb not in the function's `methods=[...]` → `PermissionError` 403 "Not permitted") | `frappe/__init__.py` `is_whitelisted`; `frappe/handler.py` `is_valid_http_method` |
| Call | `frappe.call(fn, **form_dict)` → unknown kwargs silently dropped (unless fn has `**kwargs`); `ignore_permissions` and `flags` always stripped | `frappe/__init__.py` `get_newargs` |
| Commit | **Only POST/PUT/DELETE/PATCH commit; GET is rolled back** (a whitelisted GET that writes persists nothing) | `app.py` `sync_database`; `auth.py` `UNSAFE_HTTP_METHODS` |
| Response | v1: return value → `message`; `Cache-Control: no-store` default; headers `X-Frappe-Request-Id`, `X-RateLimit-*` (if site limiter on); cookies flushed unless `Cache-Control: public` | `handler.py` `handle`; `app.py` `process_response` |
| Session touch | `session.update()` after response; DB write only every `min(expiry/2, 600)` s | `app.py` `sync_database`; `frappe/sessions.py` `Session.update` |
| API log | if System Settings `log_api_requests`: one `API Request Log` per `/api` call | `frappe/api/__init__.py` `handle` |

## 1. Login, session, logout

### 1.1 `POST /api/method/login`
| Item | Fact | Source |
|---|---|---|
| Trigger | `LoginManager.__init__`: `form_dict.cmd == "login"` **or** `request.path == "/api/method/login"` (any verb; `/api/v2/method/login` does **not** trigger it unless `cmd=login` is sent — v2's `login()` is a no-op) | `auth.py` `LoginManager.__init__`; `frappe/api/v2.py` `login` |
| Fields | `usr`, `pwd` (form-encoded or JSON); 2FA: `otp` + `tmp_id`; `pwd` ≤ 512 chars | `auth.py` `authenticate`, `MAX_PASSWORD_SIZE`; `frappe/twofactor.py` `get_cached_user_pass` |
| `usr` | email, or mobile / username when System Settings `allow_login_using_mobile_number` / `allow_login_using_user_name` (resolved by `User.find_by_credentials`) | `auth.py` `authenticate`; `frappe/www/login.py` `get_context` |
| Success body (System User) | `{"message":"Logged In","home_page":"/desk","full_name":"First Last"}` (+`redirect_to` if cached) | `auth.py` `set_user_info` |
| Success body (Website User) | `{"message":"No App","home_page":"<default path or /home>", "full_name":...}` | `auth.py` `set_user_info` |
| Forced password reset | HTTP 200 `{"message":"Password Reset"}`, **no session** (16.31 also returned `redirect_to`; HEAD emails the link) | `auth.py` `login`; diff v16.31.0→HEAD |
| 2FA enabled | HTTP 200 with `verification` + `tmp_id`, no session; repeat with `tmp_id`+`otp` | `twofactor.py` `authenticate_for_2factor` |
| Failure | HTTP **401** `AuthenticationError`; body keeps `"message"`: `Incomplete login details` / `Invalid login credentials` / `User disabled or missing` / `Login with username and password is not allowed.`; cookies cleared; an Activity Log "Failed" row is committed | `auth.py` `fail`, `authenticate`; `app.py` `handle_exception` |
| Lock-out | System Settings `allow_consecutive_login_attempts` (0 = off) / `allow_login_after_fail` s; tracked per IP **and** per user; raises `SecurityException` → HTTP **500**, `_server_messages` "Your account has been locked and will resume after N seconds" | `auth.py` `get_login_attempt_tracker`, `LoginAttemptTracker`; `frappe/exceptions.py` (no status attr) |
| Side effects | `User.last_login/last_ip/last_active` updated; `on_login`, `on_session_creation` hooks | `sessions.py` `Session.start`, `update_user_metadata` |

curl: `curl -i -c jar -X POST https://site/api/method/login -H 'Content-Type: application/json' -d '{"usr":"me@x.com","pwd":"***"}'`

### 1.2 Cookies set (all host-only, no `Domain`, path `/`; values URL-quoted)
| Cookie | Value | HttpOnly | Secure | SameSite | Max-Age |
|---|---|---|---|---|---|
| `sid` | 56-hex session id | **yes** | `request.scheme == "https"` | Lax | `session_expiry` seconds (default 864000 = 240 h), **re-sent on every request** (sliding) |
| `system_user` | `yes`/`no` | no | same | Lax | session cookie |
| `full_name`, `user_id`, `user_image`, `user_lang` | display data (`user_id` = `me%40x.com`) | no | same | Lax | session cookie, only re-sent when changed |

Source: `auth.py` `CookieManager.set_cookie/init_cookies/flush_cookies`, `set_user_info`. Logout/expiry deletes all six (`expires` = yesterday) — `auth.py` `clear_cookies`.

### 1.3 Session expiry
| Rule | Source |
|---|---|
| Idle timeout = System Settings `session_expiry` `"HH:MM:SS"`, default `"240:00:00"`; compared with `data.last_updated` (cache) or `Sessions.lastupdate` (DB); optional absolute `session_end` | `sessions.py` `get_expiry_period`, `get_session_data_from_cache`, `get_session_data_from_db` |
| `last_updated` refreshed by `Session.update()` only when `time_diff > min(expiry/2, 600)` s → activity keeps the session alive | `sessions.py` `Session.update` |
| Expired or unknown `sid` → request continues as **Guest**, `response["session_expired"] = 1`, cookies deleted | `sessions.py` `get_session_record` |
| Multiple sessions allowed unless conf/System Settings `deny_multiple_sessions` (then `User.simultaneous_sessions` kept) | `auth.py` `clear_active_sessions`; `sessions.py` `get_sessions_to_clear` |
| Scheduler deletes expired rows (`clear_expired_sessions`) | `sessions.py` |

### 1.4 Who am I / logout
| Call | Behaviour | Source |
|---|---|---|
| `GET /api/method/frappe.auth.get_logged_user` | `{"message":"me@x.com"}`; **not** `allow_guest` → good session probe | `auth.py` `get_logged_user` |
| Guest, no `sid` cookie | HTTP **403** `PermissionError`, `_server_messages` → `<details><summary>You are not permitted to access this resource. Login to access</summary>Function … is not whitelisted.</details>` title "Method Not Allowed" | `frappe/__init__.py` `is_whitelisted` |
| Expired/invalid `sid` | **≥16.50**: HTTP **401** `{"exc_type":"SessionExpired","session_expired":1}` (no `_server_messages`); **16.31–16.49**: HTTP 403 `PermissionError` as above **plus** `"session_expired":1` | `is_whitelisted` diff v16.31.0→HEAD (first tag v16.50.0) |
| `POST /api/method/logout` (`allow_guest`, POST only) | deletes session, deletes the six cookies, re-logs as Guest; body per code path `{"message":"No App","home_page":"…","full_name":"Guest"}` | `handler.py` `logout`; `auth.py` `logout`, `login_as_guest`, `set_user_info` |
| `POST /api/v2/method/logout` | same | `api/v2.py` `url_rules` |

Rule for the SPA: treat `status == 401 || body.session_expired` as "logged out"; never key on 403 alone.

## 2. CSRF

Exact logic (`frappe/auth.py@version-16` `HTTPRequest.validate_csrf_token`):
```python
if (not frappe.request
    or frappe.request.method not in UNSAFE_HTTP_METHODS          # POST PUT DELETE PATCH only
    or frappe.conf.ignore_csrf
    or not frappe.session
    or not (saved_token := frappe.session.data.csrf_token)      # session never got a token → skip
    or ((frappe.get_request_header("X-Frappe-CSRF-Token") or frappe.form_dict.pop("csrf_token", None)) == saved_token)
    or self.is_allowed_referrer()):                              # Referer/Origin in site_config allowed_referrers
    return
frappe.flags.disable_traceback = True
frappe.throw(_("Invalid Request"), frappe.CSRFTokenError)        # HTTP 400 (exceptions.py), body: exc_type CSRFTokenError + _server_messages "Invalid Request"
```
| Fact | Source |
|---|---|
| Runs inside `HTTPRequest()` **before** `validate_auth()` → an `Authorization` header never bypasses CSRF; what bypasses it is the *cookie session having no token* (Guest session / fresh API-login session) | `auth.py` `HTTPRequest.__init__`; `app.py` `application` |
| Token is generated **only** by `frappe.sessions.get_csrf_token()` → `generate_csrf_token()` (`frappe.generate_hash()`, persisted with `session_obj.update(force=True)`). Only caller in all fetched sources: `frappe/www/desk.py` `get_context` (the `/desk` page; `/app` 301-redirects to `/desk` via `hooks.py` `website_redirects`) | `sessions.py`; `www/desk.py`; `hooks.py` |
| Desk HTML embeds it literally: `frappe.csrf_token = "{{ csrf_token }}";` → scrape with `/frappe\.csrf_token\s*=\s*"([^"]+)"/` | `frappe/www/desk.html@version-16` line 68 |
| Website pages (anything on `templates/base.html`, e.g. `/me`, `/about`, `/login`) replace `<!-- csrf_token -->` with `<script>frappe.csrf_token = "<token>";</script>` but **only read** the session token — a session that never opened `/desk` renders `"None"` | `templates/base.html`; `frappe/website/page_renderers/base_template_page.py` `add_csrf_token` |
| Desk JS sends header `X-Frappe-CSRF-Token: frappe.csrf_token` on every call | `frappe/public/js/frappe/request.js` |
| `boot` JSON does not contain the token; no whitelisted RPC returns it | grep of `frappe/boot.py`, `sessions.py` |

**Recommended client strategy (cookie session behind a proxy that does not expose `/app`/`/desk`):**
1. The SPA's session is created by `/api/method/login` through the proxy → it has **no `csrf_token`** → CSRF is skipped for all its POST/PUT/DELETE. The Desk at the real origin uses a different cookie jar, so the SPA session can never acquire a token unless the SPA itself requests `/desk` (or `/app`) through the proxy. Do not proxy those paths.
2. Still send `X-Frappe-CSRF-Token` when a token is known, and handle `400 + exc_type == "CSRFTokenError"` by (a) if `/desk` is proxied: `GET /desk`, scrape, retry once; (b) otherwise: logout + login (new session, no token).
3. Do not rely on `allowed_referrers`/`ignore_csrf` (site_config edits; availability on Frappe Cloud unverified).

## 3. `frappe.client.*` (`frappe/client.py@version-16`) — exact signatures

Type annotations are enforced by pydantic (§13). Permission column = what the call enforces server-side.

| Function (verbs) | Signature | Permission | Returns (`message`) |
|---|---|---|---|
| `get_list` (any) | `(doctype: str, fields: str\|list[str\|dict]\|None=None, filters: str\|list\|dict\|None=None, group_by: str\|list[str]\|None, order_by: str\|list[str]\|None, limit_start: int\|str\|None, limit_page_length: int\|str=20, parent: str\|None, debug: bool\|int=False, as_dict: bool\|int=True, or_filters: str\|list[list]\|dict\|None, expand: str\|list[str]\|None)` | `select` (implied by `read`) on doctype (+ child via `parent`), field permlevels, user permissions, shares, `permission_query_conditions` hooks | `list[dict]` (`as_dict=0` → `list[list]`); default `fields=["name"]` |
| `get_count` (any) | `(doctype, filters=None, debug=False, cache=False)` (`cache` unused) | as `get_list` | `int` (see §5 `limit` caveat) |
| `get` (any) | `(doctype, name: str\|int\|None=None, filters=None, parent=None)` | `read` on the doc (`doc.check_permission()`), permlevel fields stripped/masked | full `as_dict()` incl. `doctype`, child tables, **nulls included** |
| `get_value` (any) | `(doctype, fieldname: str\|list\|dict, filters=None, as_dict=True, debug=False, parent=None)`; non-JSON string `filters` = name | doctype-level `read` (`frappe.has_permission`) **then** `get_list` rules | dict (`{}` if none) / value / list; singles via `tabSingles` |
| `get_single_value` (any) | `(doctype, field)` | doctype `read` | value |
| `set_value` (POST, PUT) | `(doctype, name: str\|int, fieldname: str\|dict, value: Any\|None=None)` | `write` via `doc.save()` → full lifecycle (`validate`, `before_save`, `on_update`, Version if `track_changes`, realtime) | **whole parent doc** `as_dict()` |
| `insert` (POST, PUT) | `(doc: str\|dict\|None)` → `frappe.get_doc(doc).insert()`; child doc needs `parenttype`,`parent`,`parentfield` → appended to parent, parent saved | `create` (child: parent `write`) | inserted doc `as_dict()` (child: parent doc) |
| `insert_many` (POST, PUT) | `(docs: str\|list[dict]\|None)`; **max 200** ("Only 200 inserts allowed in one request", 417) | `create` each | `list[str]` names |
| `save` (POST, PUT) | `(doc: str\|dict)` → `frappe.get_doc(doc).save()`; without `name`/with `__islocal` → insert | `write` | saved doc `as_dict()` |
| `submit` / `cancel` (POST, PUT) | `(doc)` / `(doctype, name)` | `submit` / `cancel` | doc `as_dict()` |
| `delete` (DELETE, POST) | `(doctype, name)` → `frappe.delete_doc(..., ignore_missing=False)`; child row → removed from parent and parent saved (needs parent `write`, else `DoesNotExistError`) | `delete` (via `frappe.delete_doc`; internals not read) | `null` → body `{}` |
| `bulk_update` (POST, PUT) | `(docs: str)` — **must be a JSON string** of `[{doctype, docname, ...fields}]`; per-doc exceptions swallowed | `write` each | `{"failed_docs":[{"doc":…, "exc": traceback}]}` |
| `rename_doc` (POST, PUT) | `(doctype, old_name, new_name, merge=False)` → `frappe.rename_doc` | (internals not read) | new name `str` |
| `has_permission` (any) | `(doctype, docname: str\|int, perm_type="read")`; `docname=""` → doctype-level check | none | `{"has_permission": bool}` |
| `get_doc_permissions` (any) | `(doctype, docname)` | none (evaluates) | `{"permissions": {read, write, create, delete, submit, cancel, amend, print, email, report, import, export, share, if_owner…}}` |
| `validate_link_and_fetch` (GET, POST) | `(doctype, docname, fields_to_fetch=None, query=None, filters=None, **search_args)` (the v15 `validate_link` name does not exist) | `select` via `search_widget` (+`read` for fetched fields, else msgprint) | `{"name": …, ...fields}` or `{}` |
| `attach_file` (POST, PUT) | `(filename, filedata, doctype, docname, folder, decode_base64=False, is_private=None, docfield=None)`; `filedata` base64 + `decode_base64=1` | `read` on target doc (`get_lazy_doc(check_permission=True)`), **≥16.50 also `write`** (File.validate → `check_write_permission`) | File doc (Document → JSON **without null fields**) |
| `get_time_zone` (any, guest) | `()` | none | `{"time_zone": "Asia/Kolkata"}` |
| `get_password` | System Manager only | | |

### 3.1 Gotchas per call
| Call | Gotcha | Source |
|---|---|---|
| `set_value` | `if not value:` → a falsy `value` (0, "", false, null) makes the server treat `fieldname` as the payload: string → `json.loads` fails → `{fieldname: ""}` (Check/Int/Float then cast `""`→0, Data/Select → "", Date → null). **Always pass `fieldname` as a dict and omit `value`**: `{"doctype":"Task","name":"TASK-1","fieldname":{"status":"Open","priority":"High"}}` | `client.py` `set_value`; `frappe/model/base_document.py` `get_valid_dict` |
| `set_value` | standard fields rejected only when `fieldname` is a *string* in `default_fields + child_table_fields`; a dict key `modified` is applied → compared with DB → `TimestampMismatchError` 417 if stale (usable as optimistic lock) | `client.py`; `frappe/model/document.py` `set_user_and_timestamp`, `check_if_latest` |
| `save` | `_original_modified = doc.modified` from the payload → **`modified` must be present and equal to the DB value**, else 417 `TimestampMismatchError` ("…has been modified after you have opened it"); child tables: payload list is authoritative — rows with `name` updated, without `name` inserted, rows missing from the payload deleted; `name` + `doctype` required | `document.py` `_save`, `check_if_latest`, `update_child_table`; `base_document.py` `update` |
| `insert` | `creation/owner` forced to now/session user; autoname applied; `name` in payload respected only if autoname allows (v2 sets `flags.name_set`; v1/`client.insert` do not) | `document.py` `insert`, `set_user_and_timestamp`; `api/v2.py` `create_doc` |
| `get` | `__onload` absent; `_user_tags/_liked_by/__islocal/__unsaved` only when truthy | `base_document.py` `as_dict` |
| `get_value` | permission is **doctype-level read first** (`frappe.has_permission(doctype)`) → a select-only user gets 403 even where `get_list` works | `client.py` `get_value` |
| `bulk_update` | failures don't roll back earlier docs; prefer sequential `set_value` | `client.py` `bulk_update`; `app.py` `sync_database` |
| wrong verb | e.g. `GET …frappe.client.set_value` → 403 "Not permitted" | `handler.py` `is_valid_http_method` |

### 3.2 curl examples (all through the same-origin proxy, cookie jar `jar`)
```
# list
curl -b jar 'https://site/api/method/frappe.client.get_list?doctype=Task&fields=["name","subject","status","_assign","exp_end_date"]&filters=[["project","=","PROJ-0001"],["status","not in",["Completed","Cancelled"]]]&order_by=exp_end_date%20asc&limit_page_length=0'
# same as JSON POST (cleaner encoding)
curl -b jar -X POST https://site/api/method/frappe.client.get_list -H 'Content-Type: application/json' \
 -d '{"doctype":"Task","fields":["name","subject",{"COUNT":"*","as":"n"}],"filters":{"status":["in",["Open","Working"]]},"group_by":"status","order_by":"n desc","limit_page_length":0}'
# get doc
curl -b jar 'https://site/api/method/frappe.client.get?doctype=Task&name=TASK-2026-00001'
# multi-field update (full-doc lifecycle, returns whole doc)
curl -b jar -X POST https://site/api/method/frappe.client.set_value -H 'Content-Type: application/json' \
 -d '{"doctype":"Task","name":"TASK-2026-00001","fieldname":{"status":"Working","priority":"High","exp_end_date":"2026-10-30 18:00:00"}}'
# insert
curl -b jar -X POST https://site/api/method/frappe.client.insert -H 'Content-Type: application/json' \
 -d '{"doc":{"doctype":"Task","subject":"New","status":"Open","priority":"Medium","project":"PROJ-0001"}}'
# full save (needs modified from the last read)
curl -b jar -X POST https://site/api/method/frappe.client.save -H 'Content-Type: application/json' \
 -d '{"doc":{"doctype":"Task","name":"TASK-2026-00001","modified":"2026-10-18 10:00:00.123456","subject":"Renamed","depends_on":[{"task":"TASK-2026-00002"}]}}'
# delete / count / permission
curl -b jar -X POST https://site/api/method/frappe.client.delete -H 'Content-Type: application/json' -d '{"doctype":"Task","name":"TASK-2026-00009"}'
curl -b jar 'https://site/api/method/frappe.client.get_count?doctype=Task&filters={"status":"Open"}'
curl -b jar 'https://site/api/method/frappe.client.has_permission?doctype=Task&docname=&perm_type=create'
```

## 4. Query engine (what `get_list` really does)

`frappe.get_list` → `frappe/model/qb_query.py` `DatabaseQuery.execute` → `frappe.qb.get_query(..., db_query_compat=True)` = `frappe/database/query.py` `Engine` (pypika). `frappe/model/db_query.py` is legacy (used by report export). `frappe.client.get_list` first runs `frappe/desk/reportview.py` `validate_args` (JSON parsing + field/filter validation). Sources below: `frappe/database/query.py@version-16` unless noted.

### 4.1 Filters
| Form | Example | Notes |
|---|---|---|
| dict | `{"status":"Open","project":["=","PROJ-1"],"exp_end_date":["<","2026-10-19"]}` | value `[op, value]` or scalar (`=`) |
| list of lists | `[["status","=","Open"],["Task","project","=","PROJ-1"]]` | 3 = `[field, op, value]`, 4 = `[doctype, field, op, value]` (5th item ignored); `[field, value]` = `=` |
| single list | `["status","=","Open"]` | |
| scalar / list of scalars | `"TASK-1"` → `name =`; `["TASK-1","TASK-2"]` → `name in` | |
| nested boolean | `[["a","=",1],"or",["b","=",2]]`, `[[cond,"and",cond]]` | engine supports it, but `reportview.validate_filters` (run by `frappe.client.get_list`, `reportview.get/get_count`) treats `"or"` as a condition and fails → usable only via `/api/v2/document/<dt>` |
| child-table field | `{"task":"TASK-1"}` (field only in child `Task Depends On`) or `["Task Depends On","task","=","TASK-1"]` | auto LEFT JOIN on the child |
| link traversal | `{"project.status":"Open"}` | LEFT JOIN on target; needs select/read on target doctype and field permission |
| backtick | `` {"`tabTask`.`status`":"Open"} `` | `tabTask.status` without backticks is rejected |
| `or_filters` | same forms; all OR-ed together, then AND-ed with `filters` | `Engine.apply_or_filters`; typing `str\|list[list]\|dict` → a flat `["a","=","b"]` fails typing |

Operators (`frappe/database/operator_map.py` `OPERATOR_MAP`): `=` `!=` `<` `>` `<=` `=<` `>=` `=>` `in` `not in` `like` `not like` `ilike` `regex` `between` `is` `timespan` `previous` `next` (+ `+ - * /` arithmetic entries), nested-set: `ancestors of`, `descendants of`, `not ancestors of`, `not descendants of`, `descendants of (inclusive)` (`frappe/database/utils.py` `NestedSetHierarchy`; resolved to `name in (...)` via `lft/rgt`). Case-insensitive.

| Operator detail | Behaviour |
|---|---|
| `in`/`not in` | list, tuple or comma-string; `None` → `""`; `in` with `""` also matches NULL |
| `like` | caller supplies `%`; `like` → `ilike` on Postgres only |
| `between` | `[from, to]`; Date field: datetimes truncated; Datetime field given dates → `from 00:00:00`–`to 23:59:59.999999`; a string value is parsed by `get_between_date_filter` |
| `is` | value `set` / `not set`; **≥16.50**: numeric/Rating/Duration empty = 0, Time `00:00:00`, Date/Datetime only NULL; 16.31: `''` for everything |
| `timespan` | value like `"this week"`/`"last month"` (`get_timespan_date_range`, not fetched → exact vocabulary unverified) |
| `previous`/`next` | value in `1 week, 1 month, 3 months, 6 months, 1 year` (`frappe/model/db_query.py` `get_date_range`) |
| `_assign` / `_liked_by` | JSON-array text columns. **≥16.50** `=`/`!=` auto-rewritten to `like %v%`; **16.31: use `["_assign","like","%me@x.com%"]`** |
| NULLs | compat mode wraps nullable columns in `IFNULL(col, fallback)` for `!=`, `not in`, `<`, `<=`, `=` with empty value, etc. (`_should_apply_ifnull`, `_get_ifnull_fallback`) |

### 4.2 Fields
Validation: `_validate_select_field` (`ALLOWED_FIELD_PATTERN`) then `reportview.validate_fields` (every string field must be a standard column or an existing DocField; unknown → `DataError` 417 "Field not permitted in query: x"; dict fields skipped).

| Form | Example | Notes |
|---|---|---|
| plain | `"subject"` | |
| `*` | `["*"]` | expands to permitted fields (permlevel-aware) |
| backticked | `` "`tabTask`.`subject`" `` | spaces/hyphens allowed inside backticks |
| alias | `"subject as title"`, `` "`tabTask`.`name` as id" `` | alias must be a simple identifier; usable in `order_by`/`group_by` |
| link traversal | `"project.project_name"` | LEFT JOIN; needs select/read on target doctype + field permitted there |
| child column | `"depends_on.task"` or `` "`tabTask Depends On`.`task`" `` | LEFT JOIN child rows → **one row per child** |
| child query dict | `{"depends_on": ["task","subject"]}` | second query `parent in (...)`; result nested as a list under `depends_on`; parent `name` auto-injected (and hidden) unless `distinct`/`group_by`/aggregate present → 417 "Child table fields need 'name' in `fields`…" (`frappe/query_builder/utils.py` `execute_child_queries`) |
| function dict | `{"COUNT":"*","as":"n"}`, `{"COUNT":"name"}`, `{"SUM":"expected_time","as":"hours"}`, `{"MAX":"modified","as":"last"}`, `{"IFNULL":["progress",0],"as":"p"}` | functions: `COUNT SUM AVG MAX MIN ABS EXTRACT LOCATE TIMESTAMP IFNULL CONCAT NOW NULLIF MONTHNAME QUARTER MONTH YEAR` (`FUNCTION_MAPPING`); `*` only in `COUNT`; args: simple/backticked field names, `"'literal'"`, numbers, nested dicts |
| operator dict | `{"DIV":[{"SUM":"actual_time"},{"NULLIF":[{"SUM":"expected_time"},0]}],"as":"ratio"}` | `ADD SUB MUL DIV`, exactly two args |
| comma string | `"name, subject"` | split |
| **rejected** | `"count(name) as n"` → 417 "SQL functions are not allowed as strings in SELECT… Use dict syntax like {'COUNT': '*'}"; other junk → 403 "Invalid field format for SELECT" | `_validate_select_field` |

Field-level permissions: fields the user may not read are **silently dropped** (`apply_field_permissions`); child-table fields are dropped entirely for select-only users.

### 4.3 group_by / order_by / distinct / limits / misc
| Item | Rule | Source |
|---|---|---|
| `order_by` | comma list of `field [asc\|desc]`; field = simple name, `` `tabDT`.`field` ``, `link_field.field` (join), `child_table.field` (join, duplicates), or an alias of a dict function; **no expressions** (`FIELD(...)`, `CASE`) → 417. Direction default = **asc** in compat mode (client/reportview), desc in v2. Custom Select ordering (priority Urgent>High…) must be done client-side | `_validate_order_by`, `_validate_and_parse_field_for_clause` |
| default order | DocType `sort_field`/`sort_order`, else `creation DESC` | `frappe/database/utils.py` `get_doctype_sort_info`, `_apply_default_order_by` |
| `group_by` | same field forms as order_by (string, comma-separated); pair with function dicts | `_validate_group_by` |
| `distinct` | engine flag; **not a `frappe.client.get_list` parameter** (dropped); available in `reportview.get/get_count` | `client.py`; `qb_query.py` |
| limits | `qb_query.execute`: explicit `limit`/`offset` win, then `limit_page_length`/`limit_start`, then `page_length`/`start` (all deprecated-logged). `cint(limit)`; **`0`, `"0"`, missing → no LIMIT → all rows**; offset without limit on MariaDB adds `LIMIT 18446744073709551615`. `frappe.client.get_list` only forwards `limit_start`/`limit_page_length` (others silently dropped); `/api/resource` maps `limit`→`limit_page_length`, default 20; v2 uses `start`/`limit` (default 20, `limit=0` → empty) | `qb_query.py`; `query.py` `get_query`; `api/v1.py` `document_list`; `api/v2.py` `document_list` |
| `pluck` | engine-only (`reportview.get` breaks on it); use `fields=["name"]` | `qb_query.py`; `reportview.py` `compress` |
| `as_list` | `as_dict=0` → list of lists in field order | `client.py` |
| `parent` | child doctype queries: `parent="Task"` → permission checked on the parent doctype (`has_child_permission`); filter `parent`/`parenttype`/`parentfield` are standard columns | `client.py`; `frappe/permissions.py` `has_child_permission` |
| standard columns | every non-child table has `_user_tags`, `_comments`, `_assign`, `_liked_by` (+`_seen` if `track_seen`) | `frappe/database/database.py` `OPTIONAL_COLUMNS`; `frappe/database/schema.py` |
| filter/select without permission check | `OPTIONAL_FIELDS` = `_user_tags _assign _liked_by _seen` (HEAD). **`_comments` removed in v16.52.0** → not selectable in lists any more (16.31–16.51: selectable). `_comment_count` only via `reportview.get` `with_comment_count=1` (needs `name` in fields) | `frappe/model/__init__.py` `optional_fields` + diff; `qb_query.py` |
| row masking | `mask_fields` applies DocType field masks | `frappe/query_builder/utils.py` |

## 5. reportview & listview aggregations (`frappe/desk/reportview.py@version-16`, `frappe/desk/listview.py@version-16`)

| Call | Args (form params, strings JSON-parsed) | Returns | Notes |
|---|---|---|---|
| `frappe.desk.reportview.get` (any verb, read-only replica) | `doctype`, `fields`, `filters`, `or_filters`, `order_by`, `group_by`, `start`/`page_length` or `limit_start`/`limit_page_length`, `distinct`, `with_comment_count`, `as_list`, `with_link_titles`, `add_total_row`, `view`, `aggregate_function`+`aggregate_on_doctype`+`aggregate_on_field` (with `group_by` → appends `{FUNC: field, "as": "_aggregate_column"}`), `save_user_settings` | `{"keys":[...],"values":[[...]],"user_info":{user:{fullname,image,name,email,time_zone}}}`; **empty result → `[]`** (not an object) | `user_info` auto-filled for every user in selected `_assign`; **`save_user_settings` defaults to True unless sent as the string `"false"`** (JSON `false` ignored) → always send `"save_user_settings":"false"` or the desk's per-user settings get touched; `DISALLOWED_PARAMS` (`cmd data ignore_permissions view user csrf_token join`) stripped |
| `frappe.desk.reportview.get_list` | same | plain list (like `client.get_list`, but accepts every engine kwarg incl. `distinct`, `limit`, `pluck`) | |
| `frappe.desk.reportview.get_count` | `doctype`, `filters`, `or_filters`, `distinct`, `limit` | `int`; with `limit` set: 1-second statement timeout → may return `null` + `Cache-Control: private,max-age=600` | `frappe.client.get_count` delegates here and leaves other form params (e.g. a stray `limit`) in place |
| `frappe.desk.listview.get_group_by_count` | `doctype`, `current_filters` (JSON string/list/dict), `field` | `[{"name": value, "count": n, "title"?}]` top 50 by count desc | `field="assigned_to"` → counts from open ToDos per System User (`allocated_to`); `field="owner"` puts me first; other fields: `fields=[{"COUNT":"*","as":"count"}, "field as name"]`, `group_by=field`, limit 1000; unknown field → `ValueError` 500. **Usable as "tasks by status / priority / assignee"** (file unchanged since 16.31) |
| `frappe.desk.reportview.get_sidebar_stats` / `get_stats` | `stats` (JSON list of columns e.g. `["_user_tags","_assign"]`), `doctype`, `filters` | `{"stats": {col: [[value, count], …]}}` | tag/assignment counts |
| `frappe.desk.reportview.delete_items` | `doctype`, `items` (JSON list) | names that failed (`[]`) ; >10 items → background job (`null`) | |

## 6. REST resource endpoints

### 6.1 v1 (`frappe/api/v1.py@version-16`; `/api/...` and `/api/v1/...` identical)
| Route | Behaviour | Response |
|---|---|---|
| `GET /api/resource/<DT>` | params `fields` (JSON string), `filters`, `or_filters`, `order_by`, `group_by`, `limit_start`, `limit_page_length` or `limit` (default 20; `0` = all), `as_dict`, `debug`, `parent`, `expand` (JSON list of link fields → values replaced by full linked docs via `attach_expanded_links`) → `frappe.client.get_list` | `{"data":[...]}` |
| `GET /api/resource/<DT>/<name>` | `frappe.get_doc` + `check_permission("read")` + field-level stripping; `?expand_links=1` → link/dynamic-link values replaced by the linked docs (each needs read) incl. child-table links; legacy `?run_method=` | `{"data":{…}}` — serialized via `Document.__json__` = `as_dict(no_nulls=True)` → **null fields omitted** |
| `POST /api/resource/<DT>` | body JSON (or form `data`) = fields; `doctype` key ignored → `new_doc(DT, **data).insert()` | `{"data":{… no nulls}}` 200 |
| `PUT /api/resource/<DT>/<name>` | **partial update**: `get_doc(for_update)`, `doc.update(data)`, `save()`; a child-table key replaces the whole table; `modified` in body → optimistic lock (417 `TimestampMismatchError`), absent → no check; `flags` ignored; child-row PUT also saves the parent | `{"data":{…}}` |
| `DELETE /api/resource/<DT>/<name>` | `frappe.delete_doc(ignore_missing=False)` | **202** `{"data":"ok"}` |
| `POST /api/resource/<DT>/<name>` + `run_method=<m>` | whitelisted doc method; POST needs `write` | `{"data": result}` |
| `/api/method/<dotted.path>` | RPC; any verb allowed by the function's `methods` | `{"message": result}` |

Note: `api/__init__.handle` raises `DoesNotExistError` (404) for unmatched `/api/*` routes.

### 6.2 v2 (`frappe/api/v2.py@version-16`) — envelope `{"data": …}`
| Route | Behaviour |
|---|---|
| `GET /api/v2/document/<DT>?fields=[...]&filters=...&order_by=&start=0&limit=20&group_by=` | `frappe.qb.get_query(ignore_permissions=False)` directly (**no `validate_args` → nested and/or filters work**; no compat → default direction desc; `limit=0` → empty) → `{"data":[...],"has_next_page":bool}`; controller `get_list(query)` hook |
| `GET /api/v2/document/<DT>/<name>` | `{"data": as_dict()}` (nulls kept; int Link values stringified) |
| `GET …/<name>/copy` | clean copy for re-insert |
| `POST /api/v2/document/<DT>` | insert; `name` in body honoured (`flags.name_set`) |
| `PATCH`/`PUT …/<name>` | same partial update as v1, returns `as_dict()` |
| `DELETE …/<name>` | 202 `{"data":"ok"}` |
| `GET/POST …/<name>/method/<m>` | doc method; GET→read, POST→write; modified doc appended to `docs` |
| `GET /api/v2/doctype/<DT>/count` | `reportview.get_count` → `{"data": n}` |
| `GET /api/v2/doctype/<DT>/meta` | meta (login required) |
| `/api/v2/method/<m>`, `/api/v2/method/<DT>/<m>`, `POST /api/v2/method/run_doc_method`, `POST /api/v2/method/upload_file`, `POST /api/v2/method/logout` | result in `data`; `/api/v2/method/login` is a **no-op** |

Errors in v2: `{"errors":[{"type":"ValidationError","exception":"<traceback if allowed>","message":…,"title":…,"indicator":…}],"messages":[…]}` (`frappe/utils/response.py` `report_error`, `_make_logs_v2`).

## 7. Errors (`frappe/exceptions.py@version-16`, `frappe/app.py` `handle_exception`, `frappe/utils/response.py`)

| Exception | HTTP | Notes |
|---|---|---|
| `ValidationError` and subclasses: `MandatoryError`, `LinkValidationError`, `UniqueValidationError`, `DocstatusTransitionError`, `UpdateAfterSubmitError`, `DataError`, `InvalidColumnName`, `DocumentLockedError`, `CharacterLengthExceededError`, `DataTooLongException`, `CannotChangeConstantError`, `EmptyTableError`, `LinkExistsError`, **`TimestampMismatchError`** | **417** | note: timestamp mismatch is 417, not 409 |
| `FrappeTypeError` (pydantic arg validation) | 417 | body has **no `_server_messages`**; text only in `exception` when tracebacks allowed |
| `AuthenticationError`, `SessionExpired` | 401 | login failure / expired sid (≥16.50) |
| `PermissionError` | 403 | |
| `DoesNotExistError`, `PageDoesNotExistError` | 404 | `handle_does_not_exist_error`: if raised with `doctype=` (e.g. `get_doc` on a missing name) and the user lacks doctype `read` → converted to **403** |
| `NameError`, `DuplicateEntryError` | 409 | |
| `CSRFTokenError` (+`InvalidAuthorizationHeader/Prefix/Token`) | **400** | |
| `TooManyRequestsError` (site limiter), `RateLimitExceededError` (`@rate_limit`) | 429 | `Retry-After` header for the site limiter |
| `LinkExpired` | 410 | |
| `UnsupportedMediaType` | 415 | |
| `OutgoingEmailError` | 501 | |
| `SessionStopped`, `InReadOnlyMode`, `QueueOverloaded`, `ServiceUnavailableError` | 503 | maintenance / read-only |
| `SessionBootFailed`, `SecurityException` (login lock), any other `Exception` | 500 | `log_error_snapshot` for ≥500 |
| werkzeug `HTTPException` (e.g. 413 body too large, 404 static) | its own | **not JSON** |

v1 body keys (`report_error` + `_make_logs_v1`):

| Key | Always? | Content |
|---|---|---|
| `exc_type` | yes | exception class name |
| `exception` | only if tracebacks allowed (`developer_mode`, or System Settings `allow_error_traceback` AND caller is a System User AND not `flags.disable_traceback`) | last traceback line, e.g. `frappe.exceptions.ValidationError: Subject is required` |
| `exc` | same condition | **JSON string** of a list of full tracebacks; `_exc_source` app guess |
| `_server_messages` | when any `msgprint`/`throw` ran (also on 2xx!) | **JSON string of a list of JSON strings**, each `{"message","title","indicator","raise_exception":1,"__frappe_exc_id","alert"?,"as_list"?,"as_table"?,"primary_action"?,"wide"?,"is_minimizable"?}`; `title` defaults to "Message"; messages may contain HTML (`<details>`, `<b>`) — `frappe/utils/messages.py` `msgprint` |
| `_error_message` | permission failures | plain text: `No permission for Task TASK-1` (`frappe.has_permission(throw=True)`), `You need the 'write' permission on Task TASK-1 to perform this action.` (`Document.raise_no_permission_to`) |
| `_debug_messages`, `docs`, `message`, `session_expired`, `home_page` | contextual | whatever was already in `frappe.response` (e.g. login failure keeps `"message"`) |

Parsing algorithm:
1. `ok = res.status < 400 && !body.exc_type`.
2. If `res.status == 401 || body.session_expired` → session lost → clear state, re-login (also on 403 whose `_server_messages` says "Login to access" on 16.31).
3. If `res.status == 400 && body.exc_type == "CSRFTokenError"` → §2 recovery, retry once.
4. `msgs = JSON.parse(body._server_messages || "[]").map(s => JSON.parse(s))`; keep `message`/`title`/`indicator`; strip HTML; entries with `alert:1` are toasts.
5. `text = body._error_message || (msgs.find(m => m.raise_exception) || msgs.at(-1))?.message || (body.exception || "").split(": ").slice(1).join(": ") || HTTP status text` (FrappeTypeError and SessionExpired may have no message at all → map by `exc_type`).
6. Branch on `exc_type`: `TimestampMismatchError` → refetch doc and retry; `DuplicateEntryError`/`NameError` → rename; `DoesNotExistError` → stale list; `PermissionError` → hide action; `FrappeTypeError` → client bug (arg types, §13); `TooManyRequestsError`/`RateLimitExceededError` → back off `Retry-After`; `ValidationError` → show `text`.
7. On 2xx still surface `_server_messages` (non-fatal msgprints) as toasts.

## 8. `frappe.utils.change_log.get_versions`
`@frappe.whitelist()` (login required, **no** `allow_guest`, no role check), any verb → `{"message": {"<app>": {"title","description","branch","color","logo","version","branch_version"?}}}` (`frappe/utils/change_log.py@version-16`). Also `update_last_known_versions` (writes to the User). Use `GET /api/method/frappe.utils.change_log.get_versions`.

## 9. Current user, roles, user lookup

| Need | Fact | Source |
|---|---|---|
| Role list | `frappe.core.doctype.user.user.get_current_user_roles` → `["Projects User","All","Guest","Desk User",…]` — **added in v16.52.0** (not on 16.31 → 417 "Failed to get method for command …"). Composition: `Has Role` rows (minus automatic roles) + `All` + `Guest` + `Desk User` for System Users; Administrator = every Role | `user.py` (bisect); `frappe/permissions.py` `get_roles`, `AUTOMATIC_ROLES` |
| `get_roles`/`get_all_roles` | `frappe.core.doctype.user.user.get_roles` does not exist; `get_all_roles()` lists **all** role names (any logged-in user); `get_perm_info(role)` returns a role's DocPerms | `user.py` |
| Read own User doc | `GET /api/resource/User/<email>` needs `read` on User: `user.json` perms = System Manager (rwcd + permlevel 1 rw), **Desk User = `select` only** → non-System-Managers get **403**; `roles` is a permlevel-1 table (stripped even for a role with permlevel-0 read); controller `has_permission` only blocks viewing `Administrator`/`Guest` for non-admins; `get_permission_query_conditions` hides standard users from lists | `frappe/core/doctype/user/user.json`, `user.py` `has_permission`, `get_permission_query_conditions`; `document.py` `apply_fieldlevel_read_permissions` |
| 16.31 fallback | capability probing: `frappe.client.has_permission(doctype, docname="", perm_type)` (doctype-level) / `get_doc_permissions` / `getdoc` → `docinfo.permissions`; derive "manager" from `write` on Project etc. | `client.py`; live facts |
| List assignable users | `frappe.core.doctype.user.user.user_query(doctype, txt, searchfield, start, page_len, filters: dict)` (whitelisted, any logged-in user with `select` on User; `filters` must be a JSON **dict** → send a JSON body) → `[[name, full_name], …]` of enabled, non-Website users; **prefer** `frappe.desk.search.search_link(doctype="User", txt, page_length, filters?, reference_doctype?)` → `[{value,label,description}]` (uses the same `standard_queries` hook; `page_length<=0` → 25 000 since v16.34.0) | `user.py` `user_query`; `hooks.py` `standard_queries`; `frappe/desk/search.py` `search_link`, `search_widget` |
| Mentions | `frappe.desk.search.get_names_for_mentions(search_term, page_length)` | `search.py` |
| Avatar/name map | `reportview.get` `user_info` (§5) or `frappe.client.get_list("User", fields=["name","full_name","user_image"])` (select is enough) | `frappe/utils/__init__.py` `add_user_info` |

## 10. File upload (`frappe/handler.py@version-16` `upload_file`)

| Item | Fact |
|---|---|
| Route | `POST /api/method/upload_file` (shorthand name; v17-deprecation warning logged only) or `POST /api/method/frappe.handler.upload_file`; v2: `POST /api/v2/method/upload_file`. Only the `/api/method/upload_file` path gets the larger `max_content_length` |
| Multipart fields | `file` (the part), `doctype`, `docname`, **`fieldname`** (not `docfield`), `is_private` (`1`/`0`), `folder` (default `Home`), `file_name` (ignored when `file` present → part filename used), `file_url` (remote file instead of upload), `optimize` (+`max_width`,`max_height`; images only), `library_file_name`, `method` (custom whitelisted handler), chunking: `chunk_index`, `total_chunk_count`, `chunk_byte_offset`, `total_file_size` (chunking added after 16.31; exact tag unverified) |
| Permission | logged-in: `check_write_permission(doctype, docname)` → **`write` on the target doc** (or `write` on the doctype when `docname` empty / not yet inserted); guests only if System Settings `allow_guests_to_upload_files` (+ `allowed_doctypes_for_guest_uploads`); non-desk users limited to `ALLOWED_MIMETYPES` (png/jpeg/gif/pdf/office/txt/csv/mp4/mov) |
| Limits | size: `get_max_file_size()` (System Settings `max_file_size` MB → conf → 25 MB) at request level (413 HTML) and in `File.check_max_file_size` (`MaxFileSizeReachedError`); extensions: System Settings `allowed_file_extensions` (uploads only); PDFs with JS rejected; public files may be restricted to System Managers (`only_allow_system_managers_to_upload_public_files`) |
| Response | `{"message": <File doc>}` serialized via `__json__` → **nulls omitted**; keys incl. `name`, `file_name`, `file_url` (`/files/x.pdf` or `/private/files/x.pdf`), `is_private`, `file_size`, `attached_to_doctype/name/field`, `content_hash` |
| Side effects | `File.after_insert` adds an "Attachment" comment on the target doc; private files served at `/private/files/<name>` with permission (`frappe/utils/response.py` `download_private_file`; File `has_permission`: read on the attached doc, or owner, or share) |
| Delete | `DELETE /api/resource/File/<name>` or `frappe.client.delete("File", name)` — File `has_permission` maps write/delete to `write` on the attached doc |

curl: `curl -b jar -X POST https://site/api/method/upload_file -F file=@spec.pdf -F doctype=Task -F docname=TASK-2026-00001 -F is_private=1 -F folder=Home/Attachments`

## 11. Realtime (brief)

| Item | Fact | Source |
|---|---|---|
| Transport | socket.io server (`realtime/index.js`) on `conf.socketio_port` (desk default 9000) or UDS; browser connects to `window.location.origin + "/" + sitename` namespace with `withCredentials:true`, default path `/socket.io`; the site's nginx forwards `/socket.io` (standard bench setup; Frappe Cloud routing unverified) | `frappe/public/js/frappe/socketio_client.js` `get_host`; `realtime/index.js` |
| Auth | middleware requires `Origin` hostname == `Host` hostname, namespace == site name (`x-frappe-site-name` header, else origin host, else host), and a `sid` cookie **or** `Authorization` header; it then calls back `https://<origin>/api/method/frappe.realtime.get_user_info` with that cookie + `X-Frappe-Socket-Secret` | `realtime/middlewares/authenticate.js`; `frappe/realtime.py` `get_user_info` |
| Rooms | auto: `user:<email>`, `website`, `all` (System Users). On request: `doctype_subscribe(doctype)` → `doctype:<DT>` (needs doctype read), `doc_subscribe(doctype, name)` → `doc:<DT>/<name>` (needs doc read via `frappe.realtime.has_permission`), `doc_open/doc_close` → `doc_viewers` presence event, `task_subscribe` | `realtime/handlers.js` |
| Events | `list_update` `{doctype, name, user}` on every save/insert of a non-single, non-child doctype (room `doctype:<DT>`); `doc_update` `{modified, doctype, name}` (room `doc:<DT>/<name>`); both after commit; `docinfo_update`, `msgprint`, `progress` | `frappe/model/document.py` `notify_update`; `realtime.py` `publish_realtime` |
| Through a proxy | feasible only if the proxy upgrades WebSockets on `/socket.io/`, forwards the `sid` cookie, and rewrites `Origin` (and `Host`) to the Frappe host so the hostname check passes and the server's callback URL is reachable; otherwise poll `modified`/`get_count` | `authenticate.js` `get_hostname`; `realtime/utils.js` `get_url` |

## 12. Rate limits and sizes

| Limit | Value | Source |
|---|---|---|
| Site-wide limiter | only if site_config `rate_limit: {"limit": seconds, "window": seconds}` → cumulative request time per window; headers `X-RateLimit-Limit/Remaining/Reset`, 429 `TooManyRequestsError` + `Retry-After` (Frappe Cloud default: unverified) | `frappe/rate_limiter.py` `RateLimiter`; `hooks.py` `before_request` |
| Per-endpoint `@rate_limit` | e.g. `send_login_link`/`login_via_key` 5/h per IP, `reset_password` (System Settings `rate_limit_email_link_login`…), `clear_session` 10/h; not on client/REST endpoints | `frappe/www/login.py`; `user.py` |
| Login attempts | §1.1 lock-out (per IP and per user) | `auth.py` |
| Request body | 25 MB (`conf.max_file_size`) → werkzeug 413 (non-JSON); `Request.max_form_memory_size = None` | `app.py` |
| Batch calls | `insert_many` ≤ 200 docs; `bulk_update` unbounded; `delete_items` > 10 → background | `client.py`; `reportview.py` |
| Count | `get_count` with `limit` → 1 s statement timeout (MariaDB) | `reportview.py` |
| Search | `search_widget` `page_length<=0` → 25 000 rows | `frappe/desk/search.py` |

## 13. Typing / coercion rules (`frappe/utils/typing_validations.py@version-16`, applied by `frappe.whitelist`)

| Rule | Consequence |
|---|---|
| Every annotated parameter of a whitelisted function is validated with pydantic `TypeAdapter` (lax mode) at request time; failure → `FrappeTypeError` 417 "Argument 'x' in 'mod.fn' should be of type 'T' but got 'U' instead." (no `_server_messages`) | annotate-aware clients only |
| The default value's type is added to the accepted union; `bool` annotations also accept `int`/`float`; `Any`, string/ForwardRef annotations and unannotated params are not checked | `limit_page_length: int \| str = 20` accepts `20`, `"20"`, `"0"`, `0` |
| JSON `null` is accepted only when the annotation includes `None` (or default is `None`) | `"limit_page_length": null` → 417 (live-confirmed) |
| GET query / form POST deliver **strings**; JSON POST delivers native types; pydantic does **not** JSON-decode strings into `dict`/`list` | `user_query.filters: dict` must come in a JSON body; `fields`/`filters` on `get_list` accept strings because the annotation includes `str` and the code `json.loads` them |
| `"0"` under `int \| str` stays `"0"` (then `cint`); `"1"/"true"` under `bool \| int` → `True`; `"yes"` → 417 | |
| Lists in query strings: repeated keys collapse to the first value → always JSON-encode lists (`fields=["a","b"]`) | `app.py` `make_form_dict` |
| `or_filters: str \| list[list] \| dict` → a flat `["a","=","b"]` is rejected; wrap it `[["a","=","b"]]` | `client.py` |
| `docname: str \| int` → `""` allowed (doctype-level check) | `client.py` `has_permission` |
| Unknown kwargs silently dropped; `ignore_permissions`/`flags` always dropped | `frappe/__init__.py` `get_newargs` |
| Functions reading `frappe.form_dict` directly (`reportview.get/get_count`, `upload_file`) have no annotations → manual parsing: `filters`/`fields`/`or_filters` JSON-decoded if strings, `start`/`page_length` `cint`, `save_user_settings` only JSON-decoded when a string | `reportview.py` `parse_json` |

## 14. v1 vs v2 (we use v1)
| | v1 `/api/method`, `/api/resource` | v2 `/api/v2/...` |
|---|---|---|
| success envelope | `{"message": …}` / `{"data": …}` (resource) | `{"data": …}` (+`has_next_page`, `docs`) |
| errors | `exc_type`, `exception`, `exc`, `_server_messages` (string-encoded), `_error_message` | `errors:[{type, exception, message, title, indicator}]`, `messages:[…]` (objects) |
| list engine | `frappe.client.get_list` (validate_args, compat ordering asc default, nested filters rejected, `limit_page_length` 0 = all) | raw `frappe.qb.get_query` (nested filters OK, default desc, `limit` 0 = none, `has_next_page`) |
| login | real login endpoint | no-op |
| doc read | nulls omitted (`__json__`) | nulls kept |

## 15. Version delta that matters (v16.31.0 live → version-16 HEAD 16.52.0)
| Change | First tag | Impact |
|---|---|---|
| `is_whitelisted` raises `SessionExpired` (401) for an expired sid | v16.50.0 | 16.31 returns 403 + `session_expired:1` |
| `_assign`/`_liked_by` `=` → `like` auto-rewrite (both engines) | v16.50.0 | on 16.31 use `like %user%` explicitly |
| `is set`/`is not set` type-aware empty values | v16.50.0 | minor |
| `File.validate` requires `write` on the attached doc (affects `frappe.client.attach_file`, direct File inserts) | v16.50.0 | `upload_file` already required write in 16.31 |
| `get_current_user_roles` whitelisted | v16.52.0 | roles via API on 16.31: System Managers only (§9) |
| `_comments` dropped from `optional_fields` (not selectable in lists; `_comment_count` kept) | v16.52.0 | on 16.31 `_comments` is selectable |
| `get_permitted_fields`: User no longer treated as a core doctype (field permissions enforced) | HEAD (after v16.31.0; tag not bisected) | only affects users with read on User |
| `search_widget` `page_length<=0` → 25 000 | v16.34.0 | |
| `upload_file` chunking (`chunk_index`…), `file_chunk_size` | after v16.31.0 (tag not bisected) | optional |
| API-key/Bearer requests now enforce User `restrict_ip` | after v16.31.0 | n/a for cookie sessions |
| `api/v1.py`, `api/v2.py`, `client.py` (comment only), `typing_validations.py`, `rate_limiter.py`, `realtime.py`, `exceptions.py`, `listview.py` | unchanged | |

## 16. Unverified
- Frappe Cloud specifics: whether `/socket.io` is routed on the site host, site_config `rate_limit`/`allowed_referrers`/`max_file_size` values, `X-Forwarded-For` handling, whether `request.scheme` is https behind their proxy (affects the `Secure` cookie flag), System Settings `session_expiry`/`allow_error_traceback` values on the live site.
- Exact vocabulary of the `timespan` operator (`get_timespan_date_range` not fetched).
- `frappe.delete_doc` / `frappe.rename_doc` internals (permission names, `allow_rename`), `attach_expanded_links` permission behaviour (docstring only), `frappe.generate_hash` character set (regex uses `[^"]+`).
- `logout` response body and the login `redirect_to` cache behaviour are read from code paths, not observed live.
- Which tag introduced upload chunking and the User `get_permitted_fields` change (only confirmed to be after v16.31.0).
- 2FA request/response details beyond `verification`/`tmp_id`/`otp`.
