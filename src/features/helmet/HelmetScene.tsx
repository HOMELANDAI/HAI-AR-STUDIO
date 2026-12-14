import { Canvas, useFrame } from '@react-three/fiber'
import { OrbitControls, Sparkles } from '@react-three/drei'
import { useEffect, useMemo, useRef, useState } from 'react'
import { MathUtils } from 'three'
import type { Group } from 'three'
import { normalizePreset } from '../../domain/presets'
import type { HelmetPreset, NormalizedHelmetPreset } from '../../domain/presets'
import type { RevisionAssetSource } from '../../domain/revisions'
import { loadVerifiedGlbFromBuffer } from '../vault/glbRuntimeLoader'
import type { LoadedGlbInstance } from '../vault/glbRuntimeLoader'
import { loadStoredGlbBytes } from '../vault/localGlbStore'
import { RenderBoundary } from './RenderBoundary'
import { VisorLabel } from './VisorLabel'
import { isWebGLAvailable } from './webgl'
import './WebGLUnavailable.css'

export interface HelmetSceneProps {
  preset: HelmetPreset
  /** Optional asset source ('procedural-schematic' or SHA-256 verified 'local-glb'). */
  assetSource?: RevisionAssetSource
  /** Renders the canonical adult head wireframe & HAI axis triad (+X, +Y, -Z) for fit inspection. */
  showCalibrationGuide?: boolean
  /** Camera preset angle trigger ('front' | 'three-quarter' | 'profile'). */
  cameraView?: 'three-quarter' | 'front' | 'profile'
}

/** 1 Studio preview unit corresponds to 0.105 m canonical head radius. */
const METERS_TO_PREVIEW_UNITS = 1 / 0.105

function CanonicalHeadVolume({
  occluderEnabled,
  showGuide,
}: {
  occluderEnabled: boolean
  showGuide: boolean
}) {
  return (
    <group position={[0, -0.04, -0.08]}>
      {occluderEnabled && (
        <mesh renderOrder={-1} scale={[0.88, 1.06, 0.96]}>
          <sphereGeometry args={[0.96, 32, 24]} />
          <meshBasicMaterial colorWrite={false} depthWrite={true} />
        </mesh>
      )}
      {showGuide && (
        <>
          <mesh scale={[0.89, 1.07, 0.97]}>
            <sphereGeometry args={[0.96, 20, 14]} />
            <meshBasicMaterial color="#38bdf8" wireframe transparent opacity={0.34} />
          </mesh>
          <mesh position={[0.75, 0.04, 0]}>
            <boxGeometry args={[1.5, 0.018, 0.018]} />
            <meshBasicMaterial color="#38bdf8" />
          </mesh>
          <mesh position={[0, 0.79, 0]}>
            <boxGeometry args={[0.018, 1.5, 0.018]} />
            <meshBasicMaterial color="#34d399" />
          </mesh>
          <mesh position={[0, 0.04, 0.75]}>
            <boxGeometry args={[0.018, 0.018, 1.5]} />
            <meshBasicMaterial color="#f59e0b" />
          </mesh>
        </>
      )}
    </group>
  )
}

function ProceduralSchematicMeshes({ preset }: { preset: NormalizedHelmetPreset }) {
  return (
    <>
      {/* Primary sculpted carbon-alloy cranial shell */}
      <mesh castShadow receiveShadow scale={[1.16, 1.21, 1.02]} position={[0, 0.02, 0]}>
        <sphereGeometry args={[1, 56, 36]} />
        <meshPhysicalMaterial
          color={preset.shell}
          metalness={0.74}
          roughness={0.21}
          clearcoat={0.85}
          clearcoatRoughness={0.14}
        />
      </mesh>

      {/* Crown aero ridge */}
      <mesh castShadow position={[0, 0.94, -0.05]} rotation={[-0.18, 0, 0]} scale={[0.22, 0.18, 0.95]}>
        <boxGeometry args={[1.1, 0.65, 1.4]} />
        <meshPhysicalMaterial color={preset.shell} metalness={0.82} roughness={0.18} clearcoat={0.8} />
      </mesh>

      {/* Brow accent light bar */}
      <mesh position={[0, 0.44, 0.97]} rotation={[0.12, 0, 0]} scale={[0.92, 0.032, 0.12]}>
        <boxGeometry args={[1.65, 1, 1]} />
        <meshStandardMaterial
          color={preset.accent}
          emissive={preset.accent}
          emissiveIntensity={preset.glow * 1.15}
          metalness={0.3}
          roughness={0.2}
        />
      </mesh>

      {/* Curved optical visor shield */}
      <mesh scale={[1.12, 0.55, 0.2]} position={[0, 0.11, 0.92]}>
        <sphereGeometry args={[1, 48, 24]} />
        <meshPhysicalMaterial
          color={preset.visor}
          emissive={preset.visor}
          emissiveIntensity={preset.glow * 0.72}
          metalness={0.52}
          roughness={0.13}
          clearcoat={1}
          clearcoatRoughness={0.08}
        />
      </mesh>

      {/* Recessed dark HUD lyric matrix backing */}
      <mesh position={[0, 0.12, 1.075]} scale={[0.96, 0.46, 0.1]}>
        <sphereGeometry args={[1, 40, 20]} />
        <meshBasicMaterial color="#040812" transparent opacity={0.88} />
      </mesh>

      {/* Offline 2D CanvasTexture lyric visor banner */}
      <VisorLabel
        text={preset.visorText || 'BARS LOADED'}
        color={preset.accent}
        position={[0, 0.165, 1.186]}
      />

      {/* Sculpted mandible / jaw guard */}
      <mesh castShadow position={[0, -0.63, 0.76]} rotation={[0.16, 0, 0]} scale={[0.92, 0.26, 0.44]}>
        <boxGeometry args={[1.56, 0.78, 0.52]} />
        <meshPhysicalMaterial color={preset.shell} metalness={0.82} roughness={0.22} clearcoat={0.65} />
      </mesh>

      {/* Chin telemetry strip */}
      <mesh position={[0, -0.69, 0.99]} rotation={[0.16, 0, 0]} scale={[0.52, 0.028, 0.06]}>
        <boxGeometry args={[1.4, 1, 1]} />
        <meshStandardMaterial
          color={preset.accent}
          emissive={preset.accent}
          emissiveIntensity={preset.glow * 0.9}
        />
      </mesh>

      {/* Left & right acoustic ear pods + concentric emitter rings */}
      {([-1, 1] as const).map((side) => (
        <group key={side} position={[side * 1.16, -0.08, 0]}>
          <mesh rotation={[0, 0, Math.PI / 2]} scale={[0.26, 0.13, 0.26]}>
            <cylinderGeometry args={[1, 0.92, 1, 28]} />
            <meshPhysicalMaterial color={preset.shell} metalness={0.85} roughness={0.2} clearcoat={0.7} />
          </mesh>
          <mesh position={[side * 0.072, 0, 0]} rotation={[0, Math.PI / 2, 0]}>
            <torusGeometry args={[0.2, 0.024, 12, 32]} />
            <meshStandardMaterial
              color={preset.accent}
              emissive={preset.accent}
              emissiveIntensity={preset.glow * 1.1}
            />
          </mesh>
        </group>
      ))}

      {/* Neck collar seal ring */}
      <mesh scale={[1.18, 0.09, 0.94]} position={[0, -0.99, 0.01]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.78, 0.09, 14, 48]} />
        <meshStandardMaterial
          color={preset.accent}
          emissive={preset.accent}
          emissiveIntensity={preset.glow * 0.45}
          metalness={0.6}
          roughness={0.25}
        />
      </mesh>
    </>
  )
}

function HelmetRig({
  preset,
  loadedGlb,
  showCalibrationGuide,
}: {
  preset: NormalizedHelmetPreset
  loadedGlb: LoadedGlbInstance | null
  showCalibrationGuide: boolean
}) {
  const outerRef = useRef<Group>(null)
  useFrame(({ clock }) => {
    if (outerRef.current) {
      outerRef.current.rotation.y = preset.animated
        ? -0.17 + Math.sin(clock.elapsedTime * 0.4) * 0.11
        : -0.17
      outerRef.current.position.y = preset.animated
        ? Math.sin(clock.elapsedTime * 0.7) * 0.04
        : 0
    }
  })

  const trimY = preset.offsetY * METERS_TO_PREVIEW_UNITS
  const trimZ = preset.offsetZ * METERS_TO_PREVIEW_UNITS
  const pitchRad = MathUtils.degToRad(preset.pitchDeg)
  const useRuntimeOccluder =
    preset.occluderEnabled && !(loadedGlb && loadedGlb.hasEmbeddedOccluder)

  return (
    <group ref={outerRef} rotation={[0, -0.17, 0]}>
      <CanonicalHeadVolume
        occluderEnabled={useRuntimeOccluder}
        showGuide={showCalibrationGuide}
      />

      <group
        position={[0, trimY, trimZ]}
        rotation={[pitchRad, 0, 0]}
        scale={[preset.fitScale, preset.fitScale, preset.fitScale]}
      >
        {loadedGlb ? (
          <primitive
            object={loadedGlb.scene}
            scale={[
              METERS_TO_PREVIEW_UNITS,
              METERS_TO_PREVIEW_UNITS,
              METERS_TO_PREVIEW_UNITS,
            ]}
          />
        ) : (
          <ProceduralSchematicMeshes preset={preset} />
        )}
      </group>
    </group>
  )
}

function StudioFloorRing({ accent }: { accent: string }) {
  return (
    <group position={[0, -1.48, 0]} rotation={[-Math.PI / 2, 0, 0]}>
      <mesh>
        <ringGeometry args={[1.35, 1.38, 64]} />
        <meshBasicMaterial color={accent} transparent opacity={0.28} />
      </mesh>
      <mesh>
        <ringGeometry args={[1.85, 1.865, 64]} />
        <meshBasicMaterial color="#38bdf8" transparent opacity={0.14} />
      </mesh>
    </group>
  )
}

function WebGLUnavailable() {
  return (
    <div className="canvas-fallback" role="alert">
      <strong>3D PREVIEW UNAVAILABLE</strong>
      <span>
        WebGL could not start in this browser. Turn on hardware acceleration or use a current Chrome or Edge on a
        machine with a GPU. Preset editing, GLB validation, and contract diagnostics remain operational.
      </span>
    </div>
  )
}

export function HelmetScene({
  preset,
  assetSource = { kind: 'procedural-schematic' },
  showCalibrationGuide = false,
  cameraView = 'three-quarter',
}: HelmetSceneProps) {
  const [webglOk] = useState(() => isWebGLAvailable())
  const [loadedGlb, setLoadedGlb] = useState<LoadedGlbInstance | null>(null)
  const normalized = useMemo(() => normalizePreset(preset), [preset])

  const glbSha = assetSource.kind === 'local-glb' ? assetSource.glbSha256 : null

  useEffect(() => {
    let cancelled = false
    let activeInstance: LoadedGlbInstance | null = null

    if (!glbSha) {
      setLoadedGlb(null)
      return
    }

    void (async () => {
      try {
        const bytes = await loadStoredGlbBytes(glbSha)
        if (!bytes || cancelled) return
        const parsed = await loadVerifiedGlbFromBuffer(bytes, glbSha)
        if (cancelled) {
          parsed.dispose()
          return
        }
        activeInstance = parsed
        setLoadedGlb(parsed)
      } catch (err) {
        console.error('Failed to load verified GLB in HelmetScene:', err)
        if (!cancelled) setLoadedGlb(null)
      }
    })()

    return () => {
      cancelled = true
      setLoadedGlb(null)
      activeInstance?.dispose()
    }
  }, [glbSha])

  const cameraPosition = useMemo((): [number, number, number] => {
    if (cameraView === 'front') return [0, 0.06, 5.65]
    if (cameraView === 'profile') return [5.45, 0.08, 1.45]
    return [1.05, 0.16, 5.55]
  }, [cameraView])

  if (!webglOk) return <WebGLUnavailable />
  return (
    <RenderBoundary
      fallback={<WebGLUnavailable />}
      onError={(error) => console.error('HelmetScene 3D preview failed:', error)}
    >
      <Canvas
        key={cameraView}
        dpr={[1, 1.75]}
        camera={{ position: cameraPosition, fov: 36 }}
        gl={{ antialias: true }}
        shadows
      >
        <color attach="background" args={['#050c1a']} />
        <fog attach="fog" args={['#050c1a', 8.5, 16]} />
        <ambientLight intensity={1.75} color="#d6ebff" />
        <hemisphereLight args={['#93c5fd', '#0b1e3d', 1.35]} />
        <directionalLight position={[3.4, 4.6, 5.4]} intensity={3.6} color="#eef7ff" castShadow />
        <directionalLight position={[-4.4, 1.2, -2.8]} intensity={3.2} color={normalized.accent} />
        <directionalLight position={[-2.6, 2.2, 3.6]} intensity={1.45} color="#38bdf8" />
        <directionalLight position={[0, -2.6, 2.8]} intensity={1.05} color="#1d4ed8" />
        <HelmetRig
          preset={normalized}
          loadedGlb={loadedGlb}
          showCalibrationGuide={showCalibrationGuide}
        />
        <StudioFloorRing accent={normalized.accent} />
        <Sparkles
          count={22}
          size={2.0}
          color={normalized.accent}
          opacity={0.35}
          speed={0.26}
          scale={[4.2, 3.1, 3.1]}
        />
        <OrbitControls enablePan={false} minDistance={3.2} maxDistance={7.4} autoRotate={false} />
      </Canvas>
    </RenderBoundary>
  )
}
