/**
 * Daily meetings = Event with `event_category: "Meeting"` (ARCHITECTURE §14 item 28):
 * `event_type: "Public"`, `send_reminder: 0`, `starts_on` required, linked to the
 * project via `reference_doctype/reference_docname`; participants are
 * `Event Participants` rows with `reference_doctype: "User"` + explicit `email`.
 * `event.get_events` only returns `status = Open`, so meetings are listed via get_list.
 */
import type { MeetingsAdapter } from '../adapter'
import type { Meeting, MeetingQuery, NewMeeting } from '@/domain/types'
import { isDateString } from '@/domain/dates'
import type { FilterTuple } from '../frappe/client'
import { type EventParticipantWire, type EventWire, participantRows, toMeeting } from '../frappe/wire'
import { type ErpContext, bestEffort, chunk, validationError } from './context'
import { fetchProject } from './projects'

export const EVENT_FIELDS: string[] = ['name', 'subject', 'starts_on', 'ends_on', 'status', 'description', 'event_category', 'event_type', 'reference_doctype', 'reference_docname', 'owner', 'creation', 'modified']

type ParticipantRow = EventParticipantWire & { parent: string }

async function loadParticipants(ctx: ErpContext, eventNames: string[]): Promise<Map<string, EventParticipantWire[]>> {
  const out = new Map<string, EventParticipantWire[]>()
  for (const batch of chunk(eventNames, 200)) {
    const rows = await bestEffort(
      () =>
        ctx.client.getList<ParticipantRow>('Event Participants', {
          parent: 'Event',
          fields: ['parent', 'reference_doctype', 'reference_docname', 'email'],
          filters: [
            ['parenttype', '=', 'Event'],
            ['parent', 'in', batch],
          ],
          limitPageLength: 0,
        }),
      [] as ParticipantRow[],
    )
    for (const r of rows) {
      const list = out.get(r.parent) ?? []
      list.push(r)
      out.set(r.parent, list)
    }
  }
  return out
}

function rangeBounds(q: MeetingQuery): [string, string] {
  const from = isDateString(q.from) ? `${q.from} 00:00:00` : q.from
  const to = isDateString(q.to) ? `${q.to} 23:59:59` : q.to
  return [from, to]
}

export function createMeetings(ctx: ErpContext): MeetingsAdapter {
  const { client } = ctx

  return {
    async list(q) {
      await ctx.requireSession()
      const [from, to] = rangeBounds(q)
      const filters: FilterTuple[] = [
        ['event_category', '=', 'Meeting'],
        ['starts_on', '>=', from],
        ['starts_on', '<=', to],
      ]
      if (q.project) {
        filters.push(['reference_doctype', '=', 'Project'], ['reference_docname', '=', q.project])
      }
      const rows = await client.getList<EventWire>('Event', { fields: EVENT_FIELDS, filters, orderBy: 'starts_on asc', limitPageLength: 0 })
      const participants = await loadParticipants(
        ctx,
        rows.map((r) => r.name),
      )
      return rows.map((r) => toMeeting({ ...r, event_participants: participants.get(r.name) ?? [] }))
    },

    async get(id) {
      await ctx.requireSession()
      return toMeeting(await client.getDoc<EventWire>('Event', id))
    },

    async create(m: NewMeeting) {
      const me = await ctx.requireSession()
      const subject = m.subject?.trim()
      if (!subject) throw validationError('Subject is mandatory')
      if (!m.starts_on) throw validationError('Starts on is mandatory')
      let participants = m.participants
      if (!participants && m.project) {
        const project = await bestEffort(() => fetchProject(ctx, m.project!), null)
        participants = [me.name, ...(project?.memberIds ?? [])]
      }
      const doc: Record<string, unknown> & { doctype: string } = {
        doctype: 'Event',
        subject,
        event_category: 'Meeting',
        event_type: 'Public',
        send_reminder: 0,
        status: 'Open',
        starts_on: m.starts_on,
      }
      if (m.ends_on) doc.ends_on = m.ends_on
      if (m.description) doc.description = m.description
      if (m.project) {
        doc.reference_doctype = 'Project'
        doc.reference_docname = m.project
      }
      if (participants && participants.length > 0) doc.event_participants = participantRows(participants)
      return toMeeting(await client.insert<EventWire>(doc))
    },

    async update(id, patch: Partial<Omit<Meeting, 'name'>>) {
      await ctx.requireSession()
      const values: Record<string, unknown> = {}
      if (patch.subject !== undefined) values.subject = patch.subject
      if (patch.starts_on !== undefined) values.starts_on = patch.starts_on
      if (patch.ends_on !== undefined) values.ends_on = patch.ends_on
      if (patch.status !== undefined) values.status = patch.status
      if (patch.description !== undefined) values.description = patch.description
      if (patch.project !== undefined) {
        values.reference_doctype = patch.project ? 'Project' : null
        values.reference_docname = patch.project ?? null
      }
      if (patch.participants !== undefined) values.event_participants = participantRows(patch.participants)
      if (Object.keys(values).length === 0) return toMeeting(await client.getDoc<EventWire>('Event', id))
      return toMeeting(await client.setValue<EventWire>('Event', id, values))
    },
  }
}
