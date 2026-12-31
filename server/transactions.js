// Transaction demos. Each one returns a "log" the UI shows step by step.
const { primary } = require('./db')

function mk() { const log = [], t0 = Date.now(); return { log, add: (who, text, kind = 'info', sql) => log.push({ t: Date.now() - t0, who, text, kind, changes: sql }) } }
async function save(name, level, outcome, log) {
  await primary().query('INSERT INTO txn_history(demo_name,isolation_level,outcome,details) VALUES($1,$2,$3,$4)',
    [name, level || 'READ COMMITTED', outcome, log.map((l) => `${l.who}: ${l.text}`).join('\n')])
}
// run many orders at the same time, each in its own transaction
async function simulate({ orders }) {
  if (!orders?.length) throw new Error('Add at least one order.')
  const pool = primary(), { log, add } = mk()
  const ids = [...new Set(orders.flatMap((o) => o.items.map((i) => +i.product_id)))]
  const stock = async () => (await pool.query('SELECT p.product_id, p.name, i.quantity FROM products p JOIN inventory i USING(product_id) WHERE p.product_id = ANY($1) ORDER BY 1', [ids])).rows
  const before = await stock()
  const results = await Promise.all(orders.map(async (o, n) => {
    const who = 'Buyer ' + (n + 1), c = await pool.connect()
    try {
      const q = async (sql, args) => (await c.query(sql, args)).rows[0]
      await q('BEGIN'); add(who, 'BEGIN', 'info', ['Nothing changed yet'])
      const id = (await q('INSERT INTO orders(customer_id) VALUES($1) RETURNING order_id', [o.customer_id])).order_id
      add(who, 'Create order', 'info', [`orders: + row #${id} (status pending, total 0)`])
      // sorted so buyers lock rows in the same order (no deadlocks)
      for (const it of [...o.items].sort((a, b) => a.product_id - b.product_id)) {
        const pid = +it.product_id, qty = +it.quantity
        const p = await q('SELECT p.name, p.price, i.quantity FROM products p JOIN inventory i USING(product_id) WHERE p.product_id=$1 FOR UPDATE OF i', [pid])
        if (!p) throw new Error(`Product ${pid} not found`)
        add(who, `Lock stock of ${p.name}`, 'info', [`No data changed. Stock is ${p.quantity}, other buyers of it must wait`])
        if (p.quantity < qty) throw new Error(`Not enough stock for ${p.name} (have ${p.quantity}, need ${qty})`)
        await q('INSERT INTO order_items(order_id,product_id,quantity,unit_price) VALUES($1,$2,$3,$4)', [id, pid, qty, p.price])
        await q('UPDATE inventory SET quantity=quantity-$1 WHERE product_id=$2', [qty, pid])
        const total = (await q('SELECT total_amount FROM orders WHERE order_id=$1', [id])).total_amount
        add(who, `Add ${qty} × ${p.name}`, 'info', [`order_items: + ${qty} × ${p.name} at ${p.price}`, `inventory: ${p.name} ${p.quantity} → ${p.quantity - qty}`, `orders #${id}: total → ${total}`])
      }
      const pay = await q("INSERT INTO payments(order_id,amount,method,status) SELECT order_id,total_amount,$2,'completed' FROM orders WHERE order_id=$1 RETURNING payment_id, amount", [id, o.method])
      await q("UPDATE orders SET status='paid' WHERE order_id=$1", [id])
      add(who, 'Take payment', 'info', [`payments: + #${pay.payment_id}, ${pay.amount} by ${o.method}`, `orders #${id}: pending → paid`])
      await q('SELECT pg_sleep(0.5)') // hold the locks so other buyers visibly wait
      if (o.action === 'rollback') { await q('ROLLBACK'); add(who, 'ROLLBACK', 'err', ['All changes above are undone']); return 'rolled back' }
      await q('COMMIT'); add(who, 'COMMIT', 'ok', ['All changes above are now permanent and visible to everyone']); return 'committed'
    } catch (e) { await c.query('ROLLBACK').catch(() => {}); add(who, 'ROLLBACK: ' + e.message, 'err', ['All changes of this buyer are undone']); return 'failed' } finally { c.release() }
  }))
  const after = await stock()
  const count = (k) => results.filter((r) => r === k).length
  const summary = `${count('committed')} committed, ${count('rolled back')} rolled back, ${count('failed')} failed`
  await save('Order simulation', null, summary, log)
  return { log, summary, stock: before.map((b) => ({ product: b.name, before: b.quantity, after: after.find((x) => x.product_id === b.product_id)?.quantity })) }
}

exports.txnSimulate = simulate
exports.txnHistory = async () => (await primary().query('SELECT * FROM txn_history ORDER BY id DESC LIMIT 50')).rows
exports.auditLog = async () => (await primary().query('SELECT * FROM audit_log ORDER BY audit_id DESC LIMIT 100')).rows
