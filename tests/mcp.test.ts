import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import { CallToolResultSchema } from '@modelcontextprotocol/sdk/types.js'
import { ALLOWED_IMAGES } from '@/lib/allowed-images'
import { issueCredential } from '@/lib/mcp/credentials'
import { GET, POST } from '@/app/api/mcp/route'
import { POST as issue } from '@/app/api/mcp/token/route'

const mocks = vi.hoisted(() => ({
  profile: vi.fn(), approved: vi.fn(), catalog: vi.fn(), share: vi.fn(), log: vi.fn(),
}))
vi.mock('@/lib/auth-guard', () => ({ getUserProfile: mocks.profile, requireApprovedUser: mocks.approved }))
vi.mock('@/lib/huawei-ims', () => ({
  getImageCatalog: mocks.catalog, shareImages: mocks.share, getProjectIdForRegion: () => 'project',
}))
vi.mock('@/lib/supabase-admin', () => ({ supabaseAdmin: { from: () => ({ insert: mocks.log }) } }))

const id = '42b83b83-4732-44cc-b802-b315f8116dd5'
const url = new URL('http://localhost/api/mcp')
const images = ['la-south-2', 'sa-argentina-1'].map((region, index) => ({
  id: ALLOWED_IMAGES[region][0], region, status: 'active',
  name: index ? 'Windows Server 2019 Standard' : 'Windows Server 2022 Datacenter SQL',
}))
const selection = {
  items: images.map(img => ({ imageId: img.id, region: img.region })),
  targetType: 'project', targetValue: 'a'.repeat(32),
}
const clients: Client[] = []
function newClient() {
  const client = new Client({ name: 'test', version: '1' })
  clients.push(client)
  return client
}

async function connect(scope: 'read' | 'share') {
  const client = newClient()
  const { token } = issueCredential(id, scope)
  await client.connect(new StreamableHTTPClientTransport(url, {
    requestInit: { headers: { Authorization: 'Bearer ' + token } },
    fetch: async (input, init) => {
      const request = new Request(input, init)
      return request.method === 'GET' ? GET(request) : POST(request)
    },
  }))
  return client
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.stubEnv('MCP_SIGNING_KEY', '1'.repeat(64))
  mocks.profile.mockResolvedValue({ profile: { status: 'approved' } })
  mocks.approved.mockResolvedValue({ user: { id }, profile: { role: 'admin', status: 'approved' } })
  mocks.catalog.mockResolvedValue({ images, unavailableRegions: [] })
  mocks.log.mockResolvedValue({ error: null })
})

afterEach(async () => {
  await Promise.all(clients.splice(0).map(client => client.close()))
  vi.unstubAllEnvs()
  vi.restoreAllMocks()
})

describe('MCP access', () => {
  it.each(['read', 'share'])('only approved admins can create a %s token for themselves', async scope => {
    const request = () => new Request(new URL('/api/mcp/token', url), {
      method: 'POST',
      body: JSON.stringify({ scope, role: 'admin', userId: 'someone-else' }),
    })
    mocks.approved.mockResolvedValueOnce({ user: { id }, profile: { role: 'user', status: 'approved' } })
    const forbidden = await issue(request())
    expect(forbidden.status).toBe(403)
    expect(forbidden.headers.get('cache-control')).toContain('no-store')
    expect(await forbidden.json()).not.toHaveProperty('token')

    const allowed = await issue(request())
    expect(allowed.status).toBe(200)
    expect((await allowed.json()).token).toContain(`his1.${id}.${scope}.`)
  })

  it('rejects unauthenticated and pending accounts and handles disabled configuration', async () => {
    const request = (scope: string) => new Request(url, { method: 'POST', body: JSON.stringify({ scope }) })
    mocks.approved.mockResolvedValueOnce({ user: null, error: 'Unauthorized' })
    expect((await issue(request('read'))).status).toBe(401)
    mocks.approved.mockResolvedValueOnce({ user: { id }, profile: { role: 'admin', status: 'pending' }, error: 'pending' })
    expect((await issue(request('read'))).status).toBe(403)
    expect((await issue(request('admin'))).status).toBe(400)
    const response = await issue(request('read'))
    expect(response.headers.get('cache-control')).toContain('no-store')
    expect((await response.json()).token).toContain('.read.')
    vi.stubEnv('MCP_SIGNING_KEY', '')
    expect((await issue(request('read'))).status).toBe(503)
    expect((await POST(request('read'))).status).toBe(503)
  })

  it('rejects foreign origins, tampering, missing or expired tokens and revoked accounts', async () => {
    const { token, expiresAt } = issueCredential(id, 'read')
    const status = async (value: string, origin = url.origin) => (await POST(new Request(url, {
      method: 'POST', headers: { Authorization: 'Bearer ' + value, origin },
    }))).status
    expect(await status(token, 'https://other.example')).toBe(403)
    expect(await status('')).toBe(401)
    expect(await status(token.replace('.read.', '.share.'))).toBe(401)
    expect(mocks.profile).not.toHaveBeenCalled()
    mocks.profile.mockResolvedValueOnce({ profile: { status: 'denied' } })
    expect(await status(token)).toBe(403)
    vi.spyOn(Date, 'now').mockReturnValue(expiresAt)
    expect(await status(token)).toBe(401)
  })
})

describe('MCP protocol', () => {
  it('only exposes read access and filters active, allowed images', async () => {
    const client = await connect('read')
    expect((await client.listTools()).tools.map(t => t.name)).toEqual(['list_images'])
    mocks.catalog.mockResolvedValue({
      images: [...images, { ...images[0], id }, { ...images[0], status: 'deleted' }], unavailableRegions: [],
    })
    const response = await client.callTool({
      name: 'list_images', arguments: { region: 'la-south-2', query: 'server WINDOWS', year: '2022', edition: 'datacenter', hasSQL: true },
    })
    expect(response.structuredContent).toMatchObject({ count: 1, images: [{ id: images[0].id }] })
    expect(await client.callTool({ name: 'share_images', arguments: selection })).toMatchObject({ isError: true })
    expect(mocks.share).not.toHaveBeenCalled()
  })

  it('validates availability, duplicates, destination, approval and unchanged preview', async () => {
    const client = await connect('share')
    const preview = (args: object) => client.callTool({ name: 'preview_share', arguments: { ...selection, ...args } })
    expect((await preview({ items: [selection.items[0], selection.items[0]] })).isError).toBe(true)
    expect((await preview({ items: [{ imageId: id, region: images[0].region }] })).isError).toBe(true)
    expect((await preview({ targetValue: 'wrong' })).isError).toBe(true)
    const previewCode = CallToolResultSchema.parse(await preview({})).structuredContent?.previewCode
    expect(previewCode).toBeTruthy()
    const send = (client: Client, args: object) => client.callTool({
      name: 'share_images', arguments: { ...selection, previewCode, confirmed: true, ...args },
    })
    expect((await send(client, { confirmed: false })).isError).toBe(true)
    expect((await send(client, { targetValue: 'b'.repeat(32) })).isError).toBe(true)
    expect((await send(client, { items: selection.items.slice(1) })).isError).toBe(true)
    expect((await send(await connect('share'), {})).isError).toBe(true)
    mocks.catalog.mockResolvedValueOnce({ images: [], unavailableRegions: [] })
    expect((await send(client, {})).isError).toBe(true)
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 301000)
    expect((await send(client, {})).isError).toBe(true)
    expect(mocks.share).not.toHaveBeenCalled()
  })

  it('batches by region, logs with the user ID and sanitizes partial failures', async () => {
    const client = await connect('share')
    expect((await client.listTools()).tools).toHaveLength(3)
    const preview = await client.callTool({ name: 'preview_share', arguments: selection })
    expect(mocks.share).not.toHaveBeenCalled()
    mocks.share.mockResolvedValueOnce({}).mockRejectedValueOnce(new Error('private details'))
    const response = await client.callTool({
      name: 'share_images', arguments: { ...selection, previewCode: CallToolResultSchema.parse(preview).structuredContent?.previewCode, confirmed: true },
    })
    expect(response.isError).toBe(true)
    expect(response.structuredContent).toMatchObject({ succeeded: 1, failed: 1 })
    expect(JSON.stringify(response)).not.toContain('private details')
    expect(mocks.share).toHaveBeenCalledTimes(2)
    expect(mocks.log).toHaveBeenCalledWith(expect.objectContaining({ user_id: id, status: 'success' }))
    expect(mocks.log).toHaveBeenCalledWith(expect.objectContaining({ user_id: id, status: 'failed' }))
  })

  it('connects via the standalone stdio adapter and reports an unavailable region', async () => {
    const server = createServer(async (req, res) => {
      const chunks = []
      for await (const chunk of req) chunks.push(chunk)
      const response = await POST(new Request(url, {
        method: 'POST', headers: req.headers as Record<string, string>, body: Buffer.concat(chunks),
      }))
      res.writeHead(response.status, Object.fromEntries(response.headers))
      res.end(await response.text())
    })
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    try {
      const address = server.address()
      if (!address || typeof address === 'string') throw new Error('Missing test port')
      const client = newClient()
      await client.connect(new StdioClientTransport({
        command: process.execPath, args: ['public/huawei-mcp.mjs'],
        env: { HIS_MCP_TOKEN: issueCredential(id, 'read').token, HIS_MCP_URL: 'http://127.0.0.1:' + address.port + '/api/mcp' },
      }))
      mocks.catalog.mockResolvedValue({ images: [], unavailableRegions: ['la-south-2'] })
      const response = await client.callTool({ name: 'list_images', arguments: {} })
      expect(response.structuredContent).toMatchObject({ unavailableRegions: ['la-south-2'] })
      expect(response.isError).toBe(true)
    } finally {
      server.close()
    }
  })
})
