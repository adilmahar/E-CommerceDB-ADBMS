-- 001: main (OLTP) tables, keys, constraints, indexes
CREATE TABLE categories (
  category_id SERIAL PRIMARY KEY,
  name        VARCHAR(80) NOT NULL UNIQUE,
  description TEXT
);
CREATE TABLE suppliers (
  supplier_id SERIAL PRIMARY KEY,
  name        VARCHAR(120) NOT NULL,
  email       VARCHAR(120) UNIQUE,
  phone       VARCHAR(30),
  country     VARCHAR(60)
);
CREATE TABLE customers (
  customer_id SERIAL PRIMARY KEY,
  first_name  VARCHAR(60) NOT NULL,
  last_name   VARCHAR(60) NOT NULL,
  email       VARCHAR(120) NOT NULL UNIQUE,
  phone       VARCHAR(30),
  city        VARCHAR(60),
  country     VARCHAR(60),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE products (
  product_id  SERIAL PRIMARY KEY,
  name        VARCHAR(150) NOT NULL,
  sku         VARCHAR(40) NOT NULL UNIQUE,
  category_id INT REFERENCES categories(category_id) ON DELETE SET NULL,
  supplier_id INT REFERENCES suppliers(supplier_id) ON DELETE SET NULL,
  price       NUMERIC(10,2) NOT NULL CHECK (price >= 0),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- stock is in its own table (1 row per product) so product data and stock data are separate
CREATE TABLE inventory (
  product_id    INT PRIMARY KEY REFERENCES products(product_id) ON DELETE CASCADE,
  quantity      INT NOT NULL DEFAULT 0 CHECK (quantity >= 0),   -- stock can never be negative
  reorder_level INT NOT NULL DEFAULT 10 CHECK (reorder_level >= 0),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE orders (
  order_id     SERIAL PRIMARY KEY,
  customer_id  INT NOT NULL REFERENCES customers(customer_id),
  order_date   TIMESTAMPTZ NOT NULL DEFAULT now(),
  status       VARCHAR(20) NOT NULL DEFAULT 'pending'
               CHECK (status IN ('pending','paid','shipped','cancelled','refunded')),
  total_amount NUMERIC(12,2) NOT NULL DEFAULT 0
);
CREATE TABLE order_items (
  item_id    SERIAL PRIMARY KEY,
  order_id   INT NOT NULL REFERENCES orders(order_id) ON DELETE CASCADE,
  product_id INT NOT NULL REFERENCES products(product_id),
  quantity   INT NOT NULL CHECK (quantity > 0),
  unit_price NUMERIC(10,2) NOT NULL CHECK (unit_price >= 0),  -- price at time of purchase
  UNIQUE (order_id, product_id)
);
CREATE TABLE payments (
  payment_id SERIAL PRIMARY KEY,
  order_id   INT NOT NULL REFERENCES orders(order_id) ON DELETE CASCADE,
  amount     NUMERIC(12,2) NOT NULL CHECK (amount >= 0),
  method     VARCHAR(20) NOT NULL CHECK (method IN ('card','cash','paypal','bank')),
  status     VARCHAR(20) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','completed','failed','refunded')),
  paid_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE refunds (
  refund_id   SERIAL PRIMARY KEY,
  order_id    INT NOT NULL REFERENCES orders(order_id) ON DELETE CASCADE,
  amount      NUMERIC(12,2) NOT NULL,
  reason      TEXT,
  refunded_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- logging tables
CREATE TABLE inventory_movements (
  move_id    SERIAL PRIMARY KEY,
  product_id INT NOT NULL,
  change     INT NOT NULL,
  reason     VARCHAR(60),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE audit_log (
  audit_id   SERIAL PRIMARY KEY,
  table_name VARCHAR(40) NOT NULL,
  operation  VARCHAR(10) NOT NULL,
  row_data   JSONB,
  changed_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE txn_history (
  id              SERIAL PRIMARY KEY,
  demo_name       VARCHAR(60) NOT NULL,
  isolation_level VARCHAR(30),
  outcome         VARCHAR(60),
  details         TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- indexes on foreign keys and common filters
CREATE INDEX idx_products_category ON products(category_id);
CREATE INDEX idx_products_supplier ON products(supplier_id);
CREATE INDEX idx_orders_customer   ON orders(customer_id);
CREATE INDEX idx_orders_date       ON orders(order_date);
CREATE INDEX idx_orders_status     ON orders(status);
CREATE INDEX idx_items_order       ON order_items(order_id);
CREATE INDEX idx_items_product     ON order_items(product_id);
CREATE INDEX idx_payments_order    ON payments(order_id);
CREATE INDEX idx_audit_table       ON audit_log(table_name, changed_at);
