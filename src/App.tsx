import type { ReactNode } from 'react'
import { Route, Routes } from 'react-router'
import { RequireSession } from './auth/RequireSession'
import { pageFile } from './components/pageFile'
import { PageLoader } from './components/PageLoader'
import { Shell } from './components/Shell'
import { features } from './features'

// Each page is its own file, fetched the first time it is opened, so the first visit stays small.
const AcceptInvite = pageFile(() => import('./pages/AcceptInvite').then((m) => m.AcceptInvite))
const CheckPage = pageFile(() => import('./pages/CheckPage').then((m) => m.CheckPage))
const Checks = pageFile(() => import('./pages/Checks').then((m) => m.Checks))
const Companies = pageFile(() => import('./pages/Companies').then((m) => m.Companies))
const CompanyEsg = pageFile(() => import('./pages/CompanyEsg').then((m) => m.CompanyEsg))
const CompanyPage = pageFile(() => import('./pages/CompanyPage').then((m) => m.CompanyPage))
const Compare = pageFile(() => import('./pages/Compare').then((m) => m.Compare))
const Evidence = pageFile(() => import('./pages/Evidence').then((m) => m.Evidence))
const Home = pageFile(() => import('./pages/Home').then((m) => m.Home))
const LabelCheck = pageFile(() => import('./pages/LabelCheck').then((m) => m.LabelCheck))
const NotFound = pageFile(() => import('./pages/NotFound').then((m) => m.NotFound))
const RuleSets = pageFile(() => import('./pages/RuleSets').then((m) => m.RuleSets))
const Settings = pageFile(() => import('./pages/Settings').then((m) => m.Settings))
const SignIn = pageFile(() => import('./pages/SignIn').then((m) => m.SignIn))
const SignOff = pageFile(() => import('./pages/SignOff').then((m) => m.SignOff))
const SupplierPage = pageFile(() => import('./pages/SupplierPage').then((m) => m.SupplierPage))
const Suppliers = pageFile(() => import('./pages/Suppliers').then((m) => m.Suppliers))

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
      <Route path="/suppliers" element={page('Suppliers', <Suppliers />)} />
      <Route path="/suppliers/:id" element={page('Supplier', <SupplierPage />)} />
      <Route path="/label-check/:id?" element={page('Label check', <LabelCheck />)} />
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
