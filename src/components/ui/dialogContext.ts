import { createContext } from 'react'

/**
 * Lets `<DialogDescription>` tell its `<DialogContent>` that a description is
 * mounted, so the content can wire `aria-describedby` without triggering
 * Radix's "missing description" console warning when there is none.
 */
export const DialogDescriptionContext = createContext<((mounted: boolean) => void) | null>(null)
