import type { XYPosition } from '@xyflow/react'

export const minZoom = 0.035
export const maxZoom = 2.2

type GraphFrame = { minX: number; minY: number; maxX: number; maxY: number; focus: XYPosition; minZoom?: number }

export function fitFocusedGraph(frame: GraphFrame, width: number, height: number) {
  const { minX, minY, maxX, maxY, focus } = frame
  const side = 22
  const top = 28
  const bottom = width <= 545 ? 78 : 61
  const availableWidth = width - side * 2
  const availableHeight = height - top - bottom
  const readableZoom = Math.min(1.65, Math.max(1.2, width / 760))
  const fullZoom = Math.min(readableZoom, availableWidth / (maxX - minX), availableHeight / (maxY - minY))
  const centeredZoom = availableWidth / (2 * Math.max(focus.x - minX, maxX - focus.x))
  const zoom = Math.max(frame.minZoom ?? minZoom, Math.min(fullZoom, Math.max(centeredZoom, fullZoom * 0.88)))
  const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value))
  const focusedY = height / 2 - focus.y * zoom
  const balancedY = (height + top - bottom - (minY + maxY) * zoom) / 2

  return {
    x: clamp(width / 2 - focus.x * zoom, side - minX * zoom, width - side - maxX * zoom),
    y: clamp((focusedY * 2 + balancedY) / 3, top - minY * zoom, height - bottom - maxY * zoom),
    zoom,
  }
}
