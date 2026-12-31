// All functions the React app can call (name -> handler).
const crud = require('./crud'), tx = require('./transactions'), fn = require('./functions')
const wh = require('./warehouse'), backup = require('./backup'), spark = require('./spark'), sim = require('./sim'), mig = require('./migrate')

module.exports = {
  dbOverview: require('./dbview').overview, dbRows: require('./dbview').rows,
  clearTable: async ({ table }) => {
    if (!['customers', 'products', 'categories', 'suppliers', 'orders', 'order_items', 'payments', 'inventory'].includes(table)) throw new Error('Unknown table')
    await require('./db').query(`TRUNCATE TABLE ${table} CASCADE`)
  },
  migrationStatus: () => mig.status(), runMigrations: () => mig.run(), resetDatabases: () => { backup.stopSchedule(); return mig.reset() },
  crudList: crud.list, crudPage: crud.page, lookup: crud.lookup, crudSave: crud.save, crudDelete: crud.remove, exportCsv: crud.exportCsv, importCsv: crud.importCsv,
  dashboard: fn.dashboard, charts: fn.charts, revenue: fn.revenue, reportCategory: fn.reportCategory, reportTop: fn.reportTop,
  refund: fn.refund, cancelOrder: fn.cancel, schemaInfo: fn.schemaInfo,
  txnSimulate: tx.txnSimulate, txnHistory: tx.txnHistory, auditLog: tx.auditLog,
  backupStatus: async () => backup.status(), backupNow: () => backup.backupNow('manual'), backupVerify: (a) => backup.verify(a), backupDelete: (a) => backup.remove(a),
  backupRestore: backup.restore, scheduleStart: async (a) => backup.startSchedule(a), scheduleStop: async () => backup.stopSchedule(),
  etlRun: wh.runEtl, etlLog: wh.etlLog, whAnalytics: wh.analytics,
  sparkRun: spark.run, sparkLast: spark.last, sparkExport: spark.exportData,
  simSample: sim.generateSample, simPurchases: sim.simulatePurchases, simRefunds: sim.simulateRefunds,
}
