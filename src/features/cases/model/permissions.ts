import { TRANSITIONS, type Case } from './case.ts'

export type Role = 'viewer' | 'agent' | 'admin'
export type User = { role: Role }
export type Action =
  | 'view'
  | 'create'
  | 'edit'
  | 'change_status'
  | 'close'
  | 'reopen'
  | 'escalate'
  | 'deescalate'

type Status = Case['status']

const isClose = (to: Status) => to === 'closed'
const isReopen = (from: Status, to: Status) =>
  (from === 'resolved' || from === 'closed') && to === 'in_progress'

// UI visibility only; the backend remains the real authority.
export function can(
  user: User,
  action: Action,
  caseItem?: Pick<Case, 'status'> & Partial<Pick<Case, 'escalation'>>,
): boolean {
  if (action === 'view') return true
  if (user.role === 'viewer') return false
  if (action === 'create' || action === 'edit') return true

  if (!caseItem) return false
  if (action === 'escalate') return caseItem.status !== 'closed' && !caseItem.escalation
  if (action === 'deescalate') return user.role === 'admin' && !!caseItem.escalation
  const next = TRANSITIONS[caseItem.status]
  const from = caseItem.status

  if (action === 'close') return user.role === 'admin' && next.some(isClose)
  if (action === 'reopen') return user.role === 'admin' && next.some((to) => isReopen(from, to))
  return next.some((to) => !isClose(to) && !isReopen(from, to))
}

// Whether the user may move a case from one status to another (lifecycle + role).
export function canTransition(user: User, from: Status, to: Status): boolean {
  if (!TRANSITIONS[from].includes(to)) return false
  if (user.role === 'viewer') return false
  if (isClose(to) || isReopen(from, to)) return user.role === 'admin'
  return true
}
