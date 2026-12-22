import { Route, Routes } from 'react-router'
import { RequireSession } from './auth/RequireSession'
import { Shell } from './components/Shell'
import { features } from './features'
import { AcceptInvite } from './pages/AcceptInvite'
import { Companies } from './pages/Companies'
import { CheckPage } from './pages/CheckPage'
import { Compare } from './pages/Compare'
import { Checks } from './pages/Checks'
import { CompanyEsg } from './pages/CompanyEsg'
import { CompanyPage } from './pages/CompanyPage'
import { Evidence } from './pages/Evidence'
import { Home } from './pages/Home'
import { NotFound } from './pages/NotFound'
import { RuleSets } from './pages/RuleSets'
import { Settings } from './pages/Settings'
import { SignOff } from './pages/SignOff'
import { SignIn } from './pages/SignIn'

export default function App() {
  return (
    <Routes>
      <Route path="/sign-in" element={<SignIn />} />
      <Route path="/invite/:token" element={<AcceptInvite />} />
      <Route path="/" element={<RequireSession><Shell title="Home"><Home /></Shell></RequireSession>} />
      <Route path="/companies" element={<RequireSession><Shell title="Companies"><Companies /></Shell></RequireSession>} />
      <Route path="/companies/:id" element={<RequireSession><Shell title="Company"><CompanyPage /></Shell></RequireSession>} />
      {features.esgScore && <Route path="/companies/:id/esg" element={<RequireSession><Shell title="ESG score"><CompanyEsg /></Shell></RequireSession>} />}
      <Route path="/checks" element={<RequireSession><Shell title="Checks"><Checks /></Shell></RequireSession>} />
      <Route path="/compare" element={<RequireSession><Shell title="Compare"><Compare /></Shell></RequireSession>} />
      <Route path="/checks/:id" element={<RequireSession><Shell title="Check" wide><CheckPage /></Shell></RequireSession>} />
      <Route path="/evidence" element={<RequireSession><Shell title="Evidence"><Evidence /></Shell></RequireSession>} />
      <Route path="/sign-off" element={<RequireSession><Shell title="Sign-off"><SignOff /></Shell></RequireSession>} />
      <Route path="/rules" element={<RequireSession><Shell title="Rule sets"><RuleSets /></Shell></RequireSession>} />
      <Route path="/settings" element={<RequireSession><Shell title="Settings"><Settings /></Shell></RequireSession>} />
      <Route path="*" element={<RequireSession><Shell title="Not found"><NotFound /></Shell></RequireSession>} />
    </Routes>
  )
}
