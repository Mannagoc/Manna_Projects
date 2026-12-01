/**
 * DueReasonDialog — "Why is the deadline moving?" (ARCHITECTURE §6). Shown
 * whenever a task that already had a due date gets a new one; the reason is
 * optional and ends up in the "📅 Due date moved" comment.
 *
 * Props: `open`, `from` (current due), `to` (new due), `subject?`,
 * `onConfirm(reason)`, `onCancel()`.
 */
import { CalendarClock } from 'lucide-react'
import { useEffect, useState } from 'react'
import { diffDays, formatDateSmart } from '@/domain/dates'
import { Badge, Button, Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, Textarea } from '@/components/ui'

export interface DueReasonDialogProps {
  open: boolean
  from: string | null
  to: string | null
  subject?: string
  onConfirm: (reason: string) => void
  onCancel: () => void
}

export function DueReasonDialog({ open, from, to, subject, onConfirm, onCancel }: DueReasonDialogProps) {
  const [reason, setReason] = useState('')
  useEffect(() => {
    if (open) setReason('')
  }, [open])
  const days = from && to ? diffDays(to, from) : 0
  const delta = to ? (days === 0 ? 'same day' : `${days > 0 ? '+' : ''}${days} day${Math.abs(days) === 1 ? '' : 's'}`) : 'removed'
  return (
    <Dialog open={open} onOpenChange={(next) => (!next ? onCancel() : undefined)}>
      <DialogContent size="sm" data-testid="due-reason-dialog">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <CalendarClock className="size-5 text-brand" /> Why is the deadline moving?
          </DialogTitle>
          <DialogDescription>
            {subject ? <span className="font-medium text-text">{subject}</span> : 'This task'} moves from <span className="font-medium text-text">{formatDateSmart(from) || 'no date'}</span> to{' '}
            <span className="font-medium text-text">{to ? formatDateSmart(to) : 'no date'}</span> <Badge variant={days > 0 ? 'warning' : 'neutral'}>{delta}</Badge>
          </DialogDescription>
        </DialogHeader>
        <DialogBody>
          <Textarea autoFocus autoGrow minRows={2} maxRows={5} placeholder="Reason (optional) — recorded in the task activity" value={reason} onChange={(e) => setReason(e.target.value)} aria-label="Reason" />
        </DialogBody>
        <DialogFooter>
          <Button variant="secondary" onClick={onCancel}>
            Cancel
          </Button>
          <Button variant="primary" onClick={() => onConfirm(reason.trim())} data-testid="due-reason-confirm">
            Move deadline
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export default DueReasonDialog
