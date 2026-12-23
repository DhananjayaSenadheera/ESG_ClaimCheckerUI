import { lazy, type ReactNode } from 'react'
import { Route, Routes } from 'react-router'
import { RequireSession } from './auth/RequireSession'
import { PageLoader } from './components/PageLoader'
import { Shell } from './components/Shell'
import { features } from './features'

// Each page is its own file, fetched the first time it is opened, so the first visit stays small.
const AcceptInvite = lazy(() => import('./pages/AcceptInvite').then((m) => ({ default: m.AcceptInvite })))
const CheckPage = lazy(() => import('./pages/CheckPage').then((m) => ({ default: m.CheckPage })))
const Checks = lazy(() => import('./pages/Checks').then((m) => ({ default: m.Checks })))
const Companies = lazy(() => import('./pages/Companies').then((m) => ({ default: m.Companies })))
const CompanyEsg = lazy(() => import('./pages/CompanyEsg').then((m) => ({ default: m.CompanyEsg })))
const CompanyPage = lazy(() => import('./pages/CompanyPage').then((m) => ({ default: m.CompanyPage })))
const Compare = lazy(() => import('./pages/Compare').then((m) => ({ default: m.Compare })))
const Evidence = lazy(() => import('./pages/Evidence').then((m) => ({ default: m.Evidence })))
const Home = lazy(() => import('./pages/Home').then((m) => ({ default: m.Home })))
const NotFound = lazy(() => import('./pages/NotFound').then((m) => ({ default: m.NotFound })))
const RuleSets = lazy(() => import('./pages/RuleSets').then((m) => ({ default: m.RuleSets })))
const Settings = lazy(() => import('./pages/Settings').then((m) => ({ default: m.Settings })))
const SignIn = lazy(() => import('./pages/SignIn').then((m) => ({ default: m.SignIn })))
const SignOff = lazy(() => import('./pages/SignOff').then((m) => ({ default: m.SignOff })))

/** A signed-in page in the app frame. The key gives each page its own loader, so one that failed does not block the next. */
const page = (title: string, children: ReactNode, wide = false) => (
  <RequireSession><Shell title={title} wide={wide}><PageLoader key={title}>{children}</PageLoader></Shell></RequireSession>
)

export default function App() {
  return (
    <Routes>
      <Route path="/sign-in" element={<PageLoader key="sign-in"><SignIn /></PageLoader>} />
      <Route path="/invite/:token" element={<PageLoader key="invite"><AcceptInvite /></PageLoader>} />
      <Route path="/" element={page('Home', <Home />)} />
      <Route path="/companies" element={page('Companies', <Companies />)} />
      <Route path="/companies/:id" element={page('Company', <CompanyPage />)} />
      {features.esgScore && <Route path="/companies/:id/esg" element={page('ESG score', <CompanyEsg />)} />}
      <Route path="/checks" element={page('Checks', <Checks />)} />
      <Route path="/compare" element={page('Compare', <Compare />)} />
      <Route path="/checks/:id" element={page('Check', <CheckPage />, true)} />
      <Route path="/evidence" element={page('Evidence', <Evidence />)} />
      <Route path="/sign-off" element={page('Sign-off', <SignOff />)} />
      <Route path="/rules" element={page('Rule sets', <RuleSets />)} />
      <Route path="/settings" element={page('Settings', <Settings />)} />
      <Route path="*" element={page('Not found', <NotFound />)} />
    </Routes>
  )
}
