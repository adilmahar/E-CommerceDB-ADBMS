// Embedded PostgreSQL (Windows): runs the bundled server from vendor/pgsql (dev) or resources/pgsql (installed app).
// Data lives in <userData>/pgdata. Set PG_MODE=external in .env to use your own server via DATABASE_URL instead.
const { spawn } = require('child_process'), fs = require('fs'), path = require('path'), net = require('net'), crypto = require('crypto')
const DB_NAME = 'ecommerce_dbms', PREFERRED_PORT = 54329
let home, userData, dataDir, logFile, credsFile, startP = null, started = false
const embedded = () => process.env.PG_MODE !== 'external'
const exe = (n) => n + (process.platform === 'win32' ? '.exe' : '')

exports.init = ({ userData: ud, packaged, resources }) => {
  userData = ud; dataDir = path.join(ud, 'pgdata'); logFile = path.join(ud, 'postgres.log'); credsFile = path.join(ud, 'pg-creds.json')
  home = process.env.PG_HOME || (packaged ? path.join(resources, 'pgsql') : path.join(__dirname, '..', 'vendor', 'pgsql'))
}
// full path of a PostgreSQL tool (pg_dump, pg_restore, psql ...); plain name when using an external server
exports.bin = (name) => (embedded() && home ? path.join(home, 'bin', exe(name)) : name)

function exec(cmd, args, quiet) {
  return new Promise((resolve) => {
    // quiet = ignore all pipes (pg_ctl start would otherwise keep them open as long as the server lives)
    const p = spawn(cmd, args, { windowsHide: true, stdio: quiet ? 'ignore' : ['ignore', 'pipe', 'pipe'] }); let out = ''
    p.stdout?.on('data', (d) => (out += d)); p.stderr?.on('data', (d) => (out += d))
    p.on('error', (e) => resolve({ code: -1, out: e.message }))
    p.on('exit', (code) => resolve({ code, out }))
  })
}
function freePort(pref) {
  return new Promise((resolve) => {
    const s = net.createServer()
    s.once('error', () => resolve(freePort(0)))
    s.listen(pref, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)) })
  })
}
const tail = () => { try { return fs.readFileSync(logFile, 'utf8').split('\n').slice(-8).join('\n') } catch { return '' } }

async function doStart() {
  if (!embedded()) return // external server: DATABASE_URL comes from .env
  const ctl = exports.bin('pg_ctl')
  if (!fs.existsSync(ctl)) throw new Error(`Bundled PostgreSQL not found (${ctl}). Run "npm run setup:pg" first.`)
  if (!fs.existsSync(path.join(home, 'share', 'postgres.bki'))) throw new Error(`Bundled PostgreSQL is incomplete (${home}). Delete the "vendor" folder and run "npm run setup:pg".`)
  fs.mkdirSync(userData, { recursive: true })
  let creds
  try { creds = JSON.parse(fs.readFileSync(credsFile, 'utf8')) } catch { creds = { password: crypto.randomBytes(16).toString('hex') } }
  fs.writeFileSync(credsFile, JSON.stringify(creds))

  // data folder made by a different PostgreSQL major version (e.g. 17 vs the bundled 16) can't be opened: remove it, a new one is created below
  try {
    const vf = path.join(dataDir, 'PG_VERSION')
    if (fs.existsSync(vf)) {
      const have = parseInt(fs.readFileSync(vf, 'utf8').trim(), 10)
      const out = (await exec(exports.bin('postgres'), ['--version'])).out, want = parseInt((out.match(/(\d+)(?:\.\d+)?\s*$/m) || out.match(/(\d+)\.\d+/) || [])[1], 10)
      if (have && want && have !== want) {
        fs.writeFileSync(logFile, `${new Date().toISOString()} data folder is PostgreSQL ${have}, app uses ${want}: removing old data and creating a new database\n`, { flag: 'a' })
        try { fs.rmSync(dataDir, { recursive: true, force: true, maxRetries: 8, retryDelay: 400 }) }
        catch (e) { throw new Error(`The old database folder (PostgreSQL ${have}) could not be removed: ${e.message}. Close any postgres.exe in Task Manager and delete ${dataDir} by hand.`) }
      }
    }
  } catch (e) { if (/could not be removed/.test(e.message)) throw e }
  if (!fs.existsSync(path.join(dataDir, 'PG_VERSION'))) { // first run: create the cluster
    fs.rmSync(dataDir, { recursive: true, force: true }) // leftovers of an interrupted reset/init
    const pwf = path.join(userData, 'pg-pw.tmp'); fs.writeFileSync(pwf, creds.password)
    const r = await exec(exports.bin('initdb'), ['-D', dataDir, '-U', 'postgres', '-A', 'scram-sha-256', '--pwfile', pwf, '-E', 'UTF8', '--locale=C'])
    fs.rmSync(pwf, { force: true })
    if (r.code !== 0) { fs.rmSync(dataDir, { recursive: true, force: true }); throw new Error('initdb failed: ' + r.out.slice(-600)) }
  }
  let port
  if ((await exec(ctl, ['status', '-D', dataDir])).code === 0) { // still running from an earlier crash: reuse it
    port = parseInt(fs.readFileSync(path.join(dataDir, 'postmaster.pid'), 'utf8').split('\n')[3], 10)
  } else {
    port = await freePort(PREFERRED_PORT)
    const r = await exec(ctl, ['start', '-D', dataDir, '-l', logFile, '-w', '-t', '60', '-o', `-p ${port} -c listen_addresses=127.0.0.1`], true)
    if (r.code !== 0) throw new Error('PostgreSQL did not start. ' + tail() + ' (Windows may need the Visual C++ 2015-2022 x64 runtime.)')
  }
  started = true
  process.env.DATABASE_URL = `postgresql://postgres:${creds.password}@127.0.0.1:${port}/${DB_NAME}`
}
exports.start = () => (startP = startP || doStart())
exports.ready = () => exports.start()
exports.stop = async () => {
  if (!embedded() || !started) return
  started = false
  await exec(exports.bin('pg_ctl'), ['stop', '-D', dataDir, '-m', 'fast', '-w', '-t', '30'])
}
