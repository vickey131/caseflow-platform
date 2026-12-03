import { useState } from 'react'
import { useNavigate, useOutletContext } from 'react-router'
import { Alert, Button, Select, TextField } from 'innovations-ui-kit'
import type { AppContext } from '../../../App.tsx'
import { can } from '../model/permissions.ts'

const priorities = ['low', 'medium', 'high', 'urgent']
const categories = ['bug', 'access', 'question', 'feature_request']

function label(value: string) {
  const text = value.replace(/_/g, ' ')
  return text.charAt(0).toUpperCase() + text.slice(1)
}

function CaseCreate() {
  const { role } = useOutletContext<AppContext>()
  const navigate = useNavigate()
  const [values, setValues] = useState({
    title: '',
    description: '',
    priority: 'medium',
    category: 'bug',
    customer_id: '',
  })
  const [submitting, setSubmitting] = useState(false)
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({})
  const [error, setError] = useState('')

  if (!can({ role }, 'create')) return <Alert tone="danger">You do not have permission to create cases.</Alert>

  async function submit() {
    if (submitting) return
    setSubmitting(true)
    setFieldErrors({})
    setError('')
    try {
      const response = await fetch('/api/cases', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(values),
      })
      if (!response.ok) {
        const body: unknown = await response.json().catch(() => undefined)
        const apiError = (body as { error?: { message?: string; fields?: Record<string, string> } } | undefined)?.error
        if (apiError?.fields) setFieldErrors(apiError.fields)
        setError(apiError?.message ?? `Failed to create case (${response.status})`)
        return
      }
      const created = (await response.json()) as { id: string }
      navigate(`/cases/${created.id}`)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Failed to create case')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div>
      <h2>Create case</h2>
      <TextField
        label="Title"
        required
        value={values.title}
        error={fieldErrors.title}
        onChange={(e) => setValues({ ...values, title: e.target.value })}
      />
      <TextField
        label="Description"
        value={values.description}
        error={fieldErrors.description}
        onChange={(e) => setValues({ ...values, description: e.target.value })}
      />
      <Select label="Priority" value={values.priority} onChange={(e) => setValues({ ...values, priority: e.target.value })}>
        {priorities.map((value) => (
          <option key={value} value={value}>
            {label(value)}
          </option>
        ))}
      </Select>
      <Select label="Category" value={values.category} onChange={(e) => setValues({ ...values, category: e.target.value })}>
        {categories.map((value) => (
          <option key={value} value={value}>
            {label(value)}
          </option>
        ))}
      </Select>
      <TextField
        label="Customer ID"
        value={values.customer_id}
        error={fieldErrors.customer_id}
        onChange={(e) => setValues({ ...values, customer_id: e.target.value })}
      />
      <Button onClick={() => submit()} disabled={submitting}>
        Create case
      </Button>
      {error && <Alert tone="danger">{error}</Alert>}
    </div>
  )
}

export default CaseCreate
