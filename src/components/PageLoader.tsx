import { Component, Suspense, type ReactNode } from 'react'
import { Loading } from './Loading'

/** Shows a placeholder while a page's code loads, and a way back when it cannot (offline, or a newer version was released). */
export class PageLoader extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  render() {
    if (this.state.failed) {
      return (
        <div role="alert">
          <h1 className="title">This page did not open</h1>
          <p className="lead">Check your connection and try again. This can also happen just after an update.</p>
          {/* A full reload also picks up the newest version of the app. */}
          <button type="button" className="btn primary" onClick={() => window.location.reload()}>Try again</button>
        </div>
      )
    }
    return <Suspense fallback={<Loading label="Opening the page" lines={6} />}>{this.props.children}</Suspense>
  }
}
