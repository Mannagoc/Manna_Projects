import { createContext } from 'react'

export type TabsVariant = 'underline' | 'pills'

/** Set by <TabsList variant> so each <TabsTrigger> styles itself accordingly. */
export const TabsVariantContext = createContext<TabsVariant>('underline')
