/**
 * UserMenu — avatar trigger with the signed-in user, theme toggle, the demo
 * user switcher (mock mode only: shows the view-only member experience),
 * Settings and Sign out.
 *
 * Props: `size?` (avatar size), `className?`.
 */
import { Check, LogOut, Monitor, Moon, Settings, Sun, UserRound, Users } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { getMockAdapter } from '@/api'
import { errorMessage } from '@/api'
import { cn } from '@/lib/cn'
import {
  Avatar,
  Badge,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from '@/components/ui'
import { useCurrentUser, useIsDemo, useSession } from '@/store/session'
import { useTheme, useUi, type Theme } from '@/store/ui'

export interface UserMenuProps {
  size?: 'sm' | 'md'
  className?: string
}

export function UserMenu({ size = 'sm', className }: UserMenuProps) {
  const user = useCurrentUser()
  const isDemo = useIsDemo()
  const theme = useTheme()
  const setTheme = useUi((s) => s.setTheme)
  const signOut = useSession((s) => s.signOut)
  const switchDemoUser = useSession((s) => s.switchDemoUser)
  const navigate = useNavigate()

  if (!user) return null
  const demoLogins = isDemo ? getMockAdapter().auth.demoLogins() : []

  const onSignOut = async () => {
    await signOut()
    navigate('/login', { replace: true })
  }

  const onSwitch = async (email: string) => {
    try {
      const u = await switchDemoUser(email)
      toast.success(`Now viewing as ${u.full_name}${u.canEdit ? '' : ' (view only)'}`)
    } catch (e) {
      toast.error(errorMessage(e))
    }
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={`Account: ${user.full_name}`}
          className={cn('inline-flex shrink-0 rounded-full outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand', className)}
          data-testid="user-menu"
        >
          <Avatar name={user.full_name} seed={user.name} src={user.user_image} size={size === 'md' ? 'md' : 'sm'} />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-[240px]">
        <div className="flex items-center gap-2.5 px-2 py-2">
          <Avatar name={user.full_name} seed={user.name} src={user.user_image} size="md" />
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-text">{user.full_name}</p>
            <p className="truncate text-xs text-text-3">{user.name}</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-1 px-2 pb-2">
          <Badge variant={user.canEdit ? 'brand' : 'neutral'}>{user.canEdit ? 'Project Manager' : 'Member · view only'}</Badge>
          {user.isAdmin && <Badge variant="info">Admin</Badge>}
          {isDemo && <Badge variant="warning">Demo</Badge>}
        </div>
        <DropdownMenuSeparator />
        <DropdownMenuLabel>Theme</DropdownMenuLabel>
        <DropdownMenuRadioGroup value={theme} onValueChange={(v) => setTheme(v as Theme)}>
          <DropdownMenuRadioItem value="light" icon={<Sun />}>
            Light
          </DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="dark" icon={<Moon />}>
            Dark
          </DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="system" icon={<Monitor />}>
            System
          </DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
        {isDemo && demoLogins.length > 0 && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuSub>
              <DropdownMenuSubTrigger icon={<Users />}>Switch demo user</DropdownMenuSubTrigger>
              <DropdownMenuSubContent className="min-w-[260px]">
                <DropdownMenuLabel>Sign in as…</DropdownMenuLabel>
                {demoLogins.map((d) => (
                  <DropdownMenuItem key={d.email} onSelect={() => void onSwitch(d.email)} icon={<UserRound />} hint={d.canEdit ? 'PM' : 'view only'} data-testid={`switch-user-${d.email}`}>
                    <span className="flex items-center gap-1.5">
                      <span className="truncate">{d.full_name}</span>
                      {d.email === user.name && <Check className="size-3.5 text-brand" />}
                    </span>
                  </DropdownMenuItem>
                ))}
              </DropdownMenuSubContent>
            </DropdownMenuSub>
          </>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem icon={<Settings />} onSelect={() => navigate('/settings')}>
          Settings
        </DropdownMenuItem>
        <DropdownMenuItem icon={<LogOut />} onSelect={() => void onSignOut()} data-testid="sign-out">
          Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export default UserMenu
