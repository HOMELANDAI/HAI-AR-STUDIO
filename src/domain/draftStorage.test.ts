import { afterEach, describe, expect, it, vi } from 'vitest'
import { DRAFT_KEY, PRESETS, clearDraft, loadDraft, saveDraft } from './presets'
import type { HelmetPreset } from './presets'

const verse = PRESETS.verse as HelmetPreset

function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial))
  return {
    data,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
    removeItem: (key: string) => void data.delete(key),
  }
}

const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')

afterEach(() => {
  vi.unstubAllGlobals()
  if (original) Object.defineProperty(globalThis, 'localStorage', original)
  else Reflect.deleteProperty(globalThis, 'localStorage')
})

describe('local draft storage', () => {
  it('round-trips a saved draft', () => {
    vi.stubGlobal('localStorage', memoryStorage())
    const edited: HelmetPreset = { ...verse, visor: '#00ff00', glow: 0.4, animated: false }
    expect(saveDraft(edited)).toBe(true)
    expect(loadDraft()).toEqual(edited)
  })

  it('clearDraft removes the stored draft', () => {
    const storage = memoryStorage()
    vi.stubGlobal('localStorage', storage)
    saveDraft(verse)
    expect(storage.data.has(DRAFT_KEY)).toBe(true)
    clearDraft()
    expect(storage.data.has(DRAFT_KEY)).toBe(false)
    expect(loadDraft()).toBeNull()
  })

  it('ignores a stored draft that is not valid JSON', () => {
    vi.stubGlobal('localStorage', memoryStorage({ [DRAFT_KEY]: '{not json' }))
    expect(loadDraft()).toBeNull()
  })

  it('ignores a stored draft with an invalid color', () => {
    vi.stubGlobal('localStorage', memoryStorage({ [DRAFT_KEY]: JSON.stringify({ ...verse, shell: 'red' }) }))
    expect(loadDraft()).toBeNull()
  })

  it('refuses to save an invalid preset', () => {
    const storage = memoryStorage()
    vi.stubGlobal('localStorage', storage)
    expect(saveDraft({ ...verse, shell: 'red' })).toBe(false)
    expect(storage.data.has(DRAFT_KEY)).toBe(false)
  })
})

describe('storage that is missing or blocked', () => {
  it('works when localStorage does not exist', () => {
    vi.stubGlobal('localStorage', undefined)
    expect(loadDraft()).toBeNull()
    expect(saveDraft(verse)).toBe(false)
    expect(() => clearDraft()).not.toThrow()
  })

  it('works when reading localStorage throws (browser blocks storage)', () => {
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      get() {
        throw new Error('SecurityError: The operation is insecure.')
      },
    })
    expect(loadDraft()).toBeNull()
    expect(saveDraft(verse)).toBe(false)
    expect(() => clearDraft()).not.toThrow()
  })

  it('reports failure when storage is full', () => {
    vi.stubGlobal('localStorage', {
      ...memoryStorage(),
      setItem: () => {
        throw new Error('QuotaExceededError')
      },
    })
    expect(saveDraft(verse)).toBe(false)
  })
})
