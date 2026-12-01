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

const VALID = 'Customer is blocked by this'
const SHORT = 'too short'

async function findCase(query: string, escalated: boolean) {
  const { body } = await call(`/cases?${query}&sort=reference&page_size=100`)
  return body.items.find((c: Json) => (c.escalation !== null) === escalated) as Json
}

const plainNewCase = () => findCase('status=new', false)
const closedCase = () => findCase('status=closed', false)
const escalatedCase = async () => (await call('/cases?escalated=true&page_size=1')).body.items[0] as Json

beforeAll(() => server.listen())
afterAll(() => server.close())
beforeEach(async () => {
  await call('/test/reset', { method: 'POST' })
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
