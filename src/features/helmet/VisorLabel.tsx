import { useEffect, useMemo } from 'react'
import { CanvasTexture, SRGBColorSpace } from 'three'

export interface VisorLabelProps {
  text: string
  color: string
  position: [number, number, number]
  /** World-space width of the label plane. */
  width?: number
}

const CANVAS_WIDTH = 1024
const CANVAS_HEIGHT = 128

/**
 * Draws the label into a 2D canvas using system fonts. Unlike drei's <Text>
 * (troika), this never downloads font or unicode-range data from a CDN, so
 * the show preview works with no network at all.
 */
export function drawLabelTexture(text: string, color: string): CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = CANVAS_WIDTH
  canvas.height = CANVAS_HEIGHT
  const ctx = canvas.getContext('2d')
  if (ctx) {
    ctx.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT)
    ctx.font = '700 92px "Segoe UI", system-ui, -apple-system, Roboto, Arial, sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    // letterSpacing is supported by current Chrome and Edge; older engines just ignore it.
    ;(ctx as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = '9px'
    ctx.fillStyle = color
    ctx.fillText(text, CANVAS_WIDTH / 2, CANVAS_HEIGHT / 2 + 4, CANVAS_WIDTH - 48)
  }
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  return texture
}

export function VisorLabel({ text, color, position, width = 1.28 }: VisorLabelProps) {
  const texture = useMemo(() => drawLabelTexture(text, color), [text, color])
  useEffect(() => () => texture.dispose(), [texture])
  const height = (width * CANVAS_HEIGHT) / CANVAS_WIDTH
  return (
    <mesh position={position}>
      <planeGeometry args={[width, height]} />
      <meshBasicMaterial map={texture} transparent toneMapped={false} depthWrite={false} />
    </mesh>
  )
}
