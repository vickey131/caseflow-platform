// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from '@testing-library/react'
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
const chooseRole = (role: string) =>
  fireEvent.change(screen.getByLabelText('Role'), { target: { value: role } })

describe('App role switcher', () => {
  it('shows the New case link for the default agent role', () => {
    renderApp()

    expect(newCaseLink()).not.toBeNull()
  })

  it('hides the New case link for viewer and shows it for agent and admin', () => {
    renderApp()

    chooseRole('viewer')
    expect(newCaseLink()).toBeNull()
    expect(screen.getByRole('link', { name: 'Cases' })).toBeTruthy()

    chooseRole('admin')
    expect(newCaseLink()).not.toBeNull()

    chooseRole('agent')
    expect(newCaseLink()).not.toBeNull()
  })
})
