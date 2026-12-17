// @vitest-environment jsdom

import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { server } from '../../../mocks/server'

// Handlers use relative paths; MSW resolves them against jsdom's location.
const api = (path: string) => `${window.location.origin}/api${path}`

type Json = Record<string, any> // eslint-disable-line @typescript-eslint/no-explicit-any

const USER_OF = { viewer: 'u-4', agent: 'u-2', admin: 'u-1' } as const
type Role = keyof typeof USER_OF

async function call(path: string, init: RequestInit & { headers?: Record<string, string> } = {}) {
  const response = await fetch(api(path), {
    ...init,
    headers: { 'Content-Type': 'application/json', ...init.headers },
  })
  return { status: response.status, body: (response.status === 204 ? undefined : await response.json()) as Json }
}

type Options = { role?: string | null; user?: string | null; reason?: unknown }

// Sends POST/DELETE /api/cases/:id/escalation. By default the user header matches the role.
function escalation(method: 'POST' | 'DELETE', id: string, { role = 'admin', user, reason }: Options = {}) {
  const headers: Record<string, string> = {}
  if (role) headers['x-mock-role'] = role
  const userId = user === undefined ? USER_OF[role as Role] : user
  if (userId) headers['x-mock-user'] = userId
  return call(`/cases/${id}/escalation`, { method, headers, body: JSON.stringify({ reason }) })
}

const escalate = (id: string, options?: Options) => escalation('POST', id, options)
const deescalate = (id: string, options?: Options) => escalation('DELETE', id, options)

function assign(id: string, assigneeId: unknown, headers: Record<string, string> = { 'x-user-id': 'u-1' }) {
  return call(`/cases/${id}/assignee`, {
    method: 'PUT',
    headers,
    body: JSON.stringify({ assignee_id: assigneeId }),
  })
}

const VALID = 'Customer is blocked by this'
const SHORT = 'too short'

async function findCase(query: string, escalated: boolean) {
  const { body } = await call(`/cases?${query}&sort=reference&page_size=100`)
  return body.items.find((c: Json) => (c.escalation !== null) === escalated) as Json
}

const plainNewCase = () => findCase('status=new', false)
const closedCase = () => findCase('status=closed', false)
const escalatedCase = async () => (await call('/cases?escalated=true&page_size=1')).body.items[0] as Json

async function findSeedCase(predicate: (item: Json) => boolean): Promise<Json> {
  const first = (await call('/cases?sort=reference&page_size=100&page=1')).body
  const pages = Math.ceil(first.total / 100)
  for (let page = 1; page <= pages; page++) {
    const items = page === 1 ? first.items : (await call(`/cases?sort=reference&page_size=100&page=${page}`)).body.items
    const found = items.find(predicate)
    if (found) return found
  }
  throw new Error('No matching seeded case found')
}

beforeAll(() => server.listen())
afterAll(() => server.close())
beforeEach(async () => {
  await call('/test/reset', { method: 'POST' })
})

describe('PUT /api/cases/:id/assignee', () => {
  it('lets admins assign, reassign, and unassign, returning the complete updated case', async () => {
    const original = await findSeedCase((item) => item.status !== 'closed')

    const assigned = await assign(original.id, 'u-2')
    expect(assigned.status).toBe(200)
    expect(assigned.body).toMatchObject({
      ...original,
      assignee_id: 'u-2',
      status: original.status === 'new' ? 'in_progress' : original.status,
      updated_at: expect.any(String),
    })
    expect(Object.keys(assigned.body).sort()).toEqual(Object.keys(original).sort())

    const assignedToAdmin = await assign(original.id, 'u-1')
    expect(assignedToAdmin.status).toBe(200)
    expect(assignedToAdmin.body.assignee_id).toBe('u-1')

    const reassigned = await assign(original.id, 'u-3')
    expect(reassigned.status).toBe(200)
    expect(reassigned.body.assignee_id).toBe('u-3')

    const unassigned = await assign(original.id, null)
    expect(unassigned.status).toBe(200)
    expect(unassigned.body.assignee_id).toBeNull()
  })

  it('lets an agent self-assign an unassigned case and unassign their own case', async () => {
    const original = await findSeedCase((item) => item.status !== 'closed' && item.assignee_id === null)
    const agentHeaders = { 'x-user-id': 'u-2' }

    const assigned = await assign(original.id, 'u-2', agentHeaders)
    expect(assigned.status).toBe(200)
    expect(assigned.body.assignee_id).toBe('u-2')
    if (original.status === 'new') expect(assigned.body.status).toBe('in_progress')

    const unassigned = await assign(original.id, null, agentHeaders)
    expect(unassigned.status).toBe(200)
    expect(unassigned.body.assignee_id).toBeNull()
  })

  it('denies an agent changes to another user’s assignment without changing the case', async () => {
    const original = await findSeedCase(
      (item) => item.status !== 'closed' && item.assignee_id !== null && item.assignee_id !== 'u-2',
    )

    const result = await assign(original.id, 'u-2', { 'x-user-id': 'u-2' })
    expect(result.status).toBe(403)
    expect(result.body.error.code).toBe('forbidden')
    expect(await call(`/cases/${original.id}`)).toMatchObject({ status: 200, body: original })
  })

  it('denies an agent assigning an unassigned case to another user', async () => {
    const original = await findSeedCase((item) => item.status !== 'closed' && item.assignee_id === null)

    const result = await assign(original.id, 'u-3', { 'x-user-id': 'u-2' })
    expect(result.status).toBe(403)
    expect(result.body.error.code).toBe('forbidden')
    expect(await call(`/cases/${original.id}`)).toMatchObject({ status: 200, body: original })
  })

  it('denies viewers and unknown actors', async () => {
    const original = await findSeedCase((item) => item.status !== 'closed')
    const viewer = await assign(original.id, 'u-2', { 'x-user-id': 'u-4' })
    expect(viewer.status).toBe(403)
    expect(viewer.body.error.code).toBe('forbidden')

    const unknown = await assign(original.id, 'u-2', { 'x-user-id': 'u-99' })
    expect(unknown.status).toBe(403)
    expect(unknown.body.error.code).toBe('forbidden')

    const missing = await assign(original.id, 'u-2', {})
    expect(missing.status).toBe(403)
    expect(missing.body.error.code).toBe('forbidden')
  })

  it('accepts a strictly validated legacy identity and rejects partial or contradictory headers', async () => {
    const original = await findSeedCase((item) => item.status !== 'closed')

    expect((await assign(original.id, null, { 'x-mock-user': 'u-1', 'x-mock-role': 'admin' })).status).toBe(200)
    expect((await assign(original.id, null, { 'x-mock-user': 'u-1' })).status).toBe(403)
    expect((await assign(original.id, null, { 'x-mock-user': 'u-2', 'x-mock-role': 'admin' })).status).toBe(403)
    expect(
      (
        await assign(original.id, null, {
          'x-user-id': 'u-1',
          'x-mock-user': 'u-2',
          'x-mock-role': 'agent',
        })
      ).status,
    ).toBe(403)
    expect(
      (
        await assign(original.id, null, {
          'x-user-id': 'u-1',
          'x-mock-user': 'u-1',
          'x-mock-role': 'agent',
        })
      ).status,
    ).toBe(403)
  })

  it('validates request shape and rejects viewer or unknown targets', async () => {
    const original = await findSeedCase((item) => item.status !== 'closed')

    for (const body of [undefined, 'not-an-object', { assignee_id: 2 }, { assignee_id: 'u-4' }, { assignee_id: 'u-99' }]) {
      const result = await call(`/cases/${original.id}/assignee`, {
        method: 'PUT',
        headers: { 'x-user-id': 'u-1' },
        body: JSON.stringify(body),
      })
      expect(result.status).toBe(400)
      expect(result.body.error.code).toBe('validation_failed')
    }

    const extraField = await call(`/cases/${original.id}/assignee`, {
      method: 'PUT',
      headers: { 'x-user-id': 'u-1' },
      body: JSON.stringify({ assignee_id: 'u-2', unexpected: true }),
    })
    expect(extraField.status).toBe(400)
    expect(await call(`/cases/${original.id}`)).toMatchObject({ status: 200, body: original })
  })

  it('applies the finalized error precedence for missing cases and closed cases', async () => {
    const noIdentity = await assign('no-such-case', 'u-2', {})
    expect(noIdentity.status).toBe(403)

    const missingCase = await assign('no-such-case', 'u-2')
    expect(missingCase.status).toBe(404)
    expect(missingCase.body.error.code).toBe('not_found')

    const closed = await closedCase()
    const invalidTarget = await assign(closed.id, 'u-99')
    expect(invalidTarget.status).toBe(400)
    expect(invalidTarget.body.error.code).toBe('validation_failed')

    const closedAssignment = await assign(closed.id, 'u-2')
    expect(closedAssignment.status).toBe(409)
    expect(closedAssignment.body.error.code).toBe('invalid_state')
    expect(await call(`/cases/${closed.id}`)).toMatchObject({ status: 200, body: closed })
  })

  it('moves a new case to in_progress when assigned', async () => {
    const original = await plainNewCase()
    const result = await assign(original.id, 'u-2')

    expect(result.status).toBe(200)
    expect(result.body.status).toBe('in_progress')
    expect(result.body.assignee_id).toBe('u-2')
  })
})

describe('POST /api/cases/:id/escalation', () => {
  it('escalates, records reason, user and time, and leaves priority unchanged', async () => {
    const target = await plainNewCase()
    const before = Date.now()
    const res = await escalate(target.id, { role: 'agent', reason: `  ${VALID}  ` })

    expect(res.status).toBe(200)
    expect(res.body.priority).toBe(target.priority)
    expect(res.body.escalation).toEqual({
      reason: VALID,
      escalated_by: 'u-2',
      escalated_at: expect.any(String),
    })
    expect(Date.parse(res.body.escalation.escalated_at)).toBeGreaterThanOrEqual(before - 1000)
    expect(res.body).not.toHaveProperty('overdue')
    expect((await call(`/cases/${target.id}`)).body.escalation.escalated_by).toBe('u-2')
  })

  it('returns 403 for a viewer', async () => {
    const res = await escalate((await plainNewCase()).id, { role: 'viewer', reason: VALID })
    expect(res.status).toBe(403)
    expect(res.body.error.code).toBe('forbidden')
  })

  it('returns 403 for a missing, invalid or mismatched identity', async () => {
    const { id } = await plainNewCase()
    const cases: Options[] = [
      { role: null, user: 'u-2' }, // missing role
      { role: 'agent', user: null }, // missing user
      { role: 'superuser', user: 'u-2' }, // invalid role
      { role: 'agent', user: 'u-99' }, // unknown user
      { role: 'admin', user: 'u-2' }, // u-2 is an agent: role mismatch
    ]
    for (const options of cases) {
      const res = await escalate(id, { ...options, reason: VALID })
      expect(res.status).toBe(403)
      expect(res.body.error.code).toBe('forbidden')
    }
  })

  it('returns 404 for an unknown case', async () => {
    const res = await escalate('nope', { reason: VALID })
    expect(res.status).toBe(404)
    expect(res.body.error.code).toBe('not_found')
  })

  it('validates the reason (9 / 10 / 500 / 501 characters)', async () => {
    const { id } = await plainNewCase()
    for (const bad of ['a'.repeat(9), 'a'.repeat(501), ' '.repeat(20), undefined]) {
      const res = await escalate(id, { reason: bad })
      expect(res.status).toBe(400)
      expect(res.body.error).toMatchObject({ code: 'validation_failed', message: 'Validation failed' })
      expect(res.body.error.fields.reason).toBeTruthy()
    }
    expect((await escalate(id, { reason: 'a'.repeat(500) })).status).toBe(200)
  })

  it('returns 409 invalid_state for a closed case and for an already escalated case', async () => {
    const closed = await escalate((await closedCase()).id, { reason: VALID })
    expect(closed.status).toBe(409)
    expect(closed.body.error.code).toBe('invalid_state')

    const already = await escalate((await escalatedCase()).id, { reason: VALID })
    expect(already.status).toBe(409)
    expect(already.body.error.code).toBe('invalid_state')
  })
})

describe('DELETE /api/cases/:id/escalation', () => {
  it('is admin-only and rejects missing or mismatched identity', async () => {
    const { id } = await escalatedCase()
    for (const options of [{ role: 'agent' }, { role: 'viewer' }, { role: null }, { role: 'admin', user: 'u-2' }]) {
      const res = await deescalate(id, { ...options, reason: VALID })
      expect(res.status).toBe(403)
      expect(res.body.error.code).toBe('forbidden')
    }
  })

  it('de-escalates to escalation: null without persisting the reason', async () => {
    const { id } = await escalatedCase()
    const res = await deescalate(id, { reason: 'No longer urgent, resolved' })

    expect(res.status).toBe(200)
    expect(res.body.escalation).toBeNull()
    expect(JSON.stringify(res.body)).not.toContain('No longer urgent')
    expect((await call(`/cases/${id}`)).body.escalation).toBeNull()
  })

  it('returns 404 for an unknown case', async () => {
    expect((await deescalate('nope', { reason: VALID })).status).toBe(404)
  })

  it('validates the reason and returns 409 invalid_state when not escalated', async () => {
    const escalated = await escalatedCase()
    const bad = await deescalate(escalated.id, { reason: SHORT })
    expect(bad.status).toBe(400)
    expect(bad.body.error.fields.reason).toBeTruthy()

    const res = await deescalate((await plainNewCase()).id, { reason: VALID })
    expect(res.status).toBe(409)
    expect(res.body.error.code).toBe('invalid_state')
  })
})

// Contract: identity/role (403) -> case lookup (404) -> body validation (400) -> state (409).
describe.each([
  ['POST', escalate],
  ['DELETE', deescalate],
] as const)('%s /escalation request-check order', (method, send) => {
  it('checks identity before case lookup (403 beats 404)', async () => {
    const res = await send('nope', { role: method === 'POST' ? 'viewer' : 'agent', reason: SHORT })
    expect(res.status).toBe(403)
    expect(res.body.error.code).toBe('forbidden')
  })

  it('checks case lookup before body validation (404 beats 400)', async () => {
    const res = await send('nope', { reason: SHORT })
    expect(res.status).toBe(404)
    expect(res.body.error.code).toBe('not_found')
  })

  it('checks body validation before state (400 beats 409)', async () => {
    // POST: closed and already-escalated cases would be 409; DELETE: a non-escalated case would be 409.
    const stateConflicts =
      method === 'POST'
        ? [(await closedCase()).id, (await escalatedCase()).id]
        : [(await plainNewCase()).id, (await closedCase()).id]
    for (const id of stateConflicts) {
      const res = await send(id, { reason: SHORT })
      expect(res.status).toBe(400)
      expect(res.body.error.code).toBe('validation_failed')
      expect(res.body.error.fields.reason).toBeTruthy()
    }
  })

  it('reports the state conflict only once identity, case and body are valid', async () => {
    const id = method === 'POST' ? (await closedCase()).id : (await plainNewCase()).id
    const res = await send(id, { reason: VALID })
    expect(res.status).toBe(409)
    expect(res.body.error.code).toBe('invalid_state')
  })
})

describe('GET /api/cases escalation behaviour', () => {
  it('filters with escalated=true', async () => {
    const { body } = await call('/cases?escalated=true&page_size=100')
    expect(body.total).toBeGreaterThan(0)
    expect(body.items.every((c: Json) => c.escalation !== null)).toBe(true)
  })

  it('puts escalated cases first by default, keeping -created_at order inside each group', async () => {
    const all: Json[] = []
    const first = (await call('/cases?page_size=100&page=1')).body
    const pages = Math.ceil(first.total / 100)
    all.push(...first.items)
    for (let page = 2; page <= pages; page++) all.push(...(await call(`/cases?page_size=100&page=${page}`)).body.items)

    const firstPlain = all.findIndex((c) => !c.escalation)
    expect(all.slice(0, firstPlain).every((c) => c.escalation)).toBe(true)
    expect(all.slice(firstPlain).some((c) => c.escalation)).toBe(false)
    for (const group of [all.slice(0, firstPlain), all.slice(firstPlain)]) {
      const times = group.map((c) => c.created_at as string)
      expect(times).toEqual([...times].sort().reverse())
    }
  })

  it('keeps the escalated group contiguous across a page boundary', async () => {
    const total = (await call('/cases?escalated=true')).body.total as number
    const small = Math.max(1, Math.floor(total / 2))
    const p1 = (await call(`/cases?page_size=${small}&page=1`)).body.items as Json[]
    const p2 = (await call(`/cases?page_size=${small}&page=2`)).body.items as Json[]
    expect(p1.every((c) => c.escalation)).toBe(true)
    expect(p2.some((c) => c.escalation)).toBe(total > small)
  })

  it('does not apply escalated-first when an explicit sort is given', async () => {
    const { body } = await call('/cases?sort=reference&page_size=30')
    const refs = body.items.map((c: Json) => c.reference as string)
    expect(refs).toEqual([...refs].sort())
  })
})

describe('GET /api/cases assignee filtering', () => {
  it('filters unassigned cases without requiring identity', async () => {
    const result = await call('/cases?assignee=unassigned&page_size=100')

    expect(result.status).toBe(200)
    expect(result.body.total).toBeGreaterThan(0)
    expect(result.body.items.every((item: Json) => item.assignee_id === null)).toBe(true)
  })

  it('resolves me from x-user-id and from a validated legacy identity', async () => {
    const identities: Record<string, string>[] = [
      { 'x-user-id': 'u-2' },
      { 'x-mock-user': 'u-2', 'x-mock-role': 'agent' },
    ]
    for (const headers of identities) {
      const result = await call('/cases?assignee=me&page_size=100', { headers })
      expect(result.status).toBe(200)
      expect(result.body.total).toBeGreaterThan(0)
      expect(result.body.items.every((item: Json) => item.assignee_id === 'u-2')).toBe(true)
    }
  })

  it('requires valid identity for me and rejects invalid filter values', async () => {
    const missingIdentity = await call('/cases?assignee=me')
    expect(missingIdentity.status).toBe(403)
    expect(missingIdentity.body.error.code).toBe('forbidden')

    const unknownIdentity = await call('/cases?assignee=me', { headers: { 'x-user-id': 'u-99' } })
    expect(unknownIdentity.status).toBe(403)
    expect(unknownIdentity.body.error.code).toBe('forbidden')

    const invalidFilter = await call('/cases?assignee=someone-else')
    expect(invalidFilter.status).toBe(400)
    expect(invalidFilter.body.error.code).toBe('validation_failed')
    expect(invalidFilter.body.error.fields.assignee).toBeTruthy()
  })
})
