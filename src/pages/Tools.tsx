import React, { useState } from 'react'
import { call } from '../api'
import { Card, Btn, Input, useUi } from '../ui'

export default function Tools() {
  const [nc, setNc] = useState(20), [np, setNp] = useState(15), [n, setN] = useState(20), [back, setBack] = useState(true), [nr, setNr] = useState(3)
  const [table, setTable] = useState('customers'), [busy, setBusy] = useState(''), [out, setOut] = useState('')
  const ui = useUi()
  const go = async (k: string, fn: () => Promise<any>, fmt: (r: any) => string) => {
    setBusy(k)
    try { const r = await fn(); setOut(fmt(r)); ui.show('Done') } catch (e: any) { ui.show(e.message, 'error') } setBusy('')
  }
  const onFile = (ev: any) => {
    const f = ev.target.files[0]; if (!f) return
    const rd = new FileReader()
    rd.onload = () => go('imp', () => call('importCsv', { table, text: rd.result }), (r) => `Imported ${r.imported} rows into ${table}`)
    rd.readAsText(f); ev.target.value = ''
  }
  return (
    <div className="joined">
      <div className="joined cols">
        <Card title="1. Generate sample data">
          <div className="flex gap-2 items-center text-sm mb-3">Customers <Input type="number" className="!w-20" value={nc} onChange={(e: any) => setNc(+e.target.value)} />
            Products <Input type="number" className="!w-20" value={np} onChange={(e: any) => setNp(+e.target.value)} /></div>
          <Btn loading={busy === 'g'} onClick={() => go('g', () => call('simSample', { customers: nc, products: np }), (r) => `Created ${r.customers} customers and ${r.products} products`)}>Generate</Btn>
        </Card>
        <Card title="2. Simulate purchases (+ payments)">
          <p className="text-xs text-slate-500 mb-2">Uses place_order(). ~10% of payments are “declined” → ROLLBACK. Some orders stay pending.</p>
          <div className="flex gap-2 items-center text-sm mb-3">Orders <Input type="number" className="!w-20" value={n} onChange={(e: any) => setN(+e.target.value)} />
            <label className="flex gap-1"><input type="checkbox" checked={back} onChange={(e) => setBack(e.target.checked)} />spread over last year</label></div>
          <Btn loading={busy === 'p'} onClick={() => go('p', () => call('simPurchases', { count: n, backdate: back }), (r) => `Placed ${r.placed}, payment declined (rolled back) ${r.declined}, out of stock ${r.outOfStock}`)}>Simulate</Btn>
        </Card>
        <Card title="3. Simulate cancellations / refunds">
          <div className="flex gap-2 items-center text-sm mb-3">How many <Input type="number" className="!w-20" value={nr} onChange={(e: any) => setNr(+e.target.value)} /></div>
          <Btn variant="danger" loading={busy === 'r'} onClick={async () => { if (await ui.confirm('Refund/cancel random paid orders?')) go('r', () => call('simRefunds', { count: nr }), (r) => `Refunded ${r.refunded}, cancelled ${r.cancelled}`) }}>Simulate</Btn>
        </Card>
        <Card title="4. CSV import">
          <p className="text-xs text-slate-500 mb-2">First row must be column names (e.g. first_name,last_name,email,...). For products an optional quantity column sets the stock. All-or-nothing: one bad row rolls back the whole file.</p>
          <div className="flex gap-2 items-center">
            <select className="border border-slate-300 rounded-lg px-2 py-1.5 text-sm" value={table} onChange={(e) => setTable(e.target.value)}>
              {['customers', 'products', 'categories', 'suppliers'].map((t) => <option key={t}>{t}</option>)}</select>
            <input type="file" accept=".csv" onChange={onFile} className="text-sm" />
          </div>
        </Card>
      </div>
      {out && <Card title="Result"><p className="text-sm">{out}</p></Card>}
    </div>
  )
}
