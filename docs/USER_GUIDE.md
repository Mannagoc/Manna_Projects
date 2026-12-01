# User guide

## Signing in

Open the app and sign in with your ERPNext email and password. Project managers can
edit; everyone else sees the same screens read-only (a banner says so). The sign-in page
also offers **Explore the demo workspace**, a sample workspace that runs in the browser
and never touches the real site.

## Finding your way

- **Home** — your work for today: Today, Overdue, Next 7 days and Unscheduled tabs,
  today's meetings and recent projects. Managers can switch between *Mine* and *Team*.
- **Inbox** — assignment and mention notifications; click one to open the task.
- **Everything** — all tasks across projects in any view.
- **Spaces** (sidebar) — one space per ERPNext Project Type; a space lists its projects
  with progress and overdue counts.
- **Project** — Overview, List, Board, Calendar, Gantt, Table, Workload and Activity views.
- **Dashboard**, **Reports**, **Meeting**, **Settings**, and **Setup** (administrators).

Press `Ctrl+K` (or `⌘K`) for the command palette: jump to any task, project, space or page.

## Working with tasks

- **Create**: `t` anywhere, the **+ Task** button, or "+ Add task" at the end of a group.
  Subtasks are added inside the task panel; a subtask inherits the project and company.
- **Open**: click the title. The panel shows status, assignees, dates, priority, estimate,
  tracked time, progress, tags, description, subtasks, dependencies, attachments and the
  activity stream with comments. Use `@name` in a comment to mention someone.
- **Status**: Open → Working → Pending Review → Completed. Completing a task records who
  completed it and whether it was on time; a task cannot be completed while a task it
  depends on is still open. **Overdue** is set nightly by ERPNext and shown immediately in
  red by the app.
- **Due dates**: changing a due date that already exists asks *why the deadline is moving*.
  The reason is posted as a comment and counted as an extension in the reports.
- **Assign**: pick one or more people; assigning someone who is not yet a project member
  adds them to the project. `m` assigns the open task to yourself.
- **Views**: group by status, assignee, priority, due date, project or tags; sort; filter;
  search; "Me mode"; show or hide closed tasks; choose columns. Each view remembers its
  settings per project.
- **Bulk edit**: select several rows (checkboxes) to change status, assignees, priority,
  due date or tags at once, or to delete.

## Time tracking

Start the timer from a task; the floating pill at the bottom shows the running time.
**Stop** logs the hours to today's Timesheet for you. You can also add hours manually in
the task panel.

## The daily meeting

Open **Meeting**, pick the date and a project (or all projects) and press **Start meeting**.
The left rail lists members with open / overdue / done counts; the main area shows the
selected member's tasks grouped Overdue, Due today, In progress, Upcoming and Completed
since the last meeting. Update status, progress, priority and due dates inline and type a
note under any task to post it as a `📋 Daily meeting` comment. Minutes typed on the
right are saved to the ERPNext Event automatically. **End meeting** closes the Event and
shows a summary.

## Reports

- **Reports → Projects**: planned vs actual days, completion, late tasks and extension
  days per project; click a project for its printable completion report.
- **Reports → People**: assigned, completed, on-time rate, average lateness and hours
  logged per person for a date range.
- **Reports → Lateness ledger**: every late or extended task with the people responsible.

Every report prints cleanly (Print → PDF) and exports to CSV and Excel.

## Keyboard shortcuts

| Keys | Action |
|---|---|
| `Ctrl+K` / `⌘K` | Command palette |
| `t` | New task |
| `/` | Search |
| `m` | Assign the open task to me (managers) |
| `?` | Shortcut help |
| `g h` · `g i` · `g e` · `g d` · `g r` · `g m` | Go to Home · Inbox · Everything · Dashboard · Reports · Meeting |
| `Esc` | Close the task panel or dialog |
