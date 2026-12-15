import { requireApprovedUser } from '@/lib/auth-guard'
import { issueCredential, mcpConfigured } from '@/lib/mcp/credentials'

const headers = { 'Cache-Control': 'private, no-store' }

export async function POST(request: Request) {
  const { user, profile, error } = await requireApprovedUser(request)
  if (error || !user) {
    return Response.json({ error: 'Iniciá sesión con una cuenta aprobada.' }, { status: user ? 403 : 401, headers })
  }
  if (profile?.role !== 'admin') {
    return Response.json({ error: 'Solo los administradores pueden generar tokens MCP.' }, { status: 403, headers })
  }
  if (!mcpConfigured()) {
    return Response.json({ error: 'Falta configurar MCP_SIGNING_KEY en el servidor.' }, { status: 503, headers })
  }
  const body = await request.json().catch(() => null)
  if (body?.scope !== 'read' && body?.scope !== 'share') {
    return Response.json({ error: 'Permiso inválido.' }, { status: 400, headers })
  }
  return Response.json(issueCredential(user.id, body.scope), { headers })
}
