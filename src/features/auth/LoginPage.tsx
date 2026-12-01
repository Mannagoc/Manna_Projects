/**
 * LoginPage — ClickUp-style split layout: brand panel (left) and the sign-in
 * form (right): "Sign in with your ERPNext account" (email + password).
 * Redirects to `?next=` (same-origin paths only) after a successful sign-in,
 * and straight away when a session is already active.
 *
 * Demo: unless `VITE_ALLOW_DEMO === 'false'`, an "Explore the demo workspace"
 * button signs in to the in-browser sample workspace as the Project Manager
 * (`useSession().signInDemo`), and a seeded demo email + password `demo`
 * typed into the form signs in to the demo as that person.
 *
 * Props: none (route element).
 */
import { ArrowRight, CalendarCheck, ChartBar, CircleAlert, Eye, EyeOff, LayoutList, LockKeyhole, Mail, Sparkles, Users } from 'lucide-react'
import { useMemo, useState, type FormEvent } from 'react'
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom'
import type { AdapterMode } from '@/domain/types'
import { DEMO_PASSWORD } from '@/domain/constants'
import { errorMessage, getMockAdapter } from '@/api'
import { Badge, Button, Input, Label, Separator } from '@/components/ui'
import { useSession } from '@/store/session'

const DEMO_ALLOWED = import.meta.env.VITE_ALLOW_DEMO !== 'false'

/** Only same-origin app paths are allowed as a post-login target. */
function safeNext(raw: string | null): string {
  if (!raw) return '/'
  try {
    const decoded = decodeURIComponent(raw)
    if (!decoded.startsWith('/') || decoded.startsWith('//') || decoded.startsWith('/login')) return '/'
    return decoded
  } catch {
    return '/'
  }
}

const FEATURES = [
  { icon: LayoutList, title: 'Lists, boards and timelines', text: 'Every ERPNext project and task, in the views your team already knows.' },
  { icon: CalendarCheck, title: 'Deadlines that are recorded', text: 'Moved due dates, late days and who was responsible stay on file.' },
  { icon: Users, title: 'Daily work meeting', text: 'Walk through each person’s tasks and keep the minutes in ERPNext.' },
  { icon: ChartBar, title: 'Reports on completion', text: 'Planned vs actual days, extensions and per-person on-time rates.' },
] as const

export default function LoginPage() {
  const status = useSession((s) => s.status)
  const signIn = useSession((s) => s.signIn)
  const signInDemo = useSession((s) => s.signInDemo)
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const next = safeNext(params.get('next'))

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState<'form' | 'demo' | null>(null)

  const demoEmails = useMemo(() => (DEMO_ALLOWED ? new Set(getMockAdapter().auth.demoLogins().map((d) => d.email.toLowerCase())) : new Set<string>()), [])

  if (status === 'ready' && busy === null) return <Navigate to={next} replace />

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (busy) return
    setError(null)
    if (!email.trim() || !password) {
      setError('Enter your email and password.')
      return
    }
    // A seeded demo address with the demo password signs in to the demo workspace.
    const mode: AdapterMode = DEMO_ALLOWED && password === DEMO_PASSWORD && demoEmails.has(email.trim().toLowerCase()) ? 'mock' : 'erpnext'
    setBusy('form')
    try {
      await signIn(email, password, mode)
      navigate(next, { replace: true })
    } catch (err) {
      setError(errorMessage(err, 'Sign-in failed. Check your email and password.'))
      setBusy(null)
    }
  }

  const onDemo = async () => {
    if (busy) return
    setError(null)
    setBusy('demo')
    try {
      await signInDemo()
      navigate(next, { replace: true })
    } catch (err) {
      setError(errorMessage(err, 'The demo workspace could not be opened.'))
      setBusy(null)
    }
  }

  return (
    <div className="flex min-h-screen w-full bg-bg text-text" data-testid="login-page">
      {/* Brand panel */}
      <aside className="relative hidden w-[46%] max-w-[640px] shrink-0 flex-col justify-between overflow-hidden bg-[linear-gradient(140deg,#7b68ee_0%,#6c5ce7_45%,#4b3fc4_100%)] p-10 text-white lg:flex">
        <div aria-hidden="true" className="pointer-events-none absolute -right-24 -top-24 size-96 rounded-full bg-white/10 blur-2xl" />
        <div aria-hidden="true" className="pointer-events-none absolute -bottom-32 -left-16 size-[28rem] rounded-full bg-[#fd71af]/25 blur-3xl" />
        <div className="relative flex items-center gap-2.5">
          <span className="inline-flex size-9 items-center justify-center rounded-lg bg-white text-lg font-bold text-brand shadow-md">M</span>
          <span className="text-lg font-semibold tracking-tight">Manna Projects</span>
        </div>
        <div className="relative">
          <h1 className="max-w-md text-3xl font-semibold leading-tight tracking-tight">One place for every project at Manna Rubber.</h1>
          <p className="mt-3 max-w-md text-md text-white/80">Plan, track and review work on top of the ERPNext you already use. Nothing to install, nothing to copy across.</p>
          <ul className="mt-8 grid max-w-lg gap-4">
            {FEATURES.map(({ icon: Icon, title, text }) => (
              <li key={title} className="flex gap-3">
                <span className="mt-0.5 inline-flex size-8 shrink-0 items-center justify-center rounded-lg bg-white/15 ring-1 ring-white/20">
                  <Icon className="size-4" aria-hidden="true" />
                </span>
                <span>
                  <span className="block text-md font-semibold">{title}</span>
                  <span className="block text-sm text-white/75">{text}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
        <p className="relative text-xs text-white/60">Runs on ERPNext Projects, Tasks, Timesheets and Events.</p>
      </aside>

      {/* Form */}
      <main className="flex flex-1 items-center justify-center px-6 py-10">
        <div className="w-full max-w-[400px]">
          <div className="mb-8 flex items-center gap-2.5 lg:hidden">
            <span className="inline-flex size-8 items-center justify-center rounded-md bg-brand text-md font-bold text-brand-fg">M</span>
            <span className="text-md font-semibold">Manna Projects</span>
          </div>
          <h2 className="text-2xl font-semibold tracking-tight text-text">Welcome back</h2>
          <p className="mt-1 text-base text-text-2">Sign in with your ERPNext account</p>

          <form className="mt-6 flex flex-col gap-4" onSubmit={(e) => void onSubmit(e)} noValidate data-testid="login-form">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="login-email">Email</Label>
              <Input
                id="login-email"
                type="email"
                size="md"
                autoComplete="username"
                autoFocus
                placeholder="you@mannarubber.com"
                leftIcon={<Mail />}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                invalid={!!error}
                data-testid="login-email"
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="login-password">Password</Label>
              <div className="relative">
                <Input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  size="md"
                  autoComplete="current-password"
                  placeholder="Your ERPNext password"
                  leftIcon={<LockKeyhole />}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  invalid={!!error}
                  className="pr-9"
                  data-testid="login-password"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute inset-y-0 right-0 flex w-9 items-center justify-center rounded-r-control text-text-3 outline-none hover:text-text focus-visible:outline-2 focus-visible:outline-brand"
                >
                  {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                </button>
              </div>
            </div>

            {error && (
              <div role="alert" className="flex items-start gap-2 rounded-control border border-danger/30 bg-danger/8 px-3 py-2 text-sm text-danger-fg" data-testid="login-error">
                <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                <span>{error}</span>
              </div>
            )}

            <Button type="submit" variant="primary" size="md" fullWidth loading={busy === 'form'} disabled={busy !== null} rightIcon={<ArrowRight />} data-testid="login-submit">
              Sign in
            </Button>
          </form>

          {DEMO_ALLOWED && (
            <>
              <Separator label="or" className="my-6 uppercase tracking-wide" />
              <div className="rounded-card border border-dashed border-border-strong bg-bg-subtle p-4">
                <div className="mb-2 flex items-center gap-2">
                  <Sparkles className="size-4 text-brand" aria-hidden="true" />
                  <span className="text-sm font-semibold text-text">Demo workspace</span>
                  <Badge variant="warning" size="xs">
                    Sample data
                  </Badge>
                </div>
                <p className="mb-3 text-sm text-text-2">Try the app on a made-up Manna Rubber workspace that lives only in this browser. Nothing is sent to ERPNext.</p>
                <Button variant="secondary" size="md" fullWidth loading={busy === 'demo'} disabled={busy !== null} onClick={() => void onDemo()} data-testid="demo-button">
                  Explore the demo workspace
                </Button>
                <p className="mt-2 text-center text-xs text-text-3" data-testid="demo-hint">
                  Demo: any seeded email, password <span className="font-mono font-medium text-text-2">{DEMO_PASSWORD}</span>
                </p>
              </div>
            </>
          )}

          <p className="mt-8 text-center text-xs text-text-3">Forgot your password? Reset it from the ERPNext sign-in page or ask your administrator.</p>
        </div>
      </main>
    </div>
  )
}
