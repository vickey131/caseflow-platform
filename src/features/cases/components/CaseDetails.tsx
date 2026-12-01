import { useEffect, useState } from 'react'
import { useOutletContext, useParams } from 'react-router'
import { Badge, Button, Select } from 'innovations-ui-kit'
import type { AppContext } from '../../../App.tsx'
import { mapCaseDto, TRANSITIONS, type Case } from '../model/case.ts'
import { canTransition } from '../model/permissions.ts'
import './CaseDetails.css'

const priorityTone = { low: 'success', medium: 'warning', high: 'danger', urgent: 'danger' } as const

function label(value: string) {
  const text = value.replace(/_/g, ' ')
  return text.charAt(0).toUpperCase() + text.slice(1)
}

function CaseDetails() {
  const { id } = useParams()
  const { role } = useOutletContext<AppContext>()
  const [item, setItem] = useState<Case | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [nextStatus, setNextStatus] = useState('')
  const [saving, setSaving] = useState(false)
  const [updateError, setUpdateError] = useState('')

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

    void load()
    return () => controller.abort()
  }, [id])

  async function updateStatus() {
    if (!item || !nextStatus) return
    setSaving(true)
    setUpdateError('')
    try {
      const response = await fetch(`/api/cases/${item.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: nextStatus }),
      })
      if (!response.ok) throw new Error(`Failed to update status (${response.status})`)
      setItem(mapCaseDto(await response.json()))
      setNextStatus('')
    } catch (caught) {
      setUpdateError(caught instanceof Error ? caught.message : 'Failed to update status')
    } finally {
      setSaving(false)
    }
  }

  if (loading) return <p aria-busy="true">Loading case...</p>
  if (error || !item) return <p role="alert">{error || 'Case not found'}</p>

  const allowed = TRANSITIONS[item.status].filter((to) => canTransition({ role }, item.status, to))

  return (
    <div className="case-details">
      <header className="case-details__header">
        <p className="case-details__reference">{item.reference}</p>
        <h2>{item.title}</h2>
        <div className="case-details__badges">
          <span>Status: {label(item.status)}</span>
          <Badge tone={priorityTone[item.priority]}>{label(item.priority)}</Badge>
        </div>
      </header>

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
          <Button onClick={() => void updateStatus()} disabled={!nextStatus || saving}>
            Update status
          </Button>
        </section>
      )}
      {updateError && <p role="alert">{updateError}</p>}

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
