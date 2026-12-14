import { mkdir, open, readFile, rename } from 'node:fs/promises'
import { dirname } from 'node:path'

const ID = /^[A-Za-z0-9_-]{1,96}$/
const HASH = /^[a-f0-9]{64}$/
const MAX_AUDIT_ENTRIES = 250

function initialState() {
  return {
    version: 1,
    activeRevisionId: null,
    approvedRevisions: {},
    consumedNonces: {},
    auditLog: [],
  }
}

/**
 * Durable, crash-safe transactional store for approved effect revisions,
 * single-use `(aud, jti)` QR nonces across process restarts, and redacted
 * audit events (ADR-009, R-F2, Gate G8).
 *
 * - Serializes all mutations through an internal promise mutex so concurrent
 *   requests cannot race on the same single-use `jti`.
 * - Persists via write-temp + `fsync` + atomic `rename`.
 * - Never writes tokens, OBS passwords, raw QR signatures, or biometric data.
 */
export class DurableProducerStore {
  #filePath
  #state = initialState()
  #loaded = false
  #queue = Promise.resolve()
  #writeSeq = 0

  constructor(filePath) {
    if (typeof filePath !== 'string' || filePath.length === 0) {
      throw new Error('DurableProducerStore requires a non-empty filePath')
    }
    this.#filePath = filePath
  }

  #serialize(fn) {
    const next = this.#queue.then(fn, fn)
    this.#queue = next.then(
      () => undefined,
      () => undefined,
    )
    return next
  }

  async #ensureLoaded() {
    if (this.#loaded) return
    try {
      const raw = await readFile(this.#filePath, 'utf8')
      const parsed = JSON.parse(raw)
      if (parsed && typeof parsed === 'object' && parsed.version === 1) {
        this.#state = {
          version: 1,
          activeRevisionId:
            typeof parsed.activeRevisionId === 'string' && ID.test(parsed.activeRevisionId)
              ? parsed.activeRevisionId
              : null,
          approvedRevisions:
            parsed.approvedRevisions && typeof parsed.approvedRevisions === 'object'
              ? { ...parsed.approvedRevisions }
              : {},
          consumedNonces:
            parsed.consumedNonces && typeof parsed.consumedNonces === 'object'
              ? { ...parsed.consumedNonces }
              : {},
          auditLog: Array.isArray(parsed.auditLog)
            ? parsed.auditLog.slice(-MAX_AUDIT_ENTRIES)
            : [],
        }
      }
    } catch (err) {
      if (err && typeof err === 'object' && 'code' in err && err.code !== 'ENOENT') {
        throw err
      }
      this.#state = initialState()
    }
    this.#loaded = true
  }

  async #persist() {
    await mkdir(dirname(this.#filePath), { recursive: true })
    const tmpPath = `${this.#filePath}.tmp.${process.pid}.${++this.#writeSeq}`
    const payload = JSON.stringify(this.#state, null, 2) + '\n'
    const handle = await open(tmpPath, 'w', 0o600)
    try {
      await handle.writeFile(payload, 'utf8')
      await handle.sync()
    } finally {
      await handle.close()
    }
    await rename(tmpPath, this.#filePath)
  }

  #pruneExpiredNonces(nowSeconds) {
    for (const [key, exp] of Object.entries(this.#state.consumedNonces)) {
      if (typeof exp !== 'number' || exp <= nowSeconds) {
        delete this.#state.consumedNonces[key]
      }
    }
  }

  async approveRevision({ revisionId, sha256, nowSeconds = Math.floor(Date.now() / 1000) }) {
    return this.#serialize(async () => {
      await this.#ensureLoaded()
      if (typeof revisionId !== 'string' || !ID.test(revisionId)) {
        throw new Error('Invalid revisionId')
      }
      if (typeof sha256 !== 'string' || !HASH.test(sha256)) {
        throw new Error('Invalid sha256')
      }
      this.#state.approvedRevisions[revisionId] = {
        sha256,
        revoked: false,
        approvedAtSeconds: nowSeconds,
      }
      await this.#persist()
      return true
    })
  }

  async revokeRevision(revisionId) {
    return this.#serialize(async () => {
      await this.#ensureLoaded()
      const existing = this.#state.approvedRevisions[revisionId]
      if (!existing) return false
      existing.revoked = true
      if (this.#state.activeRevisionId === revisionId) {
        this.#state.activeRevisionId = null
      }
      await this.#persist()
      return true
    })
  }

  async setActiveRevision(revisionId) {
    return this.#serialize(async () => {
      await this.#ensureLoaded()
      if (revisionId === null) {
        this.#state.activeRevisionId = null
        await this.#persist()
        return true
      }
      const entry = this.#state.approvedRevisions[revisionId]
      if (!entry || entry.revoked) return false
      this.#state.activeRevisionId = revisionId
      await this.#persist()
      return true
    })
  }

  /**
   * Bound store view passed to `verifyEffectQr(token, { ..., store: durableStore.forVerification(nowSeconds) })`.
   * Atomically checks revision approval + hash + non-revocation, rejects replayed `(aud, jti)`,
   * persists the consumed nonce to disk before returning `true`, and pins `activeRevisionId`.
   */
  forVerification(nowSeconds) {
    return {
      consumeApproved: (approved) =>
        this.#serialize(async () => {
          await this.#ensureLoaded()
          this.#pruneExpiredNonces(nowSeconds)
          const rec = this.#state.approvedRevisions[approved.rev]
          if (!rec || rec.revoked || rec.sha256 !== approved.sha256) {
            return false
          }
          const nonceKey = `${approved.aud}:${approved.jti}`
          if (Object.hasOwn(this.#state.consumedNonces, nonceKey)) {
            return false
          }
          this.#state.consumedNonces[nonceKey] = approved.exp
          this.#state.activeRevisionId = approved.rev
          await this.#persist()
          return true
        }),
    }
  }

  async appendAudit({ role, action, outcome, detail = '' }) {
    return this.#serialize(async () => {
      await this.#ensureLoaded()
      const safeDetail = String(detail).slice(0, 160)
      this.#state.auditLog.push({
        atIso: new Date().toISOString(),
        role: String(role),
        action: String(action),
        outcome: String(outcome),
        detail: safeDetail,
      })
      if (this.#state.auditLog.length > MAX_AUDIT_ENTRIES) {
        this.#state.auditLog = this.#state.auditLog.slice(-MAX_AUDIT_ENTRIES)
      }
      await this.#persist()
    })
  }

  async snapshot() {
    return this.#serialize(async () => {
      await this.#ensureLoaded()
      return {
        activeRevisionId: this.#state.activeRevisionId,
        approvedRevisions: structuredClone(this.#state.approvedRevisions),
        consumedNonceCount: Object.keys(this.#state.consumedNonces).length,
        recentAudit: this.#state.auditLog.slice(-20),
      }
    })
  }
}
