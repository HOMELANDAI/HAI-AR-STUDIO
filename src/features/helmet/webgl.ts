/**
 * Minimal canvas shape needed to probe for WebGL. A real HTMLCanvasElement
 * satisfies it; tests pass lightweight fakes so no DOM is required.
 */
export interface ProbeCanvas {
  getContext(contextId: 'webgl2' | 'webgl'): unknown
}

interface LoseContextExtension {
  loseContext(): void
}

interface ProbeContext {
  getExtension?(name: 'WEBGL_lose_context'): LoseContextExtension | null
}

const defaultCanvasFactory = (): ProbeCanvas => document.createElement('canvas')

/**
 * Returns true only when the browser can really create a WebGL context.
 *
 * Why this exists: with WebGL disabled (GPU blocklist, disabled hardware
 * acceleration, enterprise policy, --disable-3d-apis) `new WebGLRenderer()`
 * throws. React Three Fiber's `<Canvas fallback>` prop does not catch that, it
 * is only the HTML canvas's inner content, so the error escapes and unmounts
 * the whole React root. Probing first lets the UI show a real fallback panel.
 *
 * The probe context is released immediately so it does not count against the
 * browser's limit on live WebGL contexts.
 */
export function isWebGLAvailable(createCanvas: () => ProbeCanvas = defaultCanvasFactory): boolean {
  try {
    const canvas = createCanvas()
    const context = (canvas.getContext('webgl2') ?? canvas.getContext('webgl')) as ProbeContext | null
    if (!context) return false
    context.getExtension?.('WEBGL_lose_context')?.loseContext()
    return true
  } catch {
    return false
  }
}
