/**
 * SetupPage — `/setup` (System Managers): readable results of
 * `admin.diagnostics()` — connection and versions, the signed-in user and
 * roles, change tracking on Task / Project, overdue-scheduler evidence,
 * record counts and warnings — with "Run checks again"; the permission
 * wizard (desired state from `domain/permissionPlan`, preview + Apply);
 * "Enable change tracking"; and member visibility (User Permissions on
 * Project). Non-admins get a "Setup is for System Managers" empty state.
 *
 * Props: none (route element).
 */
import { CircleAlert, CircleCheck, CircleX, Clock, Database, Eye, History, RefreshCw, Server, ShieldAlert, ShieldCheck, TriangleAlert, UserRound, Wand2, Wrench } from 'lucide-react'
import { useMemo, useState, type ReactNode } from 'react'
import { toast } from 'sonner'
import type { ApplyResult, Diagnostics, PermRow } from '@/domain/types'
import { formatDateTime } from '@/domain/dates'
import { PLAN_DOCTYPES, buildPermissionPlan, grantedFlags, isHrRow, type PlanDoctype } from '@/domain/permissionPlan'
import { errorMessage } from '@/api'
import { cn } from '@/lib/cn'
import { Badge, Button, Card, Collapsible, EmptyState, KeyValue, Skeleton, inputBaseClass } from '@/components/ui'
import { Topbar } from '@/components/layout/Topbar'
import { useApplyPermissionPlan, useEnsureTrackChanges, useSetUserPermission } from '@/queries/mutations'
import { useDiagnostics, usePermissions, useUserPermissions } from '@/queries/useAdmin'
import { useProjects } from '@/queries/useProjects'
import { useUsers } from '@/queries/useUsers'
import { useIsAdmin, useIsDemo } from '@/store/session'

function CheckLine({ ok, label, detail, warn }: { ok: boolean; label: ReactNode; detail?: ReactNode; warn?: boolean }) {
  const Icon = ok ? CircleCheck : warn ? TriangleAlert : CircleX
  return (
    <div className="flex items-start gap-2.5 py-1.5">
      <Icon className={cn('mt-0.5 size-4 shrink-0', ok ? 'text-success' : warn ? 'text-warning' : 'text-danger')} aria-hidden="true" />
      <div className="min-w-0">
        <p className="text-sm font-medium text-text">
          {label} <span className="sr-only">{ok ? '(ok)' : '(needs attention)'}</span>
        </p>
        {detail && <p className="text-xs text-text-2">{detail}</p>}
      </div>
    </div>
  )
}

function DiagCard({ icon, title, children, className, testId, actions }: { icon: ReactNode; title: string; children: ReactNode; className?: string; testId?: string; actions?: ReactNode }) {
  return (
    <Card padding="md" className={className} data-testid={testId}>
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-md font-semibold text-text [&_svg]:size-4 [&_svg]:text-brand">
          {icon}
          {title}
        </h2>
        {actions}
      </div>
      {children}
    </Card>
  )
}

function Results({ d, isDemo }: { d: Diagnostics; isDemo: boolean }) {
  const ensure = useEnsureTrackChanges()
  const counts: Array<[string, number]> = [
    ['Projects', d.counts.projects],
    ['Tasks', d.counts.tasks],
    ['Users', d.counts.users],
    ['Timesheets', d.counts.timesheets],
    ['Events', d.counts.events],
    ['Versions', d.counts.versions],
  ]
  const trackingOff = !d.taskTrackChanges || !d.projectTrackChanges
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <DiagCard icon={<Server />} title="Connection" testId="diag-connection">
        <KeyValue
          labelWidth={120}
          items={[
            { label: 'Backend', value: isDemo ? <Badge variant="warning">Demo workspace</Badge> : <Badge variant="success">ERPNext</Badge> },
            ...Object.entries(d.versions).map(([app, version]) => ({ key: app, label: app, value: <span className="font-mono text-xs">{version}</span> })),
            { label: 'Time zone', value: d.timezone ?? 'Unknown' },
            { label: 'Checked', value: formatDateTime(d.checkedAt, 'd MMM yyyy, HH:mm:ss') || d.checkedAt },
          ]}
        />
      </DiagCard>

      <DiagCard icon={<UserRound />} title="Signed-in user" testId="diag-user">
        <KeyValue
          labelWidth={120}
          items={[
            { label: 'User', value: d.user },
            {
              label: 'Roles',
              value:
                d.roles.length > 0 ? (
                  <span className="flex flex-wrap gap-1">
                    {d.roles.map((r) => (
                      <Badge key={r} variant={r === 'Projects Manager' || r === 'System Manager' ? 'brand' : 'neutral'} size="xs">
                        {r}
                      </Badge>
                    ))}
                  </span>
                ) : (
                  'Not readable'
                ),
            },
          ]}
        />
        <div className="mt-2 border-t border-border pt-2">
          <CheckLine ok={!!d.employee} warn label={d.employee ? `Employee ${d.employee} linked` : 'No Employee record linked'} detail={d.employee ? 'Timesheets are logged against this employee.' : 'Timesheets fall back to manual hours until an Employee has this user in "User ID".'} />
        </div>
      </DiagCard>

      <DiagCard
        icon={<History />}
        title="Change tracking"
        testId="diag-tracking"
        actions={
          trackingOff ? (
            <Button
              size="sm"
              variant="primary"
              leftIcon={<Wand2 />}
              loading={ensure.isPending}
              onClick={() =>
                ensure.mutate(undefined, {
                  onSuccess: () => toast.success('Change tracking enabled on Task and Project'),
                  onError: (e) => toast.error(errorMessage(e)),
                })
              }
              data-testid="enable-tracking"
            >
              Enable change tracking
            </Button>
          ) : undefined
        }
      >
        <CheckLine ok={d.taskTrackChanges} label={`Task: track changes ${d.taskTrackChanges ? 'on' : 'off'}`} detail={d.taskTrackChanges ? 'Due-date moves are recorded as Versions.' : 'Deadline history relies on the app’s own comments until this is switched on.'} />
        <CheckLine ok={d.projectTrackChanges} label={`Project: track changes ${d.projectTrackChanges ? 'on' : 'off'}`} detail={d.projectTrackChanges ? 'Project edits are recorded as Versions.' : 'Project edits are not versioned yet.'} />
        {trackingOff && <p className="mt-2 text-xs text-text-3">Inserts a Property Setter (`track_changes = 1`) for each doctype. Existing records are not back-filled; history starts from the next edit.</p>}
      </DiagCard>

      <DiagCard icon={<Clock />} title="Overdue scheduler" testId="diag-scheduler">
        <CheckLine
          ok={d.overdueScheduler.healthy}
          warn
          label={d.overdueScheduler.healthy ? 'The nightly Overdue job is running' : 'No evidence the nightly Overdue job ran'}
          detail={`${d.overdueScheduler.overdueCount} task${d.overdueScheduler.overdueCount === 1 ? '' : 's'} currently Overdue${d.overdueScheduler.lastFlip ? ` · last flip ${formatDateTime(d.overdueScheduler.lastFlip, 'd MMM yyyy, HH:mm') || d.overdueScheduler.lastFlip}` : ''}.`}
        />
      </DiagCard>

      <DiagCard icon={<Database />} title="Records" className="lg:col-span-2" testId="diag-counts">
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {counts.map(([label, n]) => (
            <div key={label} className="rounded-control border border-border bg-bg-subtle px-3 py-2">
              <dt className="text-xs text-text-3">{label}</dt>
              <dd className="text-xl font-semibold tnum text-text">{n.toLocaleString('en-IN')}</dd>
            </div>
          ))}
        </dl>
      </DiagCard>

      <DiagCard icon={d.warnings.length > 0 ? <ShieldAlert /> : <ShieldCheck />} title={`Warnings (${d.warnings.length})`} className="lg:col-span-2" testId="diag-warnings">
        {d.warnings.length === 0 ? (
          <CheckLine ok label="Nothing needs attention" />
        ) : (
          <ul className="flex flex-col">
            {d.warnings.map((w) => (
              <li key={w}>
                <CheckLine ok={false} warn label={w} />
              </li>
            ))}
          </ul>
        )}
      </DiagCard>
    </div>
  )
}

/** Current rows per doctype + the diff to the desired state, with Apply. */
function PermissionsCard() {
  const taskQ = usePermissions('Task')
  const projectQ = usePermissions('Project')
  const timesheetQ = usePermissions('Timesheet')
  const todoQ = usePermissions('ToDo')
  const versionQ = usePermissions('Version')
  const queries = useMemo(() => ({ Task: taskQ, Project: projectQ, Timesheet: timesheetQ, ToDo: todoQ, Version: versionQ }) as const, [taskQ, projectQ, timesheetQ, todoQ, versionQ])
  const loading = PLAN_DOCTYPES.some((d) => queries[d].isLoading)
  const firstError = PLAN_DOCTYPES.map((d) => queries[d].error).find(Boolean)
  const current = useMemo(() => {
    const out: Partial<Record<PlanDoctype, PermRow[]>> = {}
    for (const d of PLAN_DOCTYPES) if (queries[d].data) out[d] = queries[d].data
    return out
  }, [queries])
  const plan = useMemo(() => buildPermissionPlan(current), [current])
  const apply = useApplyPermissionPlan()
  const [result, setResult] = useState<ApplyResult | null>(null)

  const onApply = () => {
    apply.mutate(plan, {
      onSuccess: (r) => {
        setResult(r)
        if (r.failed.length === 0) toast.success(`Applied ${r.applied.length} permission change${r.applied.length === 1 ? '' : 's'}`)
        else toast.error(`${r.failed.length} of ${plan.steps.length} changes failed`)
      },
      onError: (e) => toast.error(errorMessage(e)),
    })
  }

  return (
    <DiagCard
      icon={<ShieldCheck />}
      title="Permissions"
      testId="setup-permissions"
      actions={
        plan.steps.length > 0 ? (
          <Button size="sm" variant="primary" leftIcon={<Wand2 />} onClick={onApply} loading={apply.isPending} disabled={loading} data-testid="apply-permission-plan">
            Apply {plan.steps.length} change{plan.steps.length === 1 ? '' : 's'}
          </Button>
        ) : undefined
      }
    >
      <p className="mb-3 text-sm text-text-2">
        Desired state: Projects Managers edit tasks and projects; Projects Users read them, log their own time and can be listed on assignments and change history. Rows installed by Frappe HR are shown but never changed.
      </p>
      {loading ? (
        <div className="flex flex-col gap-2" aria-busy="true">
          <Skeleton height={20} />
          <Skeleton height={20} />
          <Skeleton height={20} />
        </div>
      ) : firstError ? (
        <CheckLine ok={false} label="Permissions could not be read" detail={errorMessage(firstError)} />
      ) : plan.steps.length === 0 ? (
        <CheckLine ok label="Role permissions match the desired state" />
      ) : (
        <ol className="flex flex-col divide-y divide-border rounded-control border border-border" data-testid="permission-plan">
          {plan.steps.map((s) => {
            const done = result?.applied.includes(s.id)
            const failed = result?.failed.find((f) => f.id === s.id)
            return (
              <li key={s.id} className="flex items-start gap-2.5 px-3 py-2">
                {done ? <CircleCheck className="mt-0.5 size-4 shrink-0 text-success" aria-hidden="true" /> : failed ? <CircleX className="mt-0.5 size-4 shrink-0 text-danger" aria-hidden="true" /> : <Badge variant="neutral" size="xs" className="mt-0.5 shrink-0 uppercase">{s.action}</Badge>}
                <div className="min-w-0">
                  <p className="text-sm text-text">{s.description}</p>
                  {failed && <p className="text-xs text-danger-fg">{failed.error}</p>}
                </div>
              </li>
            )
          })}
        </ol>
      )}
      {result && result.failed.length === 0 && plan.steps.length === 0 && <p className="mt-2 text-xs text-success-fg">Applied. Members now see the workspace read-only; managers keep full rights.</p>}
      <Collapsible title="Current rows" className="mt-3" defaultOpen={false} data-testid="permission-rows">
        <div className="flex flex-col gap-3">
          {PLAN_DOCTYPES.map((d) => (
            <div key={d}>
              <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-text-3">{d}</p>
              <ul className="flex flex-col divide-y divide-border rounded-control border border-border">
                {(queries[d].data ?? []).map((r) => (
                  <li key={`${r.role}:${r.permlevel}`} className="flex items-center gap-2 px-3 py-1.5 text-sm">
                    <span className={cn('w-44 shrink-0 truncate font-medium', isHrRow(r) ? 'text-text-3' : 'text-text')}>{r.role}</span>
                    <span className="w-10 shrink-0 text-xs tnum text-text-3">lvl {r.permlevel}</span>
                    <span className="min-w-0 flex-1 truncate text-text-2">{grantedFlags(r)}</span>
                    {r.custom && (
                      <Badge variant="outline" size="xs">
                        custom
                      </Badge>
                    )}
                  </li>
                ))}
                {(queries[d].data ?? []).length === 0 && <li className="px-3 py-1.5 text-sm text-text-3">No rows</li>}
              </ul>
            </div>
          ))}
        </div>
      </Collapsible>
    </DiagCard>
  )
}

/** User Permissions on Project: which projects a member may see. */
function VisibilityCard() {
  const { data: users } = useUsers()
  const { data: projects } = useProjects()
  const [user, setUser] = useState('')
  const permsQ = useUserPermissions(user || undefined, { enabled: !!user })
  const setPerm = useSetUserPermission()
  const serverAllowed = useMemo(() => new Set((permsQ.data ?? []).map((p) => p.for_value)), [permsQ.data])
  // Optimistic ticks: valid until the next server answer (dataUpdatedAt changes), then the server wins.
  const [pending, setPending] = useState<{ at: number; map: Record<string, boolean> }>({ at: 0, map: {} })
  const overrides = pending.at === permsQ.dataUpdatedAt ? pending.map : {}
  const isAllowed = (project: string) => overrides[project] ?? serverAllowed.has(project)
  const allowedCount = (projects ?? []).filter((p) => isAllowed(p.name)).length
  const restricted = allowedCount > 0

  const toggle = (project: string, on: boolean) => {
    if (!user) return
    setPending({ at: permsQ.dataUpdatedAt, map: { ...overrides, [project]: on } })
    setPerm.mutate(
      { user, project, on },
      {
        onSuccess: () => toast.success(on ? 'Project allowed' : 'Restriction removed'),
        onError: (e) => {
          setPending({ at: 0, map: {} })
          toast.error(errorMessage(e))
        },
      },
    )
  }

  return (
    <DiagCard icon={<Eye />} title="Member visibility" testId="setup-visibility">
      <p className="mb-3 text-sm text-text-2">
        By default every member sees every project. Ticking projects for a user adds <em>User Permission</em> rows (Allow = Project) so that user sees only those projects. Untick everything to lift the restriction. Other User Permissions (Company, Employee…) are never touched.
      </p>
      <label className="mb-3 block text-sm">
        <span className="mb-1 block text-xs font-medium text-text-2">User</span>
        <select value={user} onChange={(e) => setUser(e.target.value)} className={cn(inputBaseClass, 'h-8 px-2 text-sm')} data-testid="visibility-user">
          <option value="">Choose a user…</option>
          {(users ?? []).map((u) => (
            <option key={u.name} value={u.name}>
              {u.full_name} ({u.name})
            </option>
          ))}
        </select>
      </label>
      {user && (
        <>
          <p className="mb-2 text-xs text-text-3">{permsQ.isLoading ? 'Loading…' : restricted ? `${allowedCount} project${allowedCount === 1 ? '' : 's'} allowed; everything else is hidden from this user.` : 'No restriction: this user sees every project.'}</p>
          <ul className="grid gap-1 sm:grid-cols-2" data-testid="visibility-projects">
            {(projects ?? []).map((p) => (
              <li key={p.name}>
                <label className="flex items-center gap-2 rounded-control px-2 py-1 text-sm hover:bg-bg-hover">
                  <input type="checkbox" className="size-4 accent-brand" checked={isAllowed(p.name)} disabled={permsQ.isLoading} onChange={(e) => toggle(p.name, e.target.checked)} />
                  <span className="truncate text-text">{p.project_name}</span>
                  <span className="ml-auto shrink-0 text-xs text-text-3">{p.name}</span>
                </label>
              </li>
            ))}
          </ul>
        </>
      )}
    </DiagCard>
  )
}

export default function SetupPage() {
  const isAdmin = useIsAdmin()
  const isDemo = useIsDemo()
  const { data, isLoading, isFetching, error, refetch } = useDiagnostics({ enabled: isAdmin })

  if (!isAdmin) {
    return (
      <div className="flex min-h-0 flex-1 flex-col">
        <Topbar breadcrumb={[{ label: 'Setup', icon: <Wrench /> }]} />
        <EmptyState
          icon={ShieldAlert}
          title="Setup is for System Managers"
          description="Connection checks and the permission wizard are only available to administrators. Ask a System Manager if something looks wrong."
          className="min-h-0 flex-1"
          data-testid="setup-not-admin"
        />
      </div>
    )
  }

  const attention = data?.warnings.length ?? 0

  return (
    <div className="flex min-h-0 flex-1 flex-col" data-testid="setup-page">
      <Topbar
        breadcrumb={[{ label: 'Setup', icon: <Wrench /> }]}
        actions={
          <Button size="sm" variant="secondary" leftIcon={<RefreshCw className={cn(isFetching && 'animate-spin')} />} disabled={isFetching} onClick={() => void refetch()} data-testid="rerun-diagnostics">
            Run checks again
          </Button>
        }
      />
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex w-full max-w-[1100px] flex-col gap-5 px-6 py-6">
          <header>
            <h1 className="text-2xl font-semibold tracking-tight text-text">Setup</h1>
            <p className="text-sm text-text-2">Checks how this workspace is connected to ERPNext and whether the server is configured for Manna Projects.</p>
          </header>

          {isLoading && !data ? (
            <div className="grid gap-4 lg:grid-cols-2" aria-busy="true">
              {Array.from({ length: 4 }, (_, i) => (
                <Skeleton key={i} height={150} className="rounded-card" />
              ))}
            </div>
          ) : error && !data ? (
            <EmptyState icon={CircleAlert} title="Diagnostics could not run" description={errorMessage(error)} action={<Button onClick={() => void refetch()}>Try again</Button>} />
          ) : data ? (
            <>
              <div
                role="status"
                className={cn(
                  'flex items-center gap-3 rounded-card border px-4 py-3 text-sm',
                  attention === 0 ? 'border-success/30 bg-success/10 text-success-fg' : 'border-warning/30 bg-warning/10 text-warning-fg',
                )}
                data-testid="setup-summary"
              >
                {attention === 0 ? <ShieldCheck className="size-5 shrink-0" aria-hidden="true" /> : <TriangleAlert className="size-5 shrink-0" aria-hidden="true" />}
                <span className="font-medium">{attention === 0 ? 'All checks passed.' : `${attention} item${attention === 1 ? '' : 's'} need${attention === 1 ? 's' : ''} attention.`}</span>
                {attention > 0 && <span className="text-text-2">Use the Permissions and Change tracking cards below to fix them.</span>}
              </div>
              <Results d={data} isDemo={isDemo} />
            </>
          ) : null}

          <PermissionsCard />
          <VisibilityCard />
        </div>
      </div>
    </div>
  )
}
