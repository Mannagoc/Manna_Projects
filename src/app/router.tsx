/**
 * Route table (ARCHITECTURE §3). Pages are lazy-loaded; the shell shows a
 * skeleton while a chunk loads. Everything except /login (and /dev/ui in
 * development) sits behind the auth gate.
 */
import { Suspense, lazy, type ReactNode } from 'react'
import { Navigate, createBrowserRouter, useLocation, useNavigate, useParams } from 'react-router-dom'
import { CircleAlert, Compass } from 'lucide-react'
import { Button, EmptyState, Spinner } from '@/components/ui'
import { useTask } from '@/queries/useTask'
import { useSession } from '@/store/session'
import { AppShell } from '@/components/layout/AppShell'
import { PageSkeleton } from '@/components/layout/PageSkeleton'

const LoginPage = lazy(() => import('@/features/auth/LoginPage'))
const HomePage = lazy(() => import('@/features/home/HomePage'))
const InboxPage = lazy(() => import('@/features/inbox/InboxPage'))
const EverythingPage = lazy(() => import('@/features/everything/EverythingPage'))
const SpacePage = lazy(() => import('@/features/space/SpacePage'))
const ProjectPage = lazy(() => import('@/features/project/ProjectPage'))
const MeetingPage = lazy(() => import('@/features/meeting/MeetingPage'))
const ReportsPage = lazy(() => import('@/features/reports/ReportsPage'))
const ProjectReport = lazy(() => import('@/features/reports/ProjectReport'))
const DashboardPage = lazy(() => import('@/features/dashboard/DashboardPage'))
const SetupPage = lazy(() => import('@/features/admin/SetupPage'))
const SettingsPage = lazy(() => import('@/features/settings/SettingsPage'))
const UiGallery = lazy(() => import('@/features/dev/UiGallery'))

function FullScreenSpinner() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-bg text-text-3">
      <Spinner size="lg" label="Restoring your session" />
    </div>
  )
}

/** Waits for the session restore, then renders the app or sends the user to /login?next=. */
function AuthGate() {
  const status = useSession((s) => s.status)
  const location = useLocation()
  if (status === 'idle' || status === 'authenticating') return <FullScreenSpinner />
  if (status === 'signedOut') {
    const next = `${location.pathname}${location.search}`
    const search = next && next !== '/' ? `?next=${encodeURIComponent(next)}` : ''
    return <Navigate to={`/login${search}`} replace />
  }
  return <AppShell />
}

/** /task/:name resolves the task and redirects to its project list with ?task=<name>. */
function TaskRedirect() {
  const { name = '' } = useParams()
  const navigate = useNavigate()
  const { data, isError, error } = useTask(name)
  if (data) {
    const target = data.task.project ? `/project/${encodeURIComponent(data.task.project)}/list` : '/everything/list'
    return <Navigate to={`${target}?task=${encodeURIComponent(name)}`} replace />
  }
  if (isError) {
    return (
      <EmptyState
        icon={CircleAlert}
        title="Task not found"
        description={error instanceof Error ? error.message : `${name} could not be loaded.`}
        action={<Button onClick={() => navigate('/')}>Go home</Button>}
        className="h-full"
      />
    )
  }
  return <PageSkeleton />
}

function NotFound() {
  const navigate = useNavigate()
  return (
    <EmptyState
      icon={Compass}
      title="Page not found"
      description="The page you are looking for does not exist."
      action={
        <Button variant="primary" onClick={() => navigate('/')}>
          Go home
        </Button>
      }
      className="h-full"
    />
  )
}

function Page({ children }: { children: ReactNode }) {
  return <Suspense fallback={<PageSkeleton />}>{children}</Suspense>
}

const devRoutes = import.meta.env.DEV
  ? [
      {
        path: '/dev/ui',
        element: (
          <Page>
            <UiGallery />
          </Page>
        ),
      },
    ]
  : []

export { PageSkeleton }

export const router = createBrowserRouter([
  {
    path: '/login',
    element: (
      <Page>
        <LoginPage />
      </Page>
    ),
  },
  ...devRoutes,
  {
    path: '/',
    element: <AuthGate />,
    children: [
      {
        index: true,
        element: (
          <Page>
            <HomePage />
          </Page>
        ),
      },
      {
        path: 'inbox',
        element: (
          <Page>
            <InboxPage />
          </Page>
        ),
      },
      {
        path: 'everything/:view?',
        element: (
          <Page>
            <EverythingPage />
          </Page>
        ),
      },
      {
        path: 'space/:projectType',
        element: (
          <Page>
            <SpacePage />
          </Page>
        ),
      },
      {
        path: 'project/:name/:view?',
        element: (
          <Page>
            <ProjectPage />
          </Page>
        ),
      },
      { path: 'task/:name', element: <TaskRedirect /> },
      {
        path: 'meeting',
        element: (
          <Page>
            <MeetingPage />
          </Page>
        ),
      },
      {
        path: 'reports',
        element: (
          <Page>
            <ReportsPage />
          </Page>
        ),
      },
      {
        path: 'reports/project/:name',
        element: (
          <Page>
            <ProjectReport />
          </Page>
        ),
      },
      {
        path: 'dashboard',
        element: (
          <Page>
            <DashboardPage />
          </Page>
        ),
      },
      {
        path: 'setup',
        element: (
          <Page>
            {/* SetupPage shows its own "Setup is for System Managers" state to non-admins */}
            <SetupPage />
          </Page>
        ),
      },
      {
        path: 'settings',
        element: (
          <Page>
            <SettingsPage />
          </Page>
        ),
      },
      { path: '*', element: <NotFound /> },
    ],
  },
])
