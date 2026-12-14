// Procedural `桃花岛`-Grade Hand-Painted PBR & Sculpted 3D Farm Crop Engine (6 Stages, s in [0, 5]).
//
// Architectural pillars:
// 1. ZBrush-Style Baked 1024x1024 3-Channel PBR Triplet (`BaseColor` + `NormalMap` + `RoughnessMap`):
//    - 4x4 (16-tile, 256x256 isotropic square tiles with 10% Zero-Halo border dilation) procedural heightfield +
//      hand-painted linear-to-sRGB albedo synthesizer calibrated directly against `桃花岛(1)\plants`
//      (`SM_Mesh_Level01..03ShuCai001..007`), with `flipY = true` unified across WebGL, glTF 2.0, Blender, and UE5 FBX.
//    - Leaves feature a soft 3D beveled perimeter cushion rim, recessed central midrib, 4 pairs of forward-sweeping
//      curved lateral vein channels, deep forest-emerald vein AO, and warm spring-jade mesophyll cushion highlights.
//    - Fruits feature species-sculpted relief & differentiated roughness: coral-vermilion tomatoes with soft peach
//      shoulder bounce & polar calyx shadow, blocky-heart 4-ribbed sweet bell peppers, 3D recessed-pit + raised-achene
//      strawberries, embossed Fibonacci floret domes on sunflowers, and brick-staggered golden sweet-corn kernels.
// 2. Clean Sculpted 3D Organ Geometry + Seamless Analytical Plush Normals:
//    - Clean `y = 0` root collar by default (`soilMound: false`) + warm golden-cedar hexagonal wooden trellis stakes
//      on tall fruiting crops (`tomato`, `chili`) that plant crisply into place at Stage 2 (`成苗`).
//    - Lush foliage framing hugging the trellis stake (hero pinnate-cushion leaves + basal side leaflets on tomato,
//      closed-crown trifoliate fans on strawberry, petiolate heart-shaped blades on sunflower, broad curved ovate
//      pepper leaves, sweeping corn ribbons) with 100% seamless analytical normals across all UV & partition seams.
// 3. GPT-Collaborated Botanical Laws + Q-Bouncy MG Rhythm (`30` Shared Morph Targets for UE5 & Blender):
//    - Acropetal phytomer stacking (`< 1.5 mm` hypocotyl drift), cotyledon yellowing & abscission, moving UV-partition
//      tip-to-base leaf senescence (zero shrink-to-stem), volume-preserving MG anticipation pulse, elastic overshoot,
//      leaf-tip whip follow-through, and juicy fruit jelly squash-and-stretch.
import {
  BufferAttribute, BufferGeometry, Color, DataTexture, FrontSide, Group, LinearFilter,
  LinearMipmapLinearFilter, MathUtils, Mesh, MeshStandardMaterial, NoColorSpace, Object3D, RepeatWrapping,
  RGBAFormat, SRGBColorSpace, Vector2, Vector3,
} from 'three'
import { rng, seedFor } from '../shape'
import {
  applyCropSpatialColorHierarchy,
  auditCropSpatialQuality,
  bauplanForSpecies,
  buildParaboloidPetioleSegments,
  CROP_BAUPLANS,
  GOLDEN_ANGLE_RAD,
  planRosetteLeafMosaic,
  relaxCropSpatialLayout,
  resolveStylizedLeafBudget,
  solveCompoundLeafletFan,
} from './crop-architecture'

export { auditCropSpatialQuality, bauplanForSpecies, CROP_BAUPLANS }
export type { CropBauplanId, CropBauplanSpec, CropSpatialQualityReport } from './crop-architecture'

export const cropSpeciesIds = [
  'tomato',
  'strawberry',
  'sunflower',
  'chili',
  'corn',
  'carrot',
  'cabbage',
  'pumpkin',
  'eggplant',
] as const
export type CropSpecies = typeof cropSpeciesIds[number]

export const farmStageIds = ['seed', 'sprout', 'seedling', 'flowering', 'fruiting', 'withered'] as const
export type FarmStageId = typeof farmStageIds[number]

export interface FarmStageMeta {
  index: 0 | 1 | 2 | 3 | 4 | 5
  id: FarmStageId
  label: string
  enLabel: string
  clipSlug: string
  icon: string
  defaultTransitionSec: number
  badgeColor: string
}

export const FARM_STAGES: readonly FarmStageMeta[] = [
  { index: 0, id: 'seed', label: '破土', enLabel: 'Seed', clipSlug: '00_Seed', icon: '🟫', defaultTransitionSec: 0.8, badgeColor: '#8d6748' },
  { index: 1, id: 'sprout', label: '发芽', enLabel: 'Sprout', clipSlug: '01_Sprout', icon: '🌱', defaultTransitionSec: 1.1, badgeColor: '#8cd943' },
  { index: 2, id: 'seedling', label: '成苗', enLabel: 'Seedling', clipSlug: '02_Seedling', icon: '🌿', defaultTransitionSec: 1.5, badgeColor: '#48b84e' },
  { index: 3, id: 'flowering', label: '开花', enLabel: 'Flowering', clipSlug: '03_Flowering', icon: '🌼', defaultTransitionSec: 1.6, badgeColor: '#f5c636' },
  { index: 4, id: 'fruiting', label: '结果', enLabel: 'Fruiting', clipSlug: '04_Fruiting', icon: '🍅', defaultTransitionSec: 1.8, badgeColor: '#e84333' },
  { index: 5, id: 'withered', label: '枯萎', enLabel: 'Withered', clipSlug: '05_Withered', icon: '🍂', defaultTransitionSec: 1.8, badgeColor: '#a87d42' },
] as const

export function resolveFarmStageIndex(stage: number | string | undefined, fallback = 4): number {
  if (typeof stage === 'number' && Number.isFinite(stage)) {
    return MathUtils.clamp(stage, 0, 5)
  }
  if (typeof stage === 'string') {
    const clean = stage.trim().toLowerCase()
    const byId = FARM_STAGES.find(s => s.id === clean || s.label === clean || s.enLabel.toLowerCase() === clean)
    if (byId) return byId.index
    const num = Number(clean)
    if (Number.isFinite(num)) return MathUtils.clamp(num, 0, 5)
  }
  return fallback
}

export interface CropSpec {
  species: CropSpecies
  height: number          // 0.25..2.20 m mature plant height
  spread: number          // 0.18..1.20 m canopy/leaf spread radius
  stemRadius: number      // 0.008..0.055 m base stalk radius
  leafCount: number       // 3..16 compound/true leaves
  leafSize: number        // 0.10..0.75 m leaf length
  flowerCount: number     // 1..16 blossoms
  fruitCount: number      // 1..14 fruits
  fruitSize: number       // 0.03..0.28 m fruit radius/length
  fruitSag: number        // 0..1 gravity bowing of trusses/pedicels under fruit load
  indeterminate: boolean  // true = upper/young fruits stay ripening apricot/cream at Stage 4
  soilMound: boolean      // optional low-profile matte soil patch (`false` by default, matching `桃花岛`)
  soilRadius: number      // 0.15..0.65 m optional soil patch half-width
  witherIntensity: number // 0.2..1.3 Stage 5 droop + curl + shrivel intensity
  stemColor: string
  leafColor: string
  flowerColor: string
  fruitUnripeColor: string
  fruitRipeColor: string
  witherColor: string
  soilColor: string
}

export const defaultCrop: CropSpec = {
  species: 'tomato',
  height: 0.92,
  spread: 0.36,
  stemRadius: 0.014,
  leafCount: 9,
  leafSize: 0.26,
  flowerCount: 7,
  fruitCount: 6,
  fruitSize: 0.072,
  fruitSag: 0.58,
  indeterminate: true,
  soilMound: false,
  soilRadius: 0.25,
  witherIntensity: 0.90,
  stemColor: '#3b8c24',
  leafColor: '#329e24',
  flowerColor: '#ffd82e',
  fruitUnripeColor: '#c4e07b',
  fruitRipeColor: '#e84535',
  witherColor: '#9e7d3e',
  soilColor: '#66432b',
}

// ---------------------------------------------------------------------------
// 1024x1024 ZBrush-Style Hand-Painted 4x4 Organ PBR Triplet (`BaseColor` + `Normal` + `Roughness`)
// ---------------------------------------------------------------------------
// Stored top-down (`tex.flipY = true`) so OpenGL UV `v = 1` is PNG top (`py = 0`) and `v = 0` is PNG bottom (`py = H-1`).
// Every engine (Three.js WebGL, Browser Canvas2D PNG, Node PNG, GLB, Split glTF, Blender 4.2, UE 5.7 FBX) samples the
// exact same texel and tangent-space normal orientation!
type OrganTileId = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11

function tileUv(tile: OrganTileId, localU: number, localV: number): [number, number] {
  const col = tile & 3
  const row = tile >> 2
  const u = (col + 0.10 + MathUtils.clamp(localU, 0, 1) * 0.80) * 0.25
  const v = (row + 0.10 + MathUtils.clamp(localV, 0, 1) * 0.80) * 0.25
  return [u, v]
}

export interface CropPbrTextureSet {
  map: DataTexture
  normalMap: DataTexture
  roughnessMap: DataTexture
}

const pbrAtlasCache = new Map<string, CropPbrTextureSet>()

function clamp01(x: number): number {
  return x <= 0 ? 0 : x >= 1 ? 1 : x
}

function toSrgbByte(lin: number): number {
  const c = clamp01(lin)
  const s = c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055
  return Math.round(clamp01(s) * 255)
}

export function makeCropPbrMaps(spec: CropSpec): CropPbrTextureSet {
  const key = [
    'v5.1-pbr', spec.species, spec.soilColor, spec.stemColor, spec.leafColor,
    spec.flowerColor, spec.fruitUnripeColor, spec.fruitRipeColor, spec.witherColor,
  ].join('|')
  const cached = pbrAtlasCache.get(key)
  if (cached) return cached

  const W = 1024, H = 1024, TILE = 256
  const albedo = new Uint8Array(W * H * 4)
  const normal = new Uint8Array(W * H * 4)
  const rough = new Uint8Array(W * H * 4)
  const heightBuf = new Float32Array(W * H)
  const normStrengthBuf = new Float32Array(W * H)

  // True linear-space Three.js `Color` stops calibrated directly against `桃花岛` `_B.png` textures!
  const cWoodBase = new Color('#b8742a')
  const cWoodDark = new Color('#6e3b10')
  const cWoodLight = new Color('#df9f4e')
  const cWoodCap = new Color('#deb778')

  const cSoilBase = new Color(spec.soilColor).lerp(new Color('#633e24'), 0.50)
  const cSoilDark = cSoilBase.clone().multiplyScalar(0.54)
  const cSoilLight = cSoilBase.clone().lerp(new Color('#946642'), 0.40)

  const cStem = new Color(spec.stemColor).lerp(new Color('#2a7d1b'), 0.45)
  const cStemDark = cStem.clone().lerp(new Color('#0f450f'), 0.60)
  const cStemLight = cStem.clone().lerp(new Color('#5ec42b'), 0.42)

  // Rich saturated `桃花岛` botanical emerald-jade leaf ramp (never washed-out mint!)
  const cLeaf = new Color(spec.leafColor).lerp(
    new Color(spec.species === 'cabbage' ? '#2c9638' : '#268c1c'),
    0.45,
  )
  const cLeafCrevice = cLeaf.clone().lerp(new Color('#0d4a12'), 0.66)
  const cLeafCushion = cLeaf.clone().lerp(
    new Color(spec.species === 'cabbage' ? '#7fe05e' : '#64d432'),
    0.58,
  )
  const cLeafVeinThread = spec.species === 'cabbage'
    ? new Color('#daf7ba') // Crisp creamy-jade Brassica midrib & fan veins (`ShuCai002_B`)!
    : cLeaf.clone().lerp(new Color('#88e645'), 0.56)

  const cFlower = new Color(spec.flowerColor)
  const isWhiteFlower = (cFlower.r + cFlower.g + cFlower.b) > 2.15
  const isVioletFlower = !isWhiteFlower && cFlower.b > cFlower.g * 1.15
  const cFlowerEdge = isWhiteFlower
    ? new Color('#dcd6ea') // Soft porcelain-lilac petal shade (`ShuCai001_B`)
    : isVioletFlower
      ? cFlower.clone().lerp(new Color('#6828a8'), 0.56) // Royal-lilac eggplant star margin (`ShuCai004_B`)
      : new Color('#d97808') // Rich golden-amber star petal margin (`ShuCai007_B`)
  const cFlowerCrest = isWhiteFlower
    ? new Color('#fffdf7')
    : isVioletFlower
      ? cFlower.clone().lerp(new Color('#f3e0ff'), 0.46)
      : new Color('#ffd92e')
  const cFlowerThroat = isWhiteFlower
    ? new Color('#96cf3e')
    : isVioletFlower
      ? new Color('#7ec238')
      : new Color('#c95804')

  const cUnripe = spec.species === 'strawberry'
    ? new Color('#f0e8c4')
    : spec.species === 'eggplant'
      ? new Color('#98c96e')
      : spec.species === 'cabbage'
        ? new Color('#c9eda4')
        : new Color(spec.fruitUnripeColor).lerp(new Color('#b0d45d'), 0.45)
  const cApricot = spec.species === 'eggplant'
    ? new Color('#8f54b8')
    : spec.species === 'cabbage'
      ? new Color('#dcf5bc')
      : new Color('#ee732b')

  // Unified appetizing coral-vermilion / ruby fruit palette (`ShuCai007` & `ShuCai001` — zero white candy stripes!)
  const cRipe = new Color(spec.fruitRipeColor)
  if (spec.species === 'tomato' || spec.species === 'chili') {
    cRipe.lerp(new Color('#e33d29'), 0.42)
  }
  const cRipeDeep = cRipe.clone().lerp(new Color('#7d110f'), 0.54)
  const cRipeHighlight = cRipe.clone().lerp(new Color('#ff8563'), 0.36)

  const cCarrotDeep = new Color('#c94808')
  const cCarrotBody = cRipe.clone().lerp(new Color('#f56e16'), 0.45)
  const cCarrotShoulder = new Color('#ffa33e')
  const cCarrotCollar = new Color('#7ba32a')
  const cCabRib = new Color('#eefae0')
  const cCabBase = new Color('#b4ea78')
  const cCabMid = cRipe.clone().lerp(new Color('#72cf3e'), 0.55)
  const cCabCrown = new Color('#3f9e2c')
  const cEggDeep = new Color('#240738')
  const cEggBody = cRipe.clone().lerp(new Color('#5a1885'), 0.48)
  const cEggUpper = new Color('#9c3ec2')

  const cCornCrevice = cRipe.clone().multiplyScalar(0.32)
  const cCornBody = cRipe.clone().lerp(new Color('#ffad05'), 0.32)
  const cCornCrown = cRipe.clone().lerp(new Color('#fff18a'), 0.58)
  const cPumpValley = cRipe.clone().lerp(new Color('#822504'), 0.72)
  const cPumpBody = cRipe.clone().lerp(new Color('#eb690c'), 0.16)
  const cPumpCrest = cRipe.clone().lerp(new Color('#ffb431'), 0.72)

  const cSunCenter = new Color('#361a0b')
  const cSunMid = new Color('#7a4316')
  const cSunRim = new Color('#d98b14')

  const cBerryCream = new Color('#f7d9c4')
  const cBerrySeed = new Color('#f2be2e')

  const cSeedDark = new Color('#8c5e30')
  const cSeedLight = new Color('#cfa268')

  const cWitherBase = new Color(spec.witherColor).lerp(new Color('#8f7232'), 0.40)
  const cWitherOlive = cWitherBase.clone().lerp(new Color('#4f5c20'), 0.54)
  const cWitherLight = cWitherBase.clone().lerp(new Color('#bd9648'), 0.40)
  const cRusset = cRipe.clone().lerp(new Color('#4a2215'), 0.64)

  // Fill unused bottom row-3 tiles (`py = 768..1023`) with neutral botanical green
  for (let i = 3 * TILE * W; i < W * H; i++) {
    const o4 = i * 4
    albedo[o4] = 68; albedo[o4 + 1] = 128; albedo[o4 + 2] = 48; albedo[o4 + 3] = 255
    normal[o4] = 128; normal[o4 + 1] = 128; normal[o4 + 2] = 255; normal[o4 + 3] = 255
    rough[o4] = 148; rough[o4 + 1] = 148; rough[o4 + 2] = 148; rough[o4 + 3] = 255
  }

  const activeH = 3 * TILE
  for (let py = 0; py < activeH; py++) {
    const row = (py / TILE) | 0
    const inTileY = py % TILE
    const rawV = ((inTileY / (TILE - 1)) - 0.10) / 0.80
    const lv = clamp01(rawV)

    for (let px = 0; px < W; px++) {
      const col = (px / TILE) | 0
      const rawU = ((px % TILE) / (TILE - 1) - 0.10) / 0.80
      const lu = clamp01(rawU)
      const tile = (row * 4 + col) as OrganTileId

      let r = 0.2, g = 0.4, b = 0.15
      let h = 0.5
      let rgh = 0.56
      let nScale = 2.0

      switch (tile) {
        case 0: { // Rustic Golden-Cedar Wooden Stake (`lv=0` bottom root -> `lv=1` chamfered top cap!)
          if (lv > 0.89) {
            const rad = Math.abs(lu - 0.5) * 2
            const ring = 0.5 + 0.5 * Math.sin(rad * Math.PI * 5.0)
            r = MathUtils.lerp(cWoodBase.r, cWoodCap.r, 0.50 + 0.35 * ring)
            g = MathUtils.lerp(cWoodBase.g, cWoodCap.g, 0.50 + 0.35 * ring)
            b = MathUtils.lerp(cWoodBase.b, cWoodCap.b, 0.50 + 0.35 * ring)
            h = 0.55 + 0.10 * ring - 0.16 * MathUtils.smoothstep(lv, 0.89, 0.94)
            rgh = 0.86
            nScale = 1.6
          } else {
            const g1 = Math.sin(lu * Math.PI * 10 + Math.sin(lv * Math.PI * 3) * 0.50)
            const g2 = Math.cos(lu * Math.PI * 20 - lv * 4.0)
            const groove = Math.pow(Math.max(0, -g1), 1.6) * 0.62 + Math.pow(Math.max(0, -g2), 2.0) * 0.30
            const ridge = Math.max(0, g1) * 0.50 + 0.22 * lv
            h = 0.60 - groove * 0.40 + ridge * 0.12
            r = MathUtils.lerp(cWoodBase.r, cWoodLight.r, clamp01(ridge * 0.65))
            g = MathUtils.lerp(cWoodBase.g, cWoodLight.g, clamp01(ridge * 0.65))
            b = MathUtils.lerp(cWoodBase.b, cWoodLight.b, clamp01(ridge * 0.65))
            r = MathUtils.lerp(r, cWoodDark.r, clamp01(groove * 0.80))
            g = MathUtils.lerp(g, cWoodDark.g, clamp01(groove * 0.80))
            b = MathUtils.lerp(b, cWoodDark.b, clamp01(groove * 0.80))
            rgh = 0.84 + groove * 0.08
            nScale = 2.2
          }
          break
        }

        case 1: { // Ribbed Sap-Emerald Vine Stem & Petiole
          const rib = 0.5 + 0.5 * Math.cos(lu * Math.PI * 10)
          const grad = MathUtils.smoothstep(lv, 0.0, 0.85)
          h = 0.46 + 0.18 * rib
          r = MathUtils.lerp(cStemDark.r, cStem.r, 0.38 + 0.62 * grad)
          g = MathUtils.lerp(cStemDark.g, cStem.g, 0.38 + 0.62 * grad)
          b = MathUtils.lerp(cStemDark.b, cStem.b, 0.38 + 0.62 * grad)
          const hi = rib * (0.24 + 0.24 * grad)
          r = MathUtils.lerp(r, cStemLight.r, hi)
          g = MathUtils.lerp(g, cStemLight.g, hi)
          b = MathUtils.lerp(b, cStemLight.b, hi)
          rgh = 0.54 - rib * 0.05
          nScale = 1.6
          break
        }

        case 2:
        case 6: { // ZBrush-Sculpted Pillowy Cushion Leaf Blade (`lv=0` petiole base -> `lv=1` leaf tip!)
          const isWilted = tile === 6
          const dx = (lu - 0.5) * 2
          const adx = Math.abs(dx)

          if (spec.species === 'corn') {
            const dome = Math.sqrt(Math.max(0, 1 - Math.min(1, dx * dx * 0.92)))
            const midThread = Math.exp(-(dx * dx) / 0.0055)
            const parRibs = 0.5 + 0.5 * Math.cos(adx * Math.PI * 12)
            const dryWave = isWilted ? 0.12 * Math.sin(lv * Math.PI * 8 + dx * 3.0) : 0
            h = 0.44 * dome + 0.20 * midThread + 0.10 * parRibs * (1 - midThread) + dryWave
            if (!isWilted) {
              const tipLift = MathUtils.smoothstep(lv, 0.08, 0.92)
              r = MathUtils.lerp(cLeafCrevice.r, cLeaf.r, 0.42 + 0.48 * dome)
              g = MathUtils.lerp(cLeafCrevice.g, cLeaf.g, 0.42 + 0.48 * dome)
              b = MathUtils.lerp(cLeafCrevice.b, cLeaf.b, 0.42 + 0.48 * dome)
              const cush = clamp01(0.20 * parRibs + 0.38 * tipLift)
              r = MathUtils.lerp(r, cLeafCushion.r, cush)
              g = MathUtils.lerp(g, cLeafCushion.g, cush)
              b = MathUtils.lerp(b, cLeafCushion.b, cush)
              r = MathUtils.lerp(r, cLeafVeinThread.r, midThread * 0.55)
              g = MathUtils.lerp(g, cLeafVeinThread.g, midThread * 0.55)
              b = MathUtils.lerp(b, cLeafVeinThread.b, midThread * 0.55)
              rgh = 0.52 - 0.05 * parRibs
            } else {
              const tipDry = MathUtils.smoothstep(lv, 0.10, 0.90)
              r = MathUtils.lerp(cWitherOlive.r, cWitherBase.r, tipDry)
              g = MathUtils.lerp(cWitherOlive.g, cWitherBase.g, tipDry)
              b = MathUtils.lerp(cWitherOlive.b, cWitherBase.b, tipDry)
              r = MathUtils.lerp(r, cWitherLight.r, midThread * 0.42 + parRibs * 0.16)
              g = MathUtils.lerp(g, cWitherLight.g, midThread * 0.42 + parRibs * 0.16)
              b = MathUtils.lerp(b, cWitherLight.b, midThread * 0.42 + parRibs * 0.16)
              rgh = 0.84
            }
            nScale = 1.9
          } else {
            // `桃花岛` ZBrush Cushion Leaf:
            // Lateral veins start at midrib (`adx=0`) and sweep FORWARD toward leaf tip (`lv` increases as `adx` grows!):
            // `veinCoord = lv * veinCount - adx^1.18 * 1.05` -> constant phase means `lv` increases with `adx`!
            const perimDome = Math.pow(Math.max(0, 1 - Math.min(1, dx * dx * 0.94)), 0.45)
              * Math.pow(Math.sin(MathUtils.clamp(lv * 0.92 + 0.04, 0.02, 0.98) * Math.PI), 0.28)
            const midValley = Math.exp(-(dx * dx) / 0.018) * (1 - 0.35 * lv)
            const midThread = Math.exp(-(dx * dx) / 0.0028) * (0.30 * (1 - 0.28 * lv))
            const veinCount = spec.species === 'strawberry' ? 4.2 : 3.5
            const veinCoord = lv * veinCount - Math.pow(adx, 1.18) * 1.05 + 0.25
            const vPhase = veinCoord - Math.floor(veinCoord)
            const veinDist = Math.min(vPhase, 1 - vPhase) * 2
            const latMask = MathUtils.smoothstep(adx, 0.06, 0.20) * (1 - MathUtils.smoothstep(adx, 0.72, 0.96))
            // Soft organic U-groove + broad pillowy mesophyll cushion (`ShuCai007_N` & `ShuCai001_N` pastel normal feel!)
            const latGroove = Math.exp(-(veinDist * veinDist) / 0.14) * 0.34 * latMask
            const cushionPuff = Math.pow(Math.sin(vPhase * Math.PI), 0.75) * 0.34 * latMask
            const dryCrinkle = isWilted ? 0.10 * Math.sin(lv * Math.PI * 7 + adx * 4.5) : 0

            h = clamp01(0.48 * perimDome - 0.24 * midValley + midThread - latGroove + cushionPuff + dryCrinkle)

            const creviceAo = clamp01(latGroove * 1.30 + midValley * 0.65 + (1 - perimDome) * 0.55)
            const cushionGlow = clamp01(
              (cushionPuff * 2.1) * (0.60 + 0.40 * Math.sin(vPhase * Math.PI * 0.85)) * (0.68 + 0.32 * lv),
            )

            if (!isWilted) {
              r = MathUtils.lerp(cLeaf.r, cLeafCrevice.r, creviceAo * 0.78)
              g = MathUtils.lerp(cLeaf.g, cLeafCrevice.g, creviceAo * 0.78)
              b = MathUtils.lerp(cLeaf.b, cLeafCrevice.b, creviceAo * 0.78)

              r = MathUtils.lerp(r, cLeafCushion.r, cushionGlow * 0.72)
              g = MathUtils.lerp(g, cLeafCushion.g, cushionGlow * 0.72)
              b = MathUtils.lerp(b, cLeafCushion.b, cushionGlow * 0.72)

              const threadGlow = clamp01(midThread * (spec.species === 'cabbage' ? 2.4 : 1.6))
              r = MathUtils.lerp(r, cLeafVeinThread.r, threadGlow * (spec.species === 'cabbage' ? 0.78 : 0.50))
              g = MathUtils.lerp(g, cLeafVeinThread.g, threadGlow * (spec.species === 'cabbage' ? 0.78 : 0.50))
              b = MathUtils.lerp(b, cLeafVeinThread.b, threadGlow * (spec.species === 'cabbage' ? 0.78 : 0.50))

              rgh = MathUtils.clamp(0.54 - cushionGlow * 0.08 + creviceAo * 0.14, 0.42, 0.72)
            } else {
              const dryProg = MathUtils.smoothstep(lv, 0.08, 0.88)
              r = MathUtils.lerp(cWitherOlive.r, cWitherBase.r, dryProg)
              g = MathUtils.lerp(cWitherOlive.g, cWitherBase.g, dryProg)
              b = MathUtils.lerp(cWitherOlive.b, cWitherBase.b, dryProg)
              r *= (1 - creviceAo * 0.24)
              g *= (1 - creviceAo * 0.24)
              b *= (1 - creviceAo * 0.24)
              r = MathUtils.lerp(r, cWitherLight.r, cushionGlow * 0.48)
              g = MathUtils.lerp(g, cWitherLight.g, cushionGlow * 0.48)
              b = MathUtils.lerp(b, cWitherLight.b, cushionGlow * 0.48)
              rgh = 0.84
            }
            // Pastel cushion normal strength (`ShuCai001..007_N`) so broad rosette leaves never form harsh dark triangles!
            nScale = 1.68
          }
          break
        }

        case 3: { // Sculpted Rooftop-Creased Blossom Petal (`ShuCai007_B` rich golden star & `ShuCai001_B` lilac-white!)
          const dx = (lu - 0.5) * 2
          const adx = Math.abs(dx)
          const rooftop = Math.max(0, 1 - adx * 1.04)
          const finePleats = 0.04 * Math.cos(dx * Math.PI * 5) * (1 - adx * 0.5)
          h = clamp01(0.35 + 0.46 * Math.pow(rooftop, 0.85) + finePleats)

          const throatGlow = Math.pow(Math.max(0, 1 - lv * 1.75), 1.4)
          const crestMix = clamp01(Math.pow(rooftop, 1.1) * (0.40 + 0.60 * lv))
          r = MathUtils.lerp(cFlowerEdge.r, cFlowerCrest.r, crestMix)
          g = MathUtils.lerp(cFlowerEdge.g, cFlowerCrest.g, crestMix)
          b = MathUtils.lerp(cFlowerEdge.b, cFlowerCrest.b, crestMix)

          r = MathUtils.lerp(r, cFlowerThroat.r, throatGlow * 0.65)
          g = MathUtils.lerp(g, cFlowerThroat.g, throatGlow * 0.65)
          b = MathUtils.lerp(b, cFlowerThroat.b, throatGlow * 0.65)
          rgh = 0.46
          nScale = 2.0
          break
        }

        case 4: { // Unripe Jade-Cream -> Warm Apricot-Coral Ripening Fruit
          if (spec.species === 'pumpkin') {
            const rib = 0.5 + 0.5 * Math.cos(lu * Math.PI * 16)
            const stripe = 0.5 + 0.5 * Math.cos(lu * Math.PI * 48 + Math.sin(lv * 24) * 0.38)
            const fleck = stripe ** 6 * rib * (0.13 + 0.07 * Math.sin(lv * 62 + lu * 127))
            const light = 0.54 + 0.30 * rib + 0.22 * lv
            r = cUnripe.r * light + fleck
            g = cUnripe.g * light + fleck
            b = cUnripe.b * light + fleck * 0.35
            h = 0.34 + 0.40 * rib + 0.034 * stripe
            rgh = 0.49
            nScale = 1.26
            break
          }
          const ripeMix = MathUtils.smoothstep(lu, 0.28, 0.76) * 0.95
          const dome = MathUtils.smoothstep(lv, 0.05, 0.86)
          r = MathUtils.lerp(cUnripe.r, cApricot.r, ripeMix) * (0.86 + 0.18 * dome)
          g = MathUtils.lerp(cUnripe.g, cApricot.g, ripeMix) * (0.86 + 0.18 * dome)
          b = MathUtils.lerp(cUnripe.b, cApricot.b, ripeMix) * (0.86 + 0.18 * dome)
          if (spec.species === 'chili') {
            const rib4 = 0.5 + 0.5 * Math.cos(lu * Math.PI * 8)
            h = 0.45 + 0.22 * rib4
            nScale = 1.8
          } else {
            h = 0.50 + 0.05 * Math.cos(lu * Math.PI * 10)
            nScale = 1.0
          }
          rgh = 0.34
          break
        }

        case 5: { // Hero Sculpted Ripe Fruit + Baked Polar Calyx Contact Shadow
          if (spec.species === 'strawberry') {
            const shoulderCream = MathUtils.smoothstep(lv, 0.82, 0.98) * 0.68
            const bodyGrad = MathUtils.smoothstep(lv, 0.06, 0.78)
            r = MathUtils.lerp(cRipeDeep.r, cRipe.r, 0.30 + 0.70 * bodyGrad)
            g = MathUtils.lerp(cRipeDeep.g, cRipe.g, 0.30 + 0.70 * bodyGrad)
            b = MathUtils.lerp(cRipeDeep.b, cRipe.b, 0.30 + 0.70 * bodyGrad)
            r = MathUtils.lerp(r, cBerryCream.r, shoulderCream)
            g = MathUtils.lerp(g, cBerryCream.g, shoulderCream)
            b = MathUtils.lerp(b, cBerryCream.b, shoulderCream)

            const rows = 11, cols = 10
            const rIdx = Math.floor(lv * rows)
            const sx = ((lu * cols) + (rIdx & 1) * 0.5) % 1
            const sy = (lv * rows) % 1
            const d = Math.hypot(sx - 0.5, sy - 0.5)
            const pit = d < 0.30 ? Math.cos((d / 0.30) * Math.PI * 0.5) : 0
            const achene = d < 0.13 ? Math.cos((d / 0.13) * Math.PI * 0.5) : 0
            h = clamp01(0.56 - pit * 0.28 + achene * 0.44)
            if (pit > 0.01 && achene <= 0.02) {
              const ao = 1 - pit * 0.28
              r *= ao; g *= ao; b *= ao
            }
            if (achene > 0.02) {
              const sm = clamp01(achene * 1.2)
              r = MathUtils.lerp(r, cBerrySeed.r, sm)
              g = MathUtils.lerp(g, cBerrySeed.g, sm)
              b = MathUtils.lerp(b, cBerrySeed.b, sm)
              rgh = 0.52
            } else {
              rgh = 0.26
            }
            nScale = 2.4
          } else if (spec.species === 'corn') {
            // Rich butter-gold sweet-corn kernels (proper linear-RGB `Color` stops -> glowing golden-amber, never washed-out white!)
            // Aligned files of broad, rounded kernels.
            const dx = Math.abs((lu * 14) % 1 - 0.5) * 2
            const dy = Math.abs((lv * 19) % 1 - 0.5) * 2
            const dome = Math.pow(Math.max(0, (1 - dx ** 3) * (1 - dy ** 3)), 0.55)
            const crown = dome ** 3 * (0.46 + 0.12 * Math.sin(lu * 88 + lv * 65))
            h = 0.32 + 0.40 * dome
            r = MathUtils.lerp(MathUtils.lerp(cCornCrevice.r, cCornBody.r, dome), cCornCrown.r, crown)
            g = MathUtils.lerp(MathUtils.lerp(cCornCrevice.g, cCornBody.g, dome), cCornCrown.g, crown)
            b = MathUtils.lerp(MathUtils.lerp(cCornCrevice.b, cCornBody.b, dome), cCornCrown.b, crown)
            rgh = 0.48 - dome * 0.12
            nScale = 1.35
          } else if (spec.species === 'sunflower') {
            // Rich espresso-chocolate -> toasted amber-gold embossed Fibonacci seed cushion!
            const s1 = Math.abs(Math.sin((lu * 16 + lv * 18) * Math.PI))
            const s2 = Math.abs(Math.sin((lu * 16 - lv * 18) * Math.PI))
            const floret = Math.pow(s1 * s2, 0.48)
            h = clamp01(0.32 + 0.50 * floret)
            // Note: on sunflower disc, `v=0` (front apex) maps to `lv=1`, and `v=1` (outer petal rim) maps to `lv=0`!
            const rimProg = 1 - lv
            const baseMix = MathUtils.smoothstep(rimProg, 0.12, 0.72)
            const rimMix = MathUtils.smoothstep(rimProg, 0.70, 0.98)
            r = MathUtils.lerp(MathUtils.lerp(cSunCenter.r, cSunMid.r, baseMix), cSunRim.r, rimMix)
            g = MathUtils.lerp(MathUtils.lerp(cSunCenter.g, cSunMid.g, baseMix), cSunRim.g, rimMix)
            b = MathUtils.lerp(MathUtils.lerp(cSunCenter.b, cSunMid.b, baseMix), cSunRim.b, rimMix)
            const bumpLight = 0.74 + 0.42 * floret
            r *= bumpLight; g *= bumpLight; b *= bumpLight
            rgh = 0.76 - floret * 0.08
            nScale = 2.4
          } else if (spec.species === 'chili') {
            // `ShuCai001_B`: Unified juicy coral-vermilion 4-ribbed bell pepper (subtle valley AO + soft shoulder glow, ZERO white stripes!)
            const ribWave = Math.cos(lu * Math.PI * 8)
            const ribCushion = 0.5 + 0.5 * ribWave
            const valley = Math.pow(Math.max(0, -ribWave), 2.0)
            h = clamp01(0.38 + 0.36 * ribCushion - 0.12 * valley)
            const bodyGrad = MathUtils.smoothstep(lv, 0.04, 0.80)
            r = MathUtils.lerp(cRipeDeep.r, cRipe.r, 0.36 + 0.64 * bodyGrad)
            g = MathUtils.lerp(cRipeDeep.g, cRipe.g, 0.36 + 0.64 * bodyGrad)
            b = MathUtils.lerp(cRipeDeep.b, cRipe.b, 0.36 + 0.64 * bodyGrad)
            // Soft upper-shoulder coral warmth (`lv in 0.55..0.88`), subtle across ribs
            const shoulder = Math.sin(clamp01((lv - 0.48) / 0.42) * Math.PI) * (0.45 + 0.55 * ribCushion)
            r = MathUtils.lerp(r, cRipeHighlight.r, shoulder * 0.32)
            g = MathUtils.lerp(g, cRipeHighlight.g, shoulder * 0.32)
            b = MathUtils.lerp(b, cRipeHighlight.b, shoulder * 0.32)
            // Subtle crimson rib-crease depth (`<= 22%`)
            r = MathUtils.lerp(r, cRipeDeep.r * 0.80, valley * 0.24)
            g = MathUtils.lerp(g, cRipeDeep.g * 0.80, valley * 0.24)
            b = MathUtils.lerp(b, cRipeDeep.b * 0.80, valley * 0.24)
            const crownAo = MathUtils.smoothstep(lv, 0.88, 0.98) * 0.30
            r *= (1 - crownAo); g *= (1 - crownAo); b *= (1 - crownAo)
            rgh = 0.25 + valley * 0.06
            nScale = 2.0
          } else if (spec.species === 'carrot') {
            // `ShuCai003_B`: Appetizing glowing tangerine-orange carrot taproot with horizontal lenticel root rings & subtle green-bronze root collar!
            const ringPhase = Math.sin(lv * Math.PI * 15 + Math.sin(lu * Math.PI * 4) * 0.65)
            const lenticel = Math.pow(Math.max(0, -ringPhase), 2.4) * (0.35 + 0.65 * Math.sin(lu * Math.PI * 6 + lv * 9))
            h = clamp01(0.56 - lenticel * 0.24 + 0.04 * Math.cos(lu * Math.PI * 8))
            const bodyGrad = MathUtils.smoothstep(lv, 0.06, 0.84)
            r = MathUtils.lerp(cCarrotDeep.r, cCarrotBody.r, 0.28 + 0.72 * bodyGrad)
            g = MathUtils.lerp(cCarrotDeep.g, cCarrotBody.g, 0.28 + 0.72 * bodyGrad)
            b = MathUtils.lerp(cCarrotDeep.b, cCarrotBody.b, 0.28 + 0.72 * bodyGrad)
            const shoulderGlow = Math.sin(clamp01((lv - 0.50) / 0.44) * Math.PI)
            r = MathUtils.lerp(r, cCarrotShoulder.r, shoulderGlow * 0.38)
            g = MathUtils.lerp(g, cCarrotShoulder.g, shoulderGlow * 0.38)
            b = MathUtils.lerp(b, cCarrotShoulder.b, shoulderGlow * 0.38)
            // Subtle root-ring AO
            r *= (1 - lenticel * 0.20); g *= (1 - lenticel * 0.22); b *= (1 - lenticel * 0.22)
            // Tiny green-olive root crown ring right where petioles emerge (`lv > 0.91`)
            const collar = MathUtils.smoothstep(lv, 0.90, 0.99) * 0.65
            r = MathUtils.lerp(r, cCarrotCollar.r, collar)
            g = MathUtils.lerp(g, cCarrotCollar.g, collar)
            b = MathUtils.lerp(b, cCarrotCollar.b, collar)
            rgh = 0.38 + lenticel * 0.12
            nScale = 1.85
          } else if (spec.species === 'cabbage') {
            // `ShuCai002_B`: Vibrant chartreuse-jade wrapped cabbage heart with 3 sweeping ivory-cream vertical midribs & leaf-wrap seams!
            const wrapAngle = lu * 3.0 + (1 - lv) * 0.55
            const wrapFrac = wrapAngle - Math.floor(wrapAngle)
            const midrib = Math.exp(-Math.pow((wrapFrac - 0.5) * 5.2, 2)) * (1 - 0.35 * lv)
            const wrapSeam = Math.exp(-Math.pow(Math.min(wrapFrac, 1 - wrapFrac) * 9.0, 2)) * 0.32
            const fanVeins = Math.pow(0.5 + 0.5 * Math.cos((wrapFrac * 6.0 - lv * 3.2) * Math.PI * 2), 2.0) * 0.14 * (1 - midrib)
            h = clamp01(0.46 + 0.24 * Math.sin(wrapFrac * Math.PI) + 0.20 * midrib - wrapSeam + fanVeins)
            const hGrad = MathUtils.smoothstep(lv, 0.10, 0.86)
            r = MathUtils.lerp(cCabBase.r, cCabMid.r, hGrad * 0.85)
            g = MathUtils.lerp(cCabBase.g, cCabMid.g, hGrad * 0.85)
            b = MathUtils.lerp(cCabBase.b, cCabMid.b, hGrad * 0.85)
            const crownShade = MathUtils.smoothstep(lv, 0.60, 0.96) * 0.52
            r = MathUtils.lerp(r, cCabCrown.r, crownShade)
            g = MathUtils.lerp(g, cCabCrown.g, crownShade)
            b = MathUtils.lerp(b, cCabCrown.b, crownShade)
            const ribGlow = clamp01(midrib * 0.88 + fanVeins * 1.9)
            r = MathUtils.lerp(r, cCabRib.r, ribGlow)
            g = MathUtils.lerp(g, cCabRib.g, ribGlow)
            b = MathUtils.lerp(b, cCabRib.b, ribGlow)
            r *= (1 - wrapSeam * 0.48); g *= (1 - wrapSeam * 0.32); b *= (1 - wrapSeam * 0.40)
            rgh = 0.46 - ribGlow * 0.06
            nScale = 2.0
          } else if (spec.species === 'pumpkin') {
            // `ShuCai006_B`: Plump 8-ribbed harvest-orange pumpkin with warm golden-amber crests, sienna valleys & satin gourd rind!
            const ribWave = Math.cos(lu * Math.PI * 16)
            const ribCushion = Math.pow(0.5 + 0.5 * ribWave, 0.72)
            const valley = Math.pow(Math.max(0, -ribWave), 2.2)
            h = clamp01(0.34 + 0.44 * ribCushion - 0.14 * valley)
            const latWarmth = MathUtils.smoothstep(lv, 0.06, 0.84)
            r = MathUtils.lerp(cPumpValley.r, cPumpBody.r, 0.36 + 0.64 * latWarmth)
            g = MathUtils.lerp(cPumpValley.g, cPumpBody.g, 0.36 + 0.64 * latWarmth)
            b = MathUtils.lerp(cPumpValley.b, cPumpBody.b, 0.36 + 0.64 * latWarmth)
            const crestGlow = ribCushion * Math.sin(clamp01((lv - 0.14) / 0.78) * Math.PI)
            r = MathUtils.lerp(r, cPumpCrest.r, crestGlow * 0.40)
            g = MathUtils.lerp(g, cPumpCrest.g, crestGlow * 0.40)
            b = MathUtils.lerp(b, cPumpCrest.b, crestGlow * 0.40)
            r = MathUtils.lerp(r, cPumpValley.r * 0.76, valley * 0.44)
            g = MathUtils.lerp(g, cPumpValley.g * 0.70, valley * 0.44)
            b = MathUtils.lerp(b, cPumpValley.b * 0.70, valley * 0.44)
            const stemBasinAo = MathUtils.smoothstep(lv, 0.86, 0.98) * 0.34
            r *= (1 - stemBasinAo); g *= (1 - stemBasinAo); b *= (1 - stemBasinAo)
            rgh = 0.46 + valley * 0.12 // Warm organic satin gourd rind (`ShuCai006_R`), zero plastic white streak!
            nScale = 2.1
          } else if (spec.species === 'eggplant') {
            // `ShuCai004_B`: Ultra-glossy ceramic royal-purple / aubergine skin with soft magenta-violet upper gradient!
            h = 0.50 + 0.03 * Math.cos(lu * Math.PI * 8)
            const bodyGrad = MathUtils.smoothstep(lv, 0.08, 0.82)
            r = MathUtils.lerp(cEggDeep.r, cEggBody.r, 0.34 + 0.66 * bodyGrad)
            g = MathUtils.lerp(cEggDeep.g, cEggBody.g, 0.34 + 0.66 * bodyGrad)
            b = MathUtils.lerp(cEggDeep.b, cEggBody.b, 0.34 + 0.66 * bodyGrad)
            const neckGlow = MathUtils.smoothstep(lv, 0.56, 0.92) * 0.46
            r = MathUtils.lerp(r, cEggUpper.r, neckGlow)
            g = MathUtils.lerp(g, cEggUpper.g, neckGlow)
            b = MathUtils.lerp(b, cEggUpper.b, neckGlow)
            const calyxShadow = MathUtils.smoothstep(lv, 0.90, 0.99) * 0.36
            r *= (1 - calyxShadow); g *= (1 - calyxShadow); b *= (1 - calyxShadow)
            rgh = 0.19 // Signature glossy eggplant specular!
            nScale = 1.0
          } else {
            // `ShuCai007_B`: Smooth, plump, unified coral-vermilion tomato + soft upper-shoulder peach glow + polar calyx shadow!
            h = 0.50 + 0.05 * Math.cos(lu * Math.PI * 10)
            const bodyGrad = MathUtils.smoothstep(lv, 0.05, 0.78)
            r = MathUtils.lerp(cRipeDeep.r, cRipe.r, 0.36 + 0.64 * bodyGrad)
            g = MathUtils.lerp(cRipeDeep.g, cRipe.g, 0.36 + 0.64 * bodyGrad)
            b = MathUtils.lerp(cRipeDeep.b, cRipe.b, 0.36 + 0.64 * bodyGrad)
            const shoulderGlow = Math.sin(clamp01((lv - 0.46) / 0.44) * Math.PI)
            r = MathUtils.lerp(r, cRipeHighlight.r, shoulderGlow * 0.34)
            g = MathUtils.lerp(g, cRipeHighlight.g, shoulderGlow * 0.34)
            b = MathUtils.lerp(b, cRipeHighlight.b, shoulderGlow * 0.34)
            const starWave = 0.5 + 0.5 * Math.cos(lu * Math.PI * 12)
            const calyxRim = MathUtils.smoothstep(lv, 0.85 - 0.03 * starWave, 0.97)
            r = MathUtils.lerp(r, cRipeDeep.r * 0.70, calyxRim * 0.45)
            g = MathUtils.lerp(g, cRipeDeep.g * 0.85 + 0.03, calyxRim * 0.42)
            b = MathUtils.lerp(b, cRipeDeep.b * 0.70, calyxRim * 0.45)
            h -= calyxRim * 0.10
            rgh = 0.27
            nScale = 1.2
          }
          break
        }

        case 7: { // Shriveled Matte Russet-Terracotta Fruit
          const fold = 0.5 + 0.5 * Math.sin(lu * Math.PI * 12 + Math.sin(lv * Math.PI * 4) * 0.7)
          h = 0.36 + 0.32 * fold
          const shade = 0.70 + 0.32 * fold * (0.5 + 0.5 * lv)
          r = cRusset.r * shade
          g = cRusset.g * shade
          b = cRusset.b * shade
          rgh = 0.82
          nScale = 2.2
          break
        }

        case 8: { // Sculpted Recurved Green Calyx Sepal
          const dx = (lu - 0.5) * 2
          const rib = Math.max(0, 1 - Math.abs(dx) * 1.08)
          h = 0.38 + 0.40 * Math.pow(rib, 0.8)
          r = MathUtils.lerp(cLeafCrevice.r, cLeaf.r, 0.36 + 0.64 * rib)
          g = MathUtils.lerp(cLeafCrevice.g, cLeaf.g, 0.36 + 0.64 * rib)
          b = MathUtils.lerp(cLeafCrevice.b, cLeaf.b, 0.36 + 0.64 * rib)
          const tipLight = rib * MathUtils.smoothstep(lv, 0.25, 0.95) * 0.44
          r = MathUtils.lerp(r, cLeafCushion.r, tipLight)
          g = MathUtils.lerp(g, cLeafCushion.g, tipLight)
          b = MathUtils.lerp(b, cLeafCushion.b, tipLight)
          rgh = 0.52
          nScale = 1.8
          break
        }

        case 9: { // 3D Flower Center Staminal Cone / Embossed Golden Pollen Button
          const gran = 0.5 + 0.5 * Math.sin(lu * Math.PI * 14) * Math.cos(lv * Math.PI * 12)
          h = 0.46 + 0.26 * gran
          const cCenterBase = isWhiteFlower ? new Color('#b5c926') : new Color('#d96506')
          const cCenterTip = new Color('#ffe03b')
          const mixT = 0.30 + 0.60 * lv * gran
          r = MathUtils.lerp(cCenterBase.r, cCenterTip.r, mixT)
          g = MathUtils.lerp(cCenterBase.g, cCenterTip.g, mixT)
          b = MathUtils.lerp(cCenterBase.b, cCenterTip.b, mixT)
          rgh = 0.48
          nScale = 1.8
          break
        }

        case 10: { // Plump Stage-0 Toasted-Sesame Botanical Seed Coat
          const seam = Math.exp(-Math.pow((lu - 0.5) * 5.0, 2))
          h = 0.48 + 0.20 * seam
          const coat = clamp01(0.25 + 0.55 * lv + 0.20 * seam)
          r = MathUtils.lerp(cSeedDark.r, cSeedLight.r, coat)
          g = MathUtils.lerp(cSeedDark.g, cSeedLight.g, coat)
          b = MathUtils.lerp(cSeedDark.b, cSeedLight.b, coat)
          rgh = 0.68
          nScale = 1.6
          break
        }

        case 11: { // Ultra-Matte Furrowed Loam Soil (`soilMound === true` optional plot)
          const clod = 0.5 + 0.5 * Math.sin(lu * Math.PI * 8 + lv * 3.1) * Math.cos(lv * Math.PI * 8 - lu * 2.7)
          h = 0.38 + 0.26 * clod
          const lift = MathUtils.smoothstep(lv, 0.05, 0.88)
          r = MathUtils.lerp(cSoilDark.r, cSoilBase.r, lift)
          g = MathUtils.lerp(cSoilDark.g, cSoilBase.g, lift)
          b = MathUtils.lerp(cSoilDark.b, cSoilBase.b, lift)
          r = MathUtils.lerp(r, cSoilLight.r, clod * lift * 0.40)
          g = MathUtils.lerp(g, cSoilLight.g, clod * lift * 0.40)
          b = MathUtils.lerp(b, cSoilLight.b, clod * lift * 0.40)
          rgh = 0.95
          nScale = 1.8
          break
        }
      }

      const idx = py * W + px
      heightBuf[idx] = h
      normStrengthBuf[idx] = nScale
      const o4 = idx * 4
      albedo[o4] = toSrgbByte(r)
      albedo[o4 + 1] = toSrgbByte(g)
      albedo[o4 + 2] = toSrgbByte(b)
      albedo[o4 + 3] = 255

      const rByte = Math.round(clamp01(rgh) * 255)
      rough[o4] = rByte
      rough[o4 + 1] = rByte
      rough[o4 + 2] = rByte
      rough[o4 + 3] = 255
    }
  }

  // Soft pastel ZBrush-grade OpenGL `+Y` Tangent-Space NormalMap (`amp = nScale * 9.5`, `+V` = `-py`)!
  for (let py = 0; py < activeH; py++) {
    const tY0 = ((py / TILE) | 0) * TILE
    const tY1 = tY0 + TILE - 1
    const ym = Math.max(tY0, py - 1)
    const yp = Math.min(tY1, py + 1)

    for (let px = 0; px < W; px++) {
      const tX0 = ((px / TILE) | 0) * TILE
      const tX1 = tX0 + TILE - 1
      const xm = Math.max(tX0, px - 1)
      const xp = Math.min(tX1, px + 1)

      const idx = py * W + px
      const amp = normStrengthBuf[idx] * 9.5
      const dHdu = (heightBuf[py * W + xp] - heightBuf[py * W + xm]) * 0.5
      const dHdv = (heightBuf[yp * W + px] - heightBuf[ym * W + px]) * 0.5

      let nx = -dHdu * amp
      let ny = -dHdv * amp
      let nz = 1.0
      const invL = 1.0 / Math.hypot(nx, ny, nz)
      nx *= invL; ny *= invL; nz *= invL

      const o4 = idx * 4
      normal[o4] = Math.round(clamp01(nx * 0.5 + 0.5) * 255)
      normal[o4 + 1] = Math.round(clamp01(ny * 0.5 + 0.5) * 255)
      normal[o4 + 2] = Math.round(clamp01(nz * 0.5 + 0.5) * 255)
      normal[o4 + 3] = 255
    }
  }

  const configDataTex = (buf: Uint8Array, name: string, isSrgb: boolean): DataTexture => {
    const tex = new DataTexture(buf, W, H, RGBAFormat)
    tex.name = name
    tex.colorSpace = isSrgb ? SRGBColorSpace : NoColorSpace
    tex.flipY = false
    tex.userData.gltfTopDown = true
    tex.wrapS = RepeatWrapping
    tex.wrapT = RepeatWrapping
    tex.magFilter = LinearFilter
    tex.minFilter = LinearMipmapLinearFilter
    tex.generateMipmaps = true
    tex.needsUpdate = true
    return tex
  }

  const set: CropPbrTextureSet = {
    map: configDataTex(albedo, `Mat_Crop_${spec.species}`, true),
    normalMap: configDataTex(normal, `Mat_Crop_${spec.species}`, false),
    roughnessMap: configDataTex(rough, `Mat_Crop_${spec.species}`, false),
  }

  while (pbrAtlasCache.size >= 3) {
    const firstKey = pbrAtlasCache.keys().next().value
    if (!firstKey) break
    pbrAtlasCache.delete(firstKey)
  }
  pbrAtlasCache.set(key, set)
  return set
}

export function makeCropAtlasTexture(spec: CropSpec): DataTexture {
  return makeCropPbrMaps(spec).map
}

// ---------------------------------------------------------------------------
// Botanical & Q-Bouncy MG (Motion-Graphics) Curves
// ---------------------------------------------------------------------------

function quintic01(e0: number, e1: number, x: number): number {
  const t = clamp01((x - e0) / Math.max(1e-5, e1 - e0))
  return t * t * t * (10 + t * (-15 + 6 * t))
}

function quinticUnit(tRaw: number): number {
  const t = clamp01(tRaw)
  return t * t * t * (10 + t * (-15 + 6 * t))
}

const RICHARDS_K = 6.2
const RICHARDS_M = 0.38
const RICHARDS_NU = 0.68
const RICHARDS_R0 = Math.pow(1 + Math.exp(RICHARDS_K * RICHARDS_M), -1 / RICHARDS_NU)
const RICHARDS_R1 = Math.pow(1 + Math.exp(-RICHARDS_K * (1 - RICHARDS_M)), -1 / RICHARDS_NU)
const RICHARDS_SPAN = Math.max(1e-6, RICHARDS_R1 - RICHARDS_R0)

function richardsUnit(tRaw: number): number {
  const t = clamp01(tRaw)
  if (t <= 0) return 0
  if (t >= 1) return 1
  const z = quinticUnit(t)
  const r = Math.pow(1 + Math.exp(-RICHARDS_K * (z - RICHARDS_M)), -1 / RICHARDS_NU)
  return clamp01((r - RICHARDS_R0) / RICHARDS_SPAN)
}

function evalMgPop(tRaw: number, amp: number): number {
  const u = clamp01(tRaw)
  if (u <= 0) return 0
  if (u >= 1) return 1
  if (amp <= 1e-4) return richardsUnit(u)
  const inv = 1 - u
  const fastCarrier = 1 - Math.pow(inv, 3.8)
  const entryBlend = MathUtils.smoothstep(u, 0, 0.14)
  const carrier = MathUtils.lerp(richardsUnit(u), fastCarrier, Math.min(1, amp * 2.8) * entryBlend)
  const phase = Math.pow(u, 1.38)
  const wave = Math.sin(Math.PI * 2 * phase)
  const damp = Math.pow(inv, 0.92) * MathUtils.smoothstep(u, 0.0, 0.16)
  return Math.max(0, carrier + amp * 1.18 * wave * damp)
}

function evalMgStagePulse(s: number, overshoot: number): number {
  if (overshoot <= 1e-3 || s <= 0.05 || s >= 3.95) return 0
  let pulse = 0
  for (const trig of [1.0, 2.0, 3.0]) {
    const u = (s - trig) / 0.34
    if (u > 0 && u < 1) {
      const env = Math.sin(Math.PI * u) * (1 - u)
      const wave = -Math.sin(Math.PI * 2 * Math.pow(u, 0.88))
      pulse += env * wave * overshoot * 0.14
    }
  }
  return pulse
}

// ---------------------------------------------------------------------------
// Developmental Phytomer & Sculpted Organ Data Structures
// ---------------------------------------------------------------------------

// Local displacements in fruit radii, from the runner up and over the
// shoulder to the stem basin. Their sum is (1.34, 1.38).
const GOURD_ARCH = [[0.04, 0.87], [0.23, 0.62], [0.36, 0.32], [0.38, 0.07]] as const
const GOURD_NECK = [[0.24, -0.04], [0.12, -0.17], [-0.03, -0.29]] as const
const GOURD_REACH = [...GOURD_ARCH, ...GOURD_NECK].reduce((sum, [x]) => sum + x, 0)
const GOURD_SOCKET_Y = 1.38

export type CropAxisKind = 'main' | 'branch' | 'truss' | 'pedicel' | 'tassel'

export interface CropPhytomerAxis {
  id: number
  kind: CropAxisKind
  parentAxis: number
  parentNode: number
  rootOrigin: [number, number, number]
  internodes: number
  matLengths: Float32Array
  totalMatLen: number
  sOn: Float32Array
  sFull: Float32Array
  restDirs: Float32Array
  nodeRadii: Float32Array
  bendDirX: number
  bendDirZ: number
  bowCompliance: number
  wiltCompliance: number
  wiltAnchorNode: number
  wiltStartS: number
  wiltEndS: number
  downstreamFruits: Int32Array
  gourdIndex?: number
  gourdNeck?: boolean
  vertStart: number
  radialSegs: number
  ochreRings: number
  greenRings: number
  hasTipCap: boolean
}

export type CropLeafContour =
  | 'cotyledon'
  | 'tomato-lobed'
  | 'strawberry-scallop'
  | 'sunflower-cordate'
  | 'chili-ovate'
  | 'corn-ribbon'
  | 'corn-husk'
  | 'carrot-pinnate'
  | 'cabbage-cup'
  | 'pumpkin-palmate'
  | 'eggplant-scallop'

export interface CropPlumpLeafDef {
  contour: CropLeafContour
  axisId: number
  nodeIdx: number
  azimuth: number
  radialOffset: number
  sideRollRad: number
  length: number
  width: number
  thickness: number
  sOn: number
  sFull: number
  sWiltStart: number
  sWiltEnd: number
  sAbsciseStart: number
  sAbsciseEnd: number
  absciseTargetY: number
  budElevRad: number
  matElevRad: number
  ageDriftRad: number
  wiltDropRad: number
  matArch: number
  matDroop: number
  huskPeelRad: number
  earIndex?: number
  vertStart: number
  ringCols: number
  greenSegs: number
  ochreSegs: number
}

export interface CropFloralStarDef {
  isCalyx: boolean
  isPointedStar: boolean
  axisId: number
  nodeIdx: number
  faceDir: [number, number, number]
  radius: number
  petalCount: number
  hasCenterButton: boolean
  buttonHeightMul: number
  sOn: number
  sFull: number
  sFoldStart: number
  sFoldEnd: number
  sWiltStart: number
  sWiltEnd: number
  budCupRad: number
  openReflexRad: number
  vertStart: number
}

export interface CropFruitDef {
  species: CropSpecies
  silkStart?: number
  axisId: number
  nodeIdx: number
  radius: number
  sSet: number
  sSizeFull: number
  sRipeStart: number
  sRipeEnd: number
  maxRipeBoundary: number
  unripeTileLu: number
  sWiltStart: number
  sWiltEnd: number
  outDirX: number
  outDirZ: number
  vertStart: number
  lonSegs: number
  witherSegs: number
  ripeSegs: number
  unripeSegs: number
}

export interface CropSeedDef {
  x: number
  y: number
  z: number
  yaw: number
  radius: number
  vertStart: number
}

export interface CropStakeDef {
  x: number
  y: number
  z: number
  radius: number
  height: number
  sOn: number
  sFull: number
  radialSegs: number
  vertStart: number
}

export interface CropRigScratch {
  maxNodesPerAxis: number
  axisNodePos: Float32Array
  axisNodeTan: Float32Array
  axisNodeSide: Float32Array
  axisNodeBin: Float32Array
  axisNodeArc: Float32Array
  axisNodeRad: Float32Array
  axisTotLen: Float32Array
  axisBoundary: Float32Array
  fruitMass: Float32Array
  fruitWidth: Float32Array
  fruitHeight: Float32Array
  earTilt: Float32Array
  rachisPos: Float32Array
  rachisTan: Float32Array
  rachisSide: Float32Array
  rachisUp: Float32Array
}

export interface CropHarvestFruitInfo {
  /** 0-based fruit index (`0 .. fruits.length - 1`). */
  index: number
  /** Canonical 1-based identifier (`"Fruit_01"`, `"Fruit_02"`, ...). */
  id: string
  /** Canonical child bone name on exported SkeletalMesh (`"Fruit_01"`, `"Fruit_02"`, ...). */
  boneName: string
  /** Canonical sub-mesh name in separate mode & live scene graph (`"Fruit_01"`, `"Fruit_02"`, ...). */
  meshName: string
  /** Exact Stage-4 stem/pedicel attachment socket `[x, y, z]` in plant-root coordinates (meters). */
  pivot: [number, number, number]
  /** Stage-4 geometric bounding-box center `[x, y, z]` in plant-root coordinates (meters). */
  center: [number, number, number]
  /** Stage-4 fruit radius parameter (meters). */
  radius: number
  /** Whether this fruit is fully ripe at Stage 4 (`true` for hero ripe fruits, `false` for young companion fruits). */
  ripeAtStage4: boolean
  /** Triangle count of this fruit sub-mesh (including its persistent calyx / corn husk / sunflower ray corona). */
  triangles: number
}

export interface CropGeometryPartBinding {
  /** `-1` for `Crop_Body`, `0 .. fruits.length - 1` for `Fruit_01 .. Fruit_0N`. */
  fruitIndex: number
  /** Bone index in `[Root, Fruit_01, ..., Fruit_0N]` (`0` for `Crop_Body`, `1 .. N` for fruits). */
  boneIndex: number
  /** Local mesh origin `[px, py, pz]` subtracted from plant-root `rigData` coordinates (`[0,0,0]` for `Crop_Body`, `info.pivot` for `Fruit_k`). */
  localOrigin: [number, number, number]
  /** Mapping from local sub-mesh vertex `0 .. localVerts - 1` -> unified `rigData` master vertex `0 .. totalVerts - 1`. */
  masterVerts: Int32Array
}

export interface CropHarvestFruitPart {
  info: CropHarvestFruitInfo
  geometry: BufferGeometry
}

export interface CropRigEvalCache {
  stageS: number
  overshoot: number
  withNormals: boolean
  pos: Float32Array
  norm: Float32Array
}

export interface CropRigData {
  spec: CropSpec
  rootY: number
  groundFloorY: number
  heroCameraAzimuth: number
  stakes: CropStakeDef[]
  axes: CropPhytomerAxis[]
  leaves: CropPlumpLeafDef[]
  stars: CropFloralStarDef[]
  fruits: CropFruitDef[]
  seeds: CropSeedDef[]
  basePos: Float32Array
  baseNorm: Float32Array
  baseCol: Float32Array
  scratch: CropRigScratch
  harvestFruits?: CropHarvestFruitInfo[]
  evalCache?: CropRigEvalCache
}

// ---------------------------------------------------------------------------
// Watertight `FrontSide` 3D Mesh Topology Allocators
// ---------------------------------------------------------------------------

interface MeshAcc {
  pos: number[]
  nor: number[]
  uv: number[]
  col: number[]
  idx: number[]
}

function makeMeshAcc(): MeshAcc {
  return { pos: [], nor: [], uv: [], col: [] , idx: [] }
}

function pushDummyVert(acc: MeshAcc, tile: OrganTileId, lu: number, lv: number, shade: number): number {
  const id = (acc.pos.length / 3) | 0
  const [tu, tv] = tileUv(tile, lu, lv)
  const clampedShade = MathUtils.clamp(shade, 0.72, 1.0)
  acc.pos.push(0, 0, 0)
  acc.nor.push(0, 1, 0)
  acc.uv.push(tu, tv)
  acc.col.push(clampedShade, clampedShade, clampedShade)
  return id
}

function allocateStakeTopology(acc: MeshAcc, radialSegs: number): number {
  const vertStart = (acc.pos.length / 3) | 0
  const stride = radialSegs + 1
  const ringV = [0.04, 0.86, 0.90]
  const ringSh = [0.90, 0.99, 1.00]
  for (let r = 0; r < 3; r++) {
    for (let s = 0; s <= radialSegs; s++) {
      pushDummyVert(acc, 0, s / radialSegs, ringV[r], ringSh[r])
    }
  }
  for (let r = 0; r < 2; r++) {
    for (let s = 0; s < radialSegs; s++) {
      const a = vertStart + r * stride + s, b = a + 1, c = a + stride, d = c + 1
      acc.idx.push(a, b, d, a, d, c)
    }
  }
  const topRing = vertStart + 2 * stride
  const capApex = pushDummyVert(acc, 0, 0.5, 0.98, 1.00)
  for (let s = 0; s < radialSegs; s++) {
    acc.idx.push(topRing + s, topRing + s + 1, capApex)
  }
  return vertStart
}

function allocateAxisTubeTopology(
  acc: MeshAcc,
  radialSegs: number,
  ochreRings: number,
  greenRings: number,
  hasTipCap: boolean,
  stemTile: OrganTileId,
): number {
  const vertStart = (acc.pos.length / 3) | 0
  const stride = radialSegs + 1

  const b0Base = (acc.pos.length / 3) | 0
  for (let r = 0; r < ochreRings; r++) {
    const p = r / (ochreRings - 1)
    const sh = 0.88 + 0.12 * p
    for (let s = 0; s <= radialSegs; s++) pushDummyVert(acc, 6, 0.46 + 0.08 * (s / radialSegs), p, sh)
  }
  for (let r = 0; r < ochreRings - 1; r++) {
    for (let s = 0; s < radialSegs; s++) {
      const a = b0Base + r * stride + s, b = a + 1, c = a + stride, d = c + 1
      acc.idx.push(a, b, d, a, d, c)
    }
  }

  const b1Base = (acc.pos.length / 3) | 0
  for (let r = 0; r < greenRings; r++) {
    const p = r / (greenRings - 1)
    const sh = 0.90 + 0.10 * p
    for (let s = 0; s <= radialSegs; s++) pushDummyVert(acc, stemTile, s / radialSegs, p, sh)
  }
  for (let r = 0; r < greenRings - 1; r++) {
    for (let s = 0; s < radialSegs; s++) {
      const a = b1Base + r * stride + s, b = a + 1, c = a + stride, d = c + 1
      acc.idx.push(a, b, d, a, d, c)
    }
  }

  if (hasTipCap) {
    const topRing = b1Base + (greenRings - 1) * stride
    const tipV = pushDummyVert(acc, stemTile, 0.5, 0.98, 1.00)
    for (let s = 0; s < radialSegs; s++) acc.idx.push(topRing + s, topRing + s + 1, tipV)
  }
  return vertStart
}

const LEAF_RING_COLS = 8
const LEAF_RING_LAT = [0.0, 0.56, 1.00, 0.62, 0.0, -0.62, -1.00, -0.56] as const
const LEAF_RING_THK = [0.58, 0.72, 0.10, -0.38, -0.50, -0.38, 0.10, 0.72] as const
const LEAF_RING_NX = [0.0, 0.18, 0.40, 0.26, 0.0, -0.26, -0.40, -0.18] as const
const LEAF_RING_NY = [1.0, 0.98, 0.92, -0.96, -1.0, -0.96, 0.92, 0.98] as const
const LEAF_RING_SHADE = [1.00, 1.00, 0.96, 0.86, 0.84, 0.86, 0.96, 1.00] as const
const RACHIS_STATIONS = 15

function allocatePlumpLeafTopology(
  acc: MeshAcc,
  greenSegs: number,
  ochreSegs: number,
  brightnessMul: number,
  tipWarmthMinV: number,
): number {
  const vertStart = (acc.pos.length / 3) | 0
  const cols = LEAF_RING_COLS

  const gBase = (acc.pos.length / 3) | 0
  for (let r = 0; r <= greenSegs; r++) {
    const p = r / greenSegs
    const lv = MathUtils.lerp(tipWarmthMinV, 0.96, p)
    for (let c = 0; c < cols; c++) {
      const lu = 0.5 + LEAF_RING_LAT[c] * 0.48
      const sh = MathUtils.clamp((0.92 + 0.08 * p) * LEAF_RING_SHADE[c] * brightnessMul, 0.74, 1.00)
      pushDummyVert(acc, 2, lu, lv, sh)
    }
  }
  for (let r = 0; r < greenSegs; r++) {
    for (let c = 0; c < cols; c++) {
      const cn = (c + 1) % cols
      const a = gBase + r * cols + c
      const b = gBase + r * cols + cn
      const d = gBase + (r + 1) * cols + c
      const e = gBase + (r + 1) * cols + cn
      acc.idx.push(a, b, e, a, e, d)
    }
  }

  const wBase = (acc.pos.length / 3) | 0
  for (let r = 0; r <= ochreSegs; r++) {
    const p = r / ochreSegs
    const lv = 0.22 + 0.74 * p
    for (let c = 0; c < cols; c++) {
      const lu = 0.5 + LEAF_RING_LAT[c] * 0.48
      const sh = MathUtils.clamp((0.90 + 0.10 * p) * LEAF_RING_SHADE[c], 0.74, 1.00)
      pushDummyVert(acc, 6, lu, lv, sh)
    }
  }
  for (let r = 0; r < ochreSegs; r++) {
    for (let c = 0; c < cols; c++) {
      const cn = (c + 1) % cols
      const a = wBase + r * cols + c
      const b = wBase + r * cols + cn
      const d = wBase + (r + 1) * cols + c
      const e = wBase + (r + 1) * cols + cn
      acc.idx.push(a, b, e, a, e, d)
    }
  }

  const lastRing = wBase + ochreSegs * cols
  const tipCap = pushDummyVert(acc, 6, 0.5, 0.98, 0.99)
  for (let c = 0; c < cols; c++) {
    const cn = (c + 1) % cols
    acc.idx.push(lastRing + c, lastRing + cn, tipCap)
  }

  return vertStart
}

function allocateFloralStarTopology(
  acc: MeshAcc,
  petalCount: number,
  isCalyx: boolean,
  hasCenterButton: boolean,
  isPointedStar = true,
): number {
  const vertStart = (acc.pos.length / 3) | 0
  const tile: OrganTileId = isCalyx ? 8 : 3
  const hub = pushDummyVert(acc, tile, 0.5, 0.06, 0.96)
  const isRoundedObovate = !isCalyx && !isPointedStar && petalCount <= 10

  for (let k = 0; k < petalCount; k++) {
    if (isRoundedObovate) {
      const vBaseL = pushDummyVert(acc, tile, 0.22, 0.16, 0.97)
      const vBaseR = pushDummyVert(acc, tile, 0.78, 0.16, 0.97)
      const vMidL = pushDummyVert(acc, tile, 0.04, 0.54, 0.99)
      const vMidC = pushDummyVert(acc, tile, 0.50, 0.58, 1.00)
      const vMidR = pushDummyVert(acc, tile, 0.96, 0.54, 0.99)
      const vTipL = pushDummyVert(acc, tile, 0.18, 0.86, 1.00)
      const vTipC = pushDummyVert(acc, tile, 0.50, 0.97, 1.00)
      const vTipR = pushDummyVert(acc, tile, 0.82, 0.86, 1.00)
      const bBaseL = pushDummyVert(acc, tile, 0.22, 0.16, 0.88)
      const bBaseR = pushDummyVert(acc, tile, 0.78, 0.16, 0.88)
      const bMidL = pushDummyVert(acc, tile, 0.04, 0.54, 0.92)
      const bMidR = pushDummyVert(acc, tile, 0.96, 0.54, 0.92)

      acc.idx.push(
        hub, vBaseL, vBaseR,
        vBaseL, vMidL, vMidC,
        vBaseL, vMidC, vBaseR,
        vBaseR, vMidC, vMidR,
        vMidL, vTipL, vMidC,
        vMidC, vTipL, vTipC,
        vMidC, vTipC, vTipR,
        vMidC, vTipR, vMidR,
        hub, bBaseR, bBaseL,
        bBaseL, bBaseR, bMidR,
        bBaseL, bMidR, bMidL,
        bMidL, bMidR, vTipR,
        bMidL, vTipR, vTipC,
        bMidL, vTipC, vTipL,
      )
    } else {
      const vBaseL = pushDummyVert(acc, tile, 0.20, 0.18, 0.97)
      const vBaseR = pushDummyVert(acc, tile, 0.80, 0.18, 0.97)
      const vMidL = pushDummyVert(acc, tile, 0.06, 0.58, 0.99)
      const vMidC = pushDummyVert(acc, tile, 0.50, 0.62, 1.00)
      const vMidR = pushDummyVert(acc, tile, 0.94, 0.58, 0.99)
      const vTip = pushDummyVert(acc, tile, 0.50, 0.96, 1.00)
      const bBaseL = pushDummyVert(acc, tile, 0.20, 0.18, 0.88)
      const bBaseR = pushDummyVert(acc, tile, 0.80, 0.18, 0.88)
      const bMidL = pushDummyVert(acc, tile, 0.06, 0.58, 0.92)
      const bMidR = pushDummyVert(acc, tile, 0.94, 0.58, 0.92)

      acc.idx.push(
        hub, vBaseL, vBaseR,
        vBaseL, vMidL, vMidC,
        vBaseL, vMidC, vBaseR,
        vBaseR, vMidC, vMidR,
        vMidL, vTip, vMidC,
        vMidC, vTip, vMidR,
        hub, bBaseR, bBaseL,
        bBaseL, bBaseR, bMidR,
        bBaseL, bMidR, bMidL,
        bMidL, bMidR, vTip,
      )
    }
  }

  if (hasCenterButton) {
    const btnApex = pushDummyVert(acc, 9, 0.5, 0.95, 1.00)
    const btnSegs = 8
    const ringStart = (acc.pos.length / 3) | 0
    for (let s = 0; s < btnSegs; s++) {
      pushDummyVert(acc, 9, s / btnSegs, 0.18, 0.96)
    }
    for (let s = 0; s < btnSegs; s++) {
      acc.idx.push(btnApex, ringStart + s, ringStart + ((s + 1) % btnSegs))
    }
  }

  return vertStart
}

function allocateFruitTopology(
  acc: MeshAcc,
  lonSegs: number,
  witherSegs: number,
  ripeSegs: number,
  unripeSegs: number,
  unripeTileLu: number,
): number {
  const vertStart = (acc.pos.length / 3) | 0
  const stride = lonSegs + 1

  const emitBand = (rings: number, tile: OrganTileId, fixedLu: number, shTop: number, shBot: number) => {
    const base = (acc.pos.length / 3) | 0
    for (let iv = 0; iv <= rings; iv++) {
      const p = iv / rings
      const sh = MathUtils.lerp(shTop, shBot, p)
      for (let iu = 0; iu <= lonSegs; iu++) {
        const u = iu / lonSegs
        const lu = fixedLu >= 0 ? fixedLu : u
        pushDummyVert(acc, tile, lu, 1 - p, sh)
      }
    }
    for (let iv = 0; iv < rings; iv++) {
      for (let iu = 0; iu < lonSegs; iu++) {
        const a = base + iv * stride + iu, b = a + 1, c = a + stride, d = c + 1
        acc.idx.push(a, b, d, a, d, c)
      }
    }
  }

  emitBand(witherSegs, 7, -1, 0.98, 0.88)
  emitBand(ripeSegs, 5, -1, 1.00, 0.93)
  emitBand(unripeSegs, 4, unripeTileLu, 1.00, 0.93)
  return vertStart
}

const SILK_STRANDS = 4, SILK_SEGMENTS = 5, SILK_SIDES = 5
const SILK_VERTS = SILK_STRANDS * (SILK_SEGMENTS + 1) * SILK_SIDES

function allocateCornSilk(acc: MeshAcc): number {
  const start = acc.pos.length / 3
  for (let k = 0; k < SILK_STRANDS; k++) {
    for (let i = 0; i <= SILK_SEGMENTS; i++) {
      const ring = acc.pos.length / 3
      for (let j = 0; j < SILK_SIDES; j++) {
        const a = pushDummyVert(acc, 10, 0.24 + 0.12 * k, i / SILK_SEGMENTS, 0.94 - 0.2 * i / SILK_SEGMENTS)
        const b = ring + (j + 1) % SILK_SIDES
        if (i < SILK_SEGMENTS) acc.idx.push(a, b, b + SILK_SIDES, a, b + SILK_SIDES, a + SILK_SIDES)
      }
    }
  }
  return start
}

function allocateSeedTopology(acc: MeshAcc): number {
  const vertStart = (acc.pos.length / 3) | 0
  const lon = 8, lat = 4, stride = lon + 1
  for (let iv = 0; iv <= lat; iv++) {
    const p = iv / lat
    for (let iu = 0; iu <= lon; iu++) {
      pushDummyVert(acc, 10, iu / lon, 1 - p, 0.92 + 0.08 * (1 - p))
    }
  }
  for (let iv = 0; iv < lat; iv++) {
    for (let iu = 0; iu < lon; iu++) {
      const a = vertStart + iv * stride + iu, b = a + 1, c = a + stride, d = c + 1
      acc.idx.push(a, b, d, a, d, c)
    }
  }
  return vertStart
}

function moundHeight(radius: number, t: number) {
  return t >= 1 ? 0 : radius * 0.14 * Math.pow(Math.cos(t * Math.PI * 0.5), 0.65)
}

// Sample the sloping mound under the lower quarter of the fruit. Outside
// the mound a trailing pumpkin rests directly on the plot floor.
function pumpkinSupportY(radius: number, x: number, z: number, width: number, height: number) {
  const distance = (Math.abs(x) ** 3.2 + Math.abs(z) ** 3.2) ** (1 / 3.2)
  let contact = 0
  for (let i = 0; i <= 4; i++) {
    const angle = i * Math.PI / 16
    const cos = Math.cos(angle)
    const inward = width * 1.08 * (1 + 0.16 * cos * cos) * Math.sin(angle)
    const t = Math.max(0, distance - inward) / (0.96 * radius)
    contact = Math.max(contact, 0.94 * moundHeight(radius, t) - height * 0.8 * (1 - cos))
  }
  return contact
}

function buildSoilMoundGeometry(radius: number): { geo: BufferGeometry; apexY: number } {
  const lon = 24, lat = 5
  const bedH = radius * 0.14
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], col: number[] = [], idx: number[] = []

  const superR = (phi: number): number => {
    const ca = Math.pow(Math.abs(Math.cos(phi)), 3.2)
    const sa = Math.pow(Math.abs(Math.sin(phi)), 3.2)
    return radius * 0.96 * Math.pow(ca + sa, -1 / 3.2)
  }

  for (let ir = 0; ir <= lat; ir++) {
    const t = ir / lat
    const yBase = moundHeight(radius, t)
    for (let ia = 0; ia <= lon; ia++) {
      const phi = (ia / lon) * Math.PI * 2
      const r = t * superR(phi)
      const x = Math.cos(phi) * r
      const z = Math.sin(phi) * r
      const y = ir === lat ? 0 : yBase * (0.96 + 0.04 * Math.cos(phi * 4 + ir))
      const n = new Vector3(x * 0.25, radius * 0.95, z * 0.25).normalize()
      const [tu, tv] = tileUv(11, (x / (radius * 2)) + 0.5, (z / (radius * 2)) + 0.5)
      const sh = 0.88 + 0.12 * (y / Math.max(1e-4, bedH))
      pos.push(x, y, z)
      nor.push(n.x, n.y, n.z)
      uv.push(tu, tv)
      col.push(sh, sh, sh)
    }
  }

  const stride = lon + 1
  for (let ir = 0; ir < lat; ir++) {
    for (let ia = 0; ia < lon; ia++) {
      const a = ir * stride + ia, b = a + 1, c = a + stride, d = c + 1
      idx.push(a, b, d, a, d, c)
    }
  }

  const botCenter = (pos.length / 3) | 0
  const [btu, btv] = tileUv(11, 0.5, 0.5)
  pos.push(0, 0, 0); nor.push(0, -1, 0); uv.push(btu, btv); col.push(0.76, 0.76, 0.76)
  const outerBase = lat * stride
  for (let ia = 0; ia < lon; ia++) {
    idx.push(botCenter, outerBase + ia, outerBase + ia + 1)
  }

  const geo = new BufferGeometry()
  geo.name = 'CropSoilMound'
  geo.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3))
  geo.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3))
  geo.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2))
  geo.setAttribute('color', new BufferAttribute(new Float32Array(col), 3))
  geo.setIndex(idx)
  geo.computeBoundingBox()
  geo.computeBoundingSphere()
  return { geo, apexY: bedH * 0.94 }
}

// ---------------------------------------------------------------------------
// `桃花岛`-Grade Species-Specific Builders
// ---------------------------------------------------------------------------

export interface BuiltCropPlant {
  cropGeometry: BufferGeometry
  fruitParts: CropHarvestFruitPart[]
  soilGeometry?: BufferGeometry
  material: MeshStandardMaterial
  soilMaterial?: MeshStandardMaterial
  rigData: CropRigData
  triangles: number
  leafCount: number
  flowerCount: number
  fruitCount: number
}

export function buildCropPlant(
  rawSpec: CropSpec | undefined,
  seed: number,
  lodOpt?: { cardReduction?: number; woodDetail?: number },
): BuiltCropPlant {
  const spec: CropSpec = { ...defaultCrop, ...(rawSpec ?? {}) }
  const random = rng(seedFor(seed, 4201))
  const detail = MathUtils.clamp(lodOpt?.woodDetail ?? 1, 0.35, 1)
  const keepRatio = Math.max(0.45, 1 - (lodOpt?.cardReduction ?? 0) * 0.65)

  const pbr = makeCropPbrMaps(spec)
  const material = new MeshStandardMaterial({
    name: `Mat_Crop_${spec.species}`,
    map: pbr.map,
    normalMap: pbr.normalMap,
    normalScale: new Vector2(0.88, 0.88),
    roughnessMap: pbr.roughnessMap,
    roughness: 1.0,
    metalness: 0.0,
    vertexColors: true,
    emissive: new Color('#0e1d07'),
    emissiveIntensity: 0.08,
    side: FrontSide,
  })

  let soilGeometry: BufferGeometry | undefined
  let soilMaterial: MeshStandardMaterial | undefined
  let rootY = 0
  if (spec.soilMound) {
    const mound = buildSoilMoundGeometry(spec.soilRadius)
    soilGeometry = mound.geo
    rootY = mound.apexY
    soilMaterial = new MeshStandardMaterial({
      name: 'Mat_Crop_Soil',
      map: pbr.map,
      normalMap: pbr.normalMap,
      normalScale: new Vector2(0.75, 0.75),
      roughnessMap: pbr.roughnessMap,
      roughness: 1.0,
      metalness: 0.0,
      vertexColors: true,
      side: FrontSide,
    })
  }

  const acc = makeMeshAcc()
  const stakes: CropStakeDef[] = []
  const axes: CropPhytomerAxis[] = []
  const leaves: CropPlumpLeafDef[] = []
  const stars: CropFloralStarDef[] = []
  const fruits: CropFruitDef[] = []
  const seeds: CropSeedDef[] = []

  const seedBaseR = 0.0085
  for (let sk = 0; sk < 3; sk++) {
    const sang = sk * ((Math.PI * 2) / 3) + 0.4
    const sdist = seedBaseR * 1.45
    seeds.push({
      x: Math.cos(sang) * sdist,
      y: rootY + seedBaseR * 0.24,
      z: Math.sin(sang) * sdist,
      yaw: sang + 0.7,
      radius: seedBaseR,
      vertStart: allocateSeedTopology(acc),
    })
  }

  const addRusticStake = (x: number, z: number, radius: number, height: number) => {
    stakes.push({
      x,
      y: rootY,
      z,
      radius,
      height,
      sOn: 1.06,
      sFull: 1.48,
      radialSegs: 6,
      vertStart: allocateStakeTopology(acc, 6),
    })
  }

  const GOLDEN = GOLDEN_ANGLE_RAD
  const baseYaw = random() * Math.PI * 2
  // 3/4 Isometric Hero Presentation Azimuth (`+X/+Z` front-right stage with subtle organic seed variation)
  const heroAz = Math.PI * 0.34 + (random() - 0.5) * 0.22
  const mainSegs = detail >= 0.65 ? 7 : 5
  const subSegs = detail >= 0.65 ? 5 : 4

  const addAxis = (cfg: {
    kind: CropAxisKind
    parentAxis: number
    parentNode: number
    rootOrigin?: [number, number, number]
    matLengths: number[]
    sOn: number[]
    sFull: number[]
    restDirs: [number, number, number][]
    nodeRadii: number[]
    bendDirX: number
    bendDirZ: number
    bowCompliance: number
    wiltCompliance: number
    wiltAnchorNode?: number
    wiltStartS?: number
    wiltEndS?: number
    radialSegs?: number
    ochreRings?: number
    greenRings?: number
    hasTipCap?: boolean
  }): number => {
    const N = cfg.matLengths.length
    const matL = new Float32Array(cfg.matLengths)
    let totalMatLen = 0
    for (let i = 0; i < N; i++) totalMatLen += matL[i]
    const rDirs = new Float32Array(N * 3)
    for (let i = 0; i < N; i++) {
      const d = cfg.restDirs[i]
      const l = Math.hypot(d[0], d[1], d[2]) || 1
      rDirs[i * 3] = d[0] / l
      rDirs[i * 3 + 1] = d[1] / l
      rDirs[i * 3 + 2] = d[2] / l
    }
    const radialSegs = cfg.radialSegs ?? subSegs
    const ochreRings = cfg.ochreRings ?? Math.max(4, N + 1)
    const greenRings = cfg.greenRings ?? Math.max(5, N + 2)
    const hasTipCap = cfg.hasTipCap ?? true
    const vertStart = allocateAxisTubeTopology(acc, radialSegs, ochreRings, greenRings, hasTipCap, cfg.kind === 'tassel' ? 3 : 1)
    const id = axes.length
    axes.push({
      id,
      kind: cfg.kind,
      parentAxis: cfg.parentAxis,
      parentNode: cfg.parentNode,
      rootOrigin: cfg.rootOrigin ?? [0, rootY, 0],
      internodes: N,
      matLengths: matL,
      totalMatLen: Math.max(1e-4, totalMatLen),
      sOn: new Float32Array(cfg.sOn),
      sFull: new Float32Array(cfg.sFull),
      restDirs: rDirs,
      nodeRadii: new Float32Array(cfg.nodeRadii),
      bendDirX: cfg.bendDirX,
      bendDirZ: cfg.bendDirZ,
      bowCompliance: cfg.bowCompliance,
      wiltCompliance: cfg.wiltCompliance,
      wiltAnchorNode: cfg.wiltAnchorNode ?? 0,
      wiltStartS: cfg.wiltStartS ?? 4.10,
      wiltEndS: cfg.wiltEndS ?? 4.90,
      downstreamFruits: new Int32Array(0),
      vertStart,
      radialSegs,
      ochreRings,
      greenRings,
      hasTipCap,
    })
    return id
  }

  const addPlumpLeaf = (cfg: {
    contour: CropLeafContour
    axisId: number
    nodeIdx: number
    azimuth: number
    radialOffset?: number
    sideRollRad?: number
    length: number
    width: number
    thickness?: number
    sOn: number
    sFull: number
    sWiltStart: number
    sWiltEnd: number
    brightnessMul?: number
    tipWarmthMinV?: number
    sAbsciseStart?: number
    sAbsciseEnd?: number
    absciseTargetY?: number
    budElevRad?: number
    matElevRad?: number
    ageDriftRad?: number
    wiltDropRad?: number
    matArch?: number
    matDroop?: number
    huskPeelRad?: number
    earIndex?: number
    greenSegs?: number
    ochreSegs?: number
  }) => {
    const gSeg = cfg.greenSegs ?? (detail >= 0.55 ? 10 : 6)
    const wSeg = cfg.ochreSegs ?? (detail >= 0.55 ? 4 : 2)
    const vertStart = allocatePlumpLeafTopology(
      acc,
      gSeg,
      wSeg,
      cfg.brightnessMul ?? 1.0,
      cfg.tipWarmthMinV ?? 0.05,
    )
    leaves.push({
      contour: cfg.contour,
      axisId: cfg.axisId,
      nodeIdx: cfg.nodeIdx,
      azimuth: cfg.azimuth,
      radialOffset: cfg.radialOffset ?? 0,
      sideRollRad: cfg.sideRollRad ?? 0,
      length: cfg.length,
      width: cfg.width,
      thickness: cfg.thickness ?? Math.max(0.0042, cfg.length * 0.025),
      sOn: cfg.sOn,
      sFull: cfg.sFull,
      sWiltStart: cfg.sWiltStart,
      sWiltEnd: cfg.sWiltEnd,
      sAbsciseStart: cfg.sAbsciseStart ?? 99,
      sAbsciseEnd: cfg.sAbsciseEnd ?? 100,
      absciseTargetY: cfg.absciseTargetY ?? 0,
      budElevRad: cfg.budElevRad ?? 1.15,
      matElevRad: cfg.matElevRad ?? 0.34,
      ageDriftRad: cfg.ageDriftRad ?? 0.10,
      wiltDropRad: cfg.wiltDropRad ?? 1.08,
      matArch: cfg.matArch ?? 0.34,
      matDroop: cfg.matDroop ?? 0.44,
      huskPeelRad: cfg.huskPeelRad ?? 0,
      earIndex: cfg.earIndex,
      vertStart,
      ringCols: LEAF_RING_COLS,
      greenSegs: gSeg,
      ochreSegs: wSeg,
    })
  }

  const addTenderCotyledons = (hypocotylNode: number, cotLen: number) => {
    const absciseY = spec.soilMound ? Math.max(0.004, rootY * 0.45) : 0.003
    for (let c = 0; c < 2; c++) {
      const az = baseYaw + c * Math.PI + 0.32
      addPlumpLeaf({
        contour: 'cotyledon',
        axisId: 0,
        nodeIdx: hypocotylNode,
        azimuth: az,
        length: cotLen,
        width: cotLen * 0.58,
        thickness: Math.max(0.0045, cotLen * 0.045),
        sOn: 0.08 + c * 0.04,
        sFull: 0.72 + c * 0.05,
        sWiltStart: 1.30 + c * 0.04,
        sWiltEnd: 1.66 + c * 0.04,
        sAbsciseStart: 1.66 + c * 0.04,
        sAbsciseEnd: 1.94 + c * 0.04,
        absciseTargetY: absciseY,
        brightnessMul: 1.00,
        tipWarmthMinV: 0.14,
        budElevRad: 1.05,
        matElevRad: 0.24,
        ageDriftRad: 0.14,
        wiltDropRad: 0.80,
        matArch: 0.38,
        matDroop: 0.26,
        greenSegs: 6,
        ochreSegs: 2,
      })
    }
  }

  // Keep harvest slots stable across LODs. Reduce fruit tessellation instead.
  const fruitTarget = Math.max(1, Math.round(spec.fruitCount))
  const flowerTarget = Math.max(fruitTarget, Math.round(spec.flowerCount * keepRatio))

  const fruitSurface = (u: number, lon: number, ripe = 10, green = 7, dry = 6) => {
    const lonSegs = detail >= 0.6 ? lon : Math.max(10, Math.round(lon * 0.7))
    const ripeSegs = detail >= 0.6 ? ripe : Math.max(6, Math.round(ripe * 0.62))
    const unripeSegs = detail >= 0.6 ? green : 5
    const witherSegs = detail >= 0.6 ? dry : 4
    return {
      vertStart: allocateFruitTopology(acc, lonSegs, witherSegs, ripeSegs, unripeSegs, u),
      lonSegs, witherSegs, ripeSegs, unripeSegs,
    }
  }

  const axisFruits = new Map<number, number[]>()
  const registerDownstreamFruit = (leafAxisId: number, fruitIdx: number) => {
    let cur = leafAxisId
    while (cur >= 0) {
      let arr = axisFruits.get(cur)
      if (!arr) { arr = []; axisFruits.set(cur, arr) }
      arr.push(fruitIdx)
      cur = axes[cur].parentAxis
    }
  }

  const bendX = Math.cos(baseYaw + 0.42)
  const bendZ = Math.sin(baseYaw + 0.42)

  // =========================================================================
  // SPECIES 1: TOMATO — `桃花岛 ShuCai007` Lush Stake-Hugging Foliage + 5-Star Golden Blossoms + Mid-Clustered Coral Tomatoes!
  // =========================================================================
  if (spec.species === 'tomato') {
    const vineH = Math.max(0.56, spec.height * 0.66)
    const stemR = Math.min(0.0115, Math.max(0.0078, spec.stemRadius * 0.65))
    const stakeX = -0.014 * bendX
    const stakeZ = -0.014 * bendZ
    // Cedar stake finial peeks charmingly ~5.5 cm above the upper foliage (`ShuCai007` iconic silhouette!),
    // and leans gently (~20 deg) in Stage 5 autumn wilt so `s5.height < s4.height`!
    addRusticStake(stakeX, stakeZ, 0.0125, vineH * 1.14)

    const N = 8
    const hypLen = Math.min(0.092, Math.max(0.072, vineH * 0.145))
    const remH = Math.max(0.24, vineH - hypLen)
    const weights = [1.02, 1.08, 1.06, 1.00, 0.92, 0.82, 0.68]
    const wSum = weights.reduce((a, b) => a + b, 0)
    const matLengths = [hypLen, ...weights.map(w => (remH * w) / wSum)]
    const sOn = [0.04]
    const sFull = [0.84]

    const helixR = 0.022
    const nodePts: [number, number, number][] = [
      [stakeX + helixR * Math.cos(baseYaw), 0, stakeZ + helixR * Math.sin(baseYaw)],
      [stakeX + helixR * Math.cos(baseYaw + 0.18), hypLen, stakeZ + helixR * Math.sin(baseYaw + 0.18)],
    ]
    let curY = hypLen
    for (let j = 1; j < N; j++) {
      curY += matLengths[j]
      const f = j / (N - 1)
      const ang = baseYaw + 0.18 + f * Math.PI * 2.25
      const r = helixR * (1 - 0.18 * f)
      nodePts.push([stakeX + r * Math.cos(ang), curY, stakeZ + r * Math.sin(ang)])
    }

    const restDirs: [number, number, number][] = []
    const segRealLens: number[] = []
    for (let j = 0; j < N; j++) {
      const dx = nodePts[j + 1][0] - nodePts[j][0]
      const dy = nodePts[j + 1][1] - nodePts[j][1]
      const dz = nodePts[j + 1][2] - nodePts[j][2]
      segRealLens.push(Math.hypot(dx, dy, dz))
      restDirs.push([dx, dy, dz])
    }

    const nodeRadii = [stemR * 1.14, stemR * 1.00]
    for (let j = 1; j < N; j++) {
      const f = (j - 1) / (N - 2)
      const on = 0.96 + f * 1.36
      sOn.push(on)
      sFull.push(Math.min(2.88, on + 0.54))
      nodeRadii.push(stemR * MathUtils.lerp(0.94, 0.44, Math.pow(f, 0.82)))
    }

    const mainId = addAxis({
      kind: 'main',
      parentAxis: -1,
      parentNode: 0,
      rootOrigin: [nodePts[0][0], rootY, nodePts[0][2]],
      matLengths: segRealLens,
      sOn,
      sFull,
      restDirs,
      nodeRadii,
      bendDirX: bendX,
      bendDirZ: bendZ,
      bowCompliance: 0.04,
      wiltCompliance: 1.55,
      wiltAnchorNode: 3,
      radialSegs: mainSegs,
      ochreRings: 8,
      greenRings: 10,
    })

    addTenderCotyledons(1, Math.max(0.095, spec.leafSize * 0.46))

    // Compact arching petioles (`5..8 cm`) + Lush, broad, umbrella-arching pinnate tomato leaves hugging the stake (`ShuCai007`!)
    const compoundCount = resolveStylizedLeafBudget('tomato', spec.leafCount, keepRatio)
    const heroLeafL = Math.max(0.20, spec.leafSize * 0.86)

    for (let k = 0; k < compoundCount; k++) {
      const frac = k / Math.max(1, compoundCount - 1)
      const pNode = Math.min(N, 2 + Math.round(frac * (N - 2)))
      const isCrown = pNode >= N - 1
      const az = heroAz + 0.68 + k * GOLDEN
      const dx = Math.cos(az), dz = Math.sin(az)
      // Short compact petiole (`~5..8 cm`) so leaves hug the wooden stake richly instead of sticking out on long rods!
      const petLen = spec.spread * (isCrown ? 0.15 : 0.23 - 0.05 * frac)
      const birthS = Math.min(2.36, 0.98 + frac * 1.30)

      const petAxis = addAxis({
        kind: 'branch',
        parentAxis: mainId,
        parentNode: pNode,
        matLengths: [petLen * 0.52, petLen * 0.48],
        sOn: [birthS, birthS + 0.08],
        sFull: [Math.min(2.86, birthS + 0.44), Math.min(2.92, birthS + 0.54)],
        restDirs: isCrown
          ? [[dx * 0.65, 0.76, dz * 0.65], [dx * 0.84, 0.54, dz * 0.84]]
          : [[dx * 0.84, 0.54, dz * 0.84], [dx * 0.96, 0.24, dz * 0.96]],
        nodeRadii: [stemR * 0.52, stemR * 0.40, stemR * 0.28],
        bendDirX: dx,
        bendDirZ: dz,
        bowCompliance: 0.08,
        wiltCompliance: isCrown ? 1.48 : 0.92,
        radialSegs: subSegs,
        ochreRings: 3,
        greenRings: 4,
        hasTipCap: false,
      })

      const termLen = heroLeafL * (isCrown ? 0.84 : 1.02 - 0.10 * frac)
      // 1. Lush Umbrella-Arching Hero Pinnate Terminal Blade (`12` green segs for silky rounded lobe contour!)
      addPlumpLeaf({
        contour: 'tomato-lobed',
        axisId: petAxis,
        nodeIdx: 2,
        azimuth: az,
        radialOffset: 0.0015,
        length: termLen,
        width: termLen * 0.66,
        sOn: birthS + 0.06,
        sFull: Math.min(2.92, birthS + 0.56),
        sWiltStart: 4.06 + frac * 0.16,
        sWiltEnd: 4.80 + frac * 0.14,
        brightnessMul: 0.94 + 0.06 * frac,
        tipWarmthMinV: 0.04 + 0.10 * frac,
        budElevRad: 0.95,
        matElevRad: isCrown ? 0.30 : 0.06 + frac * 0.16,
        ageDriftRad: 0.08,
        wiltDropRad: 1.04,
        matArch: 0.44,
        matDroop: 0.78, // Graceful umbrella droop like `ShuCai007`!
        greenSegs: 12,
        ochreSegs: 4,
      })

      // 2. Pair of Snug Basal Side Leaflets flanking the petiole (`ShuCai007` compound base leaflets!)
      for (const side of [-1, 1] as const) {
        const latLen = termLen * (0.46 + (side > 0 ? 0.03 : -0.02))
        addPlumpLeaf({
          contour: 'tomato-lobed',
          axisId: petAxis,
          nodeIdx: 1,
          azimuth: az + side * 1.44,
          radialOffset: 0.0015,
          sideRollRad: side * 0.34,
          length: latLen,
          width: latLen * 0.58,
          sOn: birthS + 0.02 + (side > 0 ? 0.02 : 0),
          sFull: Math.min(2.90, birthS + 0.50),
          sWiltStart: 4.04 + frac * 0.16,
          sWiltEnd: 4.78 + frac * 0.14,
          brightnessMul: 0.92 + 0.06 * frac,
          tipWarmthMinV: 0.04 + 0.08 * frac,
          budElevRad: 0.98,
          matElevRad: isCrown ? 0.34 : 0.18 + frac * 0.12,
          ageDriftRad: 0.06,
          wiltDropRad: 0.96,
          matArch: 0.34,
          matDroop: 0.58,
          greenSegs: 7,
          ochreSegs: 3,
        })
      }
    }

    // Mid-High Stake-Hugging Tomato Cluster & Bold 5-Star Golden Blossoms (`ShuCai007 L2 & L3`!)
    const heroFruitCount = Math.min(5, fruitTarget)
    const totalFloral = Math.max(heroFruitCount, Math.min(6, flowerTarget))
    const tomatoWindowOffsets = [-0.94, 0.78, -0.30, 1.47, -1.62, 0.32]
    for (let k = 0; k < totalFloral; k++) {
      const frac = totalFloral > 1 ? k / (totalFloral - 1) : 0.4
      const az = heroAz + tomatoWindowOffsets[k % tomatoWindowOffsets.length]
      const ox = Math.cos(az), oz = Math.sin(az)
      // Anchor on nodes `3..6` (`mid-to-upper vine`, NEVER dragging on the ground!) with compact curved pedicels!
      const pNode = 3 + Math.floor(k / 2) * 2
      const reach = Math.max(spec.spread * 0.46, spec.fruitSize * 2.46) * (1 - 0.14 * frac)
      const pedOn = 2.05 + frac * 0.32

      const pedId = addAxis({
        kind: 'truss',
        parentAxis: mainId,
        parentNode: pNode,
        matLengths: [reach * 0.56, reach * 0.34, 0.024],
        sOn: [pedOn, pedOn + 0.08, pedOn + 0.14],
        sFull: [pedOn + 0.44, pedOn + 0.50, Math.min(2.92, pedOn + 0.56)],
        restDirs: [
          [ox * 0.86, 0.50, oz * 0.86],
          [ox * 0.95, 0.08, oz * 0.95],
          [ox * 0.22, -0.97, oz * 0.22],
        ],
        nodeRadii: [stemR * 0.42, stemR * 0.34, stemR * 0.26, stemR * 0.22],
        bendDirX: ox,
        bendDirZ: oz,
        bowCompliance: 0.12,
        wiltCompliance: 0.42,
        radialSegs: 5,
        ochreRings: 3,
        greenRings: 4,
        hasTipCap: false,
      })

      const sizeJitter = k === 0 ? 1.12 : (k === 1 ? 1.02 : 0.94 - 0.06 * frac)
      const fRad = Math.min(0.076, spec.fruitSize * 0.98) * sizeJitter
      const calR = Math.max(0.042, fRad * 0.78)

      stars.push({
        isCalyx: true,
        isPointedStar: true,
        axisId: pedId,
        nodeIdx: 3,
        faceDir: [0, 1, 0],
        radius: calR,
        petalCount: 6,
        hasCenterButton: false,
        buttonHeightMul: 0.7,
        sOn: pedOn + 0.10,
        sFull: Math.min(2.92, pedOn + 0.46),
        sFoldStart: 99,
        sFoldEnd: 100,
        sWiltStart: 4.15,
        sWiltEnd: 4.88,
        budCupRad: 0.95,
        openReflexRad: -0.44,
        vertStart: allocateFloralStarTopology(acc, 6, true, false),
      })

      if (k < flowerTarget) {
        const keepBloomingAtS4 = spec.indeterminate && k >= heroFruitCount
        stars.push({
          isCalyx: false,
          isPointedStar: true,
          axisId: pedId,
          nodeIdx: 3,
          faceDir: [ox * 0.82, 0.56, oz * 0.82],
          radius: Math.max(0.068, calR * 1.48), // Bold, charismatic 5-star golden tomato blossoms (`ShuCai007 L2`)!
          petalCount: 5,
          hasCenterButton: true,
          buttonHeightMul: 1.55,
          sOn: pedOn + 0.16,
          sFull: Math.min(2.96, pedOn + 0.50),
          sFoldStart: keepBloomingAtS4 ? 4.08 : 3.10 + frac * 0.22,
          sFoldEnd: keepBloomingAtS4 ? 4.55 : 3.52 + frac * 0.22,
          sWiltStart: 4.12,
          sWiltEnd: 4.85,
          budCupRad: 1.22,
          openReflexRad: -0.10,
          vertStart: allocateFloralStarTopology(acc, 5, false, true),
        })
      }

      if (k < heroFruitCount) {
        const isApricotRipening = spec.indeterminate && heroFruitCount >= 4 && k === heroFruitCount - 1
        const fIdx = fruits.length
        fruits.push({
          species: 'tomato',
          axisId: pedId,
          nodeIdx: 3,
          radius: fRad * (isApricotRipening ? 0.86 : 1.0),
          sSet: 3.04 + frac * 0.24,
          sSizeFull: 3.66 + frac * 0.22,
          sRipeStart: 3.42 + frac * 0.24,
          sRipeEnd: 3.92 + frac * 0.06,
          maxRipeBoundary: isApricotRipening ? 0.058 : 0.975,
          unripeTileLu: isApricotRipening ? 0.84 : 0.18,
          sWiltStart: 4.12 + frac * 0.12,
          sWiltEnd: 4.86 + frac * 0.10,
          outDirX: ox,
          outDirZ: oz,
          ...fruitSurface(isApricotRipening ? 0.84 : 0.18, 20),
        })
        registerDownstreamFruit(pedId, fIdx)
      }
    }
  }

  // =========================================================================
  // SPECIES 2: STRAWBERRY — 3-Tier Paraboloid Trifoliate Rosette + Cuneate Non-Overlapping Fans + Hero-Window Berries!
  // =========================================================================
  else if (spec.species === 'strawberry') {
    const bp = bauplanForSpecies('strawberry')
    const crownH = Math.min(0.056, Math.max(0.044, spec.height * 0.14))
    const stemR = Math.min(0.0115, Math.max(0.0075, spec.stemRadius * 0.76))
    const hx = Math.cos(heroAz), hz = Math.sin(heroAz)

    const mainId = addAxis({
      kind: 'main',
      parentAxis: -1,
      parentNode: 0,
      matLengths: [crownH * 0.62, crownH * 0.20, crownH * 0.18],
      sOn: [0.04, 0.94, 1.42],
      sFull: [0.80, 1.50, 2.16],
      restDirs: [[0, 1, 0], [-hx * 0.05, 1, -hz * 0.05], [-hx * 0.08, 1, -hz * 0.08]],
      nodeRadii: [stemR * 1.48, stemR * 1.26, stemR * 1.02, stemR * 0.78],
      bendDirX: hx,
      bendDirZ: hz,
      bowCompliance: 0,
      wiltCompliance: 0.38,
      wiltAnchorNode: 1,
      radialSegs: 6,
      ochreRings: 3,
      greenRings: 4,
    })

    addTenderCotyledons(1, Math.max(0.068, spec.leafSize * 0.40))

    // 3-Tier Paraboloid Fountain Rosette (`5` petioles default = `15` well-spaced cuneate leaflets, zero flat pancake!)
    const petioleCount = resolveStylizedLeafBudget('strawberry', spec.leafCount, keepRatio)
    const mosaic = planRosetteLeafMosaic({
      count: petioleCount,
      heroCenterAz: heroAz,
      heroHalfWindowRad: bp.heroWindowHalfAngleRad,
      jitterSeed: seed * 0.017,
    })

    for (let k = 0; k < mosaic.length; k++) {
      const slot = mosaic[k]
      const tier = bp.tiers[slot.tierIndex]
      const az = slot.azimuth
      const dx = Math.cos(az), dz = Math.sin(az)
      const reach = spec.spread * tier.reachRatio * (0.96 + (k % 2) * 0.07)
      const petSegs = buildParaboloidPetioleSegments(az, reach, tier.beta0Deg, tier.beta1Deg)
      const birthS = tier.sOnBase + (k % 2) * 0.10

      const petId = addAxis({
        kind: 'branch',
        parentAxis: mainId,
        parentNode: slot.tierIndex === 2 ? 3 : 2,
        matLengths: petSegs.matLengths,
        sOn: [birthS, birthS + 0.08],
        sFull: [Math.min(2.76, birthS + 0.46), Math.min(2.84, birthS + 0.56)],
        restDirs: petSegs.restDirs,
        nodeRadii: [stemR * 0.48, stemR * 0.38, stemR * 0.28],
        bendDirX: dx,
        bendDirZ: dz,
        bowCompliance: 0.06,
        wiltCompliance: slot.tierIndex === 2 ? 1.08 : 0.84,
        radialSegs: 5,
        ochreRings: 3,
        greenRings: 4,
        hasTipCap: false,
      })

      const centerL = Math.max(0.118, spec.leafSize * 0.96 * tier.bladeScale)
      const fan = solveCompoundLeafletFan({
        centerLength: centerL,
        widthRatio: 0.66,
        lateralScale: 0.82,
        petioluleRatio: 0.02, // Integrated cuneate petiolule base inside the blade mesh (`radialOffset ~ 0`) -> ZERO detached floating gap!
        profileAt: u => evalStylizedLeafProfile('strawberry-scallop', u),
        clearanceRad: 0.12,
      })

      for (const fanIdx of [-1, 0, 1] as const) {
        const isCenter = fanIdx === 0
        const lfLen = isCenter ? centerL : fan.lateralLength
        const lfWid = isCenter ? fan.centerWidth : fan.lateralWidth
        addPlumpLeaf({
          contour: 'strawberry-scallop',
          axisId: petId,
          nodeIdx: 2,
          azimuth: az + fanIdx * fan.lateralAngleRad,
          radialOffset: 0.0015, // Physically connected directly into the petiole tip!
          sideRollRad: fanIdx * fan.lateralRollRad,
          length: lfLen,
          width: lfWid,
          sOn: birthS + 0.07 + Math.abs(fanIdx) * 0.03,
          sFull: Math.min(2.88, birthS + 0.56),
          sWiltStart: 4.06 + slot.tierFrac * 0.16,
          sWiltEnd: 4.84 + slot.tierFrac * 0.12,
          brightnessMul: 0.94 + 0.06 * slot.tierFrac,
          tipWarmthMinV: 0.04 + 0.12 * slot.tierFrac,
          budElevRad: 1.12,
          matElevRad: tier.bladePitchRad + (isCenter ? fan.centerPitchDeltaRad : fan.lateralPitchDeltaRad),
          ageDriftRad: slot.tierIndex === 2 ? 0.0 : 0.05,
          wiltDropRad: slot.tierIndex === 2 ? 0.96 : 0.78,
          matArch: 0.32,
          matDroop: 0.42,
          greenSegs: 9,
          ochreSegs: 3,
        })
      }
    }

    // Front Amphitheater Hero Presentation Window: Arching Berry Cymes + Rounded 5-Petal White Rosaceae Blossoms!
    const berryCount = Math.min(4, fruitTarget)
    const heroSlotOffsets = [-0.37, 0.32, 1.03, -1.10, 1.66]
    const totalCymes = berryCount
    for (let k = 0; k < totalCymes; k++) {
      const frac = totalCymes > 1 ? k / (totalCymes - 1) : 0.4
      const az = heroAz + heroSlotOffsets[k % heroSlotOffsets.length]
      const ox = Math.cos(az), oz = Math.sin(az)
      const stalkL = Math.max(spec.fruitSize * 3.55, spec.spread * 0.59) * (k % 2 ? 0.98 : 1.07)
      const sBase = 2.04 + frac * 0.26

      const cymeId = addAxis({
        kind: 'truss',
        parentAxis: mainId,
        parentNode: 2,
        matLengths: [stalkL * 0.52, stalkL * 0.36, 0.024],
        sOn: [sBase, sBase + 0.09, sBase + 0.16],
        sFull: [sBase + 0.44, sBase + 0.52, Math.min(2.90, sBase + 0.58)],
        restDirs: [
          [ox * 0.76, 0.65, oz * 0.76],
          [ox * 0.97, 0.18, oz * 0.97],
          [ox * 0.42, -0.91, oz * 0.42],
        ],
        nodeRadii: [stemR * 0.36, stemR * 0.28, stemR * 0.22, stemR * 0.18],
        bendDirX: ox,
        bendDirZ: oz,
        bowCompliance: 0.11,
        wiltCompliance: 0.36,
        radialSegs: 5,
        ochreRings: 3,
        greenRings: 4,
        hasTipCap: false,
      })

      const fRad = spec.fruitSize * (k === 0 ? 0.94 : 0.84 - (k % 3) * 0.04)
      stars.push({
        isCalyx: true,
        isPointedStar: true,
        axisId: cymeId,
        nodeIdx: 3,
        faceDir: [0, 1, 0],
        radius: Math.max(0.036, fRad * 0.86),
        petalCount: 6,
        hasCenterButton: false,
        buttonHeightMul: 0.75,
        sOn: sBase + 0.12,
        sFull: Math.min(2.90, sBase + 0.46),
        sFoldStart: 99,
        sFoldEnd: 100,
        sWiltStart: 4.15,
        sWiltEnd: 4.88,
        budCupRad: 0.90,
        openReflexRad: -0.30,
        vertStart: allocateFloralStarTopology(acc, 6, true, false, true),
      })

      if (k < flowerTarget) {
        stars.push({
          isCalyx: false,
          isPointedStar: false,
          axisId: cymeId,
          nodeIdx: 3,
          faceDir: [ox * 0.58, 0.81, oz * 0.58],
          radius: Math.max(0.052, fRad * 1.16),
          petalCount: 5,
          hasCenterButton: true,
          buttonHeightMul: 0.82,
          sOn: sBase + 0.15,
          sFull: Math.min(2.94, sBase + 0.48),
          sFoldStart: 3.10 + frac * 0.20,
          sFoldEnd: 3.52 + frac * 0.20,
          sWiltStart: 4.14,
          sWiltEnd: 4.85,
          budCupRad: 1.12,
          openReflexRad: 0.06,
          vertStart: allocateFloralStarTopology(acc, 5, false, true, false),
        })
      }

      if (k < berryCount) {
        const isCreamBerry = spec.indeterminate && berryCount >= 3 && k === berryCount - 1
        const fIdx = fruits.length
        fruits.push({
          species: 'strawberry',
          axisId: cymeId,
          nodeIdx: 3,
          radius: fRad * (isCreamBerry ? 0.82 : 1.0),
          sSet: 3.04 + frac * 0.22,
          sSizeFull: 3.68 + frac * 0.20,
          sRipeStart: 3.42 + frac * 0.22,
          sRipeEnd: 3.94 + frac * 0.05,
          maxRipeBoundary: isCreamBerry ? 0.055 : 0.975,
          unripeTileLu: 0.10,
          sWiltStart: 4.14 + frac * 0.12,
          sWiltEnd: 4.86 + frac * 0.10,
          outDirX: ox,
          outDirZ: oz,
          ...fruitSurface(0.10, 18),
        })
        registerDownstreamFruit(cymeId, fIdx)
      }
    }

    // Allocate the remaining flower budget to the crown above the fruit.
    for (let fb = 0; fb < Math.min(2, flowerTarget - berryCount); fb++) {
      const fAz = heroAz + (fb === 0 ? -0.24 : 0.52)
      const fdx = Math.cos(fAz), fdz = Math.sin(fAz)
      const keepAtS4 = fb === 0 && spec.indeterminate
      const topFlwAxis = addAxis({
        kind: 'pedicel',
        parentAxis: mainId,
        parentNode: 3,
        matLengths: [0.086 - fb * 0.012, 0.056],
        sOn: [2.12 + fb * 0.08, 2.22 + fb * 0.08],
        sFull: [2.72 + fb * 0.06, 2.86 + fb * 0.06],
        restDirs: [[fdx * 0.42, 0.91, fdz * 0.42], [fdx * 0.54, 0.84, fdz * 0.54]],
        nodeRadii: [stemR * 0.30, stemR * 0.24, stemR * 0.18],
        bendDirX: fdx,
        bendDirZ: fdz,
        bowCompliance: 0.04,
        wiltCompliance: 0.72,
        radialSegs: 4,
        ochreRings: 3,
        greenRings: 3,
        hasTipCap: false,
      })
      stars.push({
        isCalyx: false,
        isPointedStar: false,
        axisId: topFlwAxis,
        nodeIdx: 2,
        faceDir: [fdx * 0.52, 0.85, fdz * 0.52],
        radius: fb === 0 ? 0.056 : 0.050,
        petalCount: 5,
        hasCenterButton: true,
        buttonHeightMul: 0.82,
        sOn: 2.26 + fb * 0.08,
        sFull: 2.90,
        sFoldStart: keepAtS4 ? 4.08 : 3.24,
        sFoldEnd: keepAtS4 ? 4.60 : 3.64,
        sWiltStart: 4.10,
        sWiltEnd: 4.85,
        budCupRad: 1.12,
        openReflexRad: 0.08,
        vertStart: allocateFloralStarTopology(acc, 5, false, true, false),
      })
    }
  }

  // =========================================================================
  // SPECIES 3: SUNFLOWER — Graceful Ribbed Stalk + Petiolate Heart Leaves + 22-Petal Golden Corona & Fibonacci Dome!
  // =========================================================================
  else if (spec.species === 'sunflower') {
    const sunYaw = 0.20 + (random() - 0.5) * 0.14
    const sunX = Math.sin(sunYaw)
    const sunZ = Math.cos(sunYaw)

    const stalkH = spec.height * 0.62
    const stemR = Math.min(0.020, Math.max(0.013, spec.stemRadius * 0.62))
    const L = resolveStylizedLeafBudget('sunflower', spec.leafCount, keepRatio)
    const N = L + 2
    const hypLen = Math.min(0.11, Math.max(0.075, stalkH * 0.12))
    const remH = Math.max(0.20, stalkH - hypLen)
    const weights: number[] = []
    for (let j = 1; j < N; j++) {
      const f = (j - 1) / (N - 2)
      weights.push(j === N - 1 ? 1.26 : MathUtils.lerp(0.54, 1.05, MathUtils.smoothstep(f, 0, 0.45)))
    }
    const wSum = weights.reduce((a, b) => a + b, 0)
    const matLengths = [hypLen, ...weights.map(w => (remH * w) / wSum)]
    const sOn = [0.04]
    const sFull = [0.84]
    const restDirs: [number, number, number][] = [[0, 1, 0]]
    const nodeRadii = [stemR * 1.15, stemR * 1.02]

    for (let j = 1; j < N; j++) {
      const f = (j - 1) / (N - 2)
      const on = j <= 3 ? 1.00 + (j - 1) * 0.20 : 2.00 + ((j - 4) / Math.max(1, N - 5)) * 0.50
      const full = j <= 3 ? on + 0.55 : on + 0.42
      sOn.push(on)
      sFull.push(full)
      const sway = Math.sin(f * Math.PI) * 0.06
      restDirs.push([-sunX * sway, 1.0, -sunZ * sway])
      const taper = j === N - 1 ? 0.60 : MathUtils.lerp(0.96, 0.64, Math.pow(f, 0.85))
      nodeRadii.push(stemR * taper)
    }

    const mainId = addAxis({
      kind: 'main',
      parentAxis: -1,
      parentNode: 0,
      matLengths,
      sOn,
      sFull,
      restDirs,
      nodeRadii,
      bendDirX: sunX,
      bendDirZ: sunZ,
      bowCompliance: 0.88,
      wiltCompliance: 1.68,
      wiltAnchorNode: Math.max(2, Math.round(N * 0.42)),
      radialSegs: mainSegs,
      ochreRings: Math.max(8, N + 1),
      greenRings: Math.max(9, N + 2),
    })

    addTenderCotyledons(1, Math.max(0.088, spec.leafSize * 0.34))

    const pairAz = sunYaw + Math.PI * 0.5
    for (let k = 0; k < L; k++) {
      const frac = k / (L - 1)
      const nodeIdx = k < 2 ? 2 : k + 1
      const az = k < 2 ? pairAz + k * Math.PI : pairAz + Math.PI * 0.5 + (k - 2) * GOLDEN
      const dx = Math.cos(az), dz = Math.sin(az)
      const birthS = sOn[nodeIdx - 1] + 0.06 + (k === 1 ? 0.05 : 0)
      const lLen = spec.leafSize * (0.98 - 0.36 * Math.pow(frac, 0.9))
      const petLen = lLen * 0.26

      const petId = addAxis({
        kind: 'branch',
        parentAxis: mainId,
        parentNode: nodeIdx,
        matLengths: [petLen * 0.55, petLen * 0.45],
        sOn: [birthS, birthS + 0.06],
        sFull: [k < 3 ? 2.25 : birthS + 0.42, k < 3 ? 2.32 : birthS + 0.48],
        restDirs: [[dx * 0.78, 0.62, dz * 0.78], [dx * 0.94, 0.32, dz * 0.94]],
        nodeRadii: [stemR * 0.34, stemR * 0.26, stemR * 0.20],
        bendDirX: dx,
        bendDirZ: dz,
        bowCompliance: 0.05,
        wiltCompliance: 0.85,
        radialSegs: 4,
        ochreRings: 3,
        greenRings: 3,
        hasTipCap: false,
      })

      addPlumpLeaf({
        contour: 'sunflower-cordate',
        axisId: petId,
        nodeIdx: 2,
        azimuth: az,
        length: lLen,
        width: lLen * 0.86,
        sOn: birthS + 0.04,
        sFull: k < 3 ? 2.35 : birthS + 0.52,
        sWiltStart: 4.04 + frac * 0.20,
        sWiltEnd: 4.82 + frac * 0.14,
        brightnessMul: 0.96 + 0.04 * frac,
        tipWarmthMinV: 0.06 + 0.14 * frac,
        budElevRad: 1.05,
        matElevRad: 0.16 + frac * 0.32,
        ageDriftRad: (1 - frac) * 0.18,
        wiltDropRad: 1.04,
        matArch: 0.28,
        matDroop: 0.52 - 0.18 * frac,
      })
    }

    const emitCapitulum = (
      axId: number,
      ndIdx: number,
      headRadius: number,
      discRadius: number,
      face: [number, number, number],
      delay: number,
    ) => {
      stars.push({
        isCalyx: true,
        isPointedStar: true,
        axisId: axId,
        nodeIdx: ndIdx,
        faceDir: [-face[0], -face[1], -face[2]],
        radius: headRadius * 0.56,
        petalCount: 14,
        hasCenterButton: false,
        buttonHeightMul: 0.7,
        sOn: 2.30 + delay,
        sFull: 2.92 + delay,
        sFoldStart: 99,
        sFoldEnd: 100,
        sWiltStart: 4.15,
        sWiltEnd: 4.88,
        budCupRad: -1.05,
        openReflexRad: 0.45,
        vertStart: allocateFloralStarTopology(acc, 14, true, false),
      })

      stars.push({
        isCalyx: false,
        isPointedStar: false,
        axisId: axId,
        nodeIdx: ndIdx,
        faceDir: face,
        radius: headRadius,
        petalCount: 22,
        hasCenterButton: false,
        buttonHeightMul: 0.7,
        sOn: 2.55 + delay,
        sFull: Math.min(2.98, 2.95 + delay),
        sFoldStart: 4.10,
        sFoldEnd: 4.82,
        sWiltStart: 4.10,
        sWiltEnd: 4.85,
        budCupRad: 1.24,
        openReflexRad: -0.02,
        vertStart: allocateFloralStarTopology(acc, 22, false, false),
      })

      const fIdx = fruits.length
      fruits.push({
        species: 'sunflower',
        axisId: axId,
        nodeIdx: ndIdx,
        radius: discRadius,
        sSet: 2.55 + delay,
        sSizeFull: 3.70 + delay * 0.2,
        sRipeStart: 3.05 + delay,
        sRipeEnd: 3.85 + delay * 0.1,
        maxRipeBoundary: 0.97,
        unripeTileLu: 0.20,
        sWiltStart: 4.16,
        sWiltEnd: 4.90,
        outDirX: face[0],
        outDirZ: face[2],
        ...fruitSurface(0.20, 22),
      })
      registerDownstreamFruit(axId, fIdx)
    }

    const heroHeadR = Math.max(0.24, spec.spread * 0.68)
    const heroDiscR = Math.min(heroHeadR * 0.60, spec.fruitSize * 0.90)
    emitCapitulum(mainId, N, heroHeadR, heroDiscR, [sunX * 0.90, 0.42, sunZ * 0.90], 0)

    const sideHeads = Math.min(2, Math.max(0, spec.flowerCount - 1))
    const sidePerpX = sunZ, sidePerpZ = -sunX
    for (let sb = 0; sb < sideHeads; sb++) {
      const sgn = sb === 0 ? 1 : -1
      const dx = sidePerpX * sgn * 0.95 + sunX * 0.22
      const dz = sidePerpZ * sgn * 0.95 + sunZ * 0.22
      const dl = Math.hypot(dx, dz) || 1
      const ndx = dx / dl, ndz = dz / dl
      const pNode = Math.min(N - 2, Math.round(N * 0.62) + sb)
      const brLen = stalkH * (sb === 0 ? 0.38 : 0.34)
      const brOn = sOn[pNode - 1] + 0.12
      const sideAxis = addAxis({
        kind: 'branch',
        parentAxis: mainId,
        parentNode: pNode,
        matLengths: [brLen * 0.56, brLen * 0.44],
        sOn: [brOn, brOn + 0.12],
        sFull: [brOn + 0.40, brOn + 0.52],
        restDirs: [[ndx * 0.84, 0.54, ndz * 0.84], [ndx * 0.64, 0.76, ndz * 0.64]],
        nodeRadii: [stemR * 0.54, stemR * 0.44, stemR * 0.36],
        bendDirX: ndx,
        bendDirZ: ndz,
        bowCompliance: 0.12,
        wiltCompliance: 1.25,
        radialSegs: subSegs,
        ochreRings: 4,
        greenRings: 5,
      })
      const scale = sb === 0 ? 0.58 : 0.52
      emitCapitulum(
        sideAxis, 2,
        heroHeadR * scale,
        heroDiscR * scale,
        [ndx * 0.62 + sunX * 0.48, 0.48, ndz * 0.62 + sunZ * 0.48],
        0.10 + sb * 0.06,
      )
    }
  }

  // =========================================================================
  // SPECIES 4: CHILI / SWEET BELL PEPPER — `桃花岛 ShuCai001` Stake-Hugging Broad Ovate Leaves + Blocky 4-Ribbed Bell Peppers!
  // =========================================================================
  else if (spec.species === 'chili') {
    const bushH = Math.max(0.46, spec.height * 0.76)
    const stemR = Math.min(0.011, Math.max(0.0072, spec.stemRadius * 0.64))
    const stakeX = -0.014 * bendX
    const stakeZ = -0.014 * bendZ
    addRusticStake(stakeX, stakeZ, 0.0115, bushH * 1.13)

    const hypLen = Math.min(0.086, Math.max(0.064, bushH * 0.17))
    const stemRem = Math.max(0.18, bushH - hypLen)
    const mainId = addAxis({
      kind: 'main',
      parentAxis: -1,
      parentNode: 0,
      rootOrigin: [stakeX + 0.018 * bendX, rootY, stakeZ + 0.018 * bendZ],
      matLengths: [hypLen, stemRem * 0.30, stemRem * 0.28, stemRem * 0.24, stemRem * 0.18],
      sOn: [0.04, 0.95, 1.18, 1.44, 1.86],
      sFull: [0.84, 1.48, 1.72, 1.98, 2.70],
      restDirs: [
        [bendX * 0.12, 1, bendZ * 0.12],
        [-bendX * 0.20, 1, -bendZ * 0.20],
        [bendX * 0.18, 1, bendZ * 0.18],
        [-bendX * 0.14, 1, -bendZ * 0.14],
        [bendX * 0.10, 1, bendZ * 0.10],
      ],
      nodeRadii: [stemR * 1.14, stemR * 1.00, stemR * 0.88, stemR * 0.76, stemR * 0.60, stemR * 0.42],
      bendDirX: bendX,
      bendDirZ: bendZ,
      bowCompliance: 0.04,
      wiltCompliance: 1.50,
      wiltAnchorNode: 2,
      radialSegs: mainSegs,
      ochreRings: 6,
      greenRings: 7,
    })

    addTenderCotyledons(1, Math.max(0.080, spec.leafSize * 0.42))

    // Compact branches (`~8..11 cm`) so lush broad ovate leaves & plump bell peppers hug the wooden stake like `ShuCai001`!
    const branchIds: { id: number; az: number }[] = []
    for (let b = 0; b < 4; b++) {
      const az = heroAz + 1.30 + b * 1.28
      const dx = Math.cos(az), dz = Math.sin(az)
      const brL = spec.spread * 0.39
      const bOn = 1.40 + (b % 2) * 0.12
      const bid = addAxis({
        kind: 'branch',
        parentAxis: mainId,
        parentNode: b < 2 ? 2 : 3,
        matLengths: [brL * 0.54, brL * 0.46],
        sOn: [bOn, bOn + 0.16],
        sFull: [bOn + 0.50, Math.min(2.88, bOn + 0.68)],
        restDirs: [
          [dx * 0.74, 0.67, dz * 0.74],
          [dx * 0.56, 0.83, dz * 0.56],
        ],
        nodeRadii: [stemR * 0.64, stemR * 0.48, stemR * 0.34],
        bendDirX: dx,
        bendDirZ: dz,
        bowCompliance: 0.08,
        wiltCompliance: 1.05,
        radialSegs: subSegs,
        ochreRings: 4,
        greenRings: 5,
      })
      branchIds.push({ id: bid, az })
    }

    const totalLeaves = resolveStylizedLeafBudget('chili', spec.leafCount, keepRatio)
    for (let k = 0; k < totalLeaves; k++) {
      const frac = k / Math.max(1, totalLeaves - 1)
      const crownIndex = k - (totalLeaves - 3)
      const isCrown = crownIndex >= 0
      const br = branchIds[k % branchIds.length]
      const az = isCrown
        ? heroAz + 1.22 + crownIndex * 1.84
        : br.az + ((k < 4 ? 0 : 1) * 1.18 - 0.16)
      // Broad, generous curved pointed-ovate emerald leaves (`ShuCai001` proportions!)
      const lLen = Math.max(0.20, spec.leafSize * (isCrown ? 0.98 : 1.12))
      const birthS = isCrown ? 1.98 + crownIndex * 0.10 : Math.max(axes[br.id].sOn[1] + 0.04, 1.16 + frac * 1.16)
      addPlumpLeaf({
        contour: 'chili-ovate',
        axisId: isCrown ? mainId : br.id,
        nodeIdx: isCrown ? 3 + crownIndex : (k < totalLeaves - 7 ? 1 : 2),
        azimuth: az,
        radialOffset: 0.001,
        sideRollRad: ((k % 3) - 1) * 0.16,
        length: lLen,
        width: lLen * (isCrown ? 0.46 : 0.55),
        sOn: birthS,
        sFull: Math.min(2.90, birthS + 0.56),
        sWiltStart: 4.06 + frac * 0.18,
        sWiltEnd: 4.82 + frac * 0.14,
        brightnessMul: isCrown ? 1.00 : 0.94,
        tipWarmthMinV: isCrown ? 0.10 : 0.04,
        budElevRad: 1.06,
        matElevRad: isCrown ? 0.29 + crownIndex * 0.08 : 0.22 + frac * 0.40,
        ageDriftRad: 0.08,
        wiltDropRad: 1.02,
        matArch: 0.42,
        matDroop: 0.66,
      })
    }

    // 3 to 4 Plump Blocky-Heart 4-Ribbed Coral Bell Peppers Snug Around the Stake (`ShuCai001 L3`!)
    const pepperCount = Math.min(4, fruitTarget)
    const totalFloral = Math.max(pepperCount, Math.min(6, flowerTarget))
    const pepperWindowOffsets = [-1.06, 0.86, -0.35, 1.56, -1.84, 0.45]
    for (let k = 0; k < totalFloral; k++) {
      const frac = totalFloral > 1 ? k / (totalFloral - 1) : 0.4
      const az = heroAz + pepperWindowOffsets[k % pepperWindowOffsets.length]
      const ox = Math.cos(az), oz = Math.sin(az)
      const pNode = Math.min(5, 2 + Math.floor((k + 1) / 2))
      const pedOn = 2.06 + frac * 0.32
      // Anchor directly onto mid-upper main stem on compact curved green pedicels so peppers cluster snugly by the stake!
      const pedId = addAxis({
        kind: 'pedicel',
        parentAxis: mainId,
        parentNode: pNode,
        matLengths: [Math.max(spec.spread * 0.42, spec.fruitSize * 2.12), 0.034],
        sOn: [pedOn, pedOn + 0.08],
        sFull: [Math.min(2.90, pedOn + 0.44), Math.min(2.94, pedOn + 0.50)],
        restDirs: [[ox * 0.88, 0.46, oz * 0.88], [ox * 0.20, -0.98, oz * 0.20]],
        nodeRadii: [stemR * 0.46, stemR * 0.36, stemR * 0.30],
        bendDirX: ox,
        bendDirZ: oz,
        bowCompliance: 0.10,
        wiltCompliance: 0.30,
        radialSegs: 5,
        ochreRings: 3,
        greenRings: 3,
        hasTipCap: false,
      })

      const fRad = Math.min(0.076, spec.fruitSize * 1.06) * (k === 0 ? 1.12 : 0.90 - 0.06 * frac)
      stars.push({
        isCalyx: true,
        isPointedStar: false,
        axisId: pedId,
        nodeIdx: 2,
        faceDir: [0, 1, 0],
        radius: Math.max(0.036, fRad * 0.72),
        petalCount: 5,
        hasCenterButton: false,
        buttonHeightMul: 0.7,
        sOn: pedOn + 0.10,
        sFull: Math.min(2.92, pedOn + 0.44),
        sFoldStart: 99,
        sFoldEnd: 100,
        sWiltStart: 4.15,
        sWiltEnd: 4.88,
        budCupRad: 0.85,
        openReflexRad: -0.30,
        vertStart: allocateFloralStarTopology(acc, 5, true, false),
      })

      if (k < flowerTarget) {
        stars.push({
          isCalyx: false,
          isPointedStar: false,
          axisId: pedId,
          nodeIdx: 2,
          faceDir: [ox * 0.80, 0.60, oz * 0.80],
          radius: Math.max(0.056, fRad * 1.05),
          petalCount: 6, // `ShuCai001 L2` 6-petal porcelain-lilac blossoms!
          hasCenterButton: true,
          buttonHeightMul: 0.75,
          sOn: pedOn + 0.16,
          sFull: Math.min(2.96, pedOn + 0.50),
          sFoldStart: 3.10 + frac * 0.22,
          sFoldEnd: 3.50 + frac * 0.22,
          sWiltStart: 4.14,
          sWiltEnd: 4.85,
          budCupRad: 1.18,
          openReflexRad: -0.08,
          vertStart: allocateFloralStarTopology(acc, 6, false, true, false),
        })
      }

      if (k < pepperCount) {
        const isWarmApricot = spec.indeterminate && pepperCount >= 3 && k === pepperCount - 1
        const fIdx = fruits.length
        fruits.push({
          species: 'chili',
          axisId: pedId,
          nodeIdx: 2,
          radius: fRad * (isWarmApricot ? 0.86 : 1.0),
          sSet: 3.04 + frac * 0.22,
          sSizeFull: 3.68 + frac * 0.20,
          sRipeStart: 3.44 + frac * 0.22,
          sRipeEnd: 3.94 + frac * 0.05,
          maxRipeBoundary: isWarmApricot ? 0.055 : 0.975,
          unripeTileLu: isWarmApricot ? 0.86 : 0.14,
          sWiltStart: 4.14 + frac * 0.12,
          sWiltEnd: 4.86 + frac * 0.10,
          outDirX: ox,
          outDirZ: oz,
          ...fruitSurface(isWarmApricot ? 0.86 : 0.14, 20),
        })
        registerDownstreamFruit(pedId, fIdx)
      }
    }
  }

  // =========================================================================
  // SPECIES 5: SWEET CORN — Jointed Culm + Sweeping Sword Ribbons + Golden Tassel & 3D Kernel Ears!
  // =========================================================================
  else if (spec.species === 'corn') {
    const culmH = spec.height * 0.81
    const stemR = MathUtils.clamp(spec.stemRadius * 0.94, 0.009, 0.036)
    const totalLeaves = resolveStylizedLeafBudget('corn', spec.leafCount, keepRatio)
    const N = totalLeaves + 2 // node 1 is reserved for the juvenile blade
    const colLen = Math.min(0.105, culmH * 0.09)
    const remH = culmH - colLen
    const weights: number[] = []
    for (let j = 1; j < N; j++) {
      const f = (j - 1) / Math.max(1, N - 2)
      weights.push(0.88 + 0.30 * Math.sin(f * Math.PI * 0.85))
    }
    const wSum = weights.reduce((a, b) => a + b, 0)
    const matLengths = [colLen, ...weights.map(w => (remH * w) / wSum)]
    const sOn = [0.04]
    const sFull = [0.82]
    const restDirs: [number, number, number][] = [[0, 1, 0]]
    const nodeRadii = [stemR * 1.16, stemR * 1.06]

    for (let j = 1; j < N; j++) {
      const f = (j - 1) / Math.max(1, N - 2)
      const on = 0.92 + f * 1.44
      sOn.push(on)
      sFull.push(Math.min(2.86, on + 0.56))
      restDirs.push([bendX * 0.02 * Math.sin(j), 1.0, bendZ * 0.02 * Math.cos(j)])
      nodeRadii.push(stemR * MathUtils.lerp(1.0, 0.42, Math.pow(f, 0.85)))
    }

    const mainId = addAxis({
      kind: 'main',
      parentAxis: -1,
      parentNode: 0,
      matLengths,
      sOn,
      sFull,
      restDirs,
      nodeRadii,
      bendDirX: bendX,
      bendDirZ: bendZ,
      bowCompliance: 0.02,
      wiltCompliance: 1.42,
      wiltAnchorNode: 3,
      radialSegs: mainSegs,
      ochreRings: 8,
      greenRings: 9,
    })

    // The first juvenile blade unfurls from the coleoptile.
    const seedBlade = Math.min(0.195, spec.height * 0.16)
    addPlumpLeaf({
      contour: 'corn-ribbon', axisId: mainId, nodeIdx: 1,
      azimuth: heroAz - 1.25, length: seedBlade, width: seedBlade * 0.26,
      sOn: 0.14, sFull: 0.9, sWiltStart: 1.3, sWiltEnd: 1.64,
      sAbsciseStart: 1.62, sAbsciseEnd: 1.92, absciseTargetY: rootY,
      budElevRad: 1.45, matElevRad: 0.84, matArch: 0.38, matDroop: 0.87,
    })

    // Botanical Monocot Rule: strictly 1 sheathing ribbon blade per jointed culm node + spiral-distichous progression!
    for (let k = 0; k < totalLeaves; k++) {
      const frac = k / Math.max(1, totalLeaves - 1)
      const nodeIdx = k + 2
      // Keep the two ranks on the flanks and rear at ear height.
      const az = heroAz + Math.PI / 2 + k * Math.PI
        + (k % 2 ? -1 : 1) * (0.18 + 0.55 * Math.sin(2.10 * k - 0.70))
        + (random() - 0.5) * 0.16
      const birthS = Math.max(0.92, sOn[Math.max(0, nodeIdx - 1)] + 0.04 + frac * 0.16)
      const lLen = spec.leafSize * (0.69 + 0.47 * Math.sin(Math.pow(frac, 0.80) * Math.PI))
      const reach = MathUtils.clamp(spec.spread / spec.leafSize, 0.40, 1.4)
      addPlumpLeaf({
        contour: 'corn-ribbon',
        axisId: mainId,
        nodeIdx,
        azimuth: az,
        radialOffset: 0,
        sideRollRad: (k % 2 ? -1 : 1) * (0.23 + random() * 0.26),
        length: lLen,
        width: lLen * (0.24 - frac * 0.045),
        thickness: lLen * 0.016,
        sOn: birthS,
        sFull: Math.min(2.90, birthS + 0.66),
        sWiltStart: 4.04 + frac * 0.22,
        sWiltEnd: 4.82 + frac * 0.14,
        brightnessMul: 0.95 + 0.05 * frac,
        tipWarmthMinV: 0.08 + 0.14 * frac,
        budElevRad: 1.32,
        matElevRad: 0.44 + frac * 0.68 + (1 - reach) * 0.42,
        ageDriftRad: (1 - frac) * 0.15,
        wiltDropRad: 0.98,
        matArch: 0.62 - frac * 0.30,
        matDroop: 1.26 - 0.64 * frac,
        greenSegs: detail > 0.6 ? 14 : 9,
        ochreSegs: 6,
      })
    }

    // A terminal panicle with a dominant central spike and alternating
    // spindle-shaped spikelets. Each one follows a node on the parent spike.
    const laterals = MathUtils.clamp(Math.round(spec.flowerCount * keepRatio), 1, 8)
    const spikeLen = spec.height * 0.19
    for (let tb = 0; tb <= laterals; tb++) {
      const center = tb === 0
      const az = heroAz + 1.26 + (tb - 1) * Math.PI * 2 / laterals
      const dx = Math.cos(az), dz = Math.sin(az)
      const len = spikeLen * (center ? 1 : 0.69 + random() * 0.17)
      const spread = center ? 0.04 : 0.47 + random() * 0.24
      const count = detail >= 0.6 ? 6 : 4
      const start = 2.36 + tb * 0.018
      const plume = addAxis({
        kind: 'tassel', parentAxis: mainId, parentNode: N,
        matLengths: Array(count).fill(len / count),
        sOn: Array.from({ length: count }, (_, i) => start + i * 0.04),
        sFull: Array.from({ length: count }, (_, i) => 2.78 + i * 0.036),
        restDirs: Array.from({ length: count }, (_, i) => {
          const pitch = spread * (0.65 + i / count)
          return [dx * Math.sin(pitch), Math.cos(pitch), dz * Math.sin(pitch)]
        }),
        nodeRadii: Array.from({ length: count + 1 }, (_, i) => stemR * (0.19 - 0.12 * i / count)),
        bendDirX: dx, bendDirZ: dz, bowCompliance: 0, wiltCompliance: 0.58,
        radialSegs: 4, ochreRings: 4, greenRings: count + 1,
      })
      for (let nd = 1; nd <= count; nd++) {
        const side = nd % 2 ? -0.38 : 0.38
        const reach = len * (0.20 - 0.06 * nd / count)
        const on = start + nd * 0.046
        const dir: [number, number, number] = [dx * spread - dz * side, 0.85, dz * spread + dx * side]
        addAxis({
          kind: 'tassel', parentAxis: plume, parentNode: nd,
          matLengths: [reach * 0.42, reach * 0.58], restDirs: [dir, dir],
          sOn: [on, on + 0.02], sFull: [2.96, 3],
          nodeRadii: [stemR * 0.105, stemR * (center ? 0.32 : 0.24), stemR * 0.025],
          bendDirX: dx, bendDirZ: dz, bowCompliance: 0, wiltCompliance: 0.22,
          radialSegs: 4, ochreRings: 3, greenRings: 4,
        })
      }
    }

    const earNodes = [0.65, 0.45, 0.32]
    const earAngles = [-0.87, 0.96, -2.25]
    const earCount = Math.min(3, fruitTarget)
    for (let ei = 0; ei < earCount; ei++) {
      const pNode = 1 + Math.round((N - 2) * earNodes[ei])
      const eAz = heroAz + earAngles[ei]
      const ox = Math.cos(eAz), oz = Math.sin(eAz)
      const cobR = spec.fruitSize * (1 - ei * 0.12)
      const shank = stemR + cobR * 0.61
      const shankId = addAxis({
        kind: 'truss', parentAxis: mainId, parentNode: pNode,
        matLengths: [shank * 0.65, shank * 0.55],
        sOn: [2.30 + ei * 0.10, 2.44 + ei * 0.10],
        sFull: [2.80 + ei * 0.05, 2.95],
        restDirs: [[ox, 0.48, oz], [ox * 0.54, 0.84, oz * 0.54]],
        nodeRadii: [stemR * 0.65, stemR * 0.58, stemR * 0.52],
        bendDirX: ox, bendDirZ: oz, bowCompliance: 0.08, wiltCompliance: 0.30,
        radialSegs: 6, ochreRings: 3, greenRings: 5, hasTipCap: false,
      })
      const fIdx = fruits.length
      fruits.push({
        species: 'corn', axisId: shankId, nodeIdx: 2, radius: cobR,
        sSet: 2.54 + ei * 0.10, sSizeFull: 3.90 + ei * 0.04,
        sRipeStart: 3.16 + ei * 0.08, sRipeEnd: 3.88 + ei * 0.05,
        maxRipeBoundary: 0.978, unripeTileLu: 0.12,
        sWiltStart: 4.18, sWiltEnd: 4.90, outDirX: ox, outDirZ: oz,
        ...fruitSurface(0.12, 20, 16, 8, 7),
        silkStart: detail >= 0.6 ? allocateCornSilk(acc) : undefined,
      })
      registerDownstreamFruit(shankId, fIdx)
      for (let h = 0; h < 3; h++) {
        addPlumpLeaf({
          contour: 'corn-husk', axisId: shankId, nodeIdx: 2, earIndex: fIdx,
          azimuth: eAz + Math.PI + h * (Math.PI * 2 / 3),
          length: cobR * 3.08, width: cobR * 1.46,
          sOn: 2.48 + ei * 0.10, sFull: 2.95,
          sWiltStart: 4.04 + ei * 0.06, sWiltEnd: 4.80 + ei * 0.06,
          huskPeelRad: h === 0 ? 0.18 : h === 1 ? 0.66 : 0.83,
          greenSegs: 10, ochreSegs: 5,
        })
      }
    }
  }

  // =========================================================================
  // SPECIES 6: CARROT — `桃花岛 ShuCai003` Iconic Emerged Conical Tangerine Carrot + 5 Lush Fountain Fronds!
  // =========================================================================
  else if (spec.species === 'carrot') {
    const bp = bauplanForSpecies('carrot')
    const stemR = Math.min(0.012, Math.max(0.008, spec.stemRadius * 0.78))
    const hx = Math.cos(heroAz), hz = Math.sin(heroAz)
    const tapRad = spec.fruitSize

    // Node 0->1: locked hypocotyl (`0.038 m`, `< 1.5 mm` drift); Node 1->2: crown collar rising to apex of tall emerged carrot (`~0.142 m`)!
    const hypH = 0.038
    const crownRise = Math.max(0.012, tapRad * 2.34 - hypH)
    const mainId = addAxis({
      kind: 'main',
      parentAxis: -1,
      parentNode: 0,
      matLengths: [hypH, crownRise, 0.012],
      sOn: [0.04, 2.38, 1.55],
      sFull: [0.80, 3.74, 2.25],
      restDirs: [[0, 1, 0], [0, 1, 0], [-hx * 0.04, 1, -hz * 0.04]],
      nodeRadii: [stemR * 1.45, stemR * 1.25, stemR * 1.08, stemR * 0.82],
      bendDirX: hx,
      bendDirZ: hz,
      bowCompliance: 0,
      wiltCompliance: 0.28,
      wiltAnchorNode: 1,
      radialSegs: 6,
      ochreRings: 3,
      greenRings: 4,
    })

    addTenderCotyledons(1, Math.max(0.072, spec.leafSize * 0.36))

    // 5 Lush Fountain-Arching Plume Fronds springing directly from the carrot's green crown collar (`ShuCai003`!)
    const frondCount = resolveStylizedLeafBudget('carrot', spec.leafCount, keepRatio)
    const mosaic = planRosetteLeafMosaic({
      count: frondCount,
      heroCenterAz: heroAz,
      heroHalfWindowRad: bp.heroWindowHalfAngleRad,
      jitterSeed: seed * 0.023,
    })

    for (let k = 0; k < mosaic.length; k++) {
      const slot = mosaic[k]
      const tier = bp.tiers[slot.tierIndex]
      const az = slot.azimuth
      const dx = Math.cos(az), dz = Math.sin(az)
      // Short sturdy fountain base (`~3..4.5 cm`) so the leafy green plume flows directly out of the carrot top!
      const petReach = spec.spread * (0.12 + 0.08 * tier.reachRatio)
      const petSegs = buildParaboloidPetioleSegments(
        az,
        petReach,
        Math.min(68, Math.max(54, tier.beta0Deg + 10)),
        Math.min(34, Math.max(18, tier.beta1Deg + 20)),
      )
      const birthS = tier.sOnBase + (k % 2) * 0.10

      const petId = addAxis({
        kind: 'branch',
        parentAxis: mainId,
        parentNode: slot.tierIndex === 2 ? 3 : 2,
        matLengths: petSegs.matLengths,
        sOn: [birthS, birthS + 0.08],
        sFull: [Math.min(2.76, birthS + 0.46), Math.min(2.86, birthS + 0.56)],
        restDirs: petSegs.restDirs,
        nodeRadii: [stemR * 0.72, stemR * 0.56, stemR * 0.42],
        bendDirX: dx,
        bendDirZ: dz,
        bowCompliance: 0.04,
        wiltCompliance: 1.12,
        radialSegs: 5,
        ochreRings: 3,
        greenRings: 4,
        hasTipCap: false,
      })

      const frondL = Math.max(0.145, spec.leafSize * 0.94 * tier.bladeScale)
      addPlumpLeaf({
        contour: 'carrot-pinnate',
        axisId: petId,
        nodeIdx: 2,
        azimuth: az,
        sideRollRad: ((k % 2) ? 1 : -1) * 0.36,
        length: frondL,
        width: frondL * 0.59,
        sOn: birthS + 0.06,
        sFull: Math.min(2.90, birthS + 0.58),
        sWiltStart: 4.05 + slot.tierFrac * 0.18,
        sWiltEnd: 4.84 + slot.tierFrac * 0.12,
        brightnessMul: 0.95 + 0.05 * slot.tierFrac,
        tipWarmthMinV: 0.05 + 0.12 * slot.tierFrac,
        budElevRad: 1.28,
        matElevRad: Math.min(1.08, tier.bladePitchRad + 0.42 + slot.tierIndex * 0.10),
        ageDriftRad: slot.tierIndex === 2 ? 0.0 : 0.05,
        wiltDropRad: 1.06,
        matArch: 0.58,
        matDroop: 1.04, // Graceful palm-fountain outward arch (`ShuCai003`!)
        greenSegs: detail > 0.6 ? 24 : 15,
        ochreSegs: 4,
      })
    }

    // Stage-3 Delicate White Umbel Blossom Scape (folds gracefully after pollination as taproot swells in Stage 4)
    const umbelCount = Math.min(3, Math.max(1, flowerTarget))
    for (let u = 0; u < umbelCount; u++) {
      const uAz = heroAz + (u - 1) * 0.72 + 0.18
      const udx = Math.cos(uAz), udz = Math.sin(uAz)
      const scapeId = addAxis({
        kind: 'pedicel',
        parentAxis: mainId,
        parentNode: 3,
        matLengths: [0.076, 0.058],
        sOn: [2.10 + u * 0.08, 2.22 + u * 0.08],
        sFull: [2.72 + u * 0.06, 2.86 + u * 0.06],
        restDirs: [[udx * 0.32, 0.95, udz * 0.32], [udx * 0.44, 0.90, udz * 0.44]],
        nodeRadii: [stemR * 0.32, stemR * 0.24, stemR * 0.18],
        bendDirX: udx,
        bendDirZ: udz,
        bowCompliance: 0.03,
        wiltCompliance: 0.88,
        radialSegs: 4,
        ochreRings: 3,
        greenRings: 3,
        hasTipCap: false,
      })
      stars.push({
        isCalyx: false,
        isPointedStar: false,
        axisId: scapeId,
        nodeIdx: 2,
        faceDir: [udx * 0.38, 0.92, udz * 0.38],
        radius: u === 1 ? 0.052 : 0.044,
        petalCount: 5,
        hasCenterButton: true,
        buttonHeightMul: 0.70,
        sOn: 2.24 + u * 0.08,
        sFull: 2.90,
        sFoldStart: 3.16 + u * 0.10,
        sFoldEnd: 3.62 + u * 0.10,
        sWiltStart: 4.10,
        sWiltEnd: 4.84,
        budCupRad: 1.06,
        openReflexRad: 0.06,
        vertStart: allocateFloralStarTopology(acc, 5, false, true, false),
      })
    }

    // Iconic Emerged Plump Conical Warm-Tangerine Carrot Taproot (`ShuCai003` — anchored at ground collar `nodeIdx: 0`)!
    const fIdx = fruits.length
    fruits.push({
      species: 'carrot',
      axisId: mainId,
      nodeIdx: 0,
      radius: tapRad,
      sSet: 2.36,
      sSizeFull: 3.78,
      sRipeStart: 3.12,
      sRipeEnd: 3.88,
      maxRipeBoundary: 0.978,
      unripeTileLu: 0.52,
      sWiltStart: 4.16,
      sWiltEnd: 4.90,
      outDirX: hx,
      outDirZ: hz,
      ...fruitSurface(0.52, 22),
    })
    registerDownstreamFruit(mainId, fIdx)
  }

  // =========================================================================
  // SPECIES 7: HEADING CABBAGE — `桃花岛 ShuCai002` Chartreuse-Jade Wrapped Heart + 4-Leaf Emerald Cross Saucer!
  // =========================================================================
  else if (spec.species === 'cabbage') {
    const stemR = Math.min(0.015, Math.max(0.010, spec.stemRadius * 0.85))
    const hx = Math.cos(heroAz), hz = Math.sin(heroAz)
    const headRad = spec.fruitSize

    // Low grounded stalk (`node 1` at `0.020 m` so zero bare peg leg is exposed underneath the cabbage saucer!)
    const mainId = addAxis({
      kind: 'main',
      parentAxis: -1,
      parentNode: 0,
      matLengths: [0.020, 0.014, 0.014],
      sOn: [0.04, 0.96, 1.54],
      sFull: [0.80, 1.54, 2.24],
      restDirs: [[0, 1, 0], [0, 1, 0], [0, 1, 0]],
      nodeRadii: [stemR * 1.35, stemR * 1.20, stemR * 1.05, stemR * 0.85],
      bendDirX: hx,
      bendDirZ: hz,
      bowCompliance: 0,
      wiltCompliance: 0.24,
      wiltAnchorNode: 1,
      radialSegs: 6,
      ochreRings: 3,
      greenRings: 4,
    })

    addTenderCotyledons(1, Math.max(0.082, spec.leafSize * 0.44))

    const totalBudget = resolveStylizedLeafBudget('cabbage', spec.leafCount, keepRatio)
    const outerCount = 4 // `ShuCai002 Level03` signature 4-leaf 90-deg open emerald saucer!
    const innerCount = Math.max(2, totalBudget - outerCount)

    // 1. Outer 4 Wide Cupped Emerald Wrapper Leaves in a clean 90-deg cross (`45 deg` offset from `heroAz`!)
    for (let k = 0; k < outerCount; k++) {
      const az = heroAz + Math.PI * 0.25 + k * (Math.PI * 0.5) + ((k % 2) - 0.5) * 0.08
      const dx = Math.cos(az), dz = Math.sin(az)
      const petSegs = buildParaboloidPetioleSegments(az, spec.spread * 0.20, 22, 0)
      const birthS = 0.96 + k * 0.07

      const petId = addAxis({
        kind: 'branch',
        parentAxis: mainId,
        parentNode: 1,
        matLengths: petSegs.matLengths,
        sOn: [birthS, birthS + 0.07],
        sFull: [birthS + 0.48, birthS + 0.58],
        restDirs: petSegs.restDirs,
        nodeRadii: [stemR * 0.68, stemR * 0.52, stemR * 0.38],
        bendDirX: dx,
        bendDirZ: dz,
        bowCompliance: 0.04,
        wiltCompliance: 0.78,
        radialSegs: 5,
        ochreRings: 3,
        greenRings: 3,
        hasTipCap: false,
      })

      const outLen = Math.max(0.155, spec.leafSize * 1.04)
      addPlumpLeaf({
        contour: 'cabbage-cup',
        axisId: petId,
        nodeIdx: 2,
        azimuth: az,
        sideRollRad: ((k % 2) === 0 ? 1 : -1) * 0.08,
        length: outLen,
        width: outLen * 0.84,
        thickness: Math.max(0.0055, outLen * 0.032),
        sOn: birthS + 0.06,
        sFull: birthS + 0.62,
        sWiltStart: 4.04 + k * 0.04,
        sWiltEnd: 4.82 + k * 0.03,
        brightnessMul: 0.94,
        tipWarmthMinV: 0.04,
        budElevRad: 1.08,
        matElevRad: 0.26,
        ageDriftRad: 0.14, // Gently opens outward as central jade heart swells!
        wiltDropRad: 0.58,
        matArch: 0.30,
        matDroop: 0.24,
        greenSegs: 9,
        ochreSegs: 3,
      })
    }

    // 2. Inner Interleaved Cupping Collar Leaves positioned OUTSIDE `headRad` so they cradle (never poke through!) the jade heart!
    for (let k = 0; k < innerCount; k++) {
      const az = heroAz + Math.PI * 0.5 + k * ((Math.PI * 2) / innerCount)
      const birthS = 1.52 + k * 0.12
      const inLen = headRad * (1.67 - k * 0.10)
      const pet = buildParaboloidPetioleSegments(az, headRad * 1.04, 5, 21)
      const collar = addAxis({
        kind: 'branch', parentAxis: mainId, parentNode: 1,
        matLengths: pet.matLengths, restDirs: pet.restDirs,
        sOn: [birthS - 0.18, birthS - 0.10], sFull: [birthS + 0.14, birthS + 0.29],
        nodeRadii: [stemR * 0.72, stemR * 0.58, stemR * 0.42],
        bendDirX: Math.cos(az), bendDirZ: Math.sin(az),
        bowCompliance: 0, wiltCompliance: 0.44, hasTipCap: false,
      })
      addPlumpLeaf({
        contour: 'cabbage-cup',
        axisId: collar, nodeIdx: 2, azimuth: az,
        sideRollRad: ((k % 2) === 0 ? 1 : -1) * 0.10,
        length: inLen,
        width: inLen * 0.86,
        thickness: Math.max(0.0052, inLen * 0.032),
        sOn: birthS,
        sFull: Math.min(2.84, birthS + 0.64),
        sWiltStart: 4.10 + k * 0.04,
        sWiltEnd: 4.88 + k * 0.03,
        brightnessMul: 1.00,
        tipWarmthMinV: 0.16,
        budElevRad: 1.18,
        matElevRad: 1.24,
        ageDriftRad: 0.06,
        wiltDropRad: 0.72,
        matArch: 0.38,
        matDroop: -1.47,
        greenSegs: 14,
        ochreSegs: 3,
      })
    }

    // Stage-3 Dainty 4-Petal Yellow Crucifer Flower Buds peeking from upper collar
    const cabFlw = Math.min(2, Math.max(1, flowerTarget))
    for (let f = 0; f < cabFlw; f++) {
      const fAz = heroAz + (f === 0 ? -0.48 : 0.64)
      const fdx = Math.cos(fAz), fdz = Math.sin(fAz)
      const pedId = addAxis({
        kind: 'pedicel',
        parentAxis: mainId,
        parentNode: 3,
        matLengths: [headRad * 1.06, headRad * 0.96],
        sOn: [2.14 + f * 0.08, 2.26 + f * 0.08],
        sFull: [2.74 + f * 0.06, 2.88 + f * 0.06],
        restDirs: [[fdx * 0.38, 0.92, fdz * 0.38], [fdx * 0.48, 0.88, fdz * 0.48]],
        nodeRadii: [stemR * 0.28, stemR * 0.22, stemR * 0.16],
        bendDirX: fdx,
        bendDirZ: fdz,
        bowCompliance: 0.03,
        wiltCompliance: 0.85,
        radialSegs: 4,
        ochreRings: 3,
        greenRings: 3,
        hasTipCap: false,
      })
      stars.push({
        isCalyx: false,
        isPointedStar: false,
        axisId: pedId,
        nodeIdx: 2,
        faceDir: [fdx * 0.42, 0.91, fdz * 0.42],
        radius: 0.044,
        petalCount: 4,
        hasCenterButton: true,
        buttonHeightMul: 0.72,
        sOn: 2.26 + f * 0.08,
        sFull: 2.90,
        sFoldStart: 3.10 + f * 0.08,
        sFoldEnd: 3.50 + f * 0.08,
        sWiltStart: 4.10,
        sWiltEnd: 4.84,
        budCupRad: 1.10,
        openReflexRad: 0.08,
        vertStart: allocateFloralStarTopology(acc, 4, false, true, false),
      })
    }

    // Central Plump Ovoid-Spherical Chartreuse-Jade Cabbage Heart (`ShuCai002`)!
    const fIdx = fruits.length
    fruits.push({
      species: 'cabbage',
      axisId: mainId,
      nodeIdx: 1,
      radius: headRad,
      sSet: 2.28,
      sSizeFull: 3.82,
      sRipeStart: 3.04,
      sRipeEnd: 3.86,
      maxRipeBoundary: 0.978,
      unripeTileLu: 0.22,
      sWiltStart: 4.16,
      sWiltEnd: 4.90,
      outDirX: hx,
      outDirZ: hz,
      ...fruitSurface(0.22, 22),
    })
    registerDownstreamFruit(mainId, fIdx)
  }

  // =========================================================================
  // SPECIES 8: PUMPKIN — two ground runners, palmate canopy, flowers and fruit.
  // =========================================================================
  else if (spec.species === 'pumpkin') {
    const bp = bauplanForSpecies('pumpkin')
    const stemR = MathUtils.clamp(spec.stemRadius * 0.84, 0.006, 0.022)
    const hx = Math.cos(heroAz), hz = Math.sin(heroAz)
    const px = -hz, pz = hx
    const span = Math.max(spec.spread * 0.53, spec.fruitSize * 1.32)

    // Both arms start at the sprout, directly above the seed. The later
    // fruiting nodes lie on opposite sides of this shallow C in plan view.
    const mainId = addAxis({
      kind: 'main', parentAxis: -1, parentNode: 0,
      matLengths: [0.05, span * 0.40, span * 0.54, span * 0.45, span * 0.40],
      sOn: [0.04, 1.04, 1.42, 1.68, 2.08], sFull: [0.82, 1.54, 1.93, 2.26, 2.66],
      restDirs: [
        [0, 1, 0],
        [px - hx * 0.58, -0.03 / (span * 0.40), pz - hz * 0.58],
        [px - hx * 0.24, 0, pz - hz * 0.24],
        [px + hx * 0.41, 0.04, pz + hz * 0.41],
        [px * 0.52 + hx, -0.06, pz * 0.52 + hz],
      ],
      nodeRadii: [1.1, 1.04, 1, 0.94, 0.78, 0.48].map(f => stemR * f),
      bendDirX: hx, bendDirZ: hz, bowCompliance: 0, wiltCompliance: 0.08, wiltAnchorNode: 1,
      radialSegs: mainSegs, ochreRings: 10, greenRings: 18,
    })
    const sideId = addAxis({
      kind: 'branch', parentAxis: mainId, parentNode: 1,
      matLengths: [span * 0.62, span * 0.49, span * 0.38],
      sOn: [1.14, 1.56, 1.90], sFull: [1.72, 2.05, 2.40],
      restDirs: [
        [-px - 0.28 * hx, -0.03 / (span * 0.62), -pz - 0.28 * hz],
        [-px + 0.50 * hx, 0, -pz + 0.50 * hz],
        [-px * 0.28 + hx, 0.09, -pz * 0.28 + hz],
      ],
      nodeRadii: [stemR, stemR * 0.84, stemR * 0.66, stemR * 0.42],
      bendDirX: hx, bendDirZ: hz, bowCompliance: 0, wiltCompliance: 0.06,
      radialSegs: subSegs, ochreRings: 6, greenRings: 10,
    })
    addTenderCotyledons(1, Math.max(0.075, spec.leafSize * 0.34))

    const mosaic = planRosetteLeafMosaic({
      count: resolveStylizedLeafBudget('pumpkin', spec.leafCount, keepRatio),
      heroCenterAz: heroAz, heroHalfWindowRad: bp.heroWindowHalfAngleRad, jitterSeed: seed * 0.023,
    })
    for (const [k, slot] of mosaic.entries()) {
      const tier = bp.tiers[slot.tierIndex]
      const flank = Math.sin(slot.azimuth - heroAz)
      const outer = slot.tierIndex === 0 && Math.abs(flank) > 0.83
      const center = Math.abs(flank) < 0.46
      const parentAxis = flank < 0 && !center ? sideId : mainId
      const parentNode = center ? 1 : flank < 0 ? (outer ? 2 : 1) : (outer ? 4 : 2)
      const az = slot.azimuth + (outer ? (flank > 0 ? 0.23 : 0.54) : 0)
      const reach = Math.min(spec.height * 0.36, spec.spread * 0.23) * (1 + 0.18 * slot.tierIndex)
      const rise = spec.height * (0.30 + 0.16 * slot.tierIndex) * (flank > 0 ? 0.94 : 1)
      const beta1 = tier.beta1Deg + 14
      const beta0 = Math.atan(2 * rise / reach - Math.tan(beta1 * Math.PI / 180)) * 180 / Math.PI
      const pet = buildParaboloidPetioleSegments(az, reach, beta0, beta1)
      const birth = Math.max(axes[parentAxis].sOn[parentNode - 1] + 0.04, tier.sOnBase - (center ? 0.22 : 0.09) + 0.015 * k)
      const petId = addAxis({
        kind: 'branch', parentAxis, parentNode, matLengths: pet.matLengths, restDirs: pet.restDirs,
        sOn: [birth, birth + 0.08], sFull: [birth + 0.51, birth + 0.61],
        nodeRadii: [stemR * 0.78, stemR * 0.62, stemR * 0.50],
        bendDirX: Math.cos(az), bendDirZ: Math.sin(az),
        bowCompliance: 0, wiltCompliance: 0.85, radialSegs: subSegs,
        ochreRings: 4, greenRings: 6, hasTipCap: false,
      })
      const len = spec.leafSize * tier.bladeScale * (0.96 + random() * 0.10)
      addPlumpLeaf({
        contour: 'pumpkin-palmate', axisId: petId, nodeIdx: 2, azimuth: az,
        sideRollRad: flank * 0.31, length: len, width: len * 1.23, thickness: len * 0.027,
        sOn: birth + 0.07, sFull: birth + 0.72,
        sWiltStart: 4.05 + slot.tierFrac * 0.16, sWiltEnd: 4.84 + slot.tierFrac * 0.12,
        budElevRad: 1.26, matElevRad: tier.bladePitchRad + 0.27,
        ageDriftRad: 0.06, wiltDropRad: 0.98, matArch: 0.36, matDroop: 0.62,
        greenSegs: detail >= 0.6 ? 17 : 11, ochreSegs: 6,
      })
    }

    // Tapered tendrils wind out from the last leaf axils.
    for (const sign of [-1, 1]) {
      const count = detail >= 0.6 ? 18 : 12
      const axis = sign > 0 ? mainId : sideId
      const rad = Math.min(0.042, span * 0.16)
      const dirs: [number, number, number][] = []
      const lengths: number[] = []
      for (let i = 0; i < count; i++) {
        const t = i / count
        const a = t * Math.PI * 2.46 - 0.28
        dirs.push([sign * px * Math.cos(a) + hx * 0.30, Math.sin(a) + 0.34, sign * pz * Math.cos(a) + hz * 0.30])
        lengths.push(rad * (1 - t * 0.72) * 7.8 / count)
      }
      addAxis({
        kind: 'branch', parentAxis: axis, parentNode: axes[axis].internodes,
        matLengths: lengths, restDirs: dirs,
        sOn: lengths.map((_, i) => 2.18 + i / count * 0.50),
        sFull: lengths.map((_, i) => 2.51 + i / count * 0.50),
        nodeRadii: Array.from({ length: count + 1 }, (_, i) => stemR * (0.31 - 0.23 * i / count)),
        bendDirX: hx, bendDirZ: hz, bowCompliance: 0, wiltCompliance: 0.82,
        radialSegs: 4, ochreRings: count, greenRings: count + 3,
      })
    }

    const gourdCount = Math.min(2, fruitTarget)
    const flowerCount = Math.max(gourdCount, Math.min(5, spec.flowerCount))
    const addBlossom = (axisId: number, nodeIdx: number, i: number, az: number) => {
      const persistent = i >= gourdCount && spec.indeterminate
      stars.push({
        isCalyx: false, isPointedStar: false, axisId, nodeIdx,
        faceDir: [Math.cos(az) * 0.74, 0.68, Math.sin(az) * 0.74],
        radius: Math.min(0.082, spec.leafSize * 0.31) * (i % 2 ? 0.82 : 1),
        petalCount: 5, hasCenterButton: true, buttonHeightMul: 1.25,
        sOn: 2.32 + i * 0.06, sFull: 2.94,
        sFoldStart: persistent ? 4.06 : 3 + i * 0.08, sFoldEnd: persistent ? 4.64 : 3.38 + i * 0.08,
        sWiltStart: 4.12, sWiltEnd: 4.86, budCupRad: 1.30, openReflexRad: 0.56,
        vertStart: allocateFloralStarTopology(acc, 5, false, true, false),
      })
    }
    for (let gi = 0; gi < gourdCount; gi++) {
      const radius = spec.fruitSize * (gi === 0 ? 1 : 0.64)
      const az = heroAz + (gi === 0 ? -0.24 : 0.20)
      const dx = Math.cos(az), dz = Math.sin(az)
      const girth = Math.min(radius * 0.13, stemR * 1.30)
      const birth = 2.14 + gi * 0.10
      // Split at the picking joint. The curved, flared neck comes away with
      // the pumpkin, while the proximal arch stays on the runner.
      let parentAxis = mainId, parentNode = gi === 0 ? 1 : 4
      for (const neck of [false, true]) {
        const path = neck ? GOURD_NECK : GOURD_ARCH
        const start = birth + (neck ? 0.18 : 0)
        const id = addAxis({
          kind: 'truss', parentAxis, parentNode, bendDirX: dx, bendDirZ: dz,
          matLengths: path.map(([x, y]) => radius * Math.hypot(x, y)),
          restDirs: path.map(([x, y]) => [dx * x, y, dz * x]),
          sOn: path.map((_, i) => start + i * 0.04), sFull: path.map((_, i) => start + 0.34 + i * 0.04),
          nodeRadii: (neck ? [0.78, 0.83, 0.92, 1.48] : [0.65, 0.66, 0.68, 0.70, 0.78]).map(f => f * girth),
          bowCompliance: 0, wiltCompliance: 0, radialSegs: mainSegs,
          ochreRings: 5, greenRings: 9, hasTipCap: !neck,
        })
        axes[id].gourdIndex = gi
        axes[id].gourdNeck = neck
        parentAxis = id
        parentNode = path.length
      }
      addBlossom(parentAxis, parentNode, gi, az)
      stars.push({
        isCalyx: true, isPointedStar: true, axisId: parentAxis, nodeIdx: parentNode,
        faceDir: [0, 1, 0], radius: radius * 0.24, petalCount: 5,
        hasCenterButton: false, buttonHeightMul: 0.7,
        sOn: 2.64 + gi * 0.12, sFull: 3.46, sFoldStart: 99, sFoldEnd: 100,
        sWiltStart: 4.16, sWiltEnd: 4.88, budCupRad: 0.75, openReflexRad: 0.26,
        vertStart: allocateFloralStarTopology(acc, 5, true, false),
      })
      const companion = gi > 0 && spec.indeterminate
      const lu = -1 // Use the whole striped green rind tile.
      const lon = detail >= 0.6 ? 48 : 32
      fruits.push({
        species: 'pumpkin', axisId: parentAxis, nodeIdx: parentNode, radius,
        sSet: 2.68 + gi * 0.12, sSizeFull: 3.91 + gi * 0.09,
        sRipeStart: 3.22 + gi * 0.18, sRipeEnd: 3.92 + gi * 0.07,
        maxRipeBoundary: companion ? 0.060 : 0.978, unripeTileLu: lu,
        sWiltStart: 4.16 + gi * 0.10, sWiltEnd: 4.90, outDirX: dx, outDirZ: dz,
        vertStart: allocateFruitTopology(acc, lon, 8, 14, 10, lu),
        lonSegs: lon, witherSegs: 8, ripeSegs: 14, unripeSegs: 10,
      })
      registerDownstreamFruit(parentAxis, gi)
    }
    for (let i = gourdCount; i < flowerCount; i++) {
      const flank = (i - gourdCount) % 2 === 0 ? -1 : 1
      const az = heroAz + flank * (0.64 + i * 0.07)
      const pet = buildParaboloidPetioleSegments(az, span * 0.27, 76, 54)
      const pedId = addAxis({
        kind: 'pedicel', parentAxis: flank < 0 ? sideId : mainId,
        parentNode: flank < 0 ? (i === gourdCount ? 2 : 1) : (i === gourdCount + 1 ? 5 : 3),
        matLengths: pet.matLengths, restDirs: pet.restDirs, sOn: [2.10, 2.24], sFull: [2.60, 2.80],
        nodeRadii: [stemR * 0.50, stemR * 0.40, stemR * 0.34],
        bendDirX: Math.cos(az), bendDirZ: Math.sin(az), bowCompliance: 0, wiltCompliance: 0.84,
        radialSegs: 5, ochreRings: 4, greenRings: 5, hasTipCap: false,
      })
      addBlossom(pedId, 2, i, az)
    }
  }

  // =========================================================================
  // SPECIES 9: EGGPLANT — `桃花岛 ShuCai004` Cedar-Staked Sympodial Bush + Violet Stars & Glossy Curved Royal-Purple Eggplants!
  // =========================================================================
  else {
    const bp = bauplanForSpecies('eggplant')
    const bushH = Math.max(0.48, spec.height * 0.65)
    const stemR = Math.min(0.0115, Math.max(0.0076, spec.stemRadius * 0.66))
    const stakeX = -0.015 * bendX
    const stakeZ = -0.015 * bendZ
    addRusticStake(stakeX, stakeZ, 0.012, bushH * 1.14)

    const N = 6
    const hypLen = Math.min(0.088, Math.max(0.066, bushH * 0.16))
    const remH = Math.max(0.22, bushH - hypLen)
    const weights = [1.06, 1.04, 0.98, 0.88, 0.72]
    const wSum = weights.reduce((a, b) => a + b, 0)
    const matLengths = [hypLen, ...weights.map(w => (remH * w) / wSum)]
    const sOn = [0.04]
    const sFull = [0.84]
    const restDirs: [number, number, number][] = [[bendX * 0.08, 1, bendZ * 0.08]]
    const nodeRadii = [stemR * 1.16, stemR * 1.02]

    for (let j = 1; j < N; j++) {
      const f = (j - 1) / (N - 2)
      const on = 0.96 + f * 1.28
      sOn.push(on)
      sFull.push(Math.min(2.82, on + 0.52))
      const zig = (j % 2 === 0 ? 1 : -1) * 0.14
      restDirs.push([bendX * zig, 1, bendZ * zig])
      nodeRadii.push(stemR * MathUtils.lerp(0.92, 0.44, Math.pow(f, 0.84)))
    }

    const mainId = addAxis({
      kind: 'main',
      parentAxis: -1,
      parentNode: 0,
      rootOrigin: [stakeX + 0.018 * bendX, rootY, stakeZ + 0.018 * bendZ],
      matLengths,
      sOn,
      sFull,
      restDirs,
      nodeRadii,
      bendDirX: bendX,
      bendDirZ: bendZ,
      bowCompliance: 0.04,
      wiltCompliance: 1.52,
      wiltAnchorNode: 2,
      radialSegs: mainSegs,
      ochreRings: 6,
      greenRings: 8,
    })

    addTenderCotyledons(1, Math.max(0.082, spec.leafSize * 0.40))

    // Breathable Stylized Scalloped-Ovate Foliage (`7` leaves default via `staked-solanaceae` Bauplan!)
    const leafBudget = resolveStylizedLeafBudget('eggplant', spec.leafCount, keepRatio)
    for (let k = 0; k < leafBudget; k++) {
      const frac = k / Math.max(1, leafBudget - 1)
      const tierIdx: 0 | 1 | 2 = frac < 0.42 ? 0 : frac < 0.78 ? 1 : 2
      const tier = bp.tiers[tierIdx]
      const pNode = Math.min(N, 2 + Math.floor(frac * (N - 1.35)))
      const az = heroAz + 0.68 + k * GOLDEN
      const dx = Math.cos(az), dz = Math.sin(az)
      const petSegs = buildParaboloidPetioleSegments(az, spec.spread * tier.reachRatio, tier.beta0Deg, tier.beta1Deg)
      const birthS = Math.min(2.32, 1.00 + frac * 1.22)

      const petId = addAxis({
        kind: 'branch',
        parentAxis: mainId,
        parentNode: pNode,
        matLengths: petSegs.matLengths,
        sOn: [birthS, birthS + 0.08],
        sFull: [Math.min(2.84, birthS + 0.46), Math.min(2.90, birthS + 0.56)],
        restDirs: petSegs.restDirs,
        nodeRadii: [stemR * 0.52, stemR * 0.40, stemR * 0.30],
        bendDirX: dx,
        bendDirZ: dz,
        bowCompliance: 0.06,
        wiltCompliance: tierIdx === 2 ? 1.36 : 0.96,
        radialSegs: subSegs,
        ochreRings: 3,
        greenRings: 4,
        hasTipCap: false,
      })

      const lLen = Math.max(0.185, spec.leafSize * 1.02 * tier.bladeScale)
      addPlumpLeaf({
        contour: 'eggplant-scallop',
        axisId: petId,
        nodeIdx: 2,
        azimuth: az,
        sideRollRad: ((k % 3) - 1) * 0.14,
        length: lLen,
        width: lLen * 0.68,
        sOn: birthS + 0.06,
        sFull: Math.min(2.90, birthS + 0.56),
        sWiltStart: 4.06 + frac * 0.18,
        sWiltEnd: 4.82 + frac * 0.14,
        brightnessMul: 0.94 + 0.06 * frac,
        tipWarmthMinV: 0.04 + 0.10 * frac,
        budElevRad: 1.04,
        matElevRad: tier.bladePitchRad + 0.08,
        ageDriftRad: 0.07,
        wiltDropRad: 1.02,
        matArch: 0.38,
        matDroop: 0.62,
        greenSegs: 10,
        ochreSegs: 3,
      })
    }

    // Open-Window Glossy Curved Royal-Purple Eggplants + Clasping Green Calyxes & Royal-Violet 5-Star Blossoms (`ShuCai004`)!
    const eggCount = Math.min(4, fruitTarget)
    const totalFloral = Math.max(eggCount, Math.min(5, flowerTarget))
    const fruitWindowOffsets = [-0.58, 0.68, -1.42, 1.50, 2.52]
    for (let k = 0; k < totalFloral; k++) {
      const frac = totalFloral > 1 ? k / (totalFloral - 1) : 0.4
      const az = heroAz + fruitWindowOffsets[k % fruitWindowOffsets.length]
      const ox = Math.cos(az), oz = Math.sin(az)
      const pNode = Math.min(N - 1, 2 + (k % (N - 2)))
      const reach = spec.spread * (0.26 - 0.03 * frac)
      const pedOn = 2.06 + frac * 0.30

      const pedId = addAxis({
        kind: 'truss',
        parentAxis: mainId,
        parentNode: pNode,
        matLengths: [reach * 0.58, reach * 0.34, 0.026],
        sOn: [pedOn, pedOn + 0.08, pedOn + 0.14],
        sFull: [pedOn + 0.44, pedOn + 0.50, Math.min(2.92, pedOn + 0.56)],
        restDirs: [
          [ox * 0.86, 0.50, oz * 0.86],
          [ox * 0.96, 0.08, oz * 0.96],
          [ox * 0.22, -0.97, oz * 0.22],
        ],
        nodeRadii: [stemR * 0.48, stemR * 0.40, stemR * 0.34, stemR * 0.36],
        bendDirX: ox,
        bendDirZ: oz,
        bowCompliance: 0.12,
        wiltCompliance: 0.38,
        radialSegs: 5,
        ochreRings: 3,
        greenRings: 4,
        hasTipCap: false,
      })

      const fRad = Math.min(0.068, spec.fruitSize * 0.94) * (k === 0 ? 1.10 : 0.96 - 0.06 * frac)
      stars.push({
        isCalyx: true,
        isPointedStar: true,
        axisId: pedId,
        nodeIdx: 3,
        faceDir: [0, -1, 0], // Clasps downward over the glossy purple eggplant neck (`ShuCai004`)!
        radius: Math.max(0.040, fRad * 0.88),
        petalCount: 5,
        hasCenterButton: false,
        buttonHeightMul: 0.7,
        sOn: pedOn + 0.10,
        sFull: Math.min(2.92, pedOn + 0.46),
        sFoldStart: 99,
        sFoldEnd: 100,
        sWiltStart: 4.15,
        sWiltEnd: 4.88,
        budCupRad: 0.92,
        openReflexRad: 0.62,
        vertStart: allocateFloralStarTopology(acc, 5, true, false, true),
      })

      if (k < flowerTarget) {
        const keepBloomingAtS4 = spec.indeterminate && k >= eggCount
        stars.push({
          isCalyx: false,
          isPointedStar: true,
          axisId: pedId,
          nodeIdx: 3,
          faceDir: [ox * 0.80, 0.58, oz * 0.80],
          radius: Math.max(0.060, fRad * 1.15),
          petalCount: 5,
          hasCenterButton: true,
          buttonHeightMul: 1.45,
          sOn: pedOn + 0.16,
          sFull: Math.min(2.96, pedOn + 0.50),
          sFoldStart: keepBloomingAtS4 ? 4.08 : 3.10 + frac * 0.22,
          sFoldEnd: keepBloomingAtS4 ? 4.56 : 3.52 + frac * 0.22,
          sWiltStart: 4.12,
          sWiltEnd: 4.85,
          budCupRad: 1.22,
          openReflexRad: -0.06,
          vertStart: allocateFloralStarTopology(acc, 5, false, true, true),
        })
      }

      if (k < eggCount) {
        const isYoungLavender = spec.indeterminate && eggCount >= 3 && k === eggCount - 1
        const fIdx = fruits.length
        fruits.push({
          species: 'eggplant',
          axisId: pedId,
          nodeIdx: 3,
          radius: fRad * (isYoungLavender ? 0.82 : 1.0),
          sSet: 3.04 + frac * 0.22,
          sSizeFull: 3.68 + frac * 0.20,
          sRipeStart: 3.40 + frac * 0.22,
          sRipeEnd: 3.92 + frac * 0.06,
          maxRipeBoundary: isYoungLavender ? 0.22 : 0.978,
          unripeTileLu: isYoungLavender ? 0.82 : 0.20,
          sWiltStart: 4.14 + frac * 0.12,
          sWiltEnd: 4.88 + frac * 0.10,
          outDirX: ox,
          outDirZ: oz,
          ...fruitSurface(isYoungLavender ? 0.82 : 0.20, 20),
        })
        registerDownstreamFruit(pedId, fIdx)
      }
    }
  }

  let maxNodesPerAxis = 2
  for (const ax of axes) {
    maxNodesPerAxis = Math.max(maxNodesPerAxis, ax.internodes + 1)
    const fList = axisFruits.get(ax.id)
    if (fList && fList.length > 0) ax.downstreamFruits = new Int32Array(fList)
  }

  const nAxes = axes.length
  const scratch: CropRigScratch = {
    maxNodesPerAxis,
    axisNodePos: new Float32Array(nAxes * maxNodesPerAxis * 3),
    axisNodeTan: new Float32Array(nAxes * maxNodesPerAxis * 3),
    axisNodeSide: new Float32Array(nAxes * maxNodesPerAxis * 3),
    axisNodeBin: new Float32Array(nAxes * maxNodesPerAxis * 3),
    axisNodeArc: new Float32Array(nAxes * maxNodesPerAxis),
    axisNodeRad: new Float32Array(nAxes * maxNodesPerAxis),
    axisTotLen: new Float32Array(nAxes),
    axisBoundary: new Float32Array(nAxes),
    fruitMass: new Float32Array(fruits.length),
    fruitWidth: new Float32Array(fruits.length),
    fruitHeight: new Float32Array(fruits.length),
    earTilt: new Float32Array(fruits.length),
    rachisPos: new Float32Array(RACHIS_STATIONS * 3),
    rachisTan: new Float32Array(RACHIS_STATIONS * 3),
    rachisSide: new Float32Array(RACHIS_STATIONS * 3),
    rachisUp: new Float32Array(RACHIS_STATIONS * 3),
  }

  const vertCount = (acc.pos.length / 3) | 0
  const basePos = new Float32Array(vertCount * 3)
  const baseNorm = new Float32Array(vertCount * 3)
  const baseCol = new Float32Array(acc.col)

  const rigData: CropRigData = {
    spec,
    rootY,
    groundFloorY: spec.species === 'pumpkin' ? 0 : spec.soilMound ? 0.004 : 0.001,
    heroCameraAzimuth: heroAz,
    stakes,
    axes,
    leaves,
    stars,
    fruits,
    seeds,
    basePos,
    baseNorm,
    baseCol,
    scratch,
  }

  // Universal Build-Time 3D Oriented-Ribbon Spatial Relaxation & Hero-Window Sightline Solver (`< 1.5 ms`)
  relaxCropSpatialLayout(rigData, heroAz, evaluateCropRigAtStage)
  evaluateCropRigAtStage(rigData, 4.0, 0.42, basePos, baseNorm)
  // Universal 3D Crown-Core Ambient Occlusion & Chronological Leaf-Age Color Hierarchy (`COLOR_0`)
  applyCropSpatialColorHierarchy(rigData, baseCol)

  // Partition unified crop mesh into `Crop_Body` (`fruitIndex = -1`, bone `0` = `Root`) + separable
  // individual harvestable fruit sub-meshes (`Fruit_01 .. Fruit_0N`, bones `1 .. N` anchored at exact Stage-4 stem sockets!)
  const vertOwner = new Int16Array(vertCount).fill(-1)
  const fruitIndexBySocket = new Map<string, number>()
  for (let fi = 0; fi < fruits.length; fi++) {
    const fr = fruits[fi]
    fruitIndexBySocket.set(`${fr.axisId}:${fr.nodeIdx}`, fi)
    const axis = axes[fr.axisId]
    if (axis.gourdNeck) {
      const count = (axis.ochreRings + axis.greenRings) * (axis.radialSegs + 1)
      vertOwner.fill(fi, axis.vertStart, axis.vertStart + count)
    }
    const fCount = ((fr.witherSegs + 1) + (fr.ripeSegs + 1) + (fr.unripeSegs + 1)) * (fr.lonSegs + 1)
    vertOwner.fill(fi, fr.vertStart, fr.vertStart + fCount)
    if (fr.silkStart !== undefined) vertOwner.fill(fi, fr.silkStart, fr.silkStart + SILK_VERTS)
  }
  for (let si = 0; si < stars.length; si++) {
    const st = stars[si]
    if (!st.isCalyx && spec.species !== 'sunflower') continue
    const fi = fruitIndexBySocket.get(`${st.axisId}:${st.nodeIdx}`)
    if (fi === undefined) continue
    const isRoundedObovate = !st.isCalyx && !st.isPointedStar && st.petalCount <= 10
    const sCount = 1 + st.petalCount * (isRoundedObovate ? 12 : 10) + (st.hasCenterButton ? 9 : 0)
    for (let v = st.vertStart; v < st.vertStart + sCount; v++) vertOwner[v] = fi
  }
  for (let li = 0; li < leaves.length; li++) {
    const lf = leaves[li]
    if (lf.contour !== 'corn-husk') continue
    const fi = fruitIndexBySocket.get(`${lf.axisId}:${lf.nodeIdx}`)
    if (fi === undefined) continue
    const lCount = ((lf.greenSegs + 1) + (lf.ochreSegs + 1)) * lf.ringCols + 1
    for (let v = lf.vertStart; v < lf.vertStart + lCount; v++) vertOwner[v] = fi
  }

  const buildSubPartGeometry = (
    targetOwner: number,
    geoName: string,
    localOrigin: [number, number, number],
  ): { geometry: BufferGeometry; partBinding: CropGeometryPartBinding; center: [number, number, number]; triangles: number } => {
    const masterToLocal = new Int32Array(vertCount).fill(-1)
    const masterList: number[] = []
    const subIdx: number[] = []
    const srcIdx = acc.idx
    for (let t = 0; t + 2 < srcIdx.length; t += 3) {
      const a = srcIdx[t]
      if (vertOwner[a] !== targetOwner) continue
      const b = srcIdx[t + 1]
      const c = srcIdx[t + 2]
      let la = masterToLocal[a]
      if (la < 0) { la = masterList.length; masterToLocal[a] = la; masterList.push(a) }
      let lb = masterToLocal[b]
      if (lb < 0) { lb = masterList.length; masterToLocal[b] = lb; masterList.push(b) }
      let lc = masterToLocal[c]
      if (lc < 0) { lc = masterList.length; masterToLocal[c] = lc; masterList.push(c) }
      subIdx.push(la, lb, lc)
    }

    const nV = masterList.length
    const masterVerts = Int32Array.from(masterList)
    const subPos = new Float32Array(nV * 3)
    const subNorm = new Float32Array(nV * 3)
    const subUv = new Float32Array(nV * 2)
    const subCol = new Float32Array(nV * 3)
    const ox = localOrigin[0], oy = localOrigin[1], oz = localOrigin[2]
    let minX = Infinity, minY = Infinity, minZ = Infinity
    let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity

    for (let i = 0; i < nV; i++) {
      const m = masterVerts[i]
      const m3 = m * 3, m2 = m * 2
      const o3 = i * 3, o2 = i * 2
      const wx = basePos[m3], wy = basePos[m3 + 1], wz = basePos[m3 + 2]
      if (wx < minX) minX = wx; if (wx > maxX) maxX = wx
      if (wy < minY) minY = wy; if (wy > maxY) maxY = wy
      if (wz < minZ) minZ = wz; if (wz > maxZ) maxZ = wz
      subPos[o3] = wx - ox
      subPos[o3 + 1] = wy - oy
      subPos[o3 + 2] = wz - oz
      subNorm[o3] = baseNorm[m3]
      subNorm[o3 + 1] = baseNorm[m3 + 1]
      subNorm[o3 + 2] = baseNorm[m3 + 2]
      subUv[o2] = acc.uv[m2]
      subUv[o2 + 1] = acc.uv[m2 + 1]
      subCol[o3] = baseCol[m3]
      subCol[o3 + 1] = baseCol[m3 + 1]
      subCol[o3 + 2] = baseCol[m3 + 2]
    }

    const partBinding: CropGeometryPartBinding = {
      fruitIndex: targetOwner,
      boneIndex: targetOwner < 0 ? 0 : targetOwner + 1,
      localOrigin,
      masterVerts,
    }
    const geo = new BufferGeometry()
    geo.name = geoName
    geo.setAttribute('position', new BufferAttribute(subPos, 3))
    geo.setAttribute('normal', new BufferAttribute(subNorm, 3))
    geo.setAttribute('uv', new BufferAttribute(subUv, 2))
    geo.setAttribute('color', new BufferAttribute(subCol, 3))
    geo.setIndex(subIdx)
    geo.userData.cropRigData = rigData
    geo.userData.cropPartBinding = partBinding
    geo.computeBoundingBox()
    geo.computeBoundingSphere()

    const center: [number, number, number] = nV > 0
      ? [
          Number(((minX + maxX) * 0.5).toFixed(5)),
          Number(((minY + maxY) * 0.5).toFixed(5)),
          Number(((minZ + maxZ) * 0.5).toFixed(5)),
        ]
      : [ox, oy, oz]

    return {
      geometry: geo,
      partBinding,
      center,
      triangles: Math.round(subIdx.length / 3),
    }
  }

  const bodyBuilt = buildSubPartGeometry(-1, `Crop_${spec.species}`, [0, 0, 0])
  const cropGeometry = bodyBuilt.geometry

  const harvestFruits: CropHarvestFruitInfo[] = []
  const fruitParts: CropHarvestFruitPart[] = []
  const maxN = scratch.maxNodesPerAxis
  for (let fi = 0; fi < fruits.length; fi++) {
    const fr = fruits[fi]
    const id = `Fruit_${String(fi + 1).padStart(2, '0')}`
    const neck = axes[fr.axisId].gourdNeck
    const pBase3 = (fr.axisId * maxN + (neck ? 0 : fr.nodeIdx)) * 3
    const pivot: [number, number, number] = [
      Number(scratch.axisNodePos[pBase3].toFixed(5)),
      Number(scratch.axisNodePos[pBase3 + 1].toFixed(5)),
      Number(scratch.axisNodePos[pBase3 + 2].toFixed(5)),
    ]
    const fBuilt = buildSubPartGeometry(fi, id, pivot)
    const info: CropHarvestFruitInfo = {
      index: fi,
      id,
      boneName: `Bone_${id}`,
      meshName: id,
      pivot,
      center: fBuilt.center,
      radius: Number(fr.radius.toFixed(5)),
      ripeAtStage4: fr.maxRipeBoundary >= 0.5,
      triangles: fBuilt.triangles,
    }
    fBuilt.geometry.userData.cropFruitInfo = info
    harvestFruits.push(info)
    fruitParts.push({ info, geometry: fBuilt.geometry })
  }
  rigData.harvestFruits = harvestFruits

  const soilTris = soilGeometry?.index ? soilGeometry.index.count / 3 : 0
  const cropTris = acc.idx.length / 3
  const trueLeavesCount = leaves.filter(l => l.sAbsciseStart > 5 && l.contour !== 'corn-husk').length
  const blossomCount = stars.filter(st => !st.isCalyx).length

  return {
    cropGeometry,
    fruitParts,
    soilGeometry,
    material,
    soilMaterial,
    rigData,
    triangles: Math.round(soilTris + cropTris),
    leafCount: trueLeavesCount,
    flowerCount: Math.max(1, blossomCount),
    fruitCount: fruits.length,
  }
}

// ---------------------------------------------------------------------------
// 60fps Zero-Allocation Botanical + MG Evaluator `P(s), N(s)` for s in [0, 5]
// ---------------------------------------------------------------------------

// Sample the live arc once. Re-scaling an already growing internode by its rest
// fraction leaves the mesh behind its leaf and fruit sockets during animation.
function sampleAxisAtLiveU(
  ax: CropPhytomerAxis,
  uLive: number,
  sc: CropRigScratch,
  outOut: Float32Array,
): void {
  const N = ax.internodes
  const maxN = sc.maxNodesPerAxis
  const base3 = ax.id * maxN * 3
  const base1 = ax.id * maxN
  const arc = sc.axisNodeArc
  const distance = clamp01(uLive) * sc.axisTotLen[ax.id]
  let segJ = 0
  while (segJ < N - 1 && arc[base1 + segJ + 1] < distance) segJ++
  const start = arc[base1 + segJ]
  const length = arc[base1 + segJ + 1] - start
  const segT = length > 1e-8 ? clamp01((distance - start) / length) : 0

  const i0 = base3 + segJ * 3
  const i1 = base3 + (segJ + 1) * 3
  const omt = 1 - segT

  outOut[0] = sc.axisNodePos[i0] * omt + sc.axisNodePos[i1] * segT
  outOut[1] = sc.axisNodePos[i0 + 1] * omt + sc.axisNodePos[i1 + 1] * segT
  outOut[2] = sc.axisNodePos[i0 + 2] * omt + sc.axisNodePos[i1 + 2] * segT

  let tx = sc.axisNodeTan[i0] * omt + sc.axisNodeTan[i1] * segT
  let ty = sc.axisNodeTan[i0 + 1] * omt + sc.axisNodeTan[i1 + 1] * segT
  let tz = sc.axisNodeTan[i0 + 2] * omt + sc.axisNodeTan[i1 + 2] * segT
  const tl = Math.hypot(tx, ty, tz) || 1
  tx /= tl; ty /= tl; tz /= tl

  let sx = sc.axisNodeSide[i0] * omt + sc.axisNodeSide[i1] * segT
  let sy = sc.axisNodeSide[i0 + 1] * omt + sc.axisNodeSide[i1 + 1] * segT
  let sz = sc.axisNodeSide[i0 + 2] * omt + sc.axisNodeSide[i1 + 2] * segT
  const dST = sx * tx + sy * ty + sz * tz
  sx -= tx * dST; sy -= ty * dST; sz -= tz * dST
  const sl = Math.hypot(sx, sy, sz) || 1
  sx /= sl; sy /= sl; sz /= sl

  const bx = ty * sz - tz * sy
  const by = tz * sx - tx * sz
  const bz = tx * sy - ty * sx

  outOut[3] = tx; outOut[4] = ty; outOut[5] = tz
  outOut[6] = sx; outOut[7] = sy; outOut[8] = sz
  outOut[9] = bx; outOut[10] = by; outOut[11] = bz
  outOut[12] = sc.axisNodeRad[base1 + segJ] * omt + sc.axisNodeRad[base1 + segJ + 1] * segT
}

function evalStylizedLeafProfile(contour: CropLeafContour, u: number): number {
  const c = clamp01(u)
  if (contour === 'tomato-lobed') {
    // Sculpted 3-pair rounded-lobe pinnate tomato leaf contour (`ShuCai007_N` — smooth rounded lobes, zero jagged teeth!)
    const petiole = c < 0.09 ? 0.20 + 0.80 * Math.sin((c / 0.09) * Math.PI * 0.5) : 1.0
    const ovate = Math.pow(Math.sin(Math.PI * Math.pow(c, 0.52)), 0.72)
    const roundedLobes = 1.0 + 0.13 * Math.sin((c - 0.12) * Math.PI * 5.6) * Math.sin(c * Math.PI)
    return Math.max(c < 0.5 ? 0.14 : 0.04, ovate * petiole * roundedLobes)
  }
  if (contour === 'chili-ovate') {
    const petiole = c < 0.10 ? 0.18 + 0.82 * Math.sin((c / 0.10) * Math.PI * 0.5) : 1.0
    const ovate = Math.pow(Math.sin(Math.PI * Math.pow(c, 0.50)), 0.76)
    return Math.max(c < 0.5 ? 0.14 : 0.04, ovate * petiole * 1.06)
  }
  if (contour === 'strawberry-scallop') {
    // Integrated short petiolule stalk (`c < 0.13`) + Botanical Cuneate-Obovate Leaflet (`c in 0.13..0.52`) peaking at `c = 0.66`:
    // Connects 100% physically to the petiole tip (ZERO mid-air gap!) while keeping crisp open V-notches between the 3 leaflets!
    if (c < 0.12) return 0.08 + 0.08 * (c / 0.12)
    const t = (c - 0.12) / 0.88
    const cuneateWedge = t < 0.38 ? 0.18 + 0.82 * Math.pow(t / 0.38, 0.90) : 1.0
    const obovate = Math.pow(Math.sin(Math.PI * Math.pow(t, 0.68)), 0.56)
    const crenate = 1.0 + 0.08 * Math.sin((t - 0.14) * Math.PI * 7.2) * MathUtils.smoothstep(t, 0.22, 0.48) * (1 - t * 0.22)
    return Math.max(0.06, cuneateWedge * obovate * crenate)
  }
  if (contour === 'carrot-pinnate') {
    // `ShuCai003` Lush Fountain Plume Frond: tapered stalk base expanding into 4 sculpted rounded pinnate lobe waves!
    if (c < 0.08) return 0.16 + 0.18 * (c / 0.08)
    const t = (c - 0.08) / 0.92
    const plumeEnv = Math.pow(Math.sin(Math.PI * Math.pow(t, 0.54)), 0.62)
    const pinnateLobes = 0.18 + 0.92 * Math.pow(0.5 + 0.5 * Math.cos((t - 0.13) * Math.PI * 9), 0.74)
    return Math.max(0.07, plumeEnv * pinnateLobes)
  }
  if (contour === 'cabbage-cup') {
    // `ShuCai002` Broad Obovate-Orbicular Cupped Brassica Wrapper Blade
    const baseWedge = c < 0.18 ? 0.28 + 0.72 * Math.sin((c / 0.18) * Math.PI * 0.5) : 1.0
    const orbicular = Math.pow(Math.sin(Math.PI * Math.pow(c, 0.58)), 0.52)
    const gentleWave = 1.0 + 0.035 * Math.sin(c * Math.PI * 5.0)
    return Math.max(0.10, baseWedge * orbicular * gentleWave)
  }
  if (contour === 'pumpkin-palmate') {
    // `ShuCai006` Deeply Sculpted 5-Lobed Palmate-Cordate Gourd Leaf Blade
    const cordateBase = c < 0.09 ? 0.26 + 0.74 * Math.sin((c / 0.09) * Math.PI * 0.5) : 1.0
    const palmateEnv = Math.pow(Math.sin(Math.PI * Math.pow(c, 0.45)), 0.66)
    const fiveLobes = 0.86 + 0.22 * Math.cos((c - 0.20) * Math.PI * 5.6) * Math.sin(c * Math.PI)
    return Math.max(0.06, cordateBase * palmateEnv * fiveLobes)
  }
  if (contour === 'eggplant-scallop') {
    // `ShuCai004` Broad Ovate Blade with 3 Smooth Sinuous Scalloped Waves
    const petiole = c < 0.10 ? 0.20 + 0.80 * Math.sin((c / 0.10) * Math.PI * 0.5) : 1.0
    const ovate = Math.pow(Math.sin(Math.PI * Math.pow(c, 0.50)), 0.70)
    const scallop = 1.0 + 0.085 * Math.sin((c - 0.14) * Math.PI * 4.6) * Math.sin(c * Math.PI)
    return Math.max(c < 0.5 ? 0.14 : 0.05, petiole * ovate * scallop)
  }
  if (contour === 'sunflower-cordate') {
    const base = c < 0.08 ? 0.18 + 0.82 * (c / 0.08) : 1.0
    const heart = Math.pow(Math.sin(Math.PI * Math.pow(c, 0.46)), 0.80)
    return Math.max(c < 0.5 ? 0.14 : 0.04, heart * base * 1.08)
  }
  if (contour === 'corn-ribbon') {
    return Math.max(0.06, Math.sin(Math.PI * Math.pow(c, 0.56)) * (1.10 - 0.30 * c))
  }
  return Math.max(0.08, Math.pow(Math.sin(Math.PI * Math.pow(c, 0.56)), 0.66))
}

const SAMPLE_BUF = new Float32Array(13)
const MG_BOUNCE_SCALE = 0.5

function writeUnitNorm(outNorm: Float32Array | undefined, v3: number, nx: number, ny: number, nz: number): void {
  if (!outNorm) return
  const l = Math.hypot(nx, ny, nz)
  if (l > 1e-6) {
    outNorm[v3] = nx / l
    outNorm[v3 + 1] = ny / l
    outNorm[v3 + 2] = nz / l
  } else {
    outNorm[v3] = 0
    outNorm[v3 + 1] = 1
    outNorm[v3 + 2] = 0
  }
}

// Corn and its three sheathing bracts share one inclined local frame. v
// measures height along the ear, so kernel rows keep their width on a tilt.
function cobProfile(v: number): number {
  return (0.62 - 0.14 * v) * Math.sqrt(Math.max(0, 1 - (2 * v - 1) ** 4))
}

// Sweep four tapering silk strands from just inside the tip. The radial
// tangent of each curve supplies its normal frame without allocating vectors.
function writeCornSilk(
  start: number, ear: CropFruitDef, tilt: number, width: number, height: number,
  ax: number, ay: number, az: number, out: Float32Array, norm?: Float32Array,
) {
  const ox = ear.outDirX, oz = ear.outDirZ, sn = Math.sin(tilt), cs = Math.cos(tilt)
  let p = start * 3
  for (let k = 0; k < SILK_STRANDS; k++) {
    const a = 0.54 + k * 2.4
    const ca = Math.cos(a), sa = Math.sin(a)
    const rx = cs * ox * ca + oz * sa, ry = -sn * ca, rz = cs * oz * ca - ox * sa
    const tx = oz * ca - cs * ox * sa, ty = sn * sa, tz = -ox * ca - cs * oz * sa
    const lift = height * (0.63 + k * 0.055), curl = width * (0.26 - k * 0.058)
    for (let i = 0; i <= SILK_SEGMENTS; i++) {
      const t = i / SILK_SEGMENTS
      const along = 2.99 * height + lift * t * (1 - (0.70 - k * 0.10) * t)
      const radial = width * 0.033 + curl * t * t
      const pitch = Math.atan2(2 * curl * t, lift * (1 - (1.40 - k * 0.20) * t))
      const radius = 0.039 * width * (1 - t * t)
      for (let j = 0; j < SILK_SIDES; j++, p += 3) {
        const phi = 2 * Math.PI * j / SILK_SIDES
        const u = Math.cos(pitch) * Math.cos(phi), v = Math.sin(phi), w = -Math.sin(pitch) * Math.cos(phi)
        const nx = u * rx + v * tx + w * sn * ox
        const ny = u * ry + v * ty + w * cs
        const nz = u * rz + v * tz + w * sn * oz
        out[p] = ax + sn * ox * along + rx * radial + nx * radius
        out[p + 1] = ay + cs * along + ry * radial + ny * radius
        out[p + 2] = az + sn * oz * along + rz * radial + nz * radius
        writeUnitNorm(norm, p, nx, ny, nz)
      }
    }
  }
}

function writeCornHusk(
  leaf: CropPlumpLeafDef, ear: CropFruitDef, sc: CropRigScratch, index: number,
  base: number, boundary: number, peel: number, wilt: number,
  out: Float32Array, norm?: Float32Array,
): void {
  const ox = ear.outDirX, oz = ear.outDirZ
  const sn = Math.sin(sc.earTilt[index]), cs = Math.cos(sc.earTilt[index])
  const radius = sc.fruitWidth[index], length = sc.fruitHeight[index] * 3.08
  const az = leaf.azimuth - Math.atan2(oz, ox)
  const cols = leaf.ringCols
  const lastRing = leaf.greenSegs + leaf.ochreSegs + 1
  for (let ring = 0; ring <= lastRing + 1; ring++) {
    const cap = ring > lastRing
    const u = cap ? 1 : ring <= leaf.greenSegs
      ? boundary * ring / leaf.greenSegs
      : boundary + (0.988 - boundary) * (ring - leaf.greenSegs - 1) / leaf.ochreSegs
    const spread = peel + 0.33 * wilt
    const tip = MathUtils.smoothstep(u, 0.37, 1)
    const v = u * Math.max(0.36, 1 - spread * 0.45)
    const along = length * v
    const halfAngle = (1.27 - 0.48 * tip) * (1 - u ** 4)
    const envelope = cobProfile(v) + 0.065 * Math.sin(Math.PI * u) + spread * tip * tip * 0.93
    for (let c = 0; c < (cap ? 1 : cols); c++) {
      const phi = az - LEAF_RING_LAT[c] * halfAngle
      const ca = Math.cos(phi), sa = Math.sin(phi)
      const dx = cs * ox * ca - oz * sa, dy = -sn * ca, dz = cs * oz * ca + ox * sa
      const rad = radius * (envelope + LEAF_RING_THK[c] * 0.07 * Math.sin(u * Math.PI))
      const p = (leaf.vertStart + ring * cols + c) * 3
      out[p] = sc.axisNodePos[base] + sn * ox * along + dx * rad
      out[p + 1] = sc.axisNodePos[base + 1] + cs * along + dy * rad
      out[p + 2] = sc.axisNodePos[base + 2] + sn * oz * along + dz * rad
      const side = LEAF_RING_NY[c] < 0 ? -1 : 1
      const slope = 0.68 * Math.exp(-u * 12) + spread * tip * 0.72
      writeUnitNorm(norm, p, side * (dx - sn * ox * slope), side * (dy - cs * slope), side * (dz - sn * oz * slope))
    }
  }
}

export function evaluateCropRigAtStage(
  rig: CropRigData,
  stageS: number,
  overshoot: number,
  outPos: Float32Array,
  outNorm?: Float32Array,
): void {
  const s = MathUtils.clamp(stageS, 0, 5)
  const ov = MathUtils.clamp(overshoot, 0, 0.75) * MG_BOUNCE_SCALE
  const spec = rig.spec
  const fruitOv = spec.species === 'sunflower' ? ov : MathUtils.clamp(overshoot, 0, 0.75)
  const sc = rig.scratch
  const stakes = rig.stakes
  const axes = rig.axes
  const leaves = rig.leaves
  const stars = rig.stars
  const fruits = rig.fruits
  const seeds = rig.seeds
  const maxN = sc.maxNodesPerAxis
  const floorY = rig.groundFloorY
  const wiltStrength = spec.witherIntensity
  const seedCollapse = quintic01(0.0, 0.06, s)

  const evalWiltMg = (e0: number, e1: number): number => {
    const u = clamp01((s - e0) / Math.max(1e-4, e1 - e0))
    if (u <= 0) return 0
    if (u >= 1) return 1
    const base = quinticUnit(u)
    const bounce = ov * 0.24 * Math.sin(Math.PI * 2.2 * Math.pow(u, 1.15)) * (1 - u) * MathUtils.smoothstep(u, 0, 0.2)
    return clamp01(base + bounce)
  }

  // 0A. Stage-0 Plump Botanical Seeds at Root Collar
  for (let si = 0; si < seeds.length; si++) {
    const sd = seeds[si]
    const swell = 1 + ov * 0.55 * Math.sin(clamp01(s / 0.22) * Math.PI)
    const tuck = quintic01(0.14 + si * 0.04, 0.44 + si * 0.04, s)
    const scSeed = MathUtils.lerp(swell, 0.08, tuck)
    const cx = MathUtils.lerp(sd.x, 0, tuck)
    const cy = MathUtils.lerp(sd.y, floorY + 0.001, tuck)
    const cz = MathUtils.lerp(sd.z, 0, tuck)
    const cyC = Math.cos(sd.yaw), cyS = Math.sin(sd.yaw)
    const lon = 8, lat = 4, stride = lon + 1
    for (let iv = 0; iv <= lat; iv++) {
      const th = (iv / lat) * Math.PI
      const st = Math.sin(th), ct = Math.cos(th)
      for (let iu = 0; iu <= lon; iu++) {
        const ph = (iu / lon) * Math.PI * 2
        const ux = Math.cos(ph) * st
        const uy = ct
        const uz = Math.sin(ph) * st
        const lx = ux * sd.radius * 1.35 * scSeed
        const ly = uy * sd.radius * 0.36 * scSeed
        const lz = uz * sd.radius * 0.88 * scSeed
        const v3 = (sd.vertStart + iv * stride + iu) * 3
        outPos[v3] = cx + lx * cyC - lz * cyS
        outPos[v3 + 1] = Math.max(floorY, cy + ly)
        outPos[v3 + 2] = cz + lx * cyS + lz * cyC
        writeUnitNorm(outNorm, v3, ux * cyC - uz * cyS, uy * 2.2, ux * cyS + uz * cyC)
      }
    }
  }

  // 0B. Rustic Golden-Cedar Wooden Trellis Stakes (upright in Stages 2..4, subtle autumn lean in Stage 5!)
  for (let ki = 0; ki < stakes.length; ki++) {
    const stk = stakes[ki]
    const uRaw = clamp01((s - stk.sOn) / Math.max(1e-4, stk.sFull - stk.sOn))
    const popH = uRaw <= 0 ? 0 : evalMgPop(uRaw, ov * 0.55)
    const popR = uRaw <= 0 ? 0 : quintic01(0.0, 0.25, uRaw)
    const curH = stk.height * popH
    const curR = stk.radius * popR
    const stride = stk.radialSegs + 1
    const ringHeights = [0, curH * 0.97, curH]
    const ringRadii = [curR, curR * 0.96, curR * 0.72]

    // Subtle 20-deg autumn stake lean in Stage 5 (`cos(20 deg) ~ 0.94`) under withered vine weight so `s5.height < s4.height`
    const leanAng = 0.36 * wiltStrength * evalWiltMg(4.12, 4.88)
    const leanSin = Math.sin(leanAng), leanCos = Math.cos(leanAng)
    const ldx = axes.length > 0 ? axes[0].bendDirX : 1
    const ldz = axes.length > 0 ? axes[0].bendDirZ : 0

    for (let r = 0; r < 3; r++) {
      const hAlong = ringHeights[r]
      const rr = ringRadii[r]
      const cx = stk.x + ldx * hAlong * leanSin
      const cy = stk.y + hAlong * leanCos
      const cz = stk.z + ldz * hAlong * leanSin
      const nyLift = r === 2 ? 0.55 : 0.05
      for (let seg = 0; seg <= stk.radialSegs; seg++) {
        const ang = (seg / stk.radialSegs) * Math.PI * 2
        const ca = Math.cos(ang), sa = Math.sin(ang)
        const v3 = (stk.vertStart + r * stride + seg) * 3
        outPos[v3] = cx + ca * rr
        outPos[v3 + 1] = Math.max(floorY, cy)
        outPos[v3 + 2] = cz + sa * rr
        writeUnitNorm(outNorm, v3, ca, nyLift, sa)
      }
    }
    const apexH = curH + curR * 0.14
    const apex3 = (stk.vertStart + 3 * stride) * 3
    outPos[apex3] = stk.x + ldx * apexH * leanSin
    outPos[apex3 + 1] = Math.max(floorY, stk.y + apexH * leanCos)
    outPos[apex3 + 2] = stk.z + ldz * apexH * leanSin
    writeUnitNorm(outNorm, apex3, ldx * leanSin, leanCos, ldz * leanSin)
  }

  // 1. Precompute instantaneous MG elastic fruit masses
  for (let fi = 0; fi < fruits.length; fi++) {
    const fr = fruits[fi]
    const uGrow = clamp01((s - fr.sSet) / Math.max(1e-4, fr.sSizeFull - fr.sSet))
    const grounded = fr.species === 'pumpkin'
    const gradual = grounded || fr.species === 'corn'
    const amp = gradual ? fruitOv * 0.24 : fruitOv * 1.08
    const grow = evalMgPop(uGrow, amp)
    const wilt = evalWiltMg(fr.sWiltStart, fr.sWiltEnd)
    const size = seedCollapse * (s < 2.05 ? 0 : Math.max(gradual ? 0 : 0.032, grow))
    const scale = size * (1 - (grounded ? 0.16 : 0.25) * wilt)
    const radius = fr.radius * scale
    const jelly = 1 + amp * 0.34 * Math.sin(Math.PI * 2.4 * uGrow ** 1.05) * (1 - uGrow) ** 0.95
    sc.fruitWidth[fi] = radius * jelly
    sc.fruitHeight[fi] = radius / (jelly * jelly)
    sc.fruitMass[fi] = scale ** 3
    if (fr.species === 'corn') sc.earTilt[fi] = 0.36 + fi * 0.055 + 0.20 * spec.fruitSag * size + 0.50 * wilt
  }

  // 2. Evaluate Hierarchical Phytomer Axes
  for (let ai = 0; ai < axes.length; ai++) {
    const ax = axes[ai]
    const N = ax.internodes
    const base3 = ai * maxN * 3
    const base1 = ai * maxN

    let ox: number, oy: number, oz: number
    let parentAlive = 1
    let pRotCx = 0, pRotCy = 0, pRotCz = 0, pRotInv1m = 0
    if (ax.parentAxis < 0) {
      ox = ax.rootOrigin[0]; oy = ax.rootOrigin[1]; oz = ax.rootOrigin[2]
    } else {
      const pAx = axes[ax.parentAxis]
      const pBase3 = ax.parentAxis * maxN * 3 + ax.parentNode * 3
      ox = sc.axisNodePos[pBase3]; oy = sc.axisNodePos[pBase3 + 1]; oz = sc.axisNodePos[pBase3 + 2]
      parentAlive = sc.axisTotLen[ax.parentAxis] > 1e-4 ? 1 : 0

      const pSeg = Math.max(0, Math.min(pAx.internodes - 1, ax.parentNode - 1))
      const t0x = pAx.restDirs[pSeg * 3], t0y = pAx.restDirs[pSeg * 3 + 1], t0z = pAx.restDirs[pSeg * 3 + 2]
      const t1x = sc.axisNodeTan[pBase3], t1y = sc.axisNodeTan[pBase3 + 1], t1z = sc.axisNodeTan[pBase3 + 2]
      pRotCx = t0y * t1z - t0z * t1y
      pRotCy = t0z * t1x - t0x * t1z
      pRotCz = t0x * t1y - t0y * t1x
      const dotP = t0x * t1x + t0y * t1y + t0z * t1z
      if (dotP > -0.995) pRotInv1m = 1 / (1 + dotP)
    }

    let loadMass = 0
    for (let k = 0; k < ax.downstreamFruits.length; k++) {
      loadMass += sc.fruitMass[ax.downstreamFruits[k]]
    }
    if (ax.downstreamFruits.length > 1) loadMass /= Math.pow(ax.downstreamFruits.length, 0.55)

    const wiltW = evalWiltMg(ax.wiltStartS, ax.wiltEndS)
    sc.axisBoundary[ai] = 0.04 + 0.93 * quintic01(ax.wiltStartS, ax.wiltEndS, s)

    const hypHookRad = ax.parentAxis < 0 && spec.species !== 'corn'
      ? 1.25 * quintic01(0.01, 0.22, s) * (1 - evalMgPop(clamp01((s - 0.14) / 0.72), ov * 0.65))
      : 0

    sc.axisNodePos[base3] = ox; sc.axisNodePos[base3 + 1] = oy; sc.axisNodePos[base3 + 2] = oz
    sc.axisNodeArc[base1] = 0

    let prevSx = -ax.bendDirZ, prevSy = 0, prevSz = ax.bendDirX
    const psl = Math.hypot(prevSx, prevSz) || 1
    prevSx /= psl; prevSz /= psl

    let cumLen = 0
    // The peduncle and the stem on the picked fruit share a single
    // endpoint derived from the fruit's live radius and the ground profile.
    let gourdSpan = 0, gourdRise = 0
    if (ax.gourdIndex !== undefined) {
      const fi = ax.gourdIndex
      const stem = axes[fruits[fi].axisId]
      const arch = axes[stem.parentAxis]
      const socket = (arch.parentAxis * maxN + arch.parentNode) * 3
      const w = sc.fruitWidth[fi], h = sc.fruitHeight[fi]
      const bud = 1 - quintic01(0, 0.35, w / fruits[fi].radius)
      gourdSpan = w + bud * 0.054
      const x = sc.axisNodePos[socket] + ax.bendDirX * gourdSpan * GOURD_REACH
      const z = sc.axisNodePos[socket + 2] + ax.bendDirZ * gourdSpan * GOURD_REACH
      const support = spec.soilMound ? pumpkinSupportY(spec.soilRadius, x, z, w, h) : 0
      gourdRise = h + (support + 0.07 * bud - sc.axisNodePos[socket + 1]) / GOURD_SOCKET_Y
    }
    const spentScape = ax.kind === 'pedicel' && (spec.species === 'carrot' || spec.species === 'cabbage')
      ? 1 - quintic01(3.28, 3.86, s) : 1
    let maxInitS = 99
    let maxDoneS = 0
    for (let j = 0; j < N; j++) {
      if (ax.sOn[j] < maxInitS) maxInitS = ax.sOn[j]
      if (ax.sFull[j] > maxDoneS) maxDoneS = ax.sFull[j]
    }

    for (let j = 0; j < N; j++) {
      const uRaw = clamp01((s - ax.sOn[j]) / Math.max(1e-4, ax.sFull[j] - ax.sOn[j]))
      const springAmp = (ax.parentAxis < 0 && j === 0) ? ov * 0.45 : ov * 0.72
      const elon = parentAlive * seedCollapse * evalMgPop(uRaw, springAmp)
      const lockedBase = ax.parentAxis < 0 && j === 0
      const wiltShrinkAx = lockedBase || ax.gourdIndex !== undefined ? 1 : 1 - (ax.kind === 'pedicel' ? 0.72 : 0.05) * wiltW
      let segLen = ax.matLengths[j] * elon * wiltShrinkAx * spentScape

      let dx = ax.restDirs[j * 3], dy = ax.restDirs[j * 3 + 1], dz = ax.restDirs[j * 3 + 2]
      if (ax.gourdIndex !== undefined) {
        const [horizontal, vertical] = (ax.gourdNeck ? GOURD_NECK : GOURD_ARCH)[j]
        dx = ax.bendDirX * horizontal * gourdSpan
        dy = vertical * gourdRise
        dz = ax.bendDirZ * horizontal * gourdSpan
        const length = Math.hypot(dx, dy, dz) || 1
        segLen = length * elon
        dx /= length; dy /= length; dz /= length
      } else if (pRotInv1m > 0) {
        const c1x = pRotCy * dz - pRotCz * dy, c1y = pRotCz * dx - pRotCx * dz, c1z = pRotCx * dy - pRotCy * dx
        const c2x = pRotCy * c1z - pRotCz * c1y, c2y = pRotCz * c1x - pRotCx * c1z, c2z = pRotCx * c1y - pRotCy * c1x
        dx += c1x + c2x * pRotInv1m; dy += c1y + c2y * pRotInv1m; dz += c1z + c2z * pRotInv1m
        const dl = Math.hypot(dx, dy, dz) || 1
        dx /= dl; dy /= dl; dz /= dl
      }

      let pitchBend = 0
      if (j === 0 && hypHookRad > 1e-4) pitchBend += hypHookRad * 0.85
      if (!lockedBase && ax.bowCompliance > 0 && loadMass > 1e-4) {
        const armWeight = ax.kind === 'main'
          ? (j >= N - 2 ? (j - (N - 3)) * 0.55 : 0)
          : Math.pow((j + 1) / N, 1.15)
        pitchBend += ax.bowCompliance * spec.fruitSag * loadMass * armWeight
      }
      if (!lockedBase && wiltW > 1e-4 && j >= ax.wiltAnchorNode) {
        const span = Math.max(1, N - ax.wiltAnchorNode)
        const wProg = (j - ax.wiltAnchorNode + 1) / span
        pitchBend += ax.wiltCompliance * wiltStrength * wiltW * Math.pow(wProg, 1.25)
      }

      if (Math.abs(pitchBend) > 1e-5) {
        const kx = ax.bendDirZ, kz = -ax.bendDirX
        const cs = Math.cos(pitchBend), sn = Math.sin(pitchBend)
        const kDot = kx * dx + kz * dz
        const cx = -kz * dy, cy = kz * dx - kx * dz, cz = kx * dy
        const rx = dx * cs + cx * sn + kx * kDot * (1 - cs)
        const ry = dy * cs + cy * sn
        const rz = dz * cs + cz * sn
        const rl = Math.hypot(rx, ry, rz) || 1
        dx = rx / rl; dy = ry / rl; dz = rz / rl
      }

      let sx = prevSx, sy = prevSy, sz = prevSz
      const dotST = sx * dx + sy * dy + sz * dz
      sx -= dx * dotST; sy -= dy * dotST; sz -= dz * dotST
      const sl = Math.hypot(sx, sy, sz)
      if (sl > 1e-5) { sx /= sl; sy /= sl; sz /= sl } else { sx = 1; sy = 0; sz = 0 }
      const bx = dy * sz - dz * sy, by = dz * sx - dx * sz, bz = dx * sy - dy * sx

      if (j === 0) {
        sc.axisNodeTan[base3] = dx; sc.axisNodeTan[base3 + 1] = dy; sc.axisNodeTan[base3 + 2] = dz
        sc.axisNodeSide[base3] = sx; sc.axisNodeSide[base3 + 1] = sy; sc.axisNodeSide[base3 + 2] = sz
        sc.axisNodeBin[base3] = bx; sc.axisNodeBin[base3 + 1] = by; sc.axisNodeBin[base3 + 2] = bz
      }

      const prevIdx3 = base3 + j * 3, nextIdx3 = base3 + (j + 1) * 3
      sc.axisNodePos[nextIdx3] = sc.axisNodePos[prevIdx3] + dx * segLen
      sc.axisNodePos[nextIdx3 + 1] = Math.max(floorY + 0.006, sc.axisNodePos[prevIdx3 + 1] + dy * segLen)
      sc.axisNodePos[nextIdx3 + 2] = sc.axisNodePos[prevIdx3 + 2] + dz * segLen
      sc.axisNodeTan[nextIdx3] = dx; sc.axisNodeTan[nextIdx3 + 1] = dy; sc.axisNodeTan[nextIdx3 + 2] = dz
      sc.axisNodeSide[nextIdx3] = sx; sc.axisNodeSide[nextIdx3 + 1] = sy; sc.axisNodeSide[nextIdx3 + 2] = sz
      sc.axisNodeBin[nextIdx3] = bx; sc.axisNodeBin[nextIdx3 + 1] = by; sc.axisNodeBin[nextIdx3 + 2] = bz

      cumLen += segLen
      sc.axisNodeArc[base1 + j + 1] = cumLen
      prevSx = sx; prevSy = sy; prevSz = sz
    }

    sc.axisTotLen[ai] = cumLen

    const axisProg = clamp01((s - maxInitS) / Math.max(0.25, maxDoneS - maxInitS))
    const radialBounce = 1 + ov * 0.22 * Math.sin(Math.PI * 2 * axisProg) * (1 - axisProg)
    const cambial = cumLen <= 1e-5
      ? 0
      : seedCollapse * (0.42 + 0.58 * quinticUnit(axisProg)) * radialBounce * (1 - 0.08 * wiltW)
    const apexFinished = quintic01(maxDoneS - 0.16, maxDoneS + 0.02, s)
    const coneSpan = Math.max(0.018, ax.totalMatLen * 0.14)

    for (let k = 0; k <= N; k++) {
      if (cumLen <= 1e-5) { sc.axisNodeRad[base1 + k] = 0; continue }
      const distFromLiveTip = Math.max(0, cumLen - sc.axisNodeArc[base1 + k])
      const socketWidth = k > 0 ? 0.68 * quintic01(ax.sOn[k - 1], ax.sFull[k - 1], s) : 1
      const cone = Math.max(socketWidth, MathUtils.lerp(quintic01(0, coneSpan, distFromLiveTip), 1, apexFinished))
      const nodeBump = ax.kind === 'main' && k > 0 && k < N ? (spec.species === 'corn' ? 1.12 : 1.04) : 1.0
      sc.axisNodeRad[base1 + k] = ax.nodeRadii[k] * cambial * cone * nodeBump
    }

    const bSplit = sc.axisBoundary[ai]
    const stride = ax.radialSegs + 1
    const activeMatFrac = clamp01(cumLen / ax.totalMatLen)

    const emitTubeBand = (vBase: number, rings: number, u0: number, u1: number) => {
      for (let r = 0; r < rings; r++) {
        const p = rings > 1 ? r / (rings - 1) : 0
        const uSurface = u0 + p * (u1 - u0)
        sampleAxisAtLiveU(ax, uSurface, sc, SAMPLE_BUF)
        const cx = SAMPLE_BUF[0], cy = SAMPLE_BUF[1], cz = SAMPLE_BUF[2]
        const sx = SAMPLE_BUF[6], sy = SAMPLE_BUF[7], sz = SAMPLE_BUF[8]
        const bx = SAMPLE_BUF[9], by = SAMPLE_BUF[10], bz = SAMPLE_BUF[11]
        let rad = activeMatFrac <= 1e-4 ? 0 : SAMPLE_BUF[12]
        // The primary axis becomes the fleshy taproot below the leaf crown.
        if (spec.species === 'carrot' && ax.parentAxis < 0) {
          rad *= 1 - quintic01(2.36, 2.95, s) * (1 - MathUtils.smoothstep(cy, rig.rootY + 0.04, rig.rootY + 0.10))
        }

        for (let seg = 0; seg <= ax.radialSegs; seg++) {
          const ang = (seg / ax.radialSegs) * Math.PI * 2
          const ca = Math.cos(ang), sa = Math.sin(ang)
          const nx = sx * ca + bx * sa
          const ny = sy * ca + by * sa
          const nz = sz * ca + bz * sa
          const v3 = (vBase + r * stride + seg) * 3
          outPos[v3] = cx + nx * rad
          outPos[v3 + 1] = Math.max(floorY, cy + ny * rad)
          outPos[v3 + 2] = cz + nz * rad
          writeUnitNorm(outNorm, v3, nx, ny, nz)
        }
      }
    }

    const b0Start = ax.vertStart
    const b1Start = b0Start + ax.ochreRings * stride
    emitTubeBand(b0Start, ax.ochreRings, 0, bSplit)
    emitTubeBand(b1Start, ax.greenRings, bSplit, 1.0)

    if (ax.hasTipCap) {
      const tipV3 = (b1Start + ax.greenRings * stride) * 3
      sampleAxisAtLiveU(ax, 1, sc, SAMPLE_BUF)
      const tipExt = activeMatFrac <= 1e-4 ? 0 : SAMPLE_BUF[12] * 0.55
      outPos[tipV3] = SAMPLE_BUF[0] + SAMPLE_BUF[3] * tipExt
      outPos[tipV3 + 1] = Math.max(floorY, SAMPLE_BUF[1] + SAMPLE_BUF[4] * tipExt)
      outPos[tipV3 + 2] = SAMPLE_BUF[2] + SAMPLE_BUF[5] * tipExt
      writeUnitNorm(outNorm, tipV3, SAMPLE_BUF[3], SAMPLE_BUF[4], SAMPLE_BUF[5])
    }
  }

  // 3. Evaluate Sculpted Cushion Leaves/Leaflets
  for (let li = 0; li < leaves.length; li++) {
    const lf = leaves[li]
    const pBase3 = lf.axisId * maxN * 3 + lf.nodeIdx * 3
    let ax = sc.axisNodePos[pBase3]
    let ay = sc.axisNodePos[pBase3 + 1]
    let az = sc.axisNodePos[pBase3 + 2]
    const stx = sc.axisNodeTan[pBase3], stz = sc.axisNodeTan[pBase3 + 2]
    const parentAlive = sc.axisTotLen[lf.axisId] > 1e-4 ? 1 : 0

    const tauRaw = clamp01((s - lf.sOn) / Math.max(1e-4, lf.sFull - lf.sOn))
    const tauPop = evalMgPop(tauRaw, ov * 0.70)
    const wilt = evalWiltMg(lf.sWiltStart, lf.sWiltEnd)
    const wiltColor = quintic01(lf.sWiltStart, lf.sWiltEnd, s)
    const abscise = lf.sAbsciseStart < 50 ? quintic01(lf.sAbsciseStart, lf.sAbsciseEnd, s) : 0
    const huskPeel = lf.huskPeelRad !== 0 ? evalMgPop(clamp01((s - 3.22) / 0.72), ov * 0.85) * lf.huskPeelRad : 0

    const bLeaf = 0.986 - 0.951 * wiltColor
    if (lf.earIndex !== undefined) {
      writeCornHusk(lf, fruits[lf.earIndex], sc, lf.earIndex, pBase3, bLeaf, huskPeel, wilt, outPos, outNorm)
      continue
    }

    let outX = Math.cos(lf.azimuth), outY = 0, outZ = Math.sin(lf.azimuth)
    if (lf.radialOffset > 0 && parentAlive > 0 && tauRaw > 0) {
      const sock = lf.radialOffset * Math.min(1, tauPop) * (1 - abscise)
      ax += outX * sock
      az += outZ * sock
    }

    let lifeScale = parentAlive * seedCollapse * (tauRaw <= 0 ? 0 : 1)
    if (abscise > 0) {
      const horizDrift = abscise * lf.length * 0.30
      ax += outX * horizDrift
      az += outZ * horizDrift
      ay = MathUtils.lerp(ay, lf.absciseTargetY, quinticUnit(abscise))
      lifeScale *= 1 - abscise
    }

    outY -= (stx * outX + stz * outZ) * 0.34
    const outL = Math.hypot(outX, outY, outZ) || 1
    outX /= outL; outY /= outL; outZ /= outL

    let sideX = -outZ, sideY = 0, sideZ = outX
    const sideL = Math.hypot(sideX, sideZ) || 1
    sideX /= sideL; sideZ /= sideL
    let upX = sideY * outZ - sideZ * outY
    let upY = sideZ * outX - sideX * outZ
    let upZ = sideX * outY - sideY * outX

    if (Math.abs(lf.sideRollRad) > 1e-4) {
      const cr = Math.cos(lf.sideRollRad), sr = Math.sin(lf.sideRollRad)
      const nsx = sideX * cr + upX * sr, nsy = sideY * cr + upY * sr, nsz = sideZ * cr + upZ * sr
      const nux = -sideX * sr + upX * cr, nuy = -sideY * sr + upY * cr, nuz = -sideZ * sr + upZ * cr
      sideX = nsx; sideY = nsy; sideZ = nsz
      upX = nux; upY = nuy; upZ = nuz
    }

    const ageProgress = lf.contour === 'cotyledon'
      ? quintic01(lf.sFull, 1.8, s)
      : quintic01(Math.max(3.02, lf.sFull), 4.0, s)
    const theta0 = lf.budElevRad
      + (lf.matElevRad - lf.budElevRad) * quinticUnit(Math.min(1, tauRaw))
      - lf.ageDriftRad * ageProgress
      - lf.wiltDropRad * wilt
      - huskPeel
      - abscise * 0.55

    const leafSquash = tauRaw > 0 && tauRaw < 1
      ? ov * 0.28 * Math.sin(Math.PI * 2 * tauRaw) * (1 - tauRaw)
      : 0
    const lenScale = lifeScale * tauPop * (1 + leafSquash * 0.45) * (1 - 0.08 * wilt)
    const widUnfurl = 0.34 + 0.66 * quinticUnit(clamp01((tauRaw - 0.10) / 0.90))
    const widScale = lifeScale * tauPop * widUnfurl * (1 - leafSquash * 0.22) * (1 - 0.18 * wilt)
    const thkScale = lifeScale * Math.min(1.15, tauPop) * (1 - 0.25 * wilt)

    const R_STATIONS = RACHIS_STATIONS
    sc.rachisPos[0] = ax; sc.rachisPos[1] = ay; sc.rachisPos[2] = az
    for (let rs = 0; rs < R_STATIONS; rs++) {
      const ur = rs / (R_STATIONS - 1)
      const gLocal = tauRaw <= 0 ? 0 : quinticUnit(clamp01((tauRaw - 0.22 * ur) / 0.78))
      const youngCup = (1 - gLocal) * 0.36 * ur
      const whipWave = (tauRaw > 0 && tauRaw < 1)
        ? -ov * 0.60 * Math.pow(ur, 1.25) * Math.sin(Math.PI * 2.3 * Math.pow(tauRaw, 1.1) - ur * 0.85) * Math.pow(1 - tauRaw, 0.95)
        : 0
      const archAngle = Math.cos(ur * Math.PI * 0.85) * lf.matArch * gLocal - ur * ur * (lf.matDroop + wilt * 0.82) + whipWave
      const locPitch = theta0 + youngCup + archAngle
      const cp = Math.cos(locPitch), sp = Math.sin(locPitch)

      const tx = outX * cp + upX * sp, ty = outY * cp + upY * sp, tz = outZ * cp + upZ * sp
      const ux = -outX * sp + upX * cp, uy = -outY * sp + upY * cp, uz = -outZ * sp + upZ * cp

      sc.rachisTan[rs * 3] = tx; sc.rachisTan[rs * 3 + 1] = ty; sc.rachisTan[rs * 3 + 2] = tz
      sc.rachisSide[rs * 3] = sideX; sc.rachisSide[rs * 3 + 1] = sideY; sc.rachisSide[rs * 3 + 2] = sideZ
      sc.rachisUp[rs * 3] = ux; sc.rachisUp[rs * 3 + 1] = uy; sc.rachisUp[rs * 3 + 2] = uz

      if (rs > 0) {
        const ds = (lf.length / (R_STATIONS - 1)) * gLocal * lenScale
        const pPrev = (rs - 1) * 3, pCur = rs * 3
        const ptx = 0.5 * (sc.rachisTan[pPrev] + tx)
        const pty = 0.5 * (sc.rachisTan[pPrev + 1] + ty)
        const ptz = 0.5 * (sc.rachisTan[pPrev + 2] + tz)
        sc.rachisPos[pCur] = sc.rachisPos[pPrev] + ptx * ds
        sc.rachisPos[pCur + 1] = Math.max(floorY, sc.rachisPos[pPrev + 1] + pty * ds)
        sc.rachisPos[pCur + 2] = sc.rachisPos[pPrev + 2] + ptz * ds
      }
    }

    const fullWid = lf.width * widScale
    const fullThk = lf.thickness * thkScale
    const matCup = lf.contour === 'corn-husk'
      ? 0.52
      : lf.contour === 'cabbage-cup'
        ? (lf.matElevRad > 0.80 ? 0.46 : 0.24)
        : (lf.contour === 'sunflower-cordate' || lf.contour === 'pumpkin-palmate')
          ? 0.14
          : 0.08
    const foldAngle = (1 - widUnfurl) * 0.78 + widUnfurl * matCup + wilt * 0.52

    const emitPlumpZone = (vBase: number, segs: number, uStart: number, uEnd: number) => {
      const cols = lf.ringCols
      for (let r = 0; r <= segs; r++) {
        const p = r / segs
        const u = uStart + p * (uEnd - uStart)

        const rf = u * (R_STATIONS - 1)
        const r0 = Math.min(R_STATIONS - 1, Math.floor(rf))
        const r1 = Math.min(R_STATIONS - 1, r0 + 1)
        const rt = rf - r0, omr = 1 - rt

        const mx = sc.rachisPos[r0 * 3] * omr + sc.rachisPos[r1 * 3] * rt
        const my = sc.rachisPos[r0 * 3 + 1] * omr + sc.rachisPos[r1 * 3 + 1] * rt
        const mz = sc.rachisPos[r0 * 3 + 2] * omr + sc.rachisPos[r1 * 3 + 2] * rt

        let rtx = sc.rachisTan[r0 * 3] * omr + sc.rachisTan[r1 * 3] * rt
        let rty = sc.rachisTan[r0 * 3 + 1] * omr + sc.rachisTan[r1 * 3 + 1] * rt
        let rtz = sc.rachisTan[r0 * 3 + 2] * omr + sc.rachisTan[r1 * 3 + 2] * rt
        const rtl = Math.hypot(rtx, rty, rtz) || 1
        rtx /= rtl; rty /= rtl; rtz /= rtl

        const rsx = sc.rachisSide[0], rsy = sc.rachisSide[1], rsz = sc.rachisSide[2]
        let rux = sc.rachisUp[r0 * 3] * omr + sc.rachisUp[r1 * 3] * rt
        let ruy = sc.rachisUp[r0 * 3 + 1] * omr + sc.rachisUp[r1 * 3 + 1] * rt
        let ruz = sc.rachisUp[r0 * 3 + 2] * omr + sc.rachisUp[r1 * 3 + 2] * rt
        const rul = Math.hypot(rux, ruy, ruz) || 1
        rux /= rul; ruy /= rul; ruz /= rul

        const prof = evalStylizedLeafProfile(lf.contour, u)
        const halfW = 0.5 * fullWid * prof
        const locThk = fullThk * (0.45 + 0.55 * Math.sin(Math.PI * Math.min(1, u * 0.85 + 0.15)))
        const backHeart = (lf.contour === 'sunflower-cordate' || lf.contour === 'pumpkin-palmate') && u < 0.36
          ? -Math.sin((u / 0.36) * Math.PI) * 0.10 * lf.length * widScale
          : 0

        for (let c = 0; c < cols; c++) {
          const lat = LEAF_RING_LAT[c]
          const thk = LEAF_RING_THK[c]
          const av = Math.abs(lat)
          const locFold = foldAngle * av
          const curlDir = wilt > 0.30 ? MathUtils.lerp(1, -0.82, (wilt - 0.30) / 0.70) : 1
          const xSide = lat * halfW * Math.cos(locFold)
          const yUp = thk * locThk + av * halfW * Math.sin(locFold) * curlDir
          const zFwd = backHeart * av

          const v3 = (vBase + r * cols + c) * 3
          outPos[v3] = mx + rsx * xSide + rux * yUp + rtx * zFwd
          outPos[v3 + 1] = Math.max(floorY, my + rsy * xSide + ruy * yUp + rty * zFwd)
          outPos[v3 + 2] = mz + rsz * xSide + ruz * yUp + rtz * zFwd

          const lnx = LEAF_RING_NX[c]
          const lny = LEAF_RING_NY[c]
          const nx = rsx * lnx + rux * lny
          const ny = rsy * lnx + ruy * lny + (lny > 0 ? 0.22 : 0)
          const nz = rsz * lnx + ruz * lny
          writeUnitNorm(outNorm, v3, nx, ny, nz)
        }
      }
    }

    const gVertBase = lf.vertStart
    const wVertBase = gVertBase + (lf.greenSegs + 1) * lf.ringCols
    emitPlumpZone(gVertBase, lf.greenSegs, 0, bLeaf)
    emitPlumpZone(wVertBase, lf.ochreSegs, bLeaf, 0.988)

    const tipCap3 = (wVertBase + (lf.ochreSegs + 1) * lf.ringCols) * 3
    const lastIdx = (R_STATIONS - 1) * 3
    outPos[tipCap3] = sc.rachisPos[lastIdx]
    outPos[tipCap3 + 1] = Math.max(floorY, sc.rachisPos[lastIdx + 1])
    outPos[tipCap3 + 2] = sc.rachisPos[lastIdx + 2]
    writeUnitNorm(
      outNorm,
      tipCap3,
      sc.rachisUp[lastIdx] * 0.75 + sc.rachisTan[lastIdx] * 0.65,
      sc.rachisUp[lastIdx + 1] * 0.75 + sc.rachisTan[lastIdx + 1] * 0.65 + 0.18,
      sc.rachisUp[lastIdx + 2] * 0.75 + sc.rachisTan[lastIdx + 2] * 0.65,
    )
  }

  // 4. Evaluate Sculpted 3D Recurved Calyxes & Blossoms
  for (let si = 0; si < stars.length; si++) {
    const st = stars[si]
    const pBase3 = st.axisId * maxN * 3 + st.nodeIdx * 3
    const cx = sc.axisNodePos[pBase3], cy = sc.axisNodePos[pBase3 + 1], cz = sc.axisNodePos[pBase3 + 2]
    const parentAlive = sc.axisTotLen[st.axisId] > 1e-4 ? 1 : 0

    const openRaw = clamp01((s - st.sOn) / Math.max(1e-4, st.sFull - st.sOn))
    const bloomPop = evalMgPop(openRaw, ov * (st.isCalyx ? 0.55 : 0.70))
    const foldT = st.sFoldStart < 50 ? quintic01(st.sFoldStart, st.sFoldEnd, s) : 0
    const wiltT = evalWiltMg(st.sWiltStart, st.sWiltEnd)

    const isSunflower = spec.species === 'sunflower'
    const foldShrink = st.isCalyx
      ? (1 - (isSunflower ? 0.40 : 0.12) * wiltT)
      : (isSunflower ? (1 - 0.78 * foldT) : MathUtils.lerp(1.0, 0.06, foldT))
    const headGrow = isSunflower ? MathUtils.lerp(0.74, 1, quintic01(2.95, 3.70, s)) : 1
    const rad = st.radius * headGrow * seedCollapse * parentAlive * (openRaw <= 0 ? 0 : Math.max(0.05, bloomPop) * foldShrink)

    let fx = st.faceDir[0], fy = st.faceDir[1], fz = st.faceDir[2]
    if (isSunflower) {
      const tx = sc.axisNodeTan[pBase3], ty = sc.axisNodeTan[pBase3 + 1], tz = sc.axisNodeTan[pBase3 + 2]
      const nodAng = Math.acos(MathUtils.clamp(ty, -1, 1))
      if (nodAng > 1e-4) {
        const pAx = axes[st.axisId]
        const kx = pAx.bendDirZ, kz = -pAx.bendDirX
        const sign = (tx * pAx.bendDirX + tz * pAx.bendDirZ) >= 0 ? 1 : -1
        const cs = Math.cos(sign * nodAng), sn = Math.sin(sign * nodAng)
        const kDot = kx * fx + kz * fz
        const rfx = fx * cs - kz * fy * sn + kx * kDot * (1 - cs)
        const rfy = fy * cs + (kz * fx - kx * fz) * sn
        const rfz = fz * cs + kx * fy * sn + kz * kDot * (1 - cs)
        fx = rfx; fy = rfy; fz = rfz
      }
    }
    const fl = Math.hypot(fx, fy, fz) || 1
    fx /= fl; fy /= fl; fz /= fl

    let sx = -fz, sy = 0, sz = fx
    if (Math.hypot(sx, sz) < 1e-4) { sx = 1; sy = 0; sz = 0 }
    const sl = Math.hypot(sx, sy, sz) || 1
    sx /= sl; sz /= sl
    const ux = fy * sz - fz * sy, uy = fz * sx - fx * sz, uz = fx * sy - fy * sx

    const petalFlutter = (!st.isCalyx && openRaw > 0 && openRaw < 1)
      ? -ov * 0.35 * Math.sin(Math.PI * 2.2 * openRaw) * (1 - openRaw)
      : 0
    const cupRad = MathUtils.lerp(st.budCupRad, st.openReflexRad, quinticUnit(openRaw))
      + petalFlutter
      + (st.isCalyx ? wiltT * (isSunflower ? -0.30 : 0.28) : foldT * (isSunflower ? -0.60 : 1.15))

    const pThk = rad * (st.isCalyx ? 0.075 : 0.064)
    const hubOff = rad * (st.isCalyx ? -0.02 : 0.03 * (1 - foldT))
    const hub3 = st.vertStart * 3
    outPos[hub3] = cx + fx * hubOff
    outPos[hub3 + 1] = Math.max(floorY, cy + fy * hubOff)
    outPos[hub3 + 2] = cz + fz * hubOff
    writeUnitNorm(outNorm, hub3, fx, fy, fz)

    let vCursor = st.vertStart + 1
    const isRoundedObovate = !st.isCalyx && !st.isPointedStar && st.petalCount <= 10
    const halfSpan = (Math.PI / st.petalCount) * (
      st.isCalyx ? 0.56 : (st.petalCount >= 14 ? 1.32 : (st.isPointedStar ? 0.66 : 1.04))
    )
    const midWidthRatio = st.isPointedStar ? 0.74 : 1.0

    for (let k = 0; k < st.petalCount; k++) {
      const layerLift = (!st.isCalyx && st.petalCount >= 14 && k % 2 === 1) ? 0.078 : 0
      const a0 = (k / st.petalCount) * Math.PI * 2
      const writePt = (ang: number, rFrac: number, cupMul: number, normOff: number, nSign: number) => {
        const ca = Math.cos(ang), sa = Math.sin(ang)
        const dirX = sx * ca + ux * sa, dirY = sy * ca + uy * sa, dirZ = sz * ca + uz * sa
        const locCup = cupRad * cupMul + layerLift
        const reach = rad * rFrac * Math.cos(locCup)
        const lift = rad * rFrac * Math.sin(locCup) + normOff * pThk
        const v3 = vCursor * 3
        vCursor++
        outPos[v3] = cx + dirX * reach + fx * lift
        outPos[v3 + 1] = Math.max(floorY, cy + dirY * reach + fy * lift)
        outPos[v3 + 2] = cz + dirZ * reach + fz * lift
        const pnx = (fx * Math.cos(locCup) - dirX * Math.sin(locCup)) * nSign
        const pny = (fy * Math.cos(locCup) - dirY * Math.sin(locCup)) * nSign
        const pnz = (fz * Math.cos(locCup) - dirZ * Math.sin(locCup)) * nSign
        writeUnitNorm(outNorm, v3, pnx, pny, pnz)
      }

      if (isRoundedObovate) {
        // GPT Chiral Pinwheel Imbrication: every petal's right edge (`+halfSpan`) lifts `+0.44 * pThk` above
        // its clockwise neighbor's left edge (`-halfSpan`, `-0.44 * pThk`), eliminating odd-cycle Z-fighting on 5-petal flowers!
        const pinRoll = 0.44
        writePt(a0 - halfSpan * 0.54, 0.24, 0.22, +0.52 - pinRoll * 0.5, 1) // vBaseL
        writePt(a0 + halfSpan * 0.54, 0.24, 0.22, +0.52 + pinRoll * 0.5, 1) // vBaseR
        writePt(a0 - halfSpan * 0.98, 0.58, 0.58, +0.44 - pinRoll, 1)       // vMidL
        writePt(a0, 0.62, 0.52, +0.96, 1)                                    // vMidC
        writePt(a0 + halfSpan * 0.98, 0.58, 0.58, +0.44 + pinRoll, 1)       // vMidR
        writePt(a0 - halfSpan * 0.62, 0.89, 0.88, +0.16 - pinRoll * 0.7, 1) // vTipL (rounded distal shoulder!)
        writePt(a0, 1.00, 0.98, +0.18, 1)                                    // vTipC (rounded apex!)
        writePt(a0 + halfSpan * 0.62, 0.89, 0.88, +0.16 + pinRoll * 0.7, 1) // vTipR (rounded distal shoulder!)

        writePt(a0 - halfSpan * 0.54, 0.24, 0.22, -0.52 - pinRoll * 0.5, -1) // bBaseL
        writePt(a0 + halfSpan * 0.54, 0.24, 0.22, -0.52 + pinRoll * 0.5, -1) // bBaseR
        writePt(a0 - halfSpan * 0.98, 0.58, 0.58, -0.44 - pinRoll, -1)       // bMidL
        writePt(a0 + halfSpan * 0.98, 0.58, 0.58, -0.44 + pinRoll, -1)       // bMidR
      } else {
        writePt(a0 - halfSpan * 0.68, 0.28, 0.25, +0.55, 1)
        writePt(a0 + halfSpan * 0.68, 0.28, 0.25, +0.55, 1)
        writePt(a0 - halfSpan * midWidthRatio, 0.64, 0.64, +0.45, 1)
        writePt(a0, 0.68, 0.58, +1.05, 1)
        writePt(a0 + halfSpan * midWidthRatio, 0.64, 0.64, +0.45, 1)
        writePt(a0, 1.0, 1.04, 0.0, 1)

        writePt(a0 - halfSpan * 0.68, 0.28, 0.25, -0.55, -1)
        writePt(a0 + halfSpan * 0.68, 0.28, 0.25, -0.55, -1)
        writePt(a0 - halfSpan * midWidthRatio, 0.64, 0.64, -0.45, -1)
        writePt(a0 + halfSpan * midWidthRatio, 0.64, 0.64, -0.45, -1)
      }
    }

    if (st.hasCenterButton) {
      const btnR = rad * (st.isPointedStar ? 0.23 : 0.28)
      const btnH = btnR * st.buttonHeightMul
      const apex3 = vCursor * 3
      vCursor++
      outPos[apex3] = cx + fx * (hubOff + btnH)
      outPos[apex3 + 1] = Math.max(floorY, cy + fy * (hubOff + btnH))
      outPos[apex3 + 2] = cz + fz * (hubOff + btnH)
      writeUnitNorm(outNorm, apex3, fx, fy, fz)
      for (let b = 0; b < 8; b++) {
        const ba = (b / 8) * Math.PI * 2
        const ca = Math.cos(ba), sa = Math.sin(ba)
        const rdx = sx * ca + ux * sa, rdy = sy * ca + uy * sa, rdz = sz * ca + uz * sa
        const v3 = vCursor * 3
        vCursor++
        outPos[v3] = cx + rdx * btnR + fx * hubOff
        outPos[v3 + 1] = Math.max(floorY, cy + rdy * btnR + fy * hubOff)
        outPos[v3 + 2] = cz + rdz * btnR + fz * hubOff
        writeUnitNorm(outNorm, v3, rdx * 0.72 + fx * 0.68, rdy * 0.72 + fy * 0.68, rdz * 0.72 + fz * 0.68)
      }
    }
  }

  // 5. Evaluate Sculpted 3D Fruits
  for (let fi = 0; fi < fruits.length; fi++) {
    const fr = fruits[fi]
    const pBase3 = fr.axisId * maxN * 3 + fr.nodeIdx * 3
    const ax = sc.axisNodePos[pBase3], ay = sc.axisNodePos[pBase3 + 1], az = sc.axisNodePos[pBase3 + 2]
    const parentAlive = sc.axisTotLen[fr.axisId] > 1e-4 ? 1 : 0

    const uGrow = clamp01((s - fr.sSet) / Math.max(1e-4, fr.sSizeFull - fr.sSet))
    const ripeT = quintic01(fr.sRipeStart, fr.sRipeEnd, s)
    const wiltT = evalWiltMg(fr.sWiltStart, fr.sWiltEnd)
    const wiltColor = quintic01(fr.sWiltStart, fr.sWiltEnd, s)

    const R = fr.radius * parentAlive * Math.cbrt(sc.fruitMass[fi])
    const width = sc.fruitWidth[fi] * parentAlive
    const height = sc.fruitHeight[fi] * parentAlive
    const lenBoost = (fr.species === 'chili' || fr.species === 'eggplant') && uGrow > 0 && uGrow < 1
      ? 1 + 0.16 * Math.sin(Math.PI * uGrow)
      : 1.0

    const bW0 = fr.species === 'sunflower' || fr.species === 'corn' ? 0.006 : 0.032
    const bW = bW0 + (0.952 - bW0) * wiltColor
    const bR = fr.species === 'corn' || fr.species === 'pumpkin'
      ? MathUtils.lerp(bW, 1, fr.maxRipeBoundary < 0.5 ? 0 : ripeT)
      : Math.max(bW + 0.022, Math.min(0.978, 0.056 + (fr.maxRipeBoundary - 0.056) * ripeT))

    const stx = sc.axisNodeTan[pBase3], sty = sc.axisNodeTan[pBase3 + 1], stz = sc.axisNodeTan[pBase3 + 2]
    const stride = fr.lonSegs + 1

    const emitFruitBand = (vBase: number, rings: number, u0: number, u1: number) => {
      for (let iv = 0; iv <= rings; iv++) {
        const p = iv / rings
        const v = u0 + p * (u1 - u0)
        const theta = v * Math.PI
        const sinT = Math.sin(theta), cosT = Math.cos(theta)

        for (let iu = 0; iu <= fr.lonSegs; iu++) {
          const phi = (iu / fr.lonSegs) * Math.PI * 2
          const cPhi = Math.cos(phi), sPhi = Math.sin(phi)
          const rx = cPhi * sinT
          const rz = sPhi * sinT
          let ry = cosT - 1
          let radX = width, radY = height, radZ = width
          let bendOffX = 0, bendOffZ = 0
          if (fr.species === 'tomato') {
            // Smooth plump round tomato (`ShuCai007` — subtle 3% organic roundness, zero striped ridges!)
            const lobe = 1 + (0.025 + 0.068 * wiltT) * Math.cos(5 * phi) * sinT
            radX *= 1.08 * lobe
            radZ *= 1.08 * lobe
            radY *= 0.90
            const dimple = Math.exp(-v * 7.8) * 0.14 * (1 - Math.exp(-v * 40))
            ry -= dimple
          } else if (fr.species === 'strawberry') {
            const taper = (1.16 - 0.56 * Math.pow(v, 1.12)) * (1 + 0.08 * Math.sin(v * Math.PI))
            radX *= 0.92 * taper
            radZ *= 0.92 * taper
            radY *= 1.06
          } else if (fr.species === 'chili') {
            // `ShuCai001` Blocky-Heart 4-Lobed Sweet Bell Pepper (square-shouldered top + plump 4-lobed indented bottom!)
            const lobe4 = 1 + 0.072 * Math.cos(4 * phi) * sinT
            const shoulderLift = Math.exp(-Math.pow((v - 0.16) / 0.18, 2)) * 0.28
            const bottomCheek = Math.exp(-Math.pow((v - 0.80) / 0.18, 2)) * 0.20
            const bellTaper = 1.14 - 0.36 * Math.pow(v, 0.92) + shoulderLift + bottomCheek
            radX *= 0.90 * bellTaper * lobe4
            radZ *= 0.90 * bellTaper * lobe4
            radY *= 0.98 * lenBoost
            const topDimple = Math.exp(-v * 8.0) * 0.16 * (1 - Math.exp(-v * 40))
            const botDimple = Math.exp(-(1 - v) * 9.0) * 0.12 * (1 - Math.exp(-(1 - v) * 40))
            ry = ry - topDimple + botDimple
            bendOffX = Math.pow(v, 1.8) * R * 0.12 * fr.outDirX
            bendOffZ = Math.pow(v, 1.8) * R * 0.12 * fr.outDirZ
          } else if (fr.species === 'carrot') {
            // `ShuCai003` Iconic Tall Plump Conical Emerged Carrot (`height : width ~ 1.45 : 1`, plump upper shoulder tapering conically to soil)!
            const shoulderTaper = 1.40 - 1.02 * v
            const cRad = width * 0.79 * shoulderTaper * (1 - 0.05 * wiltT * Math.sin(phi * 5 + v * 6))
            const yRise = 2.42 * height * (1 - Math.pow(v, 1.54))
            const vi3 = (vBase + iv * stride + iu) * 3
            outPos[vi3] = ax + rx * cRad
            outPos[vi3 + 1] = Math.max(floorY, ay + yRise)
            outPos[vi3 + 2] = az + rz * cRad
            const radial = 2.42 * 1.54 * Math.pow(v, 0.54)
            writeUnitNorm(outNorm, vi3, cPhi * radial, 0.79 * (cosT * Math.PI * shoulderTaper - 1.02 * sinT), sPhi * radial)
            continue
          } else if (fr.species === 'cabbage') {
            // `ShuCai002` Plump Ovoid-Spherical Chartreuse-Jade Wrapped Cabbage Heart (`height : width ~ 1.12 : 1`)!
            const lobe3 = 1 + 0.048 * Math.cos(3 * phi + v * 2.2) * sinT
            const cabRad = width * 0.94 * lobe3 * (1 - 0.10 * wiltT * Math.sin(phi * 5 + v * 4))
            const yHead = (0.5 * (cosT + 1) * 1.98 - 0.10) * height
            const vi3 = (vBase + iv * stride + iu) * 3
            outPos[vi3] = ax + rx * cabRad
            outPos[vi3 + 1] = Math.max(floorY, ay + yHead)
            outPos[vi3 + 2] = az + rz * cabRad
            writeUnitNorm(outNorm, vi3, rx * 1.02, cosT * 0.98, rz * 1.02)
            continue
          } else if (fr.species === 'pumpkin') {
            // Oblate squash with a recessed stem basin. Differentiate the
            // longitude and latitude profiles for smooth normals in the ribs.
            const valley = (1 - Math.cos(8 * phi)) * 0.5
            const groove = (0.12 + 0.025 * wiltT) * valley ** 2
            const shoulder = 1.08 * (1 + 0.16 * cosT ** 2)
            const profile = shoulder * sinT * (1 - groove * sinT)
            const basin = Math.exp(-6 * (1 - cosT))
            const y = 0.80 * (1 + cosT) - 0.22 * basin
            const vi3 = (vBase + iv * stride + iu) * 3
            outPos[vi3] = ax + cPhi * width * profile
            outPos[vi3 + 1] = Math.max(floorY, ay + height * (y - GOURD_SOCKET_Y))
            outPos[vi3 + 2] = az + sPhi * width * profile
            const radial = sinT * (0.8 - 1.32 * basin)
            const tangent = radial * (0.12 + 0.025 * wiltT) * 8 * valley * Math.sin(8 * phi) * sinT / (1 - groove * sinT)
            const up = cosT * (shoulder * (1 - 2 * groove * sinT) - 0.3456 * sinT ** 2 * (1 - groove * sinT))
            writeUnitNorm(outNorm, vi3, radial * cPhi - tangent * sPhi, up, radial * sPhi + tangent * cPhi)
            continue
          } else if (fr.species === 'eggplant') {
            // `ShuCai004` Glossy Curved Pyriform / Crescent Royal-Purple Eggplant!
            const pearProfile = 0.52 + 0.58 * Math.pow(Math.sin(Math.min(1, v * 0.86 + 0.12) * Math.PI * 0.80), 0.76)
            radX *= 0.78 * pearProfile
            radZ *= 0.78 * pearProfile
            radY *= 1.24 * lenBoost
            bendOffX = Math.pow(v, 1.72) * R * 0.45 * fr.outDirX
            bendOffZ = Math.pow(v, 1.72) * R * 0.45 * fr.outDirZ
          } else if (fr.species === 'corn') {
            const sn = Math.sin(sc.earTilt[fi]), cs = Math.cos(sc.earTilt[fi])
            const ox = fr.outDirX, oz = fr.outDirZ
            const dx = cs * ox * cPhi + oz * sPhi, dy = -sn * cPhi, dz = cs * oz * cPhi - ox * sPhi
            const cRad = width * cobProfile(v)
            const along = height * 3.08 * v
            const vi3 = (vBase + iv * stride + iu) * 3
            outPos[vi3] = ax + dx * cRad + ox * sn * along
            outPos[vi3 + 1] = ay + dy * cRad + cs * along
            outPos[vi3 + 2] = az + dz * cRad + oz * sn * along
            const z = 2 * v - 1
            const side = Math.sqrt(Math.max(0, 1 - z ** 4)) * 3.08
            const end = 0.14 * (1 - z ** 4) + (0.62 - 0.14 * v) * 4 * z ** 3
            writeUnitNorm(outNorm, vi3, dx * side + sn * ox * end, dy * side + cs * end, dz * side + sn * oz * end)
            continue
          } else if (fr.species === 'sunflower') {
            let sunX = fr.outDirX, sunY = 0.50, sunZ = fr.outDirZ
            const nodAng = Math.acos(MathUtils.clamp(sty, -1, 1))
            if (nodAng > 1e-4) {
              const pAx = axes[fr.axisId]
              const kx = pAx.bendDirZ, kz = -pAx.bendDirX
              const sgn = (stx * pAx.bendDirX + stz * pAx.bendDirZ) >= 0 ? 1 : -1
              const cs = Math.cos(sgn * nodAng), sn = Math.sin(sgn * nodAng)
              const kDot = kx * sunX + kz * sunZ
              const nfx = sunX * cs - kz * sunY * sn + kx * kDot * (1 - cs)
              const nfy = sunY * cs + (kz * sunX - kx * sunZ) * sn
              const nfz = sunZ * cs + kx * sunY * sn + kz * kDot * (1 - cs)
              sunX = nfx; sunY = nfy; sunZ = nfz
            }
            const sl = Math.hypot(sunX, sunY, sunZ) || 1
            sunX /= sl; sunY /= sl; sunZ /= sl
            let s1x = -sunZ, s1z = sunX
            const s1l = Math.hypot(s1x, s1z) || 1
            s1x /= s1l; s1z /= s1l
            const s2x = sunY * s1z, s2y = sunZ * s1x - sunX * s1z, s2z = -sunY * s1x

            const thDisc = v * Math.PI * 0.72
            const sAng = -phi
            const ca = Math.cos(sAng), sa = Math.sin(sAng)
            const rimR = width * 1.06 * Math.sin(thDisc)
            const bulge = height * (0.10 + 0.20 * Math.cos(thDisc))
            const vi3 = (vBase + iv * stride + iu) * 3
            const rdx = s1x * ca + s2x * sa
            const rdy = s2y * sa
            const rdz = s1z * ca + s2z * sa
            outPos[vi3] = ax + rdx * rimR + sunX * bulge
            outPos[vi3 + 1] = Math.max(floorY, ay + rdy * rimR + sunY * bulge)
            outPos[vi3 + 2] = az + rdz * rimR + sunZ * bulge
            const dS = Math.sin(thDisc) * 0.42, dC = Math.cos(thDisc)
            writeUnitNorm(outNorm, vi3, rdx * dS + sunX * dC, rdy * dS + sunY * dC, rdz * dS + sunZ * dC)
            continue
          }

          if (wiltT > 1e-4) {
            const wrinkle = 1 - 0.12 * wiltT * Math.sin(phi * 6 + v * 5)
            radX *= wrinkle
            radZ *= wrinkle
          }

          const vi3 = (vBase + iv * stride + iu) * 3
          outPos[vi3] = ax + rx * radX + bendOffX
          outPos[vi3 + 1] = Math.max(floorY, ay + ry * radY)
          outPos[vi3 + 2] = az + rz * radZ + bendOffZ

          const invRx = 1 / Math.max(1e-5, radX)
          const invRy = 1 / Math.max(1e-5, radY)
          const invRz = 1 / Math.max(1e-5, radZ)
          writeUnitNorm(
            outNorm,
            vi3,
            rx * invRx,
            cosT * invRy,
            rz * invRz,
          )
        }
      }
    }

    const wBase = fr.vertStart
    const rBase = wBase + (fr.witherSegs + 1) * stride
    const uBase = rBase + (fr.ripeSegs + 1) * stride
    emitFruitBand(wBase, fr.witherSegs, 0, bW)
    emitFruitBand(rBase, fr.ripeSegs, bW, bR)
    emitFruitBand(uBase, fr.unripeSegs, bR, 1.0)
    if (fr.silkStart !== undefined) {
      writeCornSilk(fr.silkStart, fr, sc.earTilt[fi], width, height, ax, ay, az, outPos, outNorm)
    }
  }

  // 6. Whole-Plant MG Stage-Transition Anticipation Crouch & Spring Bounce Pulse
  const stagePulse = evalMgStagePulse(s, ov)
  if (Math.abs(stagePulse) > 1e-5) {
    const sy = 1 + stagePulse
    const sxz = 1 / Math.sqrt(Math.max(0.75, sy))
    const ry0 = rig.rootY
    const totalFloats = outPos.length
    for (let i = 0; i < totalFloats; i += 3) {
      outPos[i] *= sxz
      outPos[i + 1] = Math.max(floorY, ry0 + (outPos[i + 1] - ry0) * sy)
      outPos[i + 2] *= sxz
    }
  }
}

export function evaluateCropPartAtStage(
  rig: CropRigData,
  part: CropGeometryPartBinding,
  stageS: number,
  overshoot: number,
  outPos: Float32Array,
  outNorm?: Float32Array,
): void {
  const s = MathUtils.clamp(stageS, 0, 5)
  const ov = MathUtils.clamp(overshoot, 0, 0.75)
  const wantNorm = Boolean(outNorm)
  let cache = rig.evalCache
  if (!cache || cache.pos.length !== rig.basePos.length) {
    cache = {
      stageS: -999,
      overshoot: -999,
      withNormals: false,
      pos: new Float32Array(rig.basePos.length),
      norm: new Float32Array(rig.baseNorm.length),
    }
    rig.evalCache = cache
  }
  if (
    Math.abs(cache.stageS - s) > 1e-6
    || Math.abs(cache.overshoot - ov) > 1e-6
    || (wantNorm && !cache.withNormals)
  ) {
    evaluateCropRigAtStage(rig, s, ov, cache.pos, wantNorm ? cache.norm : undefined)
    cache.stageS = s
    cache.overshoot = ov
    cache.withNormals = wantNorm
  }
  const map = part.masterVerts
  const ox = part.localOrigin[0], oy = part.localOrigin[1], oz = part.localOrigin[2]
  const srcP = cache.pos
  const srcN = cache.norm
  const n = map.length
  for (let i = 0; i < n; i++) {
    const m3 = map[i] * 3
    const o3 = i * 3
    outPos[o3] = srcP[m3] - ox
    outPos[o3 + 1] = srcP[m3 + 1] - oy
    outPos[o3 + 2] = srcP[m3 + 2] - oz
    if (outNorm) {
      outNorm[o3] = srcN[m3]
      outNorm[o3 + 1] = srcN[m3 + 1]
      outNorm[o3 + 2] = srcN[m3 + 2]
    }
  }
}

/**
 * Extracts a standalone, origin-centered & ground-aligned (`minY = 0`, `centerXZ = (0, 0)`) Stage-4
 * ripe harvested fruit static scene (`Picked_Fruit_01`) directly from any crop `Object3D` — ready for
 * player hand sockets, physics pickup drops, basket stacking, or inventory UI icons in UE5 / Unity / Godot / Blender.
 */
export function extractPickedCropFruitScene(
  root: Object3D,
  pickedFruitIndex?: number,
): { scene: Group; info: CropHarvestFruitInfo; geometry: BufferGeometry } | undefined {
  const candidates: { mesh: Mesh; rig: CropRigData; part: CropGeometryPartBinding; info: CropHarvestFruitInfo }[] = []
  root.traverse(obj => {
    if (!(obj instanceof Mesh)) return
    const rig = obj.geometry?.userData?.cropRigData as CropRigData | undefined
    const part = obj.geometry?.userData?.cropPartBinding as CropGeometryPartBinding | undefined
    const info = obj.geometry?.userData?.cropFruitInfo as CropHarvestFruitInfo | undefined
    if (rig && part && info && part.fruitIndex >= 0) {
      candidates.push({ mesh: obj, rig, part, info })
    }
  })
  if (candidates.length === 0) return undefined
  candidates.sort((a, b) => a.info.index - b.info.index)

  let chosen = candidates[0]
  if (typeof pickedFruitIndex === 'number' && Number.isFinite(pickedFruitIndex)) {
    const idx = Math.max(0, Math.min(candidates.length - 1, Math.round(pickedFruitIndex)))
    chosen = candidates.find(c => c.info.index === idx) ?? candidates[idx]
  } else {
    chosen = candidates.find(c => c.info.ripeAtStage4) ?? candidates[0]
  }

  const { mesh, rig, part, info } = chosen
  const map = part.masterVerts
  const nV = map.length
  if (nV === 0) return undefined

  let minX = Infinity, minY = Infinity, minZ = Infinity
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity
  for (let i = 0; i < nV; i++) {
    const m3 = map[i] * 3
    const x = rig.basePos[m3], y = rig.basePos[m3 + 1], z = rig.basePos[m3 + 2]
    if (x < minX) minX = x; if (x > maxX) maxX = x
    if (y < minY) minY = y; if (y > maxY) maxY = y
    if (z < minZ) minZ = z; if (z > maxZ) maxZ = z
  }
  const cx = (minX + maxX) * 0.5
  const cz = (minZ + maxZ) * 0.5
  const baseY = Number.isFinite(minY) ? minY : 0

  const pos = new Float32Array(nV * 3)
  const norm = new Float32Array(nV * 3)
  for (let i = 0; i < nV; i++) {
    const m3 = map[i] * 3
    const o3 = i * 3
    pos[o3] = rig.basePos[m3] - cx
    pos[o3 + 1] = rig.basePos[m3 + 1] - baseY
    pos[o3 + 2] = rig.basePos[m3 + 2] - cz
    norm[o3] = rig.baseNorm[m3]
    norm[o3 + 1] = rig.baseNorm[m3 + 1]
    norm[o3 + 2] = rig.baseNorm[m3 + 2]
  }

  const geo = new BufferGeometry()
  geo.name = `Picked_${rig.spec.species}_${info.id}`
  geo.setAttribute('position', new BufferAttribute(pos, 3))
  geo.setAttribute('normal', new BufferAttribute(norm, 3))
  const uvAttr = mesh.geometry.getAttribute('uv') as BufferAttribute | undefined
  if (uvAttr) geo.setAttribute('uv', uvAttr.clone())
  const colAttr = mesh.geometry.getAttribute('color') as BufferAttribute | undefined
  if (colAttr) geo.setAttribute('color', colAttr.clone())
  if (mesh.geometry.index) geo.setIndex(mesh.geometry.index.clone())
  geo.computeBoundingBox()
  geo.computeBoundingSphere()

  const pickedMesh = new Mesh(geo, mesh.material)
  pickedMesh.name = `Picked_${info.id}`
  pickedMesh.castShadow = true
  pickedMesh.receiveShadow = true

  const scene = new Group()
  scene.name = `Picked_${rig.spec.species}_${info.id}`
  scene.add(pickedMesh)
  return { scene, info, geometry: geo }
}

export function evalCropTelemetryScalars(s: number): { stage: number; ripeness: number; wither: number } {
  const clamped = MathUtils.clamp(s, 0, 5)
  return {
    stage: clamped,
    ripeness: quintic01(3.38, 4.04, clamped),
    wither: quintic01(4.08, 4.92, clamped),
  }
}
