import type { OutputPhase } from './obsOutputState'

/**
 * Browser client for the loopback authenticated Producer Bridge (`services/producer-bridge/server.mjs`).
 *
 * - Never holds or transmits OBS WebSocket credentials.
 * - Keeps the 43-char session bearer token in transient memory only (never stored in localStorage).
 * - Reports truthful `'disconnected'` / `'unknown'` phases whenever the bridge or OBS is unreachable.
 */

export type BridgeRemoteStatus = Readonly<{
  bridge: 'disconnected' | 'authenticated' | 'error'
  role: string | null
  obsConnected: boolean
  currentProgramScene: string | null
  activeRevisionId: string | null
  approvedRevisionIds: readonly string[]
  streamPhase: OutputPhase
  streamBytes: number | null
  recordPhase: OutputPhase
  recordBytes: number | null
  detail: string
}>

export const DISCONNECTED_BRIDGE_STATUS: BridgeRemoteStatus = Object.freeze({
  bridge: 'disconnected',
  role: null,
  obsConnected: false,
  currentProgramScene: null,
  activeRevisionId: null,
  approvedRevisionIds: Object.freeze([]),
  streamPhase: 'unknown',
  streamBytes: null,
  recordPhase: 'unknown',
  recordBytes: null,
  detail: 'Loopback bridge not connected (start `npm run bridge` on 127.0.0.1:8787).',
})

function mapServerStatus(s: Record<string, unknown>, detail = 'Connected to loopback bridge.'): BridgeRemoteStatus {
  const stream = (s.stream ?? {}) as Record<string, unknown>
  const record = (s.record ?? {}) as Record<string, unknown>
  return Object.freeze({
    bridge: 'authenticated',
    role: typeof s.role === 'string' ? s.role : null,
    obsConnected: Boolean(s.obsConnected),
    currentProgramScene: typeof s.currentProgramScene === 'string' ? s.currentProgramScene : null,
    activeRevisionId: typeof s.activeRevisionId === 'string' ? s.activeRevisionId : null,
    approvedRevisionIds: Array.isArray(s.approvedRevisionIds)
      ? Object.freeze(s.approvedRevisionIds.map(String))
      : Object.freeze([]),
    streamPhase: (typeof stream.phase === 'string' ? stream.phase : 'unknown') as OutputPhase,
    streamBytes: typeof stream.bytes === 'number' ? stream.bytes : null,
    recordPhase: (typeof record.phase === 'string' ? record.phase : 'unknown') as OutputPhase,
    recordBytes: typeof record.bytes === 'number' ? record.bytes : null,
    detail: typeof s.obsError === 'string' && s.obsError ? `Bridge auth OK · ${s.obsError}` : detail,
  })
}

export class ProducerBridgeClient {
  constructor(
    private readonly baseUrl = 'http://127.0.0.1:8787',
    private sessionToken = '',
  ) {}

  setSessionToken(token: string): void {
    this.sessionToken = token.trim()
  }

  private headers(): HeadersInit {
    return {
      Authorization: `Bearer ${this.sessionToken}`,
      'Content-Type': 'application/json',
    }
  }

  async fetchStatus(): Promise<BridgeRemoteStatus> {
    if (!this.sessionToken) return DISCONNECTED_BRIDGE_STATUS
    try {
      const res = await fetch(`${this.baseUrl}/api/v1/status`, {
        method: 'GET',
        headers: this.headers(),
      })
      const json = (await res.json()) as Record<string, unknown>
      if (!res.ok || !json.status) {
        return {
          ...DISCONNECTED_BRIDGE_STATUS,
          bridge: 'error',
          detail: typeof json.error === 'string' ? json.error : `Bridge HTTP ${res.status}`,
        }
      }
      return mapServerStatus(json.status as Record<string, unknown>)
    } catch {
      return {
        ...DISCONNECTED_BRIDGE_STATUS,
        bridge: 'disconnected',
        detail: 'Loopback bridge unreachable at 127.0.0.1:8787 (`npm run bridge` not running).',
      }
    }
  }

  async sendCommand(
    command:
      | 'disable-effect'
      | 'select-approved-revision'
      | 'set-program-scene'
      | 'start-stream'
      | 'stop-stream'
      | 'start-record'
      | 'stop-record',
    extra: { revisionId?: string; sceneName?: string } = {},
  ): Promise<BridgeRemoteStatus> {
    if (!this.sessionToken) return DISCONNECTED_BRIDGE_STATUS
    try {
      const res = await fetch(`${this.baseUrl}/api/v1/command`, {
        method: 'POST',
        headers: this.headers(),
        body: JSON.stringify({ command, ...extra }),
      })
      const json = (await res.json()) as Record<string, unknown>
      if (json.status && typeof json.status === 'object') {
        return mapServerStatus(
          json.status as Record<string, unknown>,
          res.ok ? `Confirmed '${command}' readback.` : String(json.error ?? 'Command rejected.'),
        )
      }
      return {
        ...DISCONNECTED_BRIDGE_STATUS,
        bridge: 'error',
        detail: typeof json.error === 'string' ? json.error : `Command '${command}' failed.`,
      }
    } catch {
      return {
        ...DISCONNECTED_BRIDGE_STATUS,
        bridge: 'disconnected',
        detail: 'Loopback bridge unreachable during command dispatch.',
      }
    }
  }

  async approveRevision(revisionId: string, sha256: string): Promise<BridgeRemoteStatus> {
    if (!this.sessionToken) return DISCONNECTED_BRIDGE_STATUS
    try {
      const res = await fetch(`${this.baseUrl}/api/v1/revisions/approve`, {
        method: 'POST',
        headers: this.headers(),
        body: JSON.stringify({ revisionId, sha256 }),
      })
      const json = (await res.json()) as Record<string, unknown>
      if (res.ok && json.status && typeof json.status === 'object') {
        return mapServerStatus(
          json.status as Record<string, unknown>,
          `Approved revision ${revisionId} in durable bridge store.`,
        )
      }
      return {
        ...DISCONNECTED_BRIDGE_STATUS,
        bridge: 'error',
        detail: typeof json.error === 'string' ? json.error : 'Revision approval failed.',
      }
    } catch {
      return DISCONNECTED_BRIDGE_STATUS
    }
  }
}
