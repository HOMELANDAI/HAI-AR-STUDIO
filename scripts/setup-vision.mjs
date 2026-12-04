// Explicit, local preparation. No camera data is uploaded by this script.
import { cp, mkdir, readFile, writeFile, rename } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { join } from 'node:path'

const root = join(process.cwd(), 'public', 'vision')
const model = join(root, 'face_landmarker.task')
const url = 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task'
const packageRoot = join(process.cwd(), 'node_modules', '@mediapipe', 'tasks-vision')
const version = JSON.parse(await readFile(join(packageRoot, 'package.json'), 'utf8')).version
if (version !== '0.10.21') throw new Error('Expected pinned MediaPipe 0.10.21, found ' + version)
await mkdir(root, { recursive: true })
await cp(join(packageRoot, 'wasm'), join(root, 'wasm'), { recursive: true, force: true })
let bytes
try { bytes = await readFile(model) } catch (error) {
  if (error.code !== 'ENOENT') throw error
  const response = await fetch(url, { signal: AbortSignal.timeout(120000) })
  if (!response.ok) throw new Error('Model download HTTP ' + response.status)
  bytes = Buffer.from(await response.arrayBuffer())
  if (bytes.length < 1000000) throw new Error('Unexpectedly small model; refusing to install')
  await writeFile(model + '.tmp', bytes)
  await rename(model + '.tmp', model)
}
if (bytes.length < 1000000) throw new Error('Invalid local model; remove and rerun setup')
const sha256 = createHash('sha256').update(bytes).digest('hex')
await writeFile(join(root, 'manifest.json'), JSON.stringify({ package: version, modelUrl: url, sha256 }, null, 2) + '\n')
console.log('Vision assets prepared locally. Record SHA-256 in the device QA report: ' + sha256)
