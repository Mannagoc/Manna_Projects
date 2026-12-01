/**
 * Deterministic demo workspace for Manna Rubber (ARCHITECTURE §10).
 * All dates are generated relative to `today` so the demo never goes stale.
 * No randomness: the same `today` always produces the same database.
 */
import type { Task, TaskPriority, TaskStatus } from '@/domain/types'
import { addDays, dateOnly, diffDays, isWeekend, toDatetime } from '@/domain/dates'
import { completionComment, dueMovedComment, meetingNoteComment, mentionHtml } from '@/domain/comments'
import { joinNames } from '@/domain/format'
import { type EventRow, type MockDb, type MockUser, type ProjectRow, emptyDb, nextName } from './db'

export const DEMO_COMPANY = 'Manna Group Headquarters'

// ---------------------------------------------------------------------------
// People
// ---------------------------------------------------------------------------

type UserKey = 'melvin' | 'eldhose' | 'arun' | 'priya' | 'rahul' | 'sneha' | 'vijay' | 'anitha' | 'deepak'

const USERS: Record<UserKey, MockUser> = {
  melvin: {
    name: 'melvinmathew@mannarubber.com',
    full_name: 'Melvin Mathew',
    user_image: null,
    enabled: true,
    roles: ['Projects Manager', 'Projects User', 'Employee'],
    employee: null,
    title: 'Projects Manager',
  },
  eldhose: {
    name: 'mail@mannarubber.com',
    full_name: 'Eldhose Alias',
    user_image: null,
    enabled: true,
    roles: ['System Manager', 'Projects Manager', 'Projects User', 'Employee'],
    employee: 'HR-EMP-00002',
    title: 'System Manager',
  },
  arun: {
    name: 'arun.krishnan@mannarubber.com',
    full_name: 'Arun Krishnan',
    user_image: null,
    enabled: true,
    roles: ['Projects User', 'Employee'],
    employee: 'HR-EMP-00017',
    title: 'Maintenance Engineer',
  },
  priya: {
    name: 'priya.nair@mannarubber.com',
    full_name: 'Priya Nair',
    user_image: null,
    enabled: true,
    roles: ['Projects User', 'Employee'],
    employee: 'HR-EMP-00023',
    title: 'Production Supervisor',
  },
  rahul: {
    name: 'rahul.menon@mannarubber.com',
    full_name: 'Rahul Menon',
    user_image: null,
    enabled: true,
    roles: ['Projects User', 'Employee'],
    employee: 'HR-EMP-00031',
    title: 'Export Executive',
  },
  sneha: {
    name: 'sneha.pillai@mannarubber.com',
    full_name: 'Sneha Pillai',
    user_image: null,
    enabled: true,
    roles: ['Projects User', 'Employee'],
    employee: 'HR-EMP-00042',
    title: 'Quality Analyst',
  },
  vijay: {
    name: 'vijay.kumar@mannarubber.com',
    full_name: 'Vijay Kumar',
    user_image: null,
    enabled: true,
    roles: ['Projects User', 'Employee'],
    employee: 'HR-EMP-00055',
    title: 'Electrical Engineer',
  },
  anitha: {
    name: 'anitha.thomas@mannarubber.com',
    full_name: 'Anitha Thomas',
    user_image: null,
    enabled: true,
    roles: ['Projects User', 'Employee'],
    employee: null,
    title: 'Sales Coordinator',
  },
  deepak: {
    name: 'deepak.varghese@mannarubber.com',
    full_name: 'Deepak Varghese',
    user_image: null,
    enabled: true,
    roles: ['Projects User', 'Employee'],
    employee: 'HR-EMP-00061',
    title: 'IT Support',
  },
}

export const DEMO_USERS: readonly MockUser[] = Object.values(USERS)
export const DEMO_PM_EMAIL = USERS.melvin.name
export const DEMO_ADMIN_EMAIL = USERS.eldhose.name

const uid = (k: UserKey) => USERS[k].name
const named = (k: UserKey) => ({ name: USERS[k].name, full_name: USERS[k].full_name })

// ---------------------------------------------------------------------------
// Spec DSL
// ---------------------------------------------------------------------------

interface MoveSpec {
  /** Day offset when the move happened. */
  at: number
  from: number
  to: number
  reason?: string
  by?: UserKey
}

interface CommentSpec {
  at: number
  by: UserKey
  html: string
}

interface NoteSpec {
  at: number
  by?: UserKey
  note: string
}

interface TaskSpec {
  subject: string
  status?: TaskStatus
  priority?: TaskPriority
  assignees?: UserKey[]
  /** Who assigned (default melvin). */
  assignedBy?: UserKey
  start?: number
  due?: number
  dueTime?: string
  est?: number
  progress?: number
  tags?: string[]
  milestone?: boolean
  description?: string
  created?: number
  completed?: number
  moves?: MoveSpec[]
  comments?: CommentSpec[]
  notes?: NoteSpec[]
  /** [user, dayOffset, hours, note?] */
  logs?: Array<[UserKey, number, number, string?]>
  children?: TaskSpec[]
  /** Subjects (same project) this task depends on. */
  dependsOn?: string[]
  type?: string
  reviewDate?: number
}

interface ProjectSpec {
  project_name: string
  space: string
  status: 'Open' | 'On hold' | 'Completed' | 'Cancelled'
  start: number
  end: number
  priority: 'Low' | 'Medium' | 'High'
  members: UserKey[]
  notes: string
  created: number
  tasks: TaskSpec[]
}

// ---------------------------------------------------------------------------
// Data
// ---------------------------------------------------------------------------

const SPACES: Array<{ name: string; description: string }> = [
  { name: 'Engineering', description: 'Plant engineering, new lines and upgrades' },
  { name: 'Operations', description: 'Production, maintenance and factory services' },
  { name: 'Sales & Export', description: 'Customer orders, shipments and export compliance' },
  { name: 'IT', description: 'ERPNext, infrastructure and automation' },
]

const PROJECTS: ProjectSpec[] = [
  {
    project_name: 'Crumb Rubber Grinder Line',
    space: 'Engineering',
    status: 'Open',
    start: -45,
    end: 30,
    priority: 'High',
    members: ['melvin', 'arun', 'vijay', 'priya', 'sneha'],
    created: -47,
    notes:
      '<h3>Scope</h3><p>Install a 45 kW crumb rubber grinder line (rotor, drive, dust extraction, hopper guard) and hand over to production with SOPs.</p><ul><li>Budget: ₹18.5 L</li><li>Target: 200 kg/h at mesh 30/40</li></ul>',
    tasks: [
      {
        subject: 'Design review of grinder rotor assembly',
        status: 'Completed',
        priority: 'High',
        assignees: ['arun'],
        start: -45,
        due: -35,
        completed: -35,
        est: 16,
        tags: ['design'],
        logs: [
          ['arun', -40, 4, 'Reviewed rotor drawings'],
          ['arun', -38, 6, 'Bearing load calculations'],
          ['arun', -36, 5, 'Final review with vendor'],
        ],
      },
      {
        subject: 'Procure bearings and shaft (SKF 22220)',
        status: 'Completed',
        assignees: ['priya'],
        start: -40,
        due: -25,
        completed: -26,
        est: 4,
        tags: ['procurement'],
        moves: [{ at: -33, from: -30, to: -25, reason: 'Supplier lead time is 10 days, not 5' }],
        logs: [['priya', -34, 2, 'Quotation comparison']],
      },
      {
        subject: 'Fabricate grinder frame',
        status: 'Completed',
        priority: 'High',
        assignees: ['vijay', 'arun'],
        start: -30,
        due: -14,
        completed: -12,
        est: 40,
        tags: ['mechanical'],
        moves: [{ at: -20, from: -18, to: -14, reason: 'Welding shop overloaded with the autoclave job' }],
        comments: [
          { at: -21, by: 'vijay', html: `<p>${mentionHtml(named('melvin'))} the welding shop can only start on Monday — can we push the frame by 4 days?</p>` },
        ],
        notes: [{ at: -16, note: 'Frame 70% welded. Paint booth booked for Thursday.' }],
        children: [
          { subject: 'Cut and prep structural sections', status: 'Completed', assignees: ['vijay'], start: -30, due: -24, completed: -24, est: 12 },
          {
            subject: 'Weld main frame',
            status: 'Completed',
            assignees: ['vijay'],
            start: -23,
            due: -14,
            completed: -13,
            est: 20,
            moves: [{ at: -20, from: -18, to: -14, reason: 'Welding shop overloaded with the autoclave job' }],
            logs: [
              ['vijay', -19, 8],
              ['vijay', -18, 7],
              ['vijay', -15, 6],
            ],
          },
          { subject: 'Paint and inspect frame', status: 'Completed', assignees: ['arun'], start: -14, due: -14, completed: -12, est: 6, logs: [['arun', -13, 5, 'Primer + top coat']] },
        ],
      },
      {
        subject: 'Install rotor and drive motor (45 kW)',
        status: 'Working',
        priority: 'Urgent',
        assignees: ['vijay'],
        start: -10,
        due: 2,
        progress: 60,
        est: 24,
        tags: ['electrical', 'mechanical'],
        dependsOn: ['Fabricate grinder frame'],
        logs: [
          ['vijay', -5, 6, 'Motor base'],
          ['vijay', -3, 7, 'Coupling alignment'],
          ['vijay', -1, 4, 'VFD panel wiring'],
        ],
        notes: [{ at: -1, note: 'Alignment done, VFD wiring in progress. On track for due date.' }],
        children: [
          { subject: 'Mount motor base and align couplings', status: 'Completed', assignees: ['vijay'], start: -10, due: -4, completed: -3, est: 8 },
          { subject: 'Wire VFD panel and safety interlocks', status: 'Working', assignees: ['vijay'], start: -4, due: 2, progress: 40, est: 10, tags: ['electrical'] },
          { subject: 'Vibration test at 1500 rpm', assignees: ['arun', 'vijay'], start: 3, due: 5, est: 4, tags: ['quality'] },
        ],
      },
      {
        subject: 'Dust extraction hood & ducting',
        status: 'Overdue',
        priority: 'High',
        assignees: ['arun'],
        start: -12,
        due: -3,
        progress: 30,
        est: 16,
        tags: ['mechanical'],
        moves: [{ at: -8, from: -6, to: -3, reason: 'Waiting for duct flanges from vendor' }],
        comments: [
          { at: -1, by: 'arun', html: `<p>${mentionHtml(named('melvin'))} flanges arrived today, ducting will be finished by Thursday.</p>` },
        ],
        notes: [{ at: -2, note: 'Still waiting for flanges. Escalated to purchase.' }],
      },
      {
        subject: 'Commissioning trial run with 200 kg batch',
        priority: 'High',
        assignees: ['arun', 'priya', 'sneha'],
        start: 6,
        due: 12,
        est: 8,
        milestone: true,
        dependsOn: ['Install rotor and drive motor (45 kW)', 'Dust extraction hood & ducting'],
      },
      { subject: 'Operator SOP and training', assignees: ['priya'], start: 10, due: 20, est: 12, tags: ['documentation'] },
      {
        subject: 'Quality spec for crumb size distribution (mesh 30/40)',
        status: 'Pending Review',
        assignees: ['sneha'],
        start: -7,
        due: 1,
        progress: 90,
        est: 6,
        reviewDate: 2,
        tags: ['quality'],
        logs: [['sneha', -4, 3, 'Sieve analysis draft']],
      },
      { subject: 'Safety guard fabrication for feed hopper', priority: 'Urgent', assignees: ['vijay'], start: -2, due: 0, dueTime: '17:00', est: 6, tags: ['safety'] },
      { subject: 'Spare parts list and reorder levels', priority: 'Low', assignees: ['priya'], due: 25, est: 3, tags: ['procurement'] },
      { subject: 'Noise level measurement & report', priority: 'Low', assignees: ['sneha'], est: 2, tags: ['quality'] },
      { subject: 'Hand over to production', priority: 'High', assignees: ['melvin'], assignedBy: 'eldhose', due: 30, est: 2, milestone: true },
      { subject: 'Evaluate second-hand 37 kW motor option', status: 'Cancelled', priority: 'Low', assignees: ['vijay'], start: -20, due: -15, est: 2, created: -22 },
    ],
  },
  {
    project_name: 'Autoclave Rebuild',
    space: 'Operations',
    status: 'Open',
    start: -60,
    end: -5,
    priority: 'High',
    members: ['melvin', 'arun', 'vijay', 'priya', 'sneha'],
    created: -62,
    notes:
      '<h3>Autoclave #2 rebuild</h3><p>Shell inspection, new door gasket, valves, PLC rewiring and hydrostatic test before returning to production.</p><p><strong>Status:</strong> behind schedule — PLC delivery slipped two weeks.</p>',
    tasks: [
      {
        subject: 'Strip old insulation and inspect shell',
        status: 'Completed',
        priority: 'High',
        assignees: ['arun'],
        start: -60,
        due: -52,
        completed: -50,
        est: 20,
        logs: [
          ['arun', -58, 8],
          ['arun', -56, 8],
          ['arun', -52, 6, 'Inspection report'],
        ],
        comments: [{ at: -51, by: 'arun', html: '<p>Found pitting near the drain nozzle — thickness test needed before we proceed.</p>' }],
      },
      { subject: 'Ultrasonic thickness test of shell', status: 'Completed', assignees: ['sneha'], start: -50, due: -48, completed: -48, est: 6, tags: ['quality', 'safety'] },
      {
        subject: 'Order replacement door gasket (EPDM, 1800 mm)',
        status: 'Completed',
        priority: 'High',
        assignees: ['priya'],
        start: -55,
        due: -32,
        completed: -30,
        est: 3,
        tags: ['procurement'],
        moves: [
          { at: -46, from: -45, to: -38, reason: 'Import clearance delayed at Cochin port' },
          { at: -39, from: -38, to: -32, reason: 'Supplier shipped the wrong size; replacement in transit' },
        ],
        comments: [{ at: -39, by: 'priya', html: `<p>${mentionHtml(named('melvin'))} the gasket that arrived is 1600 mm. Supplier is re-shipping, ETA 6 days.</p>` }],
      },
      { subject: 'Replace steam inlet valves', status: 'Completed', assignees: ['vijay'], start: -40, due: -35, completed: -36, est: 10, logs: [['vijay', -37, 6], ['vijay', -36, 4]] },
      {
        subject: 'Rewire control panel + new PLC',
        status: 'Overdue',
        priority: 'Urgent',
        assignees: ['vijay'],
        start: -28,
        due: -7,
        progress: 70,
        est: 40,
        tags: ['electrical'],
        moves: [{ at: -14, from: -14, to: -7, reason: 'PLC delivered a week late' }],
        comments: [{ at: -2, by: 'vijay', html: `<p>${mentionHtml(named('melvin'))} sequence programming done; loop test blocked until Arun finishes the sensor wiring.</p>` }],
        notes: [
          { at: -6, note: 'PLC installed. Programming started.' },
          { at: -2, note: 'Loop test pending sensors. New ETA 3 days.' },
        ],
        logs: [
          ['vijay', -12, 8],
          ['vijay', -11, 8],
          ['vijay', -6, 7],
          ['vijay', -4, 6],
          ['vijay', -2, 5],
        ],
        children: [
          { subject: 'Install PLC and I/O modules', status: 'Completed', assignees: ['vijay'], start: -14, due: -12, completed: -10, est: 12 },
          { subject: 'Program temperature/pressure sequence', status: 'Working', assignees: ['vijay'], start: -10, due: -7, progress: 60, est: 20 },
          { subject: 'Loop test all sensors', status: 'Overdue', assignees: ['vijay', 'arun'], start: -6, due: -4, est: 8 },
        ],
      },
      {
        subject: 'Hydrostatic pressure test (1.5× design)',
        priority: 'Urgent',
        assignees: ['arun', 'sneha'],
        start: 1,
        due: 3,
        est: 8,
        milestone: true,
        tags: ['safety'],
        dependsOn: ['Rewire control panel + new PLC'],
      },
      { subject: 'Install new door gasket and alignment', status: 'Completed', assignees: ['arun'], start: -29, due: -28, completed: -27, est: 8 },
      { subject: 'Insulation & cladding', status: 'Working', assignees: ['arun'], start: -9, due: 1, progress: 50, est: 24, logs: [['arun', -8, 8], ['arun', -7, 6], ['arun', -1, 4]] },
      {
        subject: 'Safety valve recertification',
        status: 'Overdue',
        assignees: ['priya'],
        start: -20,
        due: -10,
        est: 2,
        tags: ['safety'],
        comments: [{ at: -5, by: 'priya', html: '<p>Waiting for the test certificate from the vendor. Followed up twice.</p>' }],
      },
      { subject: 'Restart production trial', priority: 'High', assignees: ['priya', 'arun'], start: 4, due: 6, est: 6, dependsOn: ['Hydrostatic pressure test (1.5× design)'] },
      { subject: 'Update maintenance records in CMMS', priority: 'Low', assignees: ['deepak'], due: 8, est: 2, tags: ['documentation'] },
    ],
  },
  {
    project_name: 'ERPNext Rollout — Phase 2',
    space: 'IT',
    status: 'Open',
    start: -30,
    end: 45,
    priority: 'Medium',
    members: ['melvin', 'eldhose', 'deepak', 'anitha', 'rahul'],
    created: -32,
    notes: '<h3>Phase 2 — Sales & Export</h3><p>Sales order to delivery workflow, customer and item master cleanup, print formats and go-live for the Sales & Export team.</p>',
    tasks: [
      { subject: 'Requirements workshop with Sales team', status: 'Completed', assignees: ['eldhose', 'anitha'], start: -28, due: -25, completed: -25, est: 6, tags: ['workshop'] },
      {
        subject: 'Configure Sales Order → Delivery Note workflow',
        status: 'Completed',
        assignees: ['eldhose'],
        start: -24,
        due: -15,
        completed: -15,
        est: 12,
        moves: [{ at: -20, from: -18, to: -15, reason: 'Workshop follow-ups changed the approval flow' }],
        logs: [['eldhose', -22, 4], ['eldhose', -17, 5], ['eldhose', -16, 3]],
      },
      {
        subject: 'Customer master data cleanup (1,240 records)',
        status: 'Working',
        assignees: ['anitha'],
        start: -14,
        due: 3,
        progress: 65,
        est: 30,
        tags: ['data'],
        logs: [['anitha', -10, 6], ['anitha', -9, 6], ['anitha', -3, 5], ['anitha', -1, 4]],
        notes: [{ at: -1, note: '65% done. GSTIN fixes need help from accounts.' }],
        children: [
          { subject: 'Export and de-duplicate customers', status: 'Completed', assignees: ['anitha'], start: -14, due: -8, completed: -8, est: 10 },
          { subject: 'Fix GSTIN and address formats', status: 'Working', assignees: ['anitha'], start: -7, due: 1, progress: 50, est: 12 },
          { subject: 'Import into ERPNext and verify', assignees: ['anitha', 'deepak'], start: 2, due: 3, est: 8 },
        ],
      },
      { subject: 'Item master: export grades and HS codes', status: 'Working', assignees: ['rahul'], start: -6, due: 5, progress: 40, est: 16, tags: ['data'], logs: [['rahul', -4, 3], ['rahul', -2, 4]] },
      { subject: 'Set up print formats (invoice, packing list, CoA)', assignees: ['deepak'], start: 1, due: 10, est: 12 },
      {
        subject: 'User training: Sales & Export team',
        assignees: ['eldhose'],
        start: 15,
        due: 18,
        est: 8,
        tags: ['training'],
        dependsOn: ['Item master: export grades and HS codes', 'Set up print formats (invoice, packing list, CoA)'],
      },
      { subject: 'Role & permission matrix', status: 'Pending Review', assignees: ['deepak'], start: -5, due: 2, progress: 90, est: 6, reviewDate: 1 },
      { subject: 'Email alerts for overdue invoices', priority: 'Low', assignees: ['deepak'], due: 14, est: 4 },
      { subject: 'Go-live checklist and cutover plan', priority: 'High', assignees: ['eldhose', 'melvin'], assignedBy: 'eldhose', start: 25, due: 30, est: 6, milestone: true },
      { subject: 'Hypercare week', assignees: ['eldhose', 'deepak'], start: 31, due: 37, est: 20, dependsOn: ['Go-live checklist and cutover plan'] },
      { subject: 'Dashboard for export order status', assignees: ['deepak'], est: 10, tags: ['reporting'] },
      { subject: 'Decommission old Excel trackers', priority: 'Low', assignees: ['anitha'], due: 45, est: 2 },
      {
        subject: 'Fix: stock ledger mismatch on batch items',
        status: 'Overdue',
        priority: 'Urgent',
        assignees: ['deepak'],
        start: -5,
        due: -2,
        progress: 20,
        est: 6,
        tags: ['bug'],
        comments: [
          { at: -3, by: 'anitha', html: `<p>${mentionHtml(named('deepak'))} ${mentionHtml(named('melvin'))} dispatch cannot submit delivery notes for batch items until this is fixed.</p>` },
          { at: -1, by: 'deepak', html: '<p>Root cause found: negative stock allowed on the batch warehouse. Patch ready for testing.</p>' },
        ],
      },
      { subject: 'Migrate legacy POS data', status: 'Cancelled', priority: 'Low', assignees: ['deepak'], start: -20, due: -10, est: 8, created: -25 },
    ],
  },
  {
    project_name: 'Export Order TR-2026-118',
    space: 'Sales & Export',
    status: 'Open',
    start: -20,
    end: 14,
    priority: 'High',
    members: ['melvin', 'rahul', 'anitha', 'sneha', 'priya'],
    created: -21,
    notes: '<h3>18 t SMR-20 compound — Istanbul</h3><p>FOB Cochin, 40ft HC, documents against 30% advance + 70% on B/L copy.</p>',
    tasks: [
      { subject: 'Confirm order & proforma invoice (Istanbul client)', status: 'Completed', assignees: ['rahul'], start: -20, due: -18, completed: -18, est: 2 },
      { subject: 'Production scheduling for 18 t SMR-20 compound', status: 'Completed', assignees: ['priya'], start: -17, due: -14, completed: -13, est: 4 },
      { subject: 'Quality certificates (CoA) per batch', status: 'Working', assignees: ['sneha'], start: -4, due: 2, progress: 70, est: 8, tags: ['quality'], logs: [['sneha', -2, 3], ['sneha', -1, 2]] },
      { subject: 'Pre-shipment inspection by SGS', priority: 'High', assignees: ['sneha', 'rahul'], start: 3, due: 4, est: 4, dependsOn: ['Quality certificates (CoA) per batch'] },
      {
        subject: 'Book container (40ft HC) with Maersk',
        status: 'Completed',
        assignees: ['anitha'],
        start: -8,
        due: -2,
        completed: -2,
        est: 2,
        moves: [{ at: -7, from: -5, to: -2, reason: 'Vessel schedule changed' }],
      },
      {
        subject: 'Export documentation (shipping bill, CoO, packing list)',
        status: 'Working',
        assignees: ['anitha'],
        start: -3,
        due: 5,
        progress: 30,
        est: 12,
        tags: ['documentation'],
        children: [
          { subject: 'Shipping bill filing on ICEGATE', assignees: ['anitha'], start: 1, due: 3, est: 3 },
          { subject: 'Certificate of Origin from Chamber', assignees: ['anitha'], start: 2, due: 4, est: 2 },
          { subject: 'Packing list & commercial invoice', status: 'Working', assignees: ['anitha'], start: -3, due: 2, progress: 60, est: 4 },
        ],
      },
      { subject: 'Stuffing and container seal', assignees: ['priya'], start: 7, due: 7, est: 4, milestone: true, dependsOn: ['Pre-shipment inspection by SGS'] },
      {
        subject: 'Payment follow-up: 30% advance',
        status: 'Overdue',
        priority: 'High',
        assignees: ['rahul'],
        start: -6,
        due: -1,
        est: 1,
        comments: [{ at: -1, by: 'rahul', html: `<p>${mentionHtml(named('melvin'))} client promised the SWIFT copy by Monday. Holding the container booking until then.</p>` }],
      },
      { subject: 'Insurance cover note', priority: 'Low', assignees: ['anitha'], due: 6, est: 1 },
    ],
  },
  {
    project_name: 'Factory Maintenance Oct 2026',
    space: 'Operations',
    status: 'Open',
    start: -18,
    end: 12,
    priority: 'Medium',
    members: ['melvin', 'arun', 'vijay', 'deepak', 'priya', 'sneha'],
    created: -19,
    notes: '<p>Monthly preventive maintenance checklist. Safety items first.</p>',
    tasks: [
      { subject: 'Monthly boiler inspection', status: 'Completed', assignees: ['arun'], start: -16, due: -15, completed: -15, est: 4, tags: ['safety'], logs: [['arun', -15, 4]] },
      { subject: 'Compressor oil change (C1, C2)', status: 'Completed', assignees: ['vijay'], start: -13, due: -12, completed: -12, est: 3, logs: [['vijay', -12, 3]] },
      {
        subject: 'Mill roll regrinding (Mill 3)',
        status: 'Completed',
        assignees: ['arun'],
        start: -12,
        due: -6,
        completed: -5,
        est: 10,
        moves: [{ at: -11, from: -10, to: -6, reason: 'Grinding contractor unavailable until next week' }],
      },
      { subject: 'Replace conveyor belt B-7', status: 'Working', assignees: ['vijay'], start: -1, due: 1, progress: 50, est: 8, logs: [['vijay', -1, 4]] },
      { subject: 'Fire extinguisher audit', status: 'Overdue', assignees: ['priya'], start: -8, due: -4, est: 3, tags: ['safety'] },
      { subject: 'Calibrate weighing scales (lab + dispatch)', assignees: ['sneha'], start: 2, due: 3, est: 4, tags: ['quality'] },
      { subject: 'Server room AC service', priority: 'Low', assignees: ['deepak'], due: 5, est: 2 },
      { subject: 'UPS battery replacement', assignees: ['deepak', 'vijay'], start: 8, due: 9, est: 6 },
      { subject: 'Cooling tower cleaning', assignees: ['arun'], start: 9, due: 10, est: 8 },
      { subject: 'Lubrication round — all mixers', status: 'Completed', assignees: ['arun'], start: -2, due: -2, completed: -2, est: 3 },
      { subject: 'Generator load test', priority: 'High', assignees: ['vijay'], due: 0, est: 3 },
      { subject: 'Monthly maintenance report', assignees: ['arun'], due: 12, est: 2, tags: ['documentation'] },
    ],
  },
  {
    project_name: 'Label Printing System',
    space: 'IT',
    status: 'Completed',
    start: -120,
    end: -40,
    priority: 'Medium',
    members: ['melvin', 'eldhose', 'deepak', 'anitha'],
    created: -122,
    notes:
      '<h3>Outcome</h3><p>Two Zebra ZT411 printers at the dispatch bay printing GS1-128 bale labels straight from ERPNext. Went live 7 days after the planned date because of the ERPNext upgrade dependency.</p>',
    tasks: [
      { subject: 'Requirements: label formats for export bales', status: 'Completed', assignees: ['anitha'], start: -120, due: -112, completed: -112, est: 6, logs: [['anitha', -115, 3], ['anitha', -113, 3]] },
      { subject: 'Select printer & label stock (Zebra ZT411)', status: 'Completed', assignees: ['deepak'], start: -111, due: -105, completed: -104, est: 6 },
      {
        subject: 'Procure printers (2 nos) and ribbons',
        status: 'Completed',
        assignees: ['anitha'],
        start: -104,
        due: -88,
        completed: -87,
        est: 3,
        tags: ['procurement'],
        moves: [{ at: -97, from: -95, to: -88, reason: 'Vendor quotation revised; PO re-approved' }],
      },
      {
        subject: 'Design label template (ZPL)',
        status: 'Completed',
        assignees: ['deepak'],
        start: -95,
        due: -85,
        completed: -85,
        est: 16,
        logs: [['deepak', -92, 6], ['deepak', -90, 5], ['deepak', -86, 5]],
        children: [
          { subject: 'Barcode (GS1-128) layout', status: 'Completed', assignees: ['deepak'], start: -95, due: -90, completed: -90, est: 8 },
          { subject: 'Multi-language text (EN/TR/AR)', status: 'Completed', assignees: ['deepak'], start: -89, due: -85, completed: -85, est: 8 },
        ],
      },
      {
        subject: 'Integrate with ERPNext print format',
        status: 'Completed',
        priority: 'High',
        assignees: ['eldhose'],
        start: -84,
        due: -62,
        completed: -60,
        est: 20,
        moves: [{ at: -72, from: -70, to: -62, reason: 'Waiting for the ERPNext v16 upgrade on the site' }],
        comments: [{ at: -73, by: 'eldhose', html: `<p>${mentionHtml(named('melvin'))} Frappe Cloud scheduled the v16 upgrade for next week; print format API changed, so this slips.</p>` }],
        logs: [['eldhose', -66, 6], ['eldhose', -64, 7], ['eldhose', -61, 7]],
      },
      { subject: 'Install printers at dispatch bay', status: 'Completed', assignees: ['deepak'], start: -59, due: -58, completed: -58, est: 4 },
      { subject: 'Pilot: 500 labels on export batch', status: 'Completed', assignees: ['anitha', 'deepak'], start: -55, due: -50, completed: -47, est: 8, notes: [{ at: -48, note: 'Glossy stock barcode issue found during pilot.' }] },
      { subject: 'Fix: barcode unreadable on glossy stock', status: 'Completed', priority: 'Urgent', assignees: ['deepak'], start: -47, due: -45, completed: -44, est: 4, tags: ['bug'] },
      { subject: 'Training for dispatch team', status: 'Completed', assignees: ['anitha'], start: -43, due: -42, completed: -40, est: 4, tags: ['training'] },
      {
        subject: 'Go-live & handover',
        status: 'Completed',
        priority: 'High',
        assignees: ['eldhose'],
        start: -40,
        due: -35,
        completed: -33,
        est: 4,
        milestone: true,
        moves: [{ at: -41, from: -40, to: -35, reason: 'Dispatch team training rescheduled' }],
      },
    ],
  },
]

// ---------------------------------------------------------------------------
// Builder
// ---------------------------------------------------------------------------

function pad(n: number): string {
  return String(n).padStart(2, '0')
}

/** Time logs dated on or before this day offset belong to submitted (docstatus 1) timesheets. */
const SUBMITTED_BEFORE = -7

/**
 * `Task.update_time_and_costing` / `Project.update_costing` (§14.1): the actual
 * dates and hours are min(from_time) / max(to_time) / sum(hours) over SUBMITTED
 * Timesheet Detail rows — the app never writes them.
 */
function deriveActuals(db: MockDb): void {
  const submitted = db.timeEntries.filter((e) => e.docstatus === 1)
  const span = (rows: typeof submitted) => {
    if (rows.length === 0) return null
    const starts = rows.map((e) => dateOnly(e.from_time) ?? e.date).sort()
    const ends = rows.map((e) => dateOnly(e.to_time) ?? e.date).sort()
    const hours = Math.round(rows.reduce((s, e) => s + (e.hours || 0), 0) * 1000) / 1000
    return { start: starts[0] ?? null, end: ends[ends.length - 1] ?? null, hours }
  }
  for (const t of db.tasks) {
    const s = span(submitted.filter((e) => e.task === t.name))
    t.act_start_date = s?.start ?? null
    t.act_end_date = s?.end ?? null
    t.actual_time = s?.hours ?? 0
  }
  for (const p of db.projects) {
    const s = span(submitted.filter((e) => e.project === p.name))
    p.actual_start_date = s?.start ?? null
    p.actual_end_date = s?.end ?? null
    p.actual_time = s?.hours ?? 0
  }
}

export function buildSeed(today: string): MockDb {
  const db = emptyDb(today)
  const year = today.slice(0, 4)
  const d = (offset: number) => addDays(today, offset)
  const ts = (offset: number, hh: number, mm = 0) => `${d(offset)} ${pad(hh)}:${pad(mm)}:00`
  let minute = 0
  /** Monotonic timestamps within a day so ordering is stable. */
  const tick = (offset: number, hh = 9) => {
    minute = (minute + 1) % 50
    return ts(offset, hh + Math.floor(minute / 50), minute)
  }

  db.users = Object.values(USERS).map((u) => ({ ...u }))
  db.spaces = SPACES.map((s) => ({ ...s }))

  const addComment = (task: string, by: UserKey, html: string, creation: string) => {
    db.comments.push({
      name: nextName(db, 'comment', year),
      content: html,
      comment_email: uid(by),
      comment_by: USERS[by].full_name,
      creation,
      modified: creation,
      reference_doctype: 'Task',
      reference_name: task,
      comment_type: 'Comment',
    })
  }

  const addNotification = (
    forUser: string,
    fromUser: string,
    type: 'Assignment' | 'Mention',
    docName: string,
    subject: string,
    creation: string,
    read: boolean,
  ) => {
    if (forUser === fromUser) return
    db.notifications.push({
      name: nextName(db, 'notification', year),
      subject,
      type,
      document_type: 'Task',
      document_name: docName,
      from_user: fromUser,
      for_user: forUser,
      read,
      creation,
      email_content: null,
    })
  }

  const fullName = (id: string) => db.users.find((u) => u.name === id)?.full_name ?? id

  const buildTask = (spec: TaskSpec, project: ProjectRow, parent: Task | null, created: number): Task => {
    const status = spec.status ?? 'Open'
    const closed = status === 'Completed' || status === 'Cancelled'
    const start = spec.start !== undefined ? toDatetime(d(spec.start)) : null
    const due = spec.due !== undefined ? toDatetime(d(spec.due), spec.dueTime) : null
    const creation = tick(created)
    const completedOn = status === 'Completed' ? d(spec.completed ?? spec.due ?? 0) : null
    const lastEdit = status === 'Completed' ? ts(spec.completed ?? spec.due ?? 0, 17, 30) : tick(Math.min(0, Math.max(created, (spec.start ?? created) + 1)))
    const modified = lastEdit < creation ? creation : lastEdit // never modified before it was created
    const assignees = (spec.assignees ?? []).map(uid)
    const task: Task = {
      name: nextName(db, 'task', year),
      owner: uid('melvin'),
      creation,
      modified,
      modified_by: uid('melvin'),
      subject: spec.subject,
      project: project.name,
      status,
      priority: spec.priority ?? 'Medium',
      description: spec.description ?? null,
      parent_task: parent?.name ?? null,
      is_group: (spec.children?.length ?? 0) > 0,
      is_milestone: spec.milestone ?? false,
      exp_start_date: start,
      exp_end_date: due,
      expected_time: spec.est ?? 0,
      progress: status === 'Completed' ? 100 : (spec.progress ?? 0),
      completed_on: completedOn,
      completed_by: status === 'Completed' ? (assignees[0] ?? uid('melvin')) : null,
      review_date: spec.reviewDate !== undefined ? d(spec.reviewDate) : null,
      closing_date: null,
      // §14.1: derived from submitted Timesheets below (deriveActuals), never written by the app
      act_start_date: null,
      act_end_date: null,
      type: spec.type ?? null,
      color: null,
      task_weight: 0,
      company: DEMO_COMPANY,
      department: null,
      actual_time: 0,
      is_template: false,
      assignees: closed ? [] : assignees,
      tags: [...(spec.tags ?? [])],
      dependsOn: [],
    }
    db.tasks.push(task)
    for (const t of task.tags) if (!db.tags.includes(t)) db.tags.push(t)

    // Assignments (ToDo rows) + assignment notifications
    const assignedBy = uid(spec.assignedBy ?? 'melvin')
    for (const user of assignees) {
      const todoCreation = tick(created, 10)
      db.todos.push({
        name: nextName(db, 'todo', year),
        reference_name: task.name,
        allocated_to: user,
        assigned_by: assignedBy,
        status: status === 'Completed' ? 'Closed' : status === 'Cancelled' ? 'Cancelled' : 'Open',
        date: dateOnly(due) ?? d(created),
        description: spec.subject,
        creation: todoCreation,
        modified: closed ? modified : todoCreation,
      })
      if (!closed) {
        addNotification(
          user,
          assignedBy,
          'Assignment',
          task.name,
          `<b>${fullName(assignedBy)}</b> assigned a new task <b>Task</b> <b class="subject-title">${spec.subject}</b> to you`,
          todoCreation,
          created < -7,
        )
      }
    }

    // Due-date moves: Version + comment
    for (const mv of spec.moves ?? []) {
      const by = mv.by ?? 'melvin'
      const when = tick(mv.at, 11)
      const from = toDatetime(d(mv.from))
      const to = toDatetime(d(mv.to))
      db.versions.push({
        name: nextName(db, 'version', year),
        ref_doctype: 'Task',
        docname: task.name,
        owner: uid(by),
        creation: when,
        changed: [['exp_end_date', from, to]],
      })
      addComment(task.name, by, dueMovedComment(from, to, named(by), mv.reason), when)
    }

    // Free-form comments + mention notifications
    for (const c of spec.comments ?? []) {
      const when = tick(c.at, 14)
      addComment(task.name, c.by, c.html, when)
      const mentioned = [...c.html.matchAll(/data-id="([^"]+)"/g)].map((m) => m[1] ?? '')
      for (const m of mentioned) {
        addNotification(
          m,
          uid(c.by),
          'Mention',
          task.name,
          `<b>${USERS[c.by].full_name}</b> mentioned you in a comment in <b>Task</b> <b class="subject-title">${spec.subject}</b>`,
          when,
          c.at < -3,
        )
      }
    }

    // Meeting notes
    for (const n of spec.notes ?? []) {
      addComment(task.name, n.by ?? 'melvin', meetingNoteComment(d(n.at), n.note), ts(n.at, 9, 45))
    }

    // Completion: version + completion comment (names survive `_assign` being cleared)
    if (status === 'Completed' && completedOn) {
      const dueDay = dateOnly(due)
      const late = dueDay ? Math.max(0, diffDays(completedOn, dueDay)) : null
      const when = ts(spec.completed ?? spec.due ?? 0, 17, 30)
      db.versions.push({
        name: nextName(db, 'version', year),
        ref_doctype: 'Task',
        docname: task.name,
        owner: uid('melvin'),
        creation: when,
        changed: [
          ['status', 'Working', 'Completed'],
          ['progress', spec.progress ?? 0, 100],
          ['completed_on', null, completedOn],
          ['completed_by', null, task.completed_by],
        ],
      })
      const people = (spec.assignees ?? []).map(named)
      addComment(task.name, 'melvin', completionComment(people.length ? people : [named('melvin')], completedOn, late), when)
    }

    // Time logs
    for (const [who, day, hours, note] of spec.logs ?? []) {
      const date = d(day)
      const tsName = `TS-${year}-${who.slice(0, 2).toUpperCase()}${date.replace(/-/g, '').slice(2)}`
      db.timeEntries.push({
        name: tsName,
        row: nextName(db, 'row', year),
        task: task.name,
        project: project.name,
        hours,
        from_time: `${date} 09:00:00`,
        to_time: `${date} ${pad(9 + Math.floor(hours))}:${pad(Math.round((hours % 1) * 60))}:00`,
        description: note ?? null,
        user: uid(who),
        employee: USERS[who].employee,
        date,
        activity_type: null,
        // sheets older than a week have been submitted; this week's are still Draft
        docstatus: day <= SUBMITTED_BEFORE ? 1 : 0,
      })
    }

    // Children (never created in the future: a subtask starting next week was still added today at the latest)
    for (const child of spec.children ?? []) {
      const kid = buildTask(child, project, task, child.created ?? Math.min(0, Math.max(created, (child.start ?? created) - 1)))
      if (!task.dependsOn.includes(kid.name)) task.dependsOn.push(kid.name) // populate_depends_on
    }
    return task
  }

  for (const p of PROJECTS) {
    const name = nextName(db, 'project', year)
    const members = p.members.map((k) => ({
      user: uid(k),
      full_name: USERS[k].full_name,
      email: uid(k),
      image: null,
    }))
    const project: ProjectRow = {
      name,
      owner: uid('melvin'),
      creation: ts(p.created, 9, 0),
      modified: ts(Math.min(0, p.created + 1), 9, 5),
      project_name: p.project_name,
      status: p.status,
      project_type: p.space,
      priority: p.priority,
      percent_complete_method: 'Task Completion',
      is_active: 'Yes',
      expected_start_date: d(p.start),
      expected_end_date: d(p.end),
      percent_complete: 0,
      notes: p.notes,
      company: DEMO_COMPANY,
      department: null,
      actual_start_date: null,
      actual_end_date: null,
      actual_time: 0,
      users: members,
    }
    db.projects.push(project)
    const createdTasks: Task[] = []
    for (const spec of p.tasks) {
      const created = spec.created ?? Math.max(p.created + 1, Math.min(0, (spec.start ?? spec.due ?? p.created + 1) - 2))
      createdTasks.push(buildTask(spec, project, null, created))
    }
    // Explicit dependencies (by subject, within the project)
    const bySubject = new Map(db.tasks.filter((t) => t.project === name).map((t) => [t.subject, t]))
    const walk = (specs: TaskSpec[]) => {
      for (const s of specs) {
        const t = bySubject.get(s.subject)
        if (t) {
          for (const depSubject of s.dependsOn ?? []) {
            const dep = bySubject.get(depSubject)
            if (dep && !t.dependsOn.includes(dep.name)) t.dependsOn.push(dep.name)
          }
        }
        if (s.children) walk(s.children)
      }
    }
    walk(p.tasks)
    // percent_complete per ERPNext "Task Completion"
    const mine = db.tasks.filter((t) => t.project === name)
    const closed = mine.filter((t) => t.status === 'Completed' || t.status === 'Cancelled').length
    project.percent_complete = mine.length ? Math.round((closed / mine.length) * 10000) / 100 : 0
  }
  deriveActuals(db)

  // Meetings: past weekday stand-ups (all projects), the completed project's reviews, and today's
  const pmId = uid('melvin')
  const everyone = db.users.map((u) => u.name)
  const addEvent = (offset: number, subject: string, project: string | null, status: EventRow['status'], description: string, hh = 9, mm = 30) => {
    const starts = ts(offset, hh, mm)
    const ends = ts(offset, hh, mm + 30)
    const ev: EventRow = {
      name: nextName(db, 'event', year),
      subject,
      starts_on: starts,
      ends_on: ends,
      status,
      description,
      project,
      participants: project ? [pmId, ...(db.projects.find((p) => p.name === project)?.users.map((u) => u.user) ?? [])] : everyone,
      owner: pmId,
      creation: ts(offset, 9, 0),
      event_category: 'Meeting',
      event_type: 'Public',
      send_reminder: false,
    }
    ev.participants = [...new Set(ev.participants)]
    db.events.push(ev)
    return ev
  }
  for (let offset = -14; offset < 0; offset++) {
    if (isWeekend(d(offset))) continue
    const overdue = db.tasks.filter((t) => t.exp_end_date && dateOnly(t.exp_end_date)! < d(offset) && (t.status !== 'Completed' || (t.completed_on ?? '') > d(offset)) && t.status !== 'Cancelled').length
    addEvent(
      offset,
      `Daily work meeting — ${d(offset)}`,
      null,
      'Completed',
      `<p>Walked through every member's tasks. ${overdue} task(s) past due at the start of the meeting.</p><ul><li>Autoclave PLC remains the critical item.</li><li>Grinder frame handed to painting.</li></ul>`,
    )
  }
  const completedProject = db.projects.find((p) => p.status === 'Completed')
  if (completedProject) {
    addEvent(-100, 'Label Printing — kickoff', completedProject.name, 'Completed', '<p>Scope agreed: 2 printers, GS1-128 labels, ERPNext print format.</p>', 11, 0)
    addEvent(-70, 'Label Printing — design review', completedProject.name, 'Completed', '<p>ZPL template approved. Integration blocked by ERPNext upgrade.</p>', 11, 0)
    addEvent(-34, 'Label Printing — go-live review', completedProject.name, 'Completed', '<p>Pilot issues fixed. Go-live confirmed for tomorrow.</p>', 11, 0)
  }
  addEvent(0, `Daily work meeting — ${today}`, null, 'Open', '<p></p>')

  // Follows: members follow their own project's milestone tasks
  for (const t of db.tasks) {
    if (t.is_milestone) for (const a of t.assignees) db.follows.push({ user: a, task: t.name })
  }

  // A couple of attachments on the completed project
  const goLive = db.tasks.find((t) => t.subject === 'Go-live & handover')
  if (goLive) {
    db.files.push({
      name: nextName(db, 'file', year),
      file_name: 'label-printing-handover.pdf',
      file_url: '/private/files/label-printing-handover.pdf',
      is_private: true,
      file_size: 248_320,
      creation: ts(-33, 16, 0),
      owner: uid('eldhose'),
      attached_to: goLive.name,
    })
  }
  const rotor = db.tasks.find((t) => t.subject === 'Design review of grinder rotor assembly')
  if (rotor) {
    db.files.push({
      name: nextName(db, 'file', year),
      file_name: 'rotor-assembly-rev-C.dwg',
      file_url: '/private/files/rotor-assembly-rev-C.dwg',
      is_private: true,
      file_size: 1_204_224,
      creation: ts(-36, 15, 10),
      owner: uid('arun'),
      attached_to: rotor.name,
    })
  }

  // Admin state mirrors the live site before the Setup wizard runs (LIVE_SITE_FACTS)
  const perm = (doctype: string, role: string, flags: Partial<Record<'read' | 'write' | 'create' | 'delete' | 'submit' | 'report' | 'export' | 'share' | 'print' | 'email' | 'if_owner', boolean>>, custom = true) => ({
    doctype,
    role,
    permlevel: 0,
    read: flags.read ?? true,
    write: flags.write ?? false,
    create: flags.create ?? false,
    delete: flags.delete ?? false,
    submit: flags.submit ?? false,
    cancel: false,
    amend: false,
    report: flags.report ?? true,
    export: flags.export ?? true,
    import: false,
    share: flags.share ?? true,
    print: flags.print ?? true,
    email: flags.email ?? true,
    if_owner: flags.if_owner ?? false,
    custom,
  })
  const rwcd = { read: true, write: true, create: true, delete: true }
  db.admin = {
    taskTrackChanges: true,
    projectTrackChanges: true,
    perms: [
      perm('Task', 'Projects User', rwcd),
      perm('Task', 'HR User', rwcd),
      perm('Task', 'HR Manager', rwcd),
      perm('Task', 'Employee Self Service', { read: false, report: false, share: false, print: false, email: false }),
      perm('Project', 'Projects Manager', rwcd),
      perm('Project', 'Projects User', rwcd),
      perm('Project', 'HR User', rwcd),
      perm('Project', 'HR Manager', rwcd),
      perm('Timesheet', 'Projects User', { ...rwcd, submit: true }),
      perm('Timesheet', 'Employee', { read: true, write: true, create: true }),
      perm('Timesheet', 'HR User', rwcd),
      perm('Timesheet', 'HR Manager', rwcd),
      perm('Project Update', 'Projects User', rwcd),
      perm('Project Update', 'Projects Manager', rwcd),
      perm('Version', 'System Manager', { read: true }, false),
      perm('ToDo', 'All', rwcd, false),
      perm('Event', 'Desk User', { read: true, write: true, create: true }, false),
      perm('Event', 'System Manager', rwcd, false),
    ],
    userPerms: [],
  }
  db.lastOverdueFlip = ts(-1, 0, 15)
  db.settings = {}
  return db
}

/** Convenience for tests: the full name of a demo user key. */
export function demoUser(key: UserKey): MockUser {
  return USERS[key]
}

/** All demo emails (for the login page's user switcher). */
export function demoLogins(): Array<{ email: string; full_name: string; title: string; canEdit: boolean }> {
  return DEMO_USERS.map((u) => ({
    email: u.name,
    full_name: u.full_name,
    title: u.title,
    canEdit: u.roles.some((r) => r === 'Projects Manager' || r === 'System Manager' || r === 'Administrator'),
  }))
}

/** Join full names of several demo users — used by the login page copy. */
export function describeTeam(): string {
  return joinNames(DEMO_USERS.filter((u) => !u.roles.includes('Projects Manager')).map((u) => u.full_name))
}
