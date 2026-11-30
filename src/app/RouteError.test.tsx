// @vitest-environment jsdom

import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createMemoryRouter, RouterProvider } from 'react-router'
import RouteError from './RouteError.tsx'

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('RouteError', () => {
  it('renders the fallback when a route throws', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const router = createMemoryRouter(
      [
        {
          path: '/',
          ErrorBoundary: RouteError,
          children: [
            {
              path: 'boom',
              Component: () => {
                throw new Error('boom')
              },
            },
          ],
        },
      ],
      { initialEntries: ['/boom'] },
    )

    render(<RouterProvider router={router} />)

    expect(screen.getByText('Something went wrong')).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Back to cases' }).getAttribute('href')).toBe(
      '/cases',
    )
  })
})
