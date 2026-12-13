import { useEffect, useRef, useState } from 'react'
import { loadActiveRevision } from '../../domain/revisions'
import { ProgramRuntime } from './ProgramRuntime'
import type { ProgramReport } from './ProgramRuntime'
import './program.css'

export default function ProgramPage() {
  const canvas = useRef<HTMLCanvasElement>(null)
  const video = useRef<HTMLVideoElement>(null)
  const runtime = useRef<ProgramRuntime | null>(null)
  const [report, setReport] = useState<ProgramReport>(() => {
    const rev = loadActiveRevision()
    return {
      state: 'idle',
      detail: 'Camera off.',
      revisionId: rev.revisionId,
      revisionSha: rev.sha256.slice(0, 12),
      presetName: rev.preset.name,
      filterMode: rev.preset.filterMode,
    }
  })

  useEffect(() => {
    if (!canvas.current || !video.current) return
    const session = new ProgramRuntime(canvas.current, video.current, setReport)
    runtime.current = session
    const stop = () => session.stop()
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape') stop()
    }
    window.addEventListener('pagehide', stop)
    window.addEventListener('keydown', key)
    return () => {
      window.removeEventListener('pagehide', stop)
      window.removeEventListener('keydown', key)
      runtime.current = null
      session.dispose()
    }
  }, [])

  const needsControls =
    report.state === 'idle' || report.state === 'error' || report.state === 'requesting'

  return (
    <main className="hai-program" aria-label="HAI program renderer">
      <video ref={video} className="hai-program-input" muted playsInline aria-hidden="true" />
      <canvas ref={canvas} aria-label="Local opaque AR composite" title={report.detail} />
      <div className="hai-program-status" role="status">
        {report.detail}
      </div>
      {needsControls && (
        <section className="hai-program-slate" aria-labelledby="program-slate-heading">
          <div className="hai-program-eyebrow">
            <span>HOMELANDAI · SINGLE OPAQUE COMPOSITE</span>
            <span className={`hai-program-badge state-${report.state}`}>
              {report.state.toUpperCase()}
            </span>
          </div>
          <h1 id="program-slate-heading">HAI AR Studio · Program Preflight</h1>
          <p className="hai-program-detail">{report.detail}</p>

          <dl className="hai-program-meta">
            <div>
              <dt>Pinned Revision</dt>
              <dd>{report.revisionId}</dd>
            </div>
            <div>
              <dt>Active Schematic</dt>
              <dd>{report.presetName}</dd>
            </div>
            <div>
              <dt>SHA-256 Prefix</dt>
              <dd>{report.revisionSha}</dd>
            </div>
            <div>
              <dt>Pose Filter</dt>
              <dd>{report.filterMode === 'one-euro' ? '1-Euro + Adaptive SLERP' : 'Raw 4x4 Matrix'}</dd>
            </div>
          </dl>

          <p className="hai-program-consent">
            Grant camera access only with explicit performer consent. Geometry is an experimental
            procedural schematic in canonical meters (63° virtual FOV); no webcam frames or face
            geometry are persisted by HAI. Once camera output starts, this slate hides completely so
            OBS Browser Source captures an opaque zero-chrome composite.
          </p>

          <div className="hai-program-actions">
            <button
              id="btn-program-start-camera"
              className="hai-program-btn-primary"
              disabled={report.state === 'requesting'}
              onClick={() => {
                void runtime.current?.start()
              }}
            >
              {report.state === 'requesting' ? 'Requesting Camera...' : 'Start Local Camera'}
            </button>
            <button
              id="btn-program-stop-camera"
              className="hai-program-btn-secondary"
              onClick={() => runtime.current?.stop()}
            >
              Stop / Cancel
            </button>
            <a id="link-back-to-studio" className="hai-program-link" href="/">
              Return to Studio Workspace
            </a>
          </div>

          <p className="hai-program-footnote">
            Press <kbd>Esc</kbd> in this tab or OBS Interact to stop capture immediately. Close any
            second camera consumer before opening inside OBS 33.0.3 (CEF 150).
          </p>
        </section>
      )}
    </main>
  )
}
