# Database Notes (for explaining to the teacher)

All SQL lives in `/migrations` (run in order, tracked in table `schema_migrations`).

| File | What it creates |
|---|---|
| 001_schema.sql | tables, keys, CHECKs, indexes |
| 002_functions_triggers.sql | triggers + stored functions |
| 003_warehouse.sql | star + snowflake schema, ETL function |
| 005_snowflake_only.sql | drops star tables; adds payments and inventory snowflakes |
| 004_sample_data.sql | small starter data |

## 1. Tables and relationships (OLTP)
```
categories 1──* products *──1 suppliers
products   1──1 inventory            (stock is in its own table)
customers  1──* orders 1──* order_items *──1 products
orders     1──* payments
orders     1──* refunds
```
- **Primary keys**: `SERIAL` id in every table (inventory uses product_id).
- **Foreign keys**: e.g. `orders.customer_id → customers`. `order_items.order_id` uses ON DELETE CASCADE.
- **Constraints**: `price >= 0`, `quantity > 0`, `inventory.quantity >= 0` (no negative stock),
  status/method values limited by CHECK, `email`/`sku` UNIQUE, `UNIQUE(order_id, product_id)`.
- **Indexes**: on all foreign keys + `orders(order_date)` and `orders(status)`.
- **Normalization (3NF)**: customer data only in `customers`, category/supplier names only in their tables,
  items in `order_items` (not repeated columns in orders). `unit_price` is copied on purpose (price at time of sale).
- **Log tables**: `audit_log`, `inventory_movements`, `txn_history`.

## 2. Triggers
| Trigger | Table | What it does |
|---|---|---|
| trg_audit_* | customers, products, orders, payments | writes every INSERT/UPDATE/DELETE to `audit_log` |
| trg_product_inventory | products | new product → inventory row with 0 stock |
| trg_inventory_move | inventory | logs each stock change in `inventory_movements` |
| trg_item_price | order_items | fills `unit_price` from product if empty |
| trg_order_total | order_items | keeps `orders.total_amount` correct |

## 3. Functions
| Function | Purpose |
|---|---|
| `place_order(customer, items_json, method)` | whole purchase in one transaction; locks stock rows (`FOR UPDATE`) → no overselling |
| `update_inventory(product, change)` | add/remove stock |
| `process_refund(order, reason)` | returns stock, saves refund, marks payment/order |
| `cancel_order(order)` | refund + status `cancelled` |
| `calc_revenue(from, to)` | revenue of paid/shipped orders |
| `report_sales_by_category(from, to)`, `report_top_products(n)` | reports |
| `dw.run_etl()` | fills the warehouse |

## 4. ACID (Transactions page)
- **Atomicity**: rollback demo – error in the middle → nothing saved.
- **Consistency**: CHECK/FK constraints; stock never below 0.
- **Isolation**: concurrent demo (row locks) + isolation level demo (READ COMMITTED vs REPEATABLE READ vs SERIALIZABLE). PostgreSQL has no dirty reads.
- **Durability**: after COMMIT data survives (PostgreSQL writes it to disk/WAL).
- Deadlock prevention: `place_order` locks products in sorted id order.

## 5. Data warehouse (schema `dw`)
- **Snowflake**: `fact_sales_sf` → `sf_customer → sf_city → sf_country`, `sf_product → sf_category / sf_supplier` (normalized, less repeated data, more joins).
- **ETL** (`dw.run_etl()`): Extract from OLTP tables → Transform (join names, split date, NULL→'Unknown') → Load (upsert dimensions, reload facts).
- **OLTP vs OLAP**: OLTP = many small writes (orders). OLAP = big read/aggregate queries (reports).

## 6. Backup
- One local PostgreSQL database (`DATABASE_URL`). Backups are files on this computer (`BACKUP_DIR`, newest `BACKUP_KEEP` are kept).
- Backup = `pg_dump -Fc` using one exported snapshot; row counts of every table are saved next to the file.
- Verification = the dump is restored into a temporary database, counts are compared, and the temp DB is dropped.
- Restore = choose a file → safety backup of current data → `pg_restore` into the primary DB → counts compared.
- History is stored in a local JSON file so a restore can't erase it.

## 7. Spark
CSV export of paid order lines → `spark/analytics.py` (local mode) → JSON result → saved in `dw.spark_results`.

## Quick demo script (5 min)
1. Setup page → migrations. 2. Import & Simulation → generate + simulate. 3. Functions page → "Database objects" (FKs, functions, triggers).
4. Transactions → run all 4 demos. 5. Warehouse → ETL → star vs snowflake. 6. Backup → backup, simulate loss, restore.
