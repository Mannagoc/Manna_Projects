/**
 * CommandPalette (⌘K) — cmdk inside a Radix dialog: tasks, projects, spaces
 * (adapter search), pages and actions. Open state lives in the ui store
 * (`modals.commandPalette`). Props: none.
 */
import { Command } from 'cmdk'
import { Calendar, ChartBar, FolderKanban, House, Inbox, Keyboard, Layers, LayoutDashboard, Plus, Search, Settings, SquareCheck, UserRound, Wrench } from 'lucide-react'
import { useMemo, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import type { SearchHit } from '@/domain/types'
import { Dialog, DialogContent, DialogTitle, Kbd, Spinner } from '@/components/ui'
import { commandEmptyClass, commandGroupClass, commandInputClass, commandInputWrapClass, commandItemClass, commandListClass, commandRootClass } from '@/components/pickers/pickerStyles'
import { useSearch } from '@/queries/useSearch'
import { useCanEdit, useIsAdmin } from '@/store/session'
import { useModalOpen, useUi } from '@/store/ui'

interface StaticItem {
  id: string
  label: string
  icon: ReactNode
  keywords?: string
  shortcut?: string
  run: () => void
}

const HIT_ICONS: Record<SearchHit['kind'], ReactNode> = {
  task: <SquareCheck />,
  project: <FolderKanban />,
  space: <Layers />,
  user: <UserRound />,
  page: <House />,
  action: <Plus />,
}

export function CommandPalette() {
  const open = useModalOpen('commandPalette')
  const closeModal = useUi((s) => s.closeModal)
  const openModal = useUi((s) => s.openModal)
  const navigate = useNavigate()
  const canEdit = useCanEdit()
  const isAdmin = useIsAdmin()
  const [text, setText] = useState('')
  const { data: hits, isFetching } = useSearch(text)

  const close = () => {
    closeModal('commandPalette')
    setText('')
  }

  const go = (to: string) => {
    close()
    navigate(to)
  }

  const pages = useMemo<StaticItem[]>(
    () => [
      { id: 'home', label: 'Home', icon: <House />, shortcut: 'g h', run: () => go('/') },
      { id: 'inbox', label: 'Inbox', icon: <Inbox />, shortcut: 'g i', run: () => go('/inbox') },
      { id: 'everything', label: 'Everything', icon: <Layers />, shortcut: 'g e', run: () => go('/everything') },
      { id: 'dashboard', label: 'Dashboard', icon: <LayoutDashboard />, shortcut: 'g d', run: () => go('/dashboard') },
      { id: 'reports', label: 'Reports', icon: <ChartBar />, shortcut: 'g r', run: () => go('/reports') },
      { id: 'meeting', label: 'Daily meeting', icon: <Calendar />, shortcut: 'g m', run: () => go('/meeting') },
      { id: 'settings', label: 'Settings', icon: <Settings />, run: () => go('/settings') },
      ...(isAdmin ? [{ id: 'setup', label: 'Setup', icon: <Wrench />, run: () => go('/setup') }] : []),
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [isAdmin],
  )

  const actions = useMemo<StaticItem[]>(
    () => [
      ...(canEdit
        ? [
            {
              id: 'new-task',
              label: 'New task',
              icon: <Plus />,
              shortcut: 't',
              run: () => {
                close()
                openModal('newTask')
              },
            },
            {
              id: 'new-project',
              label: 'New project',
              icon: <FolderKanban />,
              run: () => {
                close()
                openModal('newProject')
              },
            },
          ]
        : []),
      {
        id: 'shortcuts',
        label: 'Keyboard shortcuts',
        icon: <Keyboard />,
        shortcut: '?',
        run: () => {
          close()
          openModal('shortcuts')
        },
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [canEdit],
  )

  const q = text.trim().toLowerCase()
  const matches = (item: StaticItem) => !q || item.label.toLowerCase().includes(q) || (item.keywords ?? '').toLowerCase().includes(q)
  const grouped = useMemo(() => {
    const out: Record<'task' | 'project' | 'space' | 'user', SearchHit[]> = { task: [], project: [], space: [], user: [] }
    for (const h of hits ?? []) {
      if (h.kind === 'task' || h.kind === 'project' || h.kind === 'space' || h.kind === 'user') out[h.kind].push(h)
    }
    return out
  }, [hits])

  const onHit = (h: SearchHit) => {
    if (h.route) go(h.route)
    else if (h.kind === 'task') go(`/task/${encodeURIComponent(h.name)}`)
    else if (h.kind === 'project') go(`/project/${encodeURIComponent(h.name)}`)
    else if (h.kind === 'space') go(`/space/${encodeURIComponent(h.name)}`)
    else close()
  }

  const renderHits = (label: string, list: SearchHit[]) =>
    list.length > 0 && (
      <Command.Group heading={label} className={commandGroupClass}>
        {list.map((h) => (
          <Command.Item key={`${h.kind}-${h.name}`} value={`${h.kind}-${h.name}`} onSelect={() => onHit(h)} className={commandItemClass}>
            {HIT_ICONS[h.kind]}
            <span className="min-w-0 flex-1 truncate">{h.title}</span>
            {h.subtitle && <span className="truncate text-xs text-text-3">{h.subtitle}</span>}
          </Command.Item>
        ))}
      </Command.Group>
    )

  return (
    <Dialog open={open} onOpenChange={(next) => (next ? openModal('commandPalette') : close())}>
      <DialogContent size="md" hideClose className="top-[15%] translate-y-0 p-0" data-testid="command-palette">
        <DialogTitle srOnly>Command palette</DialogTitle>
        <Command shouldFilter={false} loop className={commandRootClass} label="Command palette">
          <div className={commandInputWrapClass}>
            {isFetching ? <Spinner size="xs" /> : <Search />}
            <Command.Input autoFocus value={text} onValueChange={setText} placeholder="Search tasks, projects, people, pages…" className={commandInputClass} />
            <Kbd>Esc</Kbd>
          </div>
          <Command.List className={commandListClass}>
            <Command.Empty className={commandEmptyClass}>{q.length < 2 ? 'Type to search tasks and projects.' : isFetching ? 'Searching…' : 'No results.'}</Command.Empty>
            {renderHits('Tasks', grouped.task)}
            {renderHits('Projects', grouped.project)}
            {renderHits('Spaces', grouped.space)}
            {renderHits('People', grouped.user)}
            {pages.some(matches) && (
              <Command.Group heading="Pages" className={commandGroupClass}>
                {pages.filter(matches).map((p) => (
                  <Command.Item key={p.id} value={`page-${p.id}`} onSelect={p.run} className={commandItemClass}>
                    {p.icon}
                    <span className="flex-1">{p.label}</span>
                    {p.shortcut && <span className="text-xs text-text-3">{p.shortcut}</span>}
                  </Command.Item>
                ))}
              </Command.Group>
            )}
            {actions.some(matches) && (
              <Command.Group heading="Actions" className={commandGroupClass}>
                {actions.filter(matches).map((a) => (
                  <Command.Item key={a.id} value={`action-${a.id}`} onSelect={a.run} className={commandItemClass}>
                    {a.icon}
                    <span className="flex-1">{a.label}</span>
                    {a.shortcut && <span className="text-xs text-text-3">{a.shortcut}</span>}
                  </Command.Item>
                ))}
              </Command.Group>
            )}
          </Command.List>
        </Command>
      </DialogContent>
    </Dialog>
  )
}

export default CommandPalette
