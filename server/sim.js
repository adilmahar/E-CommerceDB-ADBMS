// Sample data + simulations. Everything goes through real DB transactions.
const { primary } = require('./db')
const pick = (a) => a[Math.floor(Math.random() * a.length)]
const rnd = (a, b) => Math.floor(Math.random() * (b - a + 1)) + a
const FIRST = ['Ali', 'Sara', 'Usman', 'Hina', 'Bilal', 'Zara', 'Hamza', 'Maryam', 'Daniel', 'Emma', 'Noah', 'Layla', 'Omar', 'Nadia', 'Kamran', 'Iqra',
  'Ahmed', 'Fatima', 'Hassan', 'Ayesha', 'Imran', 'Sana', 'Faisal', 'Mehwish', 'Talha', 'Rabia', 'Danish', 'Anum', 'Saad', 'Komal', 'Junaid', 'Laiba',
  'James', 'Olivia', 'Liam', 'Sophia', 'Lucas', 'Mia', 'Ethan', 'Ava', 'Adam', 'Zoe', 'Yusuf', 'Amna', 'Rayan', 'Eman', 'Haris', 'Noor']
const LAST = ['Khan', 'Ahmed', 'Raza', 'Malik', 'Sheikh', 'Hussain', 'Smith', 'Brown', 'Ali', 'Siddiqui', 'Butt', 'Qureshi',
  'Chaudhry', 'Mirza', 'Baig', 'Javed', 'Iqbal', 'Rehman', 'Farooq', 'Naqvi', 'Zaidi', 'Hashmi', 'Abbasi', 'Memon', 'Ansari', 'Rizvi',
  'Johnson', 'Williams', 'Taylor', 'Davies', 'Wilson', 'Evans', 'Clark', 'Walker', 'Hall', 'Young', 'Patel', 'Singh']
const CITIES = [['Karachi', 'Pakistan'], ['Lahore', 'Pakistan'], ['Islamabad', 'Pakistan'], ['Dubai', 'UAE'], ['London', 'UK'], ['Toronto', 'Canada']]
const ADJ = ['Smart', 'Classic', 'Pro', 'Mini', 'Ultra', 'Eco', 'Deluxe', 'Basic', 'Premium', 'Compact']
const CATALOG = { Electronics: ['Speaker', 'Keyboard', 'Mouse', 'Camera', 'Headphones'], Clothing: ['Jacket', 'Sneakers', 'Hoodie', 'Cap'],
  Home: ['Bottle', 'Blender', 'Pillow', 'Lamp'], Books: ['Notebook', 'Planner', 'Cookbook'], Sports: ['Backpack', 'Racket', 'Dumbbell'] }
const shuffle = (a) => a.map((v) => [Math.random(), v]).sort((x, y) => x[0] - y[0]).map((x) => x[1])
const CATS = Object.keys(CATALOG)

// Names not used yet come first; if more are requested than there are unused names, names repeat (like real people)
// and the email gets a number, so email stays unique. Any amount can be generated.
exports.generateSample = async ({ customers = 20, products = 15 }) => {
  const c = await primary().connect()
  try {
    await c.query('BEGIN')
    await c.query('LOCK TABLE customers, products IN SHARE ROW EXCLUSIVE MODE')
    for (const n of CATS) await c.query('INSERT INTO categories(name) VALUES($1) ON CONFLICT DO NOTHING', [n])
    if (!(await c.query('SELECT 1 FROM suppliers LIMIT 1')).rows.length)
      await c.query("INSERT INTO suppliers(name,country) VALUES ('Global Supplies','Pakistan'),('Prime Traders','UAE')")
    const cats = Object.fromEntries((await c.query('SELECT category_id, name FROM categories')).rows.map((r) => [r.name, r.category_id]))
    const sups = (await c.query('SELECT supplier_id FROM suppliers')).rows
    const names = async (sql) => new Set((await c.query(sql)).rows.map((r) => r.n.toLowerCase()))

    const haveC = await names("SELECT first_name || ' ' || last_name AS n FROM customers")
    const haveE = new Set((await c.query('SELECT lower(email) AS e FROM customers')).rows.map((r) => r.e))
    const pairs = shuffle(FIRST.flatMap((f) => LAST.map((l) => [f, l]))).filter(([f, l]) => f !== l)
    const order = [...pairs.filter(([f, l]) => !haveC.has(`${f} ${l}`.toLowerCase())), ...pairs.filter(([f, l]) => haveC.has(`${f} ${l}`.toLowerCase()))]
    const cu = { f: [], l: [], e: [], p: [], ci: [], co: [] }
    for (let i = 0; i < customers; i++) {
      const [f, l] = order[i % order.length], [city, country] = pick(CITIES)
      let email = `${f}.${l}@example.com`.toLowerCase(), k = 1
      while (haveE.has(email)) email = `${f}.${l}${++k}@example.com`.toLowerCase()
      haveE.add(email)
      cu.f.push(f); cu.l.push(l); cu.e.push(email); cu.p.push('03' + rnd(100000000, 999999999)); cu.ci.push(city); cu.co.push(country)
    }
    for (let i = 0; i < customers; i += 2000) { // a few big INSERTs instead of one round trip per row
      const s = (a) => a.slice(i, i + 2000)
      await c.query(`INSERT INTO customers(first_name,last_name,email,phone,city,country)
        SELECT * FROM unnest($1::text[],$2::text[],$3::text[],$4::text[],$5::text[],$6::text[])`, [s(cu.f), s(cu.l), s(cu.e), s(cu.p), s(cu.ci), s(cu.co)])
    }
    const haveP = await names('SELECT name AS n FROM products')
    const base = CATS.flatMap((cat) => CATALOG[cat].flatMap((n) => ADJ.map((a) => [`${a} ${n}`, cat])))
    const newP = [] // after the 190 base names, further "editions" are added: "Pro Mouse Mk2", "Pro Mouse Mk3", ...
    for (let ed = 1; newP.length < products && ed < 100000; ed++)
      newP.push(...shuffle(base).map(([n, cat]) => [ed === 1 ? n : `${n} Mk${ed}`, cat]).filter(([n]) => !haveP.has(n.toLowerCase())).slice(0, products - newP.length))
    for (let i = 0; i < newP.length; i += 2000) {
      const part = newP.slice(i, i + 2000)
      const ids = (await c.query(`INSERT INTO products(name,sku,category_id,supplier_id,price)
        SELECT * FROM unnest($1::text[],$2::text[],$3::int[],$4::int[],$5::numeric[]) RETURNING product_id`,
      [part.map((x) => x[0]), part.map((x) => 'SKU-' + x[0].toUpperCase().replace(/ /g, '-')), part.map((x) => cats[x[1]]),
        part.map(() => pick(sups).supplier_id), part.map(() => rnd(5, 400) + 0.99)])).rows.map((r) => r.product_id)
      await c.query('UPDATE inventory SET quantity = 20 + floor(random()*181)::int WHERE product_id = ANY($1::int[])', [ids])
    }
    await c.query('COMMIT')
    return { customers, products: newP.length }
  } catch (e) { await c.query('ROLLBACK'); throw e } finally { c.release() }
}

exports.simulatePurchases = async ({ count = 20, backdate = true }) => {
  const pool = primary(), r = { placed: 0, declined: 0, outOfStock: 0 }
  const custs = (await pool.query('SELECT customer_id FROM customers')).rows
  if (!custs.length) throw new Error('No customers. Generate sample data first.')
  for (let i = 0; i < count; i++) {
    const prods = (await pool.query('SELECT product_id FROM inventory WHERE quantity>0 ORDER BY random() LIMIT $1', [rnd(1, 3)])).rows
    if (!prods.length) { r.outOfStock++; continue }
    const items = JSON.stringify(prods.map((p) => ({ product_id: p.product_id, quantity: rnd(1, 3) })))
    const c = await pool.connect()
    try {
      await c.query('BEGIN')
      const id = (await c.query('SELECT place_order($1,$2::jsonb,$3) AS id', [pick(custs).customer_id, items, pick(['card', 'cash', 'paypal', 'bank'])])).rows[0].id
      if (Math.random() < 0.1) { await c.query('ROLLBACK'); r.declined++; continue } // simulated payment failure -> rollback
      if (backdate) {
        await c.query("UPDATE orders SET order_date = now() - (random()*365 || ' days')::interval WHERE order_id=$1", [id])
        await c.query('UPDATE payments p SET paid_at=o.order_date FROM orders o WHERE o.order_id=p.order_id AND p.order_id=$1', [id])
      }
      if (Math.random() < 0.15) { // leave some orders unpaid
        await c.query("UPDATE orders SET status='pending' WHERE order_id=$1", [id])
        await c.query("UPDATE payments SET status='pending' WHERE order_id=$1", [id])
      }
      await c.query('COMMIT'); r.placed++
    } catch (e) { await c.query('ROLLBACK').catch(() => {}); r.outOfStock++ } finally { c.release() }
  }
  return r
}

exports.simulateRefunds = async ({ count = 3 }) => {
  const orders = (await primary().query("SELECT order_id FROM orders WHERE status IN ('paid','shipped') ORDER BY random() LIMIT $1", [count])).rows
  let refunded = 0, cancelled = 0
  for (const o of orders) {
    if (Math.random() < 0.5) { await primary().query('SELECT process_refund($1,$2)', [o.order_id, 'simulated refund']); refunded++ }
    else { await primary().query('SELECT cancel_order($1)', [o.order_id]); cancelled++ }
  }
  return { refunded, cancelled }
}
