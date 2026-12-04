// @vitest-environment jsdom

import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createElement } from 'react'
import type { ComponentProps } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter } from 'react-router'
import App from './App.tsx'

vi.mock('innovations-ui-kit', () => ({
  Select: ({
    label,
    children,
    ...props
  }: ComponentProps<'select'> & { label: string }) =>
    createElement('label', null, label, createElement('select', props, children)),
}))

afterEach(cleanup)

function renderApp() {
  render(
    <MemoryRouter>
      <App />
    </MemoryRouter>,
  )
}

const newCaseLink = () => screen.queryByRole('link', { name: 'New case' })
describe('App role switcher', () => {
  it('shows the New case link for the default agent role', () => {
    renderApp()

    expect(newCaseLink()).not.toBeNull()
  })

  it('hides the New case link for viewer and shows it for agent and admin', async () => {
    const user = userEvent.setup()
    renderApp()

    await user.selectOptions(screen.getByLabelText('Role'), 'viewer')
    expect(newCaseLink()).toBeNull()
    expect(screen.getByRole('link', { name: 'Cases' })).toBeTruthy()

    await user.selectOptions(screen.getByLabelText('Role'), 'admin')
    expect(newCaseLink()).not.toBeNull()

    await user.selectOptions(screen.getByLabelText('Role'), 'agent')
    expect(newCaseLink()).not.toBeNull()
  })
})
