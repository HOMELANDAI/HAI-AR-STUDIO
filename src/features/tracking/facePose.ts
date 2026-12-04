import { Matrix4, Quaternion, Vector3 } from 'three'

export type FaceSample = {
  hostTimestampMs: number
  imageWidth: number
  imageHeight: number
  centerX: number
  centerY: number
  faceHeightPx: number
  rotation: [number, number, number, number]
}
type Landmark = { x: number; y: number }
type FaceMatrix = { rows: number; columns: number; data: number[] }

export const MAX_SAMPLE_AGE_MS = 250 // Conservative prototype policy; measure on hardware.

// MediaPipe 0.10.21 exposes packed MatrixData (default column-major).
// Extract only the rotation: translation/scale require calibrated camera projection.
// Never treat the normalized landmarks as a metric world-space pose.
export function normalizeFaceSample(
  landmarks: readonly Landmark[], matrix: FaceMatrix | undefined,
  width: number, height: number, hostTimestampMs: number,
): FaceSample | null {
  if (!matrix || matrix.rows !== 4 || matrix.columns !== 4 ||
      matrix.data.length !== 16 || !matrix.data.every(Number.isFinite) ||
      ![width, height, hostTimestampMs].every(Number.isFinite) ||
      width <= 0 || height <= 0 || hostTimestampMs < 0) return null
  const d = matrix.data
  if (Math.abs(d[3]) > 1e-4 || Math.abs(d[7]) > 1e-4 ||
      Math.abs(d[11]) > 1e-4 || Math.abs(d[15] - 1) > 1e-4) return null
  const m = new Matrix4().fromArray(d)
  const p = new Vector3(), q = new Quaternion(), s = new Vector3()
  m.decompose(p, q, s)
  if (![s.x, s.y, s.z].every(v => Number.isFinite(v) && v > 1e-6)) return null
  const meanScale = (s.x + s.y + s.z) / 3
  if (Math.max(Math.abs(s.x - meanScale), Math.abs(s.y - meanScale), Math.abs(s.z - meanScale)) > meanScale * 0.05) return null
  const x = new Vector3(d[0], d[1], d[2]).normalize()
  const y = new Vector3(d[4], d[5], d[6]).normalize()
  const z = new Vector3(d[8], d[9], d[10]).normalize()
  if (Math.max(Math.abs(x.dot(y)), Math.abs(x.dot(z)), Math.abs(y.dot(z))) > 0.05 ||
      x.clone().cross(y).dot(z) < 0.95) return null
  q.normalize()
  const top = landmarks[10], chin = landmarks[152]
  if (!top || !chin || ![top.x, top.y, chin.x, chin.y].every(Number.isFinite)) return null
  const faceHeightPx = Math.hypot((top.x - chin.x) * width, (top.y - chin.y) * height)
  const centerX = (top.x + chin.x) * width / 2
  const centerY = (top.y + chin.y) * height / 2
  if (faceHeightPx < 5 || faceHeightPx > Math.hypot(width, height) ||
      centerX < 0 || centerX > width || centerY < 0 || centerY > height) return null
  return { hostTimestampMs, imageWidth: width, imageHeight: height, centerX, centerY,
    faceHeightPx, rotation: [q.x, q.y, q.z, q.w] }
}

export type Calibration = { fit: number; offsetX: number; offsetY: number }
export const DEFAULT_CALIBRATION: Calibration = { fit: 1.15, offsetX: 0, offsetY: 0 }

// Matches the video element's object-fit: contain. Coordinates are CSS pixels
// centered in an orthographic overlay, +Y up. NOT metric camera calibration.
export function projectFace(sample: FaceSample, width: number, height: number, c: Calibration) {
  const scale = Math.min(width / sample.imageWidth, height / sample.imageHeight)
  const face = sample.faceHeightPx * scale
  return {
    x: (sample.centerX - sample.imageWidth / 2) * scale + c.offsetX * face,
    y: (sample.imageHeight / 2 - sample.centerY) * scale + c.offsetY * face,
    scale: face / 2.2 * c.fit,
  }
}

export function isFresh(sample: FaceSample | null, now: number): sample is FaceSample {
  return sample !== null && now >= sample.hostTimestampMs &&
    now - sample.hostTimestampMs <= MAX_SAMPLE_AGE_MS
}
