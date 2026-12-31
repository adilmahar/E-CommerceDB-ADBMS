import React, { useState } from 'react'
import { BarChart, Bar, XAxis, YAxis, Tooltip, Legend, CartesianGrid, ResponsiveContainer } from 'recharts'
import { call, useLoad } from '../api'
import { Page, Card, Btn, DataTable, Spinner, Msg, useUi } from '../ui'

const Box = ({ children }: any) => <div className="h-64"><ResponsiveContainer>{children}</ResponsiveContainer></div>

export default function Warehouse() {
  const a = useLoad(() => call('whAnalytics')), log = useLoad(() => call('etlLog'))
  const [busy, setBusy] = useState('')
  const ui = useUi()
  const etl = async () => {
    setBusy('etl')
    try { const r = await call('etlRun'); ui.show(`ETL loaded ${r.rows} fact rows in ${r.ms} ms`); a.reload(); log.reload() } catch (e: any) { ui.show(e.message, 'error') } setBusy('')
  }
  return (
    <Page title="Data Warehouse" sub="OLTP tables → ETL (dw.run_etl) → Snowflake schemas (sales, payments, inventory) in the 'dw' schema.">
      <div className="joined">
      <Card title="ETL pipeline" action={<Btn onClick={etl} loading={busy === 'etl'}>Run ETL now</Btn>}>
        <p className="text-sm text-slate-500 mb-2"><b>Extract</b> orders, items, customers, products → <b>Transform</b> (join names, split dates, fix NULLs) → <b>Load</b> dimensions and fact tables.</p>
        {!log.loading && <DataTable rows={log.data} pageSize={3} />}
      </Card>
      {(a.loading ? <Spinner /> : a.error ? <Msg>{a.error}</Msg> : !a.data.monthly.length ? <Msg type="info">The warehouse is empty. Click “Run ETL now”.</Msg> : (
        <div className="joined cols">
          <Card title="Monthly revenue"><Box><BarChart data={a.data.monthly}><CartesianGrid vertical={false} stroke="#2c2c2e" /><XAxis dataKey="period" /><YAxis /><Tooltip /><Bar radius={[6, 6, 0, 0]} maxBarSize={32} dataKey="revenue" fill="#5b83b8" /></BarChart></Box></Card>
          <Card title="Yearly comparison"><Box><BarChart data={a.data.yearly}><CartesianGrid vertical={false} stroke="#2c2c2e" /><XAxis dataKey="year" /><YAxis /><Tooltip /><Legend /><Bar radius={[6, 6, 0, 0]} maxBarSize={32} dataKey="revenue" fill="#5b83b8" /><Bar radius={[6, 6, 0, 0]} maxBarSize={32} dataKey="orders" fill="#9db3cf" /></BarChart></Box></Card>
          <Card title="Revenue by category"><Box><BarChart data={a.data.category}><CartesianGrid vertical={false} stroke="#2c2c2e" /><XAxis dataKey="category" /><YAxis /><Tooltip /><Bar radius={[6, 6, 0, 0]} maxBarSize={32} dataKey="revenue" fill="#5b83b8" /></BarChart></Box></Card>
          <Card title="Revenue by country "><DataTable rows={a.data.byCountry} pageSize={6} /></Card>
          <Card title="Product performance"><DataTable rows={a.data.topProducts} pageSize={6} /></Card>
          <Card title="Customer analytics"><DataTable rows={a.data.topCustomers} pageSize={6} /></Card>
          <Card title="Payments"><DataTable rows={a.data.payments} pageSize={6} /></Card>
          <Card title="Inventory"><DataTable rows={a.data.inventory} pageSize={6} /></Card>
        </div>))}
      </div>
    </Page>
  )
}
