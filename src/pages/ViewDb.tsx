import React, { useState } from 'react'
import { call, useLoad } from '../api'
import { Page, Card, Btn, DataTable, Tabs, Spinner, Msg } from '../ui'

// Relationship diagram: a table sits one column to the right of the tables it references.
function Diagram({ tables, relations }: any) {
  const names: string[] = tables.map((t: any) => `${t.schema}.${t.name}`)
  const depth = (n: string, seen: string[] = []): number => {
    const parents = relations.filter((r: any) => r.from_table === n && r.to_table !== n && !seen.includes(r.to_table))
    return parents.length ? 1 + Math.max(...parents.map((r: any) => depth(r.to_table, [...seen, n]))) : 0
  }
  const pos: any = {}, count: number[] = []
  names.forEach((n) => { const d = depth(n); count[d] = count[d] || 0; pos[n] = { x: 10 + d * 260, y: 10 + count[d]++ * 56 } })
  const w = count.length * 260, h = Math.max(...Array.from(count, (c) => c || 0)) * 56 + 10
  return (
    <div className="overflow-auto"><svg width={w} height={h} fontSize="12">
      {relations.map((r: any) => {
        const a = pos[r.to_table], b = pos[r.from_table]
        if (!a || !b) return null
        return <path key={r.from_table + r.name} d={`M${a.x + 200},${a.y + 18} C${a.x + 235},${a.y + 18} ${b.x - 35},${b.y + 18} ${b.x},${b.y + 18}`} fill="none" stroke="#5b83b8" opacity="0.7"><title>{r.from_table}: {r.definition}</title></path>
      })}
      {names.map((n) => <g key={n}><rect x={pos[n].x} y={pos[n].y} width="200" height="36" rx="8" fill="none" stroke="#7d9cc4" />
        <text x={pos[n].x + 100} y={pos[n].y + 22} textAnchor="middle" fill="currentColor">{n}</text></g>)}
    </svg></div>)
}

const TABS = [['tables', 'Tables'], ['relations', 'Relations'], ['constraints', 'Constraints'], ['indexes', 'Indexes'], ['triggers', 'Triggers'], ['views', 'Views'], ['functions', 'Functions'], ['sequences', 'Sequences']]

export default function ViewDb() {
  const info = useLoad(() => call('dbOverview'))
  const [tab, setTab] = useState('tables'), [sel, setSel] = useState<any>(null), [rows, setRows] = useState<any[] | null>(null), [err, setErr] = useState('')
  if (info.loading) return <Spinner />
  if (info.error) return <Msg>{info.error}</Msg>
  const d = info.data
  const open = async (t: any) => {
    setSel(t); setRows(null); setErr('')
    try { setRows(await call('dbRows', { schema: t.schema, table: t.name })) } catch (e: any) { setErr(e.message) }
  }
  return (
    <Page title="View DB" sub="Read-only view of this project's database (schemas public and dw). Click a row to see it in full.">
      <Card title="Database" action={<Btn variant="ghost" onClick={() => { info.reload(); setSel(null) }}>Refresh</Btn>}><DataTable rows={d.db} /></Card>
      <Tabs tabs={TABS} value={tab} onChange={setTab} />
      {tab === 'relations' && <Card title="Relationship diagram"><Diagram tables={d.tables} relations={d.relations} /></Card>}
      <Card key={tab} title={tab === 'tables' ? 'Tables (click one to open it)' : TABS.find((t) => t[0] === tab)![1]}>
        <DataTable rows={d[tab]} onRow={tab === 'tables' ? open : undefined} />
      </Card>
      {tab === 'tables' && sel && <>
        <Card key={'c' + sel.schema + sel.name} title={`${sel.schema}.${sel.name}: columns`}><DataTable rows={d.columns.filter((c: any) => c.schema === sel.schema && c.table === sel.name)} /></Card>
        <Card key={'r' + sel.schema + sel.name} title={`${sel.schema}.${sel.name}: data (first 200 rows)`}>{err ? <Msg>{err}</Msg> : rows ? <DataTable rows={rows} /> : <Spinner />}</Card>
      </>}
    </Page>
  )
}
