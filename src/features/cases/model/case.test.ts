import { describe, expect, it } from 'vitest'
import { caseDtoSchema, escalationReasonSchema, isOverdue, mapCaseDto, type CaseDto } from './case'

const validDto: CaseDto = {
  id: 'c-0042',
  reference: 'CF-1042',
  title: 'Cannot export monthly report',
  description: 'Export button spins forever for March.',
  status: 'new',
  priority: 'high',
  category: 'bug',
  customer: { id: 'cust-7', name: 'Northwind Health', email: 'it@northwind.example' },
  assignee_id: null,
  tags: ['reports'],
  created_at: '2026-09-14T09:12:00Z',
  updated_at: '2026-09-15T10:30:00Z',
  due_at: null,
  escalation: null,
}

describe('caseDtoSchema', () => {
  it('accepts a valid DTO', () => {
    expect(caseDtoSchema.safeParse(validDto).success).toBe(true)
  })

  it('rejects a title shorter than 5 characters', () => {
    expect(caseDtoSchema.safeParse({ ...validDto, title: 'Oops' }).success).toBe(false)
  })

  it('rejects an unknown status', () => {
    expect(caseDtoSchema.safeParse({ ...validDto, status: 'archived' }).success).toBe(false)
  })

  it('rejects an invalid timestamp', () => {
    expect(caseDtoSchema.safeParse({ ...validDto, created_at: 'yesterday' }).success).toBe(false)
  })
})

describe('mapCaseDto', () => {
  it('maps snake_case fields to camelCase', () => {
    const result = mapCaseDto({ ...validDto, assignee_id: 'u-2' })

    expect(result.assigneeId).toBe('u-2')
    expect(result).not.toHaveProperty('assignee_id')
    expect(result).not.toHaveProperty('created_at')
    expect(result).toMatchObject({
      id: 'c-0042',
      reference: 'CF-1042',
      title: validDto.title,
      status: 'new',
      priority: 'high',
      category: 'bug',
      customer: validDto.customer,
      tags: ['reports'],
    })
  })

  it('converts timestamp strings to Date objects', () => {
    const result = mapCaseDto({ ...validDto, due_at: '2026-10-01T00:00:00Z' })

    expect(result.createdAt).toBeInstanceOf(Date)
    expect(result.updatedAt).toBeInstanceOf(Date)
    expect(result.dueAt).toBeInstanceOf(Date)
    expect(result.createdAt.toISOString()).toBe('2026-09-14T09:12:00.000Z')
    expect(result.updatedAt.toISOString()).toBe('2026-09-15T10:30:00.000Z')
    expect(result.dueAt?.toISOString()).toBe('2026-10-01T00:00:00.000Z')
  })

  it('keeps null assignee_id and due_at as null', () => {
    const result = mapCaseDto(validDto)

    expect(result.assigneeId).toBeNull()
    expect(result.dueAt).toBeNull()
  })

  it('throws on an invalid DTO', () => {
    expect(() => mapCaseDto({ ...validDto, priority: 'asap' })).toThrow()
  })

  it('maps the escalation object (reason, who, when) and adds no overdue field', () => {
    const result = mapCaseDto({
      ...validDto,
      escalation: { reason: 'Customer is blocked', escalated_by: 'u-2', escalated_at: '2026-09-16T08:00:00Z' },
    })

    expect(result.escalation).toEqual({
      reason: 'Customer is blocked',
      escalatedBy: 'u-2',
      escalatedAt: new Date('2026-09-16T08:00:00Z'),
    })
    expect(result).not.toHaveProperty('overdue')
    expect(result).not.toHaveProperty('escalated')
  })

  it('maps a missing escalation to null', () => {
    expect(mapCaseDto(validDto).escalation).toBeNull()
  })

  it('rejects a DTO without the escalation key or with a malformed escalation', () => {
    const withoutKey: Partial<CaseDto> = { ...validDto }
    delete withoutKey.escalation
    expect(caseDtoSchema.safeParse(withoutKey).success).toBe(false)
    expect(caseDtoSchema.safeParse({ ...validDto, escalation: { reason: 'Only a reason here' } }).success).toBe(false)
    expect(
      caseDtoSchema.safeParse({
        ...validDto,
        escalation: { reason: 'Long enough reason', escalated_by: 'u-2', escalated_at: 'yesterday' },
      }).success,
    ).toBe(false)
  })
})

describe('escalationReasonSchema', () => {
  const ok = (value: unknown) => escalationReasonSchema.safeParse(value).success

  it('enforces 10-500 characters after trimming', () => {
    expect(ok('a'.repeat(9))).toBe(false)
    expect(ok('a'.repeat(10))).toBe(true)
    expect(ok('a'.repeat(500))).toBe(true)
    expect(ok('a'.repeat(501))).toBe(false)
    expect(ok(' '.repeat(20))).toBe(false)
    expect(ok(undefined)).toBe(false)
  })
})

describe('isOverdue', () => {
  const now = new Date('2026-11-20T12:00:00.000Z')
  const created = (msAgo: number) => new Date(now.getTime() - msAgo)
  const HOUR = 3_600_000
  const base = { status: 'new', priority: 'high' } as const

  it('is false at exactly 24h and true at 24h + 1ms', () => {
    expect(isOverdue({ ...base, createdAt: created(24 * HOUR) }, now)).toBe(false)
    expect(isOverdue({ ...base, createdAt: created(24 * HOUR + 1) }, now)).toBe(true)
  })

  it('only applies to high/urgent cases in new', () => {
    const createdAt = created(48 * HOUR)
    expect(isOverdue({ status: 'new', priority: 'urgent', createdAt }, now)).toBe(true)
    expect(isOverdue({ status: 'new', priority: 'medium', createdAt }, now)).toBe(false)
    expect(isOverdue({ status: 'new', priority: 'low', createdAt }, now)).toBe(false)
    expect(isOverdue({ status: 'in_progress', priority: 'high', createdAt }, now)).toBe(false)
  })
})
