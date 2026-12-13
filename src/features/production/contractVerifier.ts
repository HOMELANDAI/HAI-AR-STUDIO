/**
 * Browser-side WebCrypto Ed25519 QR Token Verifier matching
 * `services/producer-bridge/effectQr.mjs` (HAI-EFFECT-QR-v1, ADR-009, R-F2).
 *
 * Used strictly in the Studio's local Contract & Security Diagnostics Lab to
 * exercise real Ed25519 signature verification, audience/TTL checks, role
 * allowlisting, and single-use `(aud, jti)` nonce replay rejection in-browser.
 * Never claims an active network listener or live OBS connection.
 */

export type ProducerRole = 'performer' | 'operator' | 'producer'

const ID = /^[A-Za-z0-9_-]{1,96}$/
const HASH = /^[a-f0-9]{64}$/
const NONCE = /^[A-Za-z0-9_-]{16,128}$/
const B64 = /^[A-Za-z0-9_-]+$/

const ROLE_PERMISSIONS: Readonly<Record<ProducerRole, ReadonlySet<string>>> = {
  performer: new Set(['status', 'disable-effect']),
  operator: new Set(['status', 'disable-effect', 'select-approved-revision']),
  producer: new Set([
    'status',
    'disable-effect',
    'select-approved-revision',
    'start-record',
    'stop-record',
    'start-stream',
    'stop-stream',
  ]),
}

export function browserAllowedCommand(role: string, command: string): boolean {
  return (
    Object.hasOwn(ROLE_PERMISSIONS, role) &&
    ROLE_PERMISSIONS[role as ProducerRole].has(command)
  )
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = ''
  for (const b of bytes) binary += String.fromCharCode(b)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function fromBase64Url(input: string): Uint8Array {
  if (!B64.test(input)) throw new Error('Invalid base64url characters')
  const padded = input.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((input.length + 3) % 4)
  const binary = atob(padded)
  const out = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i)
  if (toBase64Url(out) !== input) throw new Error('Non-canonical base64url encoding')
  return out
}

function exactKeys(value: unknown, fields: readonly string[]): value is Record<string, unknown> {
  return (
    value !== null &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    Object.keys(value).length === fields.length &&
    fields.every((f) => Object.hasOwn(value, f))
  )
}

export type SignedQrPayload = Readonly<{
  rev: string
  sha256: string
  aud: string
  iat: number
  nbf: number
  exp: number
  jti: string
}>

export type QrVerificationOutcome =
  | Readonly<{ ok: true; revisionId: string; sha256: string; jti: string }>
  | Readonly<{ ok: false; reason: string }>

export async function generateEphemeralEd25519KeyPair(): Promise<CryptoKeyPair> {
  return (await crypto.subtle.generateKey({ name: 'Ed25519' }, false, [
    'sign',
    'verify',
  ])) as CryptoKeyPair
}

export async function mintSignedEffectQr(
  privateKey: CryptoKey,
  kid: string,
  payload: SignedQrPayload,
): Promise<string> {
  const header = { alg: 'EdDSA', typ: 'HAI-EFFECT-QR-v1', kid }
  const enc = new TextEncoder()
  const h = toBase64Url(enc.encode(JSON.stringify(header)))
  const p = toBase64Url(enc.encode(JSON.stringify(payload)))
  const signingInput = enc.encode(`${h}.${p}`)
  const sig = await crypto.subtle.sign({ name: 'Ed25519' }, privateKey, signingInput)
  return `${h}.${p}.${toBase64Url(new Uint8Array(sig))}`
}

export async function verifySignedEffectQrBrowser(
  token: string,
  options: {
    role: string
    audience: string
    keys: ReadonlyMap<string, CryptoKey>
    approvedRevisions: ReadonlyMap<string, string> // revisionId -> sha256
    consumedNonces: Set<string> // `${aud}:${jti}`
    nowSeconds: number
    maxTtlSeconds?: number
  },
): Promise<QrVerificationOutcome> {
  const maxTtl = options.maxTtlSeconds ?? 300
  if (!browserAllowedCommand(options.role, 'select-approved-revision')) {
    return { ok: false, reason: `Role '${options.role}' is not authorized for select-approved-revision.` }
  }
  if (!token || token.length > 4096) {
    return { ok: false, reason: 'Malformed or oversized QR payload.' }
  }
  const parts = token.split('.')
  if (parts.length !== 3) {
    return { ok: false, reason: 'Expected 3 compact JWS segments (header.payload.signature).' }
  }

  try {
    const dec = new TextDecoder()
    const header: unknown = JSON.parse(dec.decode(fromBase64Url(parts[0])))
    if (
      !exactKeys(header, ['alg', 'typ', 'kid']) ||
      header.alg !== 'EdDSA' ||
      header.typ !== 'HAI-EFFECT-QR-v1' ||
      typeof header.kid !== 'string' ||
      !ID.test(header.kid)
    ) {
      return { ok: false, reason: 'Rejected JWS header (requires exact EdDSA / HAI-EFFECT-QR-v1 / kid).' }
    }
    const pubKey = options.keys.get(header.kid)
    if (!pubKey) {
      return { ok: false, reason: `Unknown key identifier '${header.kid}'.` }
    }

    const sigBytes = fromBase64Url(parts[2])
    if (sigBytes.byteLength !== 64) {
      return { ok: false, reason: 'Invalid Ed25519 signature byte length.' }
    }
    const sigValid = await crypto.subtle.verify(
      { name: 'Ed25519' },
      pubKey,
      sigBytes as Uint8Array<ArrayBuffer>,
      new TextEncoder().encode(`${parts[0]}.${parts[1]}`),
    )
    if (!sigValid) {
      return { ok: false, reason: 'Cryptographic Ed25519 signature verification failed (tampered payload).' }
    }

    const payload: unknown = JSON.parse(dec.decode(fromBase64Url(parts[1])))
    if (
      !exactKeys(payload, ['rev', 'sha256', 'aud', 'iat', 'nbf', 'exp', 'jti']) ||
      typeof payload.rev !== 'string' ||
      !ID.test(payload.rev) ||
      typeof payload.sha256 !== 'string' ||
      !HASH.test(payload.sha256) ||
      typeof payload.aud !== 'string' ||
      typeof payload.jti !== 'string' ||
      !NONCE.test(payload.jti) ||
      ![payload.iat, payload.nbf, payload.exp].every(Number.isSafeInteger)
    ) {
      return { ok: false, reason: 'Payload schema violation (arbitrary URLs or extra fields forbidden).' }
    }

    if (payload.aud !== options.audience) {
      return { ok: false, reason: `Audience mismatch (expected '${options.audience}', got '${payload.aud}').` }
    }
    const iat = payload.iat as number
    const nbf = payload.nbf as number
    const exp = payload.exp as number
    if (
      iat < 0 ||
      nbf < iat ||
      nbf > options.nowSeconds ||
      exp <= options.nowSeconds ||
      exp <= nbf ||
      exp - iat > maxTtl
    ) {
      return { ok: false, reason: 'Token expired, not yet valid, or exceeds maximum 300s TTL.' }
    }

    const expectedHash = options.approvedRevisions.get(payload.rev)
    if (!expectedHash || expectedHash !== payload.sha256) {
      return { ok: false, reason: `Revision '${payload.rev}' is not in the approved vault or SHA-256 mismatched.` }
    }

    const nonceKey = `${payload.aud}:${payload.jti}`
    if (options.consumedNonces.has(nonceKey)) {
      return { ok: false, reason: `Replay blocked: single-use nonce '${payload.jti}' already consumed.` }
    }
    options.consumedNonces.add(nonceKey)

    return {
      ok: true,
      revisionId: payload.rev,
      sha256: payload.sha256,
      jti: payload.jti,
    }
  } catch {
    return { ok: false, reason: 'Encoding or JSON parse failure during token verification.' }
  }
}
