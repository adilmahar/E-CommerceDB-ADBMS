import { useRef, useLayoutEffect, useEffect } from 'react'
import { createPortal } from 'react-dom'
import React, { createContext, useContext, useMemo, useState, useCallback } from 'react'

export const COLORS = ['#5b83b8', '#3f6391', '#7d9cc4', '#2f4a6e', '#9db3cf', '#4c6f8c']

// ---------- toast + confirm dialog (available everywhere) ----------
const Ctx = createContext<any>(null)
export const useUi = () => useContext(Ctx)
export function UiProvider({ children }: any) {
  const [toast, setToast] = useState<any>(null)
  const [dlg, setDlg] = useState<any>(null)
  const show = useCallback((text: string, type = 'success') => { setToast({ text, type }); setTimeout(() => setToast(null), 3500) }, [])
  const confirm = useCallback((text: string) => new Promise<boolean>((res) => setDlg({ text, res })), [])
  return (
    <Ctx.Provider value={{ show, confirm }}>
      {children}
      {toast && <div className={`fixed top-12 right-4 z-50 px-4 py-3 rounded-lg shadow text-sm text-white ${toast.type === 'error' ? 'bg-red-600' : 'bg-blue-600'}`}>{toast.text}</div>}
      {dlg && (
        <div className="fixed inset-0 bg-black/30 flex items-center justify-center z-50">
          <div className="bg-white rounded-xl p-6 w-96 shadow-xl">
            <h3 className="font-semibold mb-2">Are you sure?</h3>
            <p className="text-sm text-slate-600 mb-5">{dlg.text}</p>
            <div className="flex justify-end gap-2">
              <Btn variant="ghost" onClick={() => { dlg.res(false); setDlg(null) }}>Cancel</Btn>
              <Btn variant="danger" onClick={() => { dlg.res(true); setDlg(null) }}>Yes, continue</Btn>
            </div>
          </div>
        </div>
      )}
    </Ctx.Provider>
  )
}

// ---------- small components ----------
export const Page = ({ title, sub, children }: any) => (
  <div className="space-y-5"><div className="text-center"><h1 className="text-2xl font-semibold">{title}</h1>{sub && <p className="text-sm text-slate-500">{sub}</p>}</div>{children}</div>
)
// the card header offers two slots that a DataTable inside it fills with its search and column filter
const HeadSlots = createContext<any>(null)
export const Card = ({ title, action, children, className = '' }: any) => {
  const [search, setSearch] = useState<any>(null), [filter, setFilter] = useState<any>(null)
  return (
    <div className={`bg-white border border-slate-200 rounded-xl p-4 ${className}`}>
      {(title || action) && <div className="flex items-center flex-wrap gap-3 mb-3">
        <h2 className="font-medium">{title}</h2><div ref={setSearch} />
        <div ref={setFilter} className="flex gap-2" />{action && <div className="ml-auto">{action}</div>}</div>}
      <HeadSlots.Provider value={title ? { search, filter } : null}>{children}</HeadSlots.Provider>
    </div>
  )
}
export const Stat = ({ label, value, sub }: any) => (
  <div className="bg-white border border-slate-200 rounded-xl p-4">
    <div className="text-xs uppercase text-slate-500">{label}</div>
    <div className="text-2xl font-semibold text-blue-700 mt-1">{value}</div>
    {sub && <div className="text-xs text-slate-400">{sub}</div>}
  </div>
)
export function Btn({ variant = 'primary', loading, className = '', children, ...p }: any) {
  const v: any = { primary: 'bg-blue-600 hover:bg-blue-700 text-white', ghost: 'bg-white border border-slate-300 hover:bg-slate-50', danger: 'bg-red-600 hover:bg-red-700 text-white' }
  return <button {...p} disabled={p.disabled || loading} className={`px-3 py-1.5 rounded-lg text-sm disabled:opacity-50 ${v[variant]} ${className}`}>{loading ? 'Working...' : children}</button>
}
export const Spinner = () => <div className="p-8 text-center text-slate-400 text-sm animate-pulse">Loading...</div>
export const Msg = ({ type = 'error', children }: any) => (
  <div className={`text-sm rounded-lg p-3 border ${type === 'error' ? 'bg-red-50 border-red-200 text-red-700' : 'bg-blue-50 border-blue-200 text-blue-700'}`}>{children}</div>
)
export const Input = (p: any) => <input {...p} className={`border border-slate-300 rounded-lg px-2 py-1.5 text-sm w-full ${p.className || ''}`} />
export function Tabs({ tabs, value, onChange }: any) {
  return <div className="flex gap-1 border-b border-slate-200 flex-wrap">{tabs.map(([k, l]: any) =>
    <button key={k} onClick={() => onChange(k)} className={`px-3 py-2 text-sm -mb-px border-b-2 ${value === k ? 'border-blue-600 text-blue-700 font-medium' : 'border-transparent text-slate-500'}`}>{l}</button>)}</div>
}
export function Modal({ title, onClose, children, wide }: any) {
  return <div className="fixed inset-0 bg-black/30 flex items-center justify-center z-40"><div className={`bg-white rounded-xl p-6 ${wide ? 'w-[760px] max-w-[92vw]' : 'w-[460px]'} max-h-[90vh] overflow-auto shadow-xl`}>
    <div className="flex justify-between mb-4"><h3 className="font-semibold">{title}</h3><button onClick={onClose} className="text-slate-400">✕</button></div>{children}</div></div>
}
const fmt = (v: any) => {
  if (v === null || v === undefined) return '—'
  if (typeof v === 'object') return JSON.stringify(v)
  if (typeof v === 'string' && /^\d{4}-\d\d-\d\dT/.test(v)) return new Date(v).toLocaleString()
  return String(v)
}

// ---------- table with search, sorting, column filter, paging ----------
export function DataTable({ rows, onEdit, onDelete, onRow }: any) {
  const [q, setQ] = useState(''), [sort, setSort] = useState<any>(null), [fc, setFc] = useState(''), [fv, setFv] = useState(''), [row, setRow] = useState<any>(null)
  const slots = useContext(HeadSlots)
  const cols = rows?.[0] ? Object.keys(rows[0]).filter((k) => !k.startsWith('_')) : []
  const shown = useMemo(() => {
    let r = rows || []
    if (q) {
      const needle = q.trim().toLowerCase()
      // ID columns (id, order_id, customer_id...) must match exactly when the search is a number,
      // so searching "1" finds order 1 and not 50001 / 1234.
      const isIdCol = (k: string) => k === 'id' || k.endsWith('_id')
      const substr = (x: any) => Object.values(x).some((v) => fmt(v).toLowerCase().includes(needle))
      if (/^\d+$/.test(needle)) {
        const exact = r.filter((x: any) => Object.entries(x).some(([k, v]) => isIdCol(k) && String(v) === needle))
        r = exact.length ? exact : r.filter(substr)
      } else r = r.filter(substr)
    }
    if (fc && fv) r = r.filter((x: any) => fmt(x[fc]).toLowerCase().includes(fv.toLowerCase()))
    if (sort) r = [...r].sort((a: any, b: any) => {
      const x = a[sort.k], y = b[sort.k]
      const c = typeof x === 'number' && typeof y === 'number' ? x - y : fmt(x).localeCompare(fmt(y), undefined, { numeric: true })
      return sort.asc ? c : -c
    })
    return r
  }, [rows, q, fc, fv, sort])
  // big tables: only the rows in view are in the DOM (20,000+ rows stay smooth).
  // The row height is measured from the real table (CSS decides it), never assumed.
  const [rowH, setRowH] = useState(37), [scroll, setScroll] = useState(0)
  const virt = shown.length > 150
  let start = 0, end = shown.length
  if (virt) { start = Math.max(0, Math.floor(scroll / rowH) - 15); start -= start % 2; end = Math.min(shown.length, Math.ceil((scroll + 460) / rowH) + 15) } // even start keeps the row striping stable
  const scrollBox = useRef<HTMLDivElement>(null)
  useEffect(() => { if (scrollBox.current) scrollBox.current.scrollTop = 0 }, [q, fc, fv, sort])
  useLayoutEffect(() => {
    const tr = scrollBox.current?.querySelector('tr.data-row') as HTMLElement | null
    const h = tr?.getBoundingClientRect().height
    if (virt && h && Math.abs(h - rowH) > 0.25) setRowH(h)
  }, [virt, start, end, rowH, shown])
  const search = <Input placeholder="Search..." value={q} onChange={(e: any) => setQ(e.target.value)} className="!w-48" />
  const filter = <>
    <select className="border border-slate-300 rounded-lg px-2 py-1.5 text-sm" value={fc} onChange={(e) => setFc(e.target.value)}>
      <option value="">Filter column...</option>{cols.map((c) => <option key={c}>{c}</option>)}</select>
    {fc && <Input placeholder={`${fc} contains...`} value={fv} onChange={(e: any) => setFv(e.target.value)} className="!w-40" />}
  </>
  // animate each row as it scrolls into view (inside the table or with the page)
  const box = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const io = new IntersectionObserver((es) => {
      es.filter((e) => !e.isIntersecting).forEach((e) => e.target.classList.remove('in')) // left view: replay next time
      es.filter((e) => e.isIntersecting && !e.target.classList.contains('in')).forEach((e) => {
        const r = e.target as HTMLElement
        r.classList.add('in')
      })
    })
    box.current?.querySelectorAll('.data-row').forEach((r) => io.observe(r))
    return () => io.disconnect()
  }, [shown, start, end])
  if (!rows?.length) return <div className="text-sm text-slate-400 p-4">No rows yet.</div>
  return (
    <div className="space-y-2">
      {slots ? <>
        {slots.search && createPortal(search, slots.search)}
        {slots.filter && createPortal(filter, slots.filter)}
      </> : <div className="flex gap-2 flex-wrap">{search}{filter}</div>}
      <div className="text-xs text-slate-400 text-right">{shown.length} rows</div>
      <div ref={(el) => { (box as any).current = el; (scrollBox as any).current = el }} onScroll={virt ? (e) => setScroll(e.currentTarget.scrollTop) : undefined} className="overflow-auto max-h-[420px] border border-slate-200 rounded-lg">
        <table className="w-full min-w-max text-sm">
          <thead className="bg-blue-50 text-slate-600 sticky top-0"><tr>
            {cols.map((c) => <th key={c} onClick={() => setSort({ k: c, asc: sort?.k === c ? !sort.asc : true })} className="text-left px-3 py-2 cursor-pointer whitespace-nowrap select-none">{c}{sort?.k === c ? (sort.asc ? ' ▲' : ' ▼') : ''}</th>)}
            {(onEdit || onDelete) && <th className="actions">Actions</th>}</tr></thead>
          <tbody>{virt && <tr className="spacer" style={{ height: start * rowH }}><td colSpan={cols.length + 1} style={{ height: start * rowH }} /></tr>}
            {shown.slice(start, end).map((r: any, i: number) => (
            <tr key={start + i} onClick={() => (onRow || setRow)(r)} className="data-row border-t border-slate-100 cursor-pointer">
              {cols.map((c) => <td key={c} className="px-3 py-1.5 whitespace-nowrap"><div className="max-w-[260px] overflow-hidden text-ellipsis">{fmt(r[c])}</div></td>)}
              {(onEdit || onDelete) && <td className="px-3 whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                {onEdit && <button className="text-blue-600 mr-3" onClick={() => onEdit(r)}>Edit</button>}
                {onDelete && <button className="text-red-600" onClick={() => onDelete(r)}>Delete</button>}</td>}
            </tr>))}
            {virt && end < shown.length && <tr className="spacer" style={{ height: (shown.length - end) * rowH }}><td colSpan={cols.length + 1} style={{ height: (shown.length - end) * rowH }} /></tr>}</tbody>
        </table>
      </div>
      {row && <Modal title="Row details" onClose={() => setRow(null)}>
        {Object.entries(row).map(([k, v]) => <div key={k} className="text-sm mb-2"><div className="text-slate-500">{k}</div><div className="whitespace-pre-wrap break-words">{fmt(v)}</div></div>)}
      </Modal>}
    </div>
  )
}
export const money = (n: any) => '$' + Number(n || 0).toLocaleString(undefined, { maximumFractionDigits: 2 })
export function download(name: string, text: string) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv' })); a.download = name; a.click()
}

// Foreign-key input: type a name -> suggestions; Tab picks the first match and puts the ID in the box.
import { call } from './api'
// one lookup per table every few seconds, shared by all inputs on the page
const lookupCache: Record<string, { at: number; p: Promise<any[]> }> = {}
const lookup = (table: string) => {
  const c = lookupCache[table]
  if (c && Date.now() - c.at < 5000) return c.p
  const p = call('lookup', { table }); lookupCache[table] = { at: Date.now(), p }; p.catch(() => delete lookupCache[table]); return p
}
// months without paid orders become 0 so the revenue line is continuous
export function fillMonths(rows: any[]) {
  if (!rows?.length) return []
  const map = new Map(rows.map((r) => [r.month, r])), out: any[] = []
  let [y, m] = rows[0].month.split('-').map(Number); const [ey, em] = rows[rows.length - 1].month.split('-').map(Number)
  while ((y < ey || (y === ey && m <= em)) && out.length < 600) {
    const k = `${y}-${String(m).padStart(2, '0')}`
    out.push(map.get(k) ?? { month: k, revenue: 0, orders: 0 }); if (++m > 12) { m = 1; y++ }
  }
  return out
}
export function FkInput({ table, value, onChange }: any) {
  const [opts, setOpts] = useState<any[]>([])
  const [text, setText] = useState(value ?? '')
  const [open, setOpen] = useState(false)
  useEffect(() => { lookup(table).then(setOpts).catch(() => {}) }, [table])
  const t = String(text).toLowerCase()
  const list = opts.filter((o) => !t || o.label.toLowerCase().includes(t) || String(o.id).startsWith(t)).slice(0, 8)
  const cur = opts.find((o) => String(o.id) === String(value))
  const pick = (o: any) => { setText(String(o.id)); onChange(String(o.id)); setOpen(false) }
  const change = (v: string) => { setText(v); setOpen(true); onChange(/^\d+$/.test(v) ? v : '') }
  return (
    <div className="relative">
      <Input value={text} placeholder={`type a ${table.replace(/s$/, '')} name or id...`} onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 150)}
        onChange={(e: any) => change(e.target.value)}
        onKeyDown={(e: any) => { if ((e.key === 'Tab' || e.key === 'Enter') && open && list[0] && !cur) { if (e.key === 'Enter') e.preventDefault(); pick(list[0]) } }} />
      <div className="text-xs mt-1 h-4">{cur ? <span className="text-blue-700">→ {cur.label}</span> : text && list[0] ? <span className="text-slate-400">Tab = {list[0].id} ({list[0].label})</span> : null}</div>
      {open && list.length > 0 && (
        <div className="absolute z-50 left-0 right-0 bg-white border border-slate-200 rounded-lg shadow max-h-48 overflow-auto">
          {list.map((o) => <div key={o.id} onMouseDown={(e) => { e.preventDefault(); pick(o) }} className="px-3 py-1.5 text-sm hover:bg-blue-50 cursor-pointer">{o.id} — {o.label}</div>)}
        </div>)}
    </div>
  )
}
