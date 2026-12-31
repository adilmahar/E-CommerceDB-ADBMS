// Live traffic: random purchases while the app is running.
const { primary } = require('./db')
const sim = require('./sim')
const rnd = (a, b) => Math.floor(Math.random() * (b - a + 1)) + a
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function order() {
  const r = await sim.simulatePurchases({ count: 1, backdate: false })
  const outcome = r.placed ? 'committed' : r.declined ? 'rolled back' : 'failed'
  await primary().query('INSERT INTO txn_history(demo_name,isolation_level,outcome,details) VALUES($1,$2,$3,$4)',
    ['Live order', 'READ COMMITTED', outcome, r.declined ? 'Payment declined' : r.placed ? 'Order placed' : 'Order could not be placed'])
}

let stopped = false
async function tick() {
  if (stopped) return
  try {
    await primary().query('UPDATE inventory SET quantity = quantity + 50 WHERE quantity < 5') // restock
    const x = Math.random()
    if (x < 0.6) await order() // one buyer
    else if (x < 0.8) await Promise.all(Array.from({ length: rnd(2, 5) }, order)) // several at once
    else for (let i = rnd(2, 4); i > 0; i--) { await order(); await sleep(rnd(300, 1200)) } // one after another
  } catch (e) { console.warn('live traffic:', e.message) } // e.g. database not set up yet
  if (!stopped) setTimeout(tick, rnd(2000, 8000))
}
exports.start = () => { stopped = false; setTimeout(tick, 3000) }
exports.stop = () => { stopped = true }
