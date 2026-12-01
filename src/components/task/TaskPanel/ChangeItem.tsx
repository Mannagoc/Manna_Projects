/**
 * ChangeItem — one Version entry in the activity rail: who changed which
 * fields (old → new) and when. Version values are display-formatted by the
 * server (ARCHITECTURE §14 item 8), so they are shown verbatim.
 *
 * Props: `entry`, `users`.
 */
import { History } from 'lucide-react'
import type { AppUser, VersionEntry, VersionValue } from '@/domain/types'
import { formatDateSmart } from '@/domain/dates'

const FIELD_LABEL: Record<string, string> = {
  subject: 'Name',
  status: 'Status',
  priority: 'Priority',
  exp_start_date: 'Start date',
  exp_end_date: 'Due date',
  expected_time: 'Estimate',
  progress: 'Progress',
  parent_task: 'Parent',
  depends_on: 'Waiting on',
  project: 'Project',
  description: 'Description',
  is_milestone: 'Milestone',
  completed_on: 'Completed on',
  completed_by: 'Completed by',
  review_date: 'Review date',
  type: 'Type',
}

const HIDDEN = new Set(['description', 'modified', 'modified_by', 'lft', 'rgt', 'idx', 'depends_on_tasks', '_assign', '_user_tags', '_comments', '_liked_by', 'docstatus'])

function show(v: VersionValue): string {
  if (v === null || v === undefined || v === '') return 'none'
  if (typeof v === 'boolean') return v ? 'yes' : 'no'
  return String(v)
}

export function ChangeItem({ entry, users }: { entry: VersionEntry; users: Map<string, AppUser> }) {
  const changes = entry.changed.filter(([field]) => !HIDDEN.has(field))
  const edited = entry.changed.some(([field]) => field === 'description')
  if (changes.length === 0 && !edited) return null
  return (
    <div className="flex gap-2 rounded-control px-2 py-1.5 text-xs" data-testid="change-item">
      <History className="mt-0.5 size-3.5 shrink-0 text-text-3" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <p className="text-text-2">
          <span className="font-medium text-text">{users.get(entry.owner)?.full_name ?? entry.owner}</span> · {formatDateSmart(entry.creation)}
        </p>
        <ul className="mt-0.5 flex flex-col gap-0.5">
          {changes.map(([field, from, to]) => (
            <li key={field} className="text-text-2">
              <span className="font-medium text-text">{FIELD_LABEL[field] ?? field}</span>: <span className="line-through">{show(from)}</span> → <span className="text-text">{show(to)}</span>
            </li>
          ))}
          {edited && <li className="text-text-3">Description edited</li>}
        </ul>
      </div>
    </div>
  )
}

export default ChangeItem
