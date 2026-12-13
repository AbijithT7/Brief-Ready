import { useState } from 'react'
import { BrowserRouter, Link, Route, Routes } from 'react-router-dom'
import Layout from './components/Layout'
import { EmptyState } from './components/States'
import Landing from './pages/Landing'
import Library from './pages/Library'
import Workspace from './pages/Workspace'
import './App.css'

export default function App() {
  const [draft, setDraft] = useState({ project_name: '', source_text: '' })
  return <BrowserRouter>
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Landing draft={draft} setDraft={setDraft} />} />
        <Route path="library" element={<Library />} />
        <Route path="analyses/:analysisId" element={<Workspace />} />
        <Route path="*" element={<div className="panel"><EmptyState title="Page not found" action={<Link className="button secondary" to="/">New brief</Link>} /></div>} />
      </Route>
    </Routes>
  </BrowserRouter>
}
