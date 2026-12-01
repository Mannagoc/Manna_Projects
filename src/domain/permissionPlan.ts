/**
 * Permission plan — the desired role permissions for Manna Projects
 * (ARCHITECTURE §14 item 31) and a pure diff that turns the current Role
 * Permission Manager rows into the steps the Setup page applies through
 * `admin.applyPermissionPlan`.
 *
 * Rules mirrored from the adapter: `add` creates a row with read=1 and
 * export=1; `update` flips one flag at a time; HR rows are never touched.
 */
import type { PermRow, PermissionPlan, PermissionStep } from './types'

export const PLAN_DOCTYPES = ['Task', 'Project', 'Timesheet', 'ToDo', 'Version'] as const
export type PlanDoctype = (typeof PLAN_DOCTYPES)[number]

export type PermFlags = Partial<Omit<PermRow, 'doctype' | 'role' | 'permlevel' | 'custom'>>
export type PermFlag = keyof PermFlags

export interface DesiredPermission {
  doctype: PlanDoctype
  role: string
  permlevel: number
  flags: PermFlags
  why: string
}

export const DESIRED_PERMISSIONS: readonly DesiredPermission[] = [
  {
    doctype: 'Task',
    role: 'Projects Manager',
    permlevel: 0,
    flags: { read: true, write: true, create: true, delete: true, report: true, export: true, share: true, print: true, email: true },
    why: 'Project managers edit every task',
  },
  { doctype: 'Task', role: 'Projects User', permlevel: 0, flags: { write: false, create: false, delete: false }, why: 'Members only read tasks' },
  { doctype: 'Project', role: 'Projects User', permlevel: 0, flags: { write: false, create: false, delete: false }, why: 'Members only read projects' },
  { doctype: 'Timesheet', role: 'Projects User', permlevel: 0, flags: { read: true, write: true, create: true, if_owner: true }, why: 'Members log their own time only' },
  { doctype: 'ToDo', role: 'Projects Manager', permlevel: 0, flags: { read: true }, why: 'Managers can list assignments' },
  { doctype: 'Version', role: 'Projects Manager', permlevel: 0, flags: { read: true }, why: 'Managers can read change history' },
]

/**
 * Flags a freshly `add`ed row is assumed to carry. permission_manager.add
 * sets read=1 (and export=1 on the live server); only `read` is relied on so
 * every other desired flag is granted explicitly — a no-op when already set.
 */
const AFTER_ADD: PermFlags = { read: true }

const FLAG_LABEL: Record<PermFlag, string> = {
  read: 'read',
  write: 'write',
  create: 'create',
  delete: 'delete',
  submit: 'submit',
  cancel: 'cancel',
  amend: 'amend',
  report: 'report',
  export: 'export',
  import: 'import',
  share: 'share',
  print: 'print',
  email: 'email',
  if_owner: 'only own documents',
}

function flagList(changes: PermFlags, value: boolean): string {
  return (Object.entries(changes) as Array<[PermFlag, boolean | undefined]>)
    .filter(([, v]) => v === value)
    .map(([k]) => FLAG_LABEL[k])
    .join(', ')
}

export function describeStep(step: Pick<PermissionStep, 'doctype' | 'role' | 'action' | 'changes'>): string {
  const grants = flagList(step.changes, true)
  const revokes = flagList(step.changes, false)
  const parts: string[] = []
  if (step.action === 'add') parts.push(grants ? `add a row with ${grants}` : 'add a read-only row')
  else if (grants) parts.push(`grant ${grants}`)
  if (revokes) parts.push(`remove ${revokes}`)
  if (step.action === 'remove') parts.push('remove the row')
  return `${step.doctype} · ${step.role}: ${parts.join('; ')}`
}

/**
 * Diff the current rows against the desired state. Doctypes missing from
 * `current` (not loaded yet) are skipped; satisfied rules produce no step.
 */
export function buildPermissionPlan(current: Partial<Record<PlanDoctype, PermRow[] | undefined>>): PermissionPlan {
  const steps: PermissionStep[] = []
  for (const d of DESIRED_PERMISSIONS) {
    const rows = current[d.doctype]
    if (!rows) continue
    const row = rows.find((r) => r.role === d.role && r.permlevel === d.permlevel)
    const changes: PermFlags = {}
    for (const [flag, want] of Object.entries(d.flags) as Array<[PermFlag, boolean]>) {
      const have = row ? row[flag] === true : AFTER_ADD[flag] === true
      if (have !== want) changes[flag] = want
    }
    if (row && Object.keys(changes).length === 0) continue
    const action = row ? 'update' : 'add'
    const step: PermissionStep = {
      id: `${d.doctype}:${d.role}:${d.permlevel}:${action}`,
      doctype: d.doctype,
      role: d.role,
      permlevel: d.permlevel,
      action,
      changes,
      description: '',
    }
    step.description = `${describeStep(step)} — ${d.why}`
    steps.push(step)
  }
  return { steps }
}

/** Rows installed by Frappe HR that the plan shows but never changes. */
export function isHrRow(row: Pick<PermRow, 'role'>): boolean {
  return row.role === 'HR User' || row.role === 'HR Manager'
}

/** The flags a row grants, for display ("read, write, create"). */
export function grantedFlags(row: PermRow): string {
  const flags = (Object.keys(FLAG_LABEL) as PermFlag[]).filter((k) => row[k] === true && k !== 'if_owner')
  const label = flags.map((k) => FLAG_LABEL[k]).join(', ') || 'nothing'
  return row.if_owner ? `${label} (own documents only)` : label
}
