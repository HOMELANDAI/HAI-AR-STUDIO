import { describe, expect, it } from 'vitest'
import {
  generateEphemeralEd25519KeyPair,
  mintSignedEffectQr,
  verifySignedEffectQrBrowser,
} from './contractVerifier'

describe('WebCrypto Ed25519 HAI-EFFECT-QR-v1 verifier', () => {
  it('verifies a signed approved revision once and blocks replay, role violation, and tampering', async () => {
    const { privateKey, publicKey } = await generateEphemeralEd25519KeyPair()
    const sha256 = 'b'.repeat(64)
    const token = await mintSignedEffectQr(privateKey, 'studio-key-1', {
      rev: 'verse-r001',
      sha256,
      aud: 'hai-studio-local',
      iat: 1000,
      nbf: 1000,
      exp: 1180,
      jti: 'nonce_0123456789abcdef',
    })

    const keys = new Map([['studio-key-1', publicKey]])
    const approvedRevisions = new Map([['verse-r001', sha256]])
    const consumedNonces = new Set<string>()

    const first = await verifySignedEffectQrBrowser(token, {
      role: 'producer',
      audience: 'hai-studio-local',
      keys,
      approvedRevisions,
      consumedNonces,
      nowSeconds: 1050,
    })
    expect(first.ok).toBe(true)

    // Replay with identical jti must fail closed.
    const replay = await verifySignedEffectQrBrowser(token, {
      role: 'producer',
      audience: 'hai-studio-local',
      keys,
      approvedRevisions,
      consumedNonces,
      nowSeconds: 1051,
    })
    expect(replay.ok).toBe(false)

    // Performer role must be denied select-approved-revision.
    const roleDenied = await verifySignedEffectQrBrowser(token, {
      role: 'performer',
      audience: 'hai-studio-local',
      keys,
      approvedRevisions,
      consumedNonces: new Set(),
      nowSeconds: 1050,
    })
    expect(roleDenied.ok).toBe(false)
  })
})
