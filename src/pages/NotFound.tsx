import { Link } from 'react-router'

export function NotFound() {
  return (
    <>
      <h1 className="title">Page not found</h1>
      <div className="empty">There is no page at this address. <Link className="link" to="/">Go to the dashboard</Link></div>
    </>
  )
}
