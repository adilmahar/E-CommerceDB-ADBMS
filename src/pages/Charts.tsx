import React from 'react'
import { BarChart, Bar, LineChart, Line, PieChart, Pie, Cell, XAxis, YAxis, Tooltip, Legend, CartesianGrid, ResponsiveContainer } from 'recharts'
import { call, useLoad } from '../api'
import { Page, Card, Spinner, Msg, COLORS, fillMonths } from '../ui'

const Box = ({ children }: any) => <div className="h-64"><ResponsiveContainer>{children}</ResponsiveContainer></div>
const Pie1 = ({ data, k = 'value' }: any) => (
  <Box><PieChart><Pie data={data} dataKey={k} nameKey="name" innerRadius={55} outerRadius={85} paddingAngle={3} cornerRadius={6}>{data.map((_: any, i: number) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}</Pie><Tooltip /><Legend /></PieChart></Box>)

export default function Charts() {
  const { data: d, loading, error } = useLoad(() => call('charts'))
  if (loading) return <Spinner />
  if (error) return <Msg>{error}</Msg>
  return (
    <Page title="Charts" sub="All charts are built from real SQL queries">
      <div className="joined cols">
        <Card title="Revenue over time"><Box><LineChart data={fillMonths(d.monthly)}><CartesianGrid vertical={false} stroke="#2c2c2e" /><XAxis dataKey="month" /><YAxis /><Tooltip /><Line type="monotone" dot={fillMonths(d.monthly).length < 4} isAnimationActive={false} connectNulls activeDot={{ r: 5 }} dataKey="revenue" stroke="#5b83b8" strokeWidth={3} /></LineChart></Box></Card>
        <Card title="Best-selling products (units)"><Box><BarChart data={d.bestSellers} layout="vertical"><CartesianGrid vertical={false} stroke="#2c2c2e" /><XAxis type="number" /><YAxis type="category" dataKey="name" width={120} /><Tooltip /><Bar radius={[0, 6, 6, 0]} maxBarSize={18} dataKey="units" fill="#5b83b8" /></BarChart></Box></Card>
        <Card title="Sales by category"><Pie1 data={d.byCategory} k="revenue" /></Card>
        <Card title="Inventory levels (lowest 12)"><Box><BarChart data={d.inventory}><CartesianGrid vertical={false} stroke="#2c2c2e" /><XAxis dataKey="name" hide /><YAxis /><Tooltip /><Legend /><Bar radius={[6, 6, 0, 0]} maxBarSize={32} dataKey="quantity" fill="#5b83b8" /><Bar radius={[6, 6, 0, 0]} maxBarSize={32} dataKey="reorder_level" fill="#9db3cf" /></BarChart></Box></Card>
        <Card title="Orders by status"><Pie1 data={d.orderStatus} /></Card>
        <Card title="Transaction outcomes">{d.txnOutcome.length ? <Pie1 data={d.txnOutcome} /> : <p className="text-sm text-slate-400">No transactions yet.</p>}</Card>
      </div>
    </Page>
  )
}
