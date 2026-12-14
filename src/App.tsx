import { useEffect, useMemo, useRef, useState } from 'react'
import type { ChangeEvent } from 'react'
import { Matrix4 } from 'three'
import {
  clearDraft,
  loadDraft,
  normalizePreset,
  PRESETS,
  saveDraft,
} from './domain/presets'
import type { FilterMode, HelmetPreset, PresetId } from './domain/presets'
import {
  activatePublishedRevision,
  canonicalPresetJson,
  loadActiveRevision,
  loadPublishedRevisions,
  publishPresetRevision,
  subscribeStudioBus,
  TELEMETRY_TTL_MS,
} from './domain/revisions'
import type {
  ProgramTelemetryPacket,
  PublishedRevision,
  RevisionAssetSource,
} from './domain/revisions'
import {
  DEFAULT_CHANNEL_PROFILES,
} from './contracts/animation'
import type { WorkstationInventory } from './contracts/gpu-capabilities'
import { evaluateBackgroundAiAdmission } from './contracts/gpu-capabilities'
import {
  inspectGlbMorphTargets,
  validateBakedMotionClipForBroadcast,
} from './features/assets/assetManifest'
import type { GlbMorphTargetReport } from './features/assets/assetManifest'
import { CAPTURE_PROFILES } from './features/camera/BrowserRgbProvider'
import type { CaptureProfileId } from './features/camera/BrowserRgbProvider'
import { equirectUvForRectilinearPixel } from './features/camera/equirectRectifier'
import { HelmetScene } from './features/helmet/HelmetScene'
import {
  EVIDENCE_LABELS,
  KNOWLEDGE_ENTRIES,
} from './features/knowledge/knowledgeCatalog'
import type { KnowledgeTrackId } from './features/knowledge/knowledgeCatalog'
import { retargetSomaBvhToHai } from './features/motion-studio/bvhSomaRetargeter'
import type { SomaRetargetReport } from './features/motion-studio/bvhSomaRetargeter'
import {
  generateEphemeralEd25519KeyPair,
  mintSignedEffectQr,
  verifySignedEffectQrBrowser,
} from './features/production/contractVerifier'
import type { ProducerRole } from './features/production/contractVerifier'
import {
  parseWorkstationInventoryJson,
  probeBrowserGpuAdapter,
} from './features/production/gpuProbe'
import {
  newOutput,
  observeEvent,
  observePoll,
  visiblePhase,
} from './features/production/obsOutputState'
import type { OutputView } from './features/production/obsOutputState'
import {
  DISCONNECTED_BRIDGE_STATUS,
  ProducerBridgeClient,
} from './features/production/ProducerBridgeClient'
import type { BridgeRemoteStatus } from './features/production/ProducerBridgeClient'
import {
  retargetKinectBody32,
  retargetMediaPipePose33,
} from './features/tracking/bodyRetargeter'
import {
  canonicalPoseMeters,
  containedViewport,
  VIRTUAL_FACE_FOV_DEG,
} from './features/tracking/canonicalPose'
import { PoseSmoother } from './features/tracking/poseFilter'
import type { GlbInspectionReport } from './features/vault/glbInspector'
import { listStoredGlbs, storeValidatedGlb } from './features/vault/localGlbStore'
import type { StoredGlbRecord } from './features/vault/localGlbStore'

type Tab = 'vault' | 'customize' | 'spatial' | 'production' | 'knowledge'
type CameraView = 'three-quarter' | 'front' | 'profile'

const initialPreset = PRESETS.verse

function buildSyntheticMediaPipeCmMatrix(
  yawDeg: number,
  pitchDeg: number,
  rollDeg: number,
  xCm: number,
  yCm: number,
  zCm: number,
) {
  const rad = (deg: number) => (deg * Math.PI) / 180
  const m = new Matrix4()
  const rotY = new Matrix4().makeRotationY(rad(yawDeg))
  const rotX = new Matrix4().makeRotationX(rad(pitchDeg))
  const rotZ = new Matrix4().makeRotationZ(rad(rollDeg))
  m.multiplyMatrices(rotY, rotX).multiply(rotZ)
  m.setPosition(xCm, yCm, zCm)
  return { rows: 4, columns: 4, data: m.toArray() }
}

export default function App() {
  const [preset, setPreset] = useState<HelmetPreset>(() => loadDraft() ?? initialPreset)
  const [activePresetId, setActivePresetId] = useState<PresetId>(() => {
    const draft = loadDraft()
    return draft && draft.id in PRESETS ? (draft.id as PresetId) : 'verse'
  })
  const [draftAssetSource, setDraftAssetSource] = useState<RevisionAssetSource>(
    () => loadActiveRevision().assetSource ?? { kind: 'procedural-schematic' },
  )
  const [tab, setTab] = useState<Tab>('vault')
  const [notice, setNotice] = useState('')
  const [cameraView, setCameraView] = useState<CameraView>('three-quarter')
  const [showCalibrationGuide, setShowCalibrationGuide] = useState(false)

  // Published Revision Vault & Local IndexedDB GLB Store state (ADR-003, MA-08, ADR-011)
  const [revisions, setRevisions] = useState<PublishedRevision[]>(() => loadPublishedRevisions())
  const [pinnedRevision, setPinnedRevision] = useState<PublishedRevision>(() => loadActiveRevision())
  const [storedGlbs, setStoredGlbs] = useState<StoredGlbRecord[]>([])
  const [glbReport, setGlbReport] = useState<GlbInspectionReport | null>(null)
  const [morphReport, setMorphReport] = useState<GlbMorphTargetReport | null>(null)
  const [bvhReport, setBvhReport] = useState<SomaRetargetReport | null>(null)
  const [bvhApproved, setBvhApproved] = useState(false)

  // NVIDIA & AMD Phase A Hardware Inventory & Phase E Channel Ownership (ADR-013)
  const [browserGpu] = useState(() => probeBrowserGpuAdapter())
  const [workstationInventory, setWorkstationInventory] = useState<WorkstationInventory | null>(null)
  const [showInventoryPaste, setShowInventoryPaste] = useState(false)
  const [inventoryPasteText, setInventoryPasteText] = useState('')
  const [channelProfileId, setChannelProfileId] = useState<string>('m1_verse_helmet')

  // Cross-tab observed /program telemetry (never fabricated; expires if stale > 3.5s)
  const [programTelemetry, setProgramTelemetry] = useState<ProgramTelemetryPacket | null>(null)
  const [clockNow, setClockNow] = useState(() => Date.now())

  // Spatial, Insta360 X4 & Kinect Lab interactive fixture controls (SC-01..09, ADR-008, ADR-011)
  const [simYaw, setSimYaw] = useState(14)
  const [simPitch, setSimPitch] = useState(-6)
  const [simRoll, setSimRoll] = useState(4)
  const [simDistanceCm, setSimDistanceCm] = useState(-58)
  const [simViewportPreset, setSimViewportPreset] = useState<'1080p-landscape' | '1080p-portrait'>('1080p-landscape')
  const [simX4Yaw, setSimX4Yaw] = useState(0)
  const [simX4Pitch, setSimX4Pitch] = useState(0)
  const smootherRef = useRef(new PoseSmoother())

  // Local OBS Readback & Ed25519 QR Contract Verifier state (isolated local state machine)
  const [simObsEpoch, setSimObsEpoch] = useState(1)
  const [simObsClock, setSimObsClock] = useState(1000)
  const [simStreamView, setSimStreamView] = useState<OutputView>(() => newOutput(1))
  const [simRecordView, setSimRecordView] = useState<OutputView>(() => newOutput(1))

  const [qrRole, setQrRole] = useState<ProducerRole>('producer')
  const [qrToken, setQrToken] = useState('')
  const [qrStatus, setQrStatus] = useState('No local test token minted yet.')
  const qrKeyPairRef = useRef<CryptoKeyPair | null>(null)
  const qrConsumedNoncesRef = useRef<Set<string>>(new Set())

  // Authenticated Loopback Producer Bridge state (in-memory token only; never stored in localStorage)
  const bridgeClientRef = useRef(new ProducerBridgeClient('http://127.0.0.1:8787'))
  const [bridgeToken, setBridgeToken] = useState('')
  const [bridgeSceneInput, setBridgeSceneInput] = useState('HAI Program Scene')
  const [bridgeStatus, setBridgeStatus] = useState<BridgeRemoteStatus>(DISCONNECTED_BRIDGE_STATUS)

  // Knowledge Shelf filter
  const [kbFilter, setKbFilter] = useState<KnowledgeTrackId>('all')

  const bodyRetargetFixture = useMemo(() => {
    const mp33 = Array.from({ length: 33 }, () => ({ x: 0, y: 0, z: 0, visibility: 0.92 }))
    mp33[11] = { x: -0.18, y: -0.46, z: -0.03, visibility: 0.96 }
    mp33[12] = { x: 0.18, y: -0.46, z: -0.03, visibility: 0.95 }
    mp33[23] = { x: -0.11, y: 0, z: 0, visibility: 0.98 }
    mp33[24] = { x: 0.11, y: 0, z: 0, visibility: 0.98 }
    const k32: Array<{
      positionMm: readonly [number, number, number]
      orientationWXYZ: readonly [number, number, number, number]
      confidenceLevel: 0 | 1 | 2 | 3
    }> = Array.from({ length: 32 }, () => ({
      positionMm: [0, 0, 1950],
      orientationWXYZ: [1, 0, 0, 0],
      confidenceLevel: 2,
    }))
    k32[0] = { positionMm: [40, 120, 1950], orientationWXYZ: [1, 0, 0, 0], confidenceLevel: 3 }
    return {
      mp: retargetMediaPipePose33(mp33, 100),
      kinect: retargetKinectBody32(k32, 100_000),
    }
  }, [])

  const normalizedDraft = useMemo(() => normalizePreset(preset), [preset])
  const isDraftMatchingPinned = useMemo(
    () =>
      canonicalPresetJson(normalizedDraft, draftAssetSource) ===
      canonicalPresetJson(
        pinnedRevision.preset,
        pinnedRevision.assetSource ?? { kind: 'procedural-schematic' },
      ),
    [normalizedDraft, draftAssetSource, pinnedRevision],
  )

  useEffect(() => {
    void listStoredGlbs().then(setStoredGlbs)
    const unsub = subscribeStudioBus((msg) => {
      if (msg.type === 'revision-activated') {
        setPinnedRevision(msg.revision)
        setRevisions(loadPublishedRevisions())
      } else if (msg.type === 'program-telemetry') {
        setProgramTelemetry(msg.telemetry)
        setClockNow(Date.now())
      }
    })
    const timer = window.setInterval(() => setClockNow(Date.now()), 1200)
    return () => {
      unsub()
      clearInterval(timer)
    }
  }, [])

  const liveProgram =
    programTelemetry && clockNow - programTelemetry.updatedAtMs <= TELEMETRY_TTL_MS
      ? programTelemetry
      : null

  const activeGpuAdapter = workstationInventory?.gpus[0] ?? browserGpu
  const activeChannelProfile =
    DEFAULT_CHANNEL_PROFILES[channelProfileId] ?? DEFAULT_CHANNEL_PROFILES.m1_verse_helmet

  const kimodoAdmission = useMemo(() => {
    const obsStreamActive =
      bridgeStatus.bridge === 'authenticated' &&
      bridgeStatus.streamPhase !== 'stopped' &&
      bridgeStatus.streamPhase !== 'unknown'
    const obsRecordActive =
      bridgeStatus.bridge === 'authenticated' &&
      bridgeStatus.recordPhase !== 'stopped' &&
      bridgeStatus.recordPhase !== 'unknown'
    return evaluateBackgroundAiAdmission({
      liveProgramActive: Boolean(liveProgram),
      obsStreamActive,
      obsRecordActive,
      requiredVramBytes: 3 * 1024 ** 3, // Kimodo-SOMA-RP-v1.2 with TEXT_ENCODER_DEVICE=cpu (<3 GiB)
      adapter: activeGpuAdapter,
      telemetry: null,
    })
  }, [liveProgram, bridgeStatus, activeGpuAdapter])

  const selectPreset = (id: PresetId) => {
    setActivePresetId(id)
    setPreset({ ...PRESETS[id] })
    setDraftAssetSource({ kind: 'procedural-schematic' })
    setNotice(`Loaded schematic "${PRESETS[id].name}" into Studio draft. Active /program revision unchanged.`)
  }

  const updateDraft = (values: Partial<HelmetPreset>) => {
    setPreset((prev) => ({ ...prev, ...values }))
    setNotice('Editing mutable Studio draft (isolated from /program until published).')
  }

  const handleSaveDraft = () => {
    setNotice(
      saveDraft(normalizedDraft)
        ? 'Draft saved locally in browser storage.'
        : 'Draft could not be saved: browser localStorage unavailable.',
    )
  }

  const handlePublishRevision = async () => {
    const result = await publishPresetRevision(normalizedDraft, new Date(), draftAssetSource)
    if (!result.ok) {
      setNotice('Revision publish rejected: draft failed preset schema validation.')
      return
    }
    saveDraft(normalizedDraft)
    setPinnedRevision(result.revision)
    setRevisions(loadPublishedRevisions())
    setNotice(
      `Published & pinned ${result.revision.assetClass} revision ${result.revision.revisionId} (SHA-256 ${result.revision.sha256.slice(0, 12)}...).`,
    )
  }

  const handleActivateExistingRevision = (revisionId: string) => {
    const activated = activatePublishedRevision(revisionId)
    if (activated) {
      setPinnedRevision(activated)
      setDraftAssetSource(activated.assetSource ?? { kind: 'procedural-schematic' })
      setPreset({ ...activated.preset })
      setNotice(`Pinned revision ${activated.revisionId} for /program output.`)
    }
  }

  const handleResetDraft = () => {
    clearDraft()
    setPreset({ ...PRESETS[activePresetId] })
    setDraftAssetSource({ kind: 'procedural-schematic' })
    setNotice('Local draft cleared and restored to schematic baseline.')
  }

  const handleGlbFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (!file) return
    const buffer = await file.arrayBuffer()
    const stored = await storeValidatedGlb(file.name, buffer)
    setGlbReport(stored.report)
    setMorphReport(inspectGlbMorphTargets(buffer))
    if (stored.ok && stored.record) {
      const updatedList = await listStoredGlbs()
      setStoredGlbs(updatedList)
      setDraftAssetSource({
        kind: 'local-glb',
        glbSha256: stored.record.sha256,
        fileName: stored.record.fileName,
        byteLength: stored.record.byteLength,
      })
      setNotice(
        `Validated & stored ${file.name} in offline IndexedDB vault (SHA-256 ${stored.record.sha256.slice(0, 12)}...). Attached to 3D draft preview.`,
      )
    } else {
      setNotice(
        `GLB validation failed for ${file.name}: ${stored.report.errors[0] ?? 'binary format error'}.`,
      )
    }
    event.target.value = ''
  }

  const handleBvhFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (!file) return
    try {
      const text = await file.text()
      const report = await retargetSomaBvhToHai({
        clipId: `bvh-${Date.now()}`,
        name: file.name,
        bvhText: text,
      })
      setBvhReport(report)
      setBvhApproved(false)
      setNotice(
        `Retargeted offline BVH "${file.name}" (${report.mappedHaiJoints.length} HAI semantic joints, ${report.clip.frameCount} frames @ ${report.clip.fps} fps). Review & approve before broadcast.`,
      )
    } catch (err) {
      setBvhReport(null)
      setNotice(`BVH parse/retarget error: ${err instanceof Error ? err.message : 'invalid BVH'}`)
    }
    event.target.value = ''
  }

  const applyInventoryJsonText = (text: string, originLabel: string): boolean => {
    const parsed = parseWorkstationInventoryJson(text)
    if (parsed.ok) {
      setWorkstationInventory(parsed.inventory)
      const primary = parsed.inventory.gpus[0]
      setNotice(
        `Loaded ${parsed.inventory.platform} hardware inventory (${originLabel}): ${primary.name} (${primary.recommendedObsEncoder.toUpperCase()}, ${
          primary.vramTotalBytes !== null
            ? `${(primary.vramTotalBytes / 1024 ** 3).toFixed(1)} GiB VRAM`
            : 'VRAM unprobed'
        }).`,
      )
      return true
    }
    setNotice(`Hardware inventory rejected: ${parsed.error}`)
    return false
  }

  const handleLoadLocalCacheInventory = async () => {
    try {
      const res = await fetch('/__hai/hardware-inventory.json', { cache: 'no-store' })
      if (!res.ok) {
        setNotice(
          'No local .cache/hardware-inventory.json found yet. Run `npm run inventory` first, or import/paste JSON.',
        )
        return
      }
      const text = await res.text()
      applyInventoryJsonText(text, '.cache/hardware-inventory.json')
    } catch {
      setNotice('Could not reach local inventory endpoint; use Import JSON File or Paste JSON instead.')
    }
  }

  const handleInventoryFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (!file) return
    const text = await file.text()
    applyInventoryJsonText(text, file.name)
    event.target.value = ''
  }

  const handleApplyPastedInventory = () => {
    if (applyInventoryJsonText(inventoryPasteText, 'pasted JSON')) {
      setShowInventoryPaste(false)
      setInventoryPasteText('')
    }
  }

  // Live canonicalPoseMeters + Insta360 X4 Virtual-PTZ UV evaluation
  const spatialFixture = useMemo(() => {
    const rawCm = buildSyntheticMediaPipeCmMatrix(simYaw, simPitch, simRoll, 3.5, -2.0, simDistanceCm)
    const canonicalM = canonicalPoseMeters(rawCm)
    smootherRef.current.reset()
    const smoothedM = canonicalM ? smootherRef.current.filter(canonicalM, 100) : null
    const outDims =
      simViewportPreset === '1080p-landscape'
        ? { outW: 1920, outH: 1080 }
        : { outW: 1080, outH: 1920 }
    const viewport = containedViewport(outDims.outW, outDims.outH, 1280, 720)
    const x4CenterUv = equirectUvForRectilinearPixel(
      639.5,
      359.5,
      1280,
      720,
      VIRTUAL_FACE_FOV_DEG,
      simX4Yaw,
      simX4Pitch,
    )
    return { canonicalM, smoothedM, viewport, outDims, x4CenterUv }
  }, [simYaw, simPitch, simRoll, simDistanceCm, simViewportPreset, simX4Yaw, simX4Pitch])

  const stepObsScenario = (
    action:
      | 'start-both'
      | 'poll-progress'
      | 'stream-reconnect'
      | 'record-pause'
      | 'stop-both'
      | 'reset',
  ) => {
    const nextClock = simObsClock + 900
    setSimObsClock(nextClock)
    if (action === 'reset') {
      const nextEpoch = simObsEpoch + 1
      setSimObsEpoch(nextEpoch)
      setSimStreamView(newOutput(nextEpoch))
      setSimRecordView(newOutput(nextEpoch))
      return
    }
    if (action === 'start-both') {
      setSimStreamView((s) => observeEvent(s, simObsEpoch, 'OBS_WEBSOCKET_OUTPUT_STARTED', nextClock))
      setSimRecordView((r) => observeEvent(r, simObsEpoch, 'OBS_WEBSOCKET_OUTPUT_STARTED', nextClock))
      return
    }
    if (action === 'poll-progress') {
      setSimStreamView((s) =>
        observePoll(
          s,
          'stream',
          simObsEpoch,
          s.eventRevision,
          {
            outputActive: true,
            outputBytes: (s.bytes ?? 0) + 420_000,
            outputDuration: (s.duration ?? 0) + 900,
            outputReconnecting: false,
          },
          nextClock,
        ),
      )
      setSimRecordView((r) =>
        observePoll(
          r,
          'record',
          simObsEpoch,
          r.eventRevision,
          {
            outputActive: true,
            outputBytes: (r.bytes ?? 0) + 980_000,
            outputDuration: (r.duration ?? 0) + 900,
            outputPaused: false,
          },
          nextClock,
        ),
      )
      return
    }
    if (action === 'stream-reconnect') {
      setSimStreamView((s) =>
        observeEvent(s, simObsEpoch, 'OBS_WEBSOCKET_OUTPUT_RECONNECTING', nextClock),
      )
      setSimRecordView((r) =>
        observePoll(
          r,
          'record',
          simObsEpoch,
          r.eventRevision,
          {
            outputActive: true,
            outputBytes: (r.bytes ?? 500_000) + 910_000,
            outputDuration: (r.duration ?? 900) + 900,
            outputPaused: false,
          },
          nextClock,
        ),
      )
      return
    }
    if (action === 'record-pause') {
      setSimRecordView((r) =>
        observePoll(
          r,
          'record',
          simObsEpoch,
          r.eventRevision,
          {
            outputActive: true,
            outputBytes: r.bytes ?? 1_200_000,
            outputDuration: r.duration ?? 1800,
            outputPaused: true,
          },
          nextClock,
        ),
      )
      return
    }
    if (action === 'stop-both') {
      setSimStreamView((s) => observeEvent(s, simObsEpoch, 'OBS_WEBSOCKET_OUTPUT_STOPPED', nextClock))
      setSimRecordView((r) => observeEvent(r, simObsEpoch, 'OBS_WEBSOCKET_OUTPUT_STOPPED', nextClock))
    }
  }

  const handleMintQr = async () => {
    qrKeyPairRef.current ??= await generateEphemeralEd25519KeyPair()
    const nonceBytes = crypto.getRandomValues(new Uint8Array(12))
    const jti =
      'jti_' + Array.from(nonceBytes, (b) => b.toString(16).padStart(2, '0')).join('')
    const token = await mintSignedEffectQr(qrKeyPairRef.current.privateKey, 'local-ed25519-k1', {
      rev: pinnedRevision.revisionId,
      sha256: pinnedRevision.sha256,
      aud: 'hai-studio-local',
      iat: 1000,
      nbf: 1000,
      exp: 1180,
      jti,
    })
    setQrToken(token)
    setQrStatus(`Minted signed Ed25519 token for ${pinnedRevision.revisionId} (jti=${jti}).`)
  }

  const handleVerifyQr = async (tamper = false) => {
    if (!qrToken || !qrKeyPairRef.current) {
      setQrStatus('Mint a signed token first.')
      return
    }
    const candidate = tamper ? qrToken.slice(0, -4) + 'AAAA' : qrToken
    const approvedMap = new Map(revisions.map((r) => [r.revisionId, r.sha256]))
    const outcome = await verifySignedEffectQrBrowser(candidate, {
      role: qrRole,
      audience: 'hai-studio-local',
      keys: new Map([['local-ed25519-k1', qrKeyPairRef.current.publicKey]]),
      approvedRevisions: approvedMap,
      consumedNonces: qrConsumedNoncesRef.current,
      nowSeconds: 1060,
    })
    setQrStatus(
      outcome.ok
        ? `ACCEPTED: Verified ${outcome.revisionId} & consumed single-use nonce ${outcome.jti}.`
        : `REJECTED: ${outcome.reason}`,
    )
  }

  const filteredKnowledge = useMemo(
    () =>
      kbFilter === 'all'
        ? KNOWLEDGE_ENTRIES
        : KNOWLEDGE_ENTRIES.filter((entry) => entry.track === kbFilter),
    [kbFilter],
  )

  return (
    <div className="app-shell">
      <aside className="sidebar" aria-label="Main studio navigation">
        <div className="brand">
          <div className="brand-mark" aria-hidden="true">
            H
          </div>
          <div>
            <strong>HAI</strong>
            <small>AR STUDIO</small>
          </div>
        </div>

        <div className="nav-section">
          <div className="nav-label">PRODUCTION DECK</div>
          <nav>
            <button
              id="nav-tab-vault"
              className={tab === 'vault' ? 'nav-button active' : 'nav-button'}
              onClick={() => setTab('vault')}
            >
              <span className="nav-icon" aria-hidden="true">◇</span>
              <span className="nav-text">Asset Vault</span>
              <span className="nav-badge">{Object.keys(PRESETS).length + storedGlbs.length}</span>
            </button>
            <button
              id="nav-tab-customize"
              className={tab === 'customize' ? 'nav-button active' : 'nav-button'}
              onClick={() => setTab('customize')}
            >
              <span className="nav-icon" aria-hidden="true">◎</span>
              <span className="nav-text">Helmet &amp; Fit</span>
            </button>
            <button
              id="nav-tab-spatial"
              className={tab === 'spatial' ? 'nav-button active' : 'nav-button'}
              onClick={() => setTab('spatial')}
            >
              <span className="nav-icon" aria-hidden="true">⊹</span>
              <span className="nav-text">Spatial &amp; Cameras</span>
            </button>
            <button
              id="nav-tab-production"
              className={tab === 'production' ? 'nav-button active' : 'nav-button'}
              onClick={() => setTab('production')}
            >
              <span className="nav-icon" aria-hidden="true">▣</span>
              <span className="nav-text">Production &amp; QR</span>
            </button>
            <button
              id="nav-tab-knowledge"
              className={tab === 'knowledge' ? 'nav-button active' : 'nav-button'}
              onClick={() => setTab('knowledge')}
            >
              <span className="nav-icon" aria-hidden="true">≡</span>
              <span className="nav-text">Knowledge Shelf</span>
              <span className="nav-badge">{KNOWLEDGE_ENTRIES.length}</span>
            </button>
          </nav>
        </div>

        <div className="sidebar-callout">
          <span className="sidebar-callout-title">PINNED /PROGRAM REVISION</span>
          <strong className="sidebar-callout-rev" title={pinnedRevision.revisionId}>
            {pinnedRevision.revisionId}
          </strong>
          <a id="sidebar-open-program" className="sidebar-callout-link" href="/program">
            Open /program Preflight ↗
          </a>
        </div>

        <div className="sidebar-bottom">
          <span className={liveProgram ? 'status-dot live' : 'status-dot'} />
          {liveProgram
            ? `/program active (${liveProgram.state})`
            : 'Offline Studio Workspace'}
          <small>
            Azure Kinect DK + Insta360 X4 architecture ready • Windows 11 hardware gate pending
          </small>
        </div>
      </aside>

      <main className="main">
        <header className="topbar">
          <div>
            <span className="eyebrow">HOMELANDAI / AZURE KINECT DK &amp; INSTA360 X4 PIPELINE</span>
            <h1>AR Production &amp; Calibration Studio</h1>
          </div>
          <div className="topbar-chips">
            <span className={isDraftMatchingPinned ? 'chip chip-synced' : 'chip chip-draft'}>
              {isDraftMatchingPinned
                ? `PINNED REV: ${pinnedRevision.revisionId}`
                : 'UNPUBLISHED STUDIO DRAFT'}
            </span>
            <span className="chip">LOCAL PREVIEW · NO EXTERNAL CDN</span>
          </div>
        </header>

        <div className="workspace">
          {/* Center 3D Schematic / Verified GLB & Spatial Fit Stage */}
          <section className="stage-panel carbon-surface" aria-label="3D helmet viewport">
            <div className="stage-meta">
              <span>
                VIEWPORT <b>/ 01</b> · THREE.JS 0.182
              </span>
              <div className="stage-toolbar" role="toolbar" aria-label="Viewport camera and calibration guides">
                <button
                  id="btn-cam-three-quarter"
                  className={cameraView === 'three-quarter' ? 'tool-pill active' : 'tool-pill'}
                  onClick={() => setCameraView('three-quarter')}
                >
                  3/4 STAGE
                </button>
                <button
                  id="btn-cam-front"
                  className={cameraView === 'front' ? 'tool-pill active' : 'tool-pill'}
                  onClick={() => setCameraView('front')}
                >
                  FRONT FIT
                </button>
                <button
                  id="btn-cam-profile"
                  className={cameraView === 'profile' ? 'tool-pill active' : 'tool-pill'}
                  onClick={() => setCameraView('profile')}
                >
                  PROFILE
                </button>
                <button
                  id="btn-toggle-head-guide"
                  className={showCalibrationGuide ? 'tool-pill active' : 'tool-pill'}
                  onClick={() => setShowCalibrationGuide((v) => !v)}
                >
                  {showCalibrationGuide ? 'HEAD GUIDE: ON' : 'HEAD GUIDE: OFF'}
                </button>
              </div>
              <span className="stage-pill">
                {draftAssetSource.kind === 'local-glb'
                  ? 'LOCAL VALIDATED GLB'
                  : 'PROCEDURAL SCHEMATIC'}
              </span>
            </div>

            <div className="viewport">
              <HelmetScene
                preset={normalizedDraft}
                assetSource={draftAssetSource}
                cameraView={cameraView}
                showCalibrationGuide={showCalibrationGuide}
              />
              <div className="viewport-hud" aria-hidden="true">
                <div className="hud-row">
                  <span className="hud-tag">
                    {draftAssetSource.kind === 'local-glb'
                      ? `GLB: ${draftAssetSource.fileName} (${draftAssetSource.glbSha256.slice(0, 8)})`
                      : `CUE: ${normalizedDraft.visorText || 'BARS LOADED'}`}{' '}
                    · FIT {normalizedDraft.fitScale.toFixed(2)}x
                  </span>
                  <span className="hud-tag">
                    OCCLUDER: {normalizedDraft.occluderEnabled ? 'DEPTH-ONLY' : 'OFF'} · FILTER:{' '}
                    {normalizedDraft.filterMode.toUpperCase()}
                  </span>
                </div>
                <div className="hud-row">
                  <span className="hud-tag">
                    TRIM Y {(normalizedDraft.offsetY * 1000).toFixed(0)}mm · Z{' '}
                    {(normalizedDraft.offsetZ * 1000).toFixed(0)}mm · PITCH {normalizedDraft.pitchDeg}°
                  </span>
                  <span className="hud-tag">VIRTUAL CAM 63° VFOV · NOT FACE TRACKED IN STUDIO</span>
                </div>
              </div>
            </div>

            <div className="stage-bottom">
              <div>
                <strong>
                  {draftAssetSource.kind === 'local-glb'
                    ? `${normalizedDraft.name} (${draftAssetSource.fileName})`
                    : normalizedDraft.name}
                </strong>
                <p>
                  Drag to orbit • Scroll to zoom • Single camera owner runs on <code>/program</code> (Webcam /
                  Insta360 X4 UVC)
                </p>
              </div>
              <div className="stage-telemetry">
                <span className="coordinate">RH · +X RIGHT · +Y UP · -Z FWD · METERS</span>
              </div>
            </div>
          </section>

          {/* Right Multi-Module Inspector */}
          <section className="inspector carbon-surface" aria-label="Studio inspector panel">
            {tab === 'vault' && (
              <>
                <div className="panel-heading">
                  <span className="eyebrow">ASSET VAULT · ADR-003, ADR-006 &amp; ADR-011</span>
                  <h2>Schematics &amp; Local GLB Vault</h2>
                  <p>
                    Select a procedural schematic or import an owner-authored meter-scale <code>.glb</code>{' '}
                    into the offline IndexedDB vault for live 3D attachment and <code>/program</code> pinning.
                  </p>
                </div>

                <div className="glb-box">
                  <div className="glb-box-header">
                    <span>Import &amp; validate glTF 2.0 (.glb) into offline vault</span>
                    <label className="file-btn" htmlFor="input-glb-inspector">
                      Import .glb
                      <input
                        id="input-glb-inspector"
                        type="file"
                        accept=".glb,model/gltf-binary"
                        onChange={(e) => {
                          void handleGlbFile(e)
                        }}
                      />
                    </label>
                  </div>
                  {storedGlbs.length > 0 && (
                    <div className="revision-list">
                      {storedGlbs.map((g) => {
                        const attached =
                          draftAssetSource.kind === 'local-glb' &&
                          draftAssetSource.glbSha256 === g.sha256
                        return (
                          <div
                            key={g.sha256}
                            className={attached ? 'revision-row active' : 'revision-row'}
                          >
                            <div className="revision-meta">
                              <strong>
                                {g.fileName} {attached ? '· IN STAGE' : ''}
                              </strong>
                              <small>
                                {g.report.estimatedTriangles.toLocaleString()} tris · SHA{' '}
                                {g.sha256.slice(0, 12)}
                              </small>
                            </div>
                            <button
                              className="small-btn"
                              onClick={() => {
                                if (attached) {
                                  setDraftAssetSource({ kind: 'procedural-schematic' })
                                  setNotice('Reverted Studio stage to procedural schematic.')
                                } else {
                                  setDraftAssetSource({
                                    kind: 'local-glb',
                                    glbSha256: g.sha256,
                                    fileName: g.fileName,
                                    byteLength: g.byteLength,
                                  })
                                  setGlbReport(g.report)
                                  setNotice(`Attached verified local GLB ${g.fileName} to Studio stage.`)
                                }
                              }}
                            >
                              {attached ? 'Use Schematic' : 'Attach GLB'}
                            </button>
                          </div>
                        )
                      })}
                    </div>
                  )}
                  {glbReport && (
                    <div className="glb-report">
                      <div className="kv-grid">
                        <div className="kv-cell">
                          <span>Binary Status</span>
                          <strong>
                            {glbReport.validBinary ? 'VALID GLB 2.0' : 'INVALID'} · {glbReport.fileName}
                          </strong>
                        </div>
                        <div className="kv-cell">
                          <span>SHA-256 Digest</span>
                          <strong title={glbReport.sha256}>{glbReport.sha256.slice(0, 16)}...</strong>
                        </div>
                        <div className="kv-cell">
                          <span>Triangles / Materials</span>
                          <strong>
                            {glbReport.estimatedTriangles.toLocaleString()} tris · {glbReport.materialCount} mats
                          </strong>
                        </div>
                        <div className="kv-cell">
                          <span>Bounds (glTF Meters)</span>
                          <strong>
                            {glbReport.boundsMeters
                              ? `${glbReport.boundsMeters.width}×${glbReport.boundsMeters.height}×${glbReport.boundsMeters.depth}m`
                              : 'No accessor min/max'}
                          </strong>
                        </div>
                        {morphReport && (
                          <div className="kv-cell">
                            <span>Audio2Face-3D ARKit-52</span>
                            <strong>
                              {morphReport.audio2FaceReady
                                ? `READY (${morphReport.arkit52Matched.length}/52)`
                                : `RIGID / ${morphReport.arkit52Matched.length}/52`}
                            </strong>
                          </div>
                        )}
                      </div>
                      {glbReport.errors.length > 0 && (
                        <ul className="err-list">
                          {glbReport.errors.map((err) => (
                            <li key={err}>{err}</li>
                          ))}
                        </ul>
                      )}
                      {glbReport.warnings.length > 0 && (
                        <ul className="warn-list">
                          {glbReport.warnings.map((warn) => (
                            <li key={warn}>{warn}</li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )}
                </div>

                <div className="glb-box">
                  <div className="glb-box-header">
                    <span>Offline Motion Inspector (.bvh · Kimodo somaskel77 → HAI Rig)</span>
                    <label className="file-btn" htmlFor="input-bvh-inspector">
                      Import .bvh
                      <input
                        id="input-bvh-inspector"
                        type="file"
                        accept=".bvh,text/plain"
                        onChange={(e) => {
                          void handleBvhFile(e)
                        }}
                      />
                    </label>
                  </div>
                  {bvhReport && (
                    <div className="glb-report">
                      <div className="kv-grid">
                        <div className="kv-cell">
                          <span>Clip / Cadence</span>
                          <strong>
                            {bvhReport.clip.name} · {bvhReport.clip.frameCount}f @ {bvhReport.clip.fps} fps
                          </strong>
                        </div>
                        <div className="kv-cell">
                          <span>SOMA → HAI Semantic</span>
                          <strong>
                            {bvhReport.mappedHaiJoints.length} HAI joints (from {bvhReport.totalSourceJoints})
                          </strong>
                        </div>
                        <div className="kv-cell">
                          <span>SHA-256 Digest</span>
                          <strong title={bvhReport.clip.sha256}>{bvhReport.clip.sha256.slice(0, 16)}...</strong>
                        </div>
                        <div className="kv-cell">
                          <span>Broadcast Gate</span>
                          <strong>
                            {
                              validateBakedMotionClipForBroadcast({
                                ...bvhReport.clip,
                                approvedForBroadcast: bvhApproved,
                              }).eligible
                                ? 'APPROVED FOR VAULT'
                                : 'OFFLINE DRAFT (BLOCKED)'
                            }
                          </strong>
                        </div>
                      </div>
                      <div className="action-row">
                        <button
                          className="small-btn"
                          onClick={() => setBvhApproved((prev) => !prev)}
                        >
                          {bvhApproved ? 'Revoke Broadcast Approval' : 'Approve Baked Clip for Broadcast'}
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                <div className="sub-heading">PROCEDURAL SCHEMATIC PRESETS (PROTOTYPES)</div>
                <div className="preset-list">
                  {(Object.keys(PRESETS) as PresetId[]).map((id) => {
                    const item = PRESETS[id]
                    const isSelected =
                      activePresetId === id && draftAssetSource.kind === 'procedural-schematic'
                    return (
                      <button
                        id={`preset-card-${id}`}
                        key={id}
                        className={isSelected ? 'preset-card selected' : 'preset-card'}
                        onClick={() => selectPreset(id)}
                      >
                        <span className="preset-swatch-group" aria-hidden="true">
                          <span className="preset-swatch-main" style={{ background: item.shell }} />
                          <span className="preset-swatch-sub" style={{ background: item.visor }} />
                          <span className="preset-swatch-sub" style={{ background: item.accent }} />
                        </span>
                        <span className="preset-card-body">
                          <span className="preset-card-title">
                            <strong>{item.name}</strong>
                            <span className="preset-cue-tag">{item.visorText}</span>
                          </span>
                          <small>{item.description}</small>
                        </span>
                      </button>
                    )
                  })}
                </div>

                <div className="sub-heading">PUBLISHED IMMUTABLE REVISIONS (/PROGRAM)</div>
                <div className="revision-list">
                  {revisions.slice(0, 5).map((rev) => {
                    const isPinned = rev.revisionId === pinnedRevision.revisionId
                    return (
                      <div
                        key={rev.revisionId}
                        className={isPinned ? 'revision-row active' : 'revision-row'}
                      >
                        <div className="revision-meta">
                          <strong>
                            {rev.revisionId} {isPinned ? '· PINNED' : ''}
                          </strong>
                          <small>
                            {rev.assetClass === 'local-validated-glb' ? 'LOCAL GLB' : 'SCHEMATIC'} ·{' '}
                            {rev.preset.name} · SHA {rev.sha256.slice(0, 10)}
                          </small>
                        </div>
                        {!isPinned && (
                          <button
                            className="small-btn"
                            onClick={() => handleActivateExistingRevision(rev.revisionId)}
                          >
                            Pin Active
                          </button>
                        )}
                      </div>
                    )
                  })}
                </div>
              </>
            )}

            {tab === 'customize' && (
              <>
                <div className="panel-heading">
                  <span className="eyebrow">DESIGN &amp; ATTACHMENT PROFILE</span>
                  <h2>Helmet &amp; Spatial Fit Controls</h2>
                  <p>
                    Edit materials, offline lyric visor text, depth occlusion, and metric head attachment trim.
                    Publish an immutable revision to push changes (schematic or local GLB) to{' '}
                    <code>/program</code>.
                  </p>
                </div>

                <div className="control-grid">
                  <label className="text-control" htmlFor="input-visor-text">
                    <span>Lyric Visor HUD Cue (offline CanvasTexture, max 24 chars)</span>
                    <input
                      id="input-visor-text"
                      type="text"
                      maxLength={24}
                      value={normalizedDraft.visorText}
                      onChange={(e) =>
                        updateDraft({
                          visorText: e.target.value.replace(/[^A-Za-z0-9 _./:+-]/g, '').toUpperCase(),
                        })
                      }
                    />
                  </label>

                  <div className="color-row">
                    {(
                      [
                        ['shell', 'Carbon Shell'],
                        ['visor', 'Optical Visor'],
                        ['accent', 'HUD Accent'],
                      ] as const
                    ).map(([field, label]) => (
                      <label className="color-control" key={field} htmlFor={`input-color-${field}`}>
                        <span>{label}</span>
                        <span className="color-input-wrap">
                          <input
                            id={`input-color-${field}`}
                            type="color"
                            value={normalizedDraft[field]}
                            onChange={(e) => updateDraft({ [field]: e.target.value })}
                          />
                          <span className="color-hex">{normalizedDraft[field].toUpperCase()}</span>
                        </span>
                      </label>
                    ))}
                  </div>

                  <label className="range-control" htmlFor="input-glow-range">
                    <span>
                      Visor &amp; Rim Emission <b>{Math.round(normalizedDraft.glow * 100)}%</b>
                    </span>
                    <input
                      id="input-glow-range"
                      type="range"
                      min={0}
                      max={1}
                      step={0.01}
                      value={normalizedDraft.glow}
                      onChange={(e) => updateDraft({ glow: Number(e.target.value) })}
                    />
                  </label>

                  <div className="sub-heading">CANONICAL METRIC FIT &amp; TRACKING FILTER (SC-07 / G6)</div>

                  <div className="segmented" role="group" aria-label="Pose filter mode">
                    {(['one-euro', 'raw'] as FilterMode[]).map((mode) => (
                      <button
                        key={mode}
                        id={`btn-filter-${mode}`}
                        type="button"
                        className={normalizedDraft.filterMode === mode ? 'active' : ''}
                        onClick={() => updateDraft({ filterMode: mode })}
                      >
                        {mode === 'one-euro' ? '1-Euro + Adaptive SLERP' : 'Raw 4x4 Matrix'}
                      </button>
                    ))}
                  </div>

                  <label className="range-control" htmlFor="input-fit-scale">
                    <span>
                      Attachment Fit Scale <b>{normalizedDraft.fitScale.toFixed(2)}×</b>
                    </span>
                    <input
                      id="input-fit-scale"
                      type="range"
                      min={0.75}
                      max={1.45}
                      step={0.01}
                      value={normalizedDraft.fitScale}
                      onChange={(e) => updateDraft({ fitScale: Number(e.target.value) })}
                    />
                  </label>

                  <label className="range-control" htmlFor="input-offset-y">
                    <span>
                      Vertical Offset (+Y Up) <b>{(normalizedDraft.offsetY * 1000).toFixed(0)} mm</b>
                    </span>
                    <input
                      id="input-offset-y"
                      type="range"
                      min={-0.08}
                      max={0.08}
                      step={0.002}
                      value={normalizedDraft.offsetY}
                      onChange={(e) => updateDraft({ offsetY: Number(e.target.value) })}
                    />
                  </label>

                  <label className="range-control" htmlFor="input-offset-z">
                    <span>
                      Forward Offset (+Z Face) <b>{(normalizedDraft.offsetZ * 1000).toFixed(0)} mm</b>
                    </span>
                    <input
                      id="input-offset-z"
                      type="range"
                      min={-0.08}
                      max={0.08}
                      step={0.002}
                      value={normalizedDraft.offsetZ}
                      onChange={(e) => updateDraft({ offsetZ: Number(e.target.value) })}
                    />
                  </label>

                  <label className="range-control" htmlFor="input-pitch-deg">
                    <span>
                      Pitch Trim <b>{normalizedDraft.pitchDeg}°</b>
                    </span>
                    <input
                      id="input-pitch-deg"
                      type="range"
                      min={-25}
                      max={25}
                      step={1}
                      value={normalizedDraft.pitchDeg}
                      onChange={(e) => updateDraft({ pitchDeg: Number(e.target.value) })}
                    />
                  </label>

                  <div className="toggle-grid">
                    <label className="toggle-control" htmlFor="input-toggle-occluder">
                      <input
                        id="input-toggle-occluder"
                        type="checkbox"
                        checked={normalizedDraft.occluderEnabled}
                        onChange={(e) => updateDraft({ occluderEnabled: e.target.checked })}
                      />
                      <span>Depth-only canonical head ellipsoid occluder</span>
                    </label>
                    <label className="toggle-control" htmlFor="input-toggle-animated">
                      <input
                        id="input-toggle-animated"
                        type="checkbox"
                        checked={normalizedDraft.animated}
                        onChange={(e) => updateDraft({ animated: e.target.checked })}
                      />
                      <span>Studio preview idle motion (never applied to tracked /program)</span>
                    </label>
                  </div>

                  <div className="action-row">
                    <button
                      id="btn-publish-revision"
                      className="primary"
                      onClick={() => {
                        void handlePublishRevision()
                      }}
                    >
                      Publish &amp; Pin Revision
                    </button>
                    <button id="btn-save-draft" className="secondary" onClick={handleSaveDraft}>
                      Save Draft Only
                    </button>
                    <button id="btn-reset-draft" className="secondary" onClick={handleResetDraft}>
                      Reset
                    </button>
                  </div>
                </div>
              </>
            )}

            {tab === 'spatial' && (
              <>
                <div className="panel-heading">
                  <span className="eyebrow">CAMERA &amp; SPATIAL LAB · AZURE KINECT DK &amp; INSTA360 X4</span>
                  <h2>4×4 Matrix &amp; Camera Optics Lab</h2>
                  <p>
                    Tests <code>canonicalPoseMeters</code> ({VIRTUAL_FACE_FOV_DEG}° VFOV),{' '}
                    <code>EquirectVirtualPtz</code> for Insta360 X4 Panoramic 2:1 UVC, and Azure Kinect DK
                    optical basis rules.
                  </p>
                </div>

                <div className="readiness">
                  {(Object.keys(CAPTURE_PROFILES) as CaptureProfileId[]).map((pid) => (
                    <div className="readiness-row" key={pid}>
                      <div>
                        <strong>{CAPTURE_PROFILES[pid].label}</strong>
                        <small>{CAPTURE_PROFILES[pid].note}</small>
                      </div>
                      <span className="badge-state badge-ready">UVC PROFILE</span>
                    </div>
                  ))}
                  <div className="readiness-row">
                    <div>
                      <strong>Azure Kinect DK Native RGB-D (K4A 1.4.2)</strong>
                      <small>
                        720p BGRA32 + 640×576 NFOV_UNBINNED 30fps · diag(0.001,-0.001,-0.001) m
                      </small>
                    </div>
                    <span className="badge-state badge-pending">NATIVE C++ PROBE</span>
                  </div>
                </div>

                <div className="sub-heading">INSTA360 X4 2880×1440 (2:1) → 63° VIRTUAL-PTZ AIM</div>
                <div className="control-grid">
                  <label className="range-control" htmlFor="sim-x4-yaw">
                    <span>
                      X4 Virtual Pan (Yaw) <b>{simX4Yaw}°</b>
                    </span>
                    <input
                      id="sim-x4-yaw"
                      type="range"
                      min={-180}
                      max={180}
                      step={5}
                      value={simX4Yaw}
                      onChange={(e) => setSimX4Yaw(Number(e.target.value))}
                    />
                  </label>
                  <label className="range-control" htmlFor="sim-x4-pitch">
                    <span>
                      X4 Virtual Tilt (Pitch) <b>{simX4Pitch}°</b>
                    </span>
                    <input
                      id="sim-x4-pitch"
                      type="range"
                      min={-65}
                      max={65}
                      step={5}
                      value={simX4Pitch}
                      onChange={(e) => setSimX4Pitch(Number(e.target.value))}
                    />
                  </label>
                </div>
                <div className="kv-grid">
                  <div className="kv-cell">
                    <span>2:1 Equirect Center UV</span>
                    <strong>
                      u={spatialFixture.x4CenterUv.u.toFixed(3)}, v={spatialFixture.x4CenterUv.v.toFixed(3)}
                    </strong>
                  </div>
                  <div className="kv-cell">
                    <span>Rectified Output Plate</span>
                    <strong>1280×720 · 63° Pinhole</strong>
                  </div>
                </div>

                <div className="sub-heading">MEDIAPIPE 0.10.21 SE(3) POSE MATRIX IN METERS</div>
                <div className="control-grid">
                  <label className="range-control" htmlFor="sim-yaw">
                    <span>
                      Head Yaw (+Y) / Pitch (+X) / Roll (+Z){' '}
                      <b>
                        {simYaw}° / {simPitch}° / {simRoll}°
                      </b>
                    </span>
                    <input
                      id="sim-yaw"
                      type="range"
                      min={-65}
                      max={65}
                      step={1}
                      value={simYaw}
                      onChange={(e) => setSimYaw(Number(e.target.value))}
                    />
                  </label>
                  <div className="kv-grid">
                    <label className="range-control" htmlFor="sim-pitch">
                      <span>
                        Pitch <b>{simPitch}°</b>
                      </span>
                      <input
                        id="sim-pitch"
                        type="range"
                        min={-45}
                        max={45}
                        step={1}
                        value={simPitch}
                        onChange={(e) => setSimPitch(Number(e.target.value))}
                      />
                    </label>
                    <label className="range-control" htmlFor="sim-roll">
                      <span>
                        Roll <b>{simRoll}°</b>
                      </span>
                      <input
                        id="sim-roll"
                        type="range"
                        min={-45}
                        max={45}
                        step={1}
                        value={simRoll}
                        onChange={(e) => setSimRoll(Number(e.target.value))}
                      />
                    </label>
                  </div>
                  <label className="range-control" htmlFor="sim-dist-cm">
                    <span>
                      Virtual Camera Depth <b>{simDistanceCm} cm</b>
                    </span>
                    <input
                      id="sim-dist-cm"
                      type="range"
                      min={-160}
                      max={-20}
                      step={1}
                      value={simDistanceCm}
                      onChange={(e) => setSimDistanceCm(Number(e.target.value))}
                    />
                  </label>
                </div>

                {spatialFixture.canonicalM ? (
                  <div className="matrix-grid" aria-label="4x4 column-major pose matrix in meters">
                    {[0, 1, 2, 3].map((row) =>
                      [0, 1, 2, 3].map((col) => {
                        const idx = col * 4 + row
                        const val = spatialFixture.canonicalM![idx]
                        return (
                          <div
                            key={`${row}-${col}`}
                            className={col === 3 && row < 3 ? 'matrix-cell translation' : 'matrix-cell'}
                            title={`Element [${idx}] (row ${row}, col ${col})`}
                          >
                            {val.toFixed(3)}
                          </div>
                        )
                      }),
                    )}
                  </div>
                ) : (
                  <div className="hint">Matrix rejected by rigid SE(3) / near-far frustum guard.</div>
                )}

                <div className="sub-heading">ASPECT-PRESERVING PLATE VIEWPORT (SC-03)</div>
                <div className="segmented">
                  <button
                    type="button"
                    className={simViewportPreset === '1080p-landscape' ? 'active' : ''}
                    onClick={() => setSimViewportPreset('1080p-landscape')}
                  >
                    1920×1080 Landscape
                  </button>
                  <button
                    type="button"
                    className={simViewportPreset === '1080p-portrait' ? 'active' : ''}
                    onClick={() => setSimViewportPreset('1080p-portrait')}
                  >
                    1080×1920 Vertical
                  </button>
                </div>
                <div className="kv-grid">
                  <div className="kv-cell">
                    <span>1280×720 Input Scissor</span>
                    <strong>
                      x={spatialFixture.viewport.x}, y={spatialFixture.viewport.y}
                    </strong>
                  </div>
                  <div className="kv-cell">
                    <span>Contained Composite</span>
                    <strong>
                      {spatialFixture.viewport.width}×{spatialFixture.viewport.height} px
                    </strong>
                  </div>
                </div>

                <div className="sub-heading">33-MEDIAPIPE VS 32-KINECT SEMANTIC BODY RETARGETER (R-D2)</div>
                <div className="kv-grid">
                  <div className="kv-cell">
                    <span>MediaPipe Pose (33 → Hip-Centered)</span>
                    <strong>
                      {bodyRetargetFixture.mp?.coordinateSpace} ({Object.keys(bodyRetargetFixture.mp?.joints ?? {}).length} joints)
                    </strong>
                  </div>
                  <div className="kv-cell">
                    <span>Azure Kinect BT (32 → Depth Cam)</span>
                    <strong>
                      {bodyRetargetFixture.kinect?.coordinateSpace} (pelvis Z={bodyRetargetFixture.kinect?.joints.pelvis?.positionMeters[2].toFixed(2)}m)
                    </strong>
                  </div>
                </div>

                <div className="action-row">
                  <a id="btn-launch-program-spatial" className="primary" href="/program">
                    Open /program Camera Preflight ↗
                  </a>
                  <button
                    className="secondary"
                    onClick={() => setShowCalibrationGuide((v) => !v)}
                  >
                    {showCalibrationGuide ? 'Hide 3D Head Guide' : 'Show 3D Head Guide'}
                  </button>
                </div>
              </>
            )}

            {tab === 'production' && (
              <>
                <div className="panel-heading">
                  <span className="eyebrow">CONTROL ROOM · ADR-004, ADR-009, ADR-011 &amp; ADR-012</span>
                  <h2>OBS Bridge &amp; Contract Diagnostics</h2>
                  <p>
                    Connects to the loopback authenticated Producer Bridge (<code>npm run bridge</code> on{' '}
                    <code>127.0.0.1:8787</code>) with server-only OBS v5 credentials and durable QR nonces.
                  </p>
                </div>

                <div className="readiness">
                  <div className="readiness-row">
                    <div>
                      <strong>3D Schematic &amp; Offline GLB Renderer</strong>
                      <small>Three.js 0.182 + GLTFLoader SHA-256 vault + RenderBoundary</small>
                    </div>
                    <span className="badge-state badge-ready">LOCAL RUNTIME READY</span>
                  </div>
                  <div className="readiness-row">
                    <div>
                      <strong>/program Webcam &amp; Insta360 X4 UVC</strong>
                      <small>
                        {liveProgram
                          ? `${liveProgram.detail} · ${liveProgram.cameraResolution ?? 'UVC'} · Inf p95 ${
                              liveProgram.inferenceP95Ms?.toFixed(1) ?? 'n/a'
                            }ms`
                          : 'Single-owner route idle; supports 16:9 UVC & X4 2880×1440 Virtual-PTZ'}
                      </small>
                    </div>
                    <span className={`badge-state ${liveProgram ? 'badge-ready' : 'badge-pending'}`}>
                      {liveProgram ? liveProgram.state : 'IDLE / SEPARATE ROUTE'}
                    </span>
                  </div>
                  <div className="readiness-row">
                    <div>
                      <strong>Azure Kinect DK Native Host (C++17)</strong>
                      <small>capture_contract (14/14 passed) + src/probe.cpp authored; Win11 DK pending</small>
                    </div>
                    <span className="badge-state badge-pending">WIN11 GATE G10 PENDING</span>
                  </div>
                  <div className="readiness-row">
                    <div>
                      <strong>Loopback OBS v5 Producer Bridge</strong>
                      <small>{bridgeStatus.detail}</small>
                    </div>
                    <span
                      className={`badge-state ${
                        bridgeStatus.bridge === 'authenticated'
                          ? bridgeStatus.obsConnected
                            ? 'badge-ready'
                            : 'badge-pending'
                          : bridgeStatus.bridge === 'error'
                            ? 'badge-error'
                            : 'badge-pending'
                      }`}
                    >
                      {bridgeStatus.bridge === 'authenticated'
                        ? bridgeStatus.obsConnected
                          ? `OBS LIVE (${bridgeStatus.role})`
                          : `BRIDGE OK · OBS OFF`
                        : bridgeStatus.bridge.toUpperCase()}
                    </span>
                  </div>
                </div>

                <div className="sub-heading">AUTHENTICATED LOOPBACK BRIDGE (127.0.0.1:8787 · NO BROWSER SECRETS)</div>
                <div className="diag-card">
                  <label className="text-control" htmlFor="input-bridge-token">
                    <span>43-Char Ephemeral Session Bearer Token (in-memory only, never persisted)</span>
                    <input
                      id="input-bridge-token"
                      type="password"
                      autoComplete="off"
                      placeholder="Paste HAI_PRODUCER_TOKEN from `npm run bridge`..."
                      value={bridgeToken}
                      onChange={(e) => {
                        setBridgeToken(e.target.value)
                        bridgeClientRef.current.setSessionToken(e.target.value)
                      }}
                    />
                  </label>
                  <div className="action-row">
                    <button
                      id="btn-bridge-connect"
                      className="small-btn"
                      onClick={() => {
                        bridgeClientRef.current.setSessionToken(bridgeToken)
                        void bridgeClientRef.current.fetchStatus().then(setBridgeStatus)
                      }}
                    >
                      Connect / Poll Status
                    </button>
                    <button
                      className="small-btn"
                      disabled={bridgeStatus.bridge !== 'authenticated'}
                      onClick={() => {
                        void bridgeClientRef.current
                          .approveRevision(pinnedRevision.revisionId, pinnedRevision.sha256)
                          .then(setBridgeStatus)
                      }}
                    >
                      Approve Pinned Rev
                    </button>
                  </div>

                  {bridgeStatus.bridge === 'authenticated' && (
                    <>
                      <div className="kv-grid">
                        <div className="kv-cell">
                          <span>Observed Stream</span>
                          <strong>
                            {bridgeStatus.streamPhase.toUpperCase()} ({bridgeStatus.streamBytes ?? 0} B)
                          </strong>
                        </div>
                        <div className="kv-cell">
                          <span>Observed Record</span>
                          <strong>
                            {bridgeStatus.recordPhase.toUpperCase()} ({bridgeStatus.recordBytes ?? 0} B)
                          </strong>
                        </div>
                      </div>
                      <div className="action-row">
                        <button
                          className="small-btn"
                          onClick={() => {
                            void bridgeClientRef.current.sendCommand('start-record').then(setBridgeStatus)
                          }}
                        >
                          Start Record
                        </button>
                        <button
                          className="small-btn"
                          onClick={() => {
                            void bridgeClientRef.current.sendCommand('stop-record').then(setBridgeStatus)
                          }}
                        >
                          Stop Record
                        </button>
                        <button
                          className="small-btn"
                          onClick={() => {
                            void bridgeClientRef.current.sendCommand('start-stream').then(setBridgeStatus)
                          }}
                        >
                          Start Stream
                        </button>
                        <button
                          className="small-btn"
                          onClick={() => {
                            void bridgeClientRef.current.sendCommand('stop-stream').then(setBridgeStatus)
                          }}
                        >
                          Stop Stream
                        </button>
                        <button
                          className="small-btn"
                          onClick={() => {
                            void bridgeClientRef.current
                              .sendCommand('set-program-scene', { sceneName: bridgeSceneInput })
                              .then(setBridgeStatus)
                          }}
                        >
                          Set Scene: {bridgeSceneInput}
                        </button>
                      </div>
                      <label className="text-control" htmlFor="input-bridge-scene">
                        <span>Target OBS Scene Name (SetCurrentProgramScene)</span>
                        <input
                          id="input-bridge-scene"
                          type="text"
                          maxLength={80}
                          value={bridgeSceneInput}
                          onChange={(e) => setBridgeSceneInput(e.target.value)}
                        />
                      </label>
                    </>
                  )}
                </div>

                <div className="sub-heading">LOCAL CONTRACT VERIFIER · INDEPENDENT OBS STREAM / RECORD</div>
                <div className="diag-card">
                  <div className="diag-card-header">
                    <span>obsOutputState.ts State Machine (Local Verifier Only)</span>
                    <span className="kb-code">EPOCH {simObsEpoch}</span>
                  </div>
                  <div className="kv-grid">
                    <div className="kv-cell">
                      <span>Stream Phase</span>
                      <strong>
                        {visiblePhase(simStreamView, simObsClock).toUpperCase()} ({simStreamView.bytes ?? 0} B)
                      </strong>
                    </div>
                    <div className="kv-cell">
                      <span>Record Phase</span>
                      <strong>
                        {visiblePhase(simRecordView, simObsClock).toUpperCase()} ({simRecordView.bytes ?? 0} B)
                      </strong>
                    </div>
                  </div>
                  <div className="action-row">
                    <button className="small-btn" onClick={() => stepObsScenario('start-both')}>
                      1. Start Event
                    </button>
                    <button className="small-btn" onClick={() => stepObsScenario('poll-progress')}>
                      2. Poll Byte Progress
                    </button>
                    <button className="small-btn" onClick={() => stepObsScenario('stream-reconnect')}>
                      Stream Reconnect
                    </button>
                    <button className="small-btn" onClick={() => stepObsScenario('record-pause')}>
                      Record Pause
                    </button>
                    <button className="small-btn" onClick={() => stepObsScenario('stop-both')}>
                      Stop Both
                    </button>
                    <button className="small-btn" onClick={() => stepObsScenario('reset')}>
                      Disconnect / Epoch++
                    </button>
                  </div>
                </div>

                <div className="sub-heading">LOCAL CONTRACT VERIFIER · ED25519 SIGNED QR (HAI-EFFECT-QR-V1)</div>
                <div className="diag-card">
                  <div className="diag-card-header">
                    <span>WebCrypto Ed25519 + Single-Use Nonce Replay Guard</span>
                    <select
                      aria-label="Simulated session role"
                      className="select-input"
                      style={{ width: 'auto', padding: '4px 8px', fontSize: '11px' }}
                      value={qrRole}
                      onChange={(e) => setQrRole(e.target.value as ProducerRole)}
                    >
                      <option value="producer">Role: producer</option>
                      <option value="operator">Role: operator</option>
                      <option value="performer">Role: performer (deny)</option>
                    </select>
                  </div>
                  <div className="action-row">
                    <button
                      id="btn-mint-qr"
                      className="small-btn"
                      onClick={() => {
                        void handleMintQr()
                      }}
                    >
                      Mint Signed QR for Pinned Rev
                    </button>
                    <button
                      id="btn-verify-qr"
                      className="small-btn"
                      onClick={() => {
                        void handleVerifyQr(false)
                      }}
                    >
                      Verify / Test Replay
                    </button>
                    <button
                      id="btn-tamper-qr"
                      className="small-btn"
                      onClick={() => {
                        void handleVerifyQr(true)
                      }}
                    >
                      Test Tampered Sig
                    </button>
                  </div>
                  <div className="hint">{qrStatus}</div>
                </div>

                <div className="sub-heading">NVIDIA &amp; AMD HARDWARE TELEMETRY &amp; PHASE E CHANNELS (ADR-013)</div>
                <div className="diag-card">
                  <div className="diag-card-header">
                    <span>
                      {workstationInventory
                        ? `Loaded Inventory (${workstationInventory.platform} · ${workstationInventory.cpuName ?? 'CPU'})`
                        : 'Browser WebGL Probe (Run `npm run inventory` for 64-bit VRAM)'}
                    </span>
                  </div>
                  <div className="action-row">
                    <button
                      id="btn-load-local-inventory"
                      className="small-btn"
                      onClick={() => {
                        void handleLoadLocalCacheInventory()
                      }}
                    >
                      Load .cache Inventory
                    </button>
                    <label className="file-btn" htmlFor="input-hw-inventory">
                      Import JSON File
                      <input
                        id="input-hw-inventory"
                        type="file"
                        accept=".json,application/json"
                        onChange={(e) => {
                          void handleInventoryFile(e)
                        }}
                      />
                    </label>
                    <button
                      id="btn-toggle-paste-inventory"
                      className="small-btn"
                      onClick={() => setShowInventoryPaste((prev) => !prev)}
                    >
                      {showInventoryPaste ? 'Close Paste' : 'Paste JSON'}
                    </button>
                  </div>

                  {showInventoryPaste && (
                    <div className="control-grid">
                      <label className="text-control" htmlFor="textarea-hw-inventory">
                        <span>Paste hardware-inventory.json contents from Windows 11 PowerShell</span>
                        <textarea
                          id="textarea-hw-inventory"
                          rows={5}
                          className="select-input"
                          style={{ fontFamily: 'var(--font-mono)', fontSize: '11px' }}
                          placeholder='{"schemaId":"hai-workstation-inventory-v1", ...}'
                          value={inventoryPasteText}
                          onChange={(e) => setInventoryPasteText(e.target.value)}
                        />
                      </label>
                      <div className="action-row">
                        <button
                          id="btn-apply-pasted-inventory"
                          className="small-btn"
                          onClick={handleApplyPastedInventory}
                        >
                          Apply Pasted Inventory
                        </button>
                      </div>
                    </div>
                  )}

                  {workstationInventory && (
                    <div className="kv-grid">
                      <div className="kv-cell">
                        <span>Host Platform &amp; Cores</span>
                        <strong>
                          {workstationInventory.platform} · {workstationInventory.logicalCores ?? '?'} threads
                        </strong>
                      </div>
                      <div className="kv-cell">
                        <span>System Physical RAM</span>
                        <strong>
                          {workstationInventory.totalRamBytes !== null
                            ? `${(workstationInventory.totalRamBytes / 1024 ** 3).toFixed(1)} GiB`
                            : 'Unprobed'}
                        </strong>
                      </div>
                    </div>
                  )}

                  <div className="kv-grid">
                    <div className="kv-cell">
                      <span>Detected GPU / Vendor</span>
                      <strong>
                        {activeGpuAdapter
                          ? `${activeGpuAdapter.vendor.toUpperCase()} · ${activeGpuAdapter.name.slice(0, 32)}`
                          : 'WebGL Unavailable'}
                      </strong>
                    </div>
                    <div className="kv-cell">
                      <span>OBS Encoder / 64-Bit VRAM</span>
                      <strong>
                        {activeGpuAdapter
                          ? `${activeGpuAdapter.recommendedObsEncoder.toUpperCase()} · ${
                              activeGpuAdapter.vramTotalBytes !== null
                                ? `${(activeGpuAdapter.vramTotalBytes / 1024 ** 3).toFixed(1)} GiB`
                                : 'Unprobed (Browser)'
                            }`
                          : 'x264-CPU'}
                      </strong>
                    </div>
                    <div className="kv-cell">
                      <span>Offline Kimodo v1.2 Gate (&lt;3 GiB)</span>
                      <strong>{kimodoAdmission.allowed ? 'PERMITTED (IDLE)' : 'BLOCKED'}</strong>
                    </div>
                    <div className="kv-cell">
                      <span>Supported Inference Backends</span>
                      <strong>
                        {activeGpuAdapter ? activeGpuAdapter.supportedBackends.join(', ') : 'cpu'}
                      </strong>
                    </div>
                  </div>
                  <div className="hint">{kimodoAdmission.reason}</div>

                  <label className="text-control" htmlFor="select-channel-profile">
                    <span>Phase E Single-Authority Animation Channel Profile (MA-06)</span>
                    <select
                      id="select-channel-profile"
                      className="select-input"
                      value={channelProfileId}
                      onChange={(e) => setChannelProfileId(e.target.value)}
                    >
                      {Object.values(DEFAULT_CHANNEL_PROFILES).map((prof) => (
                        <option key={prof.profileId} value={prof.profileId}>
                          {prof.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <div className="kv-grid">
                    <div className="kv-cell">
                      <span>Head Rigid 4×4</span>
                      <strong>{activeChannelProfile.headRigidPose}</strong>
                    </div>
                    <div className="kv-cell">
                      <span>52 Facial Morphs</span>
                      <strong>{activeChannelProfile.facialMorphs}</strong>
                    </div>
                    <div className="kv-cell">
                      <span>Upper Body Rig</span>
                      <strong>{activeChannelProfile.upperBody}</strong>
                    </div>
                    <div className="kv-cell">
                      <span>Lower Body &amp; Root</span>
                      <strong>{activeChannelProfile.lowerBodyAndRoot}</strong>
                    </div>
                  </div>
                </div>
              </>
            )}

            {tab === 'knowledge' && (
              <>
                <div className="panel-heading">
                  <span className="eyebrow">RECONCILED ARCHITECTURE &amp; HARDWARE KB</span>
                  <h2>Engineering Knowledge Shelf</h2>
                  <p>
                    Synthesizes GitHub ADRs, the Modular Architecture &amp; Spatial Calibration Addendum,
                    Tracks A–F research, and Azure Kinect DK + Insta360 X4 hardware rules.
                  </p>
                </div>

                <div className="kb-filters" role="tablist" aria-label="Filter knowledge tracks">
                  {(
                    [
                      ['all', 'All Tracks'],
                      ['obs', 'A · OBS'],
                      ['tracking', 'B · Tracking'],
                      ['mediapipe', 'C · MediaPipe'],
                      ['kinect', 'D · Kinect & X4'],
                      ['assets', 'E · Assets'],
                      ['security', 'F · Security'],
                    ] as const
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      className={kbFilter === id ? 'tool-pill active' : 'tool-pill'}
                      onClick={() => setKbFilter(id)}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                <div className="kb-list">
                  {filteredKnowledge.map((entry) => (
                    <article className="kb-card" key={entry.id}>
                      <div className="kb-card-top">
                        <span className="kb-code">{entry.code}</span>
                        <span
                          className={`badge-state ${
                            entry.evidence === 'working-local-runtime' ||
                            entry.evidence === 'typecheck-build-tested'
                              ? 'badge-ready'
                              : 'badge-pending'
                          }`}
                        >
                          {EVIDENCE_LABELS[entry.evidence]}
                        </span>
                      </div>
                      <h3>{entry.title}</h3>
                      <p>{entry.summary}</p>
                      <div className="kb-paths">
                        {entry.artifacts.map((path) => (
                          <span className="kb-path" key={path}>
                            {path}
                          </span>
                        ))}
                      </div>
                    </article>
                  ))}
                </div>
              </>
            )}

            {notice && (
              <p className="notice" role="status">
                {notice}
              </p>
            )}
          </section>
        </div>

        <footer>
          <span>HAI AR STUDIO · AZURE KINECT DK &amp; INSTA360 X4 ARCHITECTURE</span>
          <span>OFFLINE-READY · SINGLE CAMERA OWNER · INDEPENDENT OBS READBACK</span>
        </footer>
      </main>
    </div>
  )
}
