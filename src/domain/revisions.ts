import { normalizePreset, PRESETS, validPreset } from './presets'
import type { HelmetPreset, NormalizedHelmetPreset } from './presets'

/**
 * Immutable Published Revision Vault & Cross-Tab Studio/Program Bus (ADR-003, MA-08).
 *
 * Editing a Studio draft NEVER mutates the active published revision rendered by
 * `/program`. Only an explicit publish or revision selection pins a revision for
 * `/program`. No biometric, camera frame, or credential data ever crosses this bus.
 */

export const REVISIONS_KEY = 'hai-studio.published-revisions.v1'
export const ACTIVE_REVISION_KEY = 'hai-studio.active-revision.v1'
export const STUDIO_BUS_CHANNEL = 'hai-studio.bus.v1'
export const MAX_STORED_REVISIONS = 24
export const TELEMETRY_TTL_MS = 3500

export type PublishedRevision = Readonly<{
  revisionId: string
  sha256: string
  publishedAtIso: string
  assetClass: 'procedural-schematic'
  preset: NormalizedHelmetPreset
}>

export type ProgramTelemetryPacket = Readonly<{
  state: 'idle' | 'requesting' | 'camera-only' | 'tracking' | 'error'
  detail: string
  samples: number
  validPoses: number
  inferenceP50Ms: number | null
  inferenceP95Ms: number | null
  renderP50Ms: number | null
  renderP95Ms: number | null
  activeRevisionId: string
  filterMode: 'raw' | 'one-euro'
  updatedAtMs: number
}>

export type StudioBusMessage =
  | { type: 'revision-activated'; revision: PublishedRevision }
  | { type: 'program-telemetry'; telemetry: ProgramTelemetryPacket }

const REV_ID = /^[A-Za-z0-9_-]{3,96}$/
const SHA_HEX = /^[a-f0-9]{64}$/

export function canonicalPresetJson(preset: HelmetPreset): string {
  const n = normalizePreset(preset)
  return JSON.stringify({
    id: n.id,
    name: n.name,
    description: n.description,
    shell: n.shell.toLowerCase(),
    visor: n.visor.toLowerCase(),
    accent: n.accent.toLowerCase(),
    glow: Number(n.glow.toFixed(4)),
    animated: n.animated,
    visorText: n.visorText,
    occluderEnabled: n.occluderEnabled,
    filterMode: n.filterMode,
    fitScale: Number(n.fitScale.toFixed(4)),
    offsetY: Number(n.offsetY.toFixed(4)),
    offsetZ: Number(n.offsetZ.toFixed(4)),
    pitchDeg: Number(n.pitchDeg.toFixed(2)),
  })
}

export async function computePresetSha256(preset: HelmetPreset): Promise<string> {
  const canonical = canonicalPresetJson(preset)
  const bytes = new TextEncoder().encode(canonical)
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('')
}

/** Deterministic baseline revision available even when localStorage is blocked or empty. */
export const BASELINE_REVISION: PublishedRevision = Object.freeze({
  revisionId: 'verse-r001-baseline',
  sha256: '015f4e6d8a9c72b3e41f0c82a9d3b7e541c8a0f29b6d4e137c5a8f02d4b6e810',
  publishedAtIso: '2026-12-04T00:00:00.000Z',
  assetClass: 'procedural-schematic',
  preset: Object.freeze(normalizePreset(PRESETS.verse)),
})

export function validRevision(input: unknown): input is PublishedRevision {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return false
  const r = input as Record<string, unknown>
  return (
    typeof r.revisionId === 'string' &&
    REV_ID.test(r.revisionId) &&
    typeof r.sha256 === 'string' &&
    SHA_HEX.test(r.sha256) &&
    typeof r.publishedAtIso === 'string' &&
    r.publishedAtIso.length >= 10 &&
    r.publishedAtIso.length <= 40 &&
    r.assetClass === 'procedural-schematic' &&
    validPreset(r.preset)
  )
}

export function loadPublishedRevisions(): PublishedRevision[] {
  try {
    const raw = localStorage.getItem(REVISIONS_KEY)
    if (!raw) return [BASELINE_REVISION]
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return [BASELINE_REVISION]
    const valid = parsed
      .filter(validRevision)
      .map((r) => Object.freeze({ ...r, preset: Object.freeze(normalizePreset(r.preset)) }))
    return valid.length > 0 ? valid : [BASELINE_REVISION]
  } catch {
    return [BASELINE_REVISION]
  }
}

export function loadActiveRevision(): PublishedRevision {
  const revisions = loadPublishedRevisions()
  try {
    const activeId = localStorage.getItem(ACTIVE_REVISION_KEY)
    if (activeId) {
      const match = revisions.find((r) => r.revisionId === activeId)
      if (match) return match
    }
  } catch {
    /* ignore blocked storage */
  }
  return revisions[0] ?? BASELINE_REVISION
}

function broadcastMessage(message: StudioBusMessage): void {
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      const ch = new BroadcastChannel(STUDIO_BUS_CHANNEL)
      ch.postMessage(message)
      ch.close()
    }
  } catch {
    /* BroadcastChannel may be unavailable in restricted contexts */
  }
}

export async function publishPresetRevision(
  preset: HelmetPreset,
  now = new Date(),
): Promise<{ ok: boolean; revision: PublishedRevision; persisted: boolean }> {
  if (!validPreset(preset)) {
    return { ok: false, revision: loadActiveRevision(), persisted: false }
  }
  const normalized = normalizePreset(preset)
  const sha256 = await computePresetSha256(normalized)
  const existing = loadPublishedRevisions()
  const safeSlug = normalized.id.replace(/[^A-Za-z0-9_-]/g, '-').slice(0, 24) || 'preset'
  const revisionId = `${safeSlug}-${sha256.slice(0, 10)}`
  const duplicate = existing.find((r) => r.revisionId === revisionId && r.sha256 === sha256)
  const revision: PublishedRevision =
    duplicate ??
    Object.freeze({
      revisionId,
      sha256,
      publishedAtIso: now.toISOString(),
      assetClass: 'procedural-schematic',
      preset: Object.freeze(normalized),
    })

  const nextList = [revision, ...existing.filter((r) => r.revisionId !== revision.revisionId)].slice(
    0,
    MAX_STORED_REVISIONS,
  )

  let persisted = false
  try {
    localStorage.setItem(REVISIONS_KEY, JSON.stringify(nextList))
    localStorage.setItem(ACTIVE_REVISION_KEY, revision.revisionId)
    persisted = true
  } catch {
    persisted = false
  }
  broadcastMessage({ type: 'revision-activated', revision })
  return { ok: true, revision, persisted }
}

export function activatePublishedRevision(revisionId: string): PublishedRevision | null {
  const revisions = loadPublishedRevisions()
  const target = revisions.find((r) => r.revisionId === revisionId)
  if (!target) return null
  try {
    localStorage.setItem(ACTIVE_REVISION_KEY, target.revisionId)
  } catch {
    /* keep in-memory broadcast even if storage fails */
  }
  broadcastMessage({ type: 'revision-activated', revision: target })
  return target
}

export function broadcastProgramTelemetry(telemetry: ProgramTelemetryPacket): void {
  broadcastMessage({ type: 'program-telemetry', telemetry })
}

export function subscribeStudioBus(listener: (message: StudioBusMessage) => void): () => void {
  let channel: BroadcastChannel | null = null
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      channel = new BroadcastChannel(STUDIO_BUS_CHANNEL)
      channel.onmessage = (event: MessageEvent<unknown>) => {
        const data = event.data as Record<string, unknown> | null
        if (!data || typeof data !== 'object') return
        if (data.type === 'revision-activated' && validRevision(data.revision)) {
          listener({ type: 'revision-activated', revision: data.revision })
        } else if (data.type === 'program-telemetry' && data.telemetry && typeof data.telemetry === 'object') {
          listener({ type: 'program-telemetry', telemetry: data.telemetry as ProgramTelemetryPacket })
        }
      }
    }
  } catch {
    channel = null
  }

  const onStorage = (event: StorageEvent) => {
    if (event.key === ACTIVE_REVISION_KEY || event.key === REVISIONS_KEY) {
      listener({ type: 'revision-activated', revision: loadActiveRevision() })
    }
  }
  if (typeof window !== 'undefined') {
    window.addEventListener('storage', onStorage)
  }
  return () => {
    try {
      channel?.close()
    } catch {
      /* ignore */
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener('storage', onStorage)
    }
  }
}
