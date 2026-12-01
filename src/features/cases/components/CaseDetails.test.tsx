// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { createElement } from 'react'
import type { ComponentProps } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter, Route, Routes } from 'react-router'
import type { Role } from '../model/permissions.ts'
import type { CaseDto } from '../model/case.ts'
import CaseDetails from './CaseDetails.tsx'

vi.mock('innovations-ui-kit', () => ({
  Badge: ({ children }: { children: string }) => createElement('span', null, children),
  Button: ({ children, ...props }: ComponentProps<'button'>) =>
    createElement('button', props, children),
  Select: ({ label, children, ...props }: ComponentProps<'select'> & { label: string }) =>
    createElement('label', null, label, createElement('select', props, children)),
}))

let role: Role = 'agent'
vi.mock('react-router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react-router')>()),
  useOutletContext: () => ({ role }),
}))

const caseDto: CaseDto = {
  id: 'c-1',
  reference: 'CF-101',
  title: 'Unable to open dashboard',
  description: 'The dashboard returns an error.',
  status: 'new',
  priority: 'high',
  category: 'bug',
  customer: { id: 'cust-1', name: 'Northwind Health', email: 'it@northwind.example' },
  assignee_id: null,
  tags: ['dashboard'],
  created_at: '2026-09-14T09:12:00Z',
  updated_at: '2026-09-15T10:30:00Z',
  due_at: null,
}

const fetchMock = vi.fn()

function renderDetails() {
  render(
    <MemoryRouter initialEntries={['/cases/c-1']}>
      <Routes>
        <Route path="/cases/:id" element={<CaseDetails />} />
      </Routes>
    </MemoryRouter>,
  )
}

beforeEach(() => {
  role = 'agent'
  fetchMock.mockResolvedValue({ ok: true, json: async () => caseDto })
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

describe('CaseDetails', () => {
  it('shows the case details', async () => {
    renderDetails()

    expect(await screen.findByRole('heading', { name: 'Unable to open dashboard' })).toBeTruthy()
    expect(screen.getByText('Northwind Health (it@northwind.example)')).toBeTruthy()
    expect(screen.getByText('The dashboard returns an error.')).toBeTruthy()
  })

  it('shows an error when the case is not found', async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 404 })

    renderDetails()

    expect((await screen.findByRole('alert')).textContent).toBe('Case not found')
  })

  it('lets an agent move a new case to in progress via PATCH', async () => {
    renderDetails()
    fireEvent.change(await screen.findByLabelText('Change status'), {
      target: { value: 'in_progress' },
    })
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({ ...caseDto, status: 'in_progress' }),
    })
    fireEvent.click(screen.getByRole('button', { name: 'Update status' }))

    expect(await screen.findByText('Status: In progress')).toBeTruthy()
    const [url, init] = fetchMock.mock.lastCall as [string, RequestInit]
    expect(url).toBe('/api/cases/c-1')
    expect(init.method).toBe('PATCH')
    expect(init.body).toBe(JSON.stringify({ status: 'in_progress' }))
  })

  it('hides status controls from a viewer', async () => {
    role = 'viewer'

    renderDetails()

    await screen.findByRole('heading', { name: 'Unable to open dashboard' })
    expect(screen.queryByLabelText('Change status')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Update status' })).toBeNull()
  })

  it('offers close only to an admin on a resolved case', async () => {
    fetchMock.mockResolvedValue({ ok: true, json: async () => ({ ...caseDto, status: 'resolved' }) })

    renderDetails()
    await screen.findByRole('heading', { name: 'Unable to open dashboard' })
    expect(screen.queryByLabelText('Change status')).toBeNull()

    cleanup()
    role = 'admin'
    renderDetails()
    const options = [...(await screen.findByLabelText('Change status')).querySelectorAll('option')]
    expect(options.map((o) => o.value)).toEqual(['in_progress', 'closed'])
  })
})
