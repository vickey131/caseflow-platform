import { useEffect, useState } from 'react'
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

type Customer = {
  id: string
  name: string
  email: string
}

function CaseCreate() {
  const { role } = useOutletContext<AppContext>()
  const navigate = useNavigate()
  const [customers, setCustomers] = useState<Customer[]>([])
  const [loadingCustomers, setLoadingCustomers] = useState(true)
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

  useEffect(() => {
    const controller = new AbortController()

    // Cancel the request if the form unmounts before customers finish loading.
    async function loadCustomers() {
      setLoadingCustomers(true)
      try {
        const response = await fetch('/api/customers', { signal: controller.signal })
        if (!response.ok) throw new Error(`Failed to load customers (${response.status})`)

        const data: unknown = await response.json()
        if (!Array.isArray(data)) throw new Error('Invalid customers response')
        setCustomers(data as Customer[])
      } catch (caught) {
        if (caught instanceof DOMException && caught.name === 'AbortError') return
        setError(caught instanceof Error ? caught.message : 'Failed to load customers')
      } finally {
        if (!controller.signal.aborted) setLoadingCustomers(false)
      }
    }

    void loadCustomers()
    return () => controller.abort()
  }, [])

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
      <Select
        label="Customer"
        placeholder={loadingCustomers ? 'Loading customers...' : 'Select customer'}
        required
        value={values.customer_id}
        error={fieldErrors.customer_id}
        onChange={(e) => setValues({ ...values, customer_id: e.target.value })}
        disabled={loadingCustomers}
      >
        {customers.map((customer) => (
          <option key={customer.id} value={customer.id}>
            {customer.name} ({customer.id})
          </option>
        ))}
      </Select>
      <Button onClick={() => submit()} disabled={submitting}>
        Create case
      </Button>
      {error && <Alert tone="danger">{error}</Alert>}
    </div>
  )
}

export default CaseCreate
