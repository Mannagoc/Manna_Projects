/**
 * Shared inline-edit actions for a task (rows, cards, the panel). Wraps the
 * optimistic mutation hooks and applies the §6 rules the UI owns:
 * assignee diffing, the "Why is the deadline moving?" prompt and delete
 * confirmation. All actions are no-ops for members (`canEdit` false).
 */
import { useCallback, useState } from 'react'
import { toast } from 'sonner'
import type { Task, TaskPriority, TaskStatus } from '@/domain/types'
import { copyToClipboard } from '@/lib/dom'
import { useConfirm } from '@/components/ui'
import { useAddTag, useAssign, useDeleteTask, useRemoveTag, useSetDue, useSetStatus, useUnassign, useUpdateTask } from '@/queries/mutations'
import { useCanEdit } from '@/store/session'
import { taskDeepLink } from './useTaskModal'

export interface PendingDue {
  task: Task
  due: string | null
}

export interface TaskActions {
  canEdit: boolean
  setStatus: (task: Task, status: TaskStatus) => void
  setAssignees: (task: Task, next: string[]) => void
  /** Opens the reason prompt when the task already had a due date. */
  setDue: (task: Task, due: string | null) => void
  setStart: (task: Task, start: string | null) => void
  setPriority: (task: Task, priority: TaskPriority | null) => void
  setEstimate: (task: Task, hours: number) => void
  setProgress: (task: Task, progress: number) => void
  setTags: (task: Task, next: string[]) => void
  rename: (task: Task, subject: string) => Promise<void>
  setDescription: (task: Task, html: string | null) => void
  remove: (task: Task) => Promise<boolean>
  copyLink: (task: Task) => void
  /** Pending due-date change awaiting a reason (render `<DueReasonDialog>` with it). */
  pendingDue: PendingDue | null
  confirmDue: (reason: string) => void
  cancelDue: () => void
}

export function useTaskActions(): TaskActions {
  const canEdit = useCanEdit()
  const confirm = useConfirm()
  const setStatusM = useSetStatus()
  const assignM = useAssign()
  const unassignM = useUnassign()
  const setDueM = useSetDue()
  const updateM = useUpdateTask()
  const addTagM = useAddTag()
  const removeTagM = useRemoveTag()
  const deleteM = useDeleteTask()
  const [pendingDue, setPendingDue] = useState<PendingDue | null>(null)

  const setStatus = useCallback(
    (task: Task, status: TaskStatus) => {
      if (!canEdit || status === task.status) return
      setStatusM.mutate({ name: task.name, status, previous: task.status })
    },
    [canEdit, setStatusM],
  )

  const setAssignees = useCallback(
    (task: Task, next: string[]) => {
      if (!canEdit) return
      const added = next.filter((u) => !task.assignees.includes(u))
      const removed = task.assignees.filter((u) => !next.includes(u))
      if (added.length > 0) assignM.mutate({ name: task.name, users: added })
      for (const u of removed) unassignM.mutate({ name: task.name, user: u })
    },
    [canEdit, assignM, unassignM],
  )

  const setDue = useCallback(
    (task: Task, due: string | null) => {
      if (!canEdit || due === task.exp_end_date) return
      if (task.exp_end_date) {
        setPendingDue({ task, due })
        return
      }
      setDueM.mutate({ name: task.name, due })
    },
    [canEdit, setDueM],
  )

  const confirmDue = useCallback(
    (reason: string) => {
      if (!pendingDue) return
      setDueM.mutate({ name: pendingDue.task.name, due: pendingDue.due, reason: reason || undefined })
      setPendingDue(null)
    },
    [pendingDue, setDueM],
  )

  const cancelDue = useCallback(() => setPendingDue(null), [])

  const setStart = useCallback(
    (task: Task, start: string | null) => {
      if (!canEdit || start === task.exp_start_date) return
      updateM.mutate({ name: task.name, patch: { exp_start_date: start } })
    },
    [canEdit, updateM],
  )

  const setPriority = useCallback(
    (task: Task, priority: TaskPriority | null) => {
      if (!canEdit) return
      updateM.mutate({ name: task.name, patch: { priority: priority ?? 'Low' } })
    },
    [canEdit, updateM],
  )

  const setEstimate = useCallback(
    (task: Task, hours: number) => {
      if (!canEdit || hours === task.expected_time) return
      updateM.mutate({ name: task.name, patch: { expected_time: hours } })
    },
    [canEdit, updateM],
  )

  const setProgress = useCallback(
    (task: Task, progress: number) => {
      if (!canEdit || progress === task.progress) return
      updateM.mutate({ name: task.name, patch: { progress } })
    },
    [canEdit, updateM],
  )

  const setTags = useCallback(
    (task: Task, next: string[]) => {
      if (!canEdit) return
      const lower = next.map((t) => t.toLowerCase())
      for (const t of next) if (!task.tags.some((x) => x.toLowerCase() === t.toLowerCase())) addTagM.mutate({ task: task.name, tag: t })
      for (const t of task.tags) if (!lower.includes(t.toLowerCase())) removeTagM.mutate({ task: task.name, tag: t })
    },
    [canEdit, addTagM, removeTagM],
  )

  const rename = useCallback(
    async (task: Task, subject: string) => {
      if (!canEdit || !subject.trim() || subject === task.subject) return
      await updateM.mutateAsync({ name: task.name, patch: { subject: subject.trim() } })
    },
    [canEdit, updateM],
  )

  const setDescription = useCallback(
    (task: Task, html: string | null) => {
      if (!canEdit) return
      updateM.mutate({ name: task.name, patch: { description: html } })
    },
    [canEdit, updateM],
  )

  const remove = useCallback(
    async (task: Task) => {
      if (!canEdit) return false
      const ok = await confirm({
        title: `Delete “${task.subject}”?`,
        description: 'The task, its comments and its time entries are removed. Subtasks must be deleted first.',
        destructive: true,
        confirmLabel: 'Delete',
      })
      if (!ok) return false
      deleteM.mutate({ name: task.name, undoFrom: task })
      return true
    },
    [canEdit, confirm, deleteM],
  )

  const copyLink = useCallback((task: Task) => {
    void copyToClipboard(taskDeepLink(task.name), { message: 'Task link copied' })
  }, [])

  return {
    canEdit,
    setStatus,
    setAssignees,
    setDue,
    setStart,
    setPriority,
    setEstimate,
    setProgress,
    setTags,
    rename,
    setDescription,
    remove,
    copyLink,
    pendingDue,
    confirmDue,
    cancelDue,
  }
}

/** Convenience for views that only need a toast on unexpected errors. */
export function reportError(e: unknown): void {
  toast.error(e instanceof Error ? e.message : 'Something went wrong')
}
