import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js'
import { getUserProfile } from '@/lib/auth-guard'
import { mcpConfigured, readCredential } from '@/lib/mcp/credentials'
import { createMcpServer } from '@/lib/mcp/server'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

function reject(status: number, error: string, headers?: Record<string, string>) {
  return Response.json({ error }, { status, headers: { 'Cache-Control': 'no-store', ...headers } })
}

function invalidOrigin(request: Request) {
  const origin = request.headers.get('origin')
  return origin !== null && origin !== new URL(request.url).origin
}

export function GET(request: Request) {
  if (invalidOrigin(request)) return reject(403, 'Origin denied')
  return reject(405, 'Use POST', { Allow: 'POST' })
}

export async function POST(request: Request) {
  if (invalidOrigin(request)) return reject(403, 'Origin denied')
  if (!mcpConfigured()) return reject(503, 'MCP disabled')
  const access = readCredential(request.headers.get('authorization'))
  if (!access) return reject(401, 'Invalid or expired MCP token', { 'WWW-Authenticate': 'Bearer' })

  const { profile, error } = await getUserProfile(access.userId)
  if (error || profile?.status !== 'approved') return reject(403, 'Account not approved')

  // Each POST is independent, including on serverless deployments.
  const server = createMcpServer(access)
  const transport = new WebStandardStreamableHTTPServerTransport({
    sessionIdGenerator: undefined, enableJsonResponse: true, maxRequestBodySize: 64 * 1024,
  })
  try {
    await server.connect(transport)
    const response = await transport.handleRequest(request)
    response.headers.set('Cache-Control', 'no-store')
    return response
  } finally {
    await server.close()
  }
}
