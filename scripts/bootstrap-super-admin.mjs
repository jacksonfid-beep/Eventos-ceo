import { randomBytes, scryptSync } from 'node:crypto'
import pg from 'pg'

const { Pool } = pg
const username = process.env.BOOTSTRAP_ADMIN_USERNAME?.trim().toLowerCase()
const password = process.env.BOOTSTRAP_ADMIN_PASSWORD
const databaseUrl = process.env.DATABASE_URL
if (!databaseUrl || !username || !password) {
  console.error('Defina DATABASE_URL, BOOTSTRAP_ADMIN_USERNAME e BOOTSTRAP_ADMIN_PASSWORD no ambiente seguro.')
  process.exit(1)
}
if (password.length < 12) {
  console.error('A senha inicial precisa ter ao menos 12 caracteres.')
  process.exit(1)
}
const salt = randomBytes(16)
const hash = `scrypt$${salt.toString('hex')}$${scryptSync(password, salt, 64).toString('hex')}`
const pool = new Pool({ connectionString: databaseUrl, ssl: process.env.PG_SSL === 'disable' ? undefined : process.env.NODE_ENV === 'production' ? { rejectUnauthorized: true } : undefined })
try {
  const exists = await pool.query("SELECT 1 FROM event_users WHERE role='SUPER_ADMIN' LIMIT 1")
  if (exists.rowCount) throw new Error('Já existe um Super Admin; bootstrap abortado.')
  await pool.query('INSERT INTO event_users(username,email,role,active,password_hash) VALUES($1,$2,\'SUPER_ADMIN\',TRUE,$3)', [username, process.env.BOOTSTRAP_ADMIN_EMAIL?.trim().toLowerCase() || null, hash])
  console.log(`Super Admin ${username} criado. Remova BOOTSTRAP_ADMIN_PASSWORD do ambiente após o comando.`)
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Falha no bootstrap do usuário.')
  process.exitCode = 1
} finally {
  await pool.end()
}
