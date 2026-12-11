import { useEffect, useRef, useState } from 'react'
import { ProgramRuntime } from './ProgramRuntime'
import type { ProgramReport } from './ProgramRuntime'
import './program.css'

export default function ProgramPage(){
  const canvas=useRef<HTMLCanvasElement>(null),video=useRef<HTMLVideoElement>(null),runtime=useRef<ProgramRuntime|null>(null)
  const [report,setReport]=useState<ProgramReport>({state:'idle',detail:'Camera off.'})
  useEffect(()=>{
    if(!canvas.current||!video.current)return
    const session=new ProgramRuntime(canvas.current,video.current,setReport);runtime.current=session
    const stop=()=>session.stop()
    const key=(event:KeyboardEvent)=>{if(event.key==='Escape')stop()}
    window.addEventListener('pagehide',stop);window.addEventListener('keydown',key)
    return()=>{window.removeEventListener('pagehide',stop);window.removeEventListener('keydown',key);runtime.current=null;session.dispose()}
  },[])
  const needsControls=report.state==='idle'||report.state==='error'||report.state==='requesting'
  return <main className="hai-program" aria-label="HAI program renderer">
    <video ref={video} className="hai-program-input" muted playsInline aria-hidden="true" />
    <canvas ref={canvas} aria-label="Local opaque AR composite" title={report.detail}/>
    <div className="hai-program-status" role="status">{report.detail}</div>
    {needsControls&&<section className="hai-program-slate">
      <h1>HAI AR Studio · Program preflight</h1><p>{report.detail}</p>
      <p>Allow camera access only with performer consent. The effect is experimental procedural geometry; no face geometry is saved by HAI. SDK metrics must be audited. OBS may record or broadcast the composite independently.</p>
      <button disabled={report.state==='requesting'} onClick={()=>{void runtime.current?.start()}}>Start local camera</button>
      <button onClick={()=>runtime.current?.stop()}>Stop / cancel</button><p>Press Escape in this page or OBS Interact to stop. Close this page before opening another camera renderer.</p>
      <a href="/">Back to design workspace</a>
    </section>}
  </main>
}
