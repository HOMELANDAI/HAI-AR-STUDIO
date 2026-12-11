/** In-memory timings only, no video/pose/biometric values. All numbers are
 * host-side durations, not sensor-to-display or GPU execution timestamps. */
export class TimingWindow {
  private values:number[]=[]
  constructor(private readonly capacity=120){if(!Number.isSafeInteger(capacity)||capacity<1)throw new Error('Invalid capacity')}
  add(ms:number){if(!Number.isFinite(ms)||ms<0)return;this.values.push(ms);if(this.values.length>this.capacity)this.values.shift()}
  summary(){const v=this.values.slice().sort((a,b)=>a-b);const at=(p:number)=>v.length?v[Math.max(0,Math.ceil(p*v.length)-1)]:null;return {n:v.length,p50:at(.5),p95:at(.95),p99:at(.99)}}
  clear(){this.values=[]}
}
