/**
 * NewTaskDialog — subject, project, parent task, assignees, start/due,
 * priority, estimate, description. Opens from the ui store
 * (`modals.newTask`, defaults in `newTaskDefaults` / modal payload). Props: none.
 * Editors only: the dialog never opens for members.
 */
import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import type { NewTask, TaskPriority } from '@/domain/types'
import { DEFAULT_PRIORITY } from '@/domain/constants'
import { textToHtml } from '@/lib/html'
import { Button, Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, Input, Label, Select, Textarea } from '@/components/ui'
import { AssigneePicker, DatePicker, EstimatePicker, PriorityPicker, ProjectPicker } from '@/components/pickers'
import { useCreateTask } from '@/queries/mutations'
import { useProject } from '@/queries/useProjects'
import { useProjectTasks } from '@/queries/useTasks'
import { useCanEdit } from '@/store/session'
import { useModalOpen, useModalPayload, useUi } from '@/store/ui'

interface Draft {
  subject: string
  project: string | null
  parent_task: string | null
  assignees: string[]
  exp_start_date: string | null
  exp_end_date: string | null
  priority: TaskPriority | null
  expected_time: number
  description: string
}

function initialDraft(defaults: Partial<NewTask> | null | undefined): Draft {
  return {
    subject: defaults?.subject ?? '',
    project: defaults?.project ?? null,
    parent_task: defaults?.parent_task ?? null,
    assignees: defaults?.assignees ?? [],
    exp_start_date: defaults?.exp_start_date ?? null,
    exp_end_date: defaults?.exp_end_date ?? null,
    priority: defaults?.priority ?? DEFAULT_PRIORITY,
    expected_time: defaults?.expected_time ?? 0,
    description: '',
  }
}

export function NewTaskDialog() {
  const open = useModalOpen('newTask')
  const payload = useModalPayload<Partial<NewTask>>('newTask')
  const storeDefaults = useUi((s) => s.newTaskDefaults)
  const closeModal = useUi((s) => s.closeModal)
  const canEdit = useCanEdit()
  const navigate = useNavigate()
  const create = useCreateTask()
  const defaults = payload ?? storeDefaults
  const [draft, setDraft] = useState<Draft>(() => initialDraft(defaults))
  const [openOnCreate, setOpenOnCreate] = useState(false)

  useEffect(() => {
    if (open) {
      setDraft(initialDraft(defaults))
      setOpenOnCreate(false)
    }
    // reset when (re)opened; defaults are read at open time only
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const { data: project } = useProject(draft.project)
  const { data: projectTasks } = useProjectTasks(draft.project)
  const parentOptions = useMemo(
    () =>
      (projectTasks ?? [])
        .filter((t) => t.status !== 'Completed' && t.status !== 'Cancelled')
        .sort((a, b) => a.subject.localeCompare(b.subject))
        .map((t) => ({ value: t.name, label: t.subject, description: t.name })),
    [projectTasks],
  )

  if (!canEdit) return null

  const close = () => closeModal('newTask')
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft((d) => ({ ...d, [key]: value }))

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const subject = draft.subject.trim()
    if (!subject) return
    const input: NewTask = {
      subject,
      project: draft.project,
      parent_task: draft.parent_task,
      assignees: draft.assignees,
      exp_start_date: draft.exp_start_date,
      exp_end_date: draft.exp_end_date,
      priority: draft.priority ?? DEFAULT_PRIORITY,
      status: 'Open',
      expected_time: draft.expected_time,
      description: draft.description.trim() ? textToHtml(draft.description) : null,
      company: project?.company ?? null,
    }
    create.mutate(input, {
      onSuccess: (task) => {
        toast.success('Task created', {
          action: { label: 'Open', onClick: () => navigate(`/task/${encodeURIComponent(task.name)}`) },
        })
        close()
        if (openOnCreate) navigate(`/task/${encodeURIComponent(task.name)}`)
      },
    })
  }

  return (
    <Dialog open={open} onOpenChange={(next) => (!next ? close() : undefined)}>
      <DialogContent size="lg" data-testid="new-task-dialog">
        <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col">
          <DialogHeader>
            <DialogTitle>New task</DialogTitle>
            <DialogDescription>Create a task{project ? ` in ${project.project_name}` : ''}.</DialogDescription>
          </DialogHeader>
          <DialogBody className="flex flex-col gap-4">
            <Input
              autoFocus
              size="md"
              label="Task name"
              required
              placeholder="What needs to be done?"
              value={draft.subject}
              onChange={(e) => set('subject', e.target.value)}
              data-testid="new-task-subject"
            />
            <div className="grid grid-cols-2 gap-4">
              <div className="flex flex-col gap-1">
                <Label>Project</Label>
                <ProjectPicker
                  value={draft.project}
                  onChange={(p) => {
                    set('project', p)
                    set('parent_task', null)
                  }}
                  allowNone
                  size="md"
                  className="w-full justify-start border border-border bg-bg"
                />
              </div>
              <div className="flex flex-col gap-1">
                <Label>Parent task</Label>
                <Select
                  size="md"
                  value={draft.parent_task ?? '__none'}
                  onValueChange={(v) => set('parent_task', v === '__none' ? null : v)}
                  disabled={!draft.project}
                  placeholder={draft.project ? 'None (top level)' : 'Pick a project first'}
                  options={[{ value: '__none', label: 'None (top level)' }, ...parentOptions]}
                  aria-label="Parent task"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="flex flex-col gap-1">
                <Label>Assignees</Label>
                <AssigneePicker value={draft.assignees} onChange={(v) => set('assignees', v)} members={project?.memberIds} showNames size="md" className="w-full justify-start border border-border bg-bg" />
              </div>
              <div className="flex flex-col gap-1">
                <Label>Dates</Label>
                <DatePicker
                  range
                  start={draft.exp_start_date}
                  value={draft.exp_end_date}
                  onChange={(due) => set('exp_end_date', due)}
                  onRangeChange={(start, due) => {
                    set('exp_start_date', start)
                    set('exp_end_date', due)
                  }}
                  placeholder="Start → due"
                  label="Dates"
                  size="md"
                  className="w-full justify-start border border-border bg-bg"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="flex flex-col gap-1">
                <Label>Priority</Label>
                <PriorityPicker value={draft.priority} onChange={(v) => set('priority', v)} showLabel size="md" className="w-full justify-start border border-border bg-bg" />
              </div>
              <div className="flex flex-col gap-1">
                <Label>Time estimate</Label>
                <EstimatePicker value={draft.expected_time} onChange={(v) => set('expected_time', v)} size="md" className="w-full justify-start border border-border bg-bg" />
              </div>
            </div>
            <Textarea label="Description" autoGrow minRows={3} maxRows={10} placeholder="Add details, acceptance criteria, links…" value={draft.description} onChange={(e) => set('description', e.target.value)} />
          </DialogBody>
          <DialogFooter align="between">
            <label className="flex items-center gap-2 text-xs text-text-2">
              <input type="checkbox" checked={openOnCreate} onChange={(e) => setOpenOnCreate(e.target.checked)} className="accent-brand" />
              Open after creating
            </label>
            <div className="flex items-center gap-2">
              <Button variant="secondary" onClick={close}>
                Cancel
              </Button>
              <Button type="submit" variant="primary" loading={create.isPending} disabled={!draft.subject.trim()} data-testid="new-task-submit">
                Create task
              </Button>
            </div>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export default NewTaskDialog
