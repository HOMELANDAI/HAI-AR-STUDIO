import { Component } from 'react'
import type { ErrorInfo, ReactNode } from 'react'

interface RenderBoundaryProps {
  children: ReactNode
  /** Rendered in place of the children after any render, effect or init error. */
  fallback: ReactNode
  onError?: (error: Error, info: ErrorInfo) => void
}

interface RenderBoundaryState {
  failed: boolean
}

/**
 * Error boundary that keeps a failure in one panel (for example the 3D
 * viewport) from unmounting the entire React tree and blanking the workspace.
 * React only supports error boundaries as class components.
 */
export class RenderBoundary extends Component<RenderBoundaryProps, RenderBoundaryState> {
  state: RenderBoundaryState = { failed: false }

  static getDerivedStateFromError(): RenderBoundaryState {
    return { failed: true }
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    this.props.onError?.(error, info)
  }

  render(): ReactNode {
    return this.state.failed ? this.props.fallback : this.props.children
  }
}
