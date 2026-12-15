import { NextResponse } from 'next/server'
import { getAuthenticatedUser } from '@/lib/auth-guard'
import { imageInfo } from '@/lib/image-info'
import { listPrivateImages } from '@/lib/huawei-ims'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  try {
    const { user, error: authError } = await getAuthenticatedUser(request)
    if (authError || !user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const rawImages = await listPrivateImages()

    const images = rawImages.map(imageInfo)

    return NextResponse.json({ images })
  } catch (err: any) {
    console.error('API /images error:', err)
    const detail: Record<string, any> = {
      error: err.message || 'Internal server error',
      name: err.name,
    }
    if (process.env.NODE_ENV === 'development') {
      detail.stack = err.stack
      if (err.cause) detail.cause = String(err.cause)
    }
    return NextResponse.json(detail, { status: 500 })
  }
}
