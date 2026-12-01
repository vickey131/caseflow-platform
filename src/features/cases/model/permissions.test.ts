import { describe, expect, it } from 'vitest'
import { TRANSITIONS, type CaseDto } from './case'
import { can, canTransition, type Role } from './permissions'

type Status = CaseDto['status']
const statuses = Object.keys(TRANSITIONS) as Status[]
const user = (role: Role) => ({ role })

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
