import { Link } from 'react-router'

function RouteError() {
  return (
    <div>
      <h2>Something went wrong</h2>
      <p role="alert">This page is unable to load. Please try again.</p>
      <Link to="/cases">Back to cases</Link>
    </div>
  )
}

export default RouteError
