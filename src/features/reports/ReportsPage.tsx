/**
 * ReportsPage — `/reports`: Projects · People · Lateness ledger tabs
 * (ARCHITECTURE §7 Reports). Loads every task (closed included), the
 * projects, users, time entries and meetings once; the deadline history
 * (Versions + ToDo assignments) comes through `useLatenessContext`. The
 * active tab lives in `?tab=` so links and the task modal (`?task=`) coexist.
 * A calendar / business-day toggle (remembered in this browser) feeds the
 * day arithmetic of every tab. Members see the same reports read-only.
 *
 * Props: none (route element).
 */
import { AlarmClock, ChartBar, CircleAlert, FolderKanban, Users } from 'lucide-react'
import { useCallback, useMemo, type ReactNode } from 'react'
import { useSearchParams } from 'react-router-dom'
import type { MeetingQuery } from '@/domain/types'
import { today as todayFn } from '@/domain/dates'
import { errorMessage } from '@/api'
import { useLocalStorage } from '@/lib/useLocalStorage'
import { Button, EmptyState, SegmentedControl, SkeletonRows, Tabs, TabsContent, TabsList, TabsTrigger, Tooltip } from '@/components/ui'
import { Topbar } from '@/components/layout/Topbar'
import { useMeetings } from '@/queries/useMeetings'
import { useProjects, useSpaces } from '@/queries/useProjects'
import { useAllTasks } from '@/queries/useTasks'
import { useTimeEntries } from '@/queries/useTimesheets'
import { useUsers } from '@/queries/useUsers'
import { LatenessLedger } from './LatenessLedger'
import { PeopleReport } from './PeopleReport'
import { ProjectsReport } from './ProjectsReport'
import { workspaceSpanStart } from './reportModel'
import { useLatenessContext } from './useLatenessContext'

type TabKey = 'projects' | 'people' | 'ledger'
type DayBasis = 'calendar' | 'business'

const TABS: ReadonlyArray<{ key: TabKey; label: string; icon: ReactNode }> = [
  { key: 'projects', label: 'Projects', icon: <FolderKanban /> },
  { key: 'people', label: 'People', icon: <Users /> },
  { key: 'ledger', label: 'Lateness ledger', icon: <AlarmClock /> },
]

function isTabKey(v: string | null): v is TabKey {
  return v === 'projects' || v === 'people' || v === 'ledger'
}

export default function ReportsPage() {
  const [params, setParams] = useSearchParams()
  const tabParam = params.get('tab')
  const tab: TabKey = isTabKey(tabParam) ? tabParam : 'projects'
  const setTab = useCallback(
    (next: string) => {
      setParams(
        (prev) => {
          const p = new URLSearchParams(prev)
          p.set('tab', next)
          return p
        },
        { replace: true },
      )
    },
    [setParams],
  )
  const [dayBasis, setDayBasis] = useLocalStorage<DayBasis>('manna-projects.reports.dayBasis', 'calendar')
  const today = todayFn()

  const tasksQ = useAllTasks(true)
  const projectsQ = useProjects()
  const { data: users } = useUsers()
  const { data: spaces } = useSpaces()
  const { data: timeEntries } = useTimeEntries()
  const tasks = tasksQ.data
  const projects = projectsQ.data

  const meetingQuery = useMemo<MeetingQuery>(() => ({ from: workspaceSpanStart(projects ?? [], tasks ?? [], today), to: today }), [projects, tasks, today])
  const { data: meetings } = useMeetings(meetingQuery, { enabled: !!tasks && !!projects })

  const sources = useMemo(() => ({ timeEntries, meetings, business: dayBasis === 'business' }), [timeEntries, meetings, dayBasis])
  const { ctx, loading: historyLoading, historyEnabled } = useLatenessContext(tasks, sources)

  const loading = (tasksQ.isLoading && !tasks) || (projectsQ.isLoading && !projects)
  const error = (!tasks && tasksQ.error) || (!projects && projectsQ.error) || null
  const retry = () => {
    void tasksQ.refetch()
    void projectsQ.refetch()
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col" data-testid="reports-page">
      <Topbar
        breadcrumb={[{ label: 'Reports', icon: <ChartBar /> }]}
        actions={
          <Tooltip content="How planned, actual and late days are counted">
            <span className="inline-flex">
              <SegmentedControl<DayBasis>
                aria-label="Day basis"
                size="xs"
                value={dayBasis}
                onValueChange={setDayBasis}
                options={[
                  { value: 'calendar', label: 'Calendar days' },
                  { value: 'business', label: 'Working days' },
                ]}
                data-testid="reports-day-basis"
              />
            </span>
          </Tooltip>
        }
      />
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex w-full max-w-[1400px] flex-col gap-4 px-6 py-5">
          <Tabs value={tab} onValueChange={setTab}>
            <TabsList data-no-print>
              {TABS.map((t) => (
                <TabsTrigger key={t.key} value={t.key} icon={t.icon} data-testid={`reports-tab-trigger-${t.key}`}>
                  {t.label}
                </TabsTrigger>
              ))}
            </TabsList>
            {loading ? (
              <div className="pt-4" aria-busy="true" data-testid="reports-loading">
                <SkeletonRows rows={8} columns={5} />
              </div>
            ) : error ? (
              <EmptyState icon={CircleAlert} title="Reports could not load" description={errorMessage(error)} action={<Button onClick={retry}>Try again</Button>} data-testid="reports-error" />
            ) : (
              <>
                <TabsContent value="projects" className="pt-4">
                  <ProjectsReport projects={projects ?? []} spaces={spaces ?? []} tasks={tasks ?? []} ctx={ctx} today={today} historyLoading={historyLoading} />
                </TabsContent>
                <TabsContent value="people" className="pt-4">
                  <PeopleReport users={users ?? []} projects={projects ?? []} tasks={tasks ?? []} baseCtx={ctx} today={today} />
                </TabsContent>
                <TabsContent value="ledger" className="pt-4">
                  <LatenessLedger tasks={tasks ?? []} projects={projects ?? []} users={users ?? []} ctx={ctx} today={today} historyEnabled={historyEnabled} />
                </TabsContent>
              </>
            )}
          </Tabs>
        </div>
      </div>
    </div>
  )
}
