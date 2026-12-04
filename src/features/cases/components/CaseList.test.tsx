// @vitest-environment jsdom

import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createElement } from 'react'
import type { ComponentProps, ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter, Route, Routes } from 'react-router'
import type { Case, CaseDto } from '../model/case.ts'
import CaseList from './CaseList.tsx'

vi.mock('innovations-ui-kit', () => ({
  Alert: ({ children }: { children: string }) => createElement('p', { role: 'alert' }, children),
  Button: ({ children, ...props }: ComponentProps<'button'>) => createElement('button', props, children),
  Pagination: ({
    page,
    pageCount,
    disabled,
    onPageChange,
  }: {
    page: number
    pageCount: number
    disabled?: boolean
    onPageChange: (page: number) => void
  }) =>
    createElement(
      'nav',
      null,
      createElement('button', { disabled: disabled || page <= 1, onClick: () => onPageChange(page - 1) }, 'Previous'),
      createElement('span', null, `Page ${page} of ${pageCount}`),
      createElement('button', { disabled: disabled || page >= pageCount, onClick: () => onPageChange(page + 1) }, 'Next'),
    ),
  Table: ({
    columns,
    rows,
    getRowKey,
    sort,
    onSortChange,
    emptyMessage,
  }: {
    columns: {
      key: string
      header: string
      sortable?: boolean
      render?: (row: Case) => ReactNode
    }[]
    rows: Case[]
    getRowKey: (row: Case) => string
    sort: { key: string; direction: 'ascending' | 'descending' } | null
    onSortChange: (sort: { key: string; direction: 'ascending' | 'descending' }) => void
    emptyMessage?: string
  }) =>
    rows.length === 0
      ? createElement('p', null, emptyMessage)
      : createElement(
          'table',
          null,
          createElement(
            'thead',
            null,
              createElement(
                'tr',
                null,
                columns.map((column) => {
                  const isSorted = sort?.key === column.key
                  const header = column.sortable
                    ? createElement(
                        'button',
                        {
                          type: 'button',
                          onClick: () =>
                            onSortChange({
                              key: column.key,
                              direction:
                                isSorted && sort.direction === 'ascending'
                                  ? 'descending'
                                  : 'ascending',
                            }),
                        },
                        column.header,
                      )
                    : column.header

                  return createElement(
                    'th',
                    {
                      key: column.key,
                      'aria-sort': isSorted ? sort.direction : undefined,
                    },
                    header,
                  )
                }),
              ),
          ),
          createElement(
            'tbody',
            null,
            rows.map((row) =>
              createElement(
                'tr',
                { key: getRowKey(row) },
                columns.map((c) => createElement('td', { key: c.key }, c.render ? c.render(row) : String(row[c.key as keyof Case]))),
              ),
            ),
          ),
        ),
  Badge: ({ tone, children }: { tone: string; children: string }) =>
    createElement('span', { 'data-tone': tone }, children),
  TextField: ({
    label,
    ...props
  }: ComponentProps<'input'> & { label: string }) =>
    createElement('label', null, label, createElement('input', props)),
  Checkbox: ({ label, ...props }: ComponentProps<'input'> & { label: string }) =>
    createElement('label', null, label, createElement('input', { ...props, type: 'checkbox' })),
  Select: ({
    label,
    children,
    ...props
  }: ComponentProps<'select'> & { label: string }) =>
    createElement('label', null, label, createElement('select', props, children)),
}))

const caseDto: CaseDto = {
  id: 'case-101',
  reference: 'CF-101',
  title: 'Unable to open dashboard',
  description: 'The dashboard returns an error.',
  status: 'new',
  priority: 'high',
  category: 'bug',
  customer: {
    id: 'customer-1',
    name: 'Northwind Health',
    email: 'it@northwind.example',
  },
  assignee_id: null,
  tags: ['dashboard'],
  created_at: '2026-09-14T09:12:00Z',
  updated_at: '2026-09-15T10:30:00Z',
  due_at: null,
  escalation: null,
}

const fetchMock = vi.fn()

function jsonResponse(items: CaseDto[], total = items.length) {
  return {
    ok: true,
    json: async () => ({ items, total }),
  }
}

function renderCaseList(initialEntry = '/cases') {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <Routes>
        <Route path="*" element={<CaseList />} />
      </Routes>
    </MemoryRouter>,
  )
}

function expectLatestRequestToHave(params: Record<string, string>) {
  const [requestUrl] = fetchMock.mock.lastCall as [string]
  const search = new URL(requestUrl, window.location.origin).searchParams

  for (const [key, value] of Object.entries(params)) {
    expect(search.get(key)).toBe(value)
  }
}

beforeEach(() => {
  fetchMock.mockResolvedValue(jsonResponse([caseDto]))
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  vi.clearAllMocks()
})

describe('CaseList', () => {
  it('shows a loading message while cases are being fetched', () => {
    fetchMock.mockReturnValue(new Promise(() => {}))

    renderCaseList()

    expect(screen.getByText('Loading cases...')).toBeTruthy()
  })

  it('renders case details after loading', async () => {
    renderCaseList()

    expect(await screen.findByRole('link', { name: 'CF-101' })).toBeTruthy()
    expect(screen.getByText('Unable to open dashboard')).toBeTruthy()
    expect(
      screen.getByRole('cell', {
        name: new Date('2026-09-15T10:30:00Z').toLocaleString(),
      }),
    ).toBeTruthy()
    expect(screen.queryByText('Northwind Health')).toBeNull()
    // The priority cell also holds an Overdue badge now (fixture: high + new + old).
    expect(screen.getByRole('cell', { name: /^High/ }).querySelector('span')?.getAttribute('data-tone')).toBe('danger')
    expect(screen.getByRole('cell', { name: 'New' })).toBeTruthy()
  })

  it('updates the search query and resets to the first page', async () => {
    const user = userEvent.setup()
    renderCaseList('/cases?page=3')
    await user.type(screen.getByLabelText('Search cases'), 'dashboard')

    await waitFor(() => expectLatestRequestToHave({ q: 'dashboard', page: '1' }))
  })

  it('updates the status filter and resets to the first page', async () => {
    const user = userEvent.setup()
    renderCaseList('/cases?page=3')
    await user.selectOptions(screen.getByLabelText('Status'), 'in_progress')

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2))

    expectLatestRequestToHave({ status: 'in_progress', page: '1' })
  })

  it('updates the priority filter and resets to the first page', async () => {
    const user = userEvent.setup()
    renderCaseList('/cases?page=3')
    await user.selectOptions(screen.getByLabelText('Priority'), 'urgent')

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2))

    expectLatestRequestToHave({ priority: 'urgent', page: '1' })
  })

  it('updates the page size and resets to the first page', async () => {
    const user = userEvent.setup()
    renderCaseList('/cases?page=3')
    await user.selectOptions(await screen.findByLabelText('Cases per page'), '50')

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2))

    expectLatestRequestToHave({ page_size: '50', page: '1' })
  })

  it('sets escalated=true in the URL params and resets to the first page', async () => {
    const user = userEvent.setup()
    renderCaseList('/cases?page=3')
    await user.click(screen.getByLabelText('Escalated only'))

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2))

    expectLatestRequestToHave({ escalated: 'true', page: '1' })
  })

  it('initialises the checkbox from the URL and removes the param when unticked', async () => {
    const user = userEvent.setup()
    renderCaseList('/cases?escalated=true&page=2')
    const checkbox = screen.getByLabelText('Escalated only') as HTMLInputElement
    expect(checkbox.checked).toBe(true)

    await user.click(checkbox)

    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2))
    const [requestUrl] = fetchMock.mock.lastCall as [string]
    expect(new URL(requestUrl, window.location.origin).searchParams.has('escalated')).toBe(false)
  })

  it('shows Escalated and Overdue badges', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse([
        {
          ...caseDto,
          escalation: { reason: 'Customer is blocked', escalated_by: 'u-2', escalated_at: '2026-09-15T10:30:00Z' },
        },
        { ...caseDto, id: 'case-102', reference: 'CF-102', priority: 'low' },
      ]),
    )

    renderCaseList()
    await screen.findByRole('link', { name: 'CF-101' })

    // Row 1: high + new + old + escalated -> both badges. Row 2: low -> neither.
    expect(screen.getAllByText('Escalated')).toHaveLength(1)
    expect(screen.getAllByText('Overdue')).toHaveLength(1)
  })

  it('sorts a column ascending and descending via the URL', async () => {
    const user = userEvent.setup()
    renderCaseList('/cases?page=3')
    const header = () => screen.getByRole('button', { name: /^Priority/ })
    await screen.findByRole('link', { name: 'CF-101' })

    await user.click(header())
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2))
    expectLatestRequestToHave({ sort: 'priority', page: '1' })

    await user.click(header())
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3))
    expectLatestRequestToHave({ sort: '-priority' })

  })

  it('makes only Reference, Priority and Updated at sortable and reflects the sort', async () => {
    renderCaseList('/cases?sort=-updated_at')
    await screen.findByRole('link', { name: 'CF-101' })

    expect(screen.getByRole('columnheader', { name: /Updated at/ }).getAttribute('aria-sort')).toBe('descending')
    expect(screen.getByRole('columnheader', { name: /Reference/ }).getAttribute('aria-sort')).toBeNull()
    expect(screen.getByRole('columnheader', { name: 'Title' }).querySelector('button')).toBeNull()
    expect(screen.getByRole('columnheader', { name: 'Status' }).querySelector('button')).toBeNull()
  })

  it('renders all returned rows for a large list', async () => {
    const items = Array.from({ length: 1000 }, (_, i) => ({
      ...caseDto,
      id: `case-${i + 1}`,
      reference: `CF-${i + 1}`,
    }))
    fetchMock.mockResolvedValue(jsonResponse(items))

    const { container } = renderCaseList()

    expect(await screen.findByRole('link', { name: 'CF-1' })).toBeTruthy()
    expect(await screen.findByRole('link', { name: 'CF-1000' })).toBeTruthy()
    expect(container.querySelectorAll('tbody tr')).toHaveLength(1000)
  })

  it('shows an error when the cases request fails', async () => {
    fetchMock.mockResolvedValue({
      ok: false,
      status: 500,
    })

    renderCaseList()

    expect((await screen.findByRole('alert')).textContent).toContain(
      'Failed to load cases (500)',
    )
  })

  it('retries the request when Retry is clicked', async () => {
    const user = userEvent.setup()
    fetchMock.mockResolvedValueOnce({ ok: false, status: 500 })

    renderCaseList()

    await user.click(await screen.findByRole('button', { name: 'Retry' }))

    expect(await screen.findByRole('link', { name: 'CF-101' })).toBeTruthy()
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(screen.queryByRole('alert')).toBeNull()
  })
})
