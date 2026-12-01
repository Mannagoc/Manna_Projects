import { Toaster as SonnerToaster, type ToasterProps as SonnerToasterProps } from 'sonner'
import type { CSSProperties } from 'react'
import { useDocumentTheme } from '@/lib/theme'

export type ToasterProps = Partial<SonnerToasterProps>

const toasterStyle = {
  '--normal-bg': 'var(--color-bg-elevated)',
  '--normal-text': 'var(--color-text)',
  '--normal-border': 'var(--color-border)',
  '--border-radius': 'var(--radius-card)',
  '--width': '356px',
} as CSSProperties

/**
 * App toaster (sonner): bottom-right, follows the document theme, close button.
 * Mount once in providers.tsx; fire toasts with `import { toast } from 'sonner'`.
 */
export function Toaster(props: ToasterProps) {
  const theme = useDocumentTheme()
  return (
    <SonnerToaster
      theme={theme}
      position="bottom-right"
      closeButton
      duration={4000}
      offset={16}
      gap={8}
      visibleToasts={4}
      className="font-sans"
      style={toasterStyle}
      toastOptions={{
        classNames: {
          toast: 'font-sans text-sm shadow-popover',
          title: 'text-sm font-medium',
          description: 'text-xs',
          actionButton: 'font-medium',
          cancelButton: 'font-medium',
        },
      }}
      {...props}
    />
  )
}
