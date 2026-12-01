/**
 * TimerWidget — floating pill while the global timer runs (store/timer):
 * task subject, elapsed time, Stop (logs the hours as a time entry), Discard.
 * Props: `className?`.
 */
import { CircleStop, Timer, Trash } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { cn } from '@/lib/cn'
import { Button, IconButton } from '@/components/ui'
import { useAddTimeEntry } from '@/queries/mutations'
import { formatElapsed, useElapsedSeconds, useTimer } from '@/store/timer'

export function TimerWidget({ className }: { className?: string }) {
  const taskName = useTimer((s) => s.taskName)
  const taskSubject = useTimer((s) => s.taskSubject)
  const stop = useTimer((s) => s.stop)
  const cancel = useTimer((s) => s.cancel)
  const elapsed = useElapsedSeconds()
  const addTime = useAddTimeEntry()
  const navigate = useNavigate()

  if (!taskName) return null

  const onStop = () => {
    const result = stop()
    if (!result) return
    if (result.hours <= 0) {
      toast('Timer stopped (nothing to log)')
      return
    }
    addTime.mutate(
      { task: result.taskName, hours: result.hours, description: 'Timer' },
      { onSuccess: () => toast.success(`Logged ${formatElapsed(Math.round(result.hours * 3600))} on ${result.taskSubject ?? result.taskName}`) },
    )
  }

  return (
    <div
      className={cn(
        'fixed bottom-4 left-1/2 z-40 flex -translate-x-1/2 items-center gap-2 rounded-full border border-border bg-bg-elevated py-1 pl-3 pr-1.5 text-sm shadow-popover',
        className,
      )}
      role="status"
      aria-live="polite"
      data-testid="timer-widget"
      data-no-print
    >
      <Timer className="size-4 text-brand" aria-hidden="true" />
      <button type="button" className="max-w-[240px] truncate font-medium text-text hover:underline" onClick={() => navigate(`/task/${encodeURIComponent(taskName)}`)}>
        {taskSubject ?? taskName}
      </button>
      <span className="tnum text-text-2">{formatElapsed(elapsed)}</span>
      <Button size="xs" variant="danger" leftIcon={<CircleStop />} onClick={onStop} loading={addTime.isPending}>
        Stop
      </Button>
      <IconButton label="Discard timer" icon={<Trash />} size="xs" onClick={cancel} />
    </div>
  )
}

export default TimerWidget
