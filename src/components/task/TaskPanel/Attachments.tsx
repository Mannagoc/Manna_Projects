/**
 * Attachments — files on the task with download links; editors upload
 * (hidden file input, several files at once, 25 MB each) and remove.
 * Private files are served through the same-origin proxy.
 *
 * Props: `task` (name), `attachments`, `readOnly`.
 */
import { Paperclip, Trash, Upload } from 'lucide-react'
import { useRef, useState } from 'react'
import { toast } from 'sonner'
import type { Attachment } from '@/domain/types'
import { formatBytes } from '@/domain/format'
import { formatDateSmart } from '@/domain/dates'
import { errorMessage } from '@/api'
import { fileUrl } from '@/lib/dom'
import { Button, IconButton } from '@/components/ui'
import { useRemoveAttachment, useUploadAttachment } from '@/queries/mutations'

export const MAX_ATTACHMENT_BYTES = 25 * 1024 * 1024

export interface AttachmentsProps {
  task: string
  attachments: Attachment[]
  readOnly: boolean
}

export function Attachments({ task, attachments, readOnly }: AttachmentsProps) {
  const upload = useUploadAttachment()
  const remove = useRemoveAttachment()
  const input = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)

  const onFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return
    setBusy(true)
    let ok = 0
    for (const file of Array.from(files)) {
      if (file.size > MAX_ATTACHMENT_BYTES) {
        toast.error(`${file.name} is larger than 25 MB`)
        continue
      }
      try {
        await upload.mutateAsync({ task, file })
        ok += 1
      } catch (e) {
        toast.error(`${file.name}: ${errorMessage(e)}`)
      }
    }
    setBusy(false)
    if (ok > 0) toast.success(ok === 1 ? 'File attached' : `${ok} files attached`)
    if (input.current) input.current.value = ''
  }

  if (readOnly && attachments.length === 0) return null

  return (
    <section className="mt-6" data-testid="task-attachments">
      <div className="mb-1 flex items-center gap-2">
        <h2 className="flex items-center gap-1.5 text-sm font-semibold text-text">
          <Paperclip className="size-4 text-text-3" aria-hidden="true" /> Attachments
          {attachments.length > 0 && <span className="text-xs font-normal text-text-3">{attachments.length}</span>}
        </h2>
        {!readOnly && (
          <>
            <input ref={input} type="file" multiple className="sr-only" aria-label="Choose files to attach" onChange={(e) => void onFiles(e.target.files)} data-testid="attachment-input" />
            <Button size="xs" variant="ghost" leftIcon={<Upload />} onClick={() => input.current?.click()} loading={busy} data-testid="attach-file">
              Attach
            </Button>
          </>
        )}
      </div>
      {attachments.length === 0 ? (
        <p className="text-sm text-text-3">No attachments.</p>
      ) : (
        <ul className="flex flex-col gap-1">
          {attachments.map((a) => (
            <li key={a.name} className="flex items-center gap-2 text-sm">
              <a href={fileUrl(a.file_url)} target="_blank" rel="noopener noreferrer" className="min-w-0 truncate text-brand hover:underline">
                {a.file_name}
              </a>
              <span className="shrink-0 text-xs text-text-3">{formatBytes(a.file_size)}</span>
              {a.creation && <span className="hidden shrink-0 text-xs text-text-3 sm:inline">{formatDateSmart(a.creation)}</span>}
              {!readOnly && (
                <IconButton
                  label={`Remove ${a.file_name}`}
                  icon={<Trash />}
                  size="xs"
                  className="ml-auto"
                  disabled={remove.isPending}
                  onClick={() =>
                    remove.mutate(
                      { task, fileName: a.name },
                      {
                        onSuccess: () => toast('Attachment removed'),
                        onError: (e) => toast.error(errorMessage(e)),
                      },
                    )
                  }
                />
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

export default Attachments
