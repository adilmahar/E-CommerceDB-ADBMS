// Export transactions to CSV, run the PySpark script, save results in dw.spark_results.
const fs = require('fs'), path = require('path'), { spawn } = require('child_process')
const Papa = require('papaparse')
const { query } = require('./db')
let dir
exports.init = (userData) => { dir = path.join(userData, 'spark'); fs.mkdirSync(dir, { recursive: true }) }

exports.wipe = () => { fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true }) }

exports.exportData = async () => {
  const rows = await query(`SELECT o.order_id, o.order_date, c.customer_id, c.first_name || ' ' || c.last_name AS customer_name, c.country,
      p.name AS product_name, COALESCE(cat.name,'Unknown') AS category, oi.quantity, oi.unit_price, oi.quantity*oi.unit_price AS revenue
    FROM order_items oi JOIN orders o ON o.order_id=oi.order_id JOIN customers c ON c.customer_id=o.customer_id
    JOIN products p ON p.product_id=oi.product_id LEFT JOIN categories cat ON cat.category_id=p.category_id
    WHERE o.status IN ('paid','shipped')`)
  const file = path.join(dir, 'transactions.csv')
  fs.writeFileSync(file, Papa.unparse(rows))
  return { file, rows: rows.length }
}
exports.run = async () => {
  const exp = await exports.exportData()
  if (!exp.rows) throw new Error('No paid orders to analyse. Create some orders first.')
  const out = path.join(dir, 'results.json')
  // bundled Python + Java (resources/ when packaged, vendor/ in development); system ones only as a fallback
  const base = [process.resourcesPath, path.join(__dirname, '..', 'vendor')].find((b) => b && fs.existsSync(path.join(b, 'python', 'python.exe')))
  const env = { ...process.env }
  let py = env.PYTHON_CMD || (process.platform === 'win32' ? 'python' : 'python3')
  if (base) {
    py = path.join(base, 'python', 'python.exe')
    const javaHome = path.join(base, 'jre')
    const key = Object.keys(env).find((k) => k.toUpperCase() === 'PATH') || 'PATH'
    env[key] = path.join(javaHome, 'bin') + path.delimiter + (env[key] || '')
    delete env.SPARK_HOME; delete env.PYTHONHOME; delete env.PYTHONPATH // ignore other installs on this PC
    Object.assign(env, { JAVA_HOME: javaHome, PYSPARK_PYTHON: py, PYSPARK_DRIVER_PYTHON: py, SPARK_LOCAL_IP: '127.0.0.1' })
  }
  const res = await new Promise((resolve) => {
    const p = spawn(py, [path.join(__dirname, '..', 'spark', 'analytics.py').replace('app.asar', 'app.asar.unpacked'), exp.file, out], { env, windowsHide: true }); let err = ''
    p.stderr.on('data', (d) => (err += d))
    p.on('error', (e) => resolve({ code: -1, err: `Could not start "${py}" (${e.message}). Install Python + "pip install pyspark" and Java.` }))
    p.on('close', (code) => resolve({ code, err }))
  })
  if (res.code !== 0) throw new Error('Spark failed: ' + res.err.split('\n').filter((l) => /Error|Exception/.test(l)).slice(-3).join(' | ').slice(0, 500))
  const result = JSON.parse(fs.readFileSync(out, 'utf8'))
  await query('INSERT INTO dw.spark_results(result) VALUES($1)', [JSON.stringify(result)])
  return { exported: exp.rows, result }
}
exports.last = async () => (await query('SELECT run_at, result FROM dw.spark_results ORDER BY id DESC LIMIT 1'))[0] || null
