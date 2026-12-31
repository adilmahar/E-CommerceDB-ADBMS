-- keep only snowflake schemas: sales, payments, inventory
DROP TABLE IF EXISTS dw.fact_sales, dw.dim_customer, dw.dim_product;

CREATE TABLE dw.sf_method_type (type_id SERIAL PRIMARY KEY, name TEXT UNIQUE NOT NULL);
CREATE TABLE dw.sf_method (method_id SERIAL PRIMARY KEY, name TEXT UNIQUE NOT NULL, type_id INT NOT NULL REFERENCES dw.sf_method_type);
CREATE TABLE dw.fact_payments_sf (
  payment_id INT PRIMARY KEY, date_key INT NOT NULL REFERENCES dw.dim_date, customer_key INT NOT NULL REFERENCES dw.sf_customer,
  method_id INT NOT NULL REFERENCES dw.sf_method, status TEXT NOT NULL, amount NUMERIC(12,2) NOT NULL
);
CREATE TABLE dw.fact_inventory_sf (
  product_key INT PRIMARY KEY REFERENCES dw.sf_product, quantity INT NOT NULL, reorder_level INT NOT NULL, stock_value NUMERIC(14,2) NOT NULL
);

CREATE OR REPLACE FUNCTION dw.run_etl() RETURNS INT AS $$
DECLARE v_rows INT;
BEGIN
  -- date dimension (transform: split a timestamp into day/month/quarter/year)
  INSERT INTO dw.dim_date(date_key, full_date, day, month, month_name, quarter, year)
  SELECT DISTINCT to_char(d,'YYYYMMDD')::INT, d, EXTRACT(DAY FROM d)::INT, EXTRACT(MONTH FROM d)::INT,
         to_char(d,'Mon'), EXTRACT(QUARTER FROM d)::INT, EXTRACT(YEAR FROM d)::INT
    FROM (SELECT order_date::date AS d FROM orders UNION SELECT paid_at::date FROM payments) x
  ON CONFLICT (date_key) DO NOTHING;

  -- snowflake dimensions
  INSERT INTO dw.sf_country(name) SELECT DISTINCT COALESCE(country,'Unknown') FROM customers ON CONFLICT DO NOTHING;
  INSERT INTO dw.sf_city(name, country_id)
  SELECT DISTINCT COALESCE(c.city,'Unknown'), sc.country_id FROM customers c
    JOIN dw.sf_country sc ON sc.name = COALESCE(c.country,'Unknown') ON CONFLICT DO NOTHING;
  INSERT INTO dw.sf_customer(customer_id, full_name, city_id)
  SELECT c.customer_id, c.first_name || ' ' || c.last_name, ci.city_id FROM customers c
    JOIN dw.sf_country co ON co.name = COALESCE(c.country,'Unknown')
    JOIN dw.sf_city ci ON ci.name = COALESCE(c.city,'Unknown') AND ci.country_id = co.country_id
  ON CONFLICT (customer_id) DO UPDATE SET full_name = EXCLUDED.full_name, city_id = EXCLUDED.city_id;
  INSERT INTO dw.sf_category(name) SELECT DISTINCT name FROM categories ON CONFLICT DO NOTHING;
  INSERT INTO dw.sf_category(name) VALUES ('Unknown') ON CONFLICT DO NOTHING;
  INSERT INTO dw.sf_supplier(name) SELECT DISTINCT name FROM suppliers ON CONFLICT DO NOTHING;
  INSERT INTO dw.sf_supplier(name) VALUES ('Unknown') ON CONFLICT DO NOTHING;
  INSERT INTO dw.sf_product(product_id, name, category_id, supplier_id)
  SELECT p.product_id, p.name, sc.category_id, ss.supplier_id FROM products p
    LEFT JOIN categories c ON c.category_id = p.category_id
    LEFT JOIN suppliers s ON s.supplier_id = p.supplier_id
    JOIN dw.sf_category sc ON sc.name = COALESCE(c.name,'Unknown')
    JOIN dw.sf_supplier ss ON ss.name = COALESCE(s.name,'Unknown')
  ON CONFLICT (product_id) DO UPDATE SET name = EXCLUDED.name, category_id = EXCLUDED.category_id, supplier_id = EXCLUDED.supplier_id;

  TRUNCATE dw.fact_sales_sf RESTART IDENTITY;
  INSERT INTO dw.fact_sales_sf(date_key, customer_key, product_key, order_id, quantity, revenue)
  SELECT to_char(o.order_date,'YYYYMMDD')::INT, sc.customer_key, sp.product_key, o.order_id, oi.quantity, oi.quantity * oi.unit_price
    FROM order_items oi
    JOIN orders o ON o.order_id = oi.order_id
    JOIN dw.sf_customer sc ON sc.customer_id = o.customer_id
    JOIN dw.sf_product sp ON sp.product_id = oi.product_id
   WHERE o.status IN ('paid','shipped');

  GET DIAGNOSTICS v_rows = ROW_COUNT;

  -- payments
  INSERT INTO dw.sf_method_type(name) VALUES ('Cash'), ('Digital') ON CONFLICT DO NOTHING;
  INSERT INTO dw.sf_method(name, type_id)
  SELECT DISTINCT p.method, t.type_id FROM payments p
    JOIN dw.sf_method_type t ON t.name = CASE WHEN p.method = 'cash' THEN 'Cash' ELSE 'Digital' END
  ON CONFLICT DO NOTHING;
  TRUNCATE dw.fact_payments_sf;
  INSERT INTO dw.fact_payments_sf(payment_id, date_key, customer_key, method_id, status, amount)
  SELECT p.payment_id, to_char(p.paid_at,'YYYYMMDD')::INT, c.customer_key, m.method_id, p.status, p.amount
    FROM payments p JOIN orders o ON o.order_id = p.order_id
    JOIN dw.sf_customer c ON c.customer_id = o.customer_id JOIN dw.sf_method m ON m.name = p.method;

  -- inventory (current stock)
  TRUNCATE dw.fact_inventory_sf;
  INSERT INTO dw.fact_inventory_sf(product_key, quantity, reorder_level, stock_value)
  SELECT sp.product_key, i.quantity, i.reorder_level, i.quantity * p.price
    FROM inventory i JOIN products p ON p.product_id = i.product_id JOIN dw.sf_product sp ON sp.product_id = i.product_id;

  INSERT INTO dw.etl_log(rows_loaded, status) VALUES (v_rows, 'success');
  RETURN v_rows;
END; $$ LANGUAGE plpgsql;
