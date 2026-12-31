import React from 'react'
import { LineChart, Line, XAxis, YAxis, Tooltip, CartesianGrid, ResponsiveContainer } from 'recharts'
import { call, useLoad } from '../api'
import { Page, Card, Stat, Spinner, Msg, DataTable, money, fillMonths } from '../ui'

export default function Dashboard() {
  const { data, loading, error } = useLoad(() => call('dashboard'), [], 3000)
  if (loading) return <Spinner />
  if (error) return <Page title="Dashboard"><Msg>{error}<br />Tip: check your .env file and run the migrations in Settings.</Msg></Page>
  const s = data.stats, m = fillMonths(data.monthly)
  return (
    <Page title="Dashboard" sub="Live numbers from the local PostgreSQL database">
      <div className="joined">
      <div className="stats">
        <Stat label="Customers" value={s.customers} /><Stat label="Products" value={s.products} />
        <Stat label="Orders" value={s.orders} /><Stat label="Revenue" value={money(s.revenue)} />
        <Stat label="Pending orders" value={s.pending} /><Stat label="Units in stock" value={s.units} />
        <Stat label="Low stock items" value={s.low_stock} /><Stat label="Out of stock" value={s.out_of_stock} />
      </div>
      <Card title="Revenue by month">
        <div className="h-64"><ResponsiveContainer><LineChart data={m}>
          <CartesianGrid vertical={false} strokeDasharray="3 3" stroke="#2c2c2e" /><XAxis dataKey="month" /><YAxis /><Tooltip />
          <Line type="monotone" dot={m.length < 4} isAnimationActive={false} connectNulls activeDot={{ r: 5 }} dataKey="revenue" stroke="#5b83b8" strokeWidth={3} /></LineChart></ResponsiveContainer></div>
      </Card>
      <Card title="All transactions"><DataTable rows={data.recent} /></Card>
      </div>
    </Page>
  )
}
