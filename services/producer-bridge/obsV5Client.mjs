import { createHash, randomUUID } from 'node:crypto'

/**
 * Zero-dependency `obs-websocket` v5 protocol client & independent Stream/Record
 * observed-state tracker (ADR-004, ADR-009, R-A3, R-F1).
 *
 * Uses Node 22's built-in global `WebSocket` (or an injected WebSocket class in tests)
 * to authenticate via salted SHA-256 challenge-response (OpCodes 0 -> 1 -> 2),
 * process `StreamStateChanged` / `RecordStateChanged` / `CurrentProgramSceneChanged`
 * events (OpCode 5), poll `GetStreamStatus` and `GetRecordStatus` (OpCode 6/7) tagged
 * with `(epoch, eventRevision)`, and fail closed to `'unknown'` on disconnect or stall.
 */

export function computeObsV5AuthResponse(password, salt, challenge) {
  const secret = createHash('sha256')
    .update(String(password) + String(salt), 'utf8')
    .digest('base64')
  return createHash('sha256')
    .update(secret + String(challenge), 'utf8')
    .digest('base64')
}

export function isLoopbackWsUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl)
    return (
      parsed.protocol === 'ws:' &&
      (parsed.hostname === '127.0.0.1' || parsed.hostname === '[::1]' || parsed.hostname === 'localhost')
    )
  } catch {
    return false
  }
}

// Mirrors src/features/production/obsOutputState.ts state machine in pure ESM for Node runtime.
const newOutput = (epoch, eventRevision = 0) => ({
  phase: 'unknown',
  lastPollMs: null,
  lastEventMs: null,
  bytes: null,
  duration: null,
  progressAtMs: null,
  epoch,
  eventRevision,
})

const EVENT_PHASES = Object.freeze({
  OBS_WEBSOCKET_OUTPUT_STARTED: 'verifying',
  OBS_WEBSOCKET_OUTPUT_STARTING: 'starting',
  OBS_WEBSOCKET_OUTPUT_STOPPED: 'stopped',
  OBS_WEBSOCKET_OUTPUT_STOPPING: 'stopping',
  OBS_WEBSOCKET_OUTPUT_RECONNECTING: 'reconnecting',
  OBS_WEBSOCKET_OUTPUT_RECONNECTED: 'verifying',
  OBS_WEBSOCKET_OUTPUT_PAUSED: 'paused',
  OBS_WEBSOCKET_OUTPUT_RESUMED: 'verifying',
})

function observeEvent(s, epoch, outputState, now) {
  if (
    epoch !== s.epoch ||
    !Number.isFinite(now) ||
    (s.lastPollMs !== null && now < s.lastPollMs) ||
    (s.lastEventMs !== null && now < s.lastEventMs)
  ) {
    return s
  }
  const phase = EVENT_PHASES[outputState] ?? 'unknown'
  return { ...newOutput(epoch, s.eventRevision + 1), phase, lastEventMs: now }
}

function observePoll(s, kind, epoch, requestRevision, p, now) {
  if (
    epoch !== s.epoch ||
    requestRevision !== s.eventRevision ||
    !Number.isFinite(now) ||
    (s.lastPollMs !== null && now <= s.lastPollMs) ||
    (s.lastEventMs !== null && now < s.lastEventMs)
  ) {
    return s
  }
  if (
    typeof p.outputActive !== 'boolean' ||
    !Number.isSafeInteger(p.outputBytes) ||
    p.outputBytes < 0 ||
    !Number.isFinite(p.outputDuration) ||
    p.outputDuration < 0 ||
    (kind === 'stream' && typeof p.outputReconnecting !== 'boolean') ||
    (kind === 'record' && typeof p.outputPaused !== 'boolean')
  ) {
    return newOutput(epoch, s.eventRevision)
  }
  const v = { ...s, lastPollMs: now, bytes: p.outputBytes, duration: p.outputDuration }
  if (kind === 'stream' && p.outputReconnecting) return { ...v, phase: 'reconnecting', progressAtMs: null }
  if (kind === 'record' && p.outputPaused) return { ...v, phase: 'paused', progressAtMs: null }
  if (!p.outputActive) return { ...v, phase: 'stopped', progressAtMs: null }
  if (s.phase === 'stopping') return { ...v, phase: 'stopping', progressAtMs: null }
  if (
    s.bytes === null ||
    s.duration === null ||
    p.outputBytes < s.bytes ||
    p.outputDuration < s.duration ||
    !['active', 'verifying', 'stalled'].includes(s.phase)
  ) {
    return { ...v, phase: 'verifying', progressAtMs: null }
  }
  const progress = p.outputBytes > s.bytes && p.outputDuration > s.duration
  if (progress) return { ...v, phase: 'active', progressAtMs: now }
  return { ...v, phase: s.phase === 'verifying' ? 'verifying' : 'stalled' }
}

function visiblePhase(s, now, timeoutMs = 3500) {
  const last = s.lastPollMs ?? s.lastEventMs
  if (
    !Number.isFinite(now) ||
    !Number.isFinite(timeoutMs) ||
    timeoutMs <= 0 ||
    last === null ||
    now < last ||
    now - last > timeoutMs
  ) {
    return 'unknown'
  }
  if (s.phase === 'active' && (s.progressAtMs === null || now - s.progressAtMs > timeoutMs)) {
    return 'stalled'
  }
  return s.phase
}

const SCENE_NAME = /^[A-Za-z0-9 _.:/-]{1,80}$/

export class ObsV5Client {
  #url
  #password
  #WebSocketImpl
  #clock
  #pollIntervalMs
  #ws = null
  #identified = false
  #epoch = 0
  #stream = newOutput(0)
  #record = newOutput(0)
  #currentProgramScene = null
  #pending = new Map()
  #pollTimer = null
  #lastError = null

  constructor({
    url = 'ws://127.0.0.1:4455',
    password = '',
    WebSocketImpl = globalThis.WebSocket,
    clock = () => performance.now(),
    pollIntervalMs = 1000,
  } = {}) {
    if (!isLoopbackWsUrl(url)) {
      throw new Error('ObsV5Client refuses non-loopback OBS WebSocket URLs by policy (R-F1)')
    }
    this.#url = url
    this.#password = password
    this.#WebSocketImpl = WebSocketImpl
    this.#clock = clock
    this.#pollIntervalMs = pollIntervalMs
  }

  get isIdentified() {
    return this.#identified
  }

  getStatus(now = this.#clock()) {
    return {
      obsConnected: this.#identified,
      epoch: this.#epoch,
      currentProgramScene: this.#identified ? this.#currentProgramScene : null,
      lastError: this.#lastError,
      stream: {
        phase: this.#identified ? visiblePhase(this.#stream, now) : 'unknown',
        bytes: this.#identified ? this.#stream.bytes : null,
        durationMs: this.#identified ? this.#stream.duration : null,
      },
      record: {
        phase: this.#identified ? visiblePhase(this.#record, now) : 'unknown',
        bytes: this.#identified ? this.#record.bytes : null,
        durationMs: this.#identified ? this.#record.duration : null,
      },
    }
  }

  async connect(timeoutMs = 4000) {
    this.disconnect()
    if (typeof this.#WebSocketImpl !== 'function') {
      this.#lastError = 'WebSocket client unavailable in this Node runtime.'
      return false
    }
    const epoch = ++this.#epoch
    this.#stream = newOutput(epoch)
    this.#record = newOutput(epoch)

    return new Promise((resolve) => {
      let settled = false
      const finish = (ok, errMsg = null) => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        if (!ok) {
          this.#lastError = errMsg
          this.#cleanupSocket()
        }
        resolve(ok)
      }

      const timer = setTimeout(() => finish(false, 'OBS WebSocket v5 handshake timed out.'), timeoutMs)
      let ws
      try {
        ws = new this.#WebSocketImpl(this.#url)
      } catch {
        finish(false, 'Could not open OBS WebSocket socket.')
        return
      }
      this.#ws = ws

      ws.addEventListener('message', (event) => {
        if (epoch !== this.#epoch) return
        try {
          const msg = JSON.parse(typeof event.data === 'string' ? event.data : String(event.data))
          this.#handleMessage(epoch, msg, finish)
        } catch {
          finish(false, 'Malformed JSON frame from OBS WebSocket.')
        }
      })

      ws.addEventListener('error', () => {
        if (epoch === this.#epoch) {
          this.#lastError = 'OBS WebSocket transport error.'
          finish(false, 'OBS WebSocket transport error.')
        }
      })

      ws.addEventListener('close', () => {
        if (epoch === this.#epoch) {
          const wasIdentified = this.#identified
          this.#cleanupSocket()
          if (wasIdentified) {
            ++this.#epoch
            this.#stream = newOutput(this.#epoch)
            this.#record = newOutput(this.#epoch)
            this.#lastError = 'OBS WebSocket disconnected.'
          } else {
            finish(false, 'OBS WebSocket closed during handshake.')
          }
        }
      })
    })
  }

  #handleMessage(epoch, msg, finishHandshake) {
    if (!msg || typeof msg !== 'object') return
    // OpCode 0: Hello
    if (msg.op === 0 && msg.d && typeof msg.d === 'object') {
      const auth = msg.d.authentication
      let authentication
      if (auth && typeof auth.challenge === 'string' && typeof auth.salt === 'string') {
        if (!this.#password) {
          finishHandshake(false, 'OBS requires authentication but OBS_WEBSOCKET_PASSWORD is unset.')
          return
        }
        authentication = computeObsV5AuthResponse(this.#password, auth.salt, auth.challenge)
      }
      this.#ws?.send(
        JSON.stringify({
          op: 1,
          d: {
            rpcVersion: 1,
            ...(authentication ? { authentication } : {}),
          },
        }),
      )
      return
    }

    // OpCode 2: Identified
    if (msg.op === 2) {
      this.#identified = true
      this.#lastError = null
      finishHandshake(true)
      void this.pollNow()
      if (this.#pollIntervalMs > 0) {
        this.#pollTimer = setInterval(() => {
          void this.pollNow()
        }, this.#pollIntervalMs)
      }
      return
    }

    // OpCode 5: Event
    if (msg.op === 5 && msg.d && typeof msg.d === 'object') {
      const { eventType, eventData } = msg.d
      const now = this.#clock()
      if (eventType === 'StreamStateChanged' && eventData && typeof eventData.outputState === 'string') {
        this.#stream = observeEvent(this.#stream, epoch, eventData.outputState, now)
      } else if (eventType === 'RecordStateChanged' && eventData && typeof eventData.outputState === 'string') {
        this.#record = observeEvent(this.#record, epoch, eventData.outputState, now)
      } else if (
        eventType === 'CurrentProgramSceneChanged' &&
        eventData &&
        typeof eventData.sceneName === 'string'
      ) {
        this.#currentProgramScene = eventData.sceneName
      }
      return
    }

    // OpCode 7: RequestResponse
    if (msg.op === 7 && msg.d && typeof msg.d === 'object') {
      const { requestId, requestStatus, responseData } = msg.d
      const waiter = this.#pending.get(requestId)
      if (!waiter) return
      this.#pending.delete(requestId)
      clearTimeout(waiter.timer)
      if (requestStatus?.result === true) {
        waiter.resolve(responseData ?? {})
      } else {
        waiter.reject(
          new Error(
            `OBS request failed (code ${requestStatus?.code ?? 'unknown'}): ${
              requestStatus?.comment ?? 'rejected'
            }`,
          ),
        )
      }
    }
  }

  request(requestType, requestData = undefined, timeoutMs = 2500) {
    if (!this.#identified || !this.#ws) {
      return Promise.reject(new Error('OBS WebSocket is not connected.'))
    }
    const requestId = randomUUID()
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.#pending.delete(requestId)
        reject(new Error(`OBS request '${requestType}' timed out.`))
      }, timeoutMs)
      this.#pending.set(requestId, { resolve, reject, timer })
      this.#ws.send(
        JSON.stringify({
          op: 6,
          d: {
            requestType,
            requestId,
            ...(requestData ? { requestData } : {}),
          },
        }),
      )
    })
  }

  async pollNow() {
    if (!this.#identified) return
    const epoch = this.#epoch
    const streamRev = this.#stream.eventRevision
    const recordRev = this.#record.eventRevision

    const [streamRes, recordRes, sceneRes] = await Promise.allSettled([
      this.request('GetStreamStatus'),
      this.request('GetRecordStatus'),
      this.request('GetCurrentProgramScene'),
    ])

    const now = this.#clock()
    if (streamRes.status === 'fulfilled') {
      const d = streamRes.value
      this.#stream = observePoll(
        this.#stream,
        'stream',
        epoch,
        streamRev,
        {
          outputActive: Boolean(d.outputActive),
          outputBytes: Number(d.outputBytes),
          outputDuration: Number(d.outputDuration),
          outputReconnecting: Boolean(d.outputReconnecting),
        },
        now,
      )
    }
    if (recordRes.status === 'fulfilled') {
      const d = recordRes.value
      this.#record = observePoll(
        this.#record,
        'record',
        epoch,
        recordRev,
        {
          outputActive: Boolean(d.outputActive),
          outputBytes: Number(d.outputBytes),
          outputDuration: Number(d.outputDuration),
          outputPaused: Boolean(d.outputPaused),
        },
        now + 0.001,
      )
    }
    if (sceneRes.status === 'fulfilled' && typeof sceneRes.value.currentProgramSceneName === 'string') {
      this.#currentProgramScene = sceneRes.value.currentProgramSceneName
    }
  }

  async executeAllowlistedCommand(command, params = {}) {
    switch (command) {
      case 'start-stream':
        await this.request('StartStream')
        break
      case 'stop-stream':
        await this.request('StopStream')
        break
      case 'start-record':
        await this.request('StartRecord')
        break
      case 'stop-record':
        await this.request('StopRecord')
        break
      case 'set-program-scene': {
        const sceneName = params?.sceneName
        if (typeof sceneName !== 'string' || !SCENE_NAME.test(sceneName)) {
          throw new Error('Invalid sceneName parameter.')
        }
        await this.request('SetCurrentProgramScene', { sceneName })
        this.#currentProgramScene = sceneName
        break
      }
      default:
        throw new Error(`Unsupported OBS bridge command '${command}'.`)
    }
    await this.pollNow()
    return this.getStatus()
  }

  #cleanupSocket() {
    this.#identified = false
    if (this.#pollTimer) {
      clearInterval(this.#pollTimer)
      this.#pollTimer = null
    }
    for (const [, waiter] of this.#pending) {
      clearTimeout(waiter.timer)
      waiter.reject(new Error('OBS connection closed.'))
    }
    this.#pending.clear()
    try {
      this.#ws?.close()
    } catch {
      /* ignore */
    }
    this.#ws = null
  }

  disconnect() {
    ++this.#epoch
    this.#cleanupSocket()
    this.#stream = newOutput(this.#epoch)
    this.#record = newOutput(this.#epoch)
  }
}
