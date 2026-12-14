/** Pure v5 readback policy. This module does not connect to or control OBS. */
export type OutputKind = 'stream'|'record'
export type OutputPhase = 'unknown'|'stopped'|'starting'|'stopping'|'reconnecting'|'paused'|'verifying'|'active'|'stalled'
export type Poll = { outputActive:boolean; outputBytes:number; outputDuration:number; outputReconnecting?:boolean; outputPaused?:boolean }
export type OutputView = { phase:OutputPhase; lastPollMs:number|null; lastEventMs:number|null; bytes:number|null; duration:number|null; progressAtMs:number|null; epoch:number; eventRevision:number }
export const OBS_REQUESTS = Object.freeze({ stream:{start:'StartStream',stop:'StopStream',status:'GetStreamStatus'},record:{start:'StartRecord',stop:'StopRecord',status:'GetRecordStatus'} } as const)
export const newOutput = (epoch:number,eventRevision=0):OutputView => ({phase:'unknown',lastPollMs:null,lastEventMs:null,bytes:null,duration:null,progressAtMs:null,epoch,eventRevision})

// Bridge tags every request with connection epoch AND revision at request time.
// A reply to a poll issued before a more recent event cannot revive old state.
export function observeEvent(s:OutputView,epoch:number,state:string,now:number):OutputView {
  if(epoch!==s.epoch || !Number.isFinite(now) || (s.lastPollMs!==null&&now<s.lastPollMs) || (s.lastEventMs!==null&&now<s.lastEventMs)) return s
  const phase:OutputPhase = ({
    OBS_WEBSOCKET_OUTPUT_STARTED:'verifying', OBS_WEBSOCKET_OUTPUT_STARTING:'starting',
    OBS_WEBSOCKET_OUTPUT_STOPPED:'stopped', OBS_WEBSOCKET_OUTPUT_STOPPING:'stopping',
    OBS_WEBSOCKET_OUTPUT_RECONNECTING:'reconnecting', OBS_WEBSOCKET_OUTPUT_RECONNECTED:'verifying',
    OBS_WEBSOCKET_OUTPUT_PAUSED:'paused', OBS_WEBSOCKET_OUTPUT_RESUMED:'verifying',
  } as Record<string,OutputPhase>)[state] ?? 'unknown'
  return {...newOutput(epoch,s.eventRevision+1),phase,lastEventMs:now}
}
export function observePoll(s:OutputView,kind:OutputKind,epoch:number,requestRevision:number,p:Poll,now:number):OutputView {
  if(epoch!==s.epoch || requestRevision!==s.eventRevision || !Number.isFinite(now) || (s.lastPollMs!==null&&now<=s.lastPollMs)||(s.lastEventMs!==null&&now<s.lastEventMs)) return s
  if(typeof p.outputActive!=='boolean'||!Number.isSafeInteger(p.outputBytes)||p.outputBytes<0||!Number.isFinite(p.outputDuration)||p.outputDuration<0||
    (kind==='stream'&&typeof p.outputReconnecting!=='boolean')||(kind==='record'&&typeof p.outputPaused!=='boolean')) return newOutput(epoch,s.eventRevision)
  const v:OutputView={...s,lastPollMs:now,bytes:p.outputBytes,duration:p.outputDuration}
  if(kind==='stream'&&p.outputReconnecting) return {...v,phase:'reconnecting',progressAtMs:null}
  if(kind==='record'&&p.outputPaused) return {...v,phase:'paused',progressAtMs:null}
  if(!p.outputActive) return {...v,phase:'stopped',progressAtMs:null}
  if(s.phase==='stopping')return {...v,phase:'stopping',progressAtMs:null}
  // Counter reset (restart/split/reconnect) and non-active -> active always require re-baseline.
  if(s.bytes===null||s.duration===null||p.outputBytes<s.bytes||p.outputDuration<s.duration||
     !['active','verifying','stalled'].includes(s.phase)) return {...v,phase:'verifying',progressAtMs:null}
  const progress = p.outputBytes>s.bytes && p.outputDuration>s.duration
  if(progress) return {...v,phase:'active',progressAtMs:now}
  return {...v,phase:s.phase==='verifying'?'verifying':'stalled'}
}
// Conservative display policy: one output can remain active while the other
// reconnects. Progress indicates OBS-local output activity, NOT platform receipt.
export function visiblePhase(s:OutputView,now:number,timeoutMs=3500):OutputPhase {
  const last=s.lastPollMs??s.lastEventMs
  if(!Number.isFinite(now)||!Number.isFinite(timeoutMs)||timeoutMs<=0||last===null||now<last||now-last>timeoutMs) return 'unknown'
  if(s.phase==='active'&&(s.progressAtMs===null||now-s.progressAtMs>timeoutMs))return 'stalled'
  return s.phase
}
