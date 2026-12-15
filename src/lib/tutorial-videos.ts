/** Public bucket for tutorial MP4s. Writes are signed by the superadmin API. */
export const TUTORIAL_BUCKET = 'tutorials'

/** Matches the bucket file_size_limit in the tutorials migration. */
export const TUTORIAL_MAX_BYTES = 50 * 1024 * 1024

const MP4_NAME = /\.mp4$/i

function basename(filename: string): string {
  const base = filename.replace(/\\/g, '/').split('/').pop()?.trim() ?? ''
  if (!base || base === '.' || base === '..' || base.length > 200) return ''
  return base
}

/** Why this file cannot be uploaded, or null when it is an MP4 within the size limit. */
export function tutorialFileError(file: { name: string; size: number; type?: string }): string | null {
  const base = basename(file.name)
  if (!base || !MP4_NAME.test(base)) return 'Elige un archivo MP4'

  const type = (file.type || '').split(';')[0].trim().toLowerCase()
  if (type && type !== 'video/mp4' && type !== 'application/octet-stream') {
    return 'Elige un archivo MP4'
  }

  if (!Number.isInteger(file.size) || file.size <= 0) return 'Elige un archivo MP4'
  if (file.size > TUTORIAL_MAX_BYTES) return 'El video supera 50 MB'
  return null
}

/** Storage object name. The extension is always .mp4; the original name is only a slug. */
export function tutorialObjectPath(filename: string): string {
  const stem = basename(filename).replace(MP4_NAME, '')
  const slug =
    stem
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'video'
  return `${Date.now()}_${slug}_${crypto.randomUUID()}.mp4`
}
