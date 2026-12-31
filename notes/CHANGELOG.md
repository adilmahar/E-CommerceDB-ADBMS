# Change Notes (add one short line after every change)

| # | Change | Where |
|---|---|---|
| 1 | Created tables, FKs, CHECKs, indexes | migrations/001 |
| 2 | Added triggers (audit, inventory log, order total) and functions (place_order, refund, reports) | migrations/002 |
| 3 | Added warehouse: star + snowflake + `dw.run_etl()` | migrations/003 |
| 4 | Added sample data | migrations/004 |
| 5 | Transaction demos: commit, rollback, concurrent, isolation | server/transactions.js |
| 6 | Backup/restore with pg_dump + pg_restore | server/backup.js |
| 7 | PySpark analytics script | spark/analytics.py |
| 8 | React pages for all features | src/pages |

> Rule: if you change the database, add a NEW migration file (005_..., 006_...) and add a row here.
> Never edit a migration that was already run.
| 9 | Foreign-key fields show names, autocomplete, Tab fills the ID | src/ui.tsx (FkInput), server/crud.js (lookup) |
| 10 | Moved from NeonDB to local PostgreSQL; backup is now local .dump files (no 2nd database) | server/db.js, server/backup.js, migrate.js, Backup/Setup pages |
| 11 | Bundled portable PostgreSQL (started/stopped by the app, dev + installer), electron-builder Windows build | server/pg.js, scripts/fetch-postgres.js, electron/main.js, package.json |
| 12 | Sample generator no longer capped at ~190 customers/products; manual delete of a backup file | server/sim.js, server/backup.js, Backup page |
| 13 | Fixed crash dialog on DB disconnect (pool error handler, close pool before stopping PG); fixed freezes (dashboard list limited to 200, polling no longer overlaps) | server/db.js, electron/main.js, server/functions.js, src/api.ts |
| 14 | Fixed freeze on Transactions/Sample data (autocomplete pickers instead of huge dropdowns, polling only on open tab, batch inserts); revenue line no longer restarts/breaks (no re-animation, empty months = 0) | src/pages/Transactions.tsx, src/ui.tsx, src/api.ts, server/sim.js, Dashboard/Charts |
| 15 | Data tables: all rows reachable (no 1000 cap): first 500 shown at once, rest streams in; only visible rows are drawn (smooth at 20k+); edits patch the list instead of reloading; CSV export has every row | server/crud.js (page), src/pages/Data.tsx, src/ui.tsx (DataTable) |
| 16 | Migrations run automatically at start; Settings > Factory reset wipes database, backups, history, logs, Spark data and caches, then restarts | electron/main.js, server/backup.js, server/spark.js, src/pages/Setup.tsx |
| 17 | Adding/editing a product also sets its stock in inventory (quantity field, CSV import column, shown in the product list), saved in one transaction | server/crud.js, src/pages/Data.tsx |
| 18 | Fixed table layout after virtualization: uses the app's own fixed table CSS again (Edit/Delete column visible), row height is measured, filler rows have no padding (no empty gap) | src/ui.tsx, src/index.css |
