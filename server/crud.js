// Generic CRUD. Only tables/columns listed here can be touched (prevents SQL injection).
const { primary } = require('./db')
const Papa = require('papaparse')
const T = {
  customers: { pk: 'customer_id', cols: ['first_name', 'last_name', 'email', 'phone', 'city', 'country'] },
  // stock (inventory.quantity) is shown and edited together with the product
  products: { pk: 'product_id', cols: ['name', 'sku', 'category_id', 'supplier_id', 'price'],
    select: 'SELECT p.*, COALESCE(i.quantity, 0) AS quantity FROM products p LEFT JOIN inventory i ON i.product_id = p.product_id', pkq: 'p.product_id' },
  categories: { pk: 'category_id', cols: ['name', 'description'] },
  suppliers: { pk: 'supplier_id', cols: ['name', 'email', 'phone', 'country'] },
  orders: { pk: 'order_id', cols: ['customer_id', 'status'] },
  order_items: { pk: 'item_id', cols: ['order_id', 'product_id', 'quantity', 'unit_price'] },
  payments: { pk: 'payment_id', cols: ['order_id', 'amount', 'method', 'status'] },
  inventory: { pk: 'product_id', cols: ['quantity', 'reorder_level'] },
}
const sel = (c, table) => c.select || `SELECT * FROM ${table}`, pkq = (c) => c.pkq || c.pk
const cfg = (t) => { if (!T[t]) throw new Error('Unknown table: ' + t); return T[t] }
const empty = (v) => v === '' || v === undefined || v === null

// all rows (used by CSV export)
exports.list = async ({ table }) => {
  const c = cfg(table)
  return (await primary().query(`${sel(c, table)} ORDER BY ${pkq(c)} DESC`)).rows
}
// one page of rows, newest first; "before" = the key of the last row already loaded (keyset paging stays fast at any depth)
exports.page = async ({ table, before, limit = 500 }) => {
  const c = cfg(table), n = Math.min(Math.max(+limit || 500, 1), 5000)
  const rows = (await primary().query(`${sel(c, table)} WHERE ($1::bigint IS NULL OR ${pkq(c)} < $1::bigint) ORDER BY ${pkq(c)} DESC LIMIT $2`, [before ?? null, n])).rows
  const total = before == null ? (await primary().query(`SELECT COUNT(*)::int AS n FROM ${table}`)).rows[0].n : undefined
  return { rows, total }
}
// stock must be a whole number >= 0
const stockOf = (v) => { const n = Number(v); if (!Number.isInteger(n) || n < 0) throw new Error('Stock quantity must be a whole number of 0 or more.'); return n }

// Saves in one transaction. For products the stock quantity goes into the inventory table too.
exports.save = async ({ table, id, values }) => {
  const c = cfg(table), client = await primary().connect()
  try {
    await client.query('BEGIN')
    let pk = id
    if (empty(id)) { // INSERT
      const use = c.cols.filter((k) => !empty(values[k]))
      if (!use.length) throw new Error('Nothing to save')
      pk = (await client.query(`INSERT INTO ${table}(${use.join(',')}) VALUES(${use.map((_, i) => '$' + (i + 1)).join(',')}) RETURNING ${c.pk}`, use.map((k) => values[k]))).rows[0][c.pk]
    } else { // UPDATE
      const use = c.cols.filter((k) => k in values)
      if (use.length) {
        const r = await client.query(`UPDATE ${table} SET ${use.map((k, i) => `${k}=$${i + 1}`).join(',')} WHERE ${c.pk}=$${use.length + 1} RETURNING ${c.pk}`, [...use.map((k) => (empty(values[k]) ? null : values[k])), id])
        if (!r.rows.length) throw new Error('Record not found')
      }
    }
    if (table === 'products' && !empty(values.quantity)) // the insert trigger already created the inventory row (0 stock)
      await client.query('UPDATE inventory SET quantity = $1 WHERE product_id = $2', [stockOf(values.quantity), pk])
    const row = (await client.query(`${sel(c, table)} WHERE ${pkq(c)} = $1`, [pk])).rows[0]
    await client.query('COMMIT')
    return row
  } catch (e) { await client.query('ROLLBACK').catch(() => {}); throw e } finally { client.release() }
}
exports.remove = async ({ table, id }) => {
  const c = cfg(table)
  await primary().query(`DELETE FROM ${table} WHERE ${c.pk}=$1`, [id])
  return true
}
exports.exportCsv = async ({ table }) => Papa.unparse(await exports.list({ table }))
exports.importCsv = async ({ table, text }) => {
  if (!['customers', 'products', 'categories', 'suppliers'].includes(table)) throw new Error('Import is allowed for customers, products, categories, suppliers')
  const c = cfg(table)
  const rows = Papa.parse(text, { header: true, skipEmptyLines: true }).data
  const client = await primary().connect()
  try {
    await client.query('BEGIN') // all rows or nothing
    for (const r of rows) {
      const use = c.cols.filter((k) => !empty(r[k]))
      const ins = await client.query(`INSERT INTO ${table}(${use.join(',')}) VALUES(${use.map((_, i) => '$' + (i + 1)).join(',')}) RETURNING ${c.pk}`, use.map((k) => r[k]))
      if (table === 'products' && !empty(r.quantity)) await client.query('UPDATE inventory SET quantity = $1 WHERE product_id = $2', [stockOf(r.quantity), ins.rows[0][c.pk]])
    }
    await client.query('COMMIT')
    return { imported: rows.length }
  } catch (e) { await client.query('ROLLBACK'); throw new Error('Import rolled back: ' + e.message) } finally { client.release() }
}

// names for foreign-key fields: returns [{id, label}] so the UI can show names instead of numbers
const LOOKUP = {
  categories: 'SELECT category_id AS id, name AS label FROM categories ORDER BY name',
  suppliers: 'SELECT supplier_id AS id, name AS label FROM suppliers ORDER BY name',
  customers: "SELECT customer_id AS id, first_name || ' ' || last_name || ' (' || email || ')' AS label FROM customers ORDER BY 2",
  products: "SELECT product_id AS id, name || ' [' || sku || ']' AS label FROM products ORDER BY name",
  orders: "SELECT o.order_id AS id, 'Order of ' || c.first_name || ' ' || c.last_name || ' - ' || o.total_amount AS label FROM orders o JOIN customers c ON c.customer_id = o.customer_id ORDER BY o.order_id DESC LIMIT 500",
}
exports.lookup = async ({ table }) => {
  if (!LOOKUP[table]) throw new Error('No lookup for ' + table)
  return (await primary().query(LOOKUP[table])).rows
}
