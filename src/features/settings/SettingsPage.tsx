/**
 * SettingsPage — `/settings`: profile (read from the session), appearance
 * (theme light / dark / system, compact sidebar), demo-data reset (demo mode
 * only) and the keyboard shortcut list.
 *
 * Props: none (route element).
 */
import { useQueryClient } from '@tanstack/react-query'
import { Database, Keyboard, LogOut, Monitor, Moon, Palette, RotateCcw, Sun, UserRound } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { errorMessage, getMockAdapter } from '@/api'
import { Avatar, Badge, Button, Card, KeyValue, SegmentedControl, Switch, useConfirm } from '@/components/ui'
import { ShortcutList } from '@/components/layout/ShortcutsDialog'
import { Topbar } from '@/components/layout/Topbar'
import { useCurrentUser, useIsDemo, useSession } from '@/store/session'
import { useSidebarCollapsed, useTheme, useUi, type Theme } from '@/store/ui'

function Section({ icon, title, description, children, testId }: { icon: ReactNode; title: string; description?: string; children: ReactNode; testId?: string }) {
  return (
    <Card padding="lg" data-testid={testId}>
      <div className="mb-4 flex items-start gap-3">
        <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-lg bg-brand-soft text-brand [&_svg]:size-4" aria-hidden="true">
          {icon}
        </span>
        <div>
          <h2 className="text-md font-semibold text-text">{title}</h2>
          {description && <p className="text-sm text-text-2">{description}</p>}
        </div>
      </div>
      {children}
    </Card>
  )
}

export default function SettingsPage() {
  const user = useCurrentUser()
  const isDemo = useIsDemo()
  const theme = useTheme()
  const setTheme = useUi((s) => s.setTheme)
  const sidebarCollapsed = useSidebarCollapsed()
  const setSidebarCollapsed = useUi((s) => s.setSidebarCollapsed)
  const signOut = useSession((s) => s.signOut)
  const confirm = useConfirm()
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const [resetting, setResetting] = useState(false)

  const onReset = async () => {
    const ok = await confirm({
      title: 'Reset the demo workspace?',
      description: 'Every change you made in the demo (tasks, comments, time, meetings) is thrown away and the sample data is rebuilt for today.',
      destructive: true,
      confirmLabel: 'Reset demo data',
    })
    if (!ok) return
    setResetting(true)
    try {
      await getMockAdapter().reset()
      await queryClient.invalidateQueries()
      toast.success('Demo data reset')
    } catch (e) {
      toast.error(errorMessage(e, 'The demo data could not be reset'))
    } finally {
      setResetting(false)
    }
  }

  const onSignOut = async () => {
    await signOut()
    navigate('/login', { replace: true })
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col" data-testid="settings-page">
      <Topbar breadcrumb={[{ label: 'Settings' }]} />
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex w-full max-w-[880px] flex-col gap-5 px-6 py-6">
          <h1 className="text-2xl font-semibold tracking-tight text-text">Settings</h1>

          {user && (
            <Section icon={<UserRound />} title="Profile" description={isDemo ? 'Your demo identity. Switch people from the account menu.' : 'From your ERPNext user. Edit it in ERPNext.'} testId="settings-profile">
              <div className="flex flex-wrap items-start gap-5">
                <Avatar name={user.full_name} seed={user.name} src={user.user_image} size="lg" />
                <div className="min-w-0 flex-1">
                  <KeyValue
                    labelWidth={110}
                    items={[
                      { label: 'Name', value: user.full_name },
                      { label: 'Email', value: user.name },
                      {
                        label: 'Access',
                        value: (
                          <span className="flex flex-wrap gap-1">
                            <Badge variant={user.canEdit ? 'brand' : 'neutral'}>{user.canEdit ? 'Project Manager (can edit)' : 'Member (view only)'}</Badge>
                            {user.isAdmin && <Badge variant="info">Administrator</Badge>}
                          </span>
                        ),
                      },
                      { label: 'Roles', value: user.roles.length > 0 ? user.roles.join(', ') : 'Not readable for this account' },
                      { label: 'Employee', value: user.employee ?? 'No Employee record linked' },
                      { label: 'Workspace', value: isDemo ? <Badge variant="warning">Demo data (this browser only)</Badge> : 'ERPNext' },
                    ]}
                  />
                </div>
                <Button variant="secondary" leftIcon={<LogOut />} onClick={() => void onSignOut()}>
                  Sign out
                </Button>
              </div>
            </Section>
          )}

          <Section icon={<Palette />} title="Appearance" description="Saved in this browser." testId="settings-appearance">
            <div className="flex flex-col gap-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-medium text-text">Theme</p>
                  <p className="text-xs text-text-3">System follows your operating system setting.</p>
                </div>
                <SegmentedControl<Theme>
                  aria-label="Theme"
                  size="md"
                  value={theme}
                  onValueChange={setTheme}
                  options={[
                    { value: 'light', label: 'Light', icon: <Sun /> },
                    { value: 'dark', label: 'Dark', icon: <Moon /> },
                    { value: 'system', label: 'System', icon: <Monitor /> },
                  ]}
                  data-testid="theme-switch"
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
                <div>
                  <p className="text-sm font-medium text-text">Compact sidebar</p>
                  <p className="text-xs text-text-3">Show the sidebar as an icon rail.</p>
                </div>
                <Switch checked={sidebarCollapsed} onCheckedChange={setSidebarCollapsed} aria-label="Compact sidebar" size="md" />
              </div>
            </div>
          </Section>

          {isDemo && (
            <Section icon={<Database />} title="Demo data" description="The demo workspace lives in this browser’s storage and never touches ERPNext." testId="settings-demo">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="max-w-lg text-sm text-text-2">Rebuild the sample Manna Rubber workspace: projects, tasks, comments, time entries and meetings are regenerated around today’s date.</p>
                <Button variant="danger" leftIcon={<RotateCcw />} loading={resetting} onClick={() => void onReset()} data-testid="reset-demo">
                  Reset demo data
                </Button>
              </div>
            </Section>
          )}

          <Section icon={<Keyboard />} title="Keyboard shortcuts" description="Press ? anywhere to see this list." testId="settings-shortcuts">
            <ShortcutList className="grid gap-x-6 md:grid-cols-2 [&>section]:mb-4" />
          </Section>
        </div>
      </div>
    </div>
  )
}
