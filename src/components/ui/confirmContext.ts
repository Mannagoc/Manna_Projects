import { createContext } from 'react'
import type { ReactNode } from 'react'
import type { ButtonVariant } from './buttonStyles'

export type ConfirmOptions = {
  title: ReactNode
  description?: ReactNode
  /** Default "Confirm". */
  confirmLabel?: string
  /** Default "Cancel". */
  cancelLabel?: string
  /** Red confirm button, focus starts on Cancel. */
  destructive?: boolean
  confirmVariant?: ButtonVariant
  icon?: ReactNode
}

/** `await confirm({ title, description, destructive: true })` → true when confirmed. */
export type ConfirmFn = (options: ConfirmOptions | string) => Promise<boolean>

export const ConfirmContext = createContext<ConfirmFn | null>(null)
