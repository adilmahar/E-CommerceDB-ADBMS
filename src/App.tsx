import React, { useState, useRef, useLayoutEffect } from 'react'
import { UiProvider, Modal } from './ui'
import { LayoutDashboard, Database, BarChart3, ArrowLeftRight, Sigma, ShieldCheck, Zap, Table2, Settings as SettingsIcon } from 'lucide-react'
import Dashboard from './pages/Dashboard'
import DataPage from './pages/Data'
import Analysis from './pages/Analysis'
import Transactions from './pages/Transactions'
import Functions from './pages/Functions'
import Backup from './pages/Backup'
import ViewDb from './pages/ViewDb'
import Spark from './pages/Spark'
import Setup from './pages/Setup'

const PAGES: [string, string, any][] = [
  ['dashboard', 'Dashboard', Dashboard], ['data', 'Database (CRUD)', DataPage], ['viewdb', 'View DB', ViewDb], ['analysis', 'Analysis', Analysis],
  ['tx', 'Transactions & Simulation', Transactions], ['fn', 'Functions & Schema', Functions], ['backup', 'Backup & Recovery', Backup],
  ['spark', 'Big Data (Spark)', Spark],
]
const GROUPS: Record<string, string> = { dashboard: 'Overview', data: 'Data', tx: 'Operations', spark: 'Big data' }
const ICONS: any = { dashboard: LayoutDashboard, data: Database, viewdb: Table2, analysis: BarChart3, tx: ArrowLeftRight, fn: Sigma, backup: ShieldCheck, spark: Zap }
export default function App() {
  const [page, setPage] = useState('dashboard')
  const [settings, setSettings] = useState(false)
  const Cur = PAGES.find((p) => p[0] === page)![2]
  // slide direction and the highlight that travels across the side panel
  const idx = PAGES.findIndex((p) => p[0] === page), prev = useRef(idx), dir = useRef('down')
  if (idx !== prev.current) { dir.current = idx > prev.current ? 'down' : 'up'; prev.current = idx }
  const side = useRef<HTMLElement>(null)
  const [mark, setMark] = useState({ top: 0, height: 0 })
  useLayoutEffect(() => {
    const b = side.current?.querySelector<HTMLElement>(`[data-k="${page}"]`)
    if (b) setMark({ top: b.offsetTop, height: b.offsetHeight })
  }, [page])
  return (
    <UiProvider>
      <div className="flex flex-col h-screen">
      <div className="titlebar">E-Commerce DBMS</div>
      <div className="flex flex-1 min-h-0">
        <aside ref={side} className="relative w-56 bg-white border-r border-slate-200 p-3 flex flex-col gap-1 shrink-0">
          <div className="px-2 py-3 font-semibold text-blue-700">E-Commerce DBMS</div>
          <div className="nav-mark bg-blue-50 rounded-lg" style={mark} />
          {PAGES.map(([k, label]) => {
            const Icon = ICONS[k]
            return (
              <React.Fragment key={k}>
                {GROUPS[k] && <div className="px-3 pt-4 pb-1 text-xs text-slate-500">{GROUPS[k]}</div>}
                <button data-k={k} onClick={() => setPage(k)}
                  className={`relative flex items-center gap-3 text-left px-3 py-2 rounded-lg text-sm ${page === k ? 'text-blue-700 font-medium' : 'text-slate-600 hover:bg-slate-50'}`}><Icon size={16} className="shrink-0" />{label}</button>
              </React.Fragment>)
          })}
          <button onClick={() => setSettings(true)} className="mt-auto flex items-center gap-3 px-3 py-2 rounded-lg text-sm text-slate-600 hover:bg-slate-50"><SettingsIcon size={16} />Settings</button>
        </aside>
        {settings && <Modal title="Settings" onClose={() => setSettings(false)}><Setup /></Modal>}
        <main data-dir={dir.current} className="flex-1 overflow-auto p-6"><Cur key={page} /></main>
      </div>
      </div>
    </UiProvider>
  )
}
