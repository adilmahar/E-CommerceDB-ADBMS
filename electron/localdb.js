// Starts a real PostgreSQL server that is bundled inside the app (npm package "embedded-postgres").
// Data lives in the user's app-data folder, so nothing needs to be installed on the laptop.
// Two databases are created on it: "ecommerce" (primary) and "ecommerce_backup" (backup).
const path = require('path'), fs = require('fs'), net = require('net')
let pg = null

const freePort = () => new Promise((res, rej) => {
  const s = net.createServer(); s.unref(); s.on('error', rej)
  s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => res(p)) })
})

exports.start = async (userData) => {
  const { default: EmbeddedPostgres } = await import('embedded-postgres')
  const dir = path.join(userData, 'pgdata'), port = await freePort()
  const fresh = !fs.existsSync(path.join(dir, 'PG_VERSION'))
  pg = new EmbeddedPostgres({ databaseDir: dir, user: 'postgres', password: 'postgres', port, persistent: true, initdbFlags: ['--encoding=UTF8', '--locale=C', '--lc-messages=C'], onLog: (m) => process.env.PG_DEBUG && console.log('[pg]', String(m).trim()), onError: (e) => console.error('[pg]', String(e).trim()) })
  if (fresh) await pg.initialise()
  await pg.start()
  for (const name of ['ecommerce', 'ecommerce_backup']) {
    try { await pg.createDatabase(name) } catch (e) { if (!/already exists/i.test(String(e && e.message))) throw e }
  }
  const url = (db) => `postgresql://postgres:postgres@127.0.0.1:${port}/${db}`
  process.env.DATABASE_URL = url('ecommerce')
  process.env.BACKUP_DATABASE_URL = url('ecommerce_backup')
  return { port, dir }
}
exports.stop = async () => { if (pg) { const p = pg; pg = null; try { await p.stop() } catch {} } }
