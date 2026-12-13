import { inspectGlbBuffer } from './glbInspector'
import type { GlbInspectionReport } from './glbInspector'

/**
 * Local Offline Content-Addressed GLB Vault (F-06, MA-08, ADR-011).
 *
 * Stores immutable `.glb` binaries keyed by their SHA-256 digest in browser
 * IndexedDB on `127.0.0.1` (with an automatic in-memory fallback when IndexedDB
 * is unavailable, such as in Node tests or restricted browser profiles).
 * Allows both `/` Studio and `/program` on the same local origin to load the
 * exact SHA-256-pinned GLB derivative offline without cloud storage.
 */

export type StoredGlbRecord = Readonly<{
  sha256: string
  fileName: string
  byteLength: number
  importedAtIso: string
  report: GlbInspectionReport
}>

type InternalRecord = StoredGlbRecord & {
  bytes: ArrayBuffer
}

const DB_NAME = 'hai-ar-studio-vault-v1'
const STORE_NAME = 'glb_assets'
const memoryVault = new Map<string, InternalRecord>()

function openVaultDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null)
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, 1)
      req.onupgradeneeded = () => {
        const db = req.result
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'sha256' })
        }
      }
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => resolve(null)
    } catch {
      resolve(null)
    }
  })
}

export async function storeValidatedGlb(
  fileName: string,
  buffer: ArrayBuffer,
): Promise<{ ok: boolean; record: StoredGlbRecord | null; report: GlbInspectionReport }> {
  const cloned = buffer.slice(0)
  const report = await inspectGlbBuffer(fileName, cloned)
  if (!report.validBinary) {
    return { ok: false, record: null, report }
  }

  const entry: InternalRecord = {
    sha256: report.sha256,
    fileName: report.fileName,
    byteLength: report.byteLength,
    importedAtIso: new Date().toISOString(),
    report,
    bytes: cloned,
  }
  memoryVault.set(entry.sha256, entry)

  const db = await openVaultDb()
  if (db) {
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readwrite')
        tx.objectStore(STORE_NAME).put(entry)
        tx.oncomplete = () => {
          db.close()
          resolve()
        }
        tx.onerror = () => {
          db.close()
          resolve()
        }
      } catch {
        db.close()
        resolve()
      }
    })
  }

  const { bytes: _omit, ...metadata } = entry
  void _omit
  return { ok: true, record: Object.freeze(metadata), report }
}

export async function listStoredGlbs(): Promise<StoredGlbRecord[]> {
  const map = new Map<string, StoredGlbRecord>()
  for (const item of memoryVault.values()) {
    const { bytes: _omit, ...meta } = item
    void _omit
    map.set(item.sha256, Object.freeze(meta))
  }

  const db = await openVaultDb()
  if (db) {
    const rows = await new Promise<InternalRecord[]>((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readonly')
        const req = tx.objectStore(STORE_NAME).getAll()
        req.onsuccess = () => {
          db.close()
          resolve(Array.isArray(req.result) ? (req.result as InternalRecord[]) : [])
        }
        req.onerror = () => {
          db.close()
          resolve([])
        }
      } catch {
        db.close()
        resolve([])
      }
    })
    for (const row of rows) {
      if (row && typeof row.sha256 === 'string' && row.bytes instanceof ArrayBuffer) {
        memoryVault.set(row.sha256, row)
        const { bytes: _omit, ...meta } = row
        void _omit
        map.set(row.sha256, Object.freeze(meta))
      }
    }
  }

  return Array.from(map.values()).sort((a, b) =>
    b.importedAtIso.localeCompare(a.importedAtIso),
  )
}

export async function loadStoredGlbBytes(sha256: string): Promise<ArrayBuffer | null> {
  const mem = memoryVault.get(sha256)
  if (mem) return mem.bytes.slice(0)

  const db = await openVaultDb()
  if (!db) return null
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly')
      const req = tx.objectStore(STORE_NAME).get(sha256)
      req.onsuccess = () => {
        db.close()
        const res = req.result as InternalRecord | undefined
        if (res && res.bytes instanceof ArrayBuffer) {
          memoryVault.set(sha256, res)
          resolve(res.bytes.slice(0))
        } else {
          resolve(null)
        }
      }
      req.onerror = () => {
        db.close()
        resolve(null)
      }
    } catch {
      db.close()
      resolve(null)
    }
  })
}
