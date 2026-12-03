import { Link } from 'react-router'
import { Alert } from 'innovations-ui-kit'

function RouteError() {
  return (
    <div>
      <h2>Something went wrong</h2>
      <Alert tone="danger">This page failed to load. Please try again.</Alert>
      <Link to="/cases">Back to cases</Link>
    </div>
  )
}

export default RouteError
