import { createContext } from 'react'

/** True inside `<TooltipProvider>`; lets `<Tooltip>` fall back to a local provider otherwise. */
export const TooltipProviderContext = createContext(false)
