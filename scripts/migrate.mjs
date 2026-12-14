import { readdir, readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import pg from 'pg'

const { Pool } = pg
const databaseUrl = process.env.DATABASE_URL ?? process.env.NETLIFY_DB_URL
if (!databaseUrl) {
  console.error('Defina DATABASE_URL ou habilite NETLIFY_DB_URL no ambiente seguro antes de executar migrations.')
  process.exit(1)
}
if (process.env.NODE_ENV === 'production' && process.env.MIGRATION_CONFIRM_PRODUCTION !== 'true') {
  console.error('Em produção, defina MIGRATION_CONFIRM_PRODUCTION=true somente após backup e plano de rollback.')
  process.exit(1)
}

const migrationsDirectory = fileURLToPath(new URL('../database/migrations/', import.meta.url))
const migrationNames = (await readdir(migrationsDirectory))
  .filter((name) => /^\d{4}_[a-z0-9_-]+\.sql$/i.test(name))
  .sort()
if (!migrationNames.length) {
  console.error('Nenhuma migration versionada foi encontrada.')
  process.exit(1)
}

const pool = new Pool({
  connectionString: databaseUrl,
  max: 2,
  connectionTimeoutMillis: 5000,
  ssl: process.env.PG_SSL === 'disable' ? undefined : process.env.NODE_ENV === 'production' ? { rejectUnauthorized: true } : undefined,
})
const client = await pool.connect()
const advisoryLock = 74192026
try {
  await client.query('SELECT pg_advisory_lock($1)', [advisoryLock])
  await client.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
    version TEXT PRIMARY KEY,
    applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
  )`)

  for (const version of migrationNames) {
    const existing = await client.query('SELECT 1 FROM schema_migrations WHERE version=$1 LIMIT 1', [version])
    if (existing.rowCount) {
      console.log(`Já aplicada: ${version}`)
      continue
    }

    const sql = await readFile(path.join(migrationsDirectory, version), 'utf8')
    if (/^\s*(BEGIN|COMMIT|ROLLBACK)\s*;/im.test(sql)) {
      throw new Error(`${version} contém controle de transação próprio; remova-o para preservar atomicidade.`)
    }
    console.log(`Aplicando: ${version}`)
    await client.query('BEGIN')
    try {
      await client.query(sql)
      await client.query('INSERT INTO schema_migrations(version) VALUES($1)', [version])
      await client.query('COMMIT')
      console.log(`Aplicada: ${version}`)
    } catch (error) {
      await client.query('ROLLBACK')
      throw error
    }
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Falha ao aplicar migrations.')
  process.exitCode = 1
} finally {
  await client.query('SELECT pg_advisory_unlock($1)', [advisoryLock]).catch(() => undefined)
  client.release()
  await pool.end()
}
