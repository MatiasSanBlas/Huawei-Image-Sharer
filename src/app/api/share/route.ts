import { NextResponse } from 'next/server'
import { getAuthenticatedUser } from '@/lib/auth-guard'
import { processShares, type ShareRequest } from '@/lib/share-service'
import type { ShareStreamEvent } from '@/lib/share-stream'

export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  try {
    const { user, error: authError } = await getAuthenticatedUser(request)
    if (authError || !user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    let body: ShareRequest
    try {
      body = await request.json()
    } catch {
      return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 })
    }

    const { items, targetType, targetValue } = body

    if (!items?.length || !targetType || !targetValue) {
      return NextResponse.json(
        { error: 'items, targetType, and targetValue are required' },
        { status: 400 }
      )
    }

    const validTypes = ['project', 'domain', 'ou_urn']
    if (!validTypes.includes(targetType)) {
      return NextResponse.json(
        { error: `targetType must be one of: ${validTypes.join(', ')}` },
        { status: 400 }
      )
    }

    if (request.headers.get('accept')?.includes('application/x-ndjson')) {
      const encoder = new TextEncoder()
      let closed = false
      const stream = new ReadableStream<Uint8Array>({
        start(controller) {
          const send = (event: ShareStreamEvent) => {
            if (closed) return
            try {
              controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`))
            } catch {
              closed = true
            }
          }

          send({ type: 'start', total: items.length })
          void processShares(body, user.id, send)
            .then((results) => send({ type: 'complete', results }))
            .catch((err) => {
              console.error('API /share stream error:', err)
              send({ type: 'error', error: err.message || 'Internal server error' })
            })
            .finally(() => {
              if (!closed) controller.close()
              closed = true
            })
        },
        cancel() {
          closed = true
        },
      })

      return new Response(stream, {
        headers: {
          'Content-Type': 'application/x-ndjson; charset=utf-8',
          'Cache-Control': 'no-store, no-transform',
          'X-Content-Type-Options': 'nosniff',
        },
      })
    }

    const results = await processShares(body, user.id)
    const allSuccess = results.every((r) => r.success)
    return NextResponse.json(
      { results },
      { status: allSuccess ? 200 : 207 }
    )
  } catch (err: any) {
    console.error('API /share error:', err)
    const detail: Record<string, any> = {
      error: err.message || 'Internal server error',
      name: err.name,
    }
    if (process.env.NODE_ENV === 'development') {
      detail.stack = err.stack
    }
    return NextResponse.json(detail, { status: 500 })
  }
}
