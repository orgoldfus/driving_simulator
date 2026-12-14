import * as T from 'three'
import { batchScenery, STREET_DETAIL } from './mirrors'
import { apartmentGlass, outdoorFinish, streetGlass } from './surfaces'
import { marina, updateMarina } from './marina'
import { billboard } from './street-art'
import { graffiti } from './graffiti'
import { graffitiWalls } from '../content/graffiti'
import { roadWear } from './road-wear'
import { humps, humpSlices, repairs } from '../content/road-relief'
import { NEIGHBORHOOD, PARKING_BAYS, roadEndExtension } from '../content/neighborhood'
import { BUILDINGS, type BuildingSite } from '../content/buildings'
import { DISTRICT_NAMES, DISTRICT_PARKS, type DistrictName } from '../content/districts'
import { roundaboutIslandRadius, roundaboutOuterRadius } from '../content/pavement'
import { STREET_FIXTURES } from '../content/street-fixtures'
import { storefrontLayout } from '../content/storefronts'
import { batch, box, crown, cylinder, flat, material, place, randomStream, texture } from './geometry'

const paint = material('#e9e8dc')
const curbBlue = material('#336ca4')
const curbWhite = material('#dbd9d1')
const curbRed = material('#bd5048')
const curbBlack = material('#444746')
const curbPlain = material('#9b9890')
for (const surface of [paint, curbBlue, curbWhite, curbRed, curbPlain]) {
  surface.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 paintPoint;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\npaintPoint = (modelMatrix * vec4(position, 1.0)).xyz;')
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 paintPoint;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec2 p = paintPoint.xz + paintPoint.y * vec2(.7,1.1);
        float age = .5 + .25*sin(p.x*1.6 + p.y*.73) + .25*sin(p.y*4.2 - p.x*2.8);
        float chip = fract(sin(dot(floor(p*35.),vec2(13.17,43.78))) * 1721.93);
        float detail = 1. - smoothstep(.012,.075,length(fwidth(p)));
        diffuseColor.rgb = mix(diffuseColor.rgb,vec3(.12),.08 + age*.24 + detail*.61*step(chip,.15*age));
      `)
  }
}
const tactile = material('#bca77e')
const tactilePip = material('#ccb88a')
const walk = material('#ac9b89')
walk.onBeforeCompile = shader => {
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec3 pavingPoint;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\npavingPoint = (modelMatrix * vec4(position, 1.0)).xyz;')
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\nvarying vec3 pavingPoint;')
    .replace('#include <color_fragment>', `#include <color_fragment>
      vec2 q = pavingPoint.xz * vec2(3.8, 3.1);
      q.x += mod(floor(q.y), 2.0) * .5;
      vec2 cell = fract(q);
      float line = smoothstep(.013, .045, min(min(cell.x, cell.y), min(1.0-cell.x, 1.0-cell.y)));
      float tone = fract(sin(dot(floor(q), vec2(21.3, 41.7))) * 5432.2);
      diffuseColor.rgb *= mix(.68, .94 + .13 * tone, line);
    `)
}
const shadowMap = texture(48, 48, ctx => {
  const gradient = ctx.createRadialGradient(24, 24, 0, 24, 24, 24)
  gradient.addColorStop(0, '#1c252b90')
  gradient.addColorStop(.37, '#1c252b60')
  gradient.addColorStop(.78, '#1c252b2b')
  gradient.addColorStop(1, '#1c252b00')
  ctx.fillStyle = gradient
  ctx.fillRect(0, 0, 48, 48)
})
const contactShade = new T.MeshBasicMaterial({map: shadowMap, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2})
const stone = material('#c7ab85')
const stoneDark = material('#aa9274')
const grass = material('#636c46')
const treeBark = material('#625346')
const leaf = ['#577142', '#6e8b4a', '#466841', '#86a052', '#648449'].map(color => {
  const surface = material(color)
  outdoorFinish(surface,'canopy')
  return surface
})
const walls = ['#d4bca1', '#bd9f8b', '#d6c8b3', '#d2ab8f', '#aeb3aa', '#decba5', '#eee8d6', '#cbd6d3', '#d5b993'].map(color => material(color))
const limestoneWalls = walls.slice(0, 4).map(surface => {
  const limestone = surface.clone()
  limestone.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 masonryPoint;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nmasonryPoint = (modelMatrix * vec4(position, 1.0)).xyz;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 masonryPoint;')
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 facadeNormal = abs(cross(dFdx(masonryPoint), dFdy(masonryPoint)));
        vec2 p = vec2(facadeNormal.x > facadeNormal.z ? masonryPoint.z : masonryPoint.x, masonryPoint.y);
        vec2 brick = p * vec2(1.35, 3.55);
        brick.x += mod(floor(brick.y), 2.0) * 0.5;
        vec2 cell = fract(brick);
        float seam = min(min(cell.x, 1.0 - cell.x) * 2.2, min(cell.y, 1.0 - cell.y));
        float variation = fract(sin(dot(floor(brick), vec2(19.31, 68.71))) * 795.43);
        diffuseColor.rgb *= mix(0.72, 0.92 + variation * 0.16, smoothstep(0.015, 0.055, seam));
      `)
  }
  return limestone
})
const windowGlass = material('#546771', 0.36)
apartmentGlass(windowGlass)
outdoorFinish(grass,'grass')
for (const wall of walls) outdoorFinish(wall,'stucco')
const litGlass = ['#ffc57c', '#ffe2a8', '#def0f6'].map(color =>
  new T.MeshStandardMaterial({ color: '#546771', roughness: .36, emissive: color, emissiveIntensity: 0 }))
for (const pane of litGlass) apartmentGlass(pane)
const windowTrim = material('#a49d90')
const blind = material('#a1a6a0')
blind.onBeforeCompile = shader => {
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec3 shutterPoint;')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\nshutterPoint = (modelMatrix * vec4(position, 1.0)).xyz;')
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\nvarying vec3 shutterPoint;')
    .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= mix(.79, 1.14, smoothstep(.14, .55, fract(shutterPoint.y * 21.0)));')
}
const metals = material('#444b4b')
const lamp = new T.MeshStandardMaterial({ color: '#e3d5ae', emissive: '#ffe0a1', emissiveIntensity: 0 })
const dark = material('#30383a')
const amber = new T.MeshBasicMaterial({color:'#ffab06', toneMapped: false})
const red = new T.MeshBasicMaterial({color:'#ff2517', toneMapped: false})
const green = new T.MeshBasicMaterial({color:'#27ff61', toneMapped: false})
const signBlue = '#1462a1'
const UP = new T.Vector3(0, 1, 0)

function plank(g: T.Object3D, surface: T.Material, ax: number, az: number, bx: number, bz: number, y: number, w: number, h: number) {
  return place(g, box, surface, (ax + bx) / 2, y, (az + bz) / 2, w, h, Math.hypot(bx - ax, bz - az), Math.atan2(bx - ax, bz - az))
}

function branch(g: T.Object3D, from: T.Vector3, to: T.Vector3, radius: number) {
  const center = from.clone().add(to).multiplyScalar(.5)
  const offset = to.clone().sub(from)
  const mesh = place(g, cylinder, treeBark, center.x, center.y, center.z, radius, offset.length(), radius)
  mesh.quaternion.setFromUnitVectors(UP, offset.normalize())
}

// Fine sprays break up the solid crowns. One cutout texture and one material
// keep all the sprays in a street tile in the same draw call.
function leafSpray() {
  const map = texture(256, 256, ctx => {
    const random = randomStream(286)
    for (let i = 0; i < 38; i++) {
      const angle = random() * Math.PI * 2
      const radius = Math.sqrt(random()) * 96
      const x = 128 + Math.cos(angle) * radius
      const y = 128 + Math.sin(angle) * radius
      ctx.strokeStyle = '#505627'
      ctx.beginPath()
      ctx.moveTo(128, 128)
      ctx.lineTo(x, y)
      ctx.stroke()
      for (let j = 0; j < 24; j++) {
        ctx.fillStyle = ['#608233', '#89a644', '#a4b851', '#466535', '#668839'][Math.floor(random() * 5)]
        ctx.beginPath()
        ctx.ellipse(x + random() * 40 - 20, y + random() * 40 - 20,
          4 + random() * 7, 3 + random() * 2, angle + random() * 3, 0, Math.PI * 2)
        ctx.fill()
      }
    }
  })
  return new T.MeshStandardMaterial({ map, alphaTest: .37, side: T.DoubleSide, roughness: 1 })
}
const spray = leafSpray()

function tree(g: T.Object3D, x: number, z: number, scale: number, random: () => number, palm = false) {
  const height = scale * (palm ? 7.5 : 3.75)
  place(g, flat, contactShade, x + scale * 1.22, .176, z + scale * 1.16, scale * 7.25, scale * 4.28, 1, -Math.PI / 4, -Math.PI / 2)
  place(g, cylinder, treeBark, x, height / 2, z, .15 * scale, height, .15 * scale)
  if (palm) {
    for (let i = 0; i < 9; i++) {
      const rot = i * Math.PI / 4.5
      for (let j = 0; j < 4; j++) {
        const dist = (j + .5) * .51 * scale
        place(g, crown, leaf[i % leaf.length], x + Math.sin(rot) * dist, height + Math.sin((j + .5) / 4 * Math.PI) * .63 * scale, z + Math.cos(rot) * dist, (.53 - j * .1) * scale, .14 * scale, .64 * scale, rot, (j - 1.6) * .25)
      }
    }
    return
  }
  place(g, cylinder, treeBark, x, .24 * scale, z, .167 * scale, .48 * scale, .167 * scale)
  const twigs = randomStream(Math.floor(x * 283 + z * 7183))
  for (let i = 0; i < 7; i++) {
    const angle = (i + random() * .45) * Math.PI * 2 / 7
    const reach = (.8 + random() * .75) * scale
    const top = height + (.3 + random() * .8) * scale
    const end = new T.Vector3(x + Math.sin(angle) * reach, top, z + Math.cos(angle) * reach)
    branch(g, new T.Vector3(x, height * .57, z), end, .07 * scale)
    for (let j = 0; j < 5; j++) {
      const yaw = angle + (twigs() - .5) * 2.7
      const lift = j * .56 - .89
      const span = (1.35 + twigs() * .84) * scale
      const reach = (.98 - lift * lift * .25) * scale
      place(g, flat, spray, end.x + Math.sin(yaw) * reach, end.y + lift * scale,
        end.z + Math.cos(yaw) * reach, span, span, 1, yaw, -lift * .68, twigs() * 6)
    }
    place(g, crown, leaf[i % leaf.length], end.x, end.y, end.z, .98 * scale, (.96 + random() * .4) * scale, 1.07 * scale, angle)
    if (i % 2 === 0) place(g, crown, leaf[(i + 1) % leaf.length], end.x + .46 * Math.sin(angle) * scale,
      end.y + .73 * scale, end.z + .46 * Math.cos(angle) * scale, .75 * scale, .85 * scale, .79 * scale, angle)
  }
  place(g, crown, leaf[1], x, height + 1.55 * scale, z, 1.50 * scale, 1.46 * scale, 1.50 * scale, random())
}

function hedge(g: T.Object3D, x: number, z: number, length: number, yaw: number, scale = 1) {
  for (let i = -length / 2; i < length / 2; i += .77 * scale) {
    place(g, crown, leaf[Math.abs(Math.round(i * 1.75)) % leaf.length], x + Math.cos(yaw) * i, .66 * scale, z - Math.sin(yaw) * i, .65 * scale, .64 * scale, .58 * scale, i)
  }
}

function streetlight(g: T.Object3D, x: number, z: number, yaw: number) {
  const span = 1.48
  place(g, flat, contactShade, x + .12, .133, z + .09, .85, .62, 1, 0, -Math.PI / 2)
  place(g, cylinder, metals, x, 2.8, z, .061, 5.6, .061)
  place(g, box, metals, x + Math.sin(yaw) * span / 2, 5.57, z + Math.cos(yaw) * span / 2, .10, .10, span, yaw)
  const dx = Math.sin(yaw) * span
  const dz = Math.cos(yaw) * span
  place(g, box, metals, x + dx, 5.54, z + dz, .24, .13, .56, yaw)
  place(g, box, lamp, x + dx, 5.465, z + dz, .18, .025, .45, yaw)
}

const lightTexture = texture(64, 64, ctx => {
  const glow = ctx.createRadialGradient(32, 32, 0, 32, 32, 32)
  glow.addColorStop(0, '#ffe2a9ff')
  glow.addColorStop(.35, '#ffe2a999')
  glow.addColorStop(1, '#ffe2a900')
  ctx.fillStyle = glow
  ctx.fillRect(0, 0, 64, 64)
})
const streetGlow = new T.MeshBasicMaterial({
  map: lightTexture, transparent: true, depthWrite: false, blending: T.AdditiveBlending,
})

const signalFrame = material('#d1d3c8')
const signalLens = [material('#603029', .32), material('#60492d', .32), material('#263d32', .32)]
const signalHood = new T.CylinderGeometry(1, 1, 1, 16, 1, true, Math.PI / 2, Math.PI)
const signalCore = ['#ff5b36', '#ffd643', '#73ff7d'].map(color => new T.MeshBasicMaterial({ color, toneMapped: false }))
function signalHead(world: T.Group, phases: readonly T.Group[], x: number, z: number, yaw: number, height: number, far: boolean) {
  const base = .12
  const poleRadius = far ? .095 : .085
  place(world, cylinder, metals, x, height / 2, z, poleRadius, height, poleRadius)
  place(world, cylinder, dark, x, base + .075, z, poleRadius * 1.55, .15, poleRadius * 1.55)
  const face = new T.Group()
  face.position.set(x, height - .24, z)
  face.rotation.y = yaw
  world.add(face)
  const scale = far ? 1.34 : 1.06
  face.scale.setScalar(scale)
  place(face, box, signalFrame, 0, 0, .12, .51, 1.24, .10)
  place(face, box, dark, 0, 0, .178, .446, 1.18, .13)
  for (const [i, surface] of [red, amber, green].entries()) {
    const y = .371 - .37 * i
    place(face, cylinder, signalLens[i], 0, y, .256, .158, .037, .158, 0, Math.PI / 2)
    place(face, signalHood, dark, 0, y, .33, .177, .21, .177, 0, Math.PI / 2)
    const lens = new T.Group()
    lens.position.copy(face.position)
    lens.rotation.y = yaw
    lens.scale.setScalar(scale)
    phases[i].add(lens)
    place(lens, cylinder, surface, 0, y, .283, .154, .033, .154, 0, Math.PI / 2)
    place(lens, cylinder, signalCore[i], 0, y + .025, .302, .105, .005, .098, 0, Math.PI / 2)
  }
}

const planterSoil = material('#606345')
const wood = material('#967157')
const blooms = ['#b76380', '#d0a457', '#c798a1', '#b3a7c7'].map(color => material(color))

function planter(world: T.Group, x: number, z: number, width: number, depth: number, height: number, yaw: number) {
  const g = new T.Group()
  g.position.set(x, 0, z)
  g.rotation.y = yaw
  world.add(g)
  place(g, box, stoneDark, 0, height * .46, 0, width - .05, height * .92, depth - .07)
  place(g, box, stone, 0, height - .055, 0, width, .11, depth)
  place(g, box, planterSoil, 0, height + .007, 0, width - .28, .019, depth - .17)
  for (let row = 0; row < 2; row++) {
    for (let at = -width / 2 + .2 + row * .20; at < width / 2 - .14; at += .53) {
      for (const side of [-1, 1]) {
        place(g, box, stone, at, height * (.22 + row * .39), side * depth * .472, .50, height * .35, .045)
      }
    }
  }
  hedge(g, 0, 0, width - .25, 0, .79)
  for (let i = 0; i < 14; i++) {
    const across = (i / 13 - .5) * (width - .62)
    const side = i % 2 ? 1 : -1
    place(g, crown, leaf[i % leaf.length], across, height + .08, side * depth * .33, .23, .21, .21, i)
    place(g, crown, blooms[i % blooms.length], across + .06, height + .24, side * depth * .36, .106, .075, .088, i)
  }
}

function bench(world: T.Group, x: number, z: number, yaw: number) {
  const g = new T.Group()
  g.position.set(x, 0, z)
  g.rotation.y = yaw
  world.add(g)
  for (const side of [-1, 1]) {
    place(g, box, dark, side * .67, .36, 0, .070, .49, .55)
    place(g, box, dark, side * .67, .67, -.24, .070, .52, .053)
  }
  for (let strip = 0; strip < 4; strip++) {
    place(g, box, wood, 0, .48, -.19 + strip * .134, 1.82, .059, .108)
    place(g, box, wood, 0, .85 - strip * .09, -.274, 1.82, .069, .050)
  }
}

function enamelSign(hebrew: string, arabic: string, english: string) {
  const map = texture(512, 160, ctx => {
    ctx.fillStyle = '#164b79'
    ctx.fillRect(0, 0, 512, 160)
    ctx.lineWidth = 4
    ctx.fillStyle = ctx.strokeStyle = '#fbf7e7'
    ctx.strokeRect(6, 6, 500, 148)
    ctx.textAlign = 'center'
    ctx.font = 'bold 50px Arial'
    ctx.fillText(hebrew, 256, 55, 476)
    ctx.font = 'bold 37px Arial'
    ctx.fillText(arabic, 256, 99, 476)
    ctx.font = 'bold 30px Arial'
    ctx.fillText(english, 256, 138, 476)
  })
  return new T.MeshStandardMaterial({ map })
}

const schoolSign = enamelSign('בית ספר הזית', 'مدرسة الزيتون', 'OLIVE SCHOOL')
const streetSigns = [
  { road: 'school', surface: enamelSign('רחוב בית הספר', 'شارع المدرسة', 'BEIT HASEFER ST.') },
  { road: 'cedar', surface: enamelSign('רחוב הארז', 'شارع الأرز', 'HAEREZ ST.') },
  { road: 'olive', surface: enamelSign('רחוב הזית', 'شارع الزيتون', 'HAZAYIT ST.') },
  { road: 'market', surface: enamelSign('רחוב השוק', 'شارع السوق', 'HASHUK ST.') },
  { road: 'garden', surface: enamelSign('רחוב הגנים', 'شارع الحدائق', 'HAGANIM ST.') },
  { road: 'lookout', surface: enamelSign('רחוב המצפה', 'شارع المطل', 'HAMITZPE ST.') },
]

const officeCladding = material('#e4e0d1')
const officeTint = ['#507c8b','#425c70','#748c97','#917864'].map(color => {
  const surface = material(color,.22)
  streetGlass(surface)
  return surface
})

function offices(g: T.Group, site: BuildingSite) {
  const h = site.floors * 3.17
  const trim = site.floors > 12 ? officeCladding : officeTint[3]
  const b = new T.Group()
  b.position.set(site.x,0,site.z)
  g.add(b)
  place(b,box,walk,0,.04,0,30,.13,29)
  place(b,box,metals,0,2,0,25,4,19)
  place(b,box,trim,0,4.1,0,26,.46,20)
  place(b,box,officeTint[1],0,h/2+4,0,21,h,16)
  place(b,box,trim,0,h+4,0,21.8,.52,16.8)
  place(b,box,metals,2,h+5,0,10,2,7)
  for (let face=0;face<4;face++) {
    const wall = new T.Group()
    wall.rotation.y = face*Math.PI/2
    b.add(wall)
    const width = face%2 ? 16 : 21
    const z = face%2 ? 10.5 : 8
    const bays = face%2 ? 6 : 8
    const span = width/bays
    for (let i=0;i<=bays;i++) {
      const x = -width/2+i*span
      place(wall,box,trim,x,h/2+4,z+.16,i%4===0 ? .38 : .105,h,.48)
      place(wall,box,officeCladding,x,2,z+1.54,.21,4,.34)
      if (i===bays) continue
      place(wall,box,windowGlass,x+span/2,2,z+1.52,span-.09,3.65,.1)
      for (let f=0;f<site.floors;f++) {
        const pane = (i+f*7+face)%13===0 ? litGlass[0] : officeTint[(i*7+f*3+face+Math.floor(f/3))%3]
        place(wall,box,pane,x+span/2,5.65+f*3.17,z+.046,span-.06,2.83,.06)
      }
    }
    for (let f=0;f<site.floors;f++) {
      place(wall,box,f%3 ? metals : trim,0,4.18+f*3.17,z+.2,width+.24,.18,f%3 ? .26 : .95)
    }
  }
  place(b,box,trim,0,3.58,11,8.8,.3,3.6)
  for (const side of [-1,1]) {
    planter(b,side*8,11.45,6.8,1.5,.68,0)
    place(b,box,metals,side*3.94,1.8,12.22,.16,3.6,.16)
  }
}

function building(g: T.Group, site: BuildingSite) {
  if (site.id.startsWith('office-')) return offices(g,site)
  const { x, z, width, length: depth, floors: stories, style, shop } = site
  const yaw = -site.heading
  const floor = 2.92
  const height = stories * floor
  const b = new T.Group()
  b.position.set(x, 0, z)
  b.rotation.y = yaw
  g.add(b)
  const quay = site.id.startsWith('quay-market')
  const wall = quay ? quayPaint[Number(site.id.at(-1))] : site.character === 'stone' ? limestoneWalls[style] : walls[style % walls.length]
  const variant = Math.abs(Math.round(x * 19 + z * 37))
  if ((variant % 13 === 0 || site.id === 'featured-building-3' || site.id === 'featured-building-12') && stories <= 6) {
    billboard(b, variant, height + 2.48, depth / 2 - .48)
  }
  // Stone aprons and garden strips connect recessed entrances to the pavement.
  if (site.id.startsWith('frontage-') || site.id.startsWith('infill-')) {
    const front = depth / 2
    place(b, box, walk, 0,.039,front+2.26,width+.13,.09,4.52)
    if (!shop) {
      for (const side of [-1,1]) {
        const span = width*.28
        const cx = side*width*.325
        place(b,box,stoneDark,cx,.24,front+2.81,span,.48,.87)
        place(b,box,stone,cx,.51,front+2.81,span+.09,.09,.93)
        for (let i=0;i<4;i++) {
          place(b,crown,leaf[(variant+i)%leaf.length],cx+span*(i-1.5)/4,.69,front+2.81,span*.16,.43,.47)
        }
      }
    }
  }
  if (quay && shop) {
    const sign = new T.Group()
    b.add(sign)
    sign.position.set(-width*.4,3.86,depth/2+1.8)
    place(sign,box,metals,0,.78,-.86,.09,.09,2.05)
    place(sign,box,shopAccent[shop],0,0,0,.15,1.05,2.75)
    for (const side of [-1,1]) {
      place(sign,flat,shopSign(shop),side*.082,0,0,2.68,.94,1,side*Math.PI/2)
      place(sign,box,metals,0,.63,side*.75,.05,.29,.05)
    }
    place(b,box,walk,0,.06,depth/2+1.92,width,.12,3.84)
  }
  const school = site.id === 'olive-school'
  const street = streetSigns.find(sign => site.id.startsWith('infill-' + sign.road) || site.id === sign.road + '-corner')
  if (school) {
    place(b, flat, schoolSign, 0, 3.32, depth / 2 + .36, 5.3, 1.65, 1)
  } else if (street && !shop) {
    place(b, flat, street.surface, width / 2 - 1.36, 2.76, depth / 2 + .15, 2.24, .70, 1)
  }
  const streetShadow = -(yaw + Math.PI / 4)
  place(b, flat, contactShade, 1.2, .169, .91, width * 1.64, depth * 1.9, 1, streetShadow, -Math.PI / 2)
  place(b, flat, contactShade, -.2, .172, depth * .54, width * 1.27, 3.65, 1, 0, -Math.PI / 2)
  place(b, box, wall, 0, height / 2, 0, width, height, depth)
  place(b, box, stoneDark, 0, .18, 0, width + .1, .36, depth + .09)
  place(b, box, wall, 0, height + .18, 0, width + .53, .38, depth + .40)
  place(b, box, stoneDark, -width * .23, height + .65, -depth / 6, 2.2, 1, 2.3)
  for (const side of [-1, 1]) {
    place(b, box, wall, 0, height + .55, side * (depth / 2 + .04), width + .29, .37, .17)
    place(b, box, wall, side * (width / 2 + .05), height + .55, 0, .18, .37, depth)
  }
  if (style % 3 === 1) {
    place(b, box, dark, width * .21, height + .63, -depth * .18, 1.85, .12, 1.14, 0, -.24)
    place(b, cylinder, blind, width * .21, height + .91, -depth * .28, .28, 1.43, .28, 0, 0, Math.PI / 2)
  }
  for (let face = 0; face < 4; face++) {
    const facade = new T.Group()
    facade.rotation.y = face * Math.PI / 2
    b.add(facade)
    const faceWidth = face % 2 ? depth : width
    const facadeZ = (face % 2 ? width : depth) * .5
    const character = site.character
    const columns = Math.max(2, Math.floor(faceWidth / (character === 'stone' ? 2.55 : 2.21)))
    const bay = faceWidth / (columns + .3)
    const mural = graffitiWalls.get(site.id + '/' + face)
    if (mural !== undefined) graffiti(facade, mural, faceWidth, facadeZ)
    const doShop = face === 0 && shop
    if (style % 3 === 2 || character === 'white') {
      for (let story = 1; story < stories; story++) {
        place(facade, box, wall, 0, story * floor + .39, facadeZ + .12, faceWidth + .02, .113, .25)
      }
    }
    for (let story = doShop || mural !== undefined ? 1 : 0; story < stories; story++) {
      const y = story * floor + 1.52
      for (let i = 0; i < columns; i++) {
        const shift = (i - (columns - 1) / 2) * bay
        if (!story && !face && i === Math.floor(columns / 2)) {
          place(facade, box, metals, shift, 1.15, facadeZ + .05, 1.7, 2.3, .12)
          for (const side of [-1, 1])
            place(facade, box, windowGlass, shift + side * .39, 1.25, facadeZ + .13, .73, 1.89, .06)
          place(facade, box, wall, shift, 2.36, facadeZ + .53, 2.45, .14, 1.1)
          place(facade, box, walk, shift, .01, facadeZ + 1.5, 2.18, .12, 3)
          continue
        }
        const balcony = story > 0 && character !== 'civic' && (i + face + style) % (character === 'stone' ? 4 : 3) === 1
        const glazing = (Math.round(x + z) + story * 5 + i * 3 + face * 7 + 1200) % 23 < 7
          ? litGlass[(style + story + face) % litGlass.length] : windowGlass
        place(facade, box, windowTrim, shift, y, facadeZ + .024, balcony ? 1.55 : 1.12, balcony ? 1.79 : 1.31, .07)
        place(facade, box, glazing, shift, y, facadeZ + .067, balcony ? 1.38 : .99, balcony ? 1.65 : 1.18, .025)
        place(facade, box, windowTrim, shift, y, facadeZ + .091, .035, balcony ? 1.65 : 1.18, .025)
        if (!balcony && character !== 'stone')
          place(facade, box, windowTrim, shift, y - .65, facadeZ + .105, 1.23, .085, .24)
        if (character === 'stone' && face === 0 && story === 0) {
          place(facade, box, stone, shift, y + .76, facadeZ + .10, 1.4, .21, .18)
          place(facade, box, stone, shift, y - .69, facadeZ + .11, 1.3, .16, .23)
        }
        const shade = Math.sin(x * .83 + z * 2.7 + i * 7.7 + story * 3.4 + face * 1.66)
        if (!balcony && shade > .28) {
          const drop = .14 + shade
          place(facade, box, blind, shift, y + .59 - drop / 2, facadeZ + .12, .98, drop, .026)
        }
        if (balcony) {
          const base = story * floor + .51
          place(facade, box, wall, shift, base, facadeZ + .46, 2.06, .17, .97)
          place(facade, box, metals, shift, base + .83, facadeZ + .94, 2.03, .055, .047)
          if (character === 'white') {
            place(facade, box, materialGlassBalcony, shift, base + .46, facadeZ + .94, 1.99, .65, .036)
            place(facade, box, metals, shift, base + .50, facadeZ + .97, .042, .67, .043)
          } else {
            const rails = character ? 3 : 4
            for (let j = -rails; j <= rails; j++) place(facade, box, metals, shift + j * .90 / rails, base + .50, facadeZ + .94, .031, .67, .039)
          }
          for (const side of [-1, 1]) place(facade, box, metals, shift + side * 1.00, base + .83, facadeZ + .48, .047, .055, .94)
          if (shade < -.74 && face === 0) {
            place(facade, box, awning[style % awning.length], shift, base + 2.18, facadeZ + .68, 2.14, .06, 1.32, 0, .19)
            place(facade, box, awning[style % awning.length], shift, base + 1.95, facadeZ + 1.32, 2.14, .2, .04)
          }
          if ((i + story + style) % 4 === 0) {
            place(facade, box, stoneDark, shift + .65, base + .23, facadeZ + .74, .43, .28, .32)
            place(facade, crown, leaf[1], shift + .65, base + .51, facadeZ + .72, .26, .27, .23)
          }
        }
        if (story && (i * 2 + story + style + face) % 5 === 0) {
          place(facade, box, curbWhite, shift + .75, y - .55, facadeZ + .17, .45, .37, .29)
          place(facade, cylinder, metals, shift + .75, y - .55, facadeZ + .321, .11, .027, .11, 0, Math.PI / 2)
        }
      }
    }
    if (doShop) storefront(facade, storefrontLayout(site), doShop, site.market ?? false)
  }
}

const quayPaint = ['#da956f','#81b6b4','#eac57c','#c97f72','#97ac85','#efe2c7'].map(color => {
  const surface = material(color)
  outdoorFinish(surface,'stucco')
  return surface
})
const awning = [material('#e8ddc7'), material('#65735f'), material('#a65f42'), material('#3f6875')]
const materialGlassBalcony = material('#829e9e', .38)
const produce = ['#d78b3b', '#83a34e', '#cf5336', '#dfb443'].map(color => material(color))
const shopSigns = new Map<string, T.Material>()
const shopNames = {
  records: ['צליל חוזר', 'REPLAY VINYL'], ceramics: ['בית החומר', 'CLAY STUDIO'], cycles: ['גלגלים', 'CITY CYCLES'],
  grocer: ['ירקות השכונה', 'NEIGHBORHOOD PRODUCE'], bakery: ['מאפיית השוק', 'MARKET BAKERY'], cafe: ['קפה הזית', 'OLIVE COFFEE'],
  books: ['ספרים וסיפורים', 'BOOKS & STORIES'], pharmacy: ['בית מרקחת', 'PHARMACY'],
  hummus: ['חומוס העיר', 'HUMMUS'], community: ['המרכז הקהילתי', 'COMMUNITY CENTER'],
  flowers: ['פרחי השוק', 'MARKET FLOWERS'], spices: ['תבליני העיר', 'OLD TOWN SPICES'],
}
const shopColors = { records: '#663054', ceramics: '#a34d33', cycles: '#175965', grocer: '#3a584b', bakery: '#864431', cafe: '#2f5969', books: '#7a414a',
  pharmacy: '#376e63', hummus: '#9c6e38', community: '#3f576b', flowers: '#833c58', spices: '#844c2c' }
const shopAccent = Object.fromEntries(Object.entries(shopColors).map(([shop, color]) => [shop, material(color)]))
const marketCanvas = {
  grocer: [material('#285249'), material('#e7ddaa')], bakery: [material('#904038'), material('#d9ae71')],
  flowers: [material('#8c4362'), material('#eac0ac')], spices: [material('#b16c36'), material('#e6bb6a')],
  hummus: [material('#316975'), material('#d7ded3')], books: [material('#4e546c'), material('#b8bad0')],
}
const flowers = ['#e44780', '#ff916d', '#ffdc66', '#f7ebd9', '#cc5a92'].map(color => material(color))
const spices = ['#b8603e', '#db9341', '#9d3a28', '#ac9a53', '#bd6236'].map(color => material(color))
const crateWood = material('#875d43')
const bikeWheel = new T.TorusGeometry(.42,.033,5,28)
const shopFrame = material('#394c43')
const shopInterior = material('#564638')
const shopLight = new T.MeshBasicMaterial({color: '#f6deb1'})
const shopGlazing = new T.MeshBasicMaterial({color: '#9abdc2', transparent: true, opacity: .14, depthWrite: false})
const glassGlint = material('#91a8a4', .32)
const silver = material('#aaa99b', .45)

function shopSign(shop: keyof typeof shopNames) {
  let surface = shopSigns.get(shop)
  if (surface) return surface
  const map = texture(384, 96, ctx => {
    ctx.fillStyle = shopColors[shop]
    ctx.fillRect(0, 0, 384, 96)
    ctx.strokeStyle = '#dfd2a9'
    ctx.lineWidth = 2
    ctx.strokeRect(5, 5, 374, 86)
    ctx.fillStyle = '#fff4d8'
    ctx.textAlign = 'center'
    ctx.font = 'bold 52px Arial'
    ctx.fillText(shopNames[shop][0], 192, 53, 350)
    ctx.font = 'bold 14px Arial'
    ctx.fillText(shopNames[shop][1], 192, 76)
  })
  surface = new T.MeshBasicMaterial({map})
  shopSigns.set(shop, surface)
  return surface
}

function storefront(g: T.Group, layout: ReturnType<typeof storefrontLayout>, shop: keyof typeof shopNames, market: boolean) {
  const { front: z, width: w, sill, props } = layout
  const groundZ = z + 1.53
  place(g, box, walk, 0, .078, groundZ, w + .55, .156, 3.02)
  place(g, flat, contactShade, .16, .159, z + .95, w * 1.15, 3.9, 1, 0, -Math.PI / 2)
  place(g, box, stoneDark, 0, .13, z + .15, w + .15, .33, .62)
  place(g, box, shopInterior, 0, 1.52, z + .11, w - .18, 2.68, .19)
  place(g, box, shopFrame, sill.x, 2.82, sill.z, sill.width, .17, sill.length)
  place(g, box, shopFrame, sill.x, .22, sill.z, sill.width, .15, sill.length)
  for (const side of [-1, 1]) {
    const center = side * (w * .23 + .31)
    place(g, box, wood, center, .71, z + .43, w * .33, .86, .29)
    place(g, box, shopLight, center, 2.53, z + .315, w * .34, .058, .10)
    for (const row of [1.12, 1.61, 2.10]) {
      if (shop === 'cycles') continue
      place(g, box, wood, center, row, z + .38, w * .33, .054, .30)
      for (let i = 0; i < 6; i++) {
        const material = shop === 'cafe' ? (i % 2 ? curbWhite : silver) : produce[(i + Math.round(row * 3)) % produce.length]
        const px = center + (i - 2.5) * w * .05
        if (shop === 'records') {
          place(g, box, material, px, row+.18, z+.45, .34, .34, .05)
          place(g, cylinder, dark, px, row+.18, z+.49, .135, .02, .135, 0, Math.PI/2)
          continue
        }
        if (shop === 'ceramics') {
          place(g, crown, material, px,row+.17,z+.45,.16,.18,.15)
          place(g, cylinder, material, px,row+.33,z+.45,.09,.08,.09)
          continue
        }
        place(g, shop === 'grocer' ? crown : cylinder, material, px, row + .102, z + .45,
          w * .015, .14 + .023 * (i % 3), .10, i)
      }
    }
    if (shop === 'cycles') {
      for (const dx of [-.7,.7]) {
        place(g, bikeWheel, dark, center+dx,1.59,z+.47,1,1,1)
        place(g, box, silver, center+dx*.8,1.85,z+.47,.055,.65,.05,0,0,dx*.6)
      }
      place(g, box, shopAccent.cycles, center,2.1,z+.47,1.1,.08,.06)
      for (const dx of [-.26,.26]) place(g, box, shopAccent.cycles, center+dx,1.84,z+.47,.07,.74,.06,0,0,-dx*3)
    }
    place(g, flat, shopGlazing, center, 1.52, z + .67, w * .36, 2.45, 1)
    place(g, box, glassGlint, center, 1.54, z + .686, .035, 1.4, .014, 0, 0, -.42)
    for (const edge of [w * .46, .70]) {
      place(g, box, shopFrame, side * edge, 1.52, z + .68, .093, 2.57, .12)
    }
    place(g, box, shopFrame, center, 1.38, z + .685, w * .36, .048, .064)
  }
  place(g, box, windowGlass, 0, 1.51, z + .54, 1.33, 2.53, .043)
  place(g, box, shopFrame, 0, 1.51, z + .617, .055, 2.53, .08)
  for (const side of [-1, 1]) place(g, box, silver, side * .16, 1.22, z + .65, .041, .29, .065)
  const signY = market ? 3.46 : 3.24
  const signSize = market ? .72 : .385
  place(g, box, wood, 0, signY, z + .22, w - .02, signSize + .04, .32)
  place(g, flat, shopSign(shop), 0, signY, z + .388, w - .16, signSize, 1)
  const panels = market ? 12 : 16
  const canvasDepth = market ? 2.0 : 1.55
  const canvasColors = market && shop in marketCanvas ? marketCanvas[shop as keyof typeof marketCanvas] : [awning[0], shopAccent[shop]]
  for (let i = 0; i < panels; i++) {
    const x = (i + .5 - panels / 2) * w / panels
    const canvas = canvasColors[i % 2]
    place(g, box, canvas, x, 2.98, z + .22 + canvasDepth / 2, w / panels, .078, canvasDepth, 0, .26)
    place(g, box, canvas, x, 2.91 - Math.sin(.26) * canvasDepth / 2, z + .19 + canvasDepth, w / panels, market ? .27 : .18, .063)
  }
  if (market) {
    for (let lampIndex = -2; lampIndex <= 2; lampIndex++) {
      const x = lampIndex * w / 6
      place(g, cylinder, dark, x, 2.69, z + 1.45, .017, .17, .017)
      place(g, cylinder, shopLight, x, 2.57, z + 1.45, .072, .14, .072)
    }
  }
  if (shop === 'grocer') {
    for (const side of [-1, 1]) addFlag(g, side * (w / 2 + .31), 3.11, z + .43, side)
  }
  for (const prop of props) {
    const { x, z, width, length } = prop
    if (prop.kind === 'produce') {
      place(g, box, wood, x, .48, z - .01, width, .66, length - .03)
      if (market) for (const y of [.25, .49, .72]) place(g, box, crateWood, x, y, z + length / 2, width, .17, .045)
      place(g, box, stoneDark, x, .82, z, width - .01, .13, length - .01, 0, .22)
      for (let fruit = 0; fruit < 8; fruit++) {
        place(g, crown, produce[prop.crate % produce.length], x + (fruit % 4 - 1.5) * .137,
          .93 + (fruit > 3 ? .045 : 0), z + (fruit > 3 ? -.09 : .12), .079, .082, .079, fruit)
      }
    } else if (prop.kind === 'flowers' || prop.kind === 'spices') {
      place(g, box, crateWood, x, .40, z, width, .54, length)
      place(g, box, wood, x, .72, z, width, .14, length)
      if (prop.kind === 'flowers') {
        for (let bunch = 0; bunch < 4; bunch++) {
          const fx = x + (bunch % 2 ? .18 : -.18)
          const fz = z + (bunch > 1 ? .15 : -.15)
          const tall = .23 + (bunch + prop.crate) % 3 * .095
          place(g, cylinder, planterSoil, fx, .89, fz, .12, .22, .12)
          place(g, cylinder, leaf[2], fx, 1.0 + tall / 2, fz, .028, tall, .028)
          for (let i = 0; i < 5; i++) {
            const angle = i * Math.PI * .4
            place(g, crown, flowers[(prop.crate + bunch) % flowers.length], fx + .085 * Math.sin(angle),
              1.0 + tall + (i % 2) * .035, fz + .08 * Math.cos(angle), .067, .057, .069, i)
          }
        }
      } else {
        for (let bin = 0; bin < 4; bin++) {
          const sx = x + (bin % 2 ? .19 : -.19)
          const sz = z + (bin > 1 ? .18 : -.18)
          place(g, cylinder, stoneDark, sx, .85, sz, .157, .14, .155)
          place(g, crown, spices[(prop.crate + bin) % spices.length], sx, .953, sz, .14, .096, .135, bin)
        }
      }
    } else if (prop.kind === 'table') {
      place(g, cylinder, metals, x, .45, z, .046, .66, .046)
      place(g, cylinder, wood, x, .80, z, width / 2, .064, length / 2)
      place(g, cylinder, curbWhite, x - prop.side * .10, .872, z + .05, .054, .081, .054)
    } else if (prop.kind === 'chair') {
      place(g, box, wood, x, .495, z, width - .008, .063, length)
      place(g, box, metals, x, .30, z, .23, .38, .22)
      place(g, box, wood, x + prop.side * .15, .70, z, .048, .38, length - .01)
    }
  }
}

function labelSurface(draw: (ctx: CanvasRenderingContext2D) => void) {
  return new T.MeshBasicMaterial({ map: texture(128, 128, draw), transparent: true, side: T.FrontSide, alphaTest: .05 })
}

export const speedSign = (speed: number) => labelSurface(ctx => {
  ctx.fillStyle = '#faf6e6'; ctx.strokeStyle = '#c43634'; ctx.lineWidth = 12
  ctx.beginPath(); ctx.arc(64, 64, 55, 0, Math.PI * 2); ctx.fill(); ctx.stroke()
  ctx.fillStyle = '#262927'; ctx.font = 'bold 49px sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(String(speed), 64, 66)
})

export function makeSigns() {
  const triangle = labelSurface(ctx => {
    ctx.fillStyle = '#f7efdf'; ctx.strokeStyle = '#c53c37'; ctx.lineWidth = 12; ctx.lineJoin = 'round'
    ctx.beginPath(); ctx.moveTo(11, 25); ctx.lineTo(117, 25); ctx.lineTo(64, 113); ctx.closePath(); ctx.fill(); ctx.stroke()
  })
  const stop = labelSurface(ctx => {
    ctx.fillStyle = '#bf3931'; ctx.strokeStyle = '#fbedda'; ctx.lineWidth = 5
    ctx.beginPath()
    for (let i = 0; i < 8; i++) {
      const a = Math.PI * (i / 4 + .125)
      if (i === 0) ctx.moveTo(64 + Math.cos(a) * 55, 64 + Math.sin(a) * 55)
      else ctx.lineTo(64 + Math.cos(a) * 55, 64 + Math.sin(a) * 55)
    }
    ctx.closePath(); ctx.fill(); ctx.stroke()
    ctx.fillStyle = '#fbedda'
    ctx.beginPath(); ctx.roundRect(48, 52, 37, 41, 9); ctx.fill()
    for (let i = 0; i < 4; i++) { ctx.beginPath(); ctx.roundRect(48 + 9 * i, 33 + Math.abs(i - 1) * 4, 8, 36, 4); ctx.fill() }
    ctx.beginPath(); ctx.roundRect(41, 58, 10, 25, 5); ctx.fill()
  })
  const roundabout = labelSurface(ctx => {
    ctx.fillStyle = signBlue; ctx.strokeStyle = '#ecece5'; ctx.lineWidth = 6
    ctx.beginPath(); ctx.arc(64, 64, 57, 0, Math.PI * 2); ctx.fill(); ctx.stroke()
    for (let i = 0; i < 3; i++) {
      ctx.save(); ctx.translate(64, 64); ctx.rotate(i * 2 * Math.PI / 3)
      ctx.lineWidth = 7; ctx.beginPath(); ctx.arc(0, 0, 33, 1.9, .45, true); ctx.stroke()
      ctx.translate(Math.cos(.45) * 33, Math.sin(.45) * 33)
      ctx.rotate(.45 - Math.PI / 2)
      ctx.fillStyle = '#ecece5'; ctx.beginPath()
      ctx.moveTo(10, 0); ctx.lineTo(-4, -9); ctx.lineTo(-4, 9); ctx.closePath(); ctx.fill(); ctx.restore()
    }
  })
  const crossing = labelSurface(ctx => {
    ctx.fillStyle = signBlue; ctx.fillRect(7, 7, 114, 114)
    ctx.fillStyle = '#f0f0e8'; ctx.beginPath(); ctx.moveTo(64, 20); ctx.lineTo(111, 104); ctx.lineTo(17, 104); ctx.fill()
    ctx.strokeStyle = '#313535'; ctx.lineWidth = 5
    ctx.beginPath(); ctx.arc(67, 46, 4, 0, 6.28); ctx.moveTo(65, 52); ctx.lineTo(60, 69); ctx.lineTo(50, 87); ctx.moveTo(60, 69); ctx.lineTo(73, 84); ctx.moveTo(63, 55); ctx.lineTo(52, 58); ctx.moveTo(66, 55); ctx.lineTo(78, 67); ctx.stroke()
    for (let i = 0; i < 4; i++) ctx.fillRect(43 + i * 11, 93, 7, 4)
  })
  const arrow = (ctx: CanvasRenderingContext2D) => {
    ctx.fillStyle = '#fffef4'
    ctx.beginPath()
    for (const [x,y] of [[64,15],[108,62],[78,62],[78,112],[50,112],[50,62],[20,62]]) ctx.lineTo(x,y)
    ctx.fill()
  }
  const oneWay = labelSurface(ctx => {
    ctx.fillStyle = '#f7f6ed'
    ctx.fillRect(1,1,126,126)
    ctx.fillStyle = signBlue
    ctx.fillRect(6,6,116,116)
    arrow(ctx)
  })
  const noEntry = labelSurface(ctx => {
    ctx.fillStyle = '#d72b2c'
    ctx.beginPath()
    ctx.arc(64,64,61,0,2*Math.PI)
    ctx.fill()
    ctx.fillStyle = '#fffef4'
    ctx.fillRect(19,51,90,26)
  })
  return { triangle, stop, roundabout, crossing, oneWay, noEntry, arrow: labelSurface(arrow) }
}

const flagPole = material('#7d8586')
let flagSurface: T.MeshBasicMaterial | undefined
function addFlag(facade: T.Group, x: number, y: number, z: number, side: number) {
  const blue = '#235d9b'
  flagSurface ??= labelSurface(ctx => {
    ctx.fillStyle = '#f4f6ef'; ctx.fillRect(0, 20, 128, 88)
    ctx.fillStyle = blue; ctx.fillRect(0, 29, 128, 8); ctx.fillRect(0, 91, 128, 8)
    ctx.strokeStyle = blue; ctx.lineWidth = 3
    for (const angle of [-Math.PI / 2, Math.PI / 2]) {
      ctx.beginPath()
      for (let i = 0; i < 3; i++) {
        const a = angle + i * Math.PI * 2 / 3
        const px = 64 + 18 * Math.cos(a)
        const py = 64 + 18 * Math.sin(a)
        if (i === 0) ctx.moveTo(px, py)
        else ctx.lineTo(px, py)
      }
      ctx.closePath(); ctx.stroke()
    }
  })
  flagSurface.side = T.DoubleSide
  const flag = new T.Group()
  flag.position.set(x, y, z)
  flag.rotation.y = side * -.72
  facade.add(flag)
  place(flag, cylinder, flagPole, side * .34, .32, 0, .024, .97, .024, 0, 0, side * -.80)
  place(flag, flat, flagSurface, side * .83, .32, .011, 1.0, .85, 1, 0, 0, side * -.15)
}

const wayfinding = new Map<string, T.Material>()
function directionFace(district: DistrictName, arrow: 'up' | 'right') {
  const key = district + arrow
  const existing = wayfinding.get(key)
  if (existing) return existing
  const map = texture(384, 192, ctx => {
    ctx.fillStyle = '#15538b'; ctx.fillRect(0, 0, 384, 192)
    ctx.strokeStyle = '#fffbee'; ctx.lineWidth = 5; ctx.strokeRect(8, 8, 368, 176)
    ctx.fillStyle = '#fffbee'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'
    for (const [index, label] of DISTRICT_NAMES[district].entries()) {
      ctx.font = index === 0 ? 'bold 43px Arial' : index === 1 ? 'bold 37px Arial' : 'bold 30px Arial'
      ctx.fillText(label, 220, 49 + index * 47, 294)
    }
    ctx.translate(53, 94)
    if (arrow === 'right') ctx.rotate(Math.PI / 2)
    ctx.beginPath()
    ctx.moveTo(0, -36); ctx.lineTo(25, -8); ctx.lineTo(9, -8); ctx.lineTo(9, 36)
    ctx.lineTo(-9, 36); ctx.lineTo(-9, -8); ctx.lineTo(-25, -8); ctx.closePath(); ctx.fill()
  })
  const result = new T.MeshBasicMaterial({ map })
  wayfinding.set(key, result)
  return result
}

const busFaces = new Map<DistrictName, T.Material>()
const busYellow = material('#d5a638')
const shelterFrame = material('#586664')
const shelterPanel = material('#859894', .42)
function busFace(district: DistrictName) {
  const existing = busFaces.get(district)
  if (existing) return existing
  const map = texture(256, 256, ctx => {
    ctx.fillStyle = '#ffcb51'; ctx.fillRect(0, 0, 256, 256)
    ctx.fillStyle = '#fdfbf3'; ctx.fillRect(20, 16, 216, 145)
    ctx.fillStyle = '#18477a'
    ctx.beginPath(); ctx.roundRect(70, 30, 116, 101, 15); ctx.fill()
    ctx.fillRect(79, 121, 19, 20); ctx.fillRect(158, 121, 19, 20)
    ctx.fillStyle = '#fdfbf3'; ctx.fillRect(82, 43, 92, 47)
    for (const x of [91, 165]) { ctx.beginPath(); ctx.arc(x, 110, 7, 0, Math.PI * 2); ctx.fill() }
    ctx.fillStyle = '#18477a'; ctx.textAlign = 'center'
    ctx.font = 'bold 24px Arial'; ctx.fillText(DISTRICT_NAMES[district][0], 128, 194, 236)
    ctx.font = 'bold 17px Arial'; ctx.fillText(DISTRICT_NAMES[district][2], 128, 228, 236)
  })
  const result = new T.MeshBasicMaterial({ map })
  busFaces.set(district, result)
  return result
}

function busShelter(world: T.Group, x: number, z: number, yaw: number, district: DistrictName) {
  const shelter = new T.Group()
  shelter.position.set(x, 0, z)
  shelter.rotation.y = yaw
  world.add(shelter)
  place(shelter, box, walk, 0, .068, 0, 5.35, .13, 1.85)
  for (const side of [-1, 1]) {
    place(shelter, box, shelterFrame, side * 2.42, 1.30, -.67, .09, 2.34, .09)
    place(shelter, box, shelterFrame, side * 2.42, 1.30, .61, .09, 2.34, .09)
  }
  place(shelter, box, shelterPanel, 0, 1.43, -.67, 4.77, 1.73, .05)
  place(shelter, box, shelterFrame, 0, 2.43, 0, 5.15, .13, 1.74)
  place(shelter, box, busYellow, 0, 2.40, .86, 5.15, .14, .05)
  place(shelter, box, wood, -.49, .57, -.37, 3.17, .076, .52)
  for (const x of [-1.87, .89]) place(shelter, box, shelterFrame, x, .32, -.42, .09, .45, .42)
  place(shelter, cylinder, metals, 2.56, 1.42, .61, .05, 2.59, .05)
  const face = busFace(district)
  place(shelter, flat, face, 2.56, 2.49, .68, .74, .74, 1)
  place(shelter, flat, face, 2.56, 2.49, .59, .74, .74, 1, Math.PI)
}

const gardenDirt = material('#a89472')
const gardenGreen = material('#808a59')
const courtGreen = material('#59877f')
const courtRed = material('#ac6e59')
const lowStone = material('#bfa785')
const ridgeSurface = [
  material('#879271'), material('#949677'), material('#77866b'), material('#929f84'),
]
function distantTerrain(ground: T.Group, random: () => number) {
  const height = [
    [-276, -207, 52, 12], [-303, -145, 46, 13], [-312, -57, 51, 21], [-316, 31, 52, 17],
    [-317, 115, 56, 21], [-283, 206, 47, 18], [-218, 276, 56, 15], [-137, 288, 55, 10],
    [-65, 296, 61, 14], [20, 309, 59, 19], [89, 293, 54, 14], [176, 280, 51, 16],
    [-167, -285, 59, 19], [-70, -285, 58, 22], [8, -295, 75, 25], [111, -292, 55, 12], [182, -281, 55, 18],
  ]
  for (const [index, [x, z, width, rise]] of height.entries()) {
    if (x < 0 && Math.abs(z) < 65) continue
    place(ground, crown, ridgeSurface[index % ridgeSurface.length], x * 1.85, -3.4, z * 1.85,
      width, rise, width * (.63 + random() * .27), random() * Math.PI)
  }
}
function districtPark(world: T.Group, park: (typeof DISTRICT_PARKS)[number], random: () => number) {
  const { x, z, width, length, id } = park
  if (id === 'harbor') {
    marina(world)
    return
  }
  place(world, box, id === 'old-town' ? gardenDirt : gardenGreen, x, .016, z, width, .055, length)
  if (id === 'lagoon') {
    place(world, cylinder, gardenDirt, x, .055, z, 73, .04, 40)
    place(world, cylinder, material('#438994'), x, .08, z, 70, .04, 37)
    for (let dx = -68; dx <= 68; dx += 12) {
      tree(world, x + dx, z + 43, .94, random, true)
      bench(world, x + dx + 4, z + 42, Math.PI)
    }
  } else if (id === 'orchard') {
    for (let dx = -36; dx <= 36; dx += 9) {
      for (let dz = -60; dz <= 60; dz += 10) {
        if (dz !== 0) tree(world, x + dx, z + dz, .72 + .24 * random(), random)
      }
    }
    place(world, box, gardenDirt, x, .06, z, width, .04, 4)
  } else if (id === 'campus' || id === 'skyline') {
    place(world, box, walk, x, .06, z, width, .04, 5)
    place(world, box, walk, x, .06, z, 5, .04, length)
    for (const side of [-1, 1]) {
      for (let dz = -length / 2 + 6; dz < length / 2; dz += 10) {
        if (Math.abs(dz) < 4) continue
        tree(world, x + side * (width / 2 - 5), z + dz, 1, random, id === 'skyline')
        bench(world, x + side * 5, z + dz, -side * Math.PI / 2)
      }
    }
  } else if (id === 'community') {
    place(world, box, courtRed, x, .052, z, 21, .045, 35)
    place(world, box, courtGreen, x, .078, z, 17, .035, 31)
    for (const side of [-1, 1]) {
      place(world, box, paint, x + side * 8.25, .105, z, .09, .016, 30)
      place(world, box, paint, x, .105, z + side * 15, 16.5, .016, .09)
      place(world, box, paint, x, .105, z + side * 8.9, 4.9, .016, .09)
      place(world, cylinder, metals, x, 1.8, z + side * 14.5, .082, 3.6, .082)
      place(world, box, curbWhite, x, 3.24, z + side * 14.09, 1.65, 1, .092)
      place(world, box, curbRed, x, 3.17, z + side * 13.97, .55, .29, .094)
    }
    place(world, box, paint, x, .105, z, 16.5, .016, .09)
    for (const side of [-1, 1]) {
      for (let dz = -16; dz <= 16; dz += 4) place(world, cylinder, metals, x + side * 11.4, 1.5, z + dz, .027, 3.0, .027)
      for (const y of [.15, .7, 1.3, 1.9, 2.5, 3]) place(world, box, metals, x + side * 11.4, y, z, .023, .022, 33)
    }
  } else if (id === 'promenade') {
    place(world, box, walk, x - 1.2, .044, z, 3.3, .075, length - 1)
    place(world, box, lowStone, x + width / 2 - .28, .39, z, .44, .75, length)
    place(world, box, stone, x + width / 2 - .28, .80, z, .59, .11, length)
    for (let at = -length / 2 + 5; at < length / 2 - 3; at += 12) {
      tree(world, x + 2.1, z + at, .97, random, true)
      if (Math.round(at) % 24 > 8 || at < 0) bench(world, x + .56, z + at + 4, Math.PI / 2)
    }
  } else if (id === 'old-town') {
    place(world, box, walk, x, .065, z, width - 2, .086, length - 2)
    for (const a of [-1, 1]) for (const b of [-1, 1]) {
      planter(world, x + a * 8, z + b * 9, 5.2, 2.55, .58, a * Math.PI / 2)
      tree(world, x + a * 8, z + b * 9, .97, random)
    }
    const bowl = new T.CylinderGeometry(1, 1, 1, 32)
    place(world, bowl, stone, x, .27, z, 3.7, .52, 3.7)
    place(world, bowl, shelterPanel, x, .54, z, 3.40, .061, 3.40)
    place(world, cylinder, lowStone, x, .89, z, .55, 1.25, .55)
    place(world, bowl, stone, x, 1.46, z, 1.15, .18, 1.15)
  } else {
    place(world, box, gardenDirt, x, .043, z, width - 1.5, .061, 2.25)
    for (let at = -width / 2 + 4; at < width / 2; at += 8) {
      for (const side of [-1, 1]) tree(world, x + at, z + side * (5.5 + random() * 3), .72 + random() * .26, random)
    }
  }
}

export function createNeighborhood(scene: T.Object3D, road: T.Material) {
  const random = randomStream(17431)
  const ground = new T.Group()
  const details = new T.Group()
  const world = new T.Group()
  const lightPools = new T.Group()
  const halos = new T.ShaderMaterial({
    transparent: true, depthWrite: false, blending: T.AdditiveBlending,
    uniforms: { brightness: { value: 0 } },
    vertexShader: `
      varying vec2 offset;
      varying float strength;
      void main() {
        offset = uv * 2. - 1.;
        vec4 center = modelViewMatrix * vec4(position, 1.);
        strength = 1. - smoothstep(35., 110., -center.z);
        center.xy += offset * 1.65;
        center.z += .2;
        gl_Position = projectionMatrix * center;
      }`,
    fragmentShader: `
      varying vec2 offset;
      varying float strength;
      uniform float brightness;
      void main() {
        float d = length(offset);
        float glow = exp(-d * 5.) * .45 + exp(-d * 18.) * 1.5;
        gl_FragColor = vec4(1., .72, .39, glow * strength * brightness);
        #include <colorspace_fragment>
      }`,
  })
  scene.add(ground, details, world)
  details.add(lightPools)
  const chunks = new Map<T.Group, Map<string, T.Group>>()
  const tile = (layer: T.Group, x: number, z: number) => {
    let layerChunks = chunks.get(layer)
    if (!layerChunks) chunks.set(layer, layerChunks = new Map())
    const key = `${Math.floor((x + 40) / 80)}/${Math.floor((z + 40) / 80)}`
    let chunk = layerChunks.get(key)
    if (!chunk) {
      chunk = new T.Group()
      layerChunks.set(key, chunk)
    }
    return chunk
  }
  place(ground, box, grass, 0, -.16, 0, 1250, .16, 1250)
  distantTerrain(ground, randomStream(1231))
  const signals = new Map<string, readonly T.Group[]>()
  for (const control of NEIGHBORHOOD.controls) {
    if (control.kind !== 'signal') continue
    const phases = [new T.Group(), new T.Group(), new T.Group()]
    for (const phase of phases) scene.add(phase)
    signals.set(control.id, phases)
  }
  const signs = makeSigns()
  const isJunction = (x: number, z: number, inset = 0) => NEIGHBORHOOD.junctions.some(j => Math.hypot(x - j.x, z - j.z) < j.radius + inset)
  const nearestRoad = (x: number, z: number) => {
    let nearest = Infinity
    for (const route of NEIGHBORHOOD.roads) {
      for (let i = 1; i < route.points.length; i++) {
        const one = route.points[i - 1]
        const two = route.points[i]
        const dx = two.x - one.x
        const dz = two.z - one.z
        const t = T.MathUtils.clamp(((x - one.x) * dx + (z - one.z) * dz) / (dx * dx + dz * dz), 0, 1)
        nearest = Math.min(nearest, Math.hypot(x - one.x - dx * t, z - one.z - dz * t) - route.width / 2)
      }
    }
    return nearest
  }
  for (const bay of PARKING_BAYS) {
    place(ground, box, road, bay.x, -.015, bay.z, bay.width + .065, .08, bay.length, -bay.heading)
    const alongX = Math.sin(bay.heading) * (bay.length / 2 - .16)
    const alongZ = -Math.cos(bay.heading) * (bay.length / 2 - .16)
    const section = tile(details, bay.x, bay.z)
    for (const end of [-1, 1]) {
      place(section, box, paint, bay.x + end * alongX, .03, bay.z + end * alongZ, bay.width - .19, .009, .079, -bay.heading)
    }
  }
  for (const route of NEIGHBORHOOD.roads) {
    if (route.id === 'olive-circle') continue
    for (let i = 1; i < route.points.length; i++) {
      const a = route.points[i - 1]
      const b = route.points[i]
      const dx = b.x - a.x
      const dz = b.z - a.z
      const length = Math.hypot(dx, dz)
      const u = dx / length
      const v = dz / length
      const startExtension = roadEndExtension(route, a)
      const endExtension = roadEndExtension(route, b)
      plank(ground, road, a.x - u * startExtension, a.z - v * startExtension,
        b.x + u * endExtension, b.z + v * endExtension, -.015, route.width, .08)
      roadWear(details, a.x, a.z, Math.atan2(u, v), route.width, length, Math.abs(a.x * 7 + a.z * 13 + b.x))
      for (let s = .5; s < length; s += 1) {
        const x = a.x + u * s
        const z = a.z + v * s
        if (isJunction(x, z, 1.3)) continue
        const section = tile(details, x, z)
        if (route.oneWay && (s === 11.5 || s === Math.floor(length) - 11.5 || (length > 70 && s === Math.floor(length/2) + .5))) {
          place(section, flat, signs.arrow, x, .038, z, 1.6, 3.7, 1, -Math.atan2(u,-v), -Math.PI / 2)
        }
        if (route.lanesPerDirection === 2 && !NEIGHBORHOOD.crossings.some(c => Math.hypot(c.x-x,c.z-z) < 3)) {
          for (const side of [-1,1]) {
            const stripe = (lateral: number) => {
              const px = x - v * lateral * side
              const pz = z + u * lateral * side
              plank(section, paint, px-u*.501, pz-v*.501, px+u*.501, pz+v*.501, .03, .12, .008)
            }
            stripe(.15)
            if (Math.floor(s) % 6 < 3) stripe(route.width / 4)
          }
        } else if (!route.lanesPerDirection && route.width > 7 && Math.round(s - .5) % 6 < 2 &&
          !humps.some(hump => Math.hypot(x - hump.x, z - hump.z) < 2.4) && !NEIGHBORHOOD.crossings.some(c => Math.hypot(c.x - x, c.z - z) < c.length + .5)) {
          plank(section, paint, x - u * .504, z - v * .504, x + u * .504, z + v * .504, .028, .095, .008)
        }
        for (const side of [-1, 1]) {
          const recessed = PARKING_BAYS.find(bay => bay.road === route.id
            && Math.hypot(x - bay.x, z - bay.z) < Math.hypot(bay.width / 2 + route.width / 2, bay.length / 2)
            && ((bay.x - x) * v - (bay.z - z) * u) * side > 0)
          const edge = route.width / 2 + .06 + (recessed?.width ?? 0)
          const xx = x + v * side * edge
          const zz = z - u * side * edge
          if (nearestRoad(xx, zz) < -.04) continue
          const cityCurb = (Math.abs(xx) < 17 && Math.abs(zz) < 33)
            || (Math.abs(xx - 104) < 15 && Math.abs(zz) < 21)
          const restricted = cityCurb || NEIGHBORHOOD.crossings.some(c => Math.hypot(c.x - x, c.z - z) < 6)
          const curb = recessed || restricted ? (Math.floor(s) % 2 ? (recessed ? curbBlue : curbRed) : curbWhite) : curbPlain
          // Extend the outside curb to meet the next chord of the park loop.
          const curve = /^(green-arc|cypress)-/.test(route.id)
          const before = curve && s < 1 ? 1.15 : .502
          const after = curve && length - s < 1 ? length - s + .65 : .502
          plank(section, curb, xx - u * before, zz - v * before, xx + u * after, zz + v * after, .084, .20, .17)
          const wx = xx + v * side * 1.09
          const wz = zz - u * side * 1.09
          plank(section, walk, wx - u * before, wz - v * before, wx + u * after, wz + v * after, .050, 2.05, .145)
        }
      }
    }
  }
  const seal = material('#414344')
  const resurfaced = road.clone()
  resurfaced.onBeforeCompile = road.onBeforeCompile
  if (resurfaced instanceof T.MeshStandardMaterial) resurfaced.color.set('#565859')
  for (const patch of repairs) {
    const section = tile(details, patch.x, patch.z)
    place(section, box, seal, patch.x, .013, patch.z, patch.width + .06, .032, patch.length + .06)
    place(section, box, resurfaced, patch.x, .005 + patch.height, patch.z, patch.width, .04, patch.length)
  }
  for (const hump of humps) {
    const section = tile(details, hump.x, hump.z)
    for (const [row, { z, y, pitch, length }] of humpSlices.entries()) {
      const slice = new T.Group()
      slice.position.set(hump.x, .025 + y, hump.z + z)
      slice.rotation.x = pitch
      section.add(slice)
      place(slice, box, road, 0, -.04, 0, hump.width, .08, length)
      for (let i = -4; i <= 4; i++) {
        if ((i + row) % 2 === 0)
          place(slice, box, paint, i * hump.width / 10, .002, 0, hump.width / 10, .005, length)
      }
    }
  }
  const circleRoad = new T.CylinderGeometry(1, 1, 1, 96)
  for (const junction of NEIGHBORHOOD.junctions) {
    if (junction.kind !== 'roundabout') continue
    const { x, z } = junction
    const inside = roundaboutIslandRadius(junction)
    const outside = roundaboutOuterRadius(junction)
    place(ground, circleRoad, road, x, -.018, z, outside, .079, outside)
    place(details, circleRoad, stone, x, .22, z, inside - .12, .43, inside - .12)
    place(details, circleRoad, grass, x, .451, z, inside - .25, .035, inside - .25)
    place(world, flat, contactShade, x + 1.6, .479, z + .36, 8.2, 6.5, 1, 0, -Math.PI / 2)
    for (let i = 0; i < 40; i++) {
      const start = (i - .5) * Math.PI / 20
      const end = (i + .5) * Math.PI / 20
      plank(details, i % 2 ? curbWhite : curbBlack, x + Math.sin(start) * inside, z + Math.cos(start) * inside, x + Math.sin(end) * inside, z + Math.cos(end) * inside, .08, .20, .17)
      if (i % 2 === 0) place(world, crown, leaf[i % leaf.length], x + Math.sin(start) * (inside - 1.03), .72, z + Math.cos(start) * (inside - 1.03), .91, .60, .90, i)
    }
    for (let i = 0; i < 96; i++) {
      const a = i * Math.PI / 48
      const b = (i + 1) * Math.PI / 48
      if (Math.min(Math.abs(Math.sin(a)), Math.abs(Math.cos(a)), Math.abs(Math.sin(b)), Math.abs(Math.cos(b))) < .277) continue
      plank(details, i % 2 ? curbRed : curbWhite, x + Math.sin(a) * outside, z + Math.cos(a) * outside, x + Math.sin(b) * outside, z + Math.cos(b) * outside, .085, .20, .166)
      plank(details, walk, x + Math.sin(a) * (outside + 1.1), z + Math.cos(a) * (outside + 1.1), x + Math.sin(b) * (outside + 1.1), z + Math.cos(b) * (outside + 1.1), .055, 2.0, .145)
    }
    tree(world, x + 1.4, z, 1.13, random)
    tree(world, x - inside * .45, z - inside * .27, 1.05, random, true)
  }
  place(details, box, walk, 109.32, .053, 0, 2.38, .151, 18.05)
  for (let i = -9; i < 9; i++) {
    place(details, box, i % 2 ? curbRed : curbWhite, 108.14, .084, i + .5, .21, .17, 1.01)
  }
  for (const side of [-1, 1]) {
    place(details, box, walk, 97.92, .054, side * 5.14, 3.96, .149, 2.08)
    place(details, box, walk, 98.87, .055, side * 7.76, 2.06, .150, 3.18)
    for (let i = 0; i < 4; i++) {
      const color = i % 2 ? curbRed : curbWhite
      place(details, box, color, 96.38 + i, .084, side * 4.10, 1.006, .17, .19)
      place(details, box, color, 99.92, .084, side * (4.61 + i), .19, .17, 1.006)
    }
  }
  // Continue the footpath past the school gate on the closed side of the T.
  place(details, box, walk, -88, .05, -117.15, 14, .145, 2.05)
  for (let i = -7; i < 7; i++)
    place(details, box, i % 2 ? curbWhite : curbRed, -87.5 + i, .084, -116.06, 1, .17, .2)
  for (const c of NEIGHBORHOOD.crossings) {
    const rightX = Math.cos(c.heading)
    const rightZ = Math.sin(c.heading)
    for (let x = -c.width / 2 + .43; x < c.width / 2; x += .87)
      place(details, box, paint, c.x + rightX * x, .031, c.z + rightZ * x, .48, .011, c.length, -c.heading)
    const sidewalk = c.width / 2 + (c.id === 'school-north-crossing' ? .84 : .37)
    for (const side of [-1, 1]) {
      const x = c.x + rightX * side * sidewalk
      const z = c.z + rightZ * side * sidewalk
      const patch = new T.Group()
      patch.position.set(x, 0, z)
      patch.rotation.y = -c.heading
      details.add(patch)
      place(patch, box, tactile, 0, .107, 0, .56, .097, c.length * .71)
      for (let row = -1; row <= 1; row++) {
        for (let step = -6; step <= 6; step++) place(patch, cylinder, tactilePip, row * .142, .161, step * .153, .039, .025, .039)
      }
    }
  }
  for (const c of NEIGHBORHOOD.controls) {
    const face = -c.heading
    if (c.kind !== 'yield') place(details, box, paint, c.line.x, .034, c.line.z, c.laneWidth, .013, .29, face)
    else for (let i = -1; i <= 1; i++) {
      place(details, box, paint, c.line.x + Math.cos(c.heading) * i, .032, c.line.z + Math.sin(c.heading) * i, .61, .011, .24, face)
    }
  }
  // A pair of cultivated slopes brackets the bends north of the ridge.
  for (const side of [-1,1]) {
    for (let row=0;row<5;row++) {
      for (let i=0;i<17;i++) {
        const z = -380+i*9.7
        const fraction = (z+394)/183
        const x = -145+3*fraction+54*Math.sin(fraction*Math.PI)**2+side*(14+row*7)
        if (nearestRoad(x,z)<6 || BUILDINGS.some(b => Math.hypot(b.x-x,b.z-z)<12)) continue
        const section=tile(world,x,z)
        place(section,cylinder,treeBark,x,.7,z,.13,1.4,.13)
        place(section,crown,leaf[(row+i)%leaf.length],x,1.82,z,2.55,1.38,2.12,i)
        place(section,crown,leaf[2],x+.81,2.16,z-.22,1.94,1.34,1.51,row)
      }
    }
  }
  for (const site of BUILDINGS) {
    building(tile(world, site.x, site.z), site)
  }
  for (const park of DISTRICT_PARKS) districtPark(tile(world, park.x, park.z), park, random)
  for (const obstacle of NEIGHBORHOOD.obstacles) {
    if (obstacle.kind === 'barrier' && obstacle.id !== 'marina-basin' && !obstacle.id.startsWith('boardwalk-')) place(world, box, stone, obstacle.x, .36, obstacle.z, obstacle.width, .72, obstacle.length, -obstacle.heading)
  }
  const speedSigns = new Map<number, T.Material>()
  const sceneStreets = world
  for (const fixture of STREET_FIXTURES) {
    const { x, z, heading, height } = fixture
    const world = tile(sceneStreets, x, z)
    const yaw = -heading
    const signX = x - Math.sin(heading) * .10
    const signZ = z + Math.cos(heading) * .10
    switch (fixture.kind) {
      case 'tree':
        if (fixture.id.startsWith('tree-cypress-')) {
          const h = fixture.scale * 8
          place(world,cylinder,treeBark,x,1.2,z,.14,2.4,.14)
          place(world,crown,leaf[2],x,h*.53+1,z,1.04,h*.52,1.04)
          place(world,crown,leaf[0],x,h*.75+1,z,.67,h*.46,.67)
        } else tree(world, x, z, fixture.scale, random, fixture.palm || fixture.id.startsWith('tree-marina-'))
        break
      case 'streetlight':
        streetlight(world, x, z, yaw)
        // Batching preserves the plane UVs. Expand its center in camera space.
        place(tile(lightPools, x, z), flat, halos, x + Math.sin(yaw) * 1.48, 5.44,
          z + Math.cos(yaw) * 1.48, .001, .001, 1)
        place(tile(lightPools, x, z), flat, streetGlow, x + Math.sin(yaw) * 3.3, .036,
          z + Math.cos(yaw) * 3.3, 9.3, 7.8, 1, yaw, -Math.PI / 2)
        break
      case 'signal':
        signalHead(world, signals.get(fixture.controlId)!, x, z, yaw, height, fixture.far)
        break
      case 'oneWay':
      case 'noEntry':
      case 'crossing':
      case 'control':
      case 'speed': {
        const radius = fixture.width / 2
        place(world, cylinder, metals, x, height / 2, z, radius, height, radius)
        const size = fixture.kind === 'control' ? .79 : .64
        let surface: T.Material
        if (fixture.kind === 'control') {
          surface = fixture.sign === 'stop' ? signs.stop : signs.triangle
          if (fixture.sign === 'yield') place(world, flat, signs.roundabout, signX, 1.49, signZ, .64, .64, 1, yaw)
        } else if (fixture.kind === 'crossing') surface = signs.crossing
        else if (fixture.kind !== 'speed') surface = signs[fixture.kind]
        else {
          if (!speedSigns.has(fixture.limit)) speedSigns.set(fixture.limit, speedSign(fixture.limit))
          surface = speedSigns.get(fixture.limit)!
        }
        place(world, flat, surface, signX, height - .14, signZ, size, size, 1, yaw)
        break
      }
      case 'direction':
        place(world, cylinder, metals, x, 1.51, z, .055, 3.02, .055)
        place(world, box, metals, x, 2.54, z, 1.82, .89, .078, yaw)
        place(world, flat, directionFace(fixture.district, fixture.arrow), signX, 2.54, signZ, 1.8, .88, 1, yaw)
        break
      case 'bus-stop':
        busShelter(world, x, z, yaw, fixture.district)
        break
      case 'bollard':
        place(world, cylinder, dark, x, height / 2, z, .065, height, .065)
        place(world, cylinder, curbWhite, x, .76, z, .068, .087, .068)
        break
      case 'planter':
        planter(world, x, z, fixture.width, fixture.length, height, yaw)
        break
      case 'bench':
        bench(world, x, z, yaw)
        break
      case 'fence': {
        const width = fixture.width - .2
        place(world, box, stone, x, .4, z, width, .8, .24)
        for (let i = -15; i <= 15; i++)
          place(world, box, metals, x + i * .31, 1.35, z, .055, 1.1, .055)
        place(world, box, metals, x, 1.85, z, width, .08, .08)
        for (const side of [-1, 1])
          place(world, box, stoneDark, x + side * (width / 2 - .1), 1.07, z, .38, 2.14, .42)
        break
      }
      case 'bin':
        place(world, cylinder, metals, x, .44, z, .23, .68, .23)
        place(world, cylinder, dark, x, .765, z, .24, .035, .24)
        place(world, cylinder, curbWhite, x, .66, z, .232, .035, .232)
        break
    }
  }
  batch(ground)
  details.remove(lightPools)
  batch(details, mesh => {
    if (mesh.material === tactilePip) mesh.layers.set(STREET_DETAIL)
  })
  batch(world)
  const fineDetail = new Set<T.Material>([spray, windowTrim, blind])
  for (const [layer, layerChunks] of chunks) {
    for (const chunk of layerChunks.values()) {
      if (layer === world) batchScenery(chunk, fineDetail)
      else batch(chunk)
      layer.add(chunk)
    }
  }
  world.traverse(object => {
    if (object instanceof T.Mesh && !(object instanceof T.InstancedMesh) && !object.material.transparent) object.castShadow = true
  })
  details.add(lightPools)
  lightPools.visible = false
  circleRoad.dispose()
  const setNight = (amount: number) => {
    const night = T.MathUtils.clamp(amount, 0, 1)
    lamp.emissiveIntensity = night * 2.3
    for (const glass of litGlass) glass.emissiveIntensity = night * .72
    lightPools.visible = night > .015
    halos.uniforms.brightness.value = night
    streetGlow.opacity = night * .29
  }
  setNight(0)
  return { ground, details, signals, setNight, updateMarina }
}
