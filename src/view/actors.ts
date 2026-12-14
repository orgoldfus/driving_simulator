import * as T from 'three'
import { streetGlass } from './surfaces'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import type { PedestrianState, TurnSignal } from '../sim/types'
import { batch, box, crown, cylinder, flat, material, place, texture } from './geometry'

const rounded = new RoundedBoxGeometry(1, 1, 1, 2, .11)
const rubber = material('#22272a')
const wheel = material('#41484c', .51)
const alloy = material('#9ba6ab', .39)
const hub = material('#566068', .43)
const seal = material('#222c32', .55)
const rearGlass = material('#44535b', .24)
const tires = new T.CylinderGeometry(1, 1, 1, 24)
const arch = new T.TorusGeometry(1,.085,6,20,Math.PI)
const wheelRim = new T.RingGeometry(.87, 1, 24)
const glass = material('#38464f', .21)
const glassLight = material('#55646f', .38)
for (const surface of [glass, glassLight, rearGlass]) streetGlass(surface)
const daytimeLamp = new T.MeshBasicMaterial({ color: '#e1e6e6' })
const headlamp = new T.MeshBasicMaterial({ color: '#fff5d9' })
const unlitLamp = material('#a3adb1', .26)
const flash = new T.MeshBasicMaterial({ color: '#ffac19', toneMapped: false })
const amber = material('#ea983b', .22)
const chrome = material('#cbced1', .23)
const tail = material('#8c2921')
const runningTail = new T.MeshBasicMaterial({ color: '#bd312b' })
const litTail = new T.MeshBasicMaterial({ color: '#ff503b' })
function licensePlate(id: string) {
  let serial = 23174564
  for (const letter of id) serial = (Math.imul(serial, 31) + letter.charCodeAt(0)) >>> 0
  const digits = String(10000000 + serial % 90000000)
  const map = texture(256, 64, ctx => {
    ctx.fillStyle = '#efbd35'
    ctx.fillRect(0, 0, 256, 64)
    ctx.fillStyle = '#194c91'
    ctx.fillRect(0, 0, 26, 64)
    ctx.fillStyle = '#ffffff'
    ctx.font = 'bold 17px Arial'
    ctx.fillText('IL', 5, 51)
    ctx.fillStyle = '#252728'
    ctx.font = 'bold 47px monospace'
    ctx.fillText(digits.slice(0, 3) + '-' + digits.slice(3, 5) + '-' + digits.slice(5), 31, 49, 219)
  })
  return new T.MeshStandardMaterial({ map })
}
const under = new T.MeshBasicMaterial({ color: '#33343a', transparent: true, opacity: .42, depthWrite: false })
let beamTexture: T.Texture | undefined

function roadBeam() {
  beamTexture ??= texture(64, 128, ctx => {
    ctx.scale(1, 2)
    const gradient = ctx.createRadialGradient(32, 34, 0, 32, 34, 29)
    gradient.addColorStop(0, '#fff0cfc2')
    gradient.addColorStop(.44, '#ffebbf61')
    gradient.addColorStop(1, '#ffe4a800')
    ctx.fillStyle = gradient
    ctx.fillRect(0, 0, 64, 64)
  })
  return new T.MeshBasicMaterial({ map: beamTexture, color: '#fff2de', transparent: true, opacity: 0, depthWrite: false,
    blending: T.AdditiveBlending, toneMapped: false })
}
const faces = ['#bc8d68', '#936449', '#ce9b7a', '#a77955'].map(color => material(color))
const hairstyles = ['#322a26', '#403631', '#705645', '#9d8e78'].map(color => material(color))
const pants = ['#364957', '#4e514b', '#575b6b', '#65564d'].map(color => material(color))
const shoe = material('#ddd7c5')
const tote = material('#b6a484')
const backpack = material('#4c4b49')
const zipper = material('#a49b87')
const canvasBag = material('#c4ac79')
const scarf = material('#8a614f')
let footShadow: T.MeshBasicMaterial | undefined

function walkerShadow() {
  footShadow ??= new T.MeshBasicMaterial({
    map: texture(32, 32, ctx => {
      const fade = ctx.createRadialGradient(16, 16, 0, 16, 16, 16)
      fade.addColorStop(0, '#1c252b70')
      fade.addColorStop(.52, '#1c252b37')
      fade.addColorStop(1, '#1c252b00')
      ctx.fillStyle = fade
      ctx.fillRect(0, 0, 32, 32)
    }),
    transparent: true, depthWrite: false,
  })
  return footShadow
}

// Cross-sections follow the hood, hatch and shoulder lines of a compact car.
function loft(sections: readonly (readonly [depth: number, halfWidth: number, lower: number, upper: number])[]) {
  const geometry = new T.BufferGeometry()
  const positions: number[] = []
  const indices: number[] = []
  const uv: number[] = []
  const ring = 8
  for (const [depth, width, bottom, top] of sections) {
    const shoulder = bottom + (top - bottom) * .61
    const corner = (top - bottom) * .15
    const points = [
      [-width * .86, bottom], [width * .86, bottom], [width, bottom + corner],
      [width, shoulder], [width * .86, top], [-width * .86, top],
      [-width, shoulder], [-width, bottom + corner],
    ]
    for (const [x, y] of points) { positions.push(x, y, depth); uv.push(x, y) }
  }
  for (let section = 1; section < sections.length; section++) {
    for (let side = 0; side < ring; side++) {
      const a = (section - 1) * ring + side
      const b = (section - 1) * ring + (side + 1) % ring
      indices.push(a, b, a + ring, b, b + ring, a + ring)
    }
  }
  const end = (sections.length - 1) * ring
  for (let i = 1; i < ring - 1; i++) indices.push(0, i + 1, i, end, end + i, end + i + 1)
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}

const bodyProfile = [
  [-2.07, .72, .39, .78], [-1.91, .83, .32, .90], [-1.22, .88, .31, .97],
  [-.60, .90, .32, 1.022], [.88, .88, .33, .99], [1.66, .87, .35, .96],
  [1.98, .80, .37, .86], [2.065, .72, .42, .76],
] as const
const bodyShape = loft(bodyProfile)
const canopyProfile = [
  [-1.12, .75, .93, .957], [-.60, .73, .94, 1.36], [-.43, .71, .95, 1.45],
  [.65, .68, .96, 1.425], [1.05, .70, .92, 1.32], [1.64, .73, .90, .97],
] as const
const canopyShape = loft(canopyProfile)
export const distantBody = bodyShape
export const distantGlass = canopyShape

type Profile = readonly (readonly [number, number, number, number])[]
type PanelSlice = readonly [z: number, bottom: number, top: number]

function crossSection(profile: Profile, z: number) {
  const i = Math.max(1, profile.findIndex(slice => slice[0] >= z))
  const [from, to] = [profile[i - 1], profile[i]]
  const t = (z - from[0]) / (to[0] - from[0])
  return {
    width: T.MathUtils.lerp(from[1], to[1], t),
    lower: T.MathUtils.lerp(from[2], to[2], t),
    upper: T.MathUtils.lerp(from[3], to[3], t),
  }
}

function sideAt(profile: Profile, z: number, y: number) {
  const { width, lower, upper } = crossSection(profile, z)
  const height = T.MathUtils.clamp((y - lower) / (upper - lower), 0, 1)
  const bevel = height > .61 ? (height - .61) / .39 : Math.max(0, 1 - height / .15)
  return width * (1 - .14 * bevel)
}

function sidePanel(profile: Profile, slices: readonly PanelSlice[], side: number, inset: number) {
  const positions: number[] = []
  const uv: number[] = []
  const indices: number[] = []
  for (const [z, bottom, top] of slices) {
    const { lower, upper } = crossSection(profile, z)
    const shoulder = T.MathUtils.clamp(T.MathUtils.lerp(lower, upper, .61), bottom, top)
    for (const y of [bottom, shoulder, top]) {
      positions.push(side * (sideAt(profile, z, y) + inset), y, z)
      uv.push(z, y)
    }
  }
  for (let i = 3; i < positions.length / 3; i += 3) {
    for (let span = 0; span < 2; span++) {
      const a = i - 3 + span
      const b = i + span
      if (side > 0) indices.push(a, a + 1, b, b, a + 1, b + 1)
      else indices.push(a, b, a + 1, b, b + 1, a + 1)
    }
  }
  const panel = new T.BufferGeometry()
  panel.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  panel.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  panel.setIndex(indices)
  panel.computeVertexNormals()
  return panel
}

function windscreen(slices: readonly (readonly [number, number, number])[]) {
  const geometry = new T.BufferGeometry()
  const positions: number[] = []
  const uv: number[] = []
  const indices: number[] = []
  for (const [z, y, width] of slices) {
    positions.push(-width, y, z, width, y, z)
    uv.push(0, z, 1, z)
  }
  for (let row = 2; row < positions.length / 3; row += 2) {
    indices.push(row - 2, row, row - 1, row - 1, row, row + 1)
  }
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}

const windscreenSeal = windscreen([[-1.096, .985, .57], [-.60, 1.369, .612], [-.46, 1.443, .593]])
const windscreenPane = windscreen([[-1.055, 1.019, .539], [-.60, 1.375, .580], [-.485, 1.437, .565]])
const hatchSeal = windscreen([[.72, 1.414, .561], [1.05, 1.330, .571], [1.586, 1.011, .530]])
const hatchPane = windscreen([[.758, 1.409, .532], [1.05, 1.336, .541], [1.548, 1.039, .496]])

const frontSeal: PanelSlice[] = [[-.94, 1.021, 1.062], [-.61, 1.032, 1.322], [-.43, 1.035, 1.409], [.18, 1.039, 1.399]]
const frontPane: PanelSlice[] = [[-.89, 1.041, 1.083], [-.61, 1.054, 1.294], [-.43, 1.056, 1.384], [.137, 1.061, 1.373]]
const rearSeal: PanelSlice[] = [[.23, 1.039, 1.399], [.65, 1.034, 1.391], [1.045, 1.030, 1.296], [1.275, 1.028, 1.139]]
const rearPane: PanelSlice[] = [[.277, 1.060, 1.374], [.65, 1.056, 1.366], [1.045, 1.053, 1.271], [1.215, 1.050, 1.158]]
const doorFloor: PanelSlice[] = [[-.86, .474, .488], [-.60, .461, .475], [.22, .451, .465], [.87, .467, .481]]
const sides = [-1, 1].map(side => ({
  side,
  frontSeal: sidePanel(canopyProfile, frontSeal, side, .016),
  frontPane: sidePanel(canopyProfile, frontPane, side, .024),
  rearSeal: sidePanel(canopyProfile, rearSeal, side, .016),
  rearPane: sidePanel(canopyProfile, rearPane, side, .024),
  sill: sidePanel(bodyProfile, doorFloor, side, .008),
  seams: [-.86, .22, .88].flatMap(depth => [[.474, .721], [.721, .860], [.860, .981]].map(([bottom, top]) =>
    sidePanel(bodyProfile, [[depth - .008, bottom, top], [depth + .008, bottom, top]], side, .009))),
}))

function fixedPanel(group: T.Group, panel: T.BufferGeometry, surface: T.Material) {
  place(group, panel, surface, 0, 0, 0, 1, 1, 1)
}

function bodyStyle(id: string) {
  if (/van/.test(id)) return 'van'
  if (/following|crossover|market-north|parking-front|circulator-b/.test(id)) return 'crossover'
  if (/saloon|priority|estate|ev/.test(id)) return 'saloon'
  return 'hatch'
}

export function createVehicle(color: string, id = '', parked = false) {
  const model = new T.Group()
  const staticBody = new T.Group()
  const style = bodyStyle(id)
  const wheels: T.Group[] = []
  const knuckles: T.Group[] = []
  const indicators: { side:number; mesh:T.Mesh<T.BufferGeometry,T.Material> }[] = []
  const lamps: T.Mesh<T.BufferGeometry, T.Material>[] = []
  const beam = parked ? undefined : roadBeam()
  const wheelRadius = style === 'crossover' ? .384 : .349
  const enamel = material(color, .24)
  enamel.name = 'enamel'
  enamel.metalness = .24
  enamel.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', `
      vec3 ray = inverseTransformDirection(reflect(-normalize(vViewPosition), normal), viewMatrix);
      float sky = smoothstep(.04,.3,ray.y);
      float edge = pow(1. - abs(dot(normal, normalize(vViewPosition))), 3.);
      float highlight = 1. - smoothstep(.0,.025,abs(ray.y-.15));
      outgoingLight += hemisphereLights[0].skyColor * (.025 + edge*.22) * (sky + highlight*.55);
      #include <opaque_fragment>`)
  }
  if (id.includes('taxi')) {
    place(staticBody, rounded, rubber, 0, 1.479, -.1, .51, .045, .205)
    place(staticBody, rounded, amber, 0, 1.567, -.1, .44, .14, .16)
    const taxi = texture(128,40,c=>{
      c.fillStyle='#ffc134'; c.fillRect(0,0,128,40)
      c.fillStyle='#1c2126'; c.font='bold 36px Arial'; c.textAlign='center'; c.fillText('TAXI',64,34)
    })
    const badge = new T.MeshStandardMaterial({map:taxi})
    for (const sign of [-1,1]) place(staticBody,flat,badge,0,1.57,-.1+sign*.082,.4,.125,1,sign<0?Math.PI:0)
  }
  // Lamp lenses, high brake strip, exhaust trim and rear reflectors.
  for (const sign of [-1,1]) {
    place(staticBody, rounded, chrome, sign*.59,.378,2.067,.22,.065,.052)
    place(staticBody, rounded, seal, sign*.59,.378,2.098,.18,.042,.022)
    place(staticBody, rounded, unlitLamp, sign*.618,.695,2.048,.25,.038,.063,sign*.16)
    place(staticBody, rounded, daytimeLamp, sign*.61,.813,-2.04,.366,.024,.101,-sign*.16)
  }

  // Recessed intake, bumper trim and badge sit just outside the lofted shell.
  place(staticBody, rounded, seal, 0,.698,-2.075,.78,.138,.042)
  place(staticBody, rounded, rubber, 0,.424,-2.067,1.2,.122,.063)
  for (const y of [.406,.444,.675,.717]) {
    place(staticBody, box, y > .6 ? alloy : wheel, 0,y,-2.102,y > .6 ? .72 : 1.08,.012,.013)
  }
  place(staticBody, rounded, rubber, 0,.437,2.049,1.43,.128,.085)
  place(staticBody, rounded, chrome, 0,.486,2.092,1.19,.018,.014)
  for (const side of [-1,1]) {
    place(staticBody, tires, chrome, 0,.704,side*2.105,.055,.018,.055,0,Math.PI/2)
    place(staticBody, tires, seal, 0,.704,side*2.115,.034,.012,.034,0,Math.PI/2)
    place(staticBody, rounded, alloy, side*.87,1.093,-.532,.205,.084,.018,side*-.15)
    place(staticBody, box, chrome, side*.812,.955,.067,.02,.025,1.64)
    place(staticBody, rounded, tail, side*.566,.47,2.096,.19,.032,.015)
    place(staticBody, rounded, amber, side*.774,.756,-2.019,.056,.071,.06,side*-.27)
    place(staticBody, rounded, rubber, side*.61,.465,-2.045,.185,.132,.08,side*-.24)
    place(staticBody, rounded, unlitLamp, side*.61,.468,-2.085,.121,.055,.033,side*-.24)
    if (style === 'crossover' || style === 'van') {
      for (const along of [-1.28,1.25]) {
        place(staticBody, arch, rubber, side*.871,.382,along,.445,.445,.45,side*Math.PI/2)
      }
    }
  }
  if (style !== 'saloon') {
    place(staticBody, rounded, enamel, 0,1.347,1.069,1.33,.062,.32,0,.12)
    place(staticBody, box, tail, 0,1.331,1.231,.55,.029,.023)
    place(staticBody, box, rubber, .13,1.023,1.535,.59,.022,.028,0,0,-.04)
  }
  const sideWindow = color === '#d5d1c2' ? glassLight : glass
  place(staticBody, bodyShape, enamel, 0, 0, 0, 1, 1, 1)
  place(staticBody, canopyShape, enamel, 0, 0, 0, 1, 1, 1)
  fixedPanel(staticBody, windscreenSeal, seal)
  fixedPanel(staticBody, windscreenPane, sideWindow)
  fixedPanel(staticBody, hatchSeal, seal)
  fixedPanel(staticBody, hatchPane, rearGlass)
  place(staticBody, rounded, enamel, 0, 1.414, .08, 1.24, .096, 1.30)
  for (const panels of sides) {
    const { side } = panels
    fixedPanel(staticBody, panels.frontSeal, seal)
    fixedPanel(staticBody, panels.frontPane, sideWindow)
    fixedPanel(staticBody, panels.rearSeal, seal)
    fixedPanel(staticBody, panels.rearPane, rearGlass)
    fixedPanel(staticBody, panels.sill, seal)
    place(staticBody, rounded, enamel, side * .704, 1.194, .206, .064, .43, .104, 0, -.028, side * -.145)
    place(staticBody, rounded, enamel, side * .663, 1.255, .994, .052, .233, .105, 0, -.37, side * -.17)
    place(staticBody, rounded, enamel, side * .693, 1.170, -.684, .062, .30, .10, 0, -.60, side * -.14)
    place(staticBody, rounded, enamel, side * .870, 1.095, -.63, .259, .115, .19)
    place(staticBody, rounded, rubber, side * .865, .421, 0, .045, .045, 1.84)
    for (const seam of panels.seams) fixedPanel(staticBody, seam, seal)
    for (const depth of [.028, .679]) {
      place(staticBody, rounded, seal, side * (sideAt(bodyProfile, depth, .9) + .01), .898, depth, .025, .040, .164)
      place(staticBody, rounded, enamel, side * (sideAt(bodyProfile, depth, .9) + .028), .899, depth, .028, .022, .134)
    }
    for (const along of [-1.28, 1.25]) {
      const rolling = new T.Group()
      place(rolling, tires, rubber, side * .826, 0, 0, wheelRadius, .23, wheelRadius, 0, 0, Math.PI / 2)
      place(rolling, tires, wheel, side * .949, 0, 0, .222, .025, .222, 0, 0, Math.PI / 2)
      place(rolling, wheelRim, alloy, side * .964, 0, 0, .224, .224, 1, side * Math.PI / 2)
      place(rolling, tires, alloy, side * .961, 0, 0, .083, .028, .083, 0, 0, Math.PI / 2)
      place(rolling, tires, hub, side * .976, 0, 0, .041, .006, .041, 0, 0, Math.PI / 2)
      const spokeCount = style === 'saloon' ? 6 : 5
      for (let spoke = 0; spoke < spokeCount; spoke++) {
        const angle = spoke * Math.PI * 2 / spokeCount + .15
        place(rolling, box, alloy, side * .965, Math.cos(angle) * .138, Math.sin(angle) * .138,
          .018, .147, style === 'van' ? .072 : .048, 0, angle)
      }
      batch(rolling)
      const knuckle = new T.Group()
      knuckle.position.set(side*.826, wheelRadius + .006, along)
      rolling.position.x = -side*.826
      knuckle.add(rolling)
      model.add(knuckle)
      if (along < 0) knuckles.push(knuckle)
      wheels.push(rolling)
    }
    const lamp = place(model, rounded, parked ? unlitLamp : daytimeLamp, side * .607,
      style === 'van' ? .81 : .747, -2.038, .40, style === 'saloon' ? .075 : .114, .106, side * -.16, 0, side * -.06)
    lamps.push(lamp)
    if (!parked) {
      const signal = new T.Group()
      for (const end of [-1,1]) {
        place(signal,box,amber,side*.737,end<0 ? .754 : .765,end*2.083,.106,.058,.038,side*end*.19)
      }
      place(signal,box,amber,side*.92,1.09,-.728,.102,.025,.022)
      batch(signal)
      model.add(signal)
      indicators.push({side,mesh:signal.children[0] as T.Mesh<T.BufferGeometry,T.Material>})
    }
    if (beam) place(model, flat, beam, side * .61, .037, -5.8, 2.1, 8.6, 1, 0, -Math.PI / 2)
  }
  place(staticBody, rounded, rubber, 0, .566, -2.056, .59, .166, .059)
  const plate = licensePlate(id)
  plate.name = 'plate'
  place(staticBody, box, plate, 0, .56, -2.099, .48, .12, .027)
  place(staticBody, box, plate, 0, .61, 2.074, .48, .12, .027)
  const taillights = [-1, 1].map(side => place(model, rounded, tail, side * .594,
    style === 'van' ? .96 : .787, 2.017, style === 'van' ? .19 : .396,
    style === 'van' ? .28 : .105, .10, side * .20))
  if (!parked) taillights.push(place(model,box,tail,0,style==='van'?1.63:style==='crossover'?1.455:1.308,1.245,.48,.032,.052))
  if (style === 'saloon' && id.includes('ev')) {
    taillights.push(place(model, rounded, tail, 0, .782, 2.068, 1.36, .031, .025))
  }
  if (style === 'crossover') {
    for (const side of [-1, 1]) place(staticBody, rounded, seal, side * .49, 1.48, .04, .057, .088, 1.34)
  }
  if (style === 'van') {
    place(staticBody, rounded, enamel, 0, 1.18, .82, 1.43, .59, 1.58)
    place(staticBody, rounded, seal, 0, 1.13, 1.613, .025, .53, .023)
  }
  place(staticBody, rounded, under, 0, .034, 0, 1.94, .008, 4.13)
  place(staticBody, rounded, under, 0, .042, 0, 1.63, .008, 3.85)
  batch(staticBody)
  if (style !== 'hatch') {
    for (const child of staticBody.children) {
      if (!(child instanceof T.Mesh) || child.material === under) continue
      const vertices = child.geometry.getAttribute('position')
      for (let i = 0; i < vertices.count; i++) {
        const y = vertices.getY(i)
        const z = vertices.getZ(i)
        const upper = Math.max(0, y - .9)
        const midBody = Math.max(0, 1 - Math.abs(z) / 2)
        if (style === 'van') vertices.setY(i, y + upper * .48)
        if (style === 'crossover') vertices.setY(i, y + upper * .29 + midBody * .035)
        if (style === 'saloon') {
          vertices.setY(i, y - upper * .13)
          vertices.setZ(i, z + upper * .26)
        }
      }
      child.geometry.computeBoundingSphere()
    }
  }
  model.add(staticBody)
  if (parked) batch(model)
  return {
    model,
    repaint(nextColor: string) { enamel.color.set(nextColor) },
    update(braking: boolean, distance: number, wet: boolean, lowLight = 0,
      wheelAngle = 0, indicator?: TurnSignal, seconds = 0) {
      if (parked) return
      for (const axle of knuckles) axle.rotation.y = -wheelAngle
      const blink = seconds % .79 < .395
      for (const {side,mesh} of indicators) {
        mesh.material = blink && indicator === (side > 0 ? 'right' : 'left') ? flash : amber
      }
      const lightsOn = wet || lowLight > .16
      for (const lamp of lamps) lamp.material = lightsOn ? headlamp : daytimeLamp
      for (const light of taillights) light.material = braking ? litTail : lightsOn ? runningTail : tail
      for (const rolling of wheels) rolling.rotation.x = -distance / wheelRadius
      if (beam) beam.opacity = Math.max(wet ? .17 : 0, Math.min(.39, lowLight * .43))
    },
  }
}

const oval = new T.SphereGeometry(1, 16, 12)
const limb = new T.CylinderGeometry(.96,.75,1,12)
const jacket = new T.LatheGeometry([
  new T.Vector2(0,-.29), new T.Vector2(.192,-.28), new T.Vector2(.172,-.12),
  new T.Vector2(.204,.135), new T.Vector2(.20,.20), new T.Vector2(.14,.255),
  new T.Vector2(.078,.276), new T.Vector2(0,.276),
], 16)
const lips = material('#784534')
const eyewear = material('#403737', .39)

export function createWalker(color: string, id = '') {
  const model = new T.Group()
  const torso = new T.Group()
  const seed = [...id].reduce((n,c) => (Math.imul(n,31) + c.charCodeAt(0)) >>> 0, parseInt(color.slice(1),16))
  const variation = seed % faces.length
  const face = faces[variation]
  const hair = hairstyles[(seed >>> 4) % hairstyles.length]
  const trousers = pants[(seed >>> 8) % pants.length]
  const coat = material(color)
  const height = [.98, .92, 1.015, 1.065][variation]
  const shoulder = [1, .91, .95, 1.11][variation]
  model.scale.set(shoulder, height, 1)
  place(model, flat, walkerShadow(), 0, .137, .03, .8, .96, 1, 0, -Math.PI / 2)
  const body = new T.Group()
  model.add(body)
  place(torso, jacket, coat, 0, 1.25, 0, 1, 1, .69)
  place(torso, oval, trousers, 0,.953,0,.184,.11,.12)
  place(torso, cylinder, coat, 0,1.505,0,.099,.058,.095)
  place(torso, cylinder, face, 0, 1.532, 0, .078, .19, .078)
  if (variation === 1) place(torso, rounded, coat, 0, .94, .011, .374, .371, .272)
  if (variation === 3) {
    place(torso, rounded, scarf, 0, 1.477, -.008, .225, .114, .229)
    place(torso, rounded, scarf, .06, 1.32, -.138, .077, .26, .043, 0, 0, .19)
  }
  const head = new T.Group()
  place(head, oval, face, 0,.15,-.006,.107,.143,.114)
  for (const side of [-1,1]) {
    place(head, oval, face, side*.105,.133,.001,.019,.035,.017)
    place(head, oval, eyewear, side*.042,.151,-.112,.012,.008,.006)
    place(head, oval, hair, side*.044,.175,-.107,.025,.005,.007,0,0,-side*.1)
    if (seed%5 === 0) {
      place(head, oval, seal, side*.047,.151,-.116,.043,.027,.009)
      place(head, box, seal, side*.093,.16,-.052,.009,.009,.13,side*-.22)
    }
  }
  place(head, oval, lips, 0,.089,-.109,.026,.004,.006)
  place(head, oval, hair, -.006, .228, .023, .115, .093, .117)
  place(head, oval, face, 0,.127,-.119,.015,.023,.018)
  place(torso, box, zipper, .007, 1.22, -.121, .018, .46, .012)
  if (variation === 1) {
    place(head, oval, coat, 0,.218,-.121,.127,.012,.101)
    place(head, rounded, coat, 0, .24, -.041, .269, .108, .28)
  } else if (variation === 2) {
    place(head, crown, hair, 0, .05, .105, .084, .164, .080)
  }
  batch(head)
  head.position.set(0, 1.53, 0)
  const legs: T.Group[] = []
  const arms: T.Group[] = []
  const shins: T.Group[] = []
  const elbows: T.Group[] = []
  for (const side of [-1, 1]) {
    const leg = new T.Group()
    leg.position.set(side * .101, .934, .008)
    body.add(leg)
    legs.push(leg)
    place(leg, limb, trousers, 0,-.198,0,.098,.46,.103)
    const shin = new T.Group()
    shin.position.set(0, -.394, 0)
    place(shin, limb, trousers, 0,-.185,.006,.078,.41,.079)
    place(shin, rounded, shoe, 0, -.405, -.059, .153, .111, .251)
    place(shin, rounded, rubber, 0,-.454,-.059,.155,.029,.253)
    leg.add(shin)
    shins.push(shin)
    const arm = new T.Group()
    arm.position.set(side * .227, 1.445, 0)
    body.add(arm)
    arms.push(arm)
    place(arm, oval, coat, 0,-.035,0,.074,.099,.085)
    place(arm, limb, coat, 0,-.155,.018,.078,.29,.079,0,-.12)
    const elbow = new T.Group()
    elbow.position.set(0,-.28,.032)
    place(elbow, limb, coat, 0,-.106,0,.065,.235,.066)
    place(elbow, oval, face, 0,-.255,0,.043,.077,.049)
    elbows.push(elbow)
    arm.add(elbow)
    if (variation === 1 && side === 1) {
      place(elbow, rounded, canvasBag, .062, -.435, .015, .162, .244, .241, 0, .10)
      for (const end of [-1, 1]) place(elbow, box, tote, .058, -.307, .015 + end * .046, .014, .098, .014)
    }
  }
  if (variation === 0 || variation === 2) {
    place(torso, rounded, tote, -.221, .994, .111, .14, .31, .29, 0, .17)
    place(torso, box, tote, -.206, 1.26, .088, .029, .40, .031, 0, -.18)
  } else if (variation === 3) {
    place(torso, rounded, backpack, 0, 1.24, .183, .29, .41, .19)
    for (const side of [-1, 1]) place(torso, box, backpack, side * .13, 1.27, -.111, .044, .36, .035)
  }
  if (seed%3 === 0) place(elbows[0],rounded,seal,0,-.284,-.051,.081,.015,.151,0,.22)
  batch(torso)
  torso.add(head)
  body.add(torso)
  return {
    model,
    update(travel: number, speed: number, state: PedestrianState, seconds: number) {
      const phase = travel * 4.8 + variation * Math.PI / 2
      const motion = Math.min(speed / 1.2, 1)
      const stride = Math.sin(phase) * motion * .42
      const idle = (1-motion)*Math.sin(seconds*1.36 + seed%37)
      const checkingPhone = state === 'clear' && !motion && seed%3 === 0
      const glance = checkingPhone ? T.MathUtils.smoothstep(Math.sin(seconds*.72 + seed%17),-.5,.2) : 0
      for (let i = 0; i < legs.length; i++) {
        const swing = i === 0 ? stride : -stride
        const lift = Math.max(0, Math.cos(phase + i * Math.PI)) * motion
        legs[i].rotation.x = swing + lift * .24
        shins[i].rotation.x = -lift * .56
        const carrying = i === 1 && variation === 1
        arms[i].rotation.x = -swing * (carrying ? .18 : .65) + idle*.04 + (i===0 ? glance*.36 : 0)
        elbows[i].rotation.x = carrying ? .09 : .25 + motion*.28 - swing*.37 + (i===0 ? glance*1.39 : 0)
      }
      head.rotation.y = state === 'waitingToCross' ? Math.sin(seconds * 2.2 + variation) * .64
        : state === 'crossing' ? Math.sin(seconds * 1.9 + variation) * .24
        : state === 'clear' ? Math.sin(seconds * .7 + variation) * .19 : -stride * .18
      head.rotation.x = -.38*glance + idle*.035
      body.position.y = .035 + Math.abs(stride) * .061
      torso.position.y = .95*(1-Math.cos(torso.rotation.z)) + idle*.004
      torso.position.x = .95*Math.sin(torso.rotation.z)
      torso.rotation.y = stride * .26
      body.position.x = Math.sin(phase) * motion * .021
      torso.rotation.z = stride * .041 + (.5 - motion) * Math.sin(seconds * 1.1 + variation) * .024
    },
  }
}
