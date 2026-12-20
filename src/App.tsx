import { Route, Routes } from 'react-router'
import { RequireSession } from './auth/RequireSession'
import { NAV } from './components/nav'
import { Shell } from './components/Shell'
import { AcceptInvite } from './pages/AcceptInvite'
import { Home } from './pages/Home'
import { Placeholder } from './pages/Placeholder'
import { SignIn } from './pages/SignIn'

export default function App() {
  return (
    <Routes>
      <Route path="/sign-in" element={<SignIn />} />
      <Route path="/invite/:token" element={<AcceptInvite />} />
      <Route path="/" element={<RequireSession><Shell title="Home"><Home /></Shell></RequireSession>} />
      {NAV.filter((n) => n.to !== '/').map((n) => (
        <Route key={n.to} path={n.to} element={<RequireSession><Shell title={n.label}><Placeholder title={n.label} /></Shell></RequireSession>} />
      ))}
      <Route path="*" element={<RequireSession><Shell title="Not found"><Placeholder title="Page not found" /></Shell></RequireSession>} />
    </Routes>
  )
}
