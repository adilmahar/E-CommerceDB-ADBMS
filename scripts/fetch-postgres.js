// Downloads the portable PostgreSQL for Windows (EDB binaries zip) into vendor/pgsql. Skipped if already there.
// Offline? Put the zip at vendor/postgresql.zip yourself. Other version/mirror: set PG_ZIP_URL.
const fs = require('fs'), path = require('path'), https = require('https'), { execFileSync } = require('child_process')
const root = path.join(__dirname, '..', 'vendor'), target = path.join(root, 'pgsql'), zip = path.join(root, 'postgresql.zip'), part = zip + '.part'
const URL_ = process.env.PG_ZIP_URL || 'https://get.enterprisedb.com/postgresql/postgresql-16.4-1-windows-x64-binaries.zip'

// a complete install has the tools AND the files initdb needs (an interrupted extract leaves only some of them)
const REQUIRED = ['bin/pg_ctl.exe', 'bin/initdb.exe', 'bin/postgres.exe', 'bin/pg_dump.exe', 'bin/pg_restore.exe', 'bin/psql.exe', 'share/postgres.bki', 'share/postgresql.conf.sample', 'lib']
const missing = () => REQUIRED.filter((f) => !fs.existsSync(path.join(target, f)))
if (process.env.PG_MODE === 'external') process.exit(0)
if (fs.existsSync(target) && !missing().length) process.exit(0)
if (fs.existsSync(target)) console.log('vendor/pgsql is incomplete (missing: ' + missing().join(', ') + '), fetching it again...')
if (process.platform !== 'win32') { console.error('The bundled PostgreSQL is for Windows only (or set PG_MODE=external).'); process.exit(1) }

function download(url, file, hops = 0) {
  return new Promise((resolve, reject) => {
    https.get(url, (res) => {
      if ([301, 302, 303, 307, 308].includes(res.statusCode) && hops < 5) return resolve(download(new URL(res.headers.location, url).toString(), file, hops + 1))
      if (res.statusCode !== 200) return reject(new Error('Download failed, HTTP ' + res.statusCode))
      const total = +res.headers['content-length'] || 0; let got = 0, last = 0
      res.on('data', (d) => { got += d.length; if (total && got - last > 20e6) { last = got; process.stdout.write(`\r  ${Math.round((got / total) * 100)}%`) } })
      res.on('aborted', () => reject(new Error('Download was interrupted, run it again.')))
      res.pipe(fs.createWriteStream(file)).on('finish', () => (total && got !== total ? reject(new Error('Download incomplete, run it again.')) : resolve())).on('error', reject)
    }).on('error', reject)
  })
}
;(async () => {
  fs.mkdirSync(root, { recursive: true })
  if (!fs.existsSync(zip)) { // a manually placed vendor/postgresql.zip is used as it is
    console.log('Downloading portable PostgreSQL (~300 MB, one time)...')
    fs.rmSync(part, { force: true }); await download(URL_, part); fs.renameSync(part, zip); console.log('\r  done')
  }
  console.log('Extracting...')
  fs.rmSync(target, { recursive: true, force: true })
  // bsdtar ships with Windows 10+; the parts we don't need are skipped (pgAdmin alone is ~250 MB)
  const skip = ['pgAdmin 4', 'StackBuilder', 'doc', 'symbols', 'include'].flatMap((x) => ['--exclude', 'pgsql/' + x])
  execFileSync('tar', ['-xf', zip, '-C', root, ...skip], { stdio: 'inherit' })
  if (missing().length) throw new Error('Extraction incomplete, missing: ' + missing().join(', ') + '. Delete vendor/ and run "npm run setup:pg" again (also check antivirus).')
  fs.rmSync(zip, { force: true })
  console.log('PostgreSQL ready in vendor/pgsql')
})().catch((e) => { console.error('\n' + e.message); fs.rmSync(part, { force: true }); fs.rmSync(zip, { force: true }); fs.rmSync(target, { recursive: true, force: true }); process.exit(1) })
