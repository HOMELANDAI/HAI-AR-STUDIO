/** Pinned MediaPipe 0.10.21 FaceGeometry source convention, not a calibrated
 * physical-camera pose. Column-major canonical centimeters -> virtual camera cm. */
export const VIRTUAL_FACE_FOV_DEG = 63
export const VIRTUAL_FACE_NEAR_M = 0.01
export const VIRTUAL_FACE_FAR_M = 100
export type MatrixData = { rows: number; columns: number; data: ArrayLike<number> }
export type PoseMatrixM = readonly number[]

export function canonicalPoseMeters(matrix: MatrixData | undefined): PoseMatrixM | null {
  if (!matrix || matrix.rows !== 4 || matrix.columns !== 4 || matrix.data.length !== 16) return null
  const d = Array.from(matrix.data)
  if (!d.every(Number.isFinite) || Math.abs(d[3]) > 1e-4 || Math.abs(d[7]) > 1e-4 ||
      Math.abs(d[11]) > 1e-4 || Math.abs(d[15] - 1) > 1e-4) return null
  const a = d.slice(0,3), b = d.slice(4,7), c = d.slice(8,11)
  const len = (v: number[]) => Math.hypot(...v)
  const scales = [len(a), len(b), len(c)]
  const mean = scales.reduce((s,v) => s+v, 0) / 3
  // Prototype validation tolerances; not accuracy claims or model confidence.
  if (!Number.isFinite(mean) || mean < 1e-6 || scales.some(v => Math.abs(v - mean) > 0.05 * mean)) return null
  const x = a.map(v => v/scales[0]), y = b.map(v => v/scales[1]), z = c.map(v => v/scales[2])
  const dot = (u:number[],v:number[]) => u.reduce((s,n,i)=>s+n*v[i],0)
  const cross = [x[1]*y[2]-x[2]*y[1], x[2]*y[0]-x[0]*y[2], x[0]*y[1]-x[1]*y[0]]
  if (Math.max(Math.abs(dot(x,y)),Math.abs(dot(x,z)),Math.abs(dot(y,z))) > 0.05 || dot(cross,z) < 0.95) return null
  // C * M_cm * inverse(C), C = diag(.01,.01,.01,1).
  // Asset vertices are in meters too; do not multiply the asset scale by 100.
  d[12] *= .01; d[13] *= .01; d[14] *= .01
  if (d[14] >= -VIRTUAL_FACE_NEAR_M || d[14] <= -VIRTUAL_FACE_FAR_M) return null
  return Object.freeze(d)
}

export function containedViewport(outW:number,outH:number,inW:number,inH:number) {
  if (![outW,outH,inW,inH].every(v=>Number.isSafeInteger(v)&&v>0)) throw new Error('Invalid dimensions')
  const scale = Math.min(outW/inW,outH/inH)
  const width = Math.max(1,Math.min(outW,Math.round(inW*scale)))
  const height = Math.max(1,Math.min(outH,Math.round(inH*scale)))
  return { x:Math.floor((outW-width)/2), y:Math.floor((outH-height)/2), width,height }
}
