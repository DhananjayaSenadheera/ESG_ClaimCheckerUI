import { Route, Routes } from 'react-router'
import { NAV } from './components/nav'
import { Shell } from './components/Shell'
import { Home } from './pages/Home'
import { Placeholder } from './pages/Placeholder'

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Shell title="Home"><Home /></Shell>} />
      {NAV.filter((n) => n.to !== '/').map((n) => (
        <Route key={n.to} path={n.to} element={<Shell title={n.label}><Placeholder title={n.label} /></Shell>} />
      ))}
      <Route path="*" element={<Shell title="Not found"><Placeholder title="Page not found" /></Shell>} />
    </Routes>
  )
}
