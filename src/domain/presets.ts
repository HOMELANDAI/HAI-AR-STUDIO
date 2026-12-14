export type FilterMode = 'raw' | 'one-euro'

export type HelmetPreset = {
  id: string
  name: string
  description: string
  shell: string
  visor: string
  accent: string
  glow: number
  animated: boolean
  /** Visor HUD cue drawn offline onto a 2D CanvasTexture (no CDN fonts). */
  visorText?: string
  /** Enables canonical depth-only head ellipsoid occluder in 3D/program scenes. */
  occluderEnabled?: boolean
  /** Pose filtering policy for M1 G6 benchmarking ('raw' vs 'one-euro'). */
  filterMode?: FilterMode
  /** Uniform attachment fit multiplier around canonical head metric origin [0.75..1.45]. */
  fitScale?: number
  /** Vertical attachment trim in meters [-0.08..0.08]. */
  offsetY?: number
  /** Forward/back attachment trim in meters [-0.08..0.08]. */
  offsetZ?: number
  /** Pitch trim in degrees [-25..25]. */
  pitchDeg?: number
}

export type NormalizedHelmetPreset = Required<HelmetPreset>

export const DEFAULT_ATTACHMENT = {
  visorText: 'BARS LOADED',
  occluderEnabled: true,
  filterMode: 'one-euro' as FilterMode,
  fitScale: 1.0,
  offsetY: 0.0,
  offsetZ: 0.0,
  pitchDeg: 0,
} as const

export const PRESETS = {
  verse: {
    id: 'verse',
    name: 'HAI VERSE HELMET',
    description: 'Cobalt-carbon alloy shell with high-contrast crimson lyric visor and cyan HUD telemetry.',
    shell: '#162642',
    visor: '#fd465c',
    accent: '#38bdf8',
    glow: 0.78,
    animated: true,
    visorText: 'BARS LOADED',
    occluderEnabled: true,
    filterMode: 'one-euro',
    fitScale: 1.0,
    offsetY: 0,
    offsetZ: 0,
    pitchDeg: 0,
  },
  frozen: {
    id: 'frozen',
    name: 'FROZEN VERSE',
    description: 'Cryo-sapphire plating with glacial visor refraction and ice-cyan rim illumination.',
    shell: '#5f9fc7',
    visor: '#d4f3ff',
    accent: '#7ee8ff',
    glow: 0.86,
    animated: true,
    visorText: 'ICE PROTOCOL',
    occluderEnabled: true,
    filterMode: 'one-euro',
    fitScale: 1.0,
    offsetY: 0,
    offsetZ: 0,
    pitchDeg: 0,
  },
  nomad: {
    id: 'nomad',
    name: 'NEON NOMAD',
    description: 'Abyssal weave armor paired with electric cerulean optics and cyan signal emitters.',
    shell: '#0d182c',
    visor: '#0ea5e9',
    accent: '#00f0d3',
    glow: 0.92,
    animated: true,
    visorText: 'SIGNAL LOCKED',
    occluderEnabled: true,
    filterMode: 'one-euro',
    fitScale: 1.0,
    offsetY: 0,
    offsetZ: 0,
    pitchDeg: 0,
  },
  pharaoh: {
    id: 'pharaoh',
    name: 'BEAT PHARAOH',
    description: 'Midnight lapis carbon chassis crowned with burnished solar-gold acoustics.',
    shell: '#10203b',
    visor: '#f59e0b',
    accent: '#fbbf24',
    glow: 0.82,
    animated: true,
    visorText: 'CROWN TEMPO',
    occluderEnabled: true,
    filterMode: 'one-euro',
    fitScale: 1.02,
    offsetY: 0.004,
    offsetZ: 0,
    pitchDeg: 0,
  },
  crimson: {
    id: 'crimson',
    name: 'CRIMSON GRIDIRON',
    description: 'Heavy stadium carbon shell with deep ruby faceguard optics and cool ice-blue beacons.',
    shell: '#1b283d',
    visor: '#e11d48',
    accent: '#60a5fa',
    glow: 0.84,
    animated: true,
    visorText: 'STAGE DRIVE',
    occluderEnabled: true,
    filterMode: 'one-euro',
    fitScale: 1.04,
    offsetY: 0,
    offsetZ: 0,
    pitchDeg: -2,
  },
  arctic: {
    id: 'arctic',
    name: 'ARCTIC LYRIC VISOR',
    description: 'Ceramic titanium white shell with deep sapphire mirror glass and cobalt telemetry.',
    shell: '#dbe7f5',
    visor: '#0284c7',
    accent: '#38bdf8',
    glow: 0.74,
    animated: true,
    visorText: 'STUDIO LIVE',
    occluderEnabled: true,
    filterMode: 'one-euro',
    fitScale: 1.0,
    offsetY: 0,
    offsetZ: 0,
    pitchDeg: 0,
  },
} as const satisfies Record<string, NormalizedHelmetPreset>

export type PresetId = keyof typeof PRESETS

export const DRAFT_KEY = 'hai-studio.helmet-draft.v1'
const COLOR = /^#[0-9a-fA-F]{6}$/
const VISOR_TEXT = /^[A-Za-z0-9 _./:+-]{0,24}$/

function inRange(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max
}

export function validPreset(input: unknown): input is HelmetPreset {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return false
  const p = input as Record<string, unknown>
  const baseOk =
    typeof p.id === 'string' && p.id.length > 0 && p.id.length <= 64 &&
    typeof p.name === 'string' && p.name.length > 0 && p.name.length <= 80 &&
    typeof p.description === 'string' && p.description.length <= 256 &&
    typeof p.shell === 'string' && COLOR.test(p.shell) &&
    typeof p.visor === 'string' && COLOR.test(p.visor) &&
    typeof p.accent === 'string' && COLOR.test(p.accent) &&
    inRange(p.glow, 0, 1) &&
    typeof p.animated === 'boolean'
  if (!baseOk) return false
  if (p.visorText !== undefined && (typeof p.visorText !== 'string' || !VISOR_TEXT.test(p.visorText))) return false
  if (p.occluderEnabled !== undefined && typeof p.occluderEnabled !== 'boolean') return false
  if (p.filterMode !== undefined && p.filterMode !== 'raw' && p.filterMode !== 'one-euro') return false
  if (p.fitScale !== undefined && !inRange(p.fitScale, 0.75, 1.45)) return false
  if (p.offsetY !== undefined && !inRange(p.offsetY, -0.08, 0.08)) return false
  if (p.offsetZ !== undefined && !inRange(p.offsetZ, -0.08, 0.08)) return false
  if (p.pitchDeg !== undefined && !inRange(p.pitchDeg, -25, 25)) return false
  return true
}

export function normalizePreset(preset: HelmetPreset): NormalizedHelmetPreset {
  return {
    id: preset.id,
    name: preset.name,
    description: preset.description,
    shell: preset.shell,
    visor: preset.visor,
    accent: preset.accent,
    glow: preset.glow,
    animated: preset.animated,
    visorText: (preset.visorText ?? DEFAULT_ATTACHMENT.visorText).toUpperCase(),
    occluderEnabled: preset.occluderEnabled ?? DEFAULT_ATTACHMENT.occluderEnabled,
    filterMode: preset.filterMode ?? DEFAULT_ATTACHMENT.filterMode,
    fitScale: preset.fitScale ?? DEFAULT_ATTACHMENT.fitScale,
    offsetY: preset.offsetY ?? DEFAULT_ATTACHMENT.offsetY,
    offsetZ: preset.offsetZ ?? DEFAULT_ATTACHMENT.offsetZ,
    pitchDeg: preset.pitchDeg ?? DEFAULT_ATTACHMENT.pitchDeg,
  }
}

export function loadDraft(): HelmetPreset | null {
  try {
    const raw = localStorage.getItem(DRAFT_KEY)
    if (!raw) return null
    const parsed: unknown = JSON.parse(raw)
    return validPreset(parsed) ? parsed : null
  } catch {
    return null
  }
}

export function saveDraft(preset: HelmetPreset): boolean {
  if (!validPreset(preset)) return false
  try {
    localStorage.setItem(DRAFT_KEY, JSON.stringify(preset))
    return true
  } catch {
    return false
  }
}

export function clearDraft(): void {
  try {
    localStorage.removeItem(DRAFT_KEY)
  } catch {
    /* storage may be unavailable */
  }
}
