import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { useVirtualizer } from '@tanstack/react-virtual'
import { Badge, Checkbox, Select, TextField } from 'innovations-ui-kit'
import { caseDtoSchema, isOverdue, mapCaseDto, type Case } from '../model/case.ts'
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
  const [scrollElement, setScrollElement] = useState<HTMLDivElement | null>(null)
  const rowVirtualizer = useVirtualizer({
    count: cases.length,
    getScrollElement: () => scrollElement,
    estimateSize: () => 41,
    overscan: 8,
    initialRect: { width: 800, height: 600 },
  })
  const virtualRows = rowVirtualizer.getVirtualItems()
  const paddingTop = virtualRows.length > 0 ? virtualRows[0].start : 0
  const paddingBottom =
    virtualRows.length > 0
      ? rowVirtualizer.getTotalSize() - virtualRows[virtualRows.length - 1].end
      : 0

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
  // Cycle per column: none -> ascending -> descending -> back to the default order.
  const currentSort = searchParams.get('sort') ?? ''
  function nextSort(field: string) {
    if (currentSort === field) return `-${field}`
    if (currentSort === `-${field}`) return ''
    return field
  }
  function sortHeader(field: string, title: string) {
    const direction = currentSort === field ? 'ascending' : currentSort === `-${field}` ? 'descending' : 'none'
    return (
      <th aria-sort={direction}>
        <button type="button" className="case-list__sort" onClick={() => updateParam('sort', nextSort(field))}>
          {title}
          {direction === 'ascending' ? ' ↑' : direction === 'descending' ? ' ↓' : ' ⇅'}
        </button>
      </th>
    )
  }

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

    void loadCases()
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
          <p role="alert">{error}</p>
          <button type="button" onClick={() => setRetryCount((count) => count + 1)}>
            Retry
          </button>
        </div>
      )}
      {!loading && !error && (
        <>
          <p>
            {total === 0
              ? 'No cases found'
              : `Showing ${(page - 1) * pageSize + 1}-${Math.min(page * pageSize, total)} of ${total} cases`}
          </p>
          {cases.length === 0 ? (
            <p>No cases to display.</p>
          ) : (
            <div className="case-list__scroll" ref={setScrollElement}>
              <table className="case-list__table">
                <thead>
                  <tr>
                    {sortHeader('reference', 'Reference')}
                    <th>Title</th>
                    <th>Status</th>
                    {sortHeader('priority', 'Priority')}
                    {sortHeader('updated_at', 'Updated at')}
                  </tr>
                </thead>
                <tbody>
                  {paddingTop > 0 && <tr aria-hidden="true" style={{ height: paddingTop }} />}
                  {virtualRows.map((row) => {
                    const item = cases[row.index]
                    return (
                      <tr key={item.id} data-index={row.index}>
                        <td>
                          <Link to={`/cases/${item.id}`}>{item.reference}</Link>
                        </td>
                        <td>{item.title}</td>
                        <td>{label(item.status)}</td>
                        <td>
                          <Badge tone={priorityTone[item.priority]}>{label(item.priority)}</Badge>
                          {item.escalation && <Badge tone="danger">Escalated</Badge>}
                          {isOverdue(item) && <Badge tone="warning">Overdue</Badge>}
                        </td>
                        <td>
                          {item.updatedAt > item.createdAt
                            ? item.updatedAt.toLocaleString()
                            : item.createdAt.toLocaleString()}
                        </td>
                      </tr>
                    )
                  })}
                  {paddingBottom > 0 && <tr aria-hidden="true" style={{ height: paddingBottom }} />}
                </tbody>
              </table>
            </div>
          )}
          <div aria-label="Case pagination">
            <label>
              Cases per page
              <select
                value={pageSize}
                onChange={(event) => updateParam('page_size', event.target.value)}
              >
                {[20, 50, 100].map((size) => (
                  <option key={size} value={size}>
                    {size}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              onClick={() => updateParam('page', String(page - 1))}
              disabled={loading || page <= 1}
            >
              Previous
            </button>
            <span>
              Page {page} of {pageCount}
            </span>
            <button
              type="button"
              onClick={() => updateParam('page', String(page + 1))}
              disabled={loading || page >= pageCount}
            >
              Next
            </button>
          </div>
        </>
      )}
    </div>
  )
}

export default CaseList
