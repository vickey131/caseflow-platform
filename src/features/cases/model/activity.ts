import { z } from 'zod'
import { caseDtoSchema } from './case.ts'

const activityFields = {
  id: z.string(),
  case_id: z.string(),
  actor_id: z.string(),
  created_at: z.iso.datetime(),
}

const activityEventDtoSchemas = [
  z.object({ ...activityFields, type: z.literal('created') }).strict(),
  z
    .object({
      ...activityFields,
      type: z.literal('status_changed'),
      from: caseDtoSchema.shape.status,
      to: caseDtoSchema.shape.status,
    })
    .strict(),
  z
    .object({
      ...activityFields,
      type: z.literal('priority_changed'),
      from: caseDtoSchema.shape.priority,
      to: caseDtoSchema.shape.priority,
    })
    .strict(),
  z
    .object({
      ...activityFields,
      type: z.literal('assigned'),
      from: z.null(),
      to: z.string(),
    })
    .strict(),
  z
    .object({
      ...activityFields,
      type: z.literal('unassigned'),
      from: z.string(),
      to: z.null(),
    })
    .strict(),
  z
    .object({
      ...activityFields,
      type: z.literal('reassigned'),
      from: z.string(),
      to: z.string(),
    })
    .strict(),
  z
    .object({
      ...activityFields,
      type: z.literal('escalated'),
      reason: z.string(),
    })
    .strict(),
  z
    .object({
      ...activityFields,
      type: z.literal('de_escalated'),
      reason: z.string(),
    })
    .strict(),
] as const

export const activityDtoSchema = z.discriminatedUnion('type', activityEventDtoSchemas)

export type ActivityDto = z.infer<typeof activityDtoSchema>
export type ActivityType = ActivityDto['type']

type ActivityWithDate<T extends ActivityDto> = Omit<T, 'case_id' | 'actor_id' | 'created_at'> & {
  caseId: T['case_id']
  actorId: T['actor_id']
  createdAt: Date
}

type ActivityFromDto<T> = T extends ActivityDto ? ActivityWithDate<T> : never

export type Activity = ActivityFromDto<ActivityDto>

export function mapActivityDto(dto: unknown): Activity {
  const parsed = activityDtoSchema.parse(dto)
  const common = {
    id: parsed.id,
    caseId: parsed.case_id,
    actorId: parsed.actor_id,
    createdAt: new Date(parsed.created_at),
  }

  switch (parsed.type) {
    case 'created':
      return { ...common, type: parsed.type }
    case 'status_changed':
      return { ...common, type: parsed.type, from: parsed.from, to: parsed.to }
    case 'priority_changed':
      return { ...common, type: parsed.type, from: parsed.from, to: parsed.to }
    case 'assigned':
      return { ...common, type: parsed.type, from: parsed.from, to: parsed.to }
    case 'unassigned':
      return { ...common, type: parsed.type, from: parsed.from, to: parsed.to }
    case 'reassigned':
      return { ...common, type: parsed.type, from: parsed.from, to: parsed.to }
    case 'escalated':
      return { ...common, type: parsed.type, reason: parsed.reason }
    case 'de_escalated':
      return { ...common, type: parsed.type, reason: parsed.reason }
  }
}
