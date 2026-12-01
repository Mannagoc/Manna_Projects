/**
 * NewProjectDialog — name, space (Project Type, create new allowed), company
 * (defaults to "Manna Group Headquarters"), dates, members, priority.
 * Opens from the ui store (`modals.newProject`; payload `{ project_type? }`).
 * Props: none. Editors only.
 */
import { useEffect, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import type { NewProject, ProjectPriority } from '@/domain/types'
import { GENERAL_SPACE } from '@/domain/constants'
import { Button, Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, Input, Label, Select } from '@/components/ui'
import { AssigneePicker, CompanyPicker, DEFAULT_COMPANY, DatePicker } from '@/components/pickers'
import { useCreateProject } from '@/queries/mutations'
import { useSpaces } from '@/queries/useProjects'
import { useCanEdit, useCurrentUserId } from '@/store/session'
import { useModalOpen, useModalPayload, useUi } from '@/store/ui'

const NEW_SPACE = '__new'
const NONE = '__none'

export function NewProjectDialog() {
  const open = useModalOpen('newProject')
  const payload = useModalPayload<{ project_type?: string | null }>('newProject')
  const closeModal = useUi((s) => s.closeModal)
  const canEdit = useCanEdit()
  const me = useCurrentUserId()
  const navigate = useNavigate()
  const { data: spaces } = useSpaces()
  const create = useCreateProject()

  const [name, setName] = useState('')
  const [space, setSpace] = useState<string>(NONE)
  const [newSpace, setNewSpace] = useState('')
  const [company, setCompany] = useState<string>(DEFAULT_COMPANY)
  const [start, setStart] = useState<string | null>(null)
  const [end, setEnd] = useState<string | null>(null)
  const [members, setMembers] = useState<string[]>([])
  const [priority, setPriority] = useState<ProjectPriority>('Medium')

  useEffect(() => {
    if (!open) return
    setName('')
    setSpace(payload?.project_type ?? NONE)
    setNewSpace('')
    setCompany(DEFAULT_COMPANY)
    setStart(null)
    setEnd(null)
    setMembers(me ? [me] : [])
    setPriority('Medium')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  if (!canEdit) return null
  const close = () => closeModal('newProject')

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const project_name = name.trim()
    if (!project_name) return
    const project_type = space === NEW_SPACE ? newSpace.trim() || null : space === NONE ? null : space
    const input: NewProject = {
      project_name,
      project_type,
      company,
      expected_start_date: start,
      expected_end_date: end,
      users: members,
      priority,
      status: 'Open',
      is_active: 'Yes',
      percent_complete_method: 'Task Completion',
    }
    create.mutate(input, {
      onSuccess: (project) => {
        toast.success(`Project “${project.project_name}” created`)
        close()
        navigate(`/project/${encodeURIComponent(project.name)}`)
      },
    })
  }

  const spaceOptions = [
    { value: NONE, label: `${GENERAL_SPACE} (no space)` },
    ...(spaces ?? []).map((s) => ({ value: s.name, label: s.name })),
    { value: NEW_SPACE, label: 'New space…' },
  ]

  return (
    <Dialog open={open} onOpenChange={(next) => (!next ? close() : undefined)}>
      <DialogContent size="md" data-testid="new-project-dialog">
        <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col">
          <DialogHeader>
            <DialogTitle>New project</DialogTitle>
            <DialogDescription>A project is an ERPNext Project; its space is the Project Type.</DialogDescription>
          </DialogHeader>
          <DialogBody className="flex flex-col gap-4">
            <Input autoFocus size="md" label="Project name" required placeholder="e.g. Autoclave Rebuild" value={name} onChange={(e) => setName(e.target.value)} data-testid="new-project-name" />
            <div className="grid grid-cols-2 gap-4">
              <div className="flex flex-col gap-1">
                <Label>Space</Label>
                <Select size="md" value={space} onValueChange={setSpace} options={spaceOptions} aria-label="Space" />
                {space === NEW_SPACE && <Input size="sm" placeholder="New space name" value={newSpace} onChange={(e) => setNewSpace(e.target.value)} aria-label="New space name" className="mt-1" />}
              </div>
              <div className="flex flex-col gap-1">
                <Label>Company</Label>
                <CompanyPicker value={company} onChange={setCompany} size="md" />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="flex flex-col gap-1">
                <Label>Expected start</Label>
                <DatePicker value={start} onChange={setStart} withTime={false} label="Expected start" placeholder="No start date" size="md" className="w-full justify-start border border-border bg-bg" />
              </div>
              <div className="flex flex-col gap-1">
                <Label>Expected end</Label>
                <DatePicker value={end} onChange={setEnd} withTime={false} label="Expected end" placeholder="No end date" size="md" className="w-full justify-start border border-border bg-bg" />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="flex flex-col gap-1">
                <Label>Members</Label>
                <AssigneePicker value={members} onChange={setMembers} showNames max={4} placeholder="Add members" size="md" className="w-full justify-start border border-border bg-bg" />
              </div>
              <div className="flex flex-col gap-1">
                <Label>Priority</Label>
                <Select
                  size="md"
                  value={priority}
                  onValueChange={(v) => setPriority(v as ProjectPriority)}
                  options={[
                    { value: 'Low', label: 'Low' },
                    { value: 'Medium', label: 'Medium' },
                    { value: 'High', label: 'High' },
                  ]}
                  aria-label="Priority"
                />
              </div>
            </div>
          </DialogBody>
          <DialogFooter>
            <Button variant="secondary" onClick={close}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={create.isPending} disabled={!name.trim()} data-testid="new-project-submit">
              Create project
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export default NewProjectDialog
