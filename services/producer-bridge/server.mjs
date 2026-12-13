import { createPublicKey, randomBytes } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { allowedCommand, allowLocalUpgrade, tokenMatches } from './admission.mjs'
import { DurableProducerStore } from './durableStore.mjs'
import { verifyEffectQr } from './effectQr.mjs'
import { ObsV5Client } from './obsV5Client.mjs'

const MAX_BODY_BYTES = 16_384

function readJsonBody(req) {
  return new Promise((resolveBody, rejectBody) => {
    const chunks = []
    let total = 0
    req.on('data', (chunk) => {
      total += chunk.length
      if (total > MAX_BODY_BYTES) {
        rejectBody(new Error('Payload too large'))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8')
        resolveBody(raw ? JSON.parse(raw) : {})
      } catch {
        rejectBody(new Error('Invalid JSON body'))
      }
    })
    req.on('error', rejectBody)
  })
}

function sendJson(res, statusCode, body, allowedOrigin) {
  const payload = JSON.stringify(body)
  const headers = {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  }
  if (allowedOrigin) {
    headers['Access-Control-Allow-Origin'] = allowedOrigin
    headers['Access-Control-Allow-Headers'] = 'Authorization, Content-Type'
    headers['Access-Control-Allow-Methods'] = 'GET, POST, OPTIONS'
    headers['Vary'] = 'Origin'
  }
  res.writeHead(statusCode, headers)
  res.end(payload)
}

/**
 * Creates the private loopback Producer Bridge HTTP server (ADR-004, ADR-009, R-F1, R-F2).
 *
 * - Refuses to bind to any non-loopback interface (`127.0.0.1` only).
 * - Enforces exact `Host`, `Origin`, loopback `remoteAddress`, constant-time
 *   43-char session bearer token authentication, and server-bound role allowlists.
 * - Keeps `OBS_WEBSOCKET_PASSWORD` exclusively inside `ObsV5Client` on the server.
 */
export function createProducerBridgeServer({
  bindHost = '127.0.0.1',
  port = 8787,
  allowedOrigins = ['http://127.0.0.1:5173', 'http://127.0.0.1:4173', 'http://localhost:5173'],
  roleTokens = {}, // { producer?: string, operator?: string, performer?: string }
  audience = 'hai-studio-local',
  qrPublicKeys = new Map(), // Map<kid, KeyObject>
  store,
  obsClient,
  nowSeconds = () => Math.floor(Date.now() / 1000),
}) {
  if (bindHost !== '127.0.0.1') {
    throw new Error('Producer bridge must bind strictly to 127.0.0.1 loopback (R-F1).')
  }
  if (!(store instanceof DurableProducerStore)) {
    throw new Error('Producer bridge requires a DurableProducerStore instance.')
  }
  if (!(obsClient instanceof ObsV5Client)) {
    throw new Error('Producer bridge requires an ObsV5Client instance.')
  }

  let expectedHost = `${bindHost}:${port}`

  const resolveRole = (authHeader) => {
    if (typeof authHeader !== 'string' || !authHeader.startsWith('Bearer ')) return null
    const candidate = authHeader.slice('Bearer '.length).trim()
    for (const role of ['producer', 'operator', 'performer']) {
      const expected = roleTokens[role]
      if (typeof expected === 'string' && tokenMatches(candidate, expected)) {
        return role
      }
    }
    return null
  }

  const buildPublicStatus = async (role) => {
    const [storeSnap] = await Promise.all([store.snapshot()])
    const obs = obsClient.getStatus()
    return {
      bridge: 'authenticated',
      role,
      audience,
      activeRevisionId: storeSnap.activeRevisionId,
      approvedRevisionIds: Object.entries(storeSnap.approvedRevisions)
        .filter(([, v]) => !v.revoked)
        .map(([k]) => k),
      obsConnected: obs.obsConnected,
      currentProgramScene: obs.currentProgramScene,
      obsError: obs.lastError,
      stream: obs.stream,
      record: obs.record,
    }
  }

  const server = createServer(async (req, res) => {
    const host = req.headers.host
    const origin = req.headers.origin
    const remoteAddress = req.socket.remoteAddress ?? ''

    if (!allowLocalUpgrade({ host, origin, remoteAddress }, { expectedHost, allowedOrigins })) {
      await store.appendAudit({
        role: 'unauthenticated',
        action: 'http-admission',
        outcome: 'denied-origin-or-host',
      })
      sendJson(res, 403, { ok: false, error: 'Forbidden origin, host, or non-loopback peer.' }, null)
      return
    }

    if (req.method === 'OPTIONS') {
      sendJson(res, 204, {}, origin)
      return
    }

    const role = resolveRole(req.headers.authorization)
    if (!role) {
      await store.appendAudit({
        role: 'unauthenticated',
        action: 'bearer-auth',
        outcome: 'denied-invalid-token',
      })
      sendJson(res, 401, { ok: false, error: 'Missing or invalid session token.' }, origin)
      return
    }

    const url = new URL(req.url ?? '/', `http://${expectedHost}`)

    try {
      if (req.method === 'GET' && url.pathname === '/api/v1/status') {
        if (!allowedCommand(role, 'status')) {
          sendJson(res, 403, { ok: false, error: 'Role denied.' }, origin)
          return
        }
        if (obsClient.isIdentified) {
          await obsClient.pollNow()
        }
        sendJson(res, 200, { ok: true, status: await buildPublicStatus(role) }, origin)
        return
      }

      if (req.method === 'POST' && url.pathname === '/api/v1/revisions/approve') {
        if (role !== 'producer') {
          await store.appendAudit({ role, action: 'approve-revision', outcome: 'denied-role' })
          sendJson(res, 403, { ok: false, error: 'Only producer role may register approved revisions.' }, origin)
          return
        }
        const body = await readJsonBody(req)
        await store.approveRevision({
          revisionId: body.revisionId,
          sha256: body.sha256,
          nowSeconds: nowSeconds(),
        })
        await store.appendAudit({
          role,
          action: 'approve-revision',
          outcome: 'approved',
          detail: String(body.revisionId ?? ''),
        })
        sendJson(res, 200, { ok: true, status: await buildPublicStatus(role) }, origin)
        return
      }

      if (req.method === 'POST' && url.pathname === '/api/v1/command') {
        const body = await readJsonBody(req)
        const command = body?.command
        if (!allowedCommand(role, command)) {
          await store.appendAudit({
            role,
            action: String(command ?? 'unknown'),
            outcome: 'denied-command-or-role',
          })
          sendJson(res, 403, { ok: false, error: 'Command not permitted for role.' }, origin)
          return
        }

        if (command === 'disable-effect') {
          await store.setActiveRevision(null)
          await store.appendAudit({ role, action: command, outcome: 'ok' })
          sendJson(res, 200, { ok: true, status: await buildPublicStatus(role) }, origin)
          return
        }

        if (command === 'select-approved-revision') {
          const ok = await store.setActiveRevision(String(body?.revisionId ?? ''))
          await store.appendAudit({
            role,
            action: command,
            outcome: ok ? 'ok' : 'rejected-unapproved',
            detail: String(body?.revisionId ?? ''),
          })
          if (!ok) {
            sendJson(res, 400, { ok: false, error: 'Revision is not approved or was revoked.' }, origin)
            return
          }
          sendJson(res, 200, { ok: true, status: await buildPublicStatus(role) }, origin)
          return
        }

        if (!obsClient.isIdentified) {
          const connected = await obsClient.connect()
          if (!connected) {
            await store.appendAudit({ role, action: command, outcome: 'obs-unreachable' })
            sendJson(
              res,
              503,
              { ok: false, error: 'OBS WebSocket v5 is not reachable.', status: await buildPublicStatus(role) },
              origin,
            )
            return
          }
        }

        await obsClient.executeAllowlistedCommand(command, body)
        await store.appendAudit({ role, action: command, outcome: 'dispatched-readback' })
        sendJson(res, 200, { ok: true, status: await buildPublicStatus(role) }, origin)
        return
      }

      if (req.method === 'POST' && url.pathname === '/api/v1/qr') {
        if (!allowedCommand(role, 'select-approved-revision')) {
          await store.appendAudit({ role, action: 'qr-activate', outcome: 'denied-role' })
          sendJson(res, 403, { ok: false, error: 'Role denied for QR revision selection.' }, origin)
          return
        }
        const body = await readJsonBody(req)
        const nowSec = nowSeconds()
        const verified = await verifyEffectQr(body?.token, {
          role,
          audience,
          keys: qrPublicKeys,
          store: store.forVerification(nowSec),
          nowSeconds: nowSec,
        })
        await store.appendAudit({
          role,
          action: 'qr-activate',
          outcome: verified ? 'accepted' : 'rejected',
          detail: verified ? verified.revisionId : 'invalid-expired-or-replayed',
        })
        if (!verified) {
          sendJson(res, 403, { ok: false, error: 'Signed QR rejected (invalid, unapproved, expired, or replayed).' }, origin)
          return
        }
        sendJson(
          res,
          200,
          { ok: true, activated: verified, status: await buildPublicStatus(role) },
          origin,
        )
        return
      }

      sendJson(res, 404, { ok: false, error: 'Not found.' }, origin)
    } catch (err) {
      await store.appendAudit({
        role,
        action: 'request-error',
        outcome: 'error',
        detail: err instanceof Error ? err.message : 'failure',
      })
      sendJson(
        res,
        400,
        { ok: false, error: err instanceof Error ? err.message : 'Request failed.' },
        origin,
      )
    }
  })

  return {
    server,
    async start() {
      await new Promise((resolveListen, rejectListen) => {
        server.once('error', rejectListen)
        server.listen(port, bindHost, () => {
          const addr = server.address()
          if (addr && typeof addr === 'object') {
            expectedHost = `${bindHost}:${addr.port}`
          }
          resolveListen()
        })
      })
      return expectedHost
    },
    async stop() {
      obsClient.disconnect()
      await new Promise((resolveClose) => server.close(() => resolveClose()))
    },
  }
}

// CLI entrypoint when invoked via `npm run bridge`
const isDirectMain =
  process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))

if (isDirectMain) {
  const port = Number(process.env.HAI_BRIDGE_PORT ?? '8787')
  const storePath = resolve(
    process.cwd(),
    process.env.HAI_BRIDGE_STORE_PATH ?? '.cache/producer-bridge-state.json',
  )
  const obsUrl = process.env.OBS_WEBSOCKET_URL ?? 'ws://127.0.0.1:4455'
  const obsPassword = process.env.OBS_WEBSOCKET_PASSWORD ?? ''

  const producerToken =
    process.env.HAI_PRODUCER_TOKEN || randomBytes(32).toString('base64url')
  const operatorToken = process.env.HAI_OPERATOR_TOKEN
  const performerToken = process.env.HAI_PERFORMER_TOKEN

  const qrPublicKeys = new Map()
  if (process.env.HAI_QR_PUBLIC_KEYS_JSON) {
    const rawKeys = JSON.parse(await readFile(process.env.HAI_QR_PUBLIC_KEYS_JSON, 'utf8'))
    for (const [kid, pem] of Object.entries(rawKeys)) {
      qrPublicKeys.set(kid, createPublicKey(String(pem)))
    }
  }

  const store = new DurableProducerStore(storePath)
  const obsClient = new ObsV5Client({ url: obsUrl, password: obsPassword })
  const bridge = createProducerBridgeServer({
    bindHost: '127.0.0.1',
    port,
    roleTokens: {
      producer: producerToken,
      ...(operatorToken ? { operator: operatorToken } : {}),
      ...(performerToken ? { performer: performerToken } : {}),
    },
    qrPublicKeys,
    store,
    obsClient,
  })

  const boundHost = await bridge.start()
  void obsClient.connect().catch(() => false)
  console.log(`HAI Producer Bridge listening strictly on http://${boundHost}`)
  if (!process.env.HAI_PRODUCER_TOKEN) {
    console.log(
      `Generated ephemeral 43-char HAI_PRODUCER_TOKEN for this local session: ${producerToken}`,
    )
  }

  const shutdown = async () => {
    await bridge.stop()
    process.exit(0)
  }
  process.on('SIGINT', shutdown)
  process.on('SIGTERM', shutdown)
}
