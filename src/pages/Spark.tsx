import React, { useState } from 'react'
import { BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid, ResponsiveContainer } from 'recharts'
import { call, useLoad } from '../api'
import { Page, Card, Btn, DataTable, Msg, useUi } from '../ui'

export default function Spark() {
  const last = useLoad(() => call('sparkLast'))
  const [busy, setBusy] = useState(false), [res, setRes] = useState<any>(null), [err, setErr] = useState('')
  const ui = useUi()
  const run = async () => {
    setBusy(true); setErr('')
    try { const r = await call('sparkRun'); setRes(r.result); ui.show(`Spark processed ${r.exported} rows`); last.reload() } catch (e: any) { setErr(e.message) } setBusy(false)
  }
  const exportOnly = async () => { try { const r = await call('sparkExport'); ui.show(`Exported ${r.rows} rows to ${r.file}`) } catch (e: any) { ui.show(e.message, 'error') } }
  const r = res || last.data?.result
  return (
    <Page title="Big Data with Apache Spark" sub="Exports paid orders to CSV, runs spark/analytics.py (PySpark, local mode) and saves the results in dw.spark_results.">
      <div className="joined">
      <Card title="Run analytics" action={<div className="flex gap-2"><Btn variant="ghost" onClick={exportOnly}>Export CSV only</Btn><Btn onClick={run} loading={busy}>Export + Run Spark</Btn></div>}>
        <p className="text-sm text-slate-500">Python, PySpark and Java are included with the app. The first run takes ~20–40 seconds.</p>
      </Card>
      {err && <Msg>{err}</Msg>}
      {r && (
        <div className="joined cols">
          <Card title="Summary"><DataTable rows={[r.summary]} pageSize={1} /></Card>
          <Card title="Monthly revenue + growth %"><div className="h-52"><ResponsiveContainer><BarChart data={r.monthly}><CartesianGrid vertical={false} stroke="#2c2c2e" /><XAxis dataKey="month" /><YAxis /><Tooltip /><Bar radius={[6, 6, 0, 0]} maxBarSize={32} dataKey="revenue" fill="#5b83b8" /></BarChart></ResponsiveContainer></div></Card>
          <Card title="Top products"><DataTable rows={r.top_products} pageSize={5} /></Card>
          <Card title="Top customers"><DataTable rows={r.top_customers} pageSize={5} /></Card>
          <Card title="By category"><DataTable rows={r.by_category} pageSize={5} /></Card>
          <Card title="By country"><DataTable rows={r.by_country} pageSize={5} /></Card>
        </div>)}
      </div>
    </Page>
  )
}
