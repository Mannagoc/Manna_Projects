/**
 * Sidebar (ARCHITECTURE §4): 260px, collapsible to a 56px icon rail
 * (persisted in the ui store). Workspace header + user menu, search (⌘K),
 * Home · Inbox (unread badge) · Everything · Dashboard · Reports · Meeting,
 * Favorites, the Spaces tree (Project Types → projects; untyped projects
 * under "General"), hover "+" for editors, Setup (admins), Settings, collapse.
 *
 * Props: `className?`.
 */
import {
  Activity,
  Bell,
  Calendar,
  ChartBar,
  ChevronRight,
  FolderKanban,
  House,
  Inbox,
  Layers,
  LayoutDashboard,
  PanelLeft,
  PanelLeftClose,
  Plus,
  Search,
  Settings,
  Star,
  Wrench,
} from 'lucide-react'
import { useMemo, useState, type ReactNode } from 'react'
import { NavLink, useMatch } from 'react-router-dom'
import type { Project, Space } from '@/domain/types'
import { GENERAL_SPACE, colorForString } from '@/domain/constants'
import { cn } from '@/lib/cn'
import { IconButton, Kbd, Tooltip } from '@/components/ui'
import { useProjects, useSpaces } from '@/queries/useProjects'
import { useUnreadCount } from '@/queries/useNotifications'
import { useFavoriteNames } from '@/store/favorites'
import { useCanEdit, useIsAdmin } from '@/store/session'
import { useSidebarCollapsed, useUi } from '@/store/ui'
import { UserMenu } from './UserMenu'

export interface SidebarProps {
  className?: string
}

interface NavItemProps {
  to: string
  icon: ReactNode
  label: string
  badge?: number
  collapsed: boolean
  end?: boolean
}

function NavItem({ to, icon, label, badge, collapsed, end }: NavItemProps) {
  const link = (
    <NavLink
      to={to}
      end={end}
      className={({ isActive }) =>
        cn(
          'group flex h-8 items-center gap-2.5 rounded-control px-2 text-md font-medium text-text-2 outline-none transition-colors',
          'hover:bg-bg-hover hover:text-text focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-brand',
          isActive && 'bg-brand-soft text-brand hover:bg-brand-soft hover:text-brand',
          collapsed && 'justify-center px-0',
        )
      }
      aria-label={label}
    >
      <span className="relative inline-flex shrink-0 [&_svg]:size-4">
        {icon}
        {collapsed && badge ? <span className="absolute -right-1.5 -top-1 size-2 rounded-full bg-danger" aria-hidden="true" /> : null}
      </span>
      {!collapsed && <span className="flex-1 truncate">{label}</span>}
      {!collapsed && badge ? (
        <span className="rounded-full bg-danger px-1.5 text-2xs font-semibold leading-4 text-white" aria-label={`${badge} unread`}>
          {badge > 99 ? '99+' : badge}
        </span>
      ) : null}
    </NavLink>
  )
  return collapsed ? (
    <Tooltip content={label} side="right">
      {link}
    </Tooltip>
  ) : (
    link
  )
}

function SpaceAvatar({ name, size = 'sm' }: { name: string; size?: 'sm' | 'md' }) {
  const color = colorForString(name)
  return (
    <span
      className={cn('inline-flex shrink-0 items-center justify-center rounded-md font-semibold uppercase text-white', size === 'sm' ? 'size-5 text-2xs' : 'size-7 text-xs')}
      style={{ backgroundColor: color }}
      aria-hidden="true"
    >
      {name.charAt(0)}
    </span>
  )
}

function ProjectLink({ project, collapsed }: { project: Project; collapsed: boolean }) {
  const link = (
    <NavLink
      to={`/project/${encodeURIComponent(project.name)}`}
      className={({ isActive }) =>
        cn(
          'group flex h-7 items-center gap-2 rounded-control pl-8 pr-2 text-sm text-text-2 outline-none transition-colors',
          'hover:bg-bg-hover hover:text-text focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-brand',
          isActive && 'bg-brand-soft text-brand hover:bg-brand-soft hover:text-brand',
          collapsed && 'justify-center px-0',
        )
      }
      aria-label={project.project_name}
      title={project.project_name}
    >
      <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: colorForString(project.name) }} aria-hidden="true" />
      {!collapsed && <span className="flex-1 truncate">{project.project_name}</span>}
      {!collapsed && project.status !== 'Open' && <span className="text-2xs uppercase text-text-3">{project.status}</span>}
    </NavLink>
  )
  return link
}

interface SpaceGroup {
  space: Space
  projects: Project[]
}

export function Sidebar({ className }: SidebarProps) {
  const collapsed = useSidebarCollapsed()
  const toggleSidebar = useUi((s) => s.toggleSidebar)
  const openModal = useUi((s) => s.openModal)
  const canEdit = useCanEdit()
  const isAdmin = useIsAdmin()
  const unread = useUnreadCount()
  const { data: spaces } = useSpaces()
  const { data: projects } = useProjects()
  const favorites = useFavoriteNames()
  const activeProject = useMatch('/project/:name/*')
  const [closedSpaces, setClosedSpaces] = useState<Set<string>>(() => new Set())

  const groups = useMemo<SpaceGroup[]>(() => {
    const list = projects ?? []
    const known = new Map<string, SpaceGroup>()
    for (const s of spaces ?? []) known.set(s.name, { space: s, projects: [] })
    for (const p of list) {
      const key = p.project_type ?? GENERAL_SPACE
      let g = known.get(key)
      if (!g) {
        g = { space: { name: key, description: null, color: colorForString(key) }, projects: [] }
        known.set(key, g)
      }
      g.projects.push(p)
    }
    const out = [...known.values()]
    for (const g of out) g.projects.sort((a, b) => a.project_name.localeCompare(b.project_name))
    out.sort((a, b) => (a.space.name === GENERAL_SPACE ? 1 : b.space.name === GENERAL_SPACE ? -1 : a.space.name.localeCompare(b.space.name)))
    return out
  }, [spaces, projects])

  const favoriteProjects = useMemo(() => favorites.map((n) => (projects ?? []).find((p) => p.name === n)).filter((p): p is Project => !!p), [favorites, projects])

  const toggleSpace = (name: string) =>
    setClosedSpaces((prev) => {
      const next = new Set(prev)
      if (next.has(name)) next.delete(name)
      else next.add(name)
      return next
    })

  return (
    <aside
      className={cn(
        'flex h-full shrink-0 flex-col border-r border-border bg-bg-sidebar transition-[width] duration-150',
        collapsed ? 'w-rail' : 'w-sidebar',
        className,
      )}
      data-collapsed={collapsed ? '' : undefined}
      aria-label="Sidebar"
    >
      {/* Workspace header */}
      <div className={cn('flex h-topbar shrink-0 items-center gap-2 border-b border-border px-3', collapsed && 'justify-center px-0')}>
        <NavLink to="/" className="flex min-w-0 items-center gap-2 rounded-control outline-none focus-visible:outline-2 focus-visible:outline-brand" aria-label="Manna Projects home">
          <span className="inline-flex size-7 shrink-0 items-center justify-center rounded-md bg-brand text-sm font-bold text-brand-fg">M</span>
          {!collapsed && <span className="truncate text-md font-semibold text-text">Manna Projects</span>}
        </NavLink>
        {!collapsed && (
          <div className="ml-auto flex items-center gap-1">
            <UserMenu />
          </div>
        )}
      </div>

      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-2 py-2">
        {/* Search */}
        {collapsed ? (
          <Tooltip content="Search" side="right" shortcut="mod+k">
            <button
              type="button"
              onClick={() => openModal('commandPalette')}
              aria-label="Search"
              className="mb-2 flex h-8 items-center justify-center rounded-control text-text-2 hover:bg-bg-hover hover:text-text"
            >
              <Search className="size-4" />
            </button>
          </Tooltip>
        ) : (
          <button
            type="button"
            onClick={() => openModal('commandPalette')}
            className="mb-2 flex h-8 items-center gap-2 rounded-control border border-border bg-bg px-2 text-sm text-text-3 transition-colors hover:border-border-strong hover:text-text-2"
          >
            <Search className="size-4" />
            <span className="flex-1 text-left">Search…</span>
            <Kbd>⌘K</Kbd>
          </button>
        )}

        <nav className="flex flex-col gap-0.5" aria-label="Main">
          <NavItem to="/" end icon={<House />} label="Home" collapsed={collapsed} />
          <NavItem to="/inbox" icon={<Inbox />} label="Inbox" badge={unread} collapsed={collapsed} />
          <NavItem to="/everything" icon={<Layers />} label="Everything" collapsed={collapsed} />
          <NavItem to="/dashboard" icon={<LayoutDashboard />} label="Dashboard" collapsed={collapsed} />
          <NavItem to="/reports" icon={<ChartBar />} label="Reports" collapsed={collapsed} />
          <NavItem to="/meeting" icon={<Calendar />} label="Meeting" collapsed={collapsed} />
        </nav>

        {favoriteProjects.length > 0 && (
          <section className="mt-4" aria-label="Favorites">
            {!collapsed && (
              <h2 className="mb-1 flex h-6 items-center gap-1.5 px-2 text-2xs font-semibold uppercase tracking-wide text-text-3">
                <Star className="size-3" /> Favorites
              </h2>
            )}
            <div className="flex flex-col gap-0.5">
              {favoriteProjects.map((p) =>
                collapsed ? (
                  <Tooltip key={p.name} content={p.project_name} side="right">
                    <NavLink
                      to={`/project/${encodeURIComponent(p.name)}`}
                      aria-label={p.project_name}
                      className={({ isActive }) => cn('flex h-8 items-center justify-center rounded-control hover:bg-bg-hover', isActive && 'bg-brand-soft')}
                    >
                      <span className="size-2.5 rounded-full" style={{ backgroundColor: colorForString(p.name) }} />
                    </NavLink>
                  </Tooltip>
                ) : (
                  <NavLink
                    key={p.name}
                    to={`/project/${encodeURIComponent(p.name)}`}
                    className={({ isActive }) =>
                      cn('flex h-7 items-center gap-2 rounded-control px-2 text-sm text-text-2 hover:bg-bg-hover hover:text-text', isActive && 'bg-brand-soft text-brand hover:bg-brand-soft hover:text-brand')
                    }
                  >
                    <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: colorForString(p.name) }} aria-hidden="true" />
                    <span className="truncate">{p.project_name}</span>
                  </NavLink>
                ),
              )}
            </div>
          </section>
        )}

        <section className="mt-4" aria-label="Spaces">
          {!collapsed && (
            <div className="mb-1 flex h-6 items-center px-2">
              <h2 className="flex items-center gap-1.5 text-2xs font-semibold uppercase tracking-wide text-text-3">
                <FolderKanban className="size-3" /> Spaces
              </h2>
              {canEdit && (
                <IconButton
                  label="New project"
                  icon={<Plus />}
                  size="xs"
                  className="ml-auto"
                  onClick={() => openModal('newProject')}
                  data-testid="sidebar-new-project"
                />
              )}
            </div>
          )}
          <div className="flex flex-col gap-0.5">
            {groups.map(({ space, projects: list }) => {
              const open = !closedSpaces.has(space.name)
              const spaceActive = activeProject && list.some((p) => p.name === decodeURIComponent(activeProject.params.name ?? ''))
              if (collapsed) {
                return (
                  <Tooltip key={space.name} content={space.name} side="right">
                    <NavLink
                      to={`/space/${encodeURIComponent(space.name)}`}
                      aria-label={space.name}
                      className={({ isActive }) => cn('flex h-8 items-center justify-center rounded-control hover:bg-bg-hover', (isActive || spaceActive) && 'bg-brand-soft')}
                    >
                      <SpaceAvatar name={space.name} />
                    </NavLink>
                  </Tooltip>
                )
              }
              return (
                <div key={space.name} className="flex flex-col">
                  <div className="group flex h-8 items-center gap-1 rounded-control pr-1 hover:bg-bg-hover">
                    <button
                      type="button"
                      aria-expanded={open}
                      aria-label={`${open ? 'Collapse' : 'Expand'} ${space.name}`}
                      onClick={() => toggleSpace(space.name)}
                      className="flex size-6 shrink-0 items-center justify-center rounded-sm text-text-3 hover:text-text"
                    >
                      <ChevronRight className={cn('size-3.5 transition-transform', open && 'rotate-90')} />
                    </button>
                    <NavLink
                      to={`/space/${encodeURIComponent(space.name)}`}
                      className={({ isActive }) => cn('flex min-w-0 flex-1 items-center gap-2 rounded-control py-1 text-md font-medium text-text', isActive && 'text-brand')}
                    >
                      <SpaceAvatar name={space.name} />
                      <span className="truncate">{space.name}</span>
                      <span className="ml-auto text-2xs text-text-3">{list.length}</span>
                    </NavLink>
                    {canEdit && (
                      <IconButton
                        label={`New project in ${space.name}`}
                        icon={<Plus />}
                        size="xs"
                        className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
                        onClick={() => openModal('newProject', { project_type: space.name === GENERAL_SPACE ? null : space.name })}
                      />
                    )}
                  </div>
                  {open && (
                    <div className="flex flex-col gap-0.5">
                      {list.length === 0 && <p className="pl-8 text-xs text-text-3">No projects</p>}
                      {list.map((p) => (
                        <ProjectLink key={p.name} project={p} collapsed={false} />
                      ))}
                    </div>
                  )}
                </div>
              )
            })}
            {groups.length === 0 && !collapsed && <p className="px-2 text-xs text-text-3">No projects yet.</p>}
          </div>
        </section>
      </div>

      <div className={cn('flex shrink-0 flex-col gap-0.5 border-t border-border p-2', collapsed && 'items-center')}>
        {collapsed && (
          <Tooltip content="Account" side="right">
            <span className="mb-1 inline-flex">
              <UserMenu />
            </span>
          </Tooltip>
        )}
        {isAdmin && <NavItem to="/setup" icon={<Wrench />} label="Setup" collapsed={collapsed} />}
        <NavItem to="/settings" icon={<Settings />} label="Settings" collapsed={collapsed} />
        <Tooltip content={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} side="right">
          <button
            type="button"
            onClick={toggleSidebar}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className={cn('flex h-8 items-center gap-2.5 rounded-control px-2 text-md text-text-3 hover:bg-bg-hover hover:text-text', collapsed && 'justify-center px-0')}
            data-testid="sidebar-collapse"
          >
            {collapsed ? <PanelLeft className="size-4" /> : <PanelLeftClose className="size-4" />}
            {!collapsed && <span>Collapse</span>}
          </button>
        </Tooltip>
      </div>
      {/* keep lucide tree-shaking happy for icons used by hints */}
      <span className="hidden">
        <Bell />
        <Activity />
      </span>
    </aside>
  )
}

export default Sidebar
