import { randomBytes } from 'node:crypto'
import { appendFileSync, existsSync, readFileSync } from 'node:fs'

const configured = process.env.MCP_SIGNING_KEY || ['.env.local', '.env'].some(file =>
  existsSync(file) && /^\s*MCP_SIGNING_KEY\s*=/m.test(readFileSync(file, 'utf8'))
)
if (configured) {
  console.log('MCP_SIGNING_KEY ya está configurada. Se conserva la clave actual.')
} else {
  appendFileSync('.env.local', `\nMCP_SIGNING_KEY=${randomBytes(32).toString('hex')}\n`, { mode: 0o600 })
  console.log('Clave de firma creada en .env.local. Iniciá o reiniciá la aplicación.')
}
