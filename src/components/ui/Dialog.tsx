import * as DialogPrimitive from '@radix-ui/react-dialog'
import { X } from 'lucide-react'
import { useContext, useLayoutEffect, useState } from 'react'
import type { ComponentProps } from 'react'
import { cn } from '@/lib/cn'
import { DialogDescriptionContext } from './dialogContext'
import { IconButton } from './IconButton'

/**
 * Styled Radix Dialog.
 *
 * <Dialog open onOpenChange>
 *   <DialogContent size="md">
 *     <DialogHeader><DialogTitle>Title</DialogTitle><DialogDescription>…</DialogDescription></DialogHeader>
 *     <DialogBody>…</DialogBody>
 *     <DialogFooter><Button>Cancel</Button><Button variant="primary">Save</Button></DialogFooter>
 *   </DialogContent>
 * </Dialog>
 *
 * A DialogTitle is required for accessibility (use `srOnly` to hide it visually).
 */

export const Dialog = DialogPrimitive.Root
export const DialogTrigger = DialogPrimitive.Trigger
export const DialogClose = DialogPrimitive.Close
export const DialogPortal = DialogPrimitive.Portal

export type DialogSize = 'sm' | 'md' | 'lg' | 'xl'

const sizeClass: Record<DialogSize, string> = {
  sm: 'max-w-dialog-sm',
  md: 'max-w-dialog-md',
  lg: 'max-w-dialog-lg',
  xl: 'max-w-dialog-xl',
}

export type DialogContentProps = ComponentProps<typeof DialogPrimitive.Content> & {
  /** sm 420 · md 560 · lg 760 · xl 1100 (px). Default md. */
  size?: DialogSize
  hideClose?: boolean
  overlayClassName?: string
  'data-testid'?: string
}

export function DialogContent({ size = 'md', hideClose, className, overlayClassName, children, ...props }: DialogContentProps) {
  const [hasDescription, setHasDescription] = useState(false)
  // Without a mounted <DialogDescription>, opt out of aria-describedby so Radix does not warn.
  const describedByProps = props['aria-describedby'] === undefined && !hasDescription ? { 'aria-describedby': undefined } : {}
  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay
        className={cn('fixed inset-0 z-50 bg-overlay data-[state=open]:animate-fade-in data-[state=closed]:animate-fade-out', overlayClassName)}
      />
      <DialogPrimitive.Content
        {...describedByProps}
        className={cn(
          'fixed left-1/2 top-1/2 z-50 flex max-h-[calc(100vh-48px)] w-[calc(100vw-32px)] -translate-x-1/2 -translate-y-1/2 flex-col',
          'overflow-hidden rounded-card border border-border bg-bg-elevated text-text shadow-modal outline-none',
          'data-[state=open]:animate-dialog-in data-[state=closed]:animate-dialog-out',
          sizeClass[size],
          className,
        )}
        {...props}
      >
        <DialogDescriptionContext value={setHasDescription}>{children}</DialogDescriptionContext>
        {!hideClose && (
          <DialogPrimitive.Close asChild>
            <IconButton label="Close" icon={<X />} tooltip={false} className="absolute right-3 top-3" />
          </DialogPrimitive.Close>
        )}
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  )
}

export function DialogHeader({ className, ...props }: ComponentProps<'div'>) {
  return <div className={cn('flex shrink-0 flex-col gap-1 px-5 pb-2 pr-12 pt-4', className)} {...props} />
}

export type DialogTitleProps = ComponentProps<typeof DialogPrimitive.Title> & { srOnly?: boolean }

export function DialogTitle({ className, srOnly, ...props }: DialogTitleProps) {
  return <DialogPrimitive.Title className={cn(srOnly ? 'sr-only' : 'text-lg font-semibold leading-6 text-text', className)} {...props} />
}

export function DialogDescription({ className, ...props }: ComponentProps<typeof DialogPrimitive.Description>) {
  const register = useContext(DialogDescriptionContext)
  useLayoutEffect(() => {
    register?.(true)
    return () => register?.(false)
  }, [register])
  return <DialogPrimitive.Description className={cn('text-sm text-text-2', className)} {...props} />
}

/** Scrollable middle section. */
export function DialogBody({ className, ...props }: ComponentProps<'div'>) {
  return <div className={cn('min-h-0 flex-1 overflow-y-auto px-5 py-3', className)} {...props} />
}

export type DialogFooterProps = ComponentProps<'div'> & { align?: 'end' | 'start' | 'between' }

export function DialogFooter({ className, align = 'end', ...props }: DialogFooterProps) {
  return (
    <div
      className={cn(
        'flex shrink-0 items-center gap-2 border-t border-border px-5 py-3',
        align === 'end' && 'justify-end',
        align === 'start' && 'justify-start',
        align === 'between' && 'justify-between',
        className,
      )}
      {...props}
    />
  )
}
