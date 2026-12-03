import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import {
  Alert,
  Badge,
  Button,
  Checkbox,
  Pagination,
  Select,
  Table,
  TextField,
  type TableColumn,
  type TableSort,
} from 'innovations-ui-kit'
import { caseDtoSchema, isOverdue, mapCaseDto, statusTone, type Case } from '../model/case.ts'
import './CaseList.css'

const statusOptions = caseDtoSchema.shape.status.options
const priorityOptions = caseDtoSchema.shape.priority.options
const priorityTone = { low: 'success', medium: 'warning', high: 'danger', urgent: 'danger' } as const

function label(value: string) {
  const text = value.replace(/_/g, ' ')
  return text.charAt(0).toUpperCase() + text.slice(1)
}

function CaseList() {
  const [searchParams, setSearchParams] = useSearchParams()
  const [cases, setCases] = useState<Case[]>([])
  const [total, setTotal] = useState(0)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [retryCount, setRetryCount] = useState(0)
  const page = Number(searchParams.get('page') ?? 1)
  const pageSize = Number(searchParams.get('page_size') ?? 20)
  const pageCount = Math.max(1, Math.ceil(total / pageSize))

  function updateParam(key: string, value: string) {
    const next = new URLSearchParams(searchParams)
    if (value) {
      next.set(key, value)
    } else {
      next.delete(key)
    }
    if (key !== 'page') next.set('page', '1')
    setSearchParams(next, { replace: true })
  }

  // Sorting lives in the `sort` URL param ("field" asc, "-field" desc), which the API already supports.
  // The API sorts the rows, so the ui-kit Table runs in controlled mode and only reports the user's choice.
  const sortFields = { reference: 'reference', priority: 'priority', updatedAt: 'updated_at' } as const
  type SortKey = keyof typeof sortFields
  const currentSort = searchParams.get('sort') ?? ''
  const sortField = currentSort.replace(/^-/, '')
  const sortKey = (Object.keys(sortFields) as SortKey[]).find((key) => sortFields[key] === sortField)
  const tableSort: TableSort<Case> | null = sortKey
    ? { key: sortKey, direction: currentSort.startsWith('-') ? 'descending' : 'ascending' }
    : null

  function handleSortChange(next: TableSort<Case>) {
    const field = sortFields[next.key as SortKey]
    if (!field) return
    updateParam('sort', next.direction === 'descending' ? `-${field}` : field)
  }

  const columns: TableColumn<Case>[] = [
    {
      key: 'reference',
      header: 'Reference',
      sortable: true,
      render: (item) => <Link to={`/cases/${item.id}`}>{item.reference}</Link>,
    },
    { key: 'title', header: 'Title' },
    {
      key: 'status',
      header: 'Status',
      render: (item) => <Badge tone={statusTone[item.status]}>{label(item.status)}</Badge>,
    },
    {
      key: 'priority',
      header: 'Priority',
      sortable: true,
      render: (item) => (
        <>
          <Badge tone={priorityTone[item.priority]}>{label(item.priority)}</Badge>
          {item.escalation && <Badge tone="danger">Escalated</Badge>}
          {isOverdue(item) && <Badge tone="warning">Overdue</Badge>}
        </>
      ),
    },
    {
      key: 'updatedAt',
      header: 'Updated at',
      sortable: true,
      render: (item) =>
        (item.updatedAt > item.createdAt ? item.updatedAt : item.createdAt).toLocaleString(),
    },
  ]

  useEffect(() => {
    const controller = new AbortController()

    async function loadCases() {
      setLoading(true)
      setError('')

      try {
        const query = new URLSearchParams(searchParams)
        if (!query.has('page_size')) query.set('page_size', '20')

        const response = await fetch(`/api/cases?${query}`, { signal: controller.signal })
        if (!response.ok) throw new Error(`Failed to load cases (${response.status})`)

        const data: unknown = await response.json()
        if (
          typeof data !== 'object' ||
          data === null ||
          !('items' in data) ||
          !Array.isArray(data.items) ||
          !('total' in data) ||
          typeof data.total !== 'number'
        ) {
          throw new Error('Invalid cases response')
        }

        setCases(data.items.map(mapCaseDto))
        setTotal(data.total)
      } catch (caught) {
        if (caught instanceof DOMException && caught.name === 'AbortError') return
        setError(caught instanceof Error ? caught.message : 'Failed to load cases')
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    }

    loadCases()
    return () => controller.abort()
  }, [searchParams, retryCount])

  return (
    <div>
      <h2>Cases</h2>
      <div className="case-filters">
        <Select
          label="Status"
          placeholder="All"
          value={searchParams.get('status') ?? ''}
          onChange={(e) => updateParam('status', e.target.value)}
        >
          {statusOptions.map((value) => (
            <option key={value} value={value}>
              {label(value)}
            </option>
          ))}
        </Select>
        <Select
          label="Priority"
          placeholder="All"
          value={searchParams.get('priority') ?? ''}
          onChange={(e) => updateParam('priority', e.target.value)}
        >
          {priorityOptions.map((value) => (
            <option key={value} value={value}>
              {label(value)}
            </option>
          ))}
        </Select>
        <TextField
          label="Search cases"
          type="search"
          value={searchParams.get('q') ?? ''}
          onChange={(e) => updateParam('q', e.target.value)}
        />
        <Checkbox
          label="Escalated only"
          checked={searchParams.get('escalated') === 'true'}
          onChange={(e) => updateParam('escalated', e.target.checked ? 'true' : '')}
        />
      </div>
      {loading && (
        <div aria-busy="true">
          <p>Loading cases...</p>
          {[0, 1, 2, 3, 4].map((i) => (
            <div key={i} className="case-list__skeleton-row" aria-hidden="true" />
          ))}
        </div>
      )}
      {error && (
        <div>
          <Alert tone="danger">{error}</Alert>
          <Button variant="primary" onClick={() => setRetryCount((count) => count + 1)}>
            Retry
          </Button>
        </div>
      )}
      {!loading && !error && (
        <>
          <p>
            {total === 0
              ? 'No cases found'
              : `Showing ${(page - 1) * pageSize + 1}-${Math.min(page * pageSize, total)} of ${total} cases`}
          </p>
          <div className="case-list__scroll">
            <Table
              caption="Cases"
              columns={columns}
              rows={cases}
              getRowKey={(item) => item.id}
              sort={tableSort}
              onSortChange={handleSortChange}
              emptyMessage="No cases to display."
            />
          </div>
          <div aria-label="Case pagination" className="case-list__pagination">
            <Select
              label="Cases per page"
              className="case-list__page-size"
              value={String(pageSize)}
              onChange={(event) => updateParam('page_size', event.target.value)}
            >
              {[20, 50, 100].map((size) => (
                <option key={size} value={size}>
                  {size}
                </option>
              ))}
            </Select>
            <Pagination
              page={page}
              pageCount={pageCount}
              disabled={loading}
              onPageChange={(next) => updateParam('page', String(next))}
            />
          </div>
        </>
      )}
    </div>
  )
}

export default CaseList
