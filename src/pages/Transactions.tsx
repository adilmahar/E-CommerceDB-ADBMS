import React, { useState } from 'react'
import { call, useLoad } from '../api'
import { Page, Card, Btn, Input, Tabs, DataTable, Spinner, FkInput, useUi } from '../ui'
import Tools from './Tools'

const kindColor: any = { ok: 'text-green-500', err: 'text-red-600', info: 'text-slate-600' }
const sel = 'border rounded-lg px-2 py-1.5 text-sm'
let uid = 0 // stable keys, so removing a buyer doesn't shift the typed text of the others
const blankItem = () => ({ uid: ++uid, product_id: '', quantity: 1 })
const blank = () => ({ uid: ++uid, customer_id: '', method: 'card', action: 'commit', items: [blankItem()] })
const copy = (o: any) => ({ ...structuredClone(o), uid: ++uid, items: o.items.map((i: any) => ({ ...i, uid: ++uid })) })

function Simulator({ onDone }: any) {
  const [orders, setOrders] = useState<any[]>([blank()]), [res, setRes] = useState<any>(null), [busy, setBusy] = useState(false)
  const ui = useUi()
  const set = (n: number, v: any) => setOrders(orders.map((o, i) => (i === n ? { ...o, ...v } : o)))
  const run = async () => {
    if (orders.some((o) => !o.customer_id || o.items.some((i: any) => !i.product_id || i.quantity < 1))) return ui.show('Pick a customer, product and quantity in every order', 'error')
    if (orders.some((o) => new Set(o.items.map((i: any) => i.product_id)).size < o.items.length)) return ui.show('The same product appears twice in one order. Raise its quantity instead.', 'error')
    setBusy(true); setRes(null)
    try { setRes(await call('txnSimulate', { orders })); onDone() } catch (e: any) { ui.show(e.message, 'error') }
    setBusy(false)
  }
  return (
    <div className="joined">
      {orders.map((o, n) => (
        <Card key={o.uid} title={`Buyer ${n + 1}`} action={<div className="flex gap-2">
          <Btn variant="ghost" onClick={() => setOrders([...orders, copy(o)])}>Duplicate</Btn>
          {orders.length > 1 && <Btn variant="ghost" onClick={() => setOrders(orders.filter((_, i) => i !== n))}>Remove</Btn>}</div>}>
          <div className="flex gap-2 flex-wrap mb-2">
            <div className="w-72"><FkInput table="customers" value={o.customer_id} onChange={(v: string) => set(n, { customer_id: v })} /></div>
            <select className={sel} value={o.method} onChange={(e) => set(n, { method: e.target.value })}>{['card', 'cash', 'paypal', 'bank'].map((m) => <option key={m}>{m}</option>)}</select>
            <select className={sel} value={o.action} onChange={(e) => set(n, { action: e.target.value })}><option value="commit">Commit</option><option value="rollback">Rollback (payment fails)</option></select>
          </div>
          {o.items.map((it: any, k: number) => {
            const edit = (v: any) => set(n, { items: o.items.map((x: any, i: number) => (i === k ? { ...x, ...v } : x)) })
            return <div key={it.uid} className="flex gap-2 mb-2 items-start">
              <div className="w-72"><FkInput table="products" value={it.product_id} onChange={(v: string) => edit({ product_id: v })} /></div>
              <Input type="number" min="1" className="!w-20" value={it.quantity} onChange={(e: any) => edit({ quantity: +e.target.value })} />
              {o.items.length > 1 && <Btn variant="ghost" onClick={() => set(n, { items: o.items.filter((_: any, i: number) => i !== k) })}>✕</Btn>}
            </div>
          })}
          <Btn variant="ghost" onClick={() => set(n, { items: [...o.items, blankItem()] })}>+ Item</Btn>
        </Card>))}
      <div className="flex gap-2 p-4"><Btn variant="ghost" onClick={() => setOrders([...orders, blank()])}>+ Add buyer</Btn><Btn loading={busy} onClick={run}>Run all simultaneously</Btn></div>
      {res && <Card title={res.summary}>
        <DataTable rows={res.stock} />
      </Card>}
      {res && <div className="joined cols">
        {[...new Set<string>(res.log.map((l: any) => l.who))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true })).map((who) => (
          <Card key={who} title={who}>
            <div className="max-h-96 overflow-auto">
              {res.log.filter((l: any) => l.who === who).map((l: any, i: number) => (
                <div key={i} className="relative border-l border-slate-200 pl-4 pb-3 ml-1">
                  <span className={`absolute -left-[5px] top-1.5 w-2.5 h-2.5 rounded-full ${l.kind === 'ok' ? 'bg-green-500' : l.kind === 'err' ? 'bg-red-600' : 'bg-blue-600'}`} />
                  <div className={`text-sm font-medium ${kindColor[l.kind]}`}>{l.text} <span className="text-xs text-slate-400">+{l.t}ms</span></div>
                  {l.changes?.map((c: string) => <div key={c} className="text-xs text-slate-500">{c}</div>)}
                </div>))}
            </div>
          </Card>))}
      </div>}
    </div>
  )
}

export default function Transactions() {
  const [tab, setTab] = useState('sim')
  // refresh only the tab that is open (polling both every 3 s re-rendered the whole page, including the simulator)
  const hist = useLoad(() => call('txnHistory'), [], tab === 'hist' ? 3000 : 0), audit = useLoad(() => call('auditLog'), [], tab === 'audit' ? 3000 : 0)
  const reload = () => { hist.reload(); audit.reload() }
  return (
    <Page title="Transactions & Simulation" sub="Every order runs as a real PostgreSQL transaction.">
      <Tabs tabs={[['sim', 'Order simulator'], ['data', 'Sample data & import'], ['hist', 'History'], ['audit', 'Audit log']]} value={tab} onChange={(t: string) => { setTab(t); reload() }} />
      <div className={tab === 'sim' ? '' : 'hidden'}><Simulator onDone={reload} /></div>
      {tab === 'data' && <Tools />}
      {tab === 'hist' && (hist.loading ? <Spinner /> : <DataTable rows={hist.data} />)}
      {tab === 'audit' && (audit.loading ? <Spinner /> : <DataTable rows={audit.data} />)}
    </Page>
  )
}
