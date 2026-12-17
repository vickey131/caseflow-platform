import { describe, expect, it } from 'vitest'
import { activityDtoSchema, mapActivityDto, type ActivityDto } from './activity'

const createdAt = '2026-12-17T10:13:00.000Z'

const events: ActivityDto[] = [
  { id: 'act-1', case_id: 'case-001', actor_id: 'u-1', type: 'created', created_at: createdAt },
  {
    id: 'act-2',
    case_id: 'case-001',
    actor_id: 'u-1',
    type: 'status_changed',
    from: 'new',
    to: 'in_progress',
    created_at: createdAt,
  },
  {
    id: 'act-3',
    case_id: 'case-001',
    actor_id: 'u-1',
    type: 'priority_changed',
    from: 'low',
    to: 'high',
    created_at: createdAt,
  },
  {
    id: 'act-4',
    case_id: 'case-001',
    actor_id: 'u-1',
    type: 'assigned',
    from: null,
    to: 'u-2',
    created_at: createdAt,
  },
  {
    id: 'act-5',
    case_id: 'case-001',
    actor_id: 'u-1',
    type: 'unassigned',
    from: 'u-2',
    to: null,
    created_at: createdAt,
  },
  {
    id: 'act-6',
    case_id: 'case-001',
    actor_id: 'u-1',
    type: 'reassigned',
    from: 'u-2',
    to: 'u-3',
    created_at: createdAt,
  },
  {
    id: 'act-7',
    case_id: 'case-001',
    actor_id: 'u-1',
    type: 'escalated',
    reason: 'Customer is blocked',
    created_at: createdAt,
  },
  {
    id: 'act-8',
    case_id: 'case-001',
    actor_id: 'u-1',
    type: 'de_escalated',
    reason: 'Issue has been resolved',
    created_at: createdAt,
  },
]

describe('activityDtoSchema', () => {
  it('accepts all eight event variants', () => {
    for (const event of events) {
      expect(activityDtoSchema.safeParse(event).success).toBe(true)
    }
  })

  it('rejects unknown types and malformed shared fields', () => {
    expect(activityDtoSchema.safeParse({ ...events[0], type: 'commented' }).success).toBe(false)
    expect(activityDtoSchema.safeParse({ ...events[0], actor_id: undefined }).success).toBe(false)
    expect(activityDtoSchema.safeParse({ ...events[0], created_at: undefined }).success).toBe(false)
  })

  it('validates event-specific values and nullability', () => {
    expect(activityDtoSchema.safeParse({ ...events[1], to: 'archived' }).success).toBe(false)
    expect(activityDtoSchema.safeParse({ ...events[2], from: 'in_progress' }).success).toBe(false)
    expect(activityDtoSchema.safeParse({ ...events[3], from: 'u-1' }).success).toBe(false)
    expect(activityDtoSchema.safeParse({ ...events[4], to: 'u-3' }).success).toBe(false)
    expect(activityDtoSchema.safeParse({ ...events[5], to: null }).success).toBe(false)
    expect(activityDtoSchema.safeParse({ ...events[6], reason: undefined }).success).toBe(false)
  })

  it('requires event-specific fields and rejects fields that do not apply', () => {
    expect(activityDtoSchema.safeParse({ ...events[1], to: undefined }).success).toBe(false)
    expect(activityDtoSchema.safeParse({ ...events[3], to: undefined }).success).toBe(false)
    expect(activityDtoSchema.safeParse({ ...events[6], reason: undefined }).success).toBe(false)
    expect(activityDtoSchema.safeParse({ ...events[0], from: 'new' }).success).toBe(false)
    expect(activityDtoSchema.safeParse({ ...events[1], reason: 'Not applicable' }).success).toBe(false)
  })

  it('rejects invalid timestamps', () => {
    expect(activityDtoSchema.safeParse({ ...events[0], created_at: 'yesterday' }).success).toBe(false)
    expect(activityDtoSchema.safeParse({ ...events[0], created_at: '2026-12-17T10:13:00' }).success).toBe(false)
  })
})

describe('mapActivityDto', () => {
  it('maps shared DTO fields and converts the timestamp to Date', () => {
    const result = mapActivityDto(events[3])

    expect(result).toEqual({
      id: 'act-4',
      caseId: 'case-001',
      actorId: 'u-1',
      type: 'assigned',
      from: null,
      to: 'u-2',
      createdAt: new Date(createdAt),
    })
    expect(result.createdAt).toBeInstanceOf(Date)
    expect(result).not.toHaveProperty('case_id')
    expect(result).not.toHaveProperty('actor_id')
    expect(result).not.toHaveProperty('created_at')
  })

  it('throws when given an invalid DTO', () => {
    expect(() => mapActivityDto({ ...events[0], created_at: 'invalid' })).toThrow()
  })
})
