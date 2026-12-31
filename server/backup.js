// Local backups: pg_dump of the local primary database -> .dump files in a folder on this computer.
// Restore = pg_restore of a chosen file back into the primary database.
const { spawn } = require('child_process'), fs = require('fs'), path = require('path')
const db = require('./db'), pg = require('./pg')
const { Client } = require('pg')
let dir, histFile, timer = null, schedule = { running: false, minutes: 0, nextAt: null }
const KEEP = Math.max(1, parseInt(process.env.BACKUP_KEEP, 10) || 20) // newest N dump files are kept

exports.init = (userData) => {
  dir = process.env.BACKUP_DIR ? path.resolve(process.env.BACKUP_DIR) : path.join(userData, 'backups')
  fs.mkdirSync(dir, { recursive: true }); histFile = path.join(dir, 'history.json')
}
// history is kept in a local file (not in the DB) so a restore can't overwrite it
const readHist = () => { try { return JSON.parse(fs.readFileSync(histFile, 'utf8')) } catch { return [] } }
const addHist = (h) => fs.writeFileSync(histFile, JSON.stringify([h, ...readHist()].slice(0, 100), null, 1))
const countsFile = (file) => file + '.counts.json'

function run(cmd, args) {
  return new Promise((resolve) => {
    const p = spawn(cmd, args, { windowsHide: true }); let err = ''
    p.stderr.on('data', (d) => (err += d))
    p.on('error', (e) => resolve({ code: -1, err: `${cmd} not found - install the PostgreSQL client tools and add them to PATH. (${e.message})` }))
    p.on('close', (code) => resolve({ code, err }))
  })
}

// row count of every user table
async function counts(client) {
  const { rows } = await client.query(`SELECT format('%I.%I', schemaname, tablename) AS t FROM pg_tables
    WHERE schemaname !~ '^pg_' AND schemaname <> 'information_schema' ORDER BY 1`)
  const out = {}
  for (const { t } of rows) out[t] = (await client.query(`SELECT COUNT(*)::int AS n FROM ${t}`)).rows[0].n
  return out
}
async function countsOf(url) {
  const c = new Client({ connectionString: url })
  c.on('error', () => {})
  await c.connect()
  try { return await counts(c) } finally { await c.end() }
}
function compare(expected, actual) {
  const rows = [...new Set([...Object.keys(expected), ...Object.keys(actual)])].map((t) => ({ table: t, expected: expected[t] ?? null, restored: actual[t] ?? null, match: expected[t] === actual[t] }))
  return { ok: rows.length > 0 && rows.every((r) => r.match), rows }
}

// Load a dump file into the database at "url": everything in it is dropped first, then recreated from the file.
// Runs as one transaction, so on any error the database stays unchanged.
async function restoreInto(file, url) {
  const sql = file + '.sql'
  let r = await run(pg.bin('pg_restore'), ['--no-owner', '--no-privileges', '--file', sql, file])
  if (r.code !== 0) throw new Error('pg_restore failed: ' + r.err)
  try {
    const wipe = `DO $wipe$ DECLARE s text; BEGIN
      FOR s IN SELECT nspname FROM pg_namespace WHERE nspname = 'public' OR (pg_get_userbyid(nspowner) = current_user AND nspname !~ '^pg_' AND nspname <> 'information_schema')
      LOOP EXECUTE format('DROP SCHEMA %I CASCADE', s); END LOOP;
    END $wipe$;
    CREATE SCHEMA public;
    `
    const body = fs.readFileSync(sql, 'utf8').replace(/^SET transaction_timeout.*$/m, '').replace(/^CREATE SCHEMA public;$/m, '')
    // \restrict must stay ahead of our statements, so the wipe goes just before the first SET
    fs.writeFileSync(sql, body.replace(/^SET /m, () => wipe + 'SET '))
    r = await run(pg.bin('psql'), ['--no-psqlrc', '--quiet', '--single-transaction', '--set', 'ON_ERROR_STOP=1', '--file', sql, url])
  } finally { fs.rmSync(sql, { force: true }) }
  if (r.code !== 0) throw new Error('Restore failed: ' + r.err)
}

// Restore the dump into a temporary database, count its rows, delete it again.
async function restoredCounts(file) {
  const tmp = db.dbName() + '_verify_tmp', admin = await db.admin(), q = `"${tmp}"`
  try {
    await admin.query(`DROP DATABASE IF EXISTS ${q} WITH (FORCE)`)
    await admin.query(`CREATE DATABASE ${q}`)
    const url = db.urlFor(tmp)
    await restoreInto(file, url)
    return await countsOf(url)
  } finally {
    await admin.query(`DROP DATABASE IF EXISTS ${q} WITH (FORCE)`).catch(() => {})
    await admin.end()
  }
}

const dumps = () => fs.readdirSync(dir).filter((f) => f.endsWith('.dump')).sort().reverse() // newest first
const resolveFile = (name) => {
  const f = name ? path.basename(name) : dumps()[0] // basename: no path tricks from the UI
  if (!f || !fs.existsSync(path.join(dir, f))) throw new Error('No backup file found. Run "Backup now" first.')
  return path.join(dir, f)
}
function prune() {
  for (const f of dumps().slice(KEEP)) { fs.rmSync(path.join(dir, f), { force: true }); fs.rmSync(countsFile(path.join(dir, f)), { force: true }) }
}

// Delete one backup file (and its saved counts). The file must be named explicitly.
exports.remove = async ({ file } = {}) => {
  if (!file) throw new Error('No backup file selected.')
  const f = resolveFile(file)
  fs.rmSync(f, { force: true }); fs.rmSync(countsFile(f), { force: true })
  return { deleted: path.basename(f) }
}

// Verify a backup file: restore it into a temporary database and compare with the counts taken when it was made.
exports.verify = async ({ file } = {}) => {
  const f = resolveFile(file)
  if (!fs.existsSync(countsFile(f))) throw new Error('No saved row counts for this file, cannot verify.')
  return compare(JSON.parse(fs.readFileSync(countsFile(f), 'utf8')), await restoredCounts(f))
}

exports.backupNow = async (kind = 'manual') => {
  const started = new Date(), file = path.join(dir, `backup_${started.toISOString().replace(/[:.]/g, '-')}.dump`)
  const h = { kind, file: path.basename(file), started_at: started.toISOString() }
  try {
    const url = db.url()
    let expected
    const c = new Client({ connectionString: url })
    c.on('error', () => {})
    await c.connect()
    try {
      // one consistent snapshot: the counts and the dump describe exactly the same moment
      await c.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY')
      const snap = (await c.query('SELECT pg_export_snapshot() AS id')).rows[0].id
      expected = await counts(c)
      if (!Object.keys(expected).length) throw new Error('Database has no tables, nothing to back up. Run the migrations first.')
      const r = await run(pg.bin('pg_dump'), ['--format=custom', '--no-owner', '--no-privileges', `--snapshot=${snap}`, '--file', file, url])
      if (r.code !== 0) { fs.rmSync(file, { force: true }); throw new Error('pg_dump failed: ' + r.err) }
    } finally { await c.end() }
    fs.writeFileSync(countsFile(file), JSON.stringify(expected))
    h.size_kb = Math.round(fs.statSync(file).size / 1024)
    const v = compare(expected, await restoredCounts(file))
    h.verified = v.ok; h.status = v.ok ? 'success' : 'failed'
    h.message = v.ok ? 'Saved and verified' : 'Row counts differ: ' + v.rows.filter((x) => !x.match).map((x) => `${x.table}: ${x.expected} vs ${x.restored}`).join(', ')
    prune()
  } catch (e) { h.status = 'failed'; h.verified = false; h.message = e.message.slice(0, 3000) }
  h.finished_at = new Date().toISOString(); addHist(h); return h
}

// Replace the primary database with a backup file (default: newest). A safety backup of the current data is made first.
exports.restore = async ({ file } = {}) => {
  const f = resolveFile(file), started = new Date()
  const h = { kind: 'restore', file: path.basename(f), started_at: started.toISOString() }
  try {
    const safety = await exports.backupNow('pre-restore')
    if (safety.status !== 'success') throw new Error('Safety backup of the current data failed, restore cancelled: ' + safety.message)
    // note: live traffic / open pages may hold locks briefly; the restore runs in one transaction
    await restoreInto(f, db.url())
    const expected = fs.existsSync(countsFile(f)) ? JSON.parse(fs.readFileSync(countsFile(f), 'utf8')) : null
    if (expected) {
      const v = compare(expected, await countsOf(db.url()))
      h.verified = v.ok; h.status = v.ok ? 'success' : 'failed'
      h.message = v.ok ? 'Primary restored from ' + h.file : 'Row counts differ after restore: ' + v.rows.filter((x) => !x.match).map((x) => `${x.table}: ${x.expected} vs ${x.restored}`).join(', ')
    } else { h.verified = false; h.status = 'success'; h.message = 'Primary restored from ' + h.file + ' (no saved counts to verify)' }
  } catch (e) { h.status = 'failed'; h.verified = false; h.message = e.message.slice(0, 3000) }
  h.finished_at = new Date().toISOString(); addHist(h); return h
}

// delete every backup file and the history (factory reset)
exports.wipe = () => {
  exports.stopSchedule()
  for (const f of fs.readdirSync(dir)) if (/^(backup_.*\.dump(\.counts\.json|\.sql)?|restore_.*|history\.json)$/.test(f)) fs.rmSync(path.join(dir, f), { force: true })
}
exports.startSchedule = ({ minutes }) => {
  clearInterval(timer)
  schedule = { running: true, minutes, nextAt: Date.now() + minutes * 60000 }
  timer = setInterval(() => { schedule.nextAt = Date.now() + minutes * 60000; exports.backupNow('auto') }, minutes * 60000)
  return schedule
}
exports.stopSchedule = () => { clearInterval(timer); schedule = { running: false, minutes: 0, nextAt: null }; return schedule }
exports.status = () => ({
  primaryConfigured: !!process.env.DATABASE_URL, dir, keep: KEEP,
  files: dumps().map((f) => ({ name: f, size_kb: Math.round(fs.statSync(path.join(dir, f)).size / 1024) })),
  schedule, history: readHist(),
})
