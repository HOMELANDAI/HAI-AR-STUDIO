/**
 * Offline binary glTF 2.0 (.glb) structural & spatial budget inspector (F-06, R-E1).
 *
 * Inspects header magic/version/length, 4-byte chunk alignment, JSON structure,
 * SHA-256 digest, estimated triangle/material/texture counts, meter-scale bounds,
 * and named anchor/occluder conventions. Purely local inspection: does NOT claim
 * third-party glTF-Validator conformance or production artwork approval.
 */

export const GLB_MAGIC = 0x46546c67 // 'glTF' little-endian
export const GLB_VERSION = 2
export const CHUNK_JSON = 0x4e4f534a // 'JSON'
export const CHUNK_BIN = 0x004e4942 // 'BIN\0'

/** Initial hypothesis budgets from R-E1 / Track E (test targets, not hard vendor limits). */
export const HELMET_HYPOTHESIS_BUDGET = {
  maxTriangles: 60_000,
  maxMaterials: 3,
  minBoundsMeters: 0.12,
  maxBoundsMeters: 0.65,
} as const

export type GlbInspectionReport = Readonly<{
  validBinary: boolean
  fileName: string
  byteLength: number
  sha256: string
  gltfVersion: string | null
  generator: string | null
  nodeCount: number
  meshCount: number
  materialCount: number
  textureCount: number
  estimatedTriangles: number
  boundsMeters: Readonly<{ width: number; height: number; depth: number }> | null
  hasAnchorNode: boolean
  hasOccluderNode: boolean
  usesKtx2: boolean
  usesMeshopt: boolean
  errors: readonly string[]
  warnings: readonly string[]
}>

type GltfAccessor = { count?: number; min?: number[]; max?: number[]; type?: string }
type GltfPrimitive = { indices?: number; attributes?: Record<string, number>; mode?: number; material?: number }
type GltfMesh = { name?: string; primitives?: GltfPrimitive[] }
type GltfNode = { name?: string; mesh?: number }
type GltfRoot = {
  asset?: { version?: string; generator?: string }
  nodes?: GltfNode[]
  meshes?: GltfMesh[]
  materials?: unknown[]
  textures?: unknown[]
  accessors?: GltfAccessor[]
  extensionsUsed?: string[]
}

async function sha256Hex(buffer: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', buffer)
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('')
}

export async function inspectGlbBuffer(
  fileName: string,
  buffer: ArrayBuffer,
): Promise<GlbInspectionReport> {
  const errors: string[] = []
  const warnings: string[] = []
  const sha256 = await sha256Hex(buffer)
  const byteLength = buffer.byteLength

  const empty = (errs: string[]): GlbInspectionReport =>
    Object.freeze({
      validBinary: false,
      fileName,
      byteLength,
      sha256,
      gltfVersion: null,
      generator: null,
      nodeCount: 0,
      meshCount: 0,
      materialCount: 0,
      textureCount: 0,
      estimatedTriangles: 0,
      boundsMeters: null,
      hasAnchorNode: false,
      hasOccluderNode: false,
      usesKtx2: false,
      usesMeshopt: false,
      errors: Object.freeze(errs),
      warnings: Object.freeze([]),
    })

  if (byteLength < 20) {
    return empty(['File is smaller than the minimum 20-byte GLB header + JSON chunk header.'])
  }

  const view = new DataView(buffer)
  const magic = view.getUint32(0, true)
  const version = view.getUint32(4, true)
  const declaredLength = view.getUint32(8, true)

  if (magic !== GLB_MAGIC) {
    return empty([`Invalid GLB magic header (0x${magic.toString(16)}); expected 'glTF' (0x46546c67).`])
  }
  if (version !== GLB_VERSION) {
    return empty([`Unsupported GLB container version ${version}; expected glTF 2.0.`])
  }
  if (declaredLength !== byteLength) {
    return empty([`Declared GLB length (${declaredLength} B) does not match file size (${byteLength} B).`])
  }

  let offset = 12
  let jsonBytes: Uint8Array | null = null
  let chunkIndex = 0

  while (offset < byteLength) {
    if (offset + 8 > byteLength) {
      errors.push('Truncated GLB chunk header.')
      break
    }
    const chunkLength = view.getUint32(offset, true)
    const chunkType = view.getUint32(offset + 4, true)
    offset += 8
    if (chunkLength % 4 !== 0) {
      warnings.push(`Chunk ${chunkIndex} length (${chunkLength} B) is not 4-byte aligned.`)
    }
    if (offset + chunkLength > byteLength) {
      errors.push(`Chunk ${chunkIndex} exceeds container bounds.`)
      break
    }
    if (chunkIndex === 0) {
      if (chunkType !== CHUNK_JSON) {
        errors.push('First GLB chunk must be JSON (0x4E4F534A).')
        break
      }
      jsonBytes = new Uint8Array(buffer, offset, chunkLength)
    } else if (chunkType !== CHUNK_BIN && chunkType !== CHUNK_JSON) {
      warnings.push(`Unrecognized optional chunk type 0x${chunkType.toString(16)}.`)
    }
    offset += chunkLength
    chunkIndex++
  }

  if (errors.length > 0 || !jsonBytes) {
    return empty(errors.length > 0 ? errors : ['Missing JSON chunk in GLB container.'])
  }

  let json: GltfRoot
  try {
    json = JSON.parse(new TextDecoder('utf-8').decode(jsonBytes)) as GltfRoot
  } catch {
    return empty(['Malformed UTF-8 JSON chunk inside GLB container.'])
  }

  const gltfVersion = typeof json.asset?.version === 'string' ? json.asset.version : null
  const generator = typeof json.asset?.generator === 'string' ? json.asset.generator : null
  if (gltfVersion !== '2.0') {
    errors.push(`glTF asset.version must be "2.0" (received ${JSON.stringify(gltfVersion)}).`)
  }

  const nodes = Array.isArray(json.nodes) ? json.nodes : []
  const meshes = Array.isArray(json.meshes) ? json.meshes : []
  const materials = Array.isArray(json.materials) ? json.materials : []
  const textures = Array.isArray(json.textures) ? json.textures : []
  const accessors = Array.isArray(json.accessors) ? json.accessors : []
  const extensions = Array.isArray(json.extensionsUsed) ? json.extensionsUsed : []

  let estimatedTriangles = 0
  let minX = Infinity, minY = Infinity, minZ = Infinity
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity
  let hasBounds = false

  for (const mesh of meshes) {
    for (const prim of mesh.primitives ?? []) {
      const mode = prim.mode ?? 4 // TRIANGLES default in glTF 2.0
      if (mode === 4) {
        const idxAcc = typeof prim.indices === 'number' ? accessors[prim.indices] : undefined
        const posIdx = prim.attributes?.POSITION
        const posAcc = typeof posIdx === 'number' ? accessors[posIdx] : undefined
        const count = idxAcc?.count ?? posAcc?.count ?? 0
        estimatedTriangles += Math.floor(count / 3)
      }
      const posIdx = prim.attributes?.POSITION
      const posAcc = typeof posIdx === 'number' ? accessors[posIdx] : undefined
      if (
        posAcc &&
        Array.isArray(posAcc.min) &&
        Array.isArray(posAcc.max) &&
        posAcc.min.length >= 3 &&
        posAcc.max.length >= 3 &&
        posAcc.min.slice(0, 3).every(Number.isFinite) &&
        posAcc.max.slice(0, 3).every(Number.isFinite)
      ) {
        minX = Math.min(minX, posAcc.min[0])
        minY = Math.min(minY, posAcc.min[1])
        minZ = Math.min(minZ, posAcc.min[2])
        maxX = Math.max(maxX, posAcc.max[0])
        maxY = Math.max(maxY, posAcc.max[1])
        maxZ = Math.max(maxZ, posAcc.max[2])
        hasBounds = true
      }
    }
  }

  const boundsMeters = hasBounds
    ? Object.freeze({
        width: Number((maxX - minX).toFixed(4)),
        height: Number((maxY - minY).toFixed(4)),
        depth: Number((maxZ - minZ).toFixed(4)),
      })
    : null

  const names = nodes.map((n) => (n.name ?? '').toLowerCase())
  const hasAnchorNode = names.some((n) => n.includes('anchor') || n.includes('head') || n.includes('pivot'))
  const hasOccluderNode = names.some((n) => n.includes('occluder') || n.includes('occlusion'))
  const usesKtx2 = extensions.includes('KHR_texture_basisu')
  const usesMeshopt = extensions.includes('EXT_meshopt_compression')

  if (meshes.length === 0) {
    warnings.push('GLB contains zero meshes.')
  }
  if (estimatedTriangles > HELMET_HYPOTHESIS_BUDGET.maxTriangles) {
    warnings.push(
      `Estimated ${estimatedTriangles.toLocaleString()} triangles exceeds initial 60,000-triangle test target (R-E1).`,
    )
  }
  if (materials.length > HELMET_HYPOTHESIS_BUDGET.maxMaterials) {
    warnings.push(
      `Material count (${materials.length}) exceeds initial 3-material draw-call target (R-E1).`,
    )
  }
  if (boundsMeters) {
    const maxSpan = Math.max(boundsMeters.width, boundsMeters.height, boundsMeters.depth)
    if (maxSpan > 5) {
      warnings.push(
        `Bounding span (${maxSpan.toFixed(2)} m) suggests centimeter/millimeter authoring instead of glTF meters (SC-01 / G4).`,
      )
    } else if (
      maxSpan < HELMET_HYPOTHESIS_BUDGET.minBoundsMeters ||
      maxSpan > HELMET_HYPOTHESIS_BUDGET.maxBoundsMeters
    ) {
      warnings.push(
        `Bounding span (${maxSpan.toFixed(3)} m) is outside typical adult helmet scale (0.12–0.65 m); verify canonical fit profile.`,
      )
    }
  }
  if (!hasAnchorNode) {
    warnings.push('No explicit head/anchor/pivot node name found; verify canonical face origin alignment.')
  }
  if (!hasOccluderNode) {
    warnings.push('No dedicated occluder node found; runtime canonical ellipsoid occluder will be required.')
  }

  return Object.freeze({
    validBinary: errors.length === 0,
    fileName,
    byteLength,
    sha256,
    gltfVersion,
    generator,
    nodeCount: nodes.length,
    meshCount: meshes.length,
    materialCount: materials.length,
    textureCount: textures.length,
    estimatedTriangles,
    boundsMeters,
    hasAnchorNode,
    hasOccluderNode,
    usesKtx2,
    usesMeshopt,
    errors: Object.freeze(errors),
    warnings: Object.freeze(warnings),
  })
}
