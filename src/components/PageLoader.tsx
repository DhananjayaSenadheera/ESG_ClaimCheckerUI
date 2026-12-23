import { Component, Suspense, type ReactNode } from 'react'
import { useLocation } from 'react-router'
import { Loading } from './Loading'

/** Shows a placeholder while a page's code loads, and a way back when the page fails. Opening another address starts afresh. */
export function PageLoader({ children }: { children: ReactNode }) {
  return <Guard at={useLocation().pathname}>{children}</Guard>
}

class Guard extends Component<{ at: string; children: ReactNode }, { at: string; failed: boolean }> {
  state = { at: this.props.at, failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  static getDerivedStateFromProps(props: { at: string }, state: { at: string }) {
    return props.at === state.at ? null : { at: props.at, failed: false }
  }

  render() {
    if (this.state.failed) {
      return (
        <div role="alert">
          <h1 className="title">This page did not open</h1>
          <p className="lead">Try again. This can happen just after an update, or when you are offline.</p>
          {/* A full reload also picks up the newest version of the app. */}
          <button type="button" className="btn primary" onClick={() => window.location.reload()}>Try again</button>
        </div>
      )
    }
    return <Suspense fallback={<Loading label="Opening the page" lines={6} />}>{this.props.children}</Suspense>
  }
}
