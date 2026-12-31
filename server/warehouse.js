// Data warehouse: run ETL and read analytics from the star / snowflake tables.
const { query } = require('./db')

exports.runEtl = async () => {
  const t = Date.now()
  const r = await query('SELECT dw.run_etl() AS rows')
  return { rows: r[0].rows, ms: Date.now() - t }
}
exports.etlLog = () => query('SELECT * FROM dw.etl_log ORDER BY id DESC LIMIT 10')

exports.analytics = async () => ({
  monthly: await query(`SELECT d.year, d.month, d.year || '-' || lpad(d.month::text,2,'0') AS period, SUM(f.revenue) AS revenue, SUM(f.quantity) AS units
    FROM dw.fact_sales_sf f JOIN dw.dim_date d ON d.date_key=f.date_key GROUP BY d.year, d.month ORDER BY 1,2`),
  yearly: await query(`SELECT d.year, SUM(f.revenue) AS revenue, COUNT(DISTINCT f.order_id) AS orders FROM dw.fact_sales_sf f JOIN dw.dim_date d ON d.date_key=f.date_key GROUP BY d.year ORDER BY 1`),
  category: await query(`SELECT c.name AS category, SUM(f.revenue) AS revenue FROM dw.fact_sales_sf f JOIN dw.sf_product p ON p.product_key=f.product_key JOIN dw.sf_category c ON c.category_id=p.category_id GROUP BY 1 ORDER BY 2 DESC`),
  topProducts: await query(`SELECT p.name, SUM(f.quantity) AS units, SUM(f.revenue) AS revenue FROM dw.fact_sales_sf f JOIN dw.sf_product p ON p.product_key=f.product_key GROUP BY p.name ORDER BY 3 DESC LIMIT 10`),
  topCustomers: await query(`SELECT c.full_name, co.name AS country, COUNT(DISTINCT f.order_id) AS orders, SUM(f.revenue) AS spent FROM dw.fact_sales_sf f
    JOIN dw.sf_customer c ON c.customer_key=f.customer_key JOIN dw.sf_city ci ON ci.city_id=c.city_id
    JOIN dw.sf_country co ON co.country_id=ci.country_id GROUP BY 1,2 ORDER BY 4 DESC LIMIT 10`),
  byCountry: await query(`SELECT co.name AS country, SUM(f.revenue) AS revenue FROM dw.fact_sales_sf f
    JOIN dw.sf_customer c ON c.customer_key=f.customer_key JOIN dw.sf_city ci ON ci.city_id=c.city_id
    JOIN dw.sf_country co ON co.country_id=ci.country_id GROUP BY 1 ORDER BY 2 DESC`),
  payments: await query(`SELECT t.name AS type, m.name AS method, f.status, COUNT(*)::int AS payments, SUM(f.amount) AS amount FROM dw.fact_payments_sf f
    JOIN dw.sf_method m ON m.method_id=f.method_id JOIN dw.sf_method_type t ON t.type_id=m.type_id GROUP BY 1,2,3 ORDER BY 1,2,3`),
  inventory: await query(`SELECT p.name, c.name AS category, f.quantity, f.reorder_level, f.stock_value FROM dw.fact_inventory_sf f JOIN dw.sf_product p ON p.product_key=f.product_key JOIN dw.sf_category c ON c.category_id=p.category_id ORDER BY f.quantity`),
})

