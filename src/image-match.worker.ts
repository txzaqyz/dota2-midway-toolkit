import { describeIcon, matchImage } from './image-match'
import type { Pixels } from './image-match'

async function pixels(file: Blob, bound: number): Promise<Pixels> {
  const bitmap = await createImageBitmap(file)
  try {
    const scale = Math.min(1, bound / Math.max(bitmap.width, bitmap.height))
    const width = Math.max(1, Math.round(bitmap.width * scale))
    const height = Math.max(1, Math.round(bitmap.height * scale))
    const ctx = new OffscreenCanvas(width, height).getContext('2d')
    if (!ctx) throw new Error('浏览器无法读取图片画布')
    ctx.drawImage(bitmap, 0, 0, width, height)
    return { width, height, data: ctx.getImageData(0, 0, width, height).data }
  } finally {
    bitmap.close()
  }
}

type ReferenceFile = { url: string; names: string[] }
let library: Promise<ReturnType<typeof describeIcon>[]> | undefined
function loadLibrary(sources: ReferenceFile[]) {
  return Promise.all(sources.map(async ({ url, names }) => {
    const response = await fetch(url)
    if (!response.ok) throw new Error('无法读取装备图标库，请重新识别。')
    return describeIcon(names, await pixels(await response.blob(), 180))
  })).catch((error: unknown) => {
    library = undefined
    throw error
  })
}

self.onmessage = async ({ data }: MessageEvent<{ id: number; file: File; sources: ReferenceFile[] }>) => {
  const { id, file, sources } = data
  try {
    const input = await pixels(file, 1100).catch(() => {
      throw new Error('无法读取这张图片，请尝试有效的 PNG、JPG 或 WebP 图片。')
    })
    library ??= loadLibrary(sources)
    self.postMessage({ id, result: matchImage(input, await library) })
  } catch (error) {
    self.postMessage({ id, error: error instanceof Error ? error.message : '图片识别失败，请重新识别。' })
  }
}
