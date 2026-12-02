import { Link } from 'react-router'

function RouteError() {
  return (
    <div>
      <h2>Something went wrong</h2>
      <p role="alert">Unable to load this page. Please try again.</p>
      <Link to="/cases">Back to cases</Link>
    </div>
  )
}

export default RouteError
