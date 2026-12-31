// Dashboard, charts, reports (call stored functions) and schema info.
const { query, primary } = require('./db')
const PAID = "status IN ('paid','shipped')"

exports.dashboard = async () => {
  const [stats] = await query(`SELECT
    (SELECT COUNT(*) FROM customers) AS customers, (SELECT COUNT(*) FROM products) AS products,
    (SELECT COUNT(*) FROM orders) AS orders,
    (SELECT COALESCE(SUM(total_amount),0) FROM orders WHERE ${PAID}) AS revenue,
    (SELECT COUNT(*) FROM orders WHERE status='pending') AS pending,
    (SELECT COALESCE(SUM(quantity),0) FROM inventory) AS units,
    (SELECT COUNT(*) FROM inventory WHERE quantity>0 AND quantity<=reorder_level) AS low_stock,
    (SELECT COUNT(*) FROM inventory WHERE quantity=0) AS out_of_stock`)
  const monthly = await query(`SELECT to_char(date_trunc('month',order_date),'YYYY-MM') AS month, SUM(total_amount) AS revenue, COUNT(*) AS orders
    FROM orders WHERE ${PAID} GROUP BY 1 ORDER BY 1`)
  const recent = await query(`SELECT o.order_id, c.first_name || ' ' || c.last_name AS customer, o.total_amount, o.status, o.order_date
    FROM orders o JOIN customers c ON c.customer_id = o.customer_id ORDER BY o.order_id DESC LIMIT 200`)
  return { stats, monthly, recent }
}

exports.charts = async () => ({
  monthly: await query(`SELECT to_char(date_trunc('month',order_date),'YYYY-MM') AS month, SUM(total_amount) AS revenue FROM orders WHERE ${PAID} GROUP BY 1 ORDER BY 1`),
  bestSellers: await query(`SELECT p.name, SUM(oi.quantity) AS units FROM order_items oi JOIN orders o ON o.order_id=oi.order_id
    JOIN products p ON p.product_id=oi.product_id WHERE o.${PAID} GROUP BY p.name ORDER BY units DESC LIMIT 8`),
  byCategory: await query(`SELECT COALESCE(c.name,'Unknown') AS name, SUM(oi.quantity*oi.unit_price) AS revenue FROM order_items oi
    JOIN orders o ON o.order_id=oi.order_id JOIN products p ON p.product_id=oi.product_id LEFT JOIN categories c ON c.category_id=p.category_id
    WHERE o.${PAID} GROUP BY 1 ORDER BY 2 DESC`),
  inventory: await query(`SELECT p.name, i.quantity, i.reorder_level FROM inventory i JOIN products p ON p.product_id=i.product_id ORDER BY i.quantity LIMIT 12`),
  orderStatus: await query(`SELECT status AS name, COUNT(*) AS value FROM orders GROUP BY status`),
  txnOutcome: await query(`SELECT k.name, SUM(CASE WHEN h.outcome = k.name THEN 1
      ELSE COALESCE(substring(h.outcome FROM '([0-9]+) ' || k.name)::int, 0) END)::int AS value
    FROM txn_history h CROSS JOIN (VALUES ('committed'), ('rolled back'), ('failed')) k(name)
    GROUP BY k.name HAVING SUM(CASE WHEN h.outcome = k.name THEN 1
      ELSE COALESCE(substring(h.outcome FROM '([0-9]+) ' || k.name)::int, 0) END) > 0`),
})

exports.revenue = async ({ from, to }) => (await query('SELECT calc_revenue($1::date,$2::date) AS revenue', [from, to]))[0]
exports.reportCategory = ({ from, to }) => query('SELECT * FROM report_sales_by_category($1::date,$2::date)', [from, to])
exports.reportTop = ({ limit }) => query('SELECT * FROM report_top_products($1)', [limit || 10])
exports.refund = async ({ order, reason }) => (await query('SELECT process_refund($1,$2) AS refunded', [order, reason || 'customer request']))[0]
exports.cancel = async ({ order }) => (await query('SELECT cancel_order($1) AS refunded', [order]))[0]

// info for explaining the schema to the teacher
exports.schemaInfo = async () => ({
  foreignKeys: await query(`SELECT tc.table_name AS "table", kcu.column_name AS "column", ccu.table_name AS references_table, ccu.column_name AS references_column
    FROM information_schema.table_constraints tc
    JOIN information_schema.key_column_usage kcu ON tc.constraint_name=kcu.constraint_name AND tc.table_schema=kcu.table_schema
    JOIN information_schema.constraint_column_usage ccu ON ccu.constraint_name=tc.constraint_name AND ccu.table_schema=tc.table_schema
    WHERE tc.constraint_type='FOREIGN KEY' AND tc.table_schema='public' ORDER BY 1,2`),
  functions: await query(`SELECT p.proname AS name, pg_get_function_arguments(p.oid) AS arguments, pg_get_function_result(p.oid) AS returns,
      pg_get_functiondef(p.oid) AS _code, l.lanname AS _language,
      (SELECT string_agg(c.relname, ', ' ORDER BY c.relname) FROM pg_class c WHERE c.relnamespace=p.pronamespace AND c.relkind='r' AND p.prosrc ~* ('\\y' || c.relname || '\\y')) AS _tables,
      (SELECT string_agg(t.tgname || ' on ' || t.tgrelid::regclass, ', ') FROM pg_trigger t WHERE t.tgfoid=p.oid AND NOT t.tgisinternal) AS _used_by
    FROM pg_proc p JOIN pg_language l ON l.oid=p.prolang WHERE p.pronamespace='public'::regnamespace AND p.prokind IN ('f','p') ORDER BY 1`),
  triggers: await query(`SELECT t.tgname AS trigger_name, c.relname AS "table",
      CASE WHEN t.tgtype & 2 > 0 THEN 'BEFORE' WHEN t.tgtype & 64 > 0 THEN 'INSTEAD OF' ELSE 'AFTER' END AS timing,
      concat_ws(', ', CASE WHEN t.tgtype & 4 > 0 THEN 'INSERT' END, CASE WHEN t.tgtype & 16 > 0 THEN 'UPDATE' END, CASE WHEN t.tgtype & 8 > 0 THEN 'DELETE' END, CASE WHEN t.tgtype & 32 > 0 THEN 'TRUNCATE' END) AS _events,
      CASE WHEN t.tgtype & 1 > 0 THEN 'each row' ELSE 'each statement' END AS _runs_for,
      CASE WHEN t.tgenabled = 'D' THEN 'disabled' ELSE 'enabled' END AS _status,
      p.proname AS _function, pg_get_functiondef(p.oid) AS _code, pg_get_triggerdef(t.oid, true) AS _definition,
      (SELECT string_agg(a.attname || ' ' || format_type(a.atttypid, a.atttypmod), ', ' ORDER BY a.attnum) FROM pg_attribute a WHERE a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped) AS _table_columns
    FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid JOIN pg_proc p ON p.oid=t.tgfoid
    WHERE NOT t.tgisinternal AND c.relnamespace='public'::regnamespace ORDER BY 2,1`),
  rowCounts: await query(`SELECT relname AS "table", n_live_tup AS approx_rows FROM pg_stat_user_tables WHERE schemaname='public' ORDER BY 1`),
})
