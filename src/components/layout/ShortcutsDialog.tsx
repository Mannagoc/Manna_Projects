/**
 * ShortcutsDialog ("?") — lists `KEYBOARD_SHORTCUTS` grouped by scope.
 * Open state: ui store `modals.shortcuts`. Props: none.
 */
import { KEYBOARD_SHORTCUTS } from '@/domain/constants'
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogHeader, DialogTitle, Shortcut } from '@/components/ui'
import { useCanEdit } from '@/store/session'
import { useModalOpen, useUi } from '@/store/ui'

const GROUPS: Array<{ scope: (typeof KEYBOARD_SHORTCUTS)[number]['scope']; label: string }> = [
  { scope: 'global', label: 'Global' },
  { scope: 'navigation', label: 'Go to' },
  { scope: 'list', label: 'Lists' },
  { scope: 'modal', label: 'Task modal' },
]

export function ShortcutList({ className }: { className?: string }) {
  const canEdit = useCanEdit()
  return (
    <div className={className}>
      {GROUPS.map((g) => {
        const items = KEYBOARD_SHORTCUTS.filter((s) => s.scope === g.scope && (canEdit || !s.pmOnly))
        if (items.length === 0) return null
        return (
          <section key={g.scope} className="mb-4 last:mb-0">
            <h3 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-text-3">{g.label}</h3>
            <ul className="divide-y divide-border rounded-card border border-border">
              {items.map((s) => (
                <li key={s.keys} className="flex h-8 items-center justify-between px-3 text-sm">
                  <span className="text-text">{s.label}</span>
                  {/^[a-z]+ \/ [a-z]+$/.test(s.keys) ? <span className="text-xs text-text-3">{s.keys}</span> : <Shortcut keys={s.keys} />}
                </li>
              ))}
            </ul>
          </section>
        )
      })}
    </div>
  )
}

export function ShortcutsDialog() {
  const open = useModalOpen('shortcuts')
  const closeModal = useUi((s) => s.closeModal)
  const openModal = useUi((s) => s.openModal)
  return (
    <Dialog open={open} onOpenChange={(next) => (next ? openModal('shortcuts') : closeModal('shortcuts'))}>
      <DialogContent size="sm">
        <DialogHeader>
          <DialogTitle>Keyboard shortcuts</DialogTitle>
          <DialogDescription>Press ? anywhere to open this list.</DialogDescription>
        </DialogHeader>
        <DialogBody>
          <ShortcutList />
        </DialogBody>
      </DialogContent>
    </Dialog>
  )
}

export default ShortcutsDialog
