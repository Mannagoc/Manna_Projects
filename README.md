# Manna Projects

A ClickUp-style project management web app for Manna Rubber that runs entirely on the
company's existing ERPNext site. Projects, tasks, assignments, comments, time sheets,
meetings and permissions are ordinary ERPNext records; this app is a faster, friendlier
front end for the daily work-management meeting, deadline tracking and performance
reports.

- **Backend:** ERPNext v16 on Frappe Cloud (`https://mannarubber.m.frappe.cloud`), built-in
  doctypes only — no custom app on the server.
- **Frontend:** React 19, TypeScript, Vite 8, Tailwind 4, TanStack Query, zustand, Radix UI.
- **Roles:** Projects Managers edit; everyone else sees the same screens read-only.

## Features

| Area | What you get |
|---|---|
| Spaces & projects | Project Types as spaces, projects with members, status, progress, notes |
| Views | List, Board, Calendar, Gantt, Table, Workload, Activity, Overview, Everything |
| Tasks | Subtasks, dependencies, assignees, due dates with reasons for every change, priorities, tags, estimates, attachments, comments with @mentions |
| Daily meeting | Walk through each member's Overdue / Due today / In progress / Upcoming tasks, post notes, keep minutes on an ERPNext Event |
| Time | Global timer and manual time entries written to Timesheets |
| Reports | Project completion report, people performance, lateness ledger; print, CSV and Excel |
| Dashboard | KPIs, status and workload charts, 30-day burndown |
| Setup | Connection diagnostics and the permission plan for System Managers |
| Demo | A self-contained sample workspace that needs no server |

## Quick start

```bash
npm install
cp .env.example .env.local     # VITE_ERP_URL=https://mannarubber.m.frappe.cloud
npm run dev                    # http://localhost:5175
```

Sign in with your ERPNext email and password, or click **Explore the demo workspace** on
the sign-in page. In development Vite proxies `/api`, `/files` and `/private` to the
ERPNext site so the Frappe session cookie works (see [docs/DEPLOY.md](docs/DEPLOY.md) for
why a proxy is mandatory).

## Scripts

| Command | Purpose |
|---|---|
| `npm run dev` | Dev server with the ERPNext proxy |
| `npm run build` | Type-check and build to `dist/` |
| `npm run preview` | Serve the production build locally |
| `npm run pages:dev` | Run the Cloudflare Pages build + Functions proxy locally |
| `npm run typecheck` | `tsc -b --noEmit` |
| `npm run lint` | oxlint |
| `npm test` | vitest (domain rules, adapters, components) |

## Documentation

- [docs/USER_GUIDE.md](docs/USER_GUIDE.md) — how to use the app day to day
- [docs/ERPNEXT_SETUP.md](docs/ERPNEXT_SETUP.md) — what the ERPNext site needs (roles, permissions, change tracking)
- [docs/DEPLOY.md](docs/DEPLOY.md) — hosting on Cloudflare Pages
- [docs/CLICKUP_MAPPING.md](docs/CLICKUP_MAPPING.md) — how ClickUp concepts map to ERPNext and what the migration did
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — the build specification
- [docs/LIVE_SITE_FACTS.md](docs/LIVE_SITE_FACTS.md) — verified behaviour of the live site
- [docs/reference/](docs/reference/) — Frappe and ERPNext research notes

## Project layout

```
src/
  api/        DataAdapter interface, ERPNext adapter (Frappe REST/RPC), demo adapter
  app/        router, providers, keyboard shortcuts
  components/ UI kit, layout (sidebar, topbar, dialogs), pickers, task row and panel
  domain/     pure rules: dates, deadlines/lateness, views, reports, workload, comments
  features/   pages and project views
  queries/    TanStack Query hooks and optimistic mutations
  store/      zustand stores (session, ui, view state, timer, favourites)
functions/    Cloudflare Pages Functions reverse proxy (production)
docs/         specification, setup and user documentation
```
