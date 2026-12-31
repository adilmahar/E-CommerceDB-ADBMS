-- 004: small starter data (use "Import & Simulation" in the app for more)
INSERT INTO categories(name, description) VALUES
 ('Electronics','Phones, audio and gadgets'),('Clothing','Men and women clothing'),
 ('Home','Home and kitchen'),('Books','Printed books'),('Sports','Sports equipment');
INSERT INTO suppliers(name, email, phone, country) VALUES
 ('TechSource Ltd','sales@techsource.example','+92-300-1111111','Pakistan'),
 ('Fashion Hub','info@fashionhub.example','+92-300-2222222','Pakistan'),
 ('HomeWorld','contact@homeworld.example','+971-4-3333333','UAE'),
 ('BookNest','hello@booknest.example','+44-20-4444444','UK');
INSERT INTO customers(first_name,last_name,email,phone,city,country) VALUES
 ('Ali','Khan','ali.khan@example.com','0300-1000001','Karachi','Pakistan'),
 ('Sara','Ahmed','sara.ahmed@example.com','0300-1000002','Lahore','Pakistan'),
 ('Omar','Farooq','omar.f@example.com','0300-1000003','Islamabad','Pakistan'),
 ('Ayesha','Malik','ayesha.m@example.com','0300-1000004','Karachi','Pakistan'),
 ('John','Smith','john.smith@example.com','+44-7000-000005','London','UK'),
 ('Fatima','Noor','fatima.n@example.com','+971-50-0000006','Dubai','UAE');
INSERT INTO products(name, sku, category_id, supplier_id, price) VALUES
 ('Wireless Earbuds','ELEC-001',1,1,45.00),('Smart Watch','ELEC-002',1,1,120.00),
 ('Phone Charger','ELEC-003',1,1,12.50),('Cotton T-Shirt','CLO-001',2,2,15.00),
 ('Denim Jeans','CLO-002',2,2,40.00),('Coffee Maker','HOME-001',3,3,65.00),
 ('Desk Lamp','HOME-002',3,3,22.00),('SQL Basics Book','BOOK-001',4,4,30.00),
 ('Football','SPO-001',5,2,18.00),('Yoga Mat','SPO-002',5,2,25.00);
-- products insert created inventory rows with 0 stock (trigger), so we add stock here
UPDATE inventory SET quantity = 50 + (product_id * 7) % 40, reorder_level = 15;
-- a few orders through the stored function
SELECT place_order(1, '[{"product_id":1,"quantity":2},{"product_id":3,"quantity":1}]');
SELECT place_order(2, '[{"product_id":4,"quantity":3}]', 'paypal');
SELECT place_order(3, '[{"product_id":2,"quantity":1},{"product_id":8,"quantity":2}]', 'cash');
SELECT place_order(5, '[{"product_id":6,"quantity":1}]');
-- spread the sample orders over the past months so charts look useful
UPDATE orders SET order_date = now() - (order_id * 40 || ' days')::interval;
UPDATE payments p SET paid_at = o.order_date FROM orders o WHERE o.order_id = p.order_id;
