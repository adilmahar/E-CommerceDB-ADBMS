import React, { useState } from 'react'
import { call, useLoad } from '../api'
import { Page, Card, Btn, Input, DataTable, Spinner, Msg, Stat, useUi } from '../ui'

export default function Backup() {
  const st = useLoad(() => call('backupStatus'))
  const [busy, setBusy] = useState(''), [mins, setMins] = useState(60), [ver, setVer] = useState<any>(null), [sel, setSel] = useState('')
  const ui = useUi()
  const act = async (name: string, fn: () => Promise<any>, okText: string, confirmText?: string) => {
    if (confirmText && !(await ui.confirm(confirmText))) return
    setBusy(name)
    try { const r = await fn(); if (r?.status === 'failed') ui.show(r.message, 'error'); else ui.show(okText); st.reload() }
    catch (e: any) { ui.show(e.message, 'error') } finally { setBusy('') }
  }
  if (st.loading) return <Spinner />
  const s = st.data, last = s?.history?.[0], file = sel || s.files[0]?.name || ''
  return (
    <Page title="Backup & Recovery" sub="pg_dump of the local PostgreSQL database → .dump files on this computer. Needs PostgreSQL client tools installed.">
      {st.error && <Msg>{st.error}</Msg>}
      <div className="joined">
      <div className="stats">
        <Stat label="Primary DB" value={s.primaryConfigured ? 'Configured' : 'Missing'} />
        <Stat label="Local backups" value={`${s.files.length} file(s)`} sub={`keeps newest ${s.keep}`} />
        <Stat label="Last backup" value={last ? last.status : 'none'} sub={last?.finished_at && new Date(last.finished_at).toLocaleString()} />
        <Stat label="Schedule" value={s.schedule.running ? `every ${s.schedule.minutes} min` : 'off'} sub={s.schedule.nextAt && 'next: ' + new Date(s.schedule.nextAt).toLocaleTimeString()} />
      </div>
      <div>
        <Card title="Backup and restore">
          <div className="text-sm mb-3">Folder: <code>{s.dir}</code></div>
          <div className="flex gap-2 flex-wrap items-center mb-3">
            <span className="text-sm">Backup file:</span>
            <select className="border border-slate-300 rounded-lg px-2 py-1.5 text-sm" value={file} onChange={(e) => setSel(e.target.value)}>
              {s.files.length === 0 && <option value="">(none yet)</option>}
              {s.files.map((f: any, i: number) => <option key={f.name} value={f.name}>{f.name} ({f.size_kb} KB){i === 0 ? ' - newest' : ''}</option>)}
            </select>
            <Btn variant="danger" disabled={!file} onClick={() => act('d', async () => { await call('backupDelete', { file }); setSel('') }, 'Backup deleted', `Delete ${file} permanently? This cannot be undone.`)}>Delete</Btn>
          </div>
          <div className="flex gap-2 flex-wrap items-center">
            <Btn loading={busy === 'b'} onClick={() => act('b', () => call('backupNow'), 'Backup finished')}>Backup now</Btn>
            <Btn variant="ghost" loading={busy === 'v'} onClick={async () => { setBusy('v'); try { setVer(await call('backupVerify', { file: file })) } catch (e: any) { ui.show(e.message, 'error') } setBusy('') }}>Verify</Btn>
            <Btn variant="danger" loading={busy === 'r'} onClick={() => act('r', () => call('backupRestore', { file }), 'Primary database restored', `Restore the database from ${file || 'the newest backup'}? Newer data will be overwritten (a safety backup is made first).`)}>Restore</Btn>
          </div>
          <div className="flex gap-2 items-center mt-3 text-sm">Auto every <Input type="number" className="!w-20" value={mins} onChange={(e: any) => setMins(+e.target.value)} /> min
            {s.schedule.running ? <Btn variant="ghost" onClick={() => act('s', () => call('scheduleStop'), 'Schedule stopped')}>Stop</Btn>
              : <Btn variant="ghost" onClick={() => act('s', () => call('scheduleStart', { minutes: mins }), 'Schedule started')}>Start</Btn>}</div>
        </Card>
      </div>
      {ver && <Card title={ver.ok ? '✅ Backup verified: all counts match' : '❌ Counts differ'}><DataTable rows={ver.rows} pageSize={10} /></Card>}
      <Card title="Backup history"><DataTable rows={s.history} pageSize={8} /></Card>
      </div>
    </Page>
  )
}
