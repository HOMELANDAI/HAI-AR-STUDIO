import { useEffect, useRef, useState } from 'react'
import { loadActiveRevision } from '../../domain/revisions'
import {
  CAPTURE_PROFILES,
  listVideoInputDevices,
} from '../camera/BrowserRgbProvider'
import type { CaptureProfileId, VideoDeviceDescriptor } from '../camera/BrowserRgbProvider'
import { ProgramRuntime } from './ProgramRuntime'
import type { ProgramReport } from './ProgramRuntime'
import './program.css'

export default function ProgramPage() {
  const canvas = useRef<HTMLCanvasElement>(null)
  const video = useRef<HTMLVideoElement>(null)
  const runtime = useRef<ProgramRuntime | null>(null)
  const [devices, setDevices] = useState<VideoDeviceDescriptor[]>([])
  const [selectedDeviceId, setSelectedDeviceId] = useState('')
  const [selectedProfile, setSelectedProfile] = useState<CaptureProfileId>('hd-720p')
  const [virtualYawDeg, setVirtualYawDeg] = useState(0)
  const [virtualPitchDeg, setVirtualPitchDeg] = useState(0)

  const [report, setReport] = useState<ProgramReport>(() => {
    const rev = loadActiveRevision()
    return {
      state: 'idle',
      detail: 'Camera off.',
      revisionId: rev.revisionId,
      revisionSha: rev.sha256.slice(0, 12),
      presetName: rev.preset.name,
      assetClass: rev.assetClass,
      filterMode: rev.preset.filterMode,
      cameraMeta: null,
      virtualYawDeg: 0,
      virtualPitchDeg: 0,
    }
  })

  const refreshDevices = async () => {
    const found = await listVideoInputDevices()
    setDevices(found)
    const x4 = found.find((d) => d.hardwareKind === 'insta360-x4')
    if (x4 && !selectedDeviceId) {
      setSelectedDeviceId(x4.deviceId)
    }
  }

  useEffect(() => {
    void refreshDevices()
    const onDeviceChange = () => {
      void refreshDevices()
    }
    navigator.mediaDevices?.addEventListener?.('devicechange', onDeviceChange)
    return () => {
      navigator.mediaDevices?.removeEventListener?.('devicechange', onDeviceChange)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (!canvas.current || !video.current) return
    const session = new ProgramRuntime(canvas.current, video.current, (nextReport) => {
      setReport(nextReport)
      if (nextReport.state === 'camera-only' || nextReport.state === 'tracking') {
        void listVideoInputDevices().then(setDevices)
      }
    })
    runtime.current = session
    const stop = () => session.stop()
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        stop()
      } else if (event.key === 'ArrowLeft') {
        session.nudgeVirtualAim(-5, 0)
      } else if (event.key === 'ArrowRight') {
        session.nudgeVirtualAim(5, 0)
      } else if (event.key === 'ArrowUp') {
        session.nudgeVirtualAim(0, 4)
      } else if (event.key === 'ArrowDown') {
        session.nudgeVirtualAim(0, -4)
      } else if (event.key === '0') {
        session.setVirtualAim(0, 0)
      }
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
  const selectedDeviceObj = devices.find((d) => d.deviceId === selectedDeviceId)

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
              <dt>Asset Type / Name</dt>
              <dd>
                {report.assetClass === 'local-validated-glb' ? 'LOCAL GLB' : 'SCHEMATIC'} ·{' '}
                {report.presetName}
              </dd>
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

          <div className="hai-program-controls-grid">
            <label className="hai-program-field" htmlFor="select-program-camera">
              <span>Camera Input (Webcam / Insta360 X4 USB Webcam Mode)</span>
              <select
                id="select-program-camera"
                value={selectedDeviceId}
                onChange={(e) => setSelectedDeviceId(e.target.value)}
              >
                <option value="">System Default UVC Camera</option>
                {devices.map((dev) => (
                  <option key={dev.deviceId} value={dev.deviceId}>
                    {dev.label} [{dev.hardwareKind}]
                  </option>
                ))}
              </select>
            </label>

            <label className="hai-program-field" htmlFor="select-program-profile">
              <span>Acquisition &amp; Optical Profile</span>
              <select
                id="select-program-profile"
                value={selectedProfile}
                onChange={(e) => setSelectedProfile(e.target.value as CaptureProfileId)}
              >
                {(Object.keys(CAPTURE_PROFILES) as CaptureProfileId[]).map((id) => (
                  <option key={id} value={id}>
                    {CAPTURE_PROFILES[id].label}
                  </option>
                ))}
              </select>
            </label>

            {selectedProfile === 'insta360-x4-2x1' && (
              <div className="hai-program-ptz-row">
                <label className="hai-program-field" htmlFor="input-x4-yaw">
                  <span>Insta360 X4 Virtual-PTZ Pan (Yaw: {virtualYawDeg}°)</span>
                  <input
                    id="input-x4-yaw"
                    type="range"
                    min={-180}
                    max={180}
                    step={5}
                    value={virtualYawDeg}
                    onChange={(e) => {
                      const v = Number(e.target.value)
                      setVirtualYawDeg(v)
                      runtime.current?.setVirtualAim(v, virtualPitchDeg)
                    }}
                  />
                </label>
                <label className="hai-program-field" htmlFor="input-x4-pitch">
                  <span>Virtual-PTZ Tilt (Pitch: {virtualPitchDeg}°)</span>
                  <input
                    id="input-x4-pitch"
                    type="range"
                    min={-65}
                    max={65}
                    step={5}
                    value={virtualPitchDeg}
                    onChange={(e) => {
                      const v = Number(e.target.value)
                      setVirtualPitchDeg(v)
                      runtime.current?.setVirtualAim(virtualYawDeg, v)
                    }}
                  />
                </label>
              </div>
            )}
          </div>

          {selectedDeviceObj?.advisory && (
            <p className="hai-program-advisory" role="note">
              {selectedDeviceObj.advisory}
            </p>
          )}

          <p className="hai-program-consent">
            Grant camera access only with explicit performer consent. No webcam frames or face
            geometry are persisted by HAI. Once capture starts, this slate hides completely so OBS
            Browser Source receives an opaque zero-chrome composite.
          </p>

          <div className="hai-program-actions">
            <button
              id="btn-program-start-camera"
              className="hai-program-btn-primary"
              disabled={report.state === 'requesting'}
              onClick={() => {
                void runtime.current?.start({
                  deviceId: selectedDeviceId || undefined,
                  profile: selectedProfile,
                  virtualYawDeg,
                  virtualPitchDeg,
                })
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
            Press <kbd>Esc</kbd> to stop. In Insta360 X4 Panoramic 2:1 mode, use arrow keys (
            <kbd>←</kbd> <kbd>→</kbd> <kbd>↑</kbd> <kbd>↓</kbd> and <kbd>0</kbd>) to aim the 63°
            Virtual-PTZ view live without displaying UI overlays.
          </p>
        </section>
      )}
    </main>
  )
}
