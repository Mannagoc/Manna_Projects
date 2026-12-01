import { useCallback, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { ConfirmContext, type ConfirmFn, type ConfirmOptions } from './confirmContext'
import { ConfirmDialog } from './ConfirmDialog'

type Pending = { options: ConfirmOptions; resolve: (value: boolean) => void }

/** Mount once (providers.tsx) to enable `useConfirm()`. */
export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [pending, setPending] = useState<Pending | null>(null)
  const lastOptions = useRef<ConfirmOptions>({ title: '' })

  const confirm = useCallback<ConfirmFn>(
    (input) =>
      new Promise<boolean>((resolve) => {
        const options = typeof input === 'string' ? { title: input } : input
        lastOptions.current = options
        setPending((prev) => {
          prev?.resolve(false)
          return { options, resolve }
        })
      }),
    [],
  )

  const settle = (value: boolean) => {
    setPending((prev) => {
      prev?.resolve(value)
      return null
    })
  }

  const options = pending?.options ?? lastOptions.current

  return (
    <ConfirmContext value={confirm}>
      {children}
      <ConfirmDialog
        open={pending !== null}
        onOpenChange={(open) => {
          if (!open) settle(false)
        }}
        title={options.title}
        description={options.description}
        confirmLabel={options.confirmLabel}
        cancelLabel={options.cancelLabel}
        destructive={options.destructive}
        confirmVariant={options.confirmVariant}
        icon={options.icon}
        onConfirm={() => settle(true)}
      />
    </ConfirmContext>
  )
}
