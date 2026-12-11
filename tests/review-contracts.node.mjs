import test from 'node:test'
import { TimingWindow } from '../.review-test-build/program/metrics.js'
import assert from 'node:assert/strict'
import { generateKeyPairSync,sign,randomBytes } from 'node:crypto'
import { canonicalPoseMeters,containedViewport } from '../.review-test-build/tracking/canonicalPose.js'
import { usableResult } from '../.review-test-build/camera/frameCoherence.js'
import { newOutput,observeEvent,observePoll,visiblePhase,OBS_REQUESTS } from '../.review-test-build/production/obsOutputState.js'
import { allowLocalUpgrade,tokenMatches,allowedCommand } from '../services/producer-bridge/admission.mjs'
import { verifyEffectQr } from '../services/producer-bridge/effectQr.mjs'

const matrix=(data)=>({rows:4,columns:4,data})
const identity=[1,0,0,0,0,1,0,0,0,0,1,0,2,4,-65,1]
test('column-major canonical cm -> meter basis conversion, not asset scale x100',()=>{
  const result=canonicalPoseMeters(matrix(identity));assert.deepEqual(result.slice(12),[.02,.04,-.65,1]);assert.deepEqual(result.slice(0,12),identity.slice(0,12));assert.equal(identity[14],-65)
})
test('reject reflected, transposed, NaN, nonuniform, behind-camera or missing matrices',()=>{
  for(const [index,value] of [[0,-1],[3,4],[8,NaN],[5,2],[14,65],[15,0]]){const bad=identity.slice();bad[index]=value;assert.equal(canonicalPoseMeters(matrix(bad)),null)}assert.equal(canonicalPoseMeters(undefined),null)
})
test('preserve actual plate aspect for landscape and portrait output',()=>{
  assert.deepEqual(containedViewport(1920,1080,640,480),{x:240,y:0,width:1440,height:1080});assert.deepEqual(containedViewport(1080,1920,1920,1080),{x:0,y:656,width:1080,height:608});assert.throws(()=>containedViewport(0,1,1,1))
})
const frame={generation:1,sequence:7,sampledAtMs:100,width:640,height:480}
const paired={frame,completedAtMs:125,value:'pose'}
test('exact coherent sample accepted; lost result remains null',()=>{assert.equal(usableResult(frame,paired,126,250),'pose');assert.equal(usableResult(frame,{...paired,value:null},126,250),null)})
test('reject out-of-order, old session, wrong resolution, future and stale samples',()=>{
  for(const f of [{...frame,sequence:6},{...frame,generation:0},{...frame,width:320},{...frame,sampledAtMs:99}])assert.equal(usableResult(frame,{...paired,frame:f},126,250),null)
  assert.equal(usableResult(frame,paired,124,250),null);assert.equal(usableResult(frame,paired,351,250),null)
})
const sample=(bytes,duration,extra={})=>({outputActive:true,outputBytes:bytes,outputDuration:duration,outputReconnecting:false,outputPaused:false,...extra})
const poll=(s,kind,now,bytes,duration,extra={})=>observePoll(s,kind,s.epoch,s.eventRevision,sample(bytes,duration,extra),now)
test('v5 exact request names',()=>{assert.equal(OBS_REQUESTS.stream.start,'StartStream');assert.equal(OBS_REQUESTS.record.start,'StartRecord');assert.equal(OBS_REQUESTS.record.stop,'StopRecord')})
test('already-running attach and start event both require subsequent progress',()=>{
  let a=newOutput(1);a=poll(a,'stream',100,10,10);assert.equal(a.phase,'verifying');a=poll(a,'stream',1100,20,1000);assert.equal(a.phase,'active');a=observeEvent(a,1,'OBS_WEBSOCKET_OUTPUT_STARTED',1200);assert.equal(a.phase,'verifying')
})
test('stream reconnect does not stop record; record pause does not stop stream',()=>{
  let s=poll(poll(newOutput(2),'stream',0,0,0),'stream',1000,100,1000);let r=poll(poll(newOutput(2),'record',0,0,0),'record',1000,200,1000);
  s=observeEvent(s,2,'OBS_WEBSOCKET_OUTPUT_RECONNECTING',1100);assert.equal(visiblePhase(s,1200),'reconnecting');assert.equal(visiblePhase(r,1200),'active');r=poll(r,'record',2000,200,1000,{outputPaused:true});assert.equal(r.phase,'paused')
})
test('event revision and connection epoch reject delayed polls',()=>{
  const s=observeEvent(newOutput(3),3,'OBS_WEBSOCKET_OUTPUT_STOPPED',100);assert.equal(observePoll(s,'stream',3,0,sample(10,10),101),s);assert.equal(observePoll(s,'stream',2,1,sample(10,10),101),s)
})
test('stalls, expired polls, invalid status and reset counters fail closed',()=>{
  let s=poll(poll(newOutput(1),'record',0,0,0),'record',1000,100,1000);assert.equal(visiblePhase(s,5000),'unknown');s=poll(s,'record',2000,100,2000);assert.equal(s.phase,'stalled');s=poll(s,'record',3000,1,10);assert.equal(s.phase,'verifying');s=poll(s,'record',4000,3,1000);assert.equal(s.phase,'active');s=poll(s,'record',5000,NaN,2000);assert.equal(s.phase,'unknown')
})
const cfg={expectedHost:'127.0.0.1:5173',allowedOrigins:['http://127.0.0.1:5173']}
const conn={host:cfg.expectedHost,origin:cfg.allowedOrigins[0],remoteAddress:'127.0.0.1'}
test('local admission rejects foreign origin, DNS rebinding, missing origin, and remote peers',()=>{
  assert(allowLocalUpgrade(conn,cfg));for(const c of [{...conn,host:'evil.example'},{...conn,origin:'https://evil.example'},{...conn,origin:undefined},{...conn,remoteAddress:'192.168.0.9'}])assert(!allowLocalUpgrade(c,cfg))
})
test('constant-time token comparison and command role allowlist',()=>{
  const token=randomBytes(32).toString('base64url');assert(tokenMatches(token,token));assert(!tokenMatches(token,'bad'));assert(!allowedCommand('performer','start-stream'));assert(allowedCommand('producer','start-stream'));assert(!allowedCommand('producer','StartStream'));assert(!allowedCommand('__proto__','status'))
})
const {privateKey,publicKey}=generateKeyPairSync('ed25519')
const payload={rev:'verse-v1',sha256:'a'.repeat(64),aud:'studio-a',iat:100,nbf:100,exp:200,jti:'unique_test_nonce_1'}
const makeToken=(p=payload,h={alg:'EdDSA',typ:'HAI-EFFECT-QR-v1',kid:'test-key'})=>{const unsigned=[h,p].map(x=>Buffer.from(JSON.stringify(x)).toString('base64url')).join('.');return unsigned+'.'+sign(null,Buffer.from(unsigned),privateKey).toString('base64url')}
function options(){const used=new Set();return {role:'producer',audience:'studio-a',keys:new Map([['test-key',publicKey]]),nowSeconds:150,store:{async consumeApproved(p){if(p.rev!=='verse-v1'||p.sha256!==payload.sha256||used.has(p.jti))return false;used.add(p.jti);return true}}}}
test('signed approved revision returns reference only; replay rejected',async()=>{const opts=options();assert.deepEqual(await verifyEffectQr(makeToken(),opts),{revisionId:'verse-v1',sha256:payload.sha256});assert.equal(await verifyEffectQr(makeToken(),opts),null)})
test('reject tampering, expiry, wrong audience, unapproved rev, wrong role, algorithm downgrade and arbitrary URL',async()=>{
  const t=makeToken();const parts=t.split('.');parts[1]=Buffer.from(JSON.stringify({...payload,rev:'other'})).toString('base64url');assert.equal(await verifyEffectQr(parts.join('.'),options()),null)
  for(const p of [{...payload,exp:150},{...payload,aud:'other'},{...payload,rev:'unknown'},{...payload,url:'https://example.com'},{...payload,nbf:151},{...payload,exp:900}])assert.equal(await verifyEffectQr(makeToken(p),options()),null)
  assert.equal(await verifyEffectQr(t,{...options(),role:'performer'}),null);assert.equal(await verifyEffectQr(makeToken(payload,{alg:'none',typ:'HAI-EFFECT-QR-v1',kid:'test-key'}),options()),null)
  assert.equal(await verifyEffectQr(t,{...options(),store:{async consumeApproved(){return false}}}),null)
})

test('stopping event cannot be promoted to live by residual output progress',()=>{let s=observeEvent(newOutput(1),1,'OBS_WEBSOCKET_OUTPUT_STOPPING',1);s=poll(s,'stream',2,10,10);s=poll(s,'stream',3,20,20);assert.equal(s.phase,'stopping');s=poll(s,'stream',4,20,20,{outputActive:false});assert.equal(s.phase,'stopped')})

test('bounded timing window rejects invalid durations and clears',()=>{const w=new TimingWindow(3);for(const n of [NaN,-1,1,2,3,4])w.add(n);assert.deepEqual(w.summary(),{n:3,p50:3,p95:4,p99:4});w.clear();assert.equal(w.summary().p95,null)})
