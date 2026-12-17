import { describe, expect, it } from 'vitest'
import { TRANSITIONS, type CaseDto } from './case'
import { can, canChangeAssignment, canTransition, type AssignmentActor, type Role } from './permissions'

type Status = CaseDto['status']
const statuses = Object.keys(TRANSITIONS) as Status[]
const user = (role: Role) => ({ role })
const ESCALATION = { reason: 'Customer is blocked', escalatedBy: 'u-2', escalatedAt: new Date('2026-09-16T08:00:00Z') }

describe('can', () => {
  it('lets a viewer only view', () => {
    expect(can(user('viewer'), 'view')).toBe(true)
    for (const action of ['create', 'edit', 'change_status', 'close', 'reopen'] as const) {
      for (const status of statuses) expect(can(user('viewer'), action, { status })).toBe(false)
    }
    expect(can(user('viewer'), 'create')).toBe(false)
  })

  it('lets an agent create and edit, including closed cases', () => {
    expect(can(user('agent'), 'create')).toBe(true)
    for (const status of statuses) expect(can(user('agent'), 'edit', { status })).toBe(true)
  })

  it('lets an agent change status only on non-close, non-reopen transitions', () => {
    const allowed = statuses.filter((status) => can(user('agent'), 'change_status', { status }))
    expect(allowed).toEqual(['new', 'in_progress', 'waiting_on_customer'])
  })

  it('never lets an agent close or reopen', () => {
    for (const status of statuses) {
      expect(can(user('agent'), 'close', { status })).toBe(false)
      expect(can(user('agent'), 'reopen', { status })).toBe(false)
    }
  })

  it('lets an admin close only resolved cases', () => {
    expect(statuses.filter((status) => can(user('admin'), 'close', { status }))).toEqual(['resolved'])
  })

  it('lets an admin reopen only resolved and closed cases', () => {
    expect(statuses.filter((status) => can(user('admin'), 'reopen', { status }))).toEqual([
      'resolved',
      'closed',
    ])
  })

  it('gives an admin the agent permissions', () => {
    expect(can(user('admin'), 'create')).toBe(true)
    for (const status of statuses) {
      expect(can(user('admin'), 'edit', { status })).toBe(true)
      expect(can(user('admin'), 'change_status', { status })).toBe(
        can(user('agent'), 'change_status', { status }),
      )
    }
  })

  it('only allows transitions that exist in TRANSITIONS', () => {
    for (const status of statuses) {
      const hasTransition = TRANSITIONS[status].length > 0
      for (const action of ['change_status', 'close', 'reopen'] as const) {
        if (can(user('admin'), action, { status })) expect(hasTransition).toBe(true)
      }
    }
  })

  it('denies status actions without a case', () => {
    expect(can(user('admin'), 'close')).toBe(false)
  })

  it('lets agents and admins escalate non-escalated, non-closed cases only', () => {
    for (const role of ['agent', 'admin'] as const) {
      for (const status of statuses) {
        expect(can(user(role), 'escalate', { status, escalation: null })).toBe(status !== 'closed')
        expect(can(user(role), 'escalate', { status, escalation: ESCALATION })).toBe(false)
      }
    }
  })

  it('lets only an admin de-escalate an escalated case, including closed ones', () => {
    for (const status of statuses) {
      expect(can(user('admin'), 'deescalate', { status, escalation: ESCALATION })).toBe(true)
      expect(can(user('admin'), 'deescalate', { status, escalation: null })).toBe(false)
      expect(can(user('agent'), 'deescalate', { status, escalation: ESCALATION })).toBe(false)
    }
  })

  it('gives a viewer no escalation actions', () => {
    for (const action of ['escalate', 'deescalate'] as const) {
      for (const escalation of [ESCALATION, null]) {
        expect(can(user('viewer'), action, { status: 'new', escalation })).toBe(false)
      }
    }
  })
})

describe('canTransition', () => {
  it('follows the lifecycle and role rules', () => {
    expect(canTransition(user('agent'), 'new', 'in_progress')).toBe(true)
    expect(canTransition(user('agent'), 'resolved', 'closed')).toBe(false)
    expect(canTransition(user('agent'), 'resolved', 'in_progress')).toBe(false)
    expect(canTransition(user('admin'), 'resolved', 'closed')).toBe(true)
    expect(canTransition(user('admin'), 'closed', 'in_progress')).toBe(true)
    expect(canTransition(user('admin'), 'new', 'closed')).toBe(false)
    expect(canTransition(user('viewer'), 'new', 'in_progress')).toBe(false)
  })
})

describe('canChangeAssignment', () => {
  const openCase = (assigneeId: string | null = null) => ({ status: 'in_progress' as const, assigneeId })
  const closedCase = (assigneeId: string | null = null) => ({ status: 'closed' as const, assigneeId })
  const actor = (id: string, role: Role): AssignmentActor => ({ id, role })
  const target = (id: string, role: Role) => ({ id, role })

  it('lets admins assign, reassign, and unassign open cases', () => {
    const admin = actor('u-1', 'admin')

    expect(canChangeAssignment(admin, openCase(), target('u-2', 'agent'))).toBe(true)
    expect(canChangeAssignment(admin, openCase('u-2'), target('u-3', 'agent'))).toBe(true)
    expect(canChangeAssignment(admin, openCase('u-2'), null)).toBe(true)
    expect(canChangeAssignment(admin, openCase(), target('u-1', 'admin'))).toBe(true)
  })

  it('lets agents self-assign unassigned cases and unassign their own cases', () => {
    const agent = actor('u-2', 'agent')

    expect(canChangeAssignment(agent, openCase(), target('u-2', 'agent'))).toBe(true)
    expect(canChangeAssignment(agent, openCase('u-2'), null)).toBe(true)
  })

  it('denies agents attempts to change another user’s assignment', () => {
    const agent = actor('u-2', 'agent')

    expect(canChangeAssignment(agent, openCase('u-3'), target('u-2', 'agent'))).toBe(false)
    expect(canChangeAssignment(agent, openCase('u-3'), null)).toBe(false)
    expect(canChangeAssignment(agent, openCase('u-3'), target('u-1', 'admin'))).toBe(false)
  })

  it('denies agents attempts to assign an unassigned case to another user', () => {
    expect(canChangeAssignment(actor('u-2', 'agent'), openCase(), target('u-3', 'agent'))).toBe(false)
    expect(canChangeAssignment(actor('u-2', 'agent'), openCase(), target('u-1', 'admin'))).toBe(false)
  })

  it('denies viewers all assignment operations', () => {
    const viewer = actor('u-4', 'viewer')

    expect(canChangeAssignment(viewer, openCase(), target('u-2', 'agent'))).toBe(false)
    expect(canChangeAssignment(viewer, openCase('u-4'), null)).toBe(false)
    expect(canChangeAssignment(viewer, openCase('u-2'), target('u-3', 'agent'))).toBe(false)
  })

  it('rejects viewer targets for agents and admins', () => {
    expect(canChangeAssignment(actor('u-1', 'admin'), openCase(), target('u-4', 'viewer'))).toBe(false)
    expect(canChangeAssignment(actor('u-2', 'agent'), openCase(), target('u-4', 'viewer'))).toBe(false)
  })

  it('denies assignment, reassignment, and unassignment on closed cases', () => {
    for (const actorValue of [actor('u-1', 'admin'), actor('u-2', 'agent')]) {
      expect(canChangeAssignment(actorValue, closedCase(), target('u-2', 'agent'))).toBe(false)
      expect(canChangeAssignment(actorValue, closedCase('u-3'), target('u-1', 'admin'))).toBe(false)
      expect(canChangeAssignment(actorValue, closedCase(actorValue.id), null)).toBe(false)
    }
  })
})
