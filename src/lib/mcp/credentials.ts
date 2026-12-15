import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import type { ShareRequest } from '@/lib/share-service'

export type Access = { userId: string; scope: 'read' | 'share'; nonce: string }

export function mcpConfigured() {
  return /^[0-9a-f]{64}$/i.test(process.env.MCP_SIGNING_KEY ?? '')
}

function sign(message: string) {
  if (!mcpConfigured()) throw new Error('MCP sin configurar')
  return createHmac('sha256', process.env.MCP_SIGNING_KEY!).update(message).digest('base64url')
}

function matches(message: string, signature: string) {
  const expected = Buffer.from(sign(message))
  const received = Buffer.from(signature)
  return received.length === expected.length && timingSafeEqual(expected, received)
}

export function issueCredential(userId: string, scope: Access['scope']) {
  const expiresAt = Date.now() + 30 * 24 * 60 * 60 * 1000
  const payload = `his1.${userId}.${scope}.${expiresAt}.${randomBytes(16).toString('hex')}`
  return { token: `${payload}.${sign(payload)}`, expiresAt }
}

export function readCredential(header: string | null): Access | null {
  const match = header?.match(/^Bearer (his1\.([a-f0-9-]{36})\.(read|share)\.(\d{13})\.([a-f0-9]{32}))\.([\w-]{43})$/i)
  if (!match) return null
  const [, payload, userId, scope, expiry, nonce, signature] = match
  if (Number(expiry) <= Date.now() || !matches(payload, signature)) return null
  return { userId, scope: scope === 'share' ? 'share' : 'read', nonce }
}

// Bind a short preview code to the credential and exact selection across stateless requests.
function previewMessage(access: Access, request: ShareRequest, expiry: number) {
  return JSON.stringify(['preview', access.nonce, request.targetType, request.targetValue,
    request.items.map(item => [item.region, item.imageId]), expiry])
}

export function issuePreview(access: Access, request: ShareRequest) {
  const expiresAt = Date.now() + 5 * 60 * 1000
  const signature = sign(previewMessage(access, request, expiresAt))
  return { previewCode: `${expiresAt}.${signature}`, expiresAt }
}

export function verifyPreview(access: Access, request: ShareRequest, code: string) {
  const match = code.match(/^(\d{13})\.([\w-]{43})$/)
  if (!match || Number(match[1]) <= Date.now()) return false
  return matches(previewMessage(access, request, Number(match[1])), match[2])
}
