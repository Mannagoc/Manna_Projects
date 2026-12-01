/**
 * TaskPanel — the route-aware task modal (Radix Dialog, ~1100px, two columns).
 * Left: breadcrumb + id, title (InlineEdit), status, quick fields (assignees,
 * start/due, priority, estimate, tracked, progress, tags), description
 * (sanitized HTML; editors can edit as text), subtasks (+ quick add),
 * dependencies, attachments. Right: comments (useComments) + a textarea to post.
 * Esc / close removes `?task=` from the URL (the caller passes `onClose`).
 *
 * Props: `name: string` (task id), `onClose(): void`.
 * Every editing control is static for members (`useCanEdit()` false);
 * members may still comment and run the timer.
 */
import { ChevronRight, CircleCheck, CircleStop, Eye, EyeOff, Link2, Pencil, Play, RotateCcw, Send, Trash, X } from 'lucide-react'
import { useEffect, useMemo, useState, type KeyboardEvent } from 'react'
import { Link } from 'react-router-dom'
import { toast } from 'sonner'
import type { Comment, Task, VersionEntry } from '@/domain/types'
import { GENERAL_SPACE } from '@/domain/constants'
import { formatDateSmart, today as todayStr } from '@/domain/dates'
import { daysLate, isDueToday, isOverdue } from '@/domain/deadlines'
import { formatHours } from '@/domain/format'
import { cn } from '@/lib/cn'
import { htmlToText, sanitize, textToHtml } from '@/lib/html'
import { Badge, Button, Dialog, DialogContent, DialogTitle, EmptyState, IconButton, InlineEdit, Skeleton, Textarea, Tooltip } from '@/components/ui'
import { AssigneePicker, DatePicker, EstimatePicker, PriorityPicker, ProgressPicker, StatusPicker, TagPicker } from '@/components/pickers'
import { useAddComment, useCreateTask, useDeleteComment, useSetFollow } from '@/queries/mutations'
import { useComments } from '@/queries/useComments'
import { useProject } from '@/queries/useProjects'
import { useTask } from '@/queries/useTask'
import { useProjectTasks } from '@/queries/useTasks'
import { useUserMap } from '@/queries/useUsers'
import { useCurrentUser, useIsAdmin } from '@/store/session'
import { useTimer } from '@/store/timer'
import { DueReasonDialog } from '../DueReasonDialog'
import { TaskQuickAdd } from '../TaskQuickAdd'
import { useTaskActions } from '../useTaskActions'
import { useTaskModal } from '../useTaskModal'
import { Attachments } from './Attachments'
import { ChangeItem } from './ChangeItem'
import { CommentItem } from './CommentItem'
import { Dependencies } from './Dependencies'
import { TimeTracking } from './TimeTracking'

export interface TaskPanelProps {
  name: string
  onClose: () => void
}

function Field({ label, children, className }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={cn('flex min-w-0 flex-col gap-1', className)}>
      <span className="text-xs font-medium text-text-3">{label}</span>
      <div className="flex min-h-7 items-center">{children}</div>
    </div>
  )
}

function PanelSkeleton() {
  return (
    <div className="flex flex-1 gap-6 p-6" aria-busy="true">
      <div className="flex flex-1 flex-col gap-4">
        <Skeleton variant="text" width={200} />
        <Skeleton height={28} width="70%" />
        <div className="grid grid-cols-3 gap-4">
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} height={40} />
          ))}
        </div>
        <Skeleton height={120} />
      </div>
      <div className="w-[360px] shrink-0">
        <Skeleton height={300} />
      </div>
    </div>
  )
}

function SubtaskRow({ task, onOpen, readOnly, onStatus }: { task: Task; onOpen: () => void; readOnly: boolean; onStatus: (t: Task, s: Task['status']) => void }) {
  const closed = task.status === 'Completed' || task.status === 'Cancelled'
  const users = useUserMap()
  return (
    <li className="row-hover flex h-row items-center gap-2 rounded-control px-2" data-testid={`subtask-${task.name}`}>
      <StatusPicker value={task.status} onChange={(s) => onStatus(task, s)} readOnly={readOnly} variant="dot" showLabel={false} size="xs" />
      <button type="button" onClick={onOpen} className={cn('min-w-0 flex-1 truncate text-left text-sm font-medium text-text hover:underline', closed && 'line-through text-text-3')}>
        {task.subject}
      </button>
      <AssigneePicker value={task.assignees} readOnly users={[...users.values()]} size="xs" />
      <DatePicker value={task.exp_end_date} readOnly overdue={isOverdue(task, todayStr())} size="xs" placeholder="" />
    </li>
  )
}

export function TaskPanel({ name, onClose }: TaskPanelProps) {
  const { data, isLoading, isError, error } = useTask(name)
  const task = data?.task
  const { data: comments } = useComments(name)
  const { data: project } = useProject(task?.project)
  const users = useUserMap()
  const me = useCurrentUser()
  const isAdmin = useIsAdmin()
  const actions = useTaskActions()
  const { canEdit } = actions
  const modal = useTaskModal()
  const addComment = useAddComment()
  const deleteComment = useDeleteComment()
  const createTask = useCreateTask()
  const setFollow = useSetFollow()
  const { data: siblings } = useProjectTasks(task?.project)
  const timerTask = useTimer((s) => s.taskName)
  const startTimer = useTimer((s) => s.start)
  const stopTimer = useTimer((s) => s.stop)
  const [draft, setDraft] = useState('')
  const [editingDescription, setEditingDescription] = useState(false)
  const [descriptionDraft, setDescriptionDraft] = useState('')
  const [addingSubtask, setAddingSubtask] = useState(false)
  const today = todayStr()

  useEffect(() => {
    setEditingDescription(false)
    setAddingSubtask(false)
    setDraft('')
  }, [name])

  const commentFeed = useMemo(() => comments ?? data?.comments ?? [], [comments, data])
  const versions = data?.versions
  type ActivityItem = { key: string; at: string; kind: 'comment'; comment: Comment } | { key: string; at: string; kind: 'version'; version: VersionEntry }
  const activity = useMemo(() => {
    const items: ActivityItem[] = commentFeed.map((c) => ({ key: `c-${c.name}`, at: c.creation, kind: 'comment', comment: c }))
    for (const v of versions ?? []) items.push({ key: `v-${v.name}`, at: v.creation, kind: 'version', version: v })
    return items.sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0))
  }, [commentFeed, versions])
  const tracked = useMemo(() => (data?.timeEntries ?? []).reduce((s, e) => s + (e.hours || 0), 0), [data])
  const subtasks = data?.subtasks ?? []
  const subtasksDone = subtasks.filter((t) => t.status === 'Completed').length
  const overdue = task ? isOverdue(task, today) : false
  const late = task ? daysLate(task, today) : null
  const timerOn = timerTask === name

  // Same modal, other task: swap the ?task= parameter (parent, subtask, dependency links).
  const openOther = (other: string) => modal.open(other)

  const postComment = () => {
    const text = draft.trim()
    if (!text || !task) return
    addComment.mutate({ task: task.name, html: textToHtml(text) }, { onSuccess: () => setDraft('') })
  }

  const onComposerKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
      e.preventDefault()
      postComment()
    }
  }

  const saveDescription = () => {
    if (!task) return
    const text = descriptionDraft.trim()
    actions.setDescription(task, text ? textToHtml(text) : null)
    setEditingDescription(false)
  }

  const addSubtask = async (subject: string) => {
    if (!task) return
    await createTask.mutateAsync({
      subject,
      project: task.project,
      parent_task: task.name,
      status: 'Open',
      priority: task.priority ?? 'Medium',
      exp_end_date: task.exp_end_date,
      company: task.company,
    })
  }

  const spaceName = project?.project_type ?? GENERAL_SPACE

  return (
    <Dialog open onOpenChange={(open) => (!open ? onClose() : undefined)}>
      <DialogContent size="xl" hideClose className="h-[calc(100vh-48px)] p-0" data-testid="task-panel" onOpenAutoFocus={(e) => e.preventDefault()}>
        <DialogTitle srOnly>{task ? task.subject : 'Task'}</DialogTitle>
        {isLoading && <PanelSkeleton />}
        {isError && (
          <div className="flex flex-1 items-center justify-center">
            <EmptyState title="Could not load this task" description={error instanceof Error ? error.message : 'Unknown error'} action={<Button onClick={onClose}>Close</Button>} />
          </div>
        )}
        {task && (
          <div className="flex min-h-0 flex-1">
            {/* Left column */}
            <div className="flex min-w-0 flex-1 flex-col">
              <header className="flex h-12 shrink-0 items-center gap-2 border-b border-border px-5">
                <nav className="flex min-w-0 items-center gap-1 text-xs text-text-2" aria-label="Breadcrumb">
                  {project && (
                    <>
                      <Link to={`/space/${encodeURIComponent(spaceName)}`} className="truncate hover:text-text">
                        {spaceName}
                      </Link>
                      <ChevronRight className="size-3 shrink-0 text-text-3" />
                      <Link to={`/project/${encodeURIComponent(project.name)}`} className="truncate font-medium text-text hover:underline" onClick={onClose}>
                        {project.project_name}
                      </Link>
                    </>
                  )}
                  {task.parent_task && (
                    <>
                      <ChevronRight className="size-3 shrink-0 text-text-3" />
                      <button type="button" className="truncate hover:text-text" onClick={() => openOther(task.parent_task!)}>
                        {task.parent_task}
                      </button>
                    </>
                  )}
                </nav>
                <span className="ml-1 rounded-sm bg-bg-subtle px-1.5 text-2xs tnum text-text-3">{task.name}</span>
                <div className="ml-auto flex items-center gap-0.5">
                  {timerOn ? (
                    <Button size="xs" variant="danger" leftIcon={<CircleStop />} onClick={() => stopTimer()}>
                      Stop timer
                    </Button>
                  ) : (
                    <Button size="xs" variant="ghost" leftIcon={<Play />} onClick={() => startTimer(task.name, task.subject)} disabled={task.status === 'Completed' || task.status === 'Cancelled'}>
                      Start timer
                    </Button>
                  )}
                  <IconButton
                    label={data?.isFollowed ? 'Stop watching' : 'Watch this task'}
                    icon={data?.isFollowed ? <EyeOff /> : <Eye />}
                    size="sm"
                    active={!!data?.isFollowed}
                    disabled={setFollow.isPending}
                    onClick={() => setFollow.mutate({ task: task.name, on: !data?.isFollowed }, { onSuccess: () => toast(data?.isFollowed ? 'Stopped watching' : 'Watching this task') })}
                    data-testid="follow-toggle"
                  />
                  <IconButton label="Copy link" icon={<Link2 />} size="sm" onClick={() => actions.copyLink(task)} />
                  {canEdit && (
                    <IconButton
                      label="Delete task"
                      icon={<Trash />}
                      size="sm"
                      onClick={async () => {
                        if (await actions.remove(task)) onClose()
                      }}
                    />
                  )}
                  <IconButton label="Close" icon={<X />} size="sm" onClick={onClose} data-testid="task-panel-close" />
                </div>
              </header>

              <div className="min-h-0 flex-1 overflow-y-auto px-6 py-4">
                <div className="flex items-start gap-3">
                  <StatusPicker value={task.status} onChange={(s) => actions.setStatus(task, s)} readOnly={!canEdit} size="md" />
                  {canEdit && task.status !== 'Completed' && task.status !== 'Cancelled' && (
                    <Tooltip content="Mark complete">
                      <Button size="xs" variant="ghost" leftIcon={<CircleCheck />} onClick={() => actions.setStatus(task, 'Completed')} data-testid="mark-complete">
                        Complete
                      </Button>
                    </Tooltip>
                  )}
                  {canEdit && task.status === 'Completed' && (
                    <Button size="xs" variant="ghost" leftIcon={<RotateCcw />} onClick={() => actions.setStatus(task, 'Open')}>
                      Reopen
                    </Button>
                  )}
                  {overdue && <Badge variant="danger" dot>{late} {late === 1 ? 'day' : 'days'} overdue</Badge>}
                  {task.status === 'Completed' && late !== null && <Badge variant={late > 0 ? 'warning' : 'success'}>{late > 0 ? `Completed ${late} day${late === 1 ? '' : 's'} late` : 'Completed on time'}</Badge>}
                </div>

                <h1 className="mt-3 text-2xl font-semibold leading-8 text-text">
                  <InlineEdit value={task.subject} onSave={(next) => actions.rename(task, next)} readOnly={!canEdit} label="Task name" className="w-full" textClassName="whitespace-normal" data-testid="task-title" />
                </h1>

                <div className="mt-5 grid grid-cols-3 gap-x-6 gap-y-4 border-y border-border py-4">
                  <Field label="Assignees">
                    <AssigneePicker value={task.assignees} onChange={(v) => actions.setAssignees(task, v)} readOnly={!canEdit || task.status === 'Completed' || task.status === 'Cancelled'} members={project?.memberIds} showNames max={4} />
                  </Field>
                  <Field label="Start date">
                    <DatePicker value={task.exp_start_date} onChange={(d) => actions.setStart(task, d)} readOnly={!canEdit} label="Start date" placeholder="No start" />
                  </Field>
                  <Field label="Due date">
                    <DatePicker value={task.exp_end_date} onChange={(d) => actions.setDue(task, d)} readOnly={!canEdit} overdue={overdue} dueToday={isDueToday(task, today)} placeholder="No due date" clearable />
                  </Field>
                  <Field label="Priority">
                    <PriorityPicker value={task.priority} onChange={(p) => actions.setPriority(task, p)} readOnly={!canEdit} showLabel />
                  </Field>
                  <Field label="Time estimate">
                    <EstimatePicker value={task.expected_time} onChange={(h) => actions.setEstimate(task, h)} readOnly={!canEdit} />
                  </Field>
                  <Field label="Time tracked">
                    <span className="px-1.5 text-sm tnum text-text">{tracked > 0 ? formatHours(tracked) : '—'}</span>
                  </Field>
                  <Field label="Progress">
                    <ProgressPicker value={task.progress} onChange={(p) => actions.setProgress(task, p)} readOnly={!canEdit || task.status === 'Completed'} />
                  </Field>
                  <Field label="Tags" className="col-span-2">
                    <TagPicker value={task.tags} onChange={(t) => actions.setTags(task, t)} readOnly={!canEdit} max={6} />
                  </Field>
                </div>

                <section className="mt-5">
                  <div className="mb-1.5 flex items-center gap-2">
                    <h2 className="text-sm font-semibold text-text">Description</h2>
                    {canEdit && !editingDescription && (
                      <IconButton
                        label="Edit description"
                        icon={<Pencil />}
                        size="xs"
                        onClick={() => {
                          setDescriptionDraft(htmlToText(task.description, { preserveNewlines: true }))
                          setEditingDescription(true)
                        }}
                      />
                    )}
                  </div>
                  {editingDescription ? (
                    <div className="flex flex-col gap-2">
                      <Textarea autoFocus autoGrow minRows={4} maxRows={16} value={descriptionDraft} onChange={(e) => setDescriptionDraft(e.target.value)} aria-label="Description" />
                      <div className="flex justify-end gap-2">
                        <Button size="xs" variant="ghost" onClick={() => setEditingDescription(false)}>
                          Cancel
                        </Button>
                        <Button size="xs" variant="primary" onClick={saveDescription}>
                          Save
                        </Button>
                      </div>
                    </div>
                  ) : task.description ? (
                    <div className="rich-text text-sm text-text" dangerouslySetInnerHTML={{ __html: sanitize(task.description) }} />
                  ) : (
                    <p className="text-sm text-text-3">{canEdit ? 'Add a description…' : 'No description.'}</p>
                  )}
                </section>

                <section className="mt-6">
                  <div className="mb-1 flex items-center gap-2">
                    <h2 className="text-sm font-semibold text-text">Subtasks</h2>
                    {subtasks.length > 0 && (
                      <span className="text-xs text-text-3">
                        {subtasksDone}/{subtasks.length}
                      </span>
                    )}
                  </div>
                  {subtasks.length === 0 && !addingSubtask && <p className="text-sm text-text-3">No subtasks.</p>}
                  <ul className="-mx-2 flex flex-col">
                    {subtasks.map((s) => (
                      <SubtaskRow key={s.name} task={s} onOpen={() => openOther(s.name)} readOnly={!canEdit} onStatus={actions.setStatus} />
                    ))}
                  </ul>
                  {canEdit && task.status !== 'Completed' && (
                    <TaskQuickAdd label="Add subtask" placeholder="Subtask name, then Enter" onSubmit={addSubtask} autoFocus={addingSubtask} onCancel={() => setAddingSubtask(false)} className="-mx-2" />
                  )}
                </section>

                <Dependencies task={task} candidates={siblings ?? []} onOpen={openOther} readOnly={!canEdit} />

                <Attachments task={task.name} attachments={data?.attachments ?? []} readOnly={!canEdit} />

                <TimeTracking task={task} entries={data?.timeEntries ?? []} users={users} me={me?.name ?? null} canEdit={canEdit} />

                <p className="mt-8 text-xs text-text-3">
                  Created {formatDateSmart(task.creation)} by {users.get(task.owner)?.full_name ?? task.owner} · Updated {formatDateSmart(task.modified)}
                  {task.completed_on && ` · Completed ${formatDateSmart(task.completed_on, today, false)}${task.completed_by ? ` by ${users.get(task.completed_by)?.full_name ?? task.completed_by}` : ''}`}
                </p>
              </div>
            </div>

            {/* Right column: activity */}
            <aside className="flex w-[380px] shrink-0 flex-col border-l border-border bg-bg-subtle" aria-label="Activity">
              <div className="flex h-12 shrink-0 items-center border-b border-border px-4">
                <h2 className="text-sm font-semibold text-text">Activity</h2>
                <span className="ml-2 text-xs text-text-3">{activity.length}</span>
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto px-2 py-2">
                {activity.length === 0 && <p className="px-2 py-6 text-center text-sm text-text-3">No activity yet.</p>}
                <div className="flex flex-col gap-1">
                  {activity.map((item) =>
                    item.kind === 'comment' ? (
                      <CommentItem
                        key={item.key}
                        comment={item.comment}
                        users={users}
                        canDelete={(isAdmin || canEdit) && !item.comment.name.startsWith('tmp-')}
                        onDelete={() => deleteComment.mutate({ task: task.name, id: item.comment.name }, { onSuccess: () => toast('Comment deleted') })}
                      />
                    ) : (
                      <ChangeItem key={item.key} entry={item.version} users={users} />
                    ),
                  )}
                </div>
              </div>
              <div className="shrink-0 border-t border-border bg-bg-elevated p-3">
                <Textarea
                  autoGrow
                  minRows={2}
                  maxRows={8}
                  placeholder={me ? `Comment as ${me.full_name}… (Ctrl+Enter to send)` : 'Write a comment…'}
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={onComposerKey}
                  aria-label="New comment"
                  data-testid="comment-input"
                />
                <div className="mt-2 flex items-center justify-end gap-2">
                  <Button size="sm" variant="primary" leftIcon={<Send />} onClick={postComment} loading={addComment.isPending} disabled={!draft.trim()} data-testid="comment-submit">
                    Comment
                  </Button>
                </div>
              </div>
            </aside>
          </div>
        )}
        <DueReasonDialog open={actions.pendingDue !== null} from={actions.pendingDue?.task.exp_end_date ?? null} to={actions.pendingDue?.due ?? null} subject={actions.pendingDue?.task.subject} onConfirm={actions.confirmDue} onCancel={actions.cancelDue} />
      </DialogContent>
    </Dialog>
  )
}

export default TaskPanel
