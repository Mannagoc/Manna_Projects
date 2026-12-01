/**
 * CommentItem — one comment in the task activity feed. System comments the
 * app writes (completion, due moved, meeting note) get an icon and a tinted
 * background. Props: `comment`, `users`, `canDelete?`, `onDelete?()`.
 */
import { CalendarClock, CircleCheck, ClipboardList, Trash } from 'lucide-react'
import type { ReactNode } from 'react'
import type { AppUser, Comment } from '@/domain/types'
import { classifyComment } from '@/domain/comments'
import { formatDateSmart } from '@/domain/dates'
import { cn } from '@/lib/cn'
import { sanitize } from '@/lib/html'
import { Avatar, IconButton } from '@/components/ui'

export interface CommentItemProps {
  comment: Comment
  users: Map<string, AppUser>
  canDelete?: boolean
  onDelete?: () => void
}

const KIND_ICON: Record<string, ReactNode> = {
  completion: <CircleCheck className="size-4 text-success-fg" />,
  due_moved: <CalendarClock className="size-4 text-warning-fg" />,
  meeting_note: <ClipboardList className="size-4 text-brand" />,
}

export function CommentItem({ comment, users, canDelete, onDelete }: CommentItemProps) {
  const author = users.get(comment.comment_email)
  const name = author?.full_name ?? comment.comment_by ?? comment.comment_email
  const kind = classifyComment(comment)
  const system = kind !== 'comment'
  return (
    <article className={cn('group/comment flex gap-2.5 rounded-card px-2 py-2', system && 'bg-bg-subtle')} data-testid={`comment-${comment.name}`}>
      {system ? (
        <span className="mt-0.5 inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-bg-elevated">{KIND_ICON[kind]}</span>
      ) : (
        <Avatar name={name} seed={comment.comment_email} src={author?.user_image} size="sm" className="mt-0.5" />
      )}
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-2">
          <span className="truncate text-sm font-semibold text-text">{name}</span>
          <time className="shrink-0 text-xs text-text-3" dateTime={comment.creation}>
            {formatDateSmart(comment.creation)}
          </time>
          {canDelete && onDelete && (
            <IconButton label="Delete comment" icon={<Trash />} size="xs" className="ml-auto opacity-0 group-hover/comment:opacity-100 focus-visible:opacity-100" onClick={onDelete} />
          )}
        </div>
        <div className={cn('rich-text mt-0.5 text-sm', system ? 'text-text-2' : 'text-text')} dangerouslySetInnerHTML={{ __html: sanitize(comment.content) }} />
      </div>
    </article>
  )
}

export default CommentItem
