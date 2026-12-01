# ERPNext setup

Manna Projects uses only built-in ERPNext doctypes (Project, Task, ToDo, Comment,
Version, Timesheet, Event, Tag, File, Notification Log). Nothing has to be installed on
the server, but a few settings decide who can edit and how much history is kept. The
**Setup** page in the app (System Managers only) checks all of this and can apply the
permission plan for you.

## 1. Users and roles

| Who | Roles | What they can do |
|---|---|---|
| Project managers (edit during the daily meeting) | `Projects Manager` + `Projects User` | Everything: create projects and tasks, assign, change dates, complete, run reports |
| Team members | `Projects User` (read-only after the permission plan) | See every project and task, comment, run the timer |
| Administrators | `System Manager` | Also the Setup page and the permission plan |

Every member needs a **System User** account with the role above. Users who log time need
an **Employee** record whose *User ID* is their user; otherwise the app still writes the
Timesheet without an employee and shows the server's answer.

## 2. Permission plan (Setup → Permissions)

Out of the box ERPNext lets every `Projects User` write tasks. The plan changes the role
permissions to the desired state (ARCHITECTURE §14 item 31):

| Doctype | Change |
|---|---|
| Task | Add `Projects Manager` (read, write, create, delete, report, export, share, print, email); `Projects User` loses write, create and delete |
| Project | `Projects User` loses write, create and delete (Projects Manager already has full rights) |
| Timesheet | `Projects User` keeps create and write on their own rows (`if_owner`) |
| ToDo | Add `Projects Manager` read (so managers can list assignments) |
| Version | Add `Projects Manager` read (so managers can read change history) |

Rows installed by Frappe HR (`HR User`, `HR Manager`) are shown but never changed. The
plan uses the Role Permission Manager RPCs, so you can review the result in
*Setup → Permissions → Role Permissions Manager* at any time.

## 3. Change tracking (Setup → Change tracking)

Task and Project do not track changes by default, so deadline moves would only be visible
through the app's own "Due date moved" comments. "Enable change tracking" inserts two
Property Setters (`track_changes = 1` on Task and Project). From then on every edit creates
a Version record that the reports use for extension history.

## 4. Scheduler

The nightly scheduler flips open tasks past their due date to **Overdue**. The Setup page
reports whether it has run. The app also computes "overdue" on the client, so the badge
is correct even before the job runs.

## 5. Optional settings

- **Projects Settings → Ignore User Time Overlap**: switch on if one manager logs hours for
  several people in a day.
- **User Permissions on Project** (Setup → Member visibility): restrict a member to specific
  projects. The app only ever adds or removes rows whose *Allow* is `Project`; the existing
  Company / Employee restrictions are left alone.
- **Notification Settings → Document Follow**: lets members get follow notifications; the
  app's "watch" toggle is best-effort and does nothing while this is off.
- **System Settings**: the live site uses `dd-mm-yyyy` dates, Indian number grouping and
  the Asia/Kolkata time zone; the app formats accordingly.
