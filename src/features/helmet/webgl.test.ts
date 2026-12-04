import { describe, expect, it, vi } from 'vitest'
import { isWebGLAvailable } from './webgl'
import type { ProbeCanvas } from './webgl'

function fakeCanvas(contexts: { webgl2?: unknown; webgl?: unknown }): ProbeCanvas & { getContext: ReturnType<typeof vi.fn> } {
  return { getContext: vi.fn((id: 'webgl2' | 'webgl') => contexts[id] ?? null) }
}

describe('isWebGLAvailable', () => {
  it('is true when a WebGL2 context can be created', () => {
    const canvas = fakeCanvas({ webgl2: {} })
    expect(isWebGLAvailable(() => canvas)).toBe(true)
    expect(canvas.getContext).toHaveBeenCalledTimes(1)
  })

  it('falls back to WebGL1 when WebGL2 is missing', () => {
    const canvas = fakeCanvas({ webgl: {} })
    expect(isWebGLAvailable(() => canvas)).toBe(true)
    expect(canvas.getContext).toHaveBeenCalledWith('webgl')
  })

  it('is false when WebGL is disabled (no context from either API)', () => {
    expect(isWebGLAvailable(() => fakeCanvas({}))).toBe(false)
  })

  it('is false instead of throwing when getContext throws', () => {
    const canvas: ProbeCanvas = {
      getContext: () => {
        throw new Error('context creation blocked')
      }
    }
    expect(isWebGLAvailable(() => canvas)).toBe(false)
  })

  it('is false instead of throwing when no canvas can be created', () => {
    expect(
      isWebGLAvailable(() => {
        throw new Error('no document')
      })
    ).toBe(false)
  })

  it('releases the probe context so it does not leak a live WebGL context', () => {
    const loseContext = vi.fn()
    const canvas = fakeCanvas({ webgl2: { getExtension: vi.fn(() => ({ loseContext })) } })
    expect(isWebGLAvailable(() => canvas)).toBe(true)
    expect(loseContext).toHaveBeenCalledTimes(1)
  })

  it('still reports true when the context has no lose-context extension', () => {
    const canvas = fakeCanvas({ webgl2: { getExtension: vi.fn(() => null) } })
    expect(isWebGLAvailable(() => canvas)).toBe(true)
  })
})
