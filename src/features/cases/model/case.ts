import { z } from 'zod'

export const caseDtoSchema = z.object({
  id: z.string(),
  reference: z.string(),
  title: z.string().min(5).max(120),
  description: z.string().max(4000),
  status: z.enum(['new', 'in_progress', 'waiting_on_customer', 'resolved', 'closed']),
  priority: z.enum(['low', 'medium', 'high', 'urgent']),
  category: z.enum(['bug', 'access', 'question', 'feature_request']),
  customer: z.object({
    id: z.string(),
    name: z.string(),
    email: z.email(),
  }),
  assignee_id: z.string().nullable(),
  tags: z.array(z.string()),
  created_at: z.iso.datetime(),
  updated_at: z.iso.datetime(),
  due_at: z.iso.datetime().nullable(),
  escalation: z
    .object({
      reason: z.string(),
      escalated_by: z.string(),
      escalated_at: z.iso.datetime(),
    })
    .nullable(),
})

// Shared by the UI and the mock API: escalate / de-escalate reason (10-500 chars after trim).
export const escalationReasonSchema = z
  .string('Reason is required')
  .trim()
  .min(10, 'Reason must be at least 10 characters')
  .max(500, 'Reason must be at most 500 characters')

export type CaseDto = z.infer<typeof caseDtoSchema>

export const TRANSITIONS: Record<CaseDto['status'], CaseDto['status'][]> = {
  new: ['in_progress'],
  in_progress: ['waiting_on_customer', 'resolved'],
  waiting_on_customer: ['in_progress', 'resolved'],
  resolved: ['in_progress', 'closed'],
  closed: ['in_progress'],
}

export type Case = {
  id: string
  reference: string
  title: string
  description: string
  status: CaseDto['status']
  priority: CaseDto['priority']
  category: CaseDto['category']
  customer: CaseDto['customer']
  assigneeId: string | null
  tags: string[]
  createdAt: Date
  updatedAt: Date
  dueAt: Date | null
  escalation: { reason: string; escalatedBy: string; escalatedAt: Date } | null
}

// Badge tone per status: open work is a warning, finished work is success.
export const statusTone = {
  new: 'warning',
  in_progress: 'warning',
  waiting_on_customer: 'warning',
  resolved: 'success',
  closed: 'success',
} as const satisfies Record<CaseDto['status'], 'success' | 'warning' | 'danger'>

const OVERDUE_AFTER_MS = 24 * 60 * 60 * 1000

// Computed, never persisted: high/urgent cases still in `new` for more than 24h.
// `createdAt` is the "entered new" time because no status can transition back into `new`.
export function isOverdue(
  item: Pick<Case, 'status' | 'priority' | 'createdAt'>,
  now: Date = new Date(),
): boolean {
  return (
    item.status === 'new' &&
    (item.priority === 'high' || item.priority === 'urgent') &&
    now.getTime() - item.createdAt.getTime() > OVERDUE_AFTER_MS
  )
}

export function mapCaseDto(dto: unknown): Case {
  const parsed = caseDtoSchema.parse(dto)

  return {
    id: parsed.id,
    reference: parsed.reference,
    title: parsed.title,
    description: parsed.description,
    status: parsed.status,
    priority: parsed.priority,
    category: parsed.category,
    customer: parsed.customer,
    assigneeId: parsed.assignee_id,
    tags: parsed.tags,
    createdAt: new Date(parsed.created_at),
    updatedAt: new Date(parsed.updated_at),
    dueAt: parsed.due_at === null ? null : new Date(parsed.due_at),
    escalation: parsed.escalation && {
      reason: parsed.escalation.reason,
      escalatedBy: parsed.escalation.escalated_by,
      escalatedAt: new Date(parsed.escalation.escalated_at),
    },
  }
}
