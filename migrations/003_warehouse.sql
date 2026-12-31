-- 003: data warehouse (schema "dw") : Star + Snowflake + ETL function
CREATE SCHEMA IF NOT EXISTS dw;

CREATE TABLE dw.dim_date (
  date_key INT PRIMARY KEY, full_date DATE NOT NULL, day INT, month INT, month_name TEXT, quarter INT, year INT
);

-- ---------- STAR SCHEMA (dimensions are flat / denormalized) ----------
CREATE TABLE dw.dim_customer (
  customer_key SERIAL PRIMARY KEY, customer_id INT UNIQUE NOT NULL, full_name TEXT, city TEXT, country TEXT
);
CREATE TABLE dw.dim_product (
  product_key SERIAL PRIMARY KEY, product_id INT UNIQUE NOT NULL, name TEXT,
  category_name TEXT, supplier_name TEXT, price NUMERIC(10,2)
);
CREATE TABLE dw.fact_sales (
  sale_id      SERIAL PRIMARY KEY,
  date_key     INT NOT NULL REFERENCES dw.dim_date(date_key),
  customer_key INT NOT NULL REFERENCES dw.dim_customer(customer_key),
  product_key  INT NOT NULL REFERENCES dw.dim_product(product_key),
  order_id     INT NOT NULL,
  quantity     INT NOT NULL,
  revenue      NUMERIC(12,2) NOT NULL
);

-- ---------- SNOWFLAKE SCHEMA (dimensions are normalized into sub-dimensions) ----------
CREATE TABLE dw.sf_country (country_id SERIAL PRIMARY KEY, name TEXT UNIQUE NOT NULL);
CREATE TABLE dw.sf_city (city_id SERIAL PRIMARY KEY, name TEXT NOT NULL, country_id INT NOT NULL REFERENCES dw.sf_country, UNIQUE (name, country_id));
CREATE TABLE dw.sf_customer (customer_key SERIAL PRIMARY KEY, customer_id INT UNIQUE NOT NULL, full_name TEXT, city_id INT REFERENCES dw.sf_city);
CREATE TABLE dw.sf_category (category_id SERIAL PRIMARY KEY, name TEXT UNIQUE NOT NULL);
CREATE TABLE dw.sf_supplier (supplier_id SERIAL PRIMARY KEY, name TEXT UNIQUE NOT NULL);
CREATE TABLE dw.sf_product (
  product_key SERIAL PRIMARY KEY, product_id INT UNIQUE NOT NULL, name TEXT,
  category_id INT REFERENCES dw.sf_category, supplier_id INT REFERENCES dw.sf_supplier
);
CREATE TABLE dw.fact_sales_sf (
  sale_id      SERIAL PRIMARY KEY,
  date_key     INT NOT NULL REFERENCES dw.dim_date(date_key),
  customer_key INT NOT NULL REFERENCES dw.sf_customer(customer_key),
  product_key  INT NOT NULL REFERENCES dw.sf_product(product_key),
  order_id     INT NOT NULL,
  quantity     INT NOT NULL,
  revenue      NUMERIC(12,2) NOT NULL
);
CREATE INDEX idx_fact_date ON dw.fact_sales(date_key);
CREATE INDEX idx_fact_prod ON dw.fact_sales(product_key);
CREATE INDEX idx_factsf_date ON dw.fact_sales_sf(date_key);

CREATE TABLE dw.etl_log (id SERIAL PRIMARY KEY, run_at TIMESTAMPTZ DEFAULT now(), rows_loaded INT, status TEXT);
CREATE TABLE dw.spark_results (id SERIAL PRIMARY KEY, run_at TIMESTAMPTZ DEFAULT now(), result JSONB);

-- ---------- ETL: Extract from OLTP tables -> Transform -> Load into dw ----------
CREATE OR REPLACE FUNCTION dw.run_etl() RETURNS INT AS $$
DECLARE v_rows INT;
BEGIN
  -- date dimension (transform: split a timestamp into day/month/quarter/year)
  INSERT INTO dw.dim_date(date_key, full_date, day, month, month_name, quarter, year)
  SELECT DISTINCT to_char(d,'YYYYMMDD')::INT, d, EXTRACT(DAY FROM d)::INT, EXTRACT(MONTH FROM d)::INT,
         to_char(d,'Mon'), EXTRACT(QUARTER FROM d)::INT, EXTRACT(YEAR FROM d)::INT
    FROM (SELECT order_date::date AS d FROM orders) x
  ON CONFLICT (date_key) DO NOTHING;

  -- star dimensions (transform: join names in, replace NULL with 'Unknown')
  INSERT INTO dw.dim_customer(customer_id, full_name, city, country)
  SELECT customer_id, first_name || ' ' || last_name, COALESCE(city,'Unknown'), COALESCE(country,'Unknown') FROM customers
  ON CONFLICT (customer_id) DO UPDATE SET full_name = EXCLUDED.full_name, city = EXCLUDED.city, country = EXCLUDED.country;

  INSERT INTO dw.dim_product(product_id, name, category_name, supplier_name, price)
  SELECT p.product_id, p.name, COALESCE(c.name,'Unknown'), COALESCE(s.name,'Unknown'), p.price
    FROM products p LEFT JOIN categories c ON c.category_id = p.category_id LEFT JOIN suppliers s ON s.supplier_id = p.supplier_id
  ON CONFLICT (product_id) DO UPDATE SET name = EXCLUDED.name, category_name = EXCLUDED.category_name,
       supplier_name = EXCLUDED.supplier_name, price = EXCLUDED.price;

  -- star fact (full reload each run: simple and easy to explain)
  TRUNCATE dw.fact_sales RESTART IDENTITY;
  INSERT INTO dw.fact_sales(date_key, customer_key, product_key, order_id, quantity, revenue)
  SELECT to_char(o.order_date,'YYYYMMDD')::INT, dc.customer_key, dp.product_key, o.order_id, oi.quantity, oi.quantity * oi.unit_price
    FROM order_items oi
    JOIN orders o ON o.order_id = oi.order_id
    JOIN dw.dim_customer dc ON dc.customer_id = o.customer_id
    JOIN dw.dim_product dp ON dp.product_id = oi.product_id
   WHERE o.status IN ('paid','shipped');
  GET DIAGNOSTICS v_rows = ROW_COUNT;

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

  INSERT INTO dw.etl_log(rows_loaded, status) VALUES (v_rows, 'success');
  RETURN v_rows;
END; $$ LANGUAGE plpgsql;
