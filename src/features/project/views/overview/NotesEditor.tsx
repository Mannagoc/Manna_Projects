/**
 * NotesEditor — Tiptap rich-text editor for the project notes (OverviewView,
 * editors only). Small formatting toolbar (bold, italic, heading, lists),
 * Save / Cancel, Ctrl/⌘+Enter saves, Esc cancels. The HTML it emits is
 * sanitised again by the renderer (`lib/html`).
 *
 * Props: `initial` (HTML or null), `onSave(html)`, `onCancel()`, `saving?`.
 */
import Placeholder from '@tiptap/extension-placeholder'
import { EditorContent, useEditor, useEditorState } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import { Bold, Heading2, Italic, List, ListOrdered } from 'lucide-react'
import type { ReactNode } from 'react'
import { cn } from '@/lib/cn'
import { Button, IconButton } from '@/components/ui'

export interface NotesEditorProps {
  initial: string | null
  onSave: (html: string) => void
  onCancel: () => void
  saving?: boolean
}

export function NotesEditor({ initial, onSave, onCancel, saving }: NotesEditorProps) {
  const editor = useEditor({
    extensions: [
      StarterKit.configure({ heading: { levels: [2, 3] }, link: { openOnClick: false } }),
      Placeholder.configure({ placeholder: 'Write project notes — scope, decisions, links…' }),
    ],
    content: initial ?? '',
    autofocus: 'end',
    editorProps: {
      attributes: { class: 'rich-text min-h-[140px] px-3 py-2 text-sm text-text outline-none', 'data-testid': 'notes-editor-content' },
      handleKeyDown: (_view, event) => {
        if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
          event.preventDefault()
          save()
          return true
        }
        if (event.key === 'Escape') {
          event.preventDefault()
          onCancel()
          return true
        }
        return false
      },
    },
  })
  const active = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      bold: e?.isActive('bold') ?? false,
      italic: e?.isActive('italic') ?? false,
      heading: e?.isActive('heading', { level: 2 }) ?? false,
      bullet: e?.isActive('bulletList') ?? false,
      ordered: e?.isActive('orderedList') ?? false,
      empty: e?.isEmpty ?? true,
    }),
  })

  function save() {
    if (!editor) return
    onSave(editor.isEmpty ? '' : editor.getHTML())
  }

  const tool = (label: string, icon: ReactNode, on: boolean, run: () => void) => (
    <IconButton label={label} icon={icon} size="xs" active={on} onMouseDown={(e) => e.preventDefault()} onClick={run} />
  )

  return (
    <div className={cn('rounded-control border border-border bg-bg focus-within:border-brand')} data-testid="notes-editor">
      <div className="flex items-center gap-0.5 border-b border-border px-1.5 py-1">
        {tool('Bold', <Bold />, active?.bold ?? false, () => editor?.chain().focus().toggleBold().run())}
        {tool('Italic', <Italic />, active?.italic ?? false, () => editor?.chain().focus().toggleItalic().run())}
        {tool('Heading', <Heading2 />, active?.heading ?? false, () => editor?.chain().focus().toggleHeading({ level: 2 }).run())}
        {tool('Bullet list', <List />, active?.bullet ?? false, () => editor?.chain().focus().toggleBulletList().run())}
        {tool('Numbered list', <ListOrdered />, active?.ordered ?? false, () => editor?.chain().focus().toggleOrderedList().run())}
      </div>
      <EditorContent editor={editor} />
      <div className="flex items-center justify-end gap-2 border-t border-border px-2 py-1.5">
        <span className="mr-auto text-xs text-text-3">Ctrl+Enter to save</span>
        <Button size="xs" variant="ghost" onClick={onCancel} disabled={saving}>
          Cancel
        </Button>
        <Button size="xs" variant="primary" onClick={save} loading={saving} data-testid="notes-save">
          Save notes
        </Button>
      </div>
    </div>
  )
}

export default NotesEditor
