import { afterEach, describe, expect, it, vi } from 'vitest'
import { PRESETS } from './presets'
import {
  activatePublishedRevision,
  BASELINE_REVISION,
  computePresetSha256,
  loadActiveRevision,
  loadPublishedRevisions,
  publishPresetRevision,
} from './revisions'

function memoryStorage(): Storage {
  const data = new Map<string, string>()
  return {
    get length() {
      return data.size
    },
    clear: () => data.clear(),
    getItem: (key) => data.get(key) ?? null,
    key: (index) => Array.from(data.keys())[index] ?? null,
    removeItem: (key) => {
      data.delete(key)
    },
    setItem: (key, value) => {
      data.set(key, String(value))
    },
  }
}

describe('immutable published revision vault (ADR-003, MA-08)', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('produces deterministic SHA-256 hashes for equivalent presets', async () => {
    const a = await computePresetSha256(PRESETS.verse)
    const b = await computePresetSha256({ ...PRESETS.verse, shell: PRESETS.verse.shell.toUpperCase() })
    const c = await computePresetSha256(PRESETS.frozen)
    expect(a).toMatch(/^[a-f0-9]{64}$/)
    expect(a).toBe(b)
    expect(a).not.toBe(c)
  })

  it('falls back to baseline revision when storage is empty or blocked', () => {
    vi.stubGlobal('localStorage', memoryStorage())
    expect(loadActiveRevision().revisionId).toBe(BASELINE_REVISION.revisionId)
    expect(loadPublishedRevisions()).toHaveLength(1)
  })

  it('publishes immutable revisions separately from drafts and switches active revisions', async () => {
    vi.stubGlobal('localStorage', memoryStorage())
    const first = await publishPresetRevision({ ...PRESETS.frozen, visorText: 'FROST CUE' })
    expect(first.ok).toBe(true)
    expect(first.persisted).toBe(true)
    expect(loadActiveRevision().revisionId).toBe(first.revision.revisionId)
    expect(loadActiveRevision().preset.visorText).toBe('FROST CUE')

    const second = await publishPresetRevision({ ...PRESETS.pharaoh, glow: 0.9 })
    expect(second.ok).toBe(true)
    expect(loadActiveRevision().revisionId).toBe(second.revision.revisionId)

    const switched = activatePublishedRevision(first.revision.revisionId)
    expect(switched?.revisionId).toBe(first.revision.revisionId)
    expect(loadActiveRevision().revisionId).toBe(first.revision.revisionId)
    expect(activatePublishedRevision('unknown-revision')).toBeNull()
  })
})
