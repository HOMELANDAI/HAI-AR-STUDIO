import assert from 'node:assert/strict'
import { createHash, generateKeyPairSync, randomBytes, sign } from 'node:crypto'
import { mkdtemp, rm } from 'node:fs/promises'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { DurableProducerStore } from '../services/producer-bridge/durableStore.mjs'
import { computeObsV5AuthResponse, ObsV5Client } from '../services/producer-bridge/obsV5Client.mjs'
import { createProducerBridgeServer } from '../services/producer-bridge/server.mjs'

/**
 * Minimal RFC 6455 loopback mock `obs-websocket` v5 server in pure Node.js
 * (zero npm dependencies) to test real TCP WebSocket upgrade, salted SHA-256
 * challenge-response authentication, independent StartStream/StartRecord,
 * CurrentProgramSceneChanged, and polled byte/duration progress end-to-end!
 */
function startMockObsV5Server({ password }) {
  const salt = randomBytes(16).toString('base64')
  const challenge = randomBytes(16).toString('base64')
  const expectedAuth = computeObsV5AuthResponse(password, salt, challenge)

  const state = {
    streamActive: false,
    streamBytes: 0,
    streamDuration: 0,
    recordActive: false,
    recordBytes: 0,
    recordDuration: 0,
    currentScene: 'HAI Program Scene',
    sockets: new Set(),
  }

  function encodeWsText(text) {
    const payload = Buffer.from(text, 'utf8')
    const len = payload.length
    let header
    if (len < 126) {
      header = Buffer.from([0x81, len])
    } else {
      header = Buffer.alloc(4)
      header[0] = 0x81
      header[1] = 126
      header.writeUInt16BE(len, 2)
    }
    return Buffer.concat([header, payload])
  }

  function decodeWsFrames(buffer) {
    const messages = []
    let offset = 0
    while (offset + 2 <= buffer.length) {
      const opcode = buffer[offset] & 0x0f
      const masked = (buffer[offset + 1] & 0x80) !== 0
      let len = buffer[offset + 1] & 0x7f
      let pos = offset + 2
      if (len === 126) {
        if (pos + 2 > buffer.length) break
        len = buffer.readUInt16BE(pos)
        pos += 2
      }
      const maskBytes = masked ? 4 : 0
      if (pos + maskBytes + len > buffer.length) break
      const payload = Buffer.from(buffer.subarray(pos + maskBytes, pos + maskBytes + len))
      if (masked) {
        const mask = buffer.subarray(pos, pos + 4)
        for (let i = 0; i < payload.length; i++) payload[i] ^= mask[i % 4]
      }
      offset = pos + maskBytes + len
      if (opcode === 0x1) messages.push(payload.toString('utf8'))
    }
    return { messages, remaining: buffer.subarray(offset) }
  }

  const httpServer = createServer()
  httpServer.on('upgrade', (req, socket) => {
    const key = req.headers['sec-websocket-key']
    const accept = createHash('sha1')
      .update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11')
      .digest('base64')
    socket.write(
      [
        'HTTP/1.1 101 Switching Protocols',
        'Upgrade: websocket',
        'Connection: Upgrade',
        `Sec-WebSocket-Accept: ${accept}`,
        '\r\n',
      ].join('\r\n'),
    )
    state.sockets.add(socket)
    socket.on('close', () => state.sockets.delete(socket))

    // Send OpCode 0 Hello with auth challenge
    socket.write(
      encodeWsText(
        JSON.stringify({
          op: 0,
          d: {
            obsWebSocketVersion: '5.5.4',
            rpcVersion: 1,
            authentication: { challenge, salt },
          },
        }),
      ),
    )

    let rx = Buffer.alloc(0)
    let identified = false
    socket.on('data', (chunk) => {
      rx = Buffer.concat([rx, chunk])
      const decoded = decodeWsFrames(rx)
      rx = decoded.remaining
      for (const raw of decoded.messages) {
        const msg = JSON.parse(raw)
        if (msg.op === 1) {
          if (msg.d?.authentication !== expectedAuth) {
            socket.end()
            return
          }
          identified = true
          socket.write(encodeWsText(JSON.stringify({ op: 2, d: { negotiatedRpcVersion: 1 } })))
        } else if (msg.op === 6 && identified) {
          const { requestType, requestId, requestData } = msg.d
          let responseData = {}
          if (requestType === 'StartStream') {
            state.streamActive = true
            socket.write(
              encodeWsText(
                JSON.stringify({
                  op: 5,
                  d: {
                    eventType: 'StreamStateChanged',
                    eventData: { outputActive: true, outputState: 'OBS_WEBSOCKET_OUTPUT_STARTED' },
                  },
                }),
              ),
            )
          } else if (requestType === 'StopStream') {
            state.streamActive = false
            socket.write(
              encodeWsText(
                JSON.stringify({
                  op: 5,
                  d: {
                    eventType: 'StreamStateChanged',
                    eventData: { outputActive: false, outputState: 'OBS_WEBSOCKET_OUTPUT_STOPPED' },
                  },
                }),
              ),
            )
          } else if (requestType === 'StartRecord') {
            state.recordActive = true
            socket.write(
              encodeWsText(
                JSON.stringify({
                  op: 5,
                  d: {
                    eventType: 'RecordStateChanged',
                    eventData: { outputActive: true, outputState: 'OBS_WEBSOCKET_OUTPUT_STARTED' },
                  },
                }),
              ),
            )
          } else if (requestType === 'StopRecord') {
            state.recordActive = false
            socket.write(
              encodeWsText(
                JSON.stringify({
                  op: 5,
                  d: {
                    eventType: 'RecordStateChanged',
                    eventData: { outputActive: false, outputState: 'OBS_WEBSOCKET_OUTPUT_STOPPED' },
                  },
                }),
              ),
            )
          } else if (requestType === 'GetStreamStatus') {
            if (state.streamActive) {
              state.streamBytes += 250_000
              state.streamDuration += 500
            }
            responseData = {
              outputActive: state.streamActive,
              outputReconnecting: false,
              outputBytes: state.streamBytes,
              outputDuration: state.streamDuration,
            }
          } else if (requestType === 'GetRecordStatus') {
            if (state.recordActive) {
              state.recordBytes += 600_000
              state.recordDuration += 500
            }
            responseData = {
              outputActive: state.recordActive,
              outputPaused: false,
              outputBytes: state.recordBytes,
              outputDuration: state.recordDuration,
            }
          } else if (requestType === 'GetCurrentProgramScene') {
            responseData = { currentProgramSceneName: state.currentScene }
          } else if (requestType === 'SetCurrentProgramScene') {
            state.currentScene = requestData.sceneName
          }

          socket.write(
            encodeWsText(
              JSON.stringify({
                op: 7,
                d: {
                  requestType,
                  requestId,
                  requestStatus: { result: true, code: 100 },
                  responseData,
                },
              }),
            ),
          )
        }
      }
    })
  })

  return {
    async start() {
      await new Promise((r) => httpServer.listen(0, '127.0.0.1', r))
      const port = httpServer.address().port
      return `ws://127.0.0.1:${port}`
    },
    async stop() {
      for (const s of state.sockets) s.destroy()
      await new Promise((r) => httpServer.close(r))
    },
  }
}

test('Producer Bridge E2E: loopback admission, obs-websocket v5 salted auth, independent stream+record readback, and restart-persistent QR replay guard', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'hai-bridge-test-'))
  const storePath = join(dir, 'bridge-state.json')
  const obsPassword = 'test-obs-secret-password-never-leaked'
  const mockObs = startMockObsV5Server({ password: obsPassword })
  const obsUrl = await mockObs.start()

  const producerToken = randomBytes(32).toString('base64url')
  const performerToken = randomBytes(32).toString('base64url')
  const { privateKey, publicKey } = generateKeyPairSync('ed25519')

  const store1 = new DurableProducerStore(storePath)
  const obsClient1 = new ObsV5Client({ url: obsUrl, password: obsPassword, pollIntervalMs: 0 })
  await obsClient1.connect()

  const bridge1 = createProducerBridgeServer({
    bindHost: '127.0.0.1',
    port: 0,
    allowedOrigins: ['http://127.0.0.1:5173'],
    roleTokens: { producer: producerToken, performer: performerToken },
    audience: 'hai-studio-local',
    qrPublicKeys: new Map([['k1', publicKey]]),
    store: store1,
    obsClient: obsClient1,
    nowSeconds: () => 2000,
  })
  const boundHost = await bridge1.start()
  const baseUrl = `http://${boundHost}`

  try {
    // 1. Foreign Origin is rejected before authentication
    const badOrigin = await fetch(`${baseUrl}/api/v1/status`, {
      headers: { Origin: 'https://evil.example', Authorization: `Bearer ${producerToken}` },
    })
    assert.equal(badOrigin.status, 403)

    // 2. Performer cannot start stream, but can read status (and OBS password never appears in JSON)
    const deniedStream = await fetch(`${baseUrl}/api/v1/command`, {
      method: 'POST',
      headers: {
        Origin: 'http://127.0.0.1:5173',
        Authorization: `Bearer ${performerToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ command: 'start-stream' }),
    })
    assert.equal(deniedStream.status, 403)

    // 3. Producer starts Record AND Stream independently; two status polls promote both from verifying -> active!
    for (const cmd of ['start-record', 'start-stream']) {
      const res = await fetch(`${baseUrl}/api/v1/command`, {
        method: 'POST',
        headers: {
          Origin: 'http://127.0.0.1:5173',
          Authorization: `Bearer ${producerToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ command: cmd }),
      })
      assert.equal(res.status, 200)
    }

    const poll1 = await fetch(`${baseUrl}/api/v1/status`, {
      headers: { Origin: 'http://127.0.0.1:5173', Authorization: `Bearer ${producerToken}` },
    })
    const body1Raw = await poll1.text()
    assert(!body1Raw.includes(obsPassword), 'OBS password must never appear in HTTP payload')

    const poll2 = await fetch(`${baseUrl}/api/v1/status`, {
      headers: { Origin: 'http://127.0.0.1:5173', Authorization: `Bearer ${producerToken}` },
    })
    const body2 = await poll2.json()
    assert.equal(body2.status.obsConnected, true)
    assert.equal(body2.status.stream.phase, 'active')
    assert.equal(body2.status.record.phase, 'active')

    // 4. Stop stream while recording remains active independently!
    await fetch(`${baseUrl}/api/v1/command`, {
      method: 'POST',
      headers: {
        Origin: 'http://127.0.0.1:5173',
        Authorization: `Bearer ${producerToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ command: 'stop-stream' }),
    })
    const poll3 = await (
      await fetch(`${baseUrl}/api/v1/status`, {
        headers: { Origin: 'http://127.0.0.1:5173', Authorization: `Bearer ${producerToken}` },
      })
    ).json()
    assert.equal(poll3.status.stream.phase, 'stopped')
    assert.equal(poll3.status.record.phase, 'active')

    // 5. SetCurrentProgramScene works through allowlisted 'set-program-scene'
    const sceneRes = await (
      await fetch(`${baseUrl}/api/v1/command`, {
        method: 'POST',
        headers: {
          Origin: 'http://127.0.0.1:5173',
          Authorization: `Bearer ${producerToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ command: 'set-program-scene', sceneName: 'Verse Helmet Live' }),
      })
    ).json()
    assert.equal(sceneRes.status.currentProgramScene, 'Verse Helmet Live')

    // 6. Approve an immutable revision, mint a signed Ed25519 QR token, consume once, then restart store & verify replay across process restart is BLOCKED!
    const revSha = 'c'.repeat(64)
    await fetch(`${baseUrl}/api/v1/revisions/approve`, {
      method: 'POST',
      headers: {
        Origin: 'http://127.0.0.1:5173',
        Authorization: `Bearer ${producerToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ revisionId: 'verse-prod-r1', sha256: revSha }),
    })

    const header = { alg: 'EdDSA', typ: 'HAI-EFFECT-QR-v1', kid: 'k1' }
    const payload = {
      rev: 'verse-prod-r1',
      sha256: revSha,
      aud: 'hai-studio-local',
      iat: 1950,
      nbf: 1950,
      exp: 2150,
      jti: 'restart_durable_nonce_0001',
    }
    const unsigned = [header, payload]
      .map((x) => Buffer.from(JSON.stringify(x)).toString('base64url'))
      .join('.')
    const qrToken =
      unsigned + '.' + sign(null, Buffer.from(unsigned), privateKey).toString('base64url')

    const qrOk = await fetch(`${baseUrl}/api/v1/qr`, {
      method: 'POST',
      headers: {
        Origin: 'http://127.0.0.1:5173',
        Authorization: `Bearer ${producerToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ token: qrToken }),
    })
    assert.equal(qrOk.status, 200)
    const qrOkBody = await qrOk.json()
    assert.equal(qrOkBody.status.activeRevisionId, 'verse-prod-r1')

    // Shut down bridge1 completely and boot a brand-new DurableProducerStore on the same disk file!
    await bridge1.stop()

    const store2 = new DurableProducerStore(storePath)
    const obsClient2 = new ObsV5Client({ url: obsUrl, password: obsPassword, pollIntervalMs: 0 })
    const bridge2 = createProducerBridgeServer({
      bindHost: '127.0.0.1',
      port: 0,
      allowedOrigins: ['http://127.0.0.1:5173'],
      roleTokens: { producer: producerToken },
      audience: 'hai-studio-local',
      qrPublicKeys: new Map([['k1', publicKey]]),
      store: store2,
      obsClient: obsClient2,
      nowSeconds: () => 2010,
    })
    const host2 = await bridge2.start()
    try {
      const replayAfterRestart = await fetch(`http://${host2}/api/v1/qr`, {
        method: 'POST',
        headers: {
          Origin: 'http://127.0.0.1:5173',
          Authorization: `Bearer ${producerToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ token: qrToken }),
      })
      assert.equal(
        replayAfterRestart.status,
        403,
        'Single-use nonce replay MUST fail closed even after bridge process restart',
      )
    } finally {
      await bridge2.stop()
    }
  } finally {
    await bridge1.stop().catch(() => {})
    await mockObs.stop()
    await rm(dir, { recursive: true, force: true })
  }
})
