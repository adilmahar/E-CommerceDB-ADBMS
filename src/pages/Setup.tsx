import React, { useState } from 'react'
import { call, useLoad } from '../api'
import { Card, Btn, Spinner, Msg, useUi } from '../ui'

export default function Setup() {
  const { data, loading, error, reload } = useLoad(() => call('migrationStatus'))
  const [busy, setBusy] = useState(false)
  const ui = useUi()
  const run = async () => {
    setBusy(true)
    try { const r = await call('runMigrations'); ui.show(r.ran.length ? `Ran: ${r.ran.join(', ')}` : 'Nothing to run'); reload() }
    catch (e: any) { ui.show(e.message, 'error') } finally { setBusy(false) }
  }
  const reset = async () => {
    if (!(await ui.confirm('This DELETES ALL DATA in the local database, then runs the migrations again. (Backup files are not touched.) Continue?'))) return
    setBusy(true)
    try { await call('resetDatabases'); ui.show('Database cleared and migrated') }
    catch (e: any) { ui.show(e.message, 'error') } finally { setBusy(false); reload() }
  }
  const factory = async () => {
    if (!(await ui.confirm('FACTORY RESET: this deletes ALL data in ALL tables, the whole database, every backup file, the backup history, logs, Spark results and cached data. The app restarts as if installed on a new computer.'))) return
    if (!(await ui.confirm('Last chance: this cannot be undone. Really erase everything?'))) return
    setBusy(true)
    try { await call('factoryReset'); ui.show('Everything erased. The app is restarting...') }
    catch (e: any) { ui.show(e.message, 'error'); setBusy(false) }
  }
  return (
    <div className="joined">
      {error && <Msg>{error}</Msg>}
      <Card title="Migration files" action={<Btn onClick={run} loading={busy}>Run pending migrations</Btn>}>
        {loading ? <Spinner /> : <ul className="text-sm space-y-1">{data?.map((m: any) => (
          <li key={m.name}>{m.applied ? '✅' : '⬜'} {m.name}</li>))}</ul>}
      </Card>
      <Card title="Reset database">
        <p className="text-sm mb-2">Clears the local database, then runs all migrations. Backup files on disk stay as they are.</p>
        <Btn variant="danger" onClick={reset} loading={busy}>Clear database and re-run migrations</Btn>
      </Card>
      <Card title="Factory reset (new machine state)">
        <p className="text-sm mb-2">Erases everything: all tables and the whole database, all backups and the backup history, logs, Spark results and cached data. The app then restarts and sets itself up again (new database, migrations run automatically).</p>
        <Btn variant="danger" onClick={factory} loading={busy}>Erase everything and restart</Btn>
      </Card>
      <Msg type="info">Migrations run automatically when the app starts. The database runs inside the app (connection details are handled by the Electron main process only).</Msg>
    </div>
  )
}
