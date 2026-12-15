export function imageInfo(img: any) {
  const name = img.name || ''
  const osVersion = img.__os_version || img.os_version || ''

  const editionMatch = name.match(/(Standard|Datacenter|Core|Essentials|Web)/i)
  const edition = editionMatch ? editionMatch[1] : null

  const yearMatch = (name + ' ' + osVersion).match(/\b(20\d{2})\b/)
  const year = yearMatch ? yearMatch[1] : null

  const hasSQL = name.toLowerCase().includes('sql') || osVersion.toLowerCase().includes('sql')

  return {
    id: img.id,
    name,
    osVersion,
    osType: img.__os_type || img.os_type,
    osBit: img.__os_bit || img.os_bit,
    platform: img.__platform || img.platform,
    size: img.__image_size || img.size,
    status: img.status,
    createdAt: img.created_at || img.createdAt,
    region: img.region,
    edition,
    year,
    hasSQL,
  }
}
