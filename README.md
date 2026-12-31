Before you start Compiling this program please know that it is already packaged and you don't have to go through the trouble of compiling it by yourself.
Just goto this link "https://drive.google.com/drive/folders/1I6uFnVCA5yEDUqWXLLsUaEKTVnBdXnI2?usp=drive_link" and download the software and run the .exe directly.
-xxx-xxx-xxx-


# E-Commerce Database Management & Analytics (Electron)

Electron + React + TypeScript + Tailwind + Recharts, Node backend (in the Electron main process), local PostgreSQL, PySpark.

## Setup (Windows)
1. Install Node.js 18+ (optionally Python + `pip install pyspark` + Java for the Spark page).
2. `npm install`
3. `npm start` (or `npm run dev` for hot reload). The first run downloads a portable PostgreSQL (~300 MB, once) into `vendor/pgsql`. If you are offline, put the EDB "windows-x64-binaries" zip at `vendor/postgresql.zip`.
4. The database is created and the migrations run automatically on first start (and any new migration on later starts). Then use **Import & Simulation** → generate data.
5. **Settings → Factory reset** erases everything (database, backups, logs, caches) and restarts the app as on a new machine.

Note: If npm install is throwing Errors on Electron Module Download all the modules from this link: https://drive.google.com/drive/folders/1fxTc_O4UNT8xXnW1oRGhiW1F_ltrajIe?usp=drive_link

No PostgreSQL install is needed. The app starts its own server on 127.0.0.1 (port 54329 or a free one) with data in `%APPDATA%/<app>/pgdata`, and stops it when you quit. `pg_dump`, `pg_restore`, `psql` come from the same bundled folder.
To use your own server instead: `PG_MODE=external` and `DATABASE_URL` in `.env`.

## Build an installer
`npm run dist` → `release/` contains an installer (NSIS) and a portable .exe. PostgreSQL is packed inside (extraResources), so the target PC needs nothing installed (Windows 10/11 x64; the Visual C++ 2015-2022 runtime must be present, most PCs have it).

## Structure
```
electron/   main.js (window + IPC), preload.js (safe bridge)
server/     db.js, migrate.js, crud.js, transactions.js, functions.js, warehouse.js, backup.js, spark.js, sim.js, api.js
migrations/ SQL files (schema, functions, warehouse, sample data)
spark/      analytics.py
src/        React app (pages/, ui.tsx, api.ts)
notes/      DATABASE_NOTES.md (explain to teacher), CHANGELOG.md
```
Database credentials stay in `.env` and are only used by the main process; React only talks to it through one IPC function.

## Troubleshooting
- "Bundled PostgreSQL not found": run `npm run setup:pg`.
- PostgreSQL won't start: see `%APPDATA%/<app>/postgres.log`; install the Visual C++ 2015-2022 x64 runtime.
- Spark errors: check `python --version`, `java -version`, `pip install pyspark`; set `PYTHON_CMD` in `.env` if needed.

## Build without access to GitHub (portable folder)
`npm run dist` downloads Electron and installer tools from GitHub. If github.com is blocked, run `npm run pack` instead:
it reuses your installed Electron and creates `release/win-unpacked/` (PostgreSQL included). Zip that folder, copy it to
the other laptop and run the `.exe`. If get.enterprisedb.com is blocked too, download the PostgreSQL 16 Windows binaries zip
elsewhere and save it as `vendor/postgresql.zip` before running the command.
Close the app (and any `postgres.exe` in Task Manager) before rebuilding, otherwise Windows reports EBUSY.


