import { useCallback, useState } from 'react'
import { BrowserRouter, Link, Route, Routes } from 'react-router-dom'
import { AuthProvider, useAuth } from './auth/AuthContext'
import AuthSessionState from './auth/AuthSessionState'
import ProtectedRoute from './auth/ProtectedRoute'
import Layout from './components/Layout'
import { BrieflyProvider } from './context/BrieflyContext'
import { EmptyState } from './components/States'
import { EXAMPLE_ID } from './data/example'
import AccountSettings from './pages/AccountSettings'
import AuthRecovery from './pages/AuthRecovery'
import Login from './pages/Login'
import Landing from './pages/Landing'
import Library from './pages/Library'
import NewBrief from './pages/NewBrief'
import Workspace from './pages/Workspace'
import WorkspaceHub from './pages/WorkspaceHub'
import GlobalHeader from './components/GlobalHeader'
import './App.css'
import './styles/briefly.css'
import './styles/interactions.css'
import './styles/design-system.css'

const EMPTY_DRAFT = { project_name: '', source_text: '', project_type: 'Website' }

function PublicExample() {
  const { status, user } = useAuth()
  if (status === 'loading') return <AuthSessionState loading />
  return <Workspace key={user?.owner || 'public'} forcedId={EXAMPLE_ID} />
}

function AppRoutes() {
  const { status, user } = useAuth()
  const owner = user?.owner || null
  const [saved, setSaved] = useState({ owner: null, draft: EMPTY_DRAFT })
  const draft = saved.owner && saved.owner !== owner ? EMPTY_DRAFT : saved.draft
  if ((status === 'authenticated' || status === 'anonymous') && saved.owner !== owner) {
    setSaved({ owner, draft: saved.owner ? EMPTY_DRAFT : saved.draft })
  }
  const setDraft = useCallback(next => {
    setSaved(current => ({
      owner,
      draft: typeof next === 'function' ? next(current.owner && current.owner !== owner ? EMPTY_DRAFT : current.draft) : next,
    }))
  }, [owner])

  return <>
    <GlobalHeader />
    <Routes>
      <Route path="login" element={<Login key="login" />} />
      <Route path="register" element={<Login key="register" initialRegister />} />
      <Route path="forgot-password" element={<AuthRecovery />} />
      <Route path="reset-password" element={<AuthRecovery reset />} />
      <Route element={<Layout />}>
        <Route index element={<Landing key={owner || 'public'} setDraft={setDraft} />} />
        <Route path="new" element={<ProtectedRoute><NewBrief draft={draft} setDraft={setDraft} /></ProtectedRoute>} />
        <Route path="workspace" element={<ProtectedRoute><WorkspaceHub /></ProtectedRoute>} />
        <Route path="account" element={<ProtectedRoute><AccountSettings /></ProtectedRoute>} />
        <Route path="example" element={<PublicExample />} />
        <Route path={`analyses/${EXAMPLE_ID}`} element={<PublicExample />} />
        <Route path="analyses/:analysisId" element={<ProtectedRoute><Workspace /></ProtectedRoute>} />
        <Route path="library" element={<Library />} />
        <Route path="*" element={<div className="panel">
          <EmptyState title="Page not found" action={<Link className="button secondary" to="/">Go to homepage</Link>} />
        </div>} />
      </Route>
    </Routes>
  </>
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <BrieflyProvider>
          <AppRoutes />
        </BrieflyProvider>
      </AuthProvider>
    </BrowserRouter>
  )
}
