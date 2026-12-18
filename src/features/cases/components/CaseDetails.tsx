import { useEffect, useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { useOutletContext, useParams } from 'react-router'
import { Alert, Badge, Button, Select, TextField } from 'innovations-ui-kit'
import type { AppContext } from '../../../App.tsx'
import { escalationReasonSchema, isOverdue, mapCaseDto, statusTone, TRANSITIONS, type Case } from '../model/case.ts'
import { can, canTransition, type Role } from '../model/permissions.ts'
import './CaseDetails.css'

// Mock-only identity: the seeded user for each simulated role (see the mock API's users).
const MOCK_USER_ID: Record<Role, string> = { viewer: 'u-4', agent: 'u-2', admin: 'u-1' }

const priorityTone = { low: 'success', medium: 'warning', high: 'danger', urgent: 'danger' } as const

function label(value: string) {
  const text = value.replace(/_/g, ' ')
  return text.charAt(0).toUpperCase() + text.slice(1)
}

// Parses the mock API's { error: { message, fields } } body; undefined when there is none.
async function readApiError(response: Response) {
  try {
    const body: unknown = await response.json()
    return (body as { error?: { message?: string; fields?: Record<string, string> } }).error
  } catch {
    return undefined
  }
}

type Draft = Pick<Case, 'title' | 'description' | 'priority' | 'category'>

function CaseDetails() {
  const { id } = useParams()
  const { role } = useOutletContext<AppContext>()
  const [item, setItem] = useState<Case | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [nextStatus, setNextStatus] = useState('')
  const [saving, setSaving] = useState(false)
  const [updateError, setUpdateError] = useState('')
  const [reason, setReason] = useState('')
  const [reasonError, setReasonError] = useState('')
  const [escalationError, setEscalationError] = useState('')
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState<Draft>({ title: '', description: '', priority: 'medium', category: 'bug' })
  const [editErrors, setEditErrors] = useState<Record<string, string>>({})
  const [editError, setEditError] = useState('')

  useEffect(() => {
    const controller = new AbortController()

    async function load() {
      setLoading(true)
      setError('')
      try {
        const response = await fetch(`/api/cases/${id}`, { signal: controller.signal })
        if (!response.ok) {
          throw new Error(response.status === 404 ? 'Case not found' : `Failed to load case (${response.status})`)
        }
        setItem(mapCaseDto(await response.json()))
      } catch (caught) {
        if (caught instanceof DOMException && caught.name === 'AbortError') return
        setError(caught instanceof Error ? caught.message : 'Failed to load case')
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    }

    load()
    return () => controller.abort()
  }, [id])

  // Optimistic status update: onMutate shows the new status and snapshots the previous one,
  // onError restores it for HTTP and network failures. isPending replaces the manual saving flag.
  const statusMutation = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: string }) => {
      const response = await fetch(`/api/cases/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      })
      if (!response.ok) {
        const apiError = await readApiError(response)
        throw new Error(apiError?.message ?? `Failed to update status (${response.status})`)
      }
      return mapCaseDto(await response.json())
    },
    onMutate: ({ status }) => {
      const previousStatus = item?.status
      setUpdateError('')
      setNextStatus('')
      setItem((current) => current && { ...current, status: status as Case['status'] })
      return { previousStatus }
    },
    onError: (caught, _variables, context) => {
      const previousStatus = context?.previousStatus
      if (previousStatus) setItem((current) => current && { ...current, status: previousStatus })
      setUpdateError(caught instanceof Error ? caught.message : 'Failed to update status')
    },
    onSuccess: (updated) => setItem(updated),
  })

  function updateStatus() {
    if (!item || !nextStatus) return
    statusMutation.mutate({ id: item.id, status: nextStatus })
  }

  function startEdit() {
    if (!item) return
    setDraft({ title: item.title, description: item.description, priority: item.priority, category: item.category })
    setEditErrors({})
    setEditError('')
    setEditing(true)
  }

  // Not optimistic: the form stays open with the entered values until the API confirms.
  async function saveEdit() {
    if (!item) return
    const changes = Object.fromEntries(
      Object.entries(draft).filter(([key, value]) => value !== item[key as keyof typeof draft]),
    )
    if (Object.keys(changes).length === 0) {
      setEditing(false)
      return
    }
    setSaving(true)
    setEditErrors({})
    setEditError('')
    try {
      const response = await fetch(`/api/cases/${item.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(changes),
      })
      if (!response.ok) {
        const apiError = await readApiError(response)
        if (apiError?.fields) setEditErrors(apiError.fields)
        setEditError(apiError?.message ?? `Failed to save case (${response.status})`)
        return
      }
      setItem(mapCaseDto(await response.json()))
      setEditing(false)
    } catch (caught) {
      setEditError(caught instanceof Error ? caught.message : 'Failed to save case')
    } finally {
      setSaving(false)
    }
  }

  // Escalation errors are parsed locally from the { error: { message, fields } } body.
  async function submitEscalation(action: 'escalate' | 'deescalate') {
    if (!item) return
    const checked = escalationReasonSchema.safeParse(reason)
    if (!checked.success) {
      setReasonError(checked.error.issues[0].message)
      return
    }
    setSaving(true)
    setReasonError('')
    setEscalationError('')
    try {
      const response = await fetch(`/api/cases/${item.id}/escalation`, {
        method: action === 'escalate' ? 'POST' : 'DELETE',
        headers: { 'Content-Type': 'application/json', 'x-mock-role': role, 'x-mock-user': MOCK_USER_ID[role] },
        body: JSON.stringify({ reason: checked.data }),
      })
      if (!response.ok) {
        const body: unknown = await response.json().catch(() => undefined)
        const apiError = (body as { error?: { message?: string; fields?: { reason?: string } } } | undefined)?.error
        if (apiError?.fields?.reason) setReasonError(apiError.fields.reason)
        else setEscalationError(apiError?.message ?? `Failed to ${action} case (${response.status})`)
        return
      }
      setItem(mapCaseDto(await response.json()))
      setReason('')
    } catch (caught) {
      setEscalationError(caught instanceof Error ? caught.message : `Failed to ${action} case`)
    } finally {
      setSaving(false)
    }
  }

  if (loading) return <p aria-busy="true">Loading case...</p>
  if (error || !item) return <Alert tone="danger">{error || 'Case not found'}</Alert>

  const allowed = TRANSITIONS[item.status].filter((to) => canTransition({ role }, item.status, to))

  return (
    <div className="case-details">
      <header className="case-details__header">
        <p className="case-details__reference">{item.reference}</p>
        <h2>{item.title}</h2>
        <div className="case-details__badges">
          <Badge tone={statusTone[item.status]}>Status: {label(item.status)}</Badge>
          <Badge tone={priorityTone[item.priority]}>{label(item.priority)}</Badge>
          {item.escalation && <Badge tone="danger">Escalated</Badge>}
          {isOverdue(item) && <Badge tone="warning">Overdue</Badge>}
        </div>
      </header>

      {can({ role }, 'edit', item) &&
        (editing ? (
          <section className="case-details__actions" aria-label="Edit case">
            <TextField
              label="Title"
              value={draft.title}
              error={editErrors.title}
              onChange={(e) => setDraft({ ...draft, title: e.target.value })}
            />
            <TextField
              label="Description"
              value={draft.description}
              error={editErrors.description}
              onChange={(e) => setDraft({ ...draft, description: e.target.value })}
            />
            <Select
              label="Priority"
              value={draft.priority}
              onChange={(e) => setDraft({ ...draft, priority: e.target.value as Case['priority'] })}
            >
              {['low', 'medium', 'high', 'urgent'].map((value) => (
                <option key={value} value={value}>
                  {label(value)}
                </option>
              ))}
            </Select>
            <Select
              label="Category"
              value={draft.category}
              onChange={(e) => setDraft({ ...draft, category: e.target.value as Case['category'] })}
            >
              {['bug', 'access', 'question', 'feature_request'].map((value) => (
                <option key={value} value={value}>
                  {label(value)}
                </option>
              ))}
            </Select>
            <Button onClick={() => saveEdit()} disabled={saving}>
              Save
            </Button>
            <Button onClick={() => setEditing(false)} disabled={saving}>
              Cancel
            </Button>
          </section>
        ) : (
          <section className="case-details__actions" aria-label="Edit">
            <Button onClick={startEdit}>Edit</Button>
          </section>
        ))}
      {editError && <Alert tone="danger">{editError}</Alert>}

      {allowed.length > 0 && (
        <section className="case-details__actions" aria-label="Update status">
          <Select
            label="Change status"
            placeholder="Select status"
            value={nextStatus}
            onChange={(e) => setNextStatus(e.target.value)}
          >
            {allowed.map((to) => (
              <option key={to} value={to}>
                {label(to)}
              </option>
            ))}
          </Select>
          <Button onClick={updateStatus} disabled={!nextStatus || saving || statusMutation.isPending}>
            Update status
          </Button>
        </section>
      )}
      {updateError && <Alert tone="danger">{updateError}</Alert>}

      {(can({ role }, 'escalate', item) || can({ role }, 'deescalate', item)) && (
        <section className="case-details__actions" aria-label="Escalation">
          <TextField
            label="Escalation reason"
            hint="10-500 characters"
            value={reason}
            error={reasonError || undefined}
            onChange={(e) => setReason(e.target.value)}
          />
          {can({ role }, 'escalate', item) && (
            <Button className="case-details__action-button" onClick={() => submitEscalation('escalate')} disabled={saving}>
              Escalate
            </Button>
          )}
          {can({ role }, 'deescalate', item) && (
            <Button className="case-details__action-button" onClick={() => submitEscalation('deescalate')} disabled={saving}>
              De-escalate
            </Button>
          )}
        </section>
      )}
      {escalationError && <Alert tone="danger">{escalationError}</Alert>}

      <div className="case-details__grid">
        <section>
          <h3>Overview</h3>
          <dl>
            <dt>Customer</dt>
            <dd>
              {item.customer.name} ({item.customer.email})
            </dd>
            <dt>Category</dt>
            <dd>{label(item.category)}</dd>
            <dt>Assignee</dt>
            <dd>{item.assigneeId ?? 'Unassigned'}</dd>
            <dt>Tags</dt>
            <dd>{item.tags.length ? item.tags.join(', ') : 'None'}</dd>
          </dl>
        </section>
        <section>
          <h3>Dates</h3>
          <dl>
            <dt>Created</dt>
            <dd>{item.createdAt.toLocaleString()}</dd>
            <dt>Updated</dt>
            <dd>{item.updatedAt.toLocaleString()}</dd>
            <dt>Due</dt>
            <dd>{item.dueAt ? item.dueAt.toLocaleString() : 'None'}</dd>
          </dl>
        </section>
      </div>

      <section>
        <h3>Description</h3>
        <p>{item.description}</p>
      </section>
    </div>
  )
}

export default CaseDetails
