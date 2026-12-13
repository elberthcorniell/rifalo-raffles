const SKIP_BYTES = 1024 * 1024
const MAX_BYTES = Math.round(1.5 * 1024 * 1024)
const QUALITIES = [0.8, 0.6, 0.4]

export function fittedSize(width: number, height: number, maxEdge: number) {
  const longest = Math.max(width, height)
  if (!longest || longest <= maxEdge) {
    return { width: Math.max(1, width), height: Math.max(1, height) }
  }
  const scale = maxEdge / longest
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  }
}

function preservesAlpha(file: File) {
  const type = file.type.toLowerCase()
  if (type === 'image/png' || type === 'image/webp' || type === 'image/gif') return true
  const name = file.name.toLowerCase()
  return name.endsWith('.png') || name.endsWith('.webp') || name.endsWith('.gif')
}

function fileNameFor(name: string, type: string) {
  const ext = type === 'image/png' ? 'png' : type === 'image/webp' ? 'webp' : 'jpg'
  const base = name.replace(/\.[^./\\]+$/, '') || 'image'
  return `${base}.${ext}`
}

function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality: number) {
  return new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality))
}

async function encode(canvas: HTMLCanvasElement, alpha: boolean, maxBytes: number) {
  const types = alpha ? ['image/webp', 'image/png'] : ['image/jpeg']
  let smallest: Blob | null = null
  for (const type of types) {
    const qualities = type === 'image/png' ? [0.8] : QUALITIES
    for (const quality of qualities) {
      const blob = await canvasToBlob(canvas, type, quality)
      if (!blob) break
      if (type !== 'image/png' && blob.type && blob.type !== type) break
      if (!smallest || blob.size < smallest.size) smallest = blob
      if (blob.size <= maxBytes) return blob
    }
  }
  return smallest
}

function draw(source: CanvasImageSource, width: number, height: number, maxEdge: number) {
  const size = fittedSize(width, height, maxEdge)
  const canvas = document.createElement('canvas')
  canvas.width = size.width
  canvas.height = size.height
  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(source, 0, 0, size.width, size.height)
  return canvas
}

async function decodeImage(file: File) {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file)
      return {
        source: bitmap as CanvasImageSource,
        width: bitmap.width,
        height: bitmap.height,
        close: () => bitmap.close(),
      }
    } catch {
      // HEIC and other formats only decode in browsers that support them.
    }
  }

  const url = URL.createObjectURL(file)
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image()
      el.onload = () => resolve(el)
      el.onerror = () => reject(new Error('decode'))
      el.src = url
    })
    return {
      source: img as CanvasImageSource,
      width: img.naturalWidth,
      height: img.naturalHeight,
      close: () => {},
    }
  } catch {
    return null
  } finally {
    URL.revokeObjectURL(url)
  }
}

export async function compressUploadImage(
  file: File,
  options: { maxEdge: number; maxBytes?: number }
): Promise<File> {
  const maxBytes = options.maxBytes ?? MAX_BYTES
  if (file.size <= SKIP_BYTES) return file

  const image = await decodeImage(file)
  if (!image) return file

  try {
    if (image.width < 1 || image.height < 1) return file
    const alpha = preservesAlpha(file)
    if (Math.max(image.width, image.height) <= options.maxEdge && file.size <= maxBytes) {
      return file
    }

    let edge = options.maxEdge
    let best: Blob | null = null
    let canvas: HTMLCanvasElement | null = null
    for (let attempt = 0; attempt < 3; attempt++) {
      canvas = draw(image.source, image.width, image.height, edge)
      if (!canvas) return file
      const blob = await encode(canvas, alpha, maxBytes)
      if (blob && (!best || blob.size < best.size)) best = blob
      if (blob && blob.size <= maxBytes) break
      const sized = fittedSize(image.width, image.height, edge)
      const longest = Math.max(sized.width, sized.height)
      if (longest <= 640) break
      edge = Math.round(longest * 0.75)
    }

    if (alpha && best && best.size > maxBytes && canvas) {
      const flat = await encode(canvas, false, maxBytes)
      if (flat && flat.size < best.size) best = flat
    }

    if (!best || best.size >= file.size) return file
    const type = best.type || 'image/jpeg'
    return new File([best], fileNameFor(file.name, type), {
      type,
      lastModified: file.lastModified,
    })
  } finally {
    image.close()
  }
}
