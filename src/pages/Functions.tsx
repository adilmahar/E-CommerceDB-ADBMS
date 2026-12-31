import React, { useState } from 'react'
import { call, useLoad } from '../api'
import { Page, Card, Btn, Input, Tabs, DataTable, Modal, Spinner, Msg, money, useUi } from '../ui'

const today = new Date().toISOString().slice(0, 10)
const yearAgo = new Date(Date.now() - 365 * 864e5).toISOString().slice(0, 10)

export default function Functions() {
  const [tab, setTab] = useState('fn'), [item, setItem] = useState<any>(null)
  const [from, setFrom] = useState(yearAgo), [to, setTo] = useState(today)
  const [rev, setRev] = useState<any>(null), [rep, setRep] = useState<any>(null), [order, setOrder] = useState(''), [reason, setReason] = useState('')
  const info = useLoad(() => call('schemaInfo'))
  const ui = useUi()
  const wrap = (f: () => Promise<any>) => async () => { try { await f() } catch (e: any) { ui.show(e.message, 'error') } }

  const doRefund = async (cancel: boolean) => {
    if (!order) return ui.show('Enter an order id', 'error')
    if (!(await ui.confirm(`${cancel ? 'Cancel' : 'Refund'} order #${order}? Stock will be returned.`))) return
    try { const r = await call(cancel ? 'cancelOrder' : 'refund', { order: +order, reason }); ui.show(`Done. Amount refunded: ${money(r.refunded)}`) }
    catch (e: any) { ui.show(e.message, 'error') }
  }
  return (
    <Page title="Functions, Procedures & Schema" sub="These buttons call stored functions written in PL/pgSQL (see migrations/002).">
      <Tabs tabs={[['fn', 'Call functions'], ['schema', 'Database objects']]} value={tab} onChange={setTab} />
      {tab === 'fn' ? (
        <div className="joined cols">
          <Card title="calc_revenue(from, to) + reports">
            <div className="flex gap-2 mb-3"><Input type="date" value={from} onChange={(e: any) => setFrom(e.target.value)} /><Input type="date" value={to} onChange={(e: any) => setTo(e.target.value)} /></div>
            <div className="flex gap-2 flex-wrap">
              <Btn onClick={wrap(async () => setRev(await call('revenue', { from, to })))}>Calculate revenue</Btn>
              <Btn variant="ghost" onClick={wrap(async () => setRep({ t: 'report_sales_by_category', rows: await call('reportCategory', { from, to }) }))}>Sales by category</Btn>
              <Btn variant="ghost" onClick={wrap(async () => setRep({ t: 'report_top_products', rows: await call('reportTop', { limit: 10 }) }))}>Top products</Btn>
            </div>
            {rev && <p className="mt-3 text-lg font-semibold text-blue-700">Revenue: {money(rev.revenue)}</p>}
          </Card>
          <Card title="process_refund / cancel_order">
            <div className="space-y-2">
              <Input type="number" placeholder="Order id" value={order} onChange={(e: any) => setOrder(e.target.value)} />
              <Input placeholder="Reason (optional)" value={reason} onChange={(e: any) => setReason(e.target.value)} />
              <div className="flex gap-2"><Btn variant="danger" onClick={() => doRefund(false)}>Refund order</Btn><Btn variant="ghost" onClick={() => doRefund(true)}>Cancel order</Btn></div>
            </div>
          </Card>
          {rep && <Card title={`Result of ${rep.t}()`} className="col-span-2"><DataTable rows={rep.rows} pageSize={10} /></Card>}
        </div>
      ) : info.loading ? <Spinner /> : info.error ? <Msg>{info.error}</Msg> : (
        <div className="joined">
          <Card title="Relationships (foreign keys)"><DataTable rows={info.data.foreignKeys} pageSize={20} /></Card>
          <Card title="Stored functions"><DataTable onRow={setItem} rows={info.data.functions} pageSize={20} /></Card>
          <Card title="Triggers"><DataTable onRow={setItem} rows={info.data.triggers} pageSize={20} /></Card>
          <Card title="Tables (approx. rows)"><DataTable rows={info.data.rowCounts} pageSize={20} /></Card>
        </div>)}
      {item && <Modal wide title={item.trigger_name || item.name} onClose={() => setItem(null)}>
        <div className="text-sm space-y-2 mb-3">
          {(item.trigger_name
            ? [['Table', item.table], ['Fires', `${item.timing} ${item._events}, for ${item._runs_for}`], ['Function called', item._function], ['Status', item._status], ['Table columns', item._table_columns]]
            : [['Arguments', item.arguments || 'none'], ['Returns', item.returns], ['Language', item._language], ['Tables used', item._tables || 'none found'], ['Used by triggers', item._used_by || 'none']]
          ).map(([k, v]) => <div key={k}><span className="text-slate-500">{k}: </span>{v}</div>)}
        </div>
        {item._definition && <><h4 className="text-sm font-medium mb-1">Trigger definition</h4><pre className="code">{item._definition}</pre></>}
        <h4 className="text-sm font-medium mb-1">{item.trigger_name ? 'Function code' : 'Code'}</h4><pre className="code">{item._code}</pre>
      </Modal>}
    </Page>
  )
}
