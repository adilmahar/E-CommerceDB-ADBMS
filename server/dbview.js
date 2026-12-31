// Read-only "View DB" page: catalog info for this project's database (schemas public and dw).
const { query } = require('./db')
const S = "('public','dw')"
const q = (s) => '"' + String(s).replace(/"/g, '""') + '"'

exports.overview = async () => {
  const [db, tables, columns, relations, constraints, indexes, triggers, views, functions, sequences] = await Promise.all([
    query(`SELECT current_database() AS database, current_user AS "user", version() AS version, pg_size_pretty(pg_database_size(current_database())) AS size`),
    query(`SELECT n.nspname AS schema, c.relname AS name, pg_size_pretty(pg_total_relation_size(c.oid)) AS size, GREATEST(c.reltuples,0)::bigint AS approx_rows
      FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname IN ${S} AND c.relkind IN ('r','p') ORDER BY 1,2`),
    query(`SELECT a.table_schema AS schema, a.table_name AS "table", a.column_name AS "column", a.data_type AS type, a.is_nullable AS nullable, a.column_default AS "default"
      FROM information_schema.columns a WHERE a.table_schema IN ${S} ORDER BY 1,2,a.ordinal_position`),
    query(`SELECT n.nspname || '.' || c.relname AS from_table, fn.nspname || '.' || f.relname AS to_table, con.conname AS name, pg_get_constraintdef(con.oid) AS definition
      FROM pg_constraint con JOIN pg_class c ON c.oid=con.conrelid JOIN pg_namespace n ON n.oid=c.relnamespace
      JOIN pg_class f ON f.oid=con.confrelid JOIN pg_namespace fn ON fn.oid=f.relnamespace WHERE con.contype='f' AND n.nspname IN ${S} ORDER BY 1,3`),
    query(`SELECT n.nspname AS schema, c.relname AS "table", con.conname AS name, pg_get_constraintdef(con.oid) AS definition
      FROM pg_constraint con JOIN pg_class c ON c.oid=con.conrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname IN ${S} ORDER BY 1,2,3`),
    query(`SELECT schemaname AS schema, tablename AS "table", indexname AS name, indexdef AS definition FROM pg_indexes WHERE schemaname IN ${S} ORDER BY 1,2,3`),
    query(`SELECT n.nspname AS schema, c.relname AS "table", t.tgname AS name, pg_get_triggerdef(t.oid) AS definition
      FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE NOT t.tgisinternal AND n.nspname IN ${S} ORDER BY 1,2,3`),
    query(`SELECT n.nspname AS schema, c.relname AS name, c.relkind::text AS kind, pg_get_viewdef(c.oid, true) AS definition
      FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname IN ${S} AND c.relkind IN ('v','m') ORDER BY 1,2`),
    query(`SELECT n.nspname AS schema, p.proname AS name, pg_get_function_arguments(p.oid) AS arguments, pg_get_function_result(p.oid) AS returns, pg_get_functiondef(p.oid) AS definition
      FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname IN ${S} AND p.prokind IN ('f','p') ORDER BY 1,2`),
    query(`SELECT schemaname AS schema, sequencename AS name, last_value, increment_by FROM pg_sequences WHERE schemaname IN ${S} ORDER BY 1,2`),
  ])
  return { db, tables, columns, relations, constraints, indexes, triggers, views, functions, sequences }
}
exports.rows = async ({ schema, table }) => {
  const ok = await query(`SELECT 1 FROM information_schema.tables WHERE table_schema=$1 AND table_name=$2 AND table_schema IN ${S}`, [schema, table])
  if (!ok.length) throw new Error('Unknown table')
  return query(`SELECT * FROM ${q(schema)}.${q(table)} LIMIT 200`)
}
