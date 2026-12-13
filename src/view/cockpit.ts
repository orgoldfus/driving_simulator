import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import type { NavigationSnapshot, PlayerSnapshot, Transmission, WorldSnapshot } from '../sim/types'
import { cylinder, flat, material, place, randomStream, texture } from './geometry'

const trim = material('#313439')
const soft = material('#24282d')
const vinyl = material('#44484b', .83)
const black = material('#171b20')
const seam = material('#11171d')
const brushed = material('#797b7a', .48)
const leather = material('#292c2f', .82)
const satin = material('#53575b', .58)
const accent = new T.MeshBasicMaterial({ color: '#b85748' })
const rounded = new RoundedBoxGeometry(1, 1, 1, 4, .15)
const wheelRing = new T.TorusGeometry(.259, .041, 24, 104)
const up = new T.Vector3(0, 1, 0)
export const eyePoint = new T.Vector3(-.365, 1.28, .16)

function beam(group: T.Group, from: T.Vector3, to: T.Vector3, width: number, surface: T.Material) {
  const center = from.clone().add(to).multiplyScalar(.5)
  const axis = to.clone().sub(from)
  const mesh = place(group, rounded, surface, center.x, center.y, center.z, width, axis.length(), .072)
  mesh.quaternion.setFromUnitVectors(up, axis.normalize())
}

function vent(group: T.Group, x: number, y: number, z: number, width: number, height: number) {
  place(group, rounded, vinyl, x, y, z, width, height, .08)
  place(group, rounded, black, x, y, z + .037, width - .028, height - .023, .045)
  for (let i = -1; i <= 1; i++) place(group, rounded, trim, x, y + i * height / 5, z + .066, width - .047, .009, .021)
  place(group, rounded, brushed, x, y, z + .077, width * .29, .012, .015)
}

function scaleDial(ctx: CanvasRenderingContext2D, x: number, y: number, rad: number, value: number, max: number, labels: string[], unit: string) {
  ctx.beginPath(); ctx.arc(x, y, rad + 5, 0, Math.PI * 2); ctx.fillStyle = '#0d1116'; ctx.fill()
  ctx.strokeStyle = '#6c747b'; ctx.lineWidth = 2.4; ctx.stroke()
  ctx.font = '15px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
  const start = .77 * Math.PI
  const turn = 1.47 * Math.PI
  const intervals = (labels.length - 1) * 3
  for (let i = 0; i <= intervals; i++) {
    const angle = start + turn * i / intervals
    const major = i % 3 === 0
    const len = major ? 11 : 5
    const dx = Math.cos(angle)
    const dy = Math.sin(angle)
    ctx.lineWidth = major ? 1.6 : 1
    ctx.strokeStyle = i >= intervals - 3 ? '#bf5447' : '#bbc0c0'
    ctx.beginPath(); ctx.moveTo(x + dx * (rad - len), y + dy * (rad - len)); ctx.lineTo(x + dx * rad, y + dy * rad); ctx.stroke()
    if (major) { ctx.fillStyle = '#e3e8e7'; ctx.fillText(labels[i / 3], x + dx * (rad - 23), y + dy * (rad - 23)) }
  }
  ctx.font = '10px system-ui'; ctx.fillStyle = '#a9b3ba'; ctx.fillText(unit, x, y - 27)
  const angle = start + turn * Math.min(value / max, 1)
  ctx.strokeStyle = '#ff654d'; ctx.lineWidth = 3.5
  ctx.beginPath(); ctx.moveTo(x - Math.cos(angle) * 10, y - Math.sin(angle) * 10); ctx.lineTo(x + Math.cos(angle) * (rad - 13), y + Math.sin(angle) * (rad - 13)); ctx.stroke()
  ctx.beginPath(); ctx.arc(x, y, 8, 0, Math.PI * 2); ctx.fillStyle = '#373c45'; ctx.fill()
}

export interface Mirror {
  target: T.WebGLRenderTarget
  position: T.Vector3
  outward: number
  camera: T.PerspectiveCamera
  mesh: T.Mesh
  repeater?: T.Mesh<T.BufferGeometry, T.MeshBasicMaterial>
}

function mirror(
  group: T.Group, x: number, y: number, z: number, width: number, height: number,
  yaw: number, outward: number, pixels: number,
): Mirror {
  const shell = new T.Group()
  shell.position.set(x, y, z)
  shell.rotation.y = yaw
  group.add(shell)
  place(shell, rounded, black, 0, 0, 0, width + .035, height + .029, .039)
  place(shell, rounded, brushed, 0, 0, .019, width, height, .013)
  const target = new T.WebGLRenderTarget(pixels, Math.round(pixels * height / width), { depthBuffer: true })
  const shape = new T.Shape()
  const sx = width / 2 - .007
  const sy = height / 2 - .006
  const r = height * .18
  shape.moveTo(-sx + r, -sy); shape.lineTo(sx - r, -sy); shape.quadraticCurveTo(sx, -sy, sx, -sy + r)
  shape.lineTo(sx, sy - r); shape.quadraticCurveTo(sx, sy, sx - r, sy); shape.lineTo(-sx + r, sy)
  shape.quadraticCurveTo(-sx, sy, -sx, sy - r); shape.lineTo(-sx, -sy + r); shape.quadraticCurveTo(-sx, -sy, -sx + r, -sy)
  const geometry = new T.ShapeGeometry(shape)
  const uv = geometry.getAttribute('uv')
  const pos = geometry.getAttribute('position')
  for (let i = 0; i < uv.count; i++) uv.setXY(i, .5 - pos.getX(i) / (sx * 2), .5 + pos.getY(i) / (sy * 2))
  const surface = new T.MeshBasicMaterial({ map: target.texture, color: '#e1e9ef', toneMapped: false })
  const mesh = place(shell, geometry, surface, 0, 0, .027, 1, 1, 1)
  const repeater = outward ? new T.Mesh(rounded, new T.MeshBasicMaterial({ color: '#533421', toneMapped: false })) : undefined
  if (repeater) {
    repeater.position.set(Math.sign(outward) * width * .20, -height / 2 - .006, .019)
    repeater.scale.set(width * .39, .013, .025)
    shell.add(repeater)
  }
  const camera = new T.PerspectiveCamera(outward ? 37 : 16, width / height, .045, 208)
  return { target, position: shell.position.clone(), outward, camera, mesh, repeater }
}

export function createMirrors(root: T.Group) {
  return [
    mirror(root, .107, 1.552, -.82, .483, .141, -.13, 0, 480),
    mirror(root, -1.001, 1.039, -.78, .235, .151, .47, -.23, 256),
    mirror(root, 1.004, 1.039, -.76, .235, .151, -.59, .25, 256),
  ]
}

export function createCockpit(transmission: Transmission, exterior?: T.Texture) {
  const scene = new T.Scene()
  const root = new T.Group()
  const cabinFill = new T.HemisphereLight('#e3eaf8', '#777785', 1.95)
  scene.add(root, cabinFill)
  const light = new T.DirectionalLight('#e9e9ed', 1.0)
  light.position.set(-2, 5, -6)
  scene.add(light)
  const dashGrain = texture(128, 128, ctx => {
    const random = randomStream(95)
    const image = ctx.createImageData(128, 128)
    for (let index = 0; index < image.data.length; index += 4) {
      const shade = 88 + random() * 80
      image.data[index] = image.data[index + 1] = image.data[index + 2] = shade
      image.data[index + 3] = 255
    }
    ctx.putImageData(image, 0, 0)
  })
  dashGrain.colorSpace = T.NoColorSpace
  dashGrain.wrapS = dashGrain.wrapT = T.RepeatWrapping
  dashGrain.repeat.set(5, 5)
  const texturedVinyl = vinyl.clone()
  texturedVinyl.bumpMap = dashGrain
  texturedVinyl.bumpScale = .009
  const texturedLeather = leather.clone()
  texturedLeather.bumpMap = dashGrain
  texturedLeather.bumpScale = .012
  const fabric = material('#4a4b4c', .95)
  fabric.bumpMap = dashGrain
  fabric.bumpScale = .003
  const glassBezel = material('#171c22', .32)
  place(root, rounded, texturedVinyl, .02, .78, -1.22, 1.82, .29, .76, 0, -.09)
  place(root, rounded, soft, .02, .73, -.99, 1.78, .34, .57, 0, -.04)
  place(root, rounded, fabric, .12, .819, -.735, 1.49, .122, .087, 0, -.08)
  place(root, rounded, satin, .18, .752, -.661, 1.35, .018, .042, 0, -.05)
  place(root, rounded, seam, .185, .735, -.657, 1.34, .013, .026, 0, -.05)
  place(root, rounded, black, .01, .914, -1.52, 1.76, .036, .19)
  place(root, rounded, soft, .02, .47, -.90, 1.75, .43, .53)
  const hood = material('#445465', .32)
  // Project the reflected view ray onto the exterior image. The cabin uses
  // the same field of view, so the reflection follows head and body rotation.
  if (exterior) {
    hood.onBeforeCompile = shader => {
      shader.uniforms.streetImage = { value: exterior }
      shader.fragmentShader = 'uniform sampler2D streetImage; uniform mat4 projectionMatrix;\n' + shader.fragmentShader
        .replace('#include <opaque_fragment>', `
          vec3 eye = normalize(vViewPosition);
          vec3 r = reflect(-eye, normal);
          vec4 clip = projectionMatrix * vec4(r * 24. - vViewPosition, 1.);
          vec2 uv = clip.xy / max(.01, clip.w) * .5 + .5;
          vec2 edge = smoothstep(vec2(0.), vec2(.06), min(uv, 1. - uv));
          vec3 reflected = texture2D(streetImage, uv).rgb * .5
            + texture2D(streetImage, uv + vec2(.002,.004)).rgb * .25
            + texture2D(streetImage, uv - vec2(.002,.004)).rgb * .25;
          float gloss = .035 + .40 * pow(1. - clamp(dot(eye, normal), 0., 1.), 5.);
          outgoingLight = mix(outgoingLight, reflected, edge.x * edge.y * gloss);
          #include <opaque_fragment>`)
    }
    hood.customProgramCacheKey = () => 'hoodReflection'
  }
  place(root, rounded, hood, 0, .865, -1.83, 1.76, .12, .94, 0, -.055)
  for (const side of [-1, 1]) {
    beam(root, new T.Vector3(side * .925, .83, -1.36), new T.Vector3(side * .849, 1.76, -.68), .122, texturedVinyl)
    beam(root, new T.Vector3(side * .969, .871, -1.34), new T.Vector3(side * .88, 1.76, -.67), .055, black)
    place(root, rounded, soft, side * .89, .692, .06, .19, .44, 1.99)
    place(root, rounded, texturedVinyl, side * .843, .91, -.29, .157, .11, 1.83, 0, -.07)
    beam(root, new T.Vector3(side * .935, .88, -1.34), new T.Vector3(side * .892, .938, -.78), .092, trim)
    beam(root, new T.Vector3(side * .9, .94, -.856), new T.Vector3(side * .992, .99, -.844), .052, black)
    beam(root, new T.Vector3(side * .912, .88, .55), new T.Vector3(side * .857, 1.65, .543), .138, trim)
    beam(root, new T.Vector3(side * .849, 1.752, -.73), new T.Vector3(side * .857, 1.657, .66), .133, trim)
    place(root, rounded, soft, side * .912, .741, .94, .185, .395, .819)
    place(root, rounded, fabric, side * .783, .763, -.096, .043, .136, 1.03, 0, -.085)
    place(root, rounded, texturedLeather, side * .758, .681, -.06, .122, .093, .81)
    place(root, rounded, satin, side * .781, .821, -.205, .030, .015, .78)
    place(root, rounded, black, side * .758, .776, -.367, .042, .062, .186)
    place(root, rounded, brushed, side * .733, .779, -.349, .018, .019, .115)
    place(root, rounded, black, side * .751, .732, -.247, .093, .014, .207)
    for (let i = 0; i < (side < 0 ? 4 : 1); i++) {
      place(root, rounded, satin, side * (.754 + i % 2 * .025), .739, -.3 + Math.floor(i / 2) * .066, .022, .012, .044)
    }
  }
  place(root, rounded, soft, 0, 1.787, -.05, 1.79, .095, 1.50, 0, .05)
  beam(root, new T.Vector3(.111, 1.597, -.887), new T.Vector3(.111, 1.766, -.71), .037, black)
  const mirrors = createMirrors(root)
  const v = .152
  vent(root, v, .751, -.627, .173, .05)
  vent(root, v + .204, .749, -.630, .174, .05)
  vent(root, -.733, .842, -.848, .126, .063)
  vent(root, .716, .842, -.813, .205, .066)
  place(root, rounded, black, v + .103, .752, -.618, .035, .048, .033)
  const hazard = new T.Shape()
  hazard.moveTo(-.011, -.007); hazard.lineTo(.011, -.007); hazard.lineTo(0, .012); hazard.closePath()
  place(root, new T.ShapeGeometry(hazard), accent, v + .103, .754, -.598, 1, 1, 1)
  place(root, rounded, black, .251, .835, -.720, .393, .194, .108, 0, -.08)
  place(root, rounded, glassBezel, .251, .837, -.652, .380, .183, .04, 0, -.08)
  place(root, rounded, trim, .254, .659, -.583, .355, .085, .090, 0, -.12)
  for (const side of [-1, 1]) {
    place(root, cylinder, satin, .254 + side * .129, .665, -.529, .031, .026, .031, 0, Math.PI / 2)
    place(root, cylinder, black, .254 + side * .129, .665, -.513, .024, .013, .024, 0, Math.PI / 2)
  }
  for (let i = -2; i <= 2; i++) place(root, rounded, black, .254 + i * .032, .665, -.532, .026, .024, .019)
  const consoleMap = texture(384 * 2, 160 * 2, ctx => ctx.scale(2, 2))
  consoleMap.anisotropy = 4
  const consoleContext = consoleMap.image.getContext('2d') as CanvasRenderingContext2D
  let lastNav = 'initial'
  function drawConsole(navigation: NavigationSnapshot | null) {
    const distance = Math.round((navigation?.distance ?? 0) / 10) * 10
    const key = navigation ? navigation.maneuver + distance : 'idle'
    if (lastNav === key) return
    lastNav = key
    const ctx = consoleContext
    const shade = ctx.createLinearGradient(0, 0, 384, 160)
    shade.addColorStop(0, '#15212a'); shade.addColorStop(1, '#0f171d')
    ctx.fillStyle = shade; ctx.fillRect(0, 0, 384, 160)
    ctx.strokeStyle = '#293943'; ctx.lineWidth = 2
    for (let i = -4; i < 8; i++) {
      ctx.beginPath(); ctx.moveTo(i * 57, 0); ctx.lineTo(i * 57 + 137, 160); ctx.stroke()
      ctx.beginPath(); ctx.moveTo(i * 57 + 100, 0); ctx.lineTo(i * 57 - 37, 160); ctx.stroke()
    }
    ctx.strokeStyle = '#8bbca7'; ctx.fillStyle = '#b4d6bf'; ctx.lineWidth = 6
    ctx.lineJoin = 'round'; ctx.lineCap = 'round'
    if (!navigation) {
      ctx.beginPath(); ctx.arc(192, 79, 22, 0, Math.PI * 2); ctx.stroke()
      ctx.beginPath(); ctx.moveTo(188, 88); ctx.lineTo(194, 65); ctx.lineTo(199, 88); ctx.lineTo(193, 81); ctx.fill()
      return
    }
    ctx.save()
    ctx.translate(128, 0)
    if (navigation.maneuver === 'arrive') {
      ctx.beginPath(); ctx.arc(0, 78, 23, 0, Math.PI * 2); ctx.stroke()
      ctx.beginPath(); ctx.arc(0, 78, 9, 0, Math.PI * 2); ctx.fill()
    } else if (navigation.maneuver === 'roundabout') {
      ctx.beginPath(); ctx.moveTo(0, 126); ctx.lineTo(0, 101); ctx.arc(0, 77, 24, Math.PI / 2, Math.PI * 2); ctx.lineTo(48, 77); ctx.stroke()
      ctx.beginPath(); ctx.moveTo(58, 77); ctx.lineTo(42, 64); ctx.lineTo(42, 90); ctx.fill()
    } else if (navigation.maneuver === 'straight') {
      ctx.beginPath(); ctx.moveTo(0, 124); ctx.lineTo(0, 56); ctx.stroke()
      ctx.beginPath(); ctx.moveTo(0, 39); ctx.lineTo(-14, 59); ctx.lineTo(14, 59); ctx.fill()
    } else {
      const side = navigation.maneuver === 'right' ? 1 : -1
      ctx.scale(side, 1)
      ctx.beginPath(); ctx.moveTo(0, 123); ctx.lineTo(0, 87); ctx.quadraticCurveTo(0, 64, 25, 64); ctx.lineTo(53, 64); ctx.stroke()
      ctx.beginPath(); ctx.moveTo(66, 64); ctx.lineTo(49, 51); ctx.lineTo(49, 77); ctx.fill()
    }
    ctx.restore()
    ctx.font = '500 30px system-ui'; ctx.textAlign = 'center'
    ctx.fillText(distance >= 1000 ? (distance / 1000).toFixed(1) + ' km' : distance + ' m', 278, 87)
  }
  place(root, flat, new T.MeshBasicMaterial({map: consoleMap, toneMapped: false}), .251, .839, -.627, .352, .148, 1, 0, -.08)

  place(root, rounded, texturedVinyl, -.365, .943, -.793, .592, .252, .258, 0, -.19)
  place(root, rounded, black, -.365, .933, -.676, .549, .222, .051, 0, -.12)
  const clusterMap = texture(464 * 2, 194 * 2, ctx => ctx.scale(2, 2))
  clusterMap.anisotropy = 4
  const context = clusterMap.image.getContext('2d') as CanvasRenderingContext2D
  place(root, flat, new T.MeshBasicMaterial({ map: clusterMap, toneMapped: false }), -.365, .925, -.641, .428, .166, 1, 0, -.12)
  const wheel = new T.Group()
  wheel.position.set(-.365, .867, -.525)
  wheel.rotation.x = -.245
  const steering = new T.Group()
  wheel.add(steering)
  root.add(wheel)
  place(steering, wheelRing, texturedLeather, 0, 0, 0, 1, .99, 1)
  const stitches = new T.InstancedMesh(new T.BoxGeometry(.005, .0016, .0016), material('#a38e73'), 168)
  for (let i = 0; i < stitches.count; i++) {
    const angle = i * Math.PI * 2 / stitches.count
    stitches.setMatrixAt(i, new T.Matrix4().makeRotationZ(angle)
      .setPosition(-.235 * Math.sin(angle), .235 * .99 * Math.cos(angle), .032))
  }
  steering.add(stitches)
  const wheelSeam = new T.TorusGeometry(.231, .003, 6, 72)
  place(steering, wheelSeam, seam, 0, 0, .017, 1, .99, 1)
  for (const side of [-1, 1]) {
    place(steering, rounded, satin, side * .155, -.009, .007, .204, .096, .061, 0, 0, side * .09)
    place(steering, rounded, black, side * .167, -.007, .037, .106, .068, .034, 0, 0, side * .09)
    for (let i = -1; i <= 1; i++) place(steering, rounded, trim, side * .169 + i * .025, -.008, .056, .019, .042, .011, 0, 0, side * .09)
  }
  place(steering, rounded, satin, 0, -.157, .012, .104, .212, .051)
  place(steering, rounded, black, 0, -.165, .041, .048, .125, .016)
  place(steering, rounded, texturedLeather, 0, -.022, .05, .246, .183, .103)
  place(steering, rounded, brushed, 0, -.011, .104, .049, .012, .006)
  for (const side of [-1, 1]) place(root, rounded, soft, -.365 + side * .255, .811, -.541, .161, .038, .043, 0, .03, side * .29)

  const wipers = [-.58, .20].map(x => {
    const joint = new T.Group()
    joint.position.set(x, .922, -1.465)
    root.add(joint)
    place(joint, rounded, black, .241, .012, 0, .54, .018, .021, 0, 0, .03)
    place(joint, rounded, trim, .579, .024, .015, .52, .022, .025, 0, 0, .04)
    return joint
  })
  let lastInstrument = ''
  function update(player: PlayerSnapshot, seconds: number, navigation: NavigationSnapshot | null, signal: WorldSnapshot['turnSignal']) {
    const oldNav = lastNav
    drawConsole(navigation)
    if (lastNav !== oldNav) consoleMap.needsUpdate = true
    steering.rotation.z = -(player.rack ?? player.steer) * Math.PI * 2
    const phase = player.wiper ? .5 - .5 * Math.cos(seconds * Math.PI * 2 / 1.22) : 0
    wipers[0].rotation.set(-phase * .51, 0, .075 + phase * 1.26)
    wipers[1].rotation.set(-phase * .51, 0, -.02 + phase * 1.24)
    const velocity = Math.round(player.speed * 3.6)
    const rpm = Math.round(player.rpm / 100) * 100
    const litSignal = signal?.lit ? signal.direction : null
    const instrument = [velocity, rpm, player.gear, litSignal].join('/')
    if (instrument !== lastInstrument) {
      lastInstrument = instrument
      for (const { outward, repeater } of mirrors) {
        repeater?.material.color.set(litSignal === (outward < 0 ? 'left' : 'right') ? '#ffa728' : '#533421')
      }
      const ctx = context
      ctx.fillStyle = '#101518'; ctx.fillRect(0, 0, 464, 194)
      scaleDial(ctx, 97, 98, 78, rpm, 8000, ['0', '1', '2', '3', '4', '5', '6', '7', '8'], '×1000 RPM')
      scaleDial(ctx, 367, 98, 78, velocity, 160, ['0', '20', '40', '60', '80', '100', '120', '140', '160'], 'km/h')
      ctx.fillStyle = '#1f3031'; ctx.fillRect(188, 37, 89, 120)
      ctx.textAlign = 'center'; ctx.fillStyle = '#e7eee4'; ctx.font = '600 43px system-ui'; ctx.fillText(String(velocity), 232, 79)
      ctx.fillStyle = '#9ab1a6'; ctx.font = '13px system-ui'; ctx.fillText('km/h', 232, 111)
      ctx.fillStyle = '#bfd5c6'; ctx.font = '600 21px system-ui'; ctx.fillText(player.gear < 0 ? 'R' : player.gear === 0 ? 'N' : transmission === 'automatic' ? 'D' : String(player.gear), 232, 136)
      for (const side of [-1, 1]) {
        const x = 232 + side * 22
        ctx.strokeStyle = litSignal === (side < 0 ? 'left' : 'right') ? '#a5f480' : '#46534b'
        ctx.lineWidth = 2.7
        ctx.beginPath()
        ctx.moveTo(x - side * 8, 20); ctx.lineTo(x + side * 8, 20)
        ctx.lineTo(x + side * 1, 13); ctx.moveTo(x + side * 8, 20); ctx.lineTo(x + side * 1, 27)
        ctx.stroke()
      }
      clusterMap.needsUpdate = true
    }
    return phase
  }
  // The interior has a separate camera and depth range. Project its local
  // coordinates back into the street shadow map as the car moves.
  const toShadow = { value: new T.Matrix4() }
  const streetDepth = { value: null as T.DepthTexture | null }
  const inverseCar = new T.Quaternion()
  const surfaces = new Set<T.MeshStandardMaterial>()
  root.traverse(object => {
    if (object instanceof T.Mesh && object.material instanceof T.MeshStandardMaterial) surfaces.add(object.material)
  })
  for (const surface of surfaces) {
    const reflection = surface === hood && exterior ? surface.onBeforeCompile : undefined
    surface.onBeforeCompile = (shader, renderer) => {
      reflection?.call(surface, shader, renderer)
      shader.uniforms.toShadow = toShadow
      shader.uniforms.streetDepth = streetDepth
      shader.vertexShader = 'uniform mat4 toShadow; varying vec3 shadowPoint;\n' + shader.vertexShader
        .replace('#include <project_vertex>', `#include <project_vertex>
          shadowPoint = (toShadow * inverse(viewMatrix) * mvPosition).xyz;`)
      shader.fragmentShader = 'uniform highp sampler2DShadow streetDepth; varying vec3 shadowPoint;\n' + shader.fragmentShader
        .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
          float exposure = texture(streetDepth, shadowPoint);
          reflectedLight.directDiffuse *= exposure;
          reflectedLight.directSpecular *= exposure;`)
    }
  }
  function illuminate(car: T.Object3D, sun: T.DirectionalLight, fill: T.HemisphereLight) {
    toShadow.value.multiplyMatrices(sun.shadow.matrix, car.matrixWorld)
    streetDepth.value = sun.shadow.map!.depthTexture
    light.position.subVectors(sun.position, sun.target.position).applyQuaternion(inverseCar.copy(car.quaternion).invert())
    light.color.copy(sun.color)
    light.intensity = sun.intensity * .73
    cabinFill.color.copy(fill.color)
    cabinFill.intensity = fill.intensity * .91
  }
  return { scene, mirrors, wipers, update, illuminate }
}
