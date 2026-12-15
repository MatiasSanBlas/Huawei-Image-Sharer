import { shareImages, getProjectIdForRegion } from '@/lib/huawei-ims'
import { supabaseAdmin } from '@/lib/supabase-admin'
import type { ShareResult, ShareStreamEvent } from '@/lib/share-stream'

interface ShareItem {
  imageId: string
  region: string
}

export interface ShareRequest {
  items: ShareItem[]
  targetType: 'project' | 'domain' | 'ou_urn'
  targetValue: string
}

export async function processShares(
  body: ShareRequest,
  userId: string,
  onProgress?: (event: ShareStreamEvent) => void
): Promise<ShareResult[]> {
  const { items, targetType, targetValue } = body
  const byRegion: Record<string, string[]> = {}
  for (const item of items) {
    if (!byRegion[item.region]) byRegion[item.region] = []
    byRegion[item.region].push(item.imageId)
  }

  const results: ShareResult[] = []
  let succeeded = 0
  let failed = 0

  for (const [region, imageIds] of Object.entries(byRegion)) {
    onProgress?.({ type: 'region', region })

    let regionError: string | undefined
    try {
      const projectId = getProjectIdForRegion(region)
      await shareImages(imageIds, targetType, targetValue, region, projectId)
    } catch (err: any) {
      regionError = err.message || 'Unknown error'
    }

    for (const imageId of imageIds) {
      const result: ShareResult = regionError
        ? { imageId, success: false, error: regionError }
        : { imageId, success: true }
      results.push(result)
      if (result.success) succeeded += 1
      else failed += 1

      try {
        const { error } = await supabaseAdmin.from('share_logs').insert({
          user_id: userId,
          image_id: imageId,
          target_type: targetType,
          target_value: targetValue,
          status: result.success ? 'success' : 'failed',
          ...(regionError ? { error_message: regionError } : {}),
        })
        if (error) console.error('Share log insert failed:', error)
      } catch (logError) {
        console.error('Share log insert failed:', logError)
      }

      onProgress?.({
        type: 'progress',
        region,
        total: items.length,
        completed: results.length,
        succeeded,
        failed,
      })
    }
  }

  return results
}
