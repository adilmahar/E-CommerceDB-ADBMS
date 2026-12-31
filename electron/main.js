// Electron main process: creates the window and answers requests from React.
// All database work happens HERE, so credentials never reach the frontend.
const { app, BrowserWindow, ipcMain, dialog, session } = require('electron')
const path = require('path'), fs = require('fs')
require('dotenv').config({ path: path.join(__dirname, '..', '.env') })
const handlers = require('../server/api')
const backup = require('../server/backup')
const pg = require('../server/pg')
const mig = require('../server/migrate')
const dbm = require('../server/db')
const { friendly } = dbm

// Start-up: database up -> run any pending migrations (first start = everything, so the app is ready to use).
// A failing migration is logged but doesn't block the app; Settings shows it and lets you retry.
let bootP
const boot = () => (bootP = bootP || pg.start().then(() => mig.run().catch((e) => console.error('auto-migrate failed:', e.message))))

function createWindow() {
  const win = new BrowserWindow({
    width: 1300, height: 820, backgroundColor: '#000000',
    titleBarStyle: 'hidden', // our own bar; the OS still draws - o X on top of it
    titleBarOverlay: { color: '#000000', symbolColor: '#e5e5ea', height: 36 },
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false },
  })
  win.setMenuBarVisibility(false)
  if (process.argv.includes('--dev')) win.loadURL('http://localhost:5173')
  else win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'))
}

// one channel for everything: invoke('api', name, args)
ipcMain.handle('api', async (_e, name, args) => {
  try {
    if (!handlers[name]) throw new Error('Unknown API call: ' + name)
    await boot() // waits until PostgreSQL is up and migrated (first run: creates and migrates it)
    const data = await handlers[name](args || {})
    return { ok: true, data: JSON.parse(JSON.stringify(data ?? null)) } // dates -> strings
  } catch (err) {
    return { ok: false, error: friendly(err) }
  }
})

// a dropped database connection must never pop up a crash dialog
process.on('uncaughtException', (e) => { console.error('uncaught:', e); if (!/terminating connection|Connection terminated|ECONNRESET/.test(e.message)) dialog.showErrorBox('Error', e.message) })
process.on('unhandledRejection', (e) => console.error('unhandled:', e))

const single = app.requestSingleInstanceLock() // two copies would fight over one database folder
if (!single) app.exit(0)
app.on('second-instance', () => { const w = BrowserWindow.getAllWindows()[0]; if (w) { if (w.isMinimized()) w.restore(); w.focus() } })

app.whenReady().then(() => {
  if (!single) return
  const ud = app.getPath('userData')
  pg.init({ userData: ud, packaged: app.isPackaged, resources: process.resourcesPath })
  backup.init(ud)
  require('../server/spark').init(ud)
  createWindow() // window opens at once; API calls wait for PostgreSQL
  boot().then(() => require('../server/live').start()).catch((e) => console.error('PostgreSQL start failed:', e.message))
})

// Factory reset: back to a brand-new machine (database, backups, logs, caches), then restart the app.
handlers.factoryReset = async () => {
  require('../server/live').stop(); backup.stopSchedule()
  const ud = app.getPath('userData')
  const rm = (p) => fs.rmSync(p, { recursive: true, force: true, maxRetries: 8, retryDelay: 300 })
  if (process.env.PG_MODE === 'external') await mig.reset() // your own server: empty its tables (the server itself stays)
  else { await dbm.close(); await pg.stop(); for (const f of ['pgdata', 'pg-creds.json', 'postgres.log', 'pg-pw.tmp']) rm(path.join(ud, f)) }
  backup.wipe(); require('../server/spark').wipe()
  const ses = session.defaultSession
  await ses.clearStorageData(); await ses.clearCache()
  setTimeout(() => { app.relaunch(); app.exit(0) }, 600) // reply first, then restart: the new start recreates and migrates everything
  return { restarting: true }
}

// stop PostgreSQL cleanly before quitting (avoids crash recovery on the next start)
let quitting = false
app.on('before-quit', (e) => {
  if (quitting) return
  e.preventDefault(); quitting = true
  backup.stopSchedule(); require('../server/live').stop()
  require('../server/db').close() // close connections first, then stop the server
    .then(() => pg.stop()).catch(() => {}).finally(() => app.exit(0))
})
app.on('window-all-closed', () => app.quit())
