// Standalone stdio adapter for the stateless JSON endpoint of Huawei Image Sharer.
import { createInterface } from 'node:readline'

const { HIS_MCP_URL, HIS_MCP_TOKEN } = process.env
if (!HIS_MCP_URL || !HIS_MCP_TOKEN) {
  console.error('Configurá HIS_MCP_URL y HIS_MCP_TOKEN.')
  process.exit(1)
}
const url = new URL(HIS_MCP_URL)
const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
if (url.protocol !== 'https:' && !(local && url.protocol === 'http:')) {
  console.error('Usá HTTPS o localhost.')
  process.exit(1)
}

function send(message) {
  process.stdout.write(JSON.stringify(message) + '\n')
}

async function forward(message) {
  const isRequest = message.id !== undefined && message.method
  try {
    const response = await fetch(url, {
      method: 'POST', redirect: 'error',
      headers: {
        Authorization: 'Bearer ' + HIS_MCP_TOKEN,
        'Content-Type': 'application/json', Accept: 'application/json, text/event-stream',
      },
      body: JSON.stringify(message),
      signal: AbortSignal.timeout(90000),
    })
    if (!response.ok) throw new Error('HTTP ' + response.status)
    if (isRequest) send(await response.json())
  } catch (err) {
    if (isRequest) send({
      jsonrpc: '2.0', id: message.id,
      error: { code: -32000, message: 'Error MCP (' + err.message + '). Verificá la conexión y el token. No reintentes envíos sin comprobar el resultado.' },
    })
  }
}

const lines = createInterface({ input: process.stdin, crlfDelay: Infinity })
lines.on('line', line => {
  if (!line.trim()) return
  try {
    const message = JSON.parse(line)
    if (message && typeof message.method === 'string') void forward(message)
  } catch {
    send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Invalid JSON' } })
  }
})
