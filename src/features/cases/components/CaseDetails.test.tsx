// @vitest-environment jsdom

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createElement } from 'react'
import type { ComponentProps } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter, Route, Routes } from 'react-router'
import type { Role } from '../model/permissions.ts'
import type { CaseDto } from '../model/case.ts'
import CaseDetails from './CaseDetails.tsx'

vi.mock('innovations-ui-kit', () => ({
  Alert: ({ children }: { children: string }) => createElement('p', { role: 'alert' }, children),
  Badge: ({ children }: { children: string }) => createElement('span', null, children),
  Button: ({ children, ...props }: ComponentProps<'button'>) =>
    createElement('button', props, children),
  Select: ({ label, children, ...props }: ComponentProps<'select'> & { label: string }) =>
    createElement('label', null, label, createElement('select', props, children)),
  TextField: ({
    label,
    error,
    ...props
  }: ComponentProps<'input'> & { label: string; error?: string }) =>
    createElement('label', null, label, createElement('input', props), error && createElement('span', null, error)),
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
  escalation: null,
}

const fetchMock = vi.fn()

function renderDetails() {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={['/cases/c-1']}>
        <Routes>
          <Route path="/cases/:id" element={<CaseDetails />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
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
    const user = userEvent.setup()
    renderDetails()
    await user.selectOptions(await screen.findByLabelText('Change status'), 'in_progress')
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({ ...caseDto, status: 'in_progress' }),
    })
    await user.click(screen.getByRole('button', { name: 'Update status' }))

    expect(await screen.findByText('Status: In progress')).toBeTruthy()
    const [url, init] = fetchMock.mock.lastCall as [string, RequestInit]
    expect(url).toBe('/api/cases/c-1')
    expect(init.method).toBe('PATCH')
    expect(init.body).toBe(JSON.stringify({ status: 'in_progress' }))
  })

  it('applies the status optimistically in onMutate', async () => {
    const user = userEvent.setup()
    renderDetails()
    await user.selectOptions(await screen.findByLabelText('Change status'), 'in_progress')
    fetchMock.mockReturnValue(new Promise(() => undefined))

    await user.click(screen.getByRole('button', { name: 'Update status' }))

    expect(screen.getByText('Status: In progress')).toBeTruthy()
  })

  it('restores the previous status when an optimistic PATCH fails', async () => {
    const user = userEvent.setup()
    renderDetails()
    await user.selectOptions(await screen.findByLabelText('Change status'), 'in_progress')
    fetchMock.mockResolvedValue({
      ok: false,
      status: 409,
      json: async () => ({ error: { message: 'Status update rejected' } }),
    })

    await user.click(screen.getByRole('button', { name: 'Update status' }))

    expect(await screen.findByText('Status update rejected')).toBeTruthy()
    expect(await screen.findByText('Status: New')).toBeTruthy()
  })

  it('hides status controls from a viewer', async () => {
    role = 'viewer'

    renderDetails()

    await screen.findByRole('heading', { name: 'Unable to open dashboard' })
    expect(screen.queryByLabelText('Change status')).toBeNull()
    expect(screen.queryByRole('button', { name: 'Update status' })).toBeNull()
  })

  describe('escalation', () => {
    const reason = 'Customer is blocked by this'
    const escalatedDto = {
      ...caseDto,
      escalation: { reason, escalated_by: 'u-2', escalated_at: '2026-09-16T08:00:00Z' },
    }

    it('lets an agent escalate with a valid reason and sends the role header', async () => {
      const user = userEvent.setup()
      renderDetails()
      await user.type(await screen.findByLabelText('Escalation reason'), reason)
      expect(screen.queryByRole('button', { name: 'De-escalate' })).toBeNull()
      fetchMock.mockResolvedValue({ ok: true, json: async () => escalatedDto })
      await user.click(screen.getByRole('button', { name: 'Escalate' }))

      expect(await screen.findByText('Escalated')).toBeTruthy()
      const [url, init] = fetchMock.mock.lastCall as [string, RequestInit]
      expect(url).toBe('/api/cases/c-1/escalation')
      expect(init.method).toBe('POST')
      expect(init.headers).toMatchObject({ 'x-mock-role': 'agent', 'x-mock-user': 'u-2' })
      expect(init.body).toBe(JSON.stringify({ reason }))
      expect(screen.queryByRole('button', { name: 'Escalate' })).toBeNull()
    })

    it('rejects a short reason without calling the API', async () => {
      const user = userEvent.setup()
      renderDetails()
      await user.type(await screen.findByLabelText('Escalation reason'), 'too short')
      await user.click(screen.getByRole('button', { name: 'Escalate' }))

      expect(await screen.findByText('Reason must be at least 10 characters')).toBeTruthy()
      expect(fetchMock).toHaveBeenCalledTimes(1) // only the initial load
    })

    it('shows the server error message from the response body', async () => {
      const user = userEvent.setup()
      renderDetails()
      await user.type(await screen.findByLabelText('Escalation reason'), reason)
      fetchMock.mockResolvedValue({
        ok: false,
        status: 409,
        json: async () => ({ error: { code: 'invalid_state', message: 'Case is already escalated' } }),
      })
      await user.click(screen.getByRole('button', { name: 'Escalate' }))

      expect((await screen.findByRole('alert')).textContent).toBe('Case is already escalated')
    })

    it('offers De-escalate only to an admin on an escalated case', async () => {
      fetchMock.mockResolvedValue({ ok: true, json: async () => escalatedDto })

      renderDetails()
      await screen.findByRole('heading', { name: 'Unable to open dashboard' })
      expect(screen.queryByLabelText('Escalation reason')).toBeNull() // agent: nothing to do
      cleanup()

      role = 'admin'
      const user = userEvent.setup()
      renderDetails()
      await user.type(await screen.findByLabelText('Escalation reason'), reason)
      expect(screen.queryByRole('button', { name: 'Escalate' })).toBeNull()
      fetchMock.mockResolvedValue({ ok: true, json: async () => caseDto })
      await user.click(screen.getByRole('button', { name: 'De-escalate' }))

      await waitFor(() => expect(screen.queryByText('Escalated')).toBeNull())
      const [url, init] = fetchMock.mock.lastCall as [string, RequestInit]
      expect(url).toBe('/api/cases/c-1/escalation')
      expect(init.method).toBe('DELETE')
      expect(init.headers).toMatchObject({ 'x-mock-role': 'admin', 'x-mock-user': 'u-1' })
      expect(init.body).toBe(JSON.stringify({ reason }))
    })

    it('hides escalation actions from a viewer but still shows the badge', async () => {
      role = 'viewer'
      fetchMock.mockResolvedValue({ ok: true, json: async () => escalatedDto })

      renderDetails()

      expect(await screen.findByText('Escalated')).toBeTruthy()
      expect(screen.queryByLabelText('Escalation reason')).toBeNull()
      expect(screen.queryByRole('button', { name: 'Escalate' })).toBeNull()
      expect(screen.queryByRole('button', { name: 'De-escalate' })).toBeNull()
    })

    it('does not offer escalation on a closed case', async () => {
      fetchMock.mockResolvedValue({ ok: true, json: async () => ({ ...caseDto, status: 'closed' }) })

      renderDetails()

      await screen.findByRole('heading', { name: 'Unable to open dashboard' })
      expect(screen.queryByRole('button', { name: 'Escalate' })).toBeNull()
    })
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
