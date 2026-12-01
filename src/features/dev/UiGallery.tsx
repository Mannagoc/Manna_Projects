import {
  Bell,
  Calendar,
  Check,
  ChevronDown,
  Copy,
  Flag,
  Inbox,
  LayoutGrid,
  List,
  MoreHorizontal,
  Pencil,
  Plus,
  Search,
  Settings,
  Star,
  Tag,
  Trash2,
  User,
  Users,
} from 'lucide-react'
import { useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { toast } from 'sonner'
import {
  Avatar,
  AvatarStack,
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Checkbox,
  Chip,
  Collapsible,
  ConfirmProvider,
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuSeparator,
  ContextMenuTrigger,
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DropdownMenu,
  DropdownMenuCheckboxItem,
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
  EmptyState,
  IconButton,
  InlineEdit,
  Input,
  Kbd,
  KeyValue,
  Popover,
  PopoverContent,
  PopoverTrigger,
  ProgressBar,
  ProgressRing,
  Resizable,
  ScrollArea,
  SearchInput,
  SegmentedControl,
  Select,
  Separator,
  Shortcut,
  Skeleton,
  SkeletonRows,
  Spinner,
  Switch,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  Textarea,
  Toaster,
  Tooltip,
  TooltipProvider,
  VirtualList,
  useConfirm,
} from '@/components/ui'
import { STATUS_LABEL, PRIORITY_LABEL, STATUS_KEYS, PRIORITY_KEYS, tagColor } from '@/lib/colors'
import { copyToClipboard } from '@/lib/dom'
import { sanitize } from '@/lib/html'
import { useHotkey } from '@/lib/keyboard'
import { applyDocumentTheme, useDocumentTheme } from '@/lib/theme'

function Section({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3 border-b border-border py-6 last:border-b-0">
      <div>
        <h2 className="text-lg font-semibold">{title}</h2>
        {description && <p className="text-sm text-text-2">{description}</p>}
      </div>
      {children}
    </section>
  )
}

function Row({ label, children }: { label?: string; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      {label && <span className="w-24 shrink-0 text-xs text-text-3">{label}</span>}
      {children}
    </div>
  )
}

const people = [
  { name: 'Melvin Mathew', seed: 'melvinmathew@mannarubber.com' },
  { name: 'Eldhose Alias', seed: 'eldhose@mannarubber.com' },
  { name: 'Anu Thomas', seed: 'anu@mannarubber.com' },
  { name: 'Rahul Nair', seed: 'rahul@mannarubber.com' },
  { name: 'Sara Joseph', seed: 'sara@mannarubber.com' },
]

const sampleHtml =
  '<p>Please review the <strong>autoclave</strong> checklist with <span class="mention" data-id="eldhose@mannarubber.com" data-label="Eldhose Alias">@Eldhose Alias</span> before Friday.</p><ul><li>Pressure test</li><li>Seal replacement</li></ul><p><a href="https://example.com">Spec sheet</a> <script>alert(1)</script></p>'

function ConfirmDemo() {
  const confirm = useConfirm()
  return (
    <Row label="useConfirm()">
      <Button
        variant="danger"
        leftIcon={<Trash2 />}
        onClick={async () => {
          const ok = await confirm({ title: 'Delete task?', description: 'This permanently removes the task and its comments.', destructive: true, confirmLabel: 'Delete' })
          toast(ok ? 'Confirmed' : 'Cancelled')
        }}
      >
        Delete…
      </Button>
      <Button
        onClick={async () => {
          const ok = await confirm('Mark project as completed?')
          toast(ok ? 'Confirmed' : 'Cancelled')
        }}
      >
        Simple confirm
      </Button>
    </Row>
  )
}

function GalleryContent() {
  const theme = useDocumentTheme()
  const [checked, setChecked] = useState<boolean>(false)
  const [switchOn, setSwitchOn] = useState(true)
  const [status, setStatus] = useState('Working')
  const [view, setView] = useState<'list' | 'board' | 'calendar'>('list')
  const [title, setTitle] = useState('Replace autoclave door seal')
  const [dialogOpen, setDialogOpen] = useState(false)
  const [search, setSearch] = useState('')
  const [tags, setTags] = useState(['urgent', 'maintenance', 'export'])
  const [showClosed, setShowClosed] = useState(true)
  const [groupBy, setGroupBy] = useState('status')
  const [progress, setProgress] = useState(42)
  const rows = useMemo(() => Array.from({ length: 2000 }, (_, i) => ({ id: i, subject: `Task ${i + 1}: inspect line ${(i % 7) + 1}` })), [])

  useHotkey('g u', () => toast('Hotkey: g then u'), { description: 'Gallery demo', group: 'Dev' })
  useHotkey('mod+k', () => toast('Hotkey: mod+k'), { description: 'Command palette (demo)', group: 'Dev' })

  return (
    <div className="mx-auto flex max-w-5xl flex-col px-6 pb-16">
      <header className="sticky top-0 z-20 -mx-6 mb-2 flex items-center justify-between border-b border-border bg-bg/90 px-6 py-3 backdrop-blur">
        <div>
          <h1 className="text-xl font-semibold">UI kit gallery</h1>
          <p className="text-xs text-text-3">
            Every component in several states. Try <Shortcut keys="g u" /> and <Shortcut keys="mod+k" />.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="brand">{theme}</Badge>
          <Switch label="Dark" checked={theme === 'dark'} onCheckedChange={(on) => applyDocumentTheme(on ? 'dark' : 'light')} />
        </div>
      </header>

      <Section title="Buttons" description="variants primary · secondary · outline · ghost · danger; sizes xs · sm · md; loading; icons.">
        <Row label="variants">
          <Button variant="primary" leftIcon={<Plus />}>New task</Button>
          <Button variant="secondary">Secondary</Button>
          <Button variant="outline">Outline</Button>
          <Button variant="ghost">Ghost</Button>
          <Button variant="danger" leftIcon={<Trash2 />}>Delete</Button>
        </Row>
        <Row label="sizes">
          <Button size="xs">Extra small</Button>
          <Button size="sm">Small</Button>
          <Button size="md">Medium</Button>
          <Button size="md" variant="primary" rightIcon={<ChevronDown />}>With right icon</Button>
        </Row>
        <Row label="states">
          <Button loading>Saving</Button>
          <Button variant="primary" loading>Saving</Button>
          <Button disabled>Disabled</Button>
          <Button active variant="ghost">Active</Button>
          <Button fullWidth className="max-w-xs">Full width</Button>
        </Row>
        <Row label="icon buttons">
          <IconButton label="Settings" icon={<Settings />} />
          <IconButton label="Star" icon={<Star />} variant="secondary" />
          <IconButton label="More" icon={<MoreHorizontal />} variant="outline" />
          <IconButton label="Add" icon={<Plus />} variant="primary" shortcut="t" />
          <IconButton label="Delete" icon={<Trash2 />} variant="danger" size="md" />
          <IconButton label="Loading" icon={<Bell />} loading />
          <IconButton label="Active" icon={<Flag />} active />
          <IconButton label="Round" icon={<User />} round variant="secondary" size="xs" />
        </Row>
      </Section>

      <Section title="Inputs" description="Input · Textarea (autoGrow) · SearchInput · Select">
        <div className="grid max-w-3xl grid-cols-2 gap-4">
          <Input label="Task subject" placeholder="What needs doing?" required hint="Keep it short." />
          <Input label="With icons" leftIcon={<Search />} rightIcon={<Calendar />} placeholder="Search…" />
          <Input label="Error" defaultValue="-3" error="Estimate must be positive." />
          <Input label="Disabled" disabled defaultValue="Read only value" />
          <Input size="xs" placeholder="xs size" />
          <Input size="md" placeholder="md size" />
          <Textarea label="Notes (autoGrow)" autoGrow placeholder="Type several lines…" minRows={2} maxRows={6} />
          <Textarea label="Fixed" placeholder="Resizable vertically" />
          <SearchInput value={search} onValueChange={setSearch} shortcutHint="/" debounceMs={200} wrapperClassName="col-span-1" />
          <Select
            value={status}
            onValueChange={setStatus}
            options={STATUS_KEYS.map((k) => ({ value: STATUS_LABEL[k], label: STATUS_LABEL[k], icon: <span className="size-2.5 rounded-full" style={{ backgroundColor: `var(--color-status-${k})` }} /> }))}
            aria-label="Status"
          />
          <Select placeholder="Grouped select" options={[{ label: 'Priority', options: PRIORITY_KEYS.map((k) => ({ value: k, label: PRIORITY_LABEL[k], icon: <Flag style={{ color: `var(--color-priority-${k})` }} /> })) }, { label: 'Other', options: [{ value: 'none', label: 'None', description: 'no flag' }, { value: 'disabled', label: 'Disabled', disabled: true }] }]} />
          <Select placeholder="Invalid" invalid options={[{ value: 'a', label: 'A' }]} />
        </div>
        <p className="text-xs text-text-3">Search value: “{search}” (debounced 200ms)</p>
      </Section>

      <Section title="Toggles" description="Checkbox (indeterminate) · Switch · SegmentedControl · Tabs">
        <Row label="checkbox">
          <Checkbox label="Unchecked" />
          <Checkbox label="Checked" checked={checked} onCheckedChange={setChecked} description="Controlled" />
          <Checkbox label="Indeterminate" indeterminate />
          <Checkbox label="Disabled" disabled defaultChecked />
          <Checkbox size="md" label="Medium" />
        </Row>
        <Row label="switch">
          <Switch label="Show closed tasks" checked={switchOn} onCheckedChange={setSwitchOn} />
          <Switch label="Left label" labelPosition="left" size="md" description="With description" />
          <Switch disabled label="Disabled" />
        </Row>
        <Row label="segmented">
          <SegmentedControl
            value={view}
            onValueChange={setView}
            aria-label="View"
            options={[
              { value: 'list', label: 'List', icon: <List /> },
              { value: 'board', label: 'Board', icon: <LayoutGrid /> },
              { value: 'calendar', label: 'Calendar', icon: <Calendar /> },
            ]}
          />
          <SegmentedControl value={view} onValueChange={setView} size="xs" aria-label="View (icons)" options={[{ value: 'list', icon: <List />, title: 'List' }, { value: 'board', icon: <LayoutGrid />, title: 'Board' }, { value: 'calendar', icon: <Calendar />, title: 'Calendar' }]} />
        </Row>
        <Tabs defaultValue="list" className="max-w-xl">
          <TabsList>
            <TabsTrigger value="list" icon={<List />} count={24}>List</TabsTrigger>
            <TabsTrigger value="board" icon={<LayoutGrid />}>Board</TabsTrigger>
            <TabsTrigger value="calendar" icon={<Calendar />} disabled>Calendar</TabsTrigger>
          </TabsList>
          <TabsContent value="list" className="py-3 text-sm text-text-2">List content</TabsContent>
          <TabsContent value="board" className="py-3 text-sm text-text-2">Board content</TabsContent>
        </Tabs>
        <Tabs defaultValue="a">
          <TabsList variant="pills">
            <TabsTrigger value="a">Projects</TabsTrigger>
            <TabsTrigger value="b" count={3}>People</TabsTrigger>
            <TabsTrigger value="c">Lateness</TabsTrigger>
          </TabsList>
        </Tabs>
      </Section>

      <Section title="Menus & overlays" description="DropdownMenu · ContextMenu · Popover · Tooltip · Dialog · ConfirmDialog">
        <Row>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button rightIcon={<ChevronDown />}>Task actions</Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent>
              <DropdownMenuLabel>Task</DropdownMenuLabel>
              <DropdownMenuItem icon={<Pencil />} shortcut="e">Rename</DropdownMenuItem>
              <DropdownMenuItem icon={<Copy />} shortcut="mod+c" onSelect={() => copyToClipboard('TASK-2026-00001')}>Copy ID</DropdownMenuItem>
              <DropdownMenuSub>
                <DropdownMenuSubTrigger icon={<Flag />}>Priority</DropdownMenuSubTrigger>
                <DropdownMenuSubContent>
                  {PRIORITY_KEYS.map((k) => (
                    <DropdownMenuItem key={k} icon={<Flag style={{ color: `var(--color-priority-${k})` }} />}>{PRIORITY_LABEL[k]}</DropdownMenuItem>
                  ))}
                </DropdownMenuSubContent>
              </DropdownMenuSub>
              <DropdownMenuSeparator />
              <DropdownMenuCheckboxItem checked={showClosed} onCheckedChange={(v) => setShowClosed(v === true)}>Show closed</DropdownMenuCheckboxItem>
              <DropdownMenuSeparator />
              <DropdownMenuLabel>Group by</DropdownMenuLabel>
              <DropdownMenuRadioGroup value={groupBy} onValueChange={setGroupBy}>
                <DropdownMenuRadioItem value="status">Status</DropdownMenuRadioItem>
                <DropdownMenuRadioItem value="assignee" hint="9">Assignee</DropdownMenuRadioItem>
                <DropdownMenuRadioItem value="none">None</DropdownMenuRadioItem>
              </DropdownMenuRadioGroup>
              <DropdownMenuSeparator />
              <DropdownMenuItem icon={<Trash2 />} destructive shortcut="del">Delete</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>

          <ContextMenu>
            <ContextMenuTrigger asChild>
              <div className="flex h-9 items-center rounded-control border border-dashed border-border-strong px-4 text-sm text-text-2">Right-click me</div>
            </ContextMenuTrigger>
            <ContextMenuContent>
              <ContextMenuItem icon={<Check />}>Mark complete</ContextMenuItem>
              <ContextMenuItem icon={<Users />}>Assign…</ContextMenuItem>
              <ContextMenuSeparator />
              <ContextMenuItem destructive icon={<Trash2 />}>Delete</ContextMenuItem>
            </ContextMenuContent>
          </ContextMenu>

          <Popover>
            <PopoverTrigger asChild>
              <Button leftIcon={<Calendar />}>Popover</Button>
            </PopoverTrigger>
            <PopoverContent className="w-64">
              <p className="mb-2 text-sm font-medium">Why is the deadline moving?</p>
              <Textarea autoGrow minRows={2} placeholder="Reason (optional)" />
              <div className="mt-2 flex justify-end gap-2">
                <Button size="xs">Cancel</Button>
                <Button size="xs" variant="primary">Move</Button>
              </div>
            </PopoverContent>
          </Popover>

          <Tooltip content="Tooltip with shortcut" shortcut="mod+k" side="bottom">
            <Button variant="ghost">Hover me</Button>
          </Tooltip>

          <Button variant="primary" onClick={() => setDialogOpen(true)}>Open dialog</Button>
          <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
            <DialogContent size="md">
              <DialogHeader>
                <DialogTitle>Complete project</DialogTitle>
                <DialogDescription>All 24 tasks are closed. Completing generates the project report.</DialogDescription>
              </DialogHeader>
              <DialogBody className="flex flex-col gap-3">
                <KeyValue items={[{ label: 'Planned', value: '42 days' }, { label: 'Actual', value: '51 days' }, { label: 'Extended', value: <Badge variant="warning">+9 days</Badge> }]} />
                <Textarea label="Closing note" autoGrow placeholder="Optional" />
              </DialogBody>
              <DialogFooter>
                <Button onClick={() => setDialogOpen(false)}>Cancel</Button>
                <Button variant="primary" onClick={() => { setDialogOpen(false); toast.success('Project completed') }}>Complete</Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </Row>
        <ConfirmDemo />
        <Row label="toasts">
          <Button size="xs" onClick={() => toast('Plain toast')}>Plain</Button>
          <Button size="xs" onClick={() => toast.success('Task saved')}>Success</Button>
          <Button size="xs" onClick={() => toast.error('Could not save: Permission denied')}>Error</Button>
          <Button size="xs" onClick={() => toast('Task completed', { action: { label: 'Undo', onClick: () => toast('Undone') } })}>With action</Button>
          <Button size="xs" onClick={() => copyToClipboard('Hello from Manna Projects')}>copyToClipboard</Button>
        </Row>
      </Section>

      <Section title="Avatars, badges, chips" description="Avatar (hashed colour, image fallback) · AvatarStack · Badge · Chip · Kbd · Shortcut">
        <Row label="avatar">
          {(['xs', 'sm', 'md', 'lg'] as const).map((size) => (
            <Avatar key={size} size={size} name="Melvin Mathew" seed="melvinmathew@mannarubber.com" />
          ))}
          <Avatar size="md" name="Broken image" src="/files/does-not-exist.png" />
          <Avatar size="md" name="Eldhose Alias" square />
          <Avatar size="md" name="anu@mannarubber.com" />
        </Row>
        <Row label="stack">
          <AvatarStack users={people} />
          <AvatarStack users={people} max={5} size="md" />
          <AvatarStack users={people.slice(0, 2)} size="xs" />
        </Row>
        <Row label="badge">
          <Badge>Neutral</Badge>
          <Badge variant="brand">Brand</Badge>
          <Badge variant="success">Success</Badge>
          <Badge variant="warning">Warning</Badge>
          <Badge variant="danger">Danger</Badge>
          <Badge variant="info">Info</Badge>
          <Badge variant="outline">Outline</Badge>
          <Badge size="xs">xs</Badge>
          <Badge dot variant="danger">3 overdue</Badge>
          <Badge icon={<Flag />} color="var(--color-priority-urgent)">Urgent</Badge>
        </Row>
        <Row label="status">
          {STATUS_KEYS.map((k) => (
            <Badge key={k} color={`var(--color-status-${k})`} solid>{STATUS_LABEL[k]}</Badge>
          ))}
          {STATUS_KEYS.map((k) => (
            <Badge key={`${k}-tint`} color={`var(--color-status-${k})`} dot>{STATUS_LABEL[k]}</Badge>
          ))}
        </Row>
        <Row label="chips">
          {tags.map((t) => (
            <Chip key={t} label={t} icon={<Tag />} color={tagColor(t)} onRemove={() => setTags((prev) => prev.filter((x) => x !== t))} />
          ))}
          <Chip label="Plain" />
          <Chip label="xs removable" size="xs" onRemove={() => toast('removed')} />
          <Chip label="Disabled" disabled onRemove={() => {}} />
          {tags.length < 3 && <Button size="xs" variant="ghost" onClick={() => setTags(['urgent', 'maintenance', 'export'])}>Reset chips</Button>}
        </Row>
        <Row label="keys">
          <Kbd>Esc</Kbd>
          <Shortcut keys="mod+k" />
          <Shortcut keys="g h" />
          <Shortcut keys="shift+?" />
          <Shortcut keys="/" />
        </Row>
      </Section>

      <Section title="Progress & loading" description="ProgressBar · ProgressRing · Spinner · Skeleton · SkeletonRows · EmptyState">
        <Row label="bar">
          <div className="w-64"><ProgressBar value={progress} showValue /></div>
          <div className="w-64"><ProgressBar value={100} showValue size="md" /></div>
          <div className="w-64"><ProgressBar value={0} indeterminate /></div>
          <Button size="xs" onClick={() => setProgress((p) => (p + 17) % 101)}>Bump</Button>
        </Row>
        <Row label="ring">
          <ProgressRing value={progress} />
          <ProgressRing value={progress} size={32} />
          <ProgressRing value={progress} size={48} showValue />
          <ProgressRing value={100} size={48} showValue />
          <ProgressRing value={65} size={64} color="var(--color-status-review)" strokeWidth={6}>65%</ProgressRing>
        </Row>
        <Row label="spinner">
          <Spinner size="xs" />
          <Spinner size="sm" />
          <Spinner size="md" />
          <Spinner size="lg" className="text-brand" />
        </Row>
        <Row label="skeleton">
          <Skeleton variant="circle" width={32} height={32} />
          <Skeleton variant="text" width={160} />
          <Skeleton width={120} height={28} />
        </Row>
        <div className="max-w-2xl rounded-card border border-border">
          <SkeletonRows rows={4} />
        </div>
        <div className="grid max-w-3xl grid-cols-2 gap-4">
          <Card padding="none">
            <EmptyState icon={Inbox} title="No tasks yet" description="Create the first task for this project to get started." action={<Button variant="primary" leftIcon={<Plus />}>New task</Button>} />
          </Card>
          <Card padding="none">
            <EmptyState size="sm" icon={<Search className="size-4" />} title="No results" description="Try a different search." />
          </Card>
        </div>
      </Section>

      <Section title="Cards, key/value, separators, collapsible" description="Card · KeyValue · Separator · Collapsible · InlineEdit">
        <div className="grid max-w-3xl grid-cols-2 gap-4">
          <Card interactive onClick={() => toast('Card clicked')}>
            <CardHeader>
              <div>
                <CardTitle>Autoclave Rebuild</CardTitle>
                <CardDescription>Engineering · due 24 Oct</CardDescription>
              </div>
              <ProgressRing value={68} size={32} showValue />
            </CardHeader>
            <CardContent>
              <AvatarStack users={people} size="xs" />
            </CardContent>
          </Card>
          <Card selected>
            <CardTitle>Selected card</CardTitle>
            <Separator className="my-3" />
            <KeyValue
              items={[
                { label: 'Status', value: <Badge color="var(--color-status-working)" dot>Working</Badge>, icon: <Check /> },
                { label: 'Assignees', value: <AvatarStack users={people.slice(0, 3)} size="xs" />, icon: <Users /> },
                { label: 'Due', value: '24 Oct 2026', icon: <Calendar /> },
              ]}
            />
          </Card>
        </div>
        <Separator label="or" className="max-w-md" />
        <Row label="inline edit">
          <InlineEdit value={title} onSave={async (next) => { await new Promise((r) => setTimeout(r, 300)); setTitle(next); toast.success('Saved') }} className="text-base font-medium" />
          <InlineEdit value={title} onSave={() => {}} readOnly />
          <InlineEdit value="" placeholder="Empty, click to edit" onSave={(v) => { toast(`Saved: ${v}`) }} />
        </Row>
        <div className="max-w-2xl rounded-card border border-border">
          <Collapsible title="Working" count={3} color="var(--color-status-working)" actions={<IconButton label="Add task" icon={<Plus />} size="xs" />} className="px-2">
            <ul className="flex flex-col">
              {['Inspect seals', 'Order gaskets', 'Pressure test'].map((t) => (
                <li key={t} className="row-hover flex h-row items-center gap-3 rounded-control px-2 text-sm">
                  <Checkbox />
                  <span className="flex-1">{t}</span>
                  <Avatar size="xs" name="Rahul Nair" />
                </li>
              ))}
            </ul>
          </Collapsible>
          <Collapsible title="Completed" count={12} defaultOpen={false} color="var(--color-status-completed)" className="px-2">
            <p className="px-2 py-2 text-sm text-text-3">Collapsed by default.</p>
          </Collapsible>
        </div>
      </Section>

      <Section title="Scrolling & virtualisation" description="ScrollArea · VirtualList (2,000 rows) · Resizable side panel">
        <div className="flex h-72 max-w-4xl overflow-hidden rounded-card border border-border">
          <div className="flex min-w-0 flex-1 flex-col">
            <div className="flex h-9 items-center border-b border-border px-3 text-xs font-medium text-text-3">VirtualList · {rows.length.toLocaleString()} rows</div>
            <VirtualList
              items={rows}
              getKey={(r) => r.id}
              estimateSize={36}
              className="flex-1"
              renderRow={(row) => (
                <div className="row-hover flex h-row items-center gap-3 border-b border-border px-3 text-sm">
                  <span className="w-10 text-xs text-text-3 tnum">{row.id + 1}</span>
                  <span className="flex-1 truncate">{row.subject}</span>
                  <Badge color={`var(--color-status-${STATUS_KEYS[row.id % STATUS_KEYS.length]})`} dot>{STATUS_LABEL[STATUS_KEYS[row.id % STATUS_KEYS.length]]}</Badge>
                </div>
              )}
            />
          </div>
          <Resizable side="right" defaultSize={260} minSize={180} maxSize={420} storageKey="manna-projects.dev.gallery-panel">
            <ScrollArea className="h-full">
              <div className="flex flex-col gap-2 p-3">
                <p className="text-sm font-medium">Resizable + ScrollArea</p>
                {Array.from({ length: 30 }, (_, i) => (
                  <p key={i} className="text-sm text-text-2">Activity line {i + 1}</p>
                ))}
              </div>
            </ScrollArea>
          </Resizable>
        </div>
      </Section>

      <Section title="Rich text" description="lib/html sanitize() + .rich-text styles (script stripped, mention kept, link opens safely)">
        <div className="rich-text max-w-xl rounded-card border border-border p-4 text-sm" dangerouslySetInnerHTML={{ __html: sanitize(sampleHtml) }} />
      </Section>

      <Section title="Tokens" description="Status, priority and surface tokens.">
        <Row label="status">
          {STATUS_KEYS.map((k) => (
            <span key={k} className="flex items-center gap-1.5 text-xs">
              <span className="size-4 rounded-sm" style={{ backgroundColor: `var(--color-status-${k})` }} />
              {k}
            </span>
          ))}
        </Row>
        <Row label="priority">
          {PRIORITY_KEYS.map((k) => (
            <span key={k} className="flex items-center gap-1.5 text-xs">
              <Flag className="size-4" style={{ color: `var(--color-priority-${k})` }} />
              {k}
            </span>
          ))}
        </Row>
        <Row label="surfaces">
          {['bg', 'bg-subtle', 'bg-hover', 'bg-active', 'bg-elevated', 'brand-soft', 'brand'].map((k) => (
            <span key={k} className="flex items-center gap-1.5 text-xs">
              <span className="size-5 rounded-sm border border-border" style={{ backgroundColor: `var(--color-${k})` }} />
              {k}
            </span>
          ))}
        </Row>
      </Section>
    </div>
  )
}

/** Dev-only gallery mounted at /dev/ui. */
export default function UiGallery() {
  return (
    <TooltipProvider>
      <ConfirmProvider>
        <GalleryContent />
        <Toaster />
      </ConfirmProvider>
    </TooltipProvider>
  )
}
