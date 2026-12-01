import { useState } from 'react'
import { NavLink, Outlet } from 'react-router'
import { Select } from 'innovations-ui-kit'
import { can, type Role } from './features/cases/model/permissions.ts'

export type AppContext = { role: Role }

const roles: Role[] = ['viewer', 'agent', 'admin']

function App() {
  const [role, setRole] = useState<Role>('agent')

  return (
    <div>
      <header>
        <h1>CaseFlow</h1>
        <Select label="Role" value={role} onChange={(e) => setRole(e.target.value as Role)}>
          {roles.map((value) => (
            <option key={value} value={value}>
              {value}
            </option>
          ))}
        </Select>
        <nav>
          <NavLink to="/cases">Cases</NavLink>
          {can({ role }, 'create') && (
            <>
              {' | '}
              <NavLink to="/cases/new">New case</NavLink>
            </>
          )}
        </nav>
      </header>
      <main>
        <Outlet context={{ role } satisfies AppContext} />
      </main>
    </div>
  )
}

export default App
