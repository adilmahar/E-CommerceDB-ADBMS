-- 002: triggers + stored functions/procedures

-- ===== TRIGGERS =====
-- audit log: one generic function used by many tables
CREATE OR REPLACE FUNCTION fn_audit() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    INSERT INTO audit_log(table_name, operation, row_data) VALUES (TG_TABLE_NAME, TG_OP, to_jsonb(OLD));
  ELSE
    INSERT INTO audit_log(table_name, operation, row_data) VALUES (TG_TABLE_NAME, TG_OP, to_jsonb(NEW));
  END IF;
  RETURN NULL;
END; $$ LANGUAGE plpgsql;

CREATE TRIGGER trg_audit_customers AFTER INSERT OR UPDATE OR DELETE ON customers FOR EACH ROW EXECUTE FUNCTION fn_audit();
CREATE TRIGGER trg_audit_products  AFTER INSERT OR UPDATE OR DELETE ON products  FOR EACH ROW EXECUTE FUNCTION fn_audit();
CREATE TRIGGER trg_audit_orders    AFTER INSERT OR UPDATE OR DELETE ON orders    FOR EACH ROW EXECUTE FUNCTION fn_audit();
CREATE TRIGGER trg_audit_payments  AFTER INSERT OR UPDATE OR DELETE ON payments  FOR EACH ROW EXECUTE FUNCTION fn_audit();

-- new product -> automatically get an inventory row with 0 stock
CREATE OR REPLACE FUNCTION fn_new_product_inventory() RETURNS trigger AS $$
BEGIN
  INSERT INTO inventory(product_id, quantity) VALUES (NEW.product_id, 0) ON CONFLICT DO NOTHING;
  RETURN NEW;
END; $$ LANGUAGE plpgsql;
CREATE TRIGGER trg_product_inventory AFTER INSERT ON products FOR EACH ROW EXECUTE FUNCTION fn_new_product_inventory();

-- every stock change is written to inventory_movements
CREATE OR REPLACE FUNCTION fn_inventory_move() RETURNS trigger AS $$
BEGIN
  NEW.updated_at := now();
  IF NEW.quantity <> OLD.quantity THEN
    INSERT INTO inventory_movements(product_id, change, reason) VALUES (NEW.product_id, NEW.quantity - OLD.quantity, 'stock change');
  END IF;
  RETURN NEW;
END; $$ LANGUAGE plpgsql;
CREATE TRIGGER trg_inventory_move BEFORE UPDATE ON inventory FOR EACH ROW EXECUTE FUNCTION fn_inventory_move();

-- if unit_price is empty, copy the current product price
CREATE OR REPLACE FUNCTION fn_set_item_price() RETURNS trigger AS $$
BEGIN
  IF NEW.unit_price IS NULL THEN
    SELECT price INTO NEW.unit_price FROM products WHERE product_id = NEW.product_id;
  END IF;
  RETURN NEW;
END; $$ LANGUAGE plpgsql;
CREATE TRIGGER trg_item_price BEFORE INSERT ON order_items FOR EACH ROW EXECUTE FUNCTION fn_set_item_price();

-- keep orders.total_amount correct whenever items change
CREATE OR REPLACE FUNCTION fn_update_order_total() RETURNS trigger AS $$
DECLARE v_order INT;
BEGIN
  v_order := COALESCE(NEW.order_id, OLD.order_id);
  UPDATE orders
     SET total_amount = COALESCE((SELECT SUM(quantity * unit_price) FROM order_items WHERE order_id = v_order), 0)
   WHERE order_id = v_order;
  RETURN NULL;
END; $$ LANGUAGE plpgsql;
CREATE TRIGGER trg_order_total AFTER INSERT OR UPDATE OR DELETE ON order_items FOR EACH ROW EXECUTE FUNCTION fn_update_order_total();

-- ===== FUNCTIONS / PROCEDURES =====
-- place_order: all-or-nothing. p_items example: [{"product_id":1,"quantity":2}]
CREATE OR REPLACE FUNCTION place_order(p_customer INT, p_items JSONB, p_method TEXT DEFAULT 'card')
RETURNS INT AS $$
DECLARE
  v_order INT; it JSONB; v_pid INT; v_qty INT; v_stock INT; v_price NUMERIC;
BEGIN
  IF p_items IS NULL OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'Order has no items';
  END IF;
  INSERT INTO orders(customer_id) VALUES (p_customer) RETURNING order_id INTO v_order;

  -- sorted by product_id so two buyers lock rows in the same order (avoids deadlocks)
  FOR it IN SELECT value FROM jsonb_array_elements(p_items) ORDER BY (value->>'product_id')::INT LOOP
    v_pid := (it->>'product_id')::INT;
    v_qty := (it->>'quantity')::INT;
    -- FOR UPDATE locks the stock row: other buyers wait here => no overselling
    SELECT i.quantity, p.price INTO v_stock, v_price
      FROM inventory i JOIN products p ON p.product_id = i.product_id
     WHERE i.product_id = v_pid FOR UPDATE OF i;
    IF NOT FOUND THEN RAISE EXCEPTION 'Product % not found', v_pid; END IF;
    IF v_stock < v_qty THEN
      RAISE EXCEPTION 'Not enough stock for product % (have %, need %)', v_pid, v_stock, v_qty;
    END IF;
    INSERT INTO order_items(order_id, product_id, quantity, unit_price) VALUES (v_order, v_pid, v_qty, v_price);
    UPDATE inventory SET quantity = quantity - v_qty WHERE product_id = v_pid;
  END LOOP;

  INSERT INTO payments(order_id, amount, method, status)
    SELECT v_order, total_amount, p_method, 'completed' FROM orders WHERE order_id = v_order;
  UPDATE orders SET status = 'paid' WHERE order_id = v_order;
  RETURN v_order;
END; $$ LANGUAGE plpgsql;

-- update_inventory: add or remove stock manually
CREATE OR REPLACE FUNCTION update_inventory(p_product INT, p_change INT) RETURNS INT AS $$
DECLARE v_new INT;
BEGIN
  UPDATE inventory SET quantity = quantity + p_change WHERE product_id = p_product RETURNING quantity INTO v_new;
  IF NOT FOUND THEN RAISE EXCEPTION 'Product % not found', p_product; END IF;
  RETURN v_new;
END; $$ LANGUAGE plpgsql;

-- process_refund: put stock back, save the refund, mark payment + order
CREATE OR REPLACE FUNCTION process_refund(p_order INT, p_reason TEXT DEFAULT 'customer request')
RETURNS NUMERIC AS $$
DECLARE v_status TEXT; v_total NUMERIC; r RECORD;
BEGIN
  SELECT status, total_amount INTO v_status, v_total FROM orders WHERE order_id = p_order FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Order % not found', p_order; END IF;
  IF v_status IN ('cancelled','refunded') THEN RAISE EXCEPTION 'Order % is already %', p_order, v_status; END IF;
  FOR r IN SELECT product_id, quantity FROM order_items WHERE order_id = p_order LOOP
    UPDATE inventory SET quantity = quantity + r.quantity WHERE product_id = r.product_id;
  END LOOP;
  INSERT INTO refunds(order_id, amount, reason) VALUES (p_order, v_total, p_reason);
  UPDATE payments SET status = 'refunded' WHERE order_id = p_order;
  UPDATE orders SET status = 'refunded' WHERE order_id = p_order;
  RETURN v_total;
END; $$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION cancel_order(p_order INT) RETURNS NUMERIC AS $$
DECLARE v NUMERIC;
BEGIN
  v := process_refund(p_order, 'order cancelled');
  UPDATE orders SET status = 'cancelled' WHERE order_id = p_order;
  RETURN v;
END; $$ LANGUAGE plpgsql;

-- calc_revenue: money from paid/shipped orders between two dates
CREATE OR REPLACE FUNCTION calc_revenue(p_from DATE, p_to DATE) RETURNS NUMERIC AS $$
  SELECT COALESCE(SUM(total_amount), 0) FROM orders
   WHERE status IN ('paid','shipped') AND order_date::date BETWEEN p_from AND p_to;
$$ LANGUAGE sql STABLE;

-- reports
CREATE OR REPLACE FUNCTION report_sales_by_category(p_from DATE, p_to DATE)
RETURNS TABLE(category TEXT, units BIGINT, revenue NUMERIC) AS $$
  SELECT COALESCE(c.name, 'Uncategorized')::TEXT, SUM(oi.quantity)::BIGINT, SUM(oi.quantity * oi.unit_price)
    FROM order_items oi
    JOIN orders o ON o.order_id = oi.order_id
    JOIN products p ON p.product_id = oi.product_id
    LEFT JOIN categories c ON c.category_id = p.category_id
   WHERE o.status IN ('paid','shipped') AND o.order_date::date BETWEEN p_from AND p_to
   GROUP BY c.name ORDER BY 3 DESC;
$$ LANGUAGE sql STABLE;

CREATE OR REPLACE FUNCTION report_top_products(p_limit INT DEFAULT 10)
RETURNS TABLE(product TEXT, units BIGINT, revenue NUMERIC) AS $$
  SELECT p.name::TEXT, SUM(oi.quantity)::BIGINT, SUM(oi.quantity * oi.unit_price)
    FROM order_items oi
    JOIN orders o ON o.order_id = oi.order_id
    JOIN products p ON p.product_id = oi.product_id
   WHERE o.status IN ('paid','shipped')
   GROUP BY p.name ORDER BY 3 DESC LIMIT p_limit;
$$ LANGUAGE sql STABLE;
