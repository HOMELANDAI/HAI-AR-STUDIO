import { verify, KeyObject } from 'node:crypto'
import { allowedCommand } from './admission.mjs'

const ID=/^[A-Za-z0-9_-]{1,96}$/
const HASH=/^[a-f0-9]{64}$/
const NONCE=/^[A-Za-z0-9_-]{16,128}$/
const B64=/^[A-Za-z0-9_-]+$/
const exact=(value,fields)=>value!==null&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).length===fields.length&&fields.every(f=>Object.hasOwn(value,f))
function decode(s){if(!B64.test(s))throw new Error('encoding');const b=Buffer.from(s,'base64url');if(b.toString('base64url')!==s)throw new Error('encoding');return b}

/** Verify a compact signed reference, not a URL or script. The role is server
 * authenticated. No effect activation here. Trusted store.consumeApproved must
 * atomically check immutable published revision/hash, revocation, and insert
 * unique (aud,jti) before returning true; retain nonce until expiry. It must
 * survive process restarts. Production store/key provisioning are NOT supplied. */
export async function verifyEffectQr(token,{role,audience,keys,store,nowSeconds,maxTtlSeconds=300}){
  try{
    if(!allowedCommand(role,'select-approved-revision')||typeof token!=='string'||token.length>4096||typeof audience!=='string'||!ID.test(audience)||
       !Number.isSafeInteger(nowSeconds)||nowSeconds<0||!Number.isSafeInteger(maxTtlSeconds)||maxTtlSeconds<1||maxTtlSeconds>300)return null
    const segments=token.split('.');if(segments.length!==3)return null
    const [h,p,s]=segments
    const header=JSON.parse(decode(h).toString('utf8'))
    // Constrained legacy RFC 8037 EdDSA profile. New JOSE profiles may instead
    // version an explicitly Ed25519 alg; do not negotiate algorithms from QR.
    if(!exact(header,['alg','typ','kid'])||header.alg!=='EdDSA'||header.typ!=='HAI-EFFECT-QR-v1'||typeof header.kid!=='string'||!ID.test(header.kid))return null
    const key=keys.get(header.kid)
    if(!(key instanceof KeyObject)||key.type!=='public'||key.asymmetricKeyType!=='ed25519')return null
    const sig=decode(s);if(sig.length!==64||!verify(null,Buffer.from(h+'.'+p,'ascii'),key,sig))return null
    const payload=JSON.parse(decode(p).toString('utf8'))
    if(!exact(payload,['rev','sha256','aud','iat','nbf','exp','jti'])||typeof payload.rev!=='string'||!ID.test(payload.rev)||
      typeof payload.sha256!=='string'||!HASH.test(payload.sha256)||payload.aud!==audience||typeof payload.jti!=='string'||!NONCE.test(payload.jti)||
      ![payload.iat,payload.nbf,payload.exp].every(Number.isSafeInteger)||payload.iat<0||payload.nbf<payload.iat||payload.nbf>nowSeconds||payload.exp<=nowSeconds||
      payload.exp<=payload.nbf||payload.exp-payload.iat>maxTtlSeconds)return null
    const approved=Object.freeze({...payload,kid:header.kid})
    return await store.consumeApproved(approved)===true?Object.freeze({revisionId:payload.rev,sha256:payload.sha256}):null
  }catch{return null}
}
