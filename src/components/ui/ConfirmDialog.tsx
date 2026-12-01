import { AlertTriangle } from 'lucide-react'
import { useState } from 'react'
import type { ReactNode } from 'react'
import { Button } from './Button'
import type { ButtonVariant } from './buttonStyles'
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from './Dialog'

export type ConfirmDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: ReactNode
  description?: ReactNode
  /** Default "Confirm". */
  confirmLabel?: string
  /** Default "Cancel". */
  cancelLabel?: string
  /** Red confirm button and initial focus on Cancel. */
  destructive?: boolean
  confirmVariant?: ButtonVariant
  icon?: ReactNode
  /** May return a promise; the dialog shows a spinner and closes when it resolves. */
  onConfirm: () => void | Promise<void>
  onCancel?: () => void
  children?: ReactNode
  'data-testid'?: string
}

/** Controlled confirmation dialog. For a promise API use `useConfirm()` + `<ConfirmProvider>`. */
export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  destructive,
  confirmVariant,
  icon,
  onConfirm,
  onCancel,
  children,
  'data-testid': testId,
}: ConfirmDialogProps) {
  const [loading, setLoading] = useState(false)

  const handleConfirm = async () => {
    const result = onConfirm()
    if (result && typeof (result as Promise<void>).then === 'function') {
      setLoading(true)
      try {
        await result
        onOpenChange(false)
      } finally {
        setLoading(false)
      }
    } else {
      onOpenChange(false)
    }
  }

  const handleOpenChange = (next: boolean) => {
    if (loading) return
    if (!next) onCancel?.()
    onOpenChange(next)
  }

  const variant: ButtonVariant = confirmVariant ?? (destructive ? 'danger' : 'primary')
  const resolvedIcon = icon ?? (destructive ? <AlertTriangle /> : null)

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent size="sm" data-testid={testId} hideClose onEscapeKeyDown={(e) => loading && e.preventDefault()}>
        <DialogHeader className="pr-5">
          <div className="flex items-start gap-3">
            {resolvedIcon && (
              <span className={destructive ? 'mt-0.5 shrink-0 text-danger [&_svg]:size-5' : 'mt-0.5 shrink-0 text-brand [&_svg]:size-5'}>
                {resolvedIcon}
              </span>
            )}
            <div className="flex min-w-0 flex-col gap-1">
              <DialogTitle className="text-base">{title}</DialogTitle>
              {description && <DialogDescription>{description}</DialogDescription>}
            </div>
          </div>
        </DialogHeader>
        {children && <DialogBody className="pt-0">{children}</DialogBody>}
        <DialogFooter className="border-t-0 pt-1">
          <Button variant="secondary" onClick={() => handleOpenChange(false)} disabled={loading} autoFocus={destructive}>
            {cancelLabel}
          </Button>
          <Button variant={variant} onClick={handleConfirm} loading={loading} autoFocus={!destructive}>
            {confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
