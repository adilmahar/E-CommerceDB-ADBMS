import React, { useState, useEffect, useRef, useCallback } from 'react'
import { call } from '../api'
import { Page, Card, Btn, Spinner, Msg, Modal, Input, Tabs, DataTable, FkInput, useUi, download } from '../ui'

const STATUS = ['pending', 'paid', 'shipped', 'cancelled', 'refunded']
const METHODS = ['card', 'cash', 'paypal', 'bank'], PSTATUS = ['pending', 'completed', 'failed', 'refunded']
// fields = [column, type, options]
const ENT: any = {
  customers: { pk: 'customer_id', label: 'Customers', fields: [['first_name'], ['last_name'], ['email'], ['phone'], ['city'], ['country']] },
  products: { pk: 'product_id', label: 'Products', fields: [['name'], ['sku'], ['category_id', 'fk', 'categories'], ['supplier_id', 'fk', 'suppliers'], ['price', 'number'], ['quantity', 'number']] }, // quantity = stock in inventory
  categories: { pk: 'category_id', label: 'Categories', fields: [['name'], ['description']] },
  suppliers: { pk: 'supplier_id', label: 'Suppliers', fields: [['name'], ['email'], ['phone'], ['country']] },
  orders: { pk: 'order_id', label: 'Orders', fields: [['customer_id', 'fk', 'customers'], ['status', 'select', STATUS]] },
  order_items: { pk: 'item_id', label: 'Order items', fields: [['order_id', 'fk', 'orders'], ['product_id', 'fk', 'products'], ['quantity', 'number'], ['unit_price', 'number']] },
  payments: { pk: 'payment_id', label: 'Payments', fields: [['order_id', 'fk', 'orders'], ['amount', 'number'], ['method', 'select', METHODS], ['status', 'select', PSTATUS]] },
  inventory: { pk: 'product_id', label: 'Inventory', noCreate: true, fields: [['quantity', 'number'], ['reorder_level', 'number']] },
}

export default function DataPage() {
  const [t, setT] = useState('customers')
  const e = ENT[t]
  // The first 500 rows show at once, the rest streams in (2000 per step) while you scroll or search.
  const [data, setData] = useState<any[]>([]), [total, setTotal] = useState(0), [loading, setLoading] = useState(true), [error, setError] = useState(''), [done, setDone] = useState(false)
  const gen = useRef(0)
  const MAX = 200000 // safety cap per table
  const reload = useCallback(async () => {
    const my = ++gen.current
    setLoading(true); setError(''); setDone(false)
    try {
      let before: any, all: any[] = [], size = 500
      for (;;) {
        const r = await call('crudPage', { table: t, before, limit: size })
        if (my !== gen.current) return // another table was opened meanwhile
        if (before === undefined) { setTotal(r.total); setLoading(false) }
        all = all.concat(r.rows); setData(all)
        if (r.rows.length < size || all.length >= MAX) break
        before = r.rows[r.rows.length - 1][ENT[t].pk]; size = 2000
      }
      setDone(true)
    } catch (err: any) { if (my === gen.current) { setError(err.message); setLoading(false) } }
  }, [t])
  useEffect(() => { setData([]); reload() }, [reload])
  const [form, setForm] = useState<any>(null) // {id, values}
  const ui = useUi()

  const save = async () => {
    try {
      const values = { ...form.values }
      if (t === 'products' && form.id && String(values.quantity) === String(form.orig)) delete values.quantity // stock untouched: don't overwrite what orders changed meanwhile
      const row = await call('crudSave', { table: t, id: form.id, values }); ui.show('Saved'); setForm(null)
      if (form.id) setData((d) => d.map((x) => (String(x[e.pk]) === String(form.id) ? row : x)))
      else { setData((d) => [row, ...d]); setTotal((n) => n + 1) }
    }
    catch (err: any) { ui.show(err.message, 'error') }
  }
  const del = async (r: any) => {
    if (!(await ui.confirm(`Delete ${e.label.toLowerCase()} record #${r[e.pk]}? This cannot be undone.`))) return
    try { await call('crudDelete', { table: t, id: r[e.pk] }); ui.show('Deleted'); setData((d) => d.filter((x) => x[e.pk] !== r[e.pk])); setTotal((n) => n - 1) } catch (err: any) { ui.show(err.message, 'error') }
  }
  const clearAll = async () => {
    if (!(await ui.confirm(`Delete ALL rows in ${e.label}? Rows in other tables that reference them are deleted too. This cannot be undone.`))) return
    try { await call('clearTable', { table: t }); ui.show('All rows deleted'); gen.current++; setData([]); setTotal(0); setDone(true) } catch (err: any) { ui.show(err.message, 'error') }
  }
  const exp = async () => download(t + '.csv', await call('exportCsv', { table: t }))

  return (
    <Page title="Database Management" sub="Create, read, update and delete rows. The database enforces keys and constraints.">
      <Tabs tabs={Object.keys(ENT).map((k) => [k, ENT[k].label])} value={t} onChange={setT} />
      <Card title={e.label} action={<div className="flex gap-2">
        <Btn variant="ghost" onClick={reload}>Refresh</Btn>
        <Btn variant="danger" onClick={clearAll}>Delete all rows</Btn>
        <Btn variant="ghost" onClick={exp}>Export CSV</Btn>
        {!e.noCreate && <Btn onClick={() => setForm({ id: null, values: {} })}>+ New</Btn>}</div>}>
        {loading ? <Spinner /> : error ? <Msg>{error}</Msg> :
          <>{!done && <div className="text-xs text-slate-400 mb-2">Loaded {data.length.toLocaleString()} of {total.toLocaleString()} rows, more are loading...</div>}
            {done && total > data.length && <div className="text-xs text-slate-400 mb-2">Showing the newest {data.length.toLocaleString()} of {total.toLocaleString()} rows (Export CSV has all).</div>}
            <DataTable rows={data} onEdit={(r: any) => setForm({ id: r[e.pk], values: { ...r }, orig: r.quantity })} onDelete={del} /></>}
      </Card>
      {form && (
        <Modal title={form.id ? `Edit #${form.id}` : `New ${e.label}`} onClose={() => setForm(null)}>
          <div className="space-y-3">
            {e.fields.map(([k, type, opts]: any) => (
              <label key={k} className="block text-sm"><span className="text-slate-500">{k}</span>
                {type === 'fk'
                  ? <FkInput table={opts} value={form.values[k]} onChange={(v: string) => setForm({ ...form, values: { ...form.values, [k]: v } })} />
                  : type === 'select'
                  ? <select className="border border-slate-300 rounded-lg px-2 py-1.5 text-sm w-full" value={form.values[k] ?? ''} onChange={(ev) => setForm({ ...form, values: { ...form.values, [k]: ev.target.value } })}>
                    <option value="">-</option>{opts.map((o: string) => <option key={o}>{o}</option>)}</select>
                  : <Input type={type || 'text'} step="any" value={form.values[k] ?? ''} onChange={(ev: any) => setForm({ ...form, values: { ...form.values, [k]: ev.target.value } })} />}
              </label>))}
            <div className="flex justify-end gap-2 pt-2"><Btn variant="ghost" onClick={() => setForm(null)}>Cancel</Btn><Btn onClick={save}>Save</Btn></div>
          </div>
        </Modal>)}
    </Page>
  )
}
