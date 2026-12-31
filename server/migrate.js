// Runs the .sql files in /migrations in order. Applied files are saved in schema_migrations.
const fs = require('fs'), path = require('path')
const { primary, ensureDatabase } = require('./db')
const dir = path.join(__dirname, '..', 'migrations')

async function status(pool = primary()) {
  await ensureDatabase()
  await pool.query('CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, applied_at TIMESTAMPTZ DEFAULT now())')
  const done = (await pool.query('SELECT name FROM schema_migrations')).rows.map((r) => r.name)
  return fs.readdirSync(dir).filter((f) => f.endsWith('.sql')).sort().map((f) => ({ name: f, applied: done.includes(f) }))
}
async function run(pool = primary()) {
  const list = await status(pool), ran = []
  for (const m of list.filter((x) => !x.applied)) {
    const client = await pool.connect()
    try {
      await client.query('BEGIN')
      await client.query(fs.readFileSync(path.join(dir, m.name), 'utf8'))
      await client.query('INSERT INTO schema_migrations(name) VALUES($1)', [m.name])
      await client.query('COMMIT')
      ran.push(m.name)
    } catch (e) {
      await client.query('ROLLBACK')
      throw new Error(`Migration ${m.name} failed: ${e.message}`)
    } finally { client.release() }
  }
  return { ran, status: await status(pool) }
}
// DANGER: deletes everything in the database
async function clear(pool) {
  const { rows } = await pool.query(`SELECT quote_ident(nspname) AS s FROM pg_namespace
    WHERE nspname = 'public' OR (pg_get_userbyid(nspowner) = current_user AND nspname !~ '^pg_' AND nspname <> 'information_schema')`)
  // one query string = one transaction, so a failure changes nothing
  await pool.query(rows.map((r) => `DROP SCHEMA ${r.s} CASCADE;`).join('') + 'CREATE SCHEMA public;')
}
async function reset() {
  await ensureDatabase()
  await clear(primary())
  await run(primary())
  return { status: await status() }
}
module.exports = { status: () => status(), run: () => run(), reset }
