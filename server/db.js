// One connection pool to the local PostgreSQL server (DATABASE_URL in .env).
const { Pool, Client, types } = require('pg')
types.setTypeParser(1700, (v) => parseFloat(v)) // NUMERIC -> number
types.setTypeParser(20, (v) => parseInt(v, 10)) // BIGINT  -> number

let pool
exports.url = () => {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is missing. Create a .env file (see .env.example).')
  return process.env.DATABASE_URL
}
exports.primary = () => {
  if (!pool) {
    pool = new Pool({ connectionString: exports.url(), max: 10 })
    // an idle connection can be cut (server stopped / restarted); without this handler Node treats it as a crash
    pool.on('error', (e) => console.warn('db pool:', e.message))
  }
  return pool
}
// close all connections (called before the bundled server is stopped)
exports.close = async () => { const p = pool; pool = null; if (p) await p.end().catch(() => {}) }
exports.query = async (text, params) => (await exports.primary().query(text, params)).rows

// same server, different database name (used for the maintenance DB and the temporary verify DB)
exports.urlFor = (dbName, url = exports.url()) => { const u = new URL(url); u.pathname = '/' + encodeURIComponent(dbName); return u.toString() }
exports.dbName = (url = exports.url()) => decodeURIComponent(new URL(url).pathname.slice(1)) || 'postgres'

// connect to the "postgres" maintenance database (to create / drop other databases)
exports.admin = async () => {
  const c = new Client({ connectionString: exports.urlFor('postgres') })
  c.on('error', () => {})
  await c.connect()
  return c
}
// create the database from DATABASE_URL if it does not exist yet (needs CREATEDB right, postgres user has it)
let ensured = false
exports.ensureDatabase = async () => {
  if (ensured) return
  const name = exports.dbName(), c = await exports.admin()
  try {
    const { rowCount } = await c.query('SELECT 1 FROM pg_database WHERE datname = $1', [name])
    if (!rowCount) await c.query(`CREATE DATABASE "${name.replace(/"/g, '""')}"`)
    ensured = true
  } finally { await c.end() }
}

// turn PostgreSQL error codes into readable messages
exports.friendly = (err) => {
  const m = {
    '23503': 'Foreign key error: this record is linked to other records.',
    '23505': 'Duplicate value: a unique constraint was violated.',
    '23514': 'A CHECK constraint failed (invalid value).',
    '23502': 'A required (NOT NULL) field is missing.',
    '28P01': 'Wrong username or password in DATABASE_URL.',
    '3D000': 'The database in DATABASE_URL does not exist yet. Open Settings and run the migrations (it will be created).',
  }
  if (err.code === 'ECONNREFUSED') return 'Cannot connect to the local PostgreSQL server. Is it running, and are host/port in DATABASE_URL correct?'
  return (m[err.code] ? m[err.code] + ' ' : '') + err.message
}
