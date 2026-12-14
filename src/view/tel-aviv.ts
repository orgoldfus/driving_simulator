import { boulevard } from '../content/connection'
import { placeFixture, type Placement } from './city-placement'
import layout from '../content/street-fronts.json'
import { addFrontages, display } from './city-frontages'
import * as T from 'three'
import { createParking } from './parking'
import { barriers, city, lights, orientation } from '../content/tel-aviv'
import { box, cylinder, flat, material, place, randomStream, texture } from './geometry'
import { makeSigns, speedSign } from './world'
import { outdoorFinish } from './surfaces'

const white = '#ede9dc'
const dark = '#384044'
const steel = '#878985'
const green = ['#426039', '#63783b', '#547243', '#78954d', '#405c32']
const plaster = ['#dacfc1', '#ede9de', '#d5cab1', '#edece7', '#c9c5b8', '#d2bfb2', '#ebe3d4']

function facade() {
  const map = texture(1024, 512, (c) => {
    c.fillStyle = '#faf9f4'
    c.fillRect(0, 0, 1024, 512)
    const random = randomStream(9)
    for (let x = 0; x < 1024; x += 256)
      for (let y = 0; y < 512; y += 256) {
        c.fillStyle = '#bbb6ae'
        c.fillRect(x, y, 256, 4)
        c.fillStyle = '#837e76'
        c.fillRect(x + 29, y + 41, 198, 143)
        c.fillStyle = '#ece9e1'
        c.fillRect(x + 34, y + 46, 192, 138)
        for (let i = 0; i < 3; i++) {
          const left = x + 39 + i * 61
          const glass = c.createLinearGradient(0, y + 50, 0, y + 177)
          glass.addColorStop(0, '#30414b')
          glass.addColorStop(1, random() > 0.5 ? '#718892' : '#465055')
          c.fillStyle = glass
          c.fillRect(left, y + 51, 57, 127)
        }
        const shutter = random() * random() * 124
        for (let i = 0; i < shutter; i += 5) {
          c.fillStyle = '#d3d2c8'
          c.fillRect(x + 36, y + 48 + i, 188, 4)
        }
        c.fillStyle = '#afa99b'
        c.fillRect(x + 24, y + 184, 208, 7)
        c.fillStyle = '#e9e6dc'
        c.fillRect(x + 24, y + 181, 208, 4)
      }
    for (let i = 0; i < 19000; i++) {
      c.fillStyle = 'rgba(56,45,36,.06)'
      c.fillRect(random() * 1024, random() * 512, 2, 3)
    }
  })
  map.wrapS = map.wrapT = T.RepeatWrapping
  map.anisotropy = 4
  return new T.MeshStandardMaterial({ map, vertexColors: true, side: T.DoubleSide })
}

// Keep batches spatially small so mirrors, headlights and shadows can cull whole blocks.
export function createTelAviv(scene: T.Object3D, road: T.Material, locate: Placement = placeFixture) {
  const ground = new T.Group(),
    details = new T.Group(),
    buildings = new T.Group()
  scene.add(ground, details, buildings)
  const random = randomStream(447)
  const pick = (colors: string[]) => colors[Math.floor(random() * colors.length)]
  const solid = material('white'),
    leaves = material('white'),
    windows = facade()
  outdoorFinish(leaves, 'canopy')
  const leaf = new T.IcosahedronGeometry(1, 1)
  const tiles = new Map<
    string,
    { geometry: T.BufferGeometry; surface: T.Material; transforms: number[]; colors: number[] }
  >()
  const obj = new T.Object3D(),
    tint = new T.Color()
  function put(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    color: string,
    heading = 0,
    geometry: T.BufferGeometry = box,
    surface: T.Material = solid,
  ) {
    const key = [Math.floor(x / 96), Math.floor(z / 96), geometry.id, surface.uuid].join('/')
    let tile = tiles.get(key)
    if (!tile) {
      tile = { geometry, surface, transforms: [], colors: [] }
      tiles.set(key, tile)
    }
    obj.position.set(x, y, z)
    obj.rotation.y = -heading
    obj.scale.set(w, h, d)
    obj.updateMatrix()
    tile.transforms.push(...obj.matrix.elements)
    tint.set(color)
    tile.colors.push(tint.r, tint.g, tint.b)
  }
  function stretch(p: number[][], fn: (x: number, z: number, h: number, len: number) => void) {
    for (let i = 1; i < p.length; i++) {
      const [a, b] = p[i - 1],
        [c, d] = p[i]
      fn((a + c) / 2, (b + d) / 2, Math.atan2(c - a, b - d), Math.hypot(c - a, d - b))
    }
  }
  // Asphalt uses world coordinates for wet reflections, so bake its positions.
  const pavement: number[] = []
  function triangle(a: number[], b: number[], c: number[]) {
    pavement.push(a[0], 0, a[1], b[0], 0, b[1], c[0], 0, c[1])
  }
  const walk = material('#b5a999')
  const paving = texture(256, 256, (c) => {
    c.fillStyle = '#93887f'
    c.fillRect(0, 0, 256, 256)
    for (let i = 0; i < 8; i++)
      for (let j = -1; j < 4; j++) {
        c.fillStyle = pick(['#dedad1', '#dfd8cf', '#e3e1dc', '#d8d6d0'])
        c.fillRect(64 * j + (i % 2) * 32, i * 32, 62, 30)
      }
  })
  paving.wrapS = paving.wrapT = T.RepeatWrapping
  paving.repeat.set(1500, 1500)
  walk.map = paving
  place(ground, flat, walk, 0, -0.052, 0, 3000, 3000, 1, 0, -Math.PI / 2)
  for (const { p, kind } of city.land) {
    const shape = new T.Shape(p.map(([x, z]) => new T.Vector2(x, -z)))
    const color = kind === 'park' ? '#869653' : kind === 'water' ? '#4392ab' : kind === 'sand' ? '#ead3a0' : '#d0c8ba'
    place(
      ground,
      new T.ShapeGeometry(shape),
      material(color),
      0,
      kind === 'park' ? -0.04 : -0.045,
      0,
      1,
      1,
      1,
      0,
      -Math.PI / 2,
    )
  }
  for (const { p, bike } of city.paths)
    stretch(p, (x, z, h, len) =>
      put(x, -0.032, z, bike ? 1.85 : 1.55, 0.02, len + 0.1, bike ? '#788b82' : '#cdc4b5', h),
    )
  for (const r of city.roads) {
    const approach = r.en === 'Dizengoff' && r.p[0][1] === -25.31
    const radius = r.w / 2
    for (const [x, z] of r.p) {
      const pos = (a: number) => [x + radius * Math.cos(a), z + radius * Math.sin(a)]
      for (let i = 0; i < 16; i++) triangle([x, z], pos(((i + 1) * Math.PI) / 8), pos((i * Math.PI) / 8))
    }
    stretch(r.p, (x, z, h, len) => {
      const u = Math.cos(h),
        v = Math.sin(h)
      const corner = (a: number, b: number) => [x + u * a + v * b, z + v * a - u * b]
      const a = corner(-radius, -len / 2),
        b = corner(radius, -len / 2),
        c = corner(radius, len / 2),
        d = corner(-radius, len / 2)
      triangle(a, b, c)
      triangle(a, c, d)
      const usable = r.w - (r.parking ? 2.1 : 0)
      for (let lane = 1; lane < r.lanes; lane++) {
        const offset = (lane * usable) / r.lanes - radius
        for (let s = 2; s < len - 1; s += 5) {
          const [px, pz] = corner(offset, s - len / 2)
          if (approach) {
            for (const sign of [-1, 1])
              put(px + u * sign * 0.12, 0.013, pz + v * sign * 0.12, 0.105, 0.012, 2.3, '#e1c466', h)
            continue
          }
          put(px, 0.012, pz, 0.115, 0.012, Math.min(2.45, len - s), white, h)
        }
      }
      if (!approach && r.one && len > 26) {
        const [px, pz] = corner(-radius + usable * 0.5, 0)
        put(px, 0.014, pz, 0.14, 0.01, 2.1, white, h)
        for (const sign of [-1, 1])
          put(
            px + u * sign * 0.24 + v * 0.6,
            0.014,
            pz + v * sign * 0.24 - u * 0.6,
            0.14,
            0.01,
            1,
            white,
            h - sign * 0.53,
          )
      }
    })
  }
  // Paired bus lane markings and the turn into the square.
  const turn = (color: string) =>
    new T.MeshBasicMaterial({
      transparent: true,
      alphaTest: 0.35,
      map: texture(128, 256, (c) => {
        c.strokeStyle = c.fillStyle = color
        c.lineWidth = 23
        c.beginPath()
        c.moveTo(24, 256)
        c.lineTo(24, 135)
        c.quadraticCurveTo(24, 56, 86, 56)
        c.stroke()
        c.beginPath()
        c.moveTo(125, 56)
        c.lineTo(70, 1)
        c.lineTo(70, 111)
        c.fill()
      }),
    })
  const busTurn = turn('#eac960'),
    regularTurn = turn('#faf5df')
  for (const z of [68, 105])
    for (const side of [-1, 1]) {
      const x = 0.164 * z - 11 + side * 1.65
      place(details, flat, side > 0 ? regularTurn : busTurn, x, 0.024, z, 1.34, 3.2, 1, -2.975, -Math.PI / 2)
    }
  for (const z of [55, 89]) put(0.164 * z - 12.65, 0.018, z, 1.15, 0.01, 1.15, '#e6c963', 0.62)
  const asphalt = new T.BufferGeometry()
  asphalt.setAttribute('position', new T.Float32BufferAttribute(pavement, 3))
  asphalt.computeVertexNormals()
  ground.add(new T.Mesh(asphalt, road))
  for (const [x, z, h] of layout.parking) {
    const width = h > 1 ? 2.94 : 2.16
    const len = h > 1 ? 4.64 : 5.94
    put(x, -0.023, z, width, 0.04, len, '#777773', h)
    put(x + (Math.cos(h) * width) / 2, 0.001, z + (Math.sin(h) * width) / 2, 0.07, 0.014, len, white, h)
  }
  for (const p of city.curbs)
    stretch(p, (x, z, h, len) => {
      const n = Math.max(1, Math.round(len))
      const bay = Math.abs((x + 300.7) * 0.873 + (z + 809) * 0.487)
      if (Math.abs(bay - 1.95) < 0.2 && Math.abs(z + 809) < 73) return
      const plain = z > 28 && z < 122 && Math.abs(x - (0.164 * z - 11)) < 5
      const color = plain ? '#aaa59a' : random() < 0.54 ? '#b23a30' : '#26649a'
      for (let i = 0; i < n; i++) {
        const s = ((i + 0.5) * len) / n - len / 2
        put(
          x + s * Math.sin(h),
          0.04,
          z - s * Math.cos(h),
          0.17,
          0.2,
          len / n + 0.01,
          !plain && i % 2 ? white : color,
          h,
        )
      }
    })
  for (const b of barriers) put(b.x, 0.45, b.z, 0.26, 0.95, b.length, '#b09a78', b.heading)
  const signs = makeSigns()
  const limits = new Map<number, T.Material>()
  function post(x: number, z: number, h: number, surface: T.Material) {
    const spot = locate('crossing', x, z, h, 0.75, 0.2)
    if (!spot) return
    ;[x, z] = spot
    put(x, 1.17, z, 0.045, 2.47, 0.045, steel, 0, cylinder)
    put(x - 0.06 * Math.sin(h), 2.31, z + 0.06 * Math.cos(h), 0.73, 0.73, 1, 'white', h, flat, surface)
  }
  // The imported boulevard runs beyond the built-up area. Line the approach
  // with planted verges and mark the transition in both directions.
  const h = Math.PI / 2 + .091
  const planting = randomStream(724)
  for (const side of [-1, 1]) {
    const along = (meters: number, lateral: number) => [
      boulevard.x - meters * Math.sin(h) + side * lateral * Math.cos(h),
      boulevard.z + meters * Math.cos(h) + side * lateral * Math.sin(h),
    ] as const
    const [cx, cz] = along(125, 35)
    put(cx, -.055, cz, 54, .06, 242, '#869953', h)
    for (let i = 0; i < 64; i++) {
      const [x, z] = along(10 + planting() * 226, 13 + planting() * 45)
      const height = 3 + planting() * 6
      put(x, height / 2, z, .18, height, .18, '#685744', 0, cylinder)
      put(x, height, z, 2.8, height * .53, 2.8, green[i % green.length], i, leaf, leaves)
    }
    const east = side > 0
    const face = east ? h : h + Math.PI
    const [x, z] = along(east ? 26 : 6, 5.6)
    const board = material('white')
    board.map = texture(768, 320, c => {
      c.fillStyle = '#125543'
      c.fillRect(0, 0, 768, 320)
      c.strokeStyle = c.fillStyle = '#fffdf0'
      c.lineWidth = 9
      c.strokeRect(10, 10, 748, 300)
      c.textAlign = 'center'
      c.font = 'bold 102px Arial'
      c.fillText(east ? 'רובע הזית' : 'תל אביב', 384, 135)
      c.font = 'bold 86px Arial'
      c.fillText(east ? 'Olive Quarter' : 'Tel Aviv', 384, 248)
    })
    put(x, 1.53, z, .075, 3.06, .075, steel, 0, cylinder)
    put(x, 3.05, z, 3.6, 1.5, .08, steel, face)
    put(x - .05 * Math.sin(face), 3.05, z + .05 * Math.cos(face), 3.6, 1.5, 1, 'white', face, flat, board)
  }
  const marked = new Set<string>()
  for (const e of city.crossings) {
    const [j, x, z] = e,
      h = orientation(e)
    const road = city.roads[j]
    const node = x + ',' + z
    if (marked.has(node)) continue
    marked.add(node)
    for (const a of road.one ? [h] : [h, h + Math.PI]) {
      const dist = road.w / 2 + 0.56
      post(x + dist * Math.cos(a) - 2 * Math.sin(a), z + dist * Math.sin(a) + 2 * Math.cos(a), a, signs.crossing)
    }
    const count = Math.floor(road.w / 0.79)
    for (let k = 0; k < count; k++) {
      const d = (k - (count - 1) / 2) * 0.79
      put(x + d * Math.cos(h), 0.025, z + d * Math.sin(h), 0.43, 0.012, 3.7, white, h)
    }
  }
  const retailDisplays = [display('clothes'), display('retail'), display('food')]
  const walls = new Map<string, { pos: number[]; uv: number[]; colors: number[] }>()
  const commercial = addFrontages(put, locate)
  for (const [id, { p, h }] of city.blocks.entries()) {
    const [x, z] = p[0]
    const k = Math.floor(x / 80) + '/' + Math.floor(z / 80)
    if (!walls.has(k)) walls.set(k, { pos: [], uv: [], colors: [] })
    const { pos, uv, colors } = walls.get(k)!
    const color =
        Math.hypot(x + 437, z - 982) < 35
          ? '#c4834b'
          : Math.hypot(x + 537, z - 602) < 33
            ? '#d2b99f'
            : Math.hypot(x + 197, z + 1074) < 40
              ? '#f4f0e6'
              : pick(plaster),
      floors = Math.max(1, Math.round(h / 3.25))
    const face = new T.Color(color)
    const corners = p.map(([x, z]) => new T.Vector2(x, z))
    for (const tri of T.ShapeUtils.triangulateShape(corners, []))
      for (const i of tri) {
        pos.push(p[i][0], h, p[i][1])
        uv.push(0, 0)
        colors.push(face.r, face.g, face.b)
      }
    const side = T.ShapeUtils.isClockWise(corners) ? 1 : -1
    for (let i = 0; i < p.length; i++) {
      const [a, b] = p[i],
        [c, d] = p[(i + 1) % p.length]
      const length = Math.hypot(c - a, d - b)
      if (length < 0.01) continue
      for (const [s, t] of [
        [0, 0],
        [0, 1],
        [1, 1],
        [0, 0],
        [1, 1],
        [1, 0],
      ]) {
        pos.push(s ? c : a, t ? h : -0.1, s ? d : b)
        uv.push(length < 2 ? 0 : (s * Math.max(1, Math.round(length / 3.4))) / 4, (t * floors) / 2)
        colors.push(face.r, face.g, face.b)
      }
      if (length < 6 || floors < 2) continue
      const angle = Math.atan2(d - b, c - a),
        u = -Math.sin(angle) * side,
        v = Math.cos(angle) * side
      const mx = (a + c) / 2,
        mz = (b + d) / 2
      put(mx, h - 0.12, mz, length, 0.32, 0.42, color, angle)
      // Continuous glazing and recessed shop divisions along the square and its approaches.
      const square = Math.hypot(mx - 18.5, mz - 167) < 72
      const retail =
        commercial.has(id + '/' + i) || square || (Math.abs(mx - (mz * 0.16 - 11)) < 24 && mz > -240 && mz < 340)
      if (retail) {
        put(mx + u * 0.07, 1.36, mz + v * 0.07, length, 2.88, 0.18, '#344750', angle)
        const panes = Math.max(1, Math.round(length / 5.8))
        for (let n = 0; n < panes; n++) {
          const dx = length * ((n + 0.5) / panes - 0.5)
          put(
            mx + u * 0.17 + dx * Math.cos(angle),
            1.47,
            mz + v * 0.17 + dx * Math.sin(angle),
            length / panes - 0.01,
            2.6,
            1,
            '#c5ced3',
            angle,
            flat,
            retailDisplays[(n + i) % 3],
          )
        }
        put(mx + u * 0.33, 2.91, mz + v * 0.33, length, 0.27, 0.79, color, angle)
        put(mx + u * 0.22, 0.22, mz + v * 0.22, length, 0.45, 0.36, '#949189', angle)
        const bays = Math.ceil(length / 2.25)
        for (let n = 0; n <= bays; n++) {
          const dx = length * (n / bays - 0.5)
          put(
            mx + u * 0.21 + dx * Math.cos(angle),
            1.38,
            mz + v * 0.21 + dx * Math.sin(angle),
            n % 3 ? 0.09 : 0.38,
            2.88,
            0.28,
            n % 3 ? dark : color,
            angle,
          )
        }
      }
      if (square || retail || random() < 0.6)
        for (let f = 1; f < Math.min(10, floors); f++) {
          const y = (h * f) / floors
          const width = square || retail ? length : Math.min(length * 0.8, 9)
          put(mx + u * 0.55, y, mz + v * 0.55, width, 0.24, 1.25, color, angle)
          put(mx + u * 1.1, y + 0.5, mz + v * 1.1, width, 0.85, 0.12, color, angle)
          put(mx + u * 1.1, y + 0.99, mz + v * 1.1, width, 0.06, 0.1, dark, angle)
          for (const sign of [-1, 1])
            put(
              mx + u * 0.55 + sign * Math.cos(angle) * (width / 2 - 0.06),
              y + 0.5,
              mz + v * 0.55 + sign * Math.sin(angle) * (width / 2 - 0.06),
              0.12,
              0.85,
              1.15,
              color,
              angle,
            )
        }
      if (Math.hypot(mx + 124, mz + 125) < 40) {
        for (let f = 1; f < floors; f++)
          for (let dx = -length / 2; dx < length / 2; dx += 0.24)
            put(
              mx + u * 1.17 + dx * Math.cos(angle),
              (h * f) / floors + 0.56,
              mz + v * 1.17 + dx * Math.sin(angle),
              0.036,
              0.87,
              0.036,
              dark,
              angle,
            )
      }
      if (random() < 0.42) {
        put(mx + u * 0.27, 2.7, mz + v * 0.27, 0.95, 0.61, 0.52, '#aaa99e', angle)
        put(mx + u * 0.55, 2.7, mz + v * 0.55, 0.52, 0.43, 0.06, steel, angle)
      }
    }
  }
  for (const { pos, uv, colors } of walls.values()) {
    const geo = new T.BufferGeometry()
    geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
    geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
    geo.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
    geo.computeVertexNormals()
    const mesh = new T.Mesh(geo, windows)
    mesh.castShadow = true
    buildings.add(mesh)
  }
  const treeTypes = new Map(layout.planting.map(([i, kind]) => [Number(i), kind]))
  for (const [index, [px, pz]] of city.trees.entries()) {
    const kind = treeTypes.get(index)
    if (kind && kind !== 'large') continue
    if (pz > 45 && pz < 124 && Math.abs(px - (0.164 * pz - 11)) < 5) continue
    const spot = locate('tree', px, pz, 0, 0.33, 0.33)
    if (!spot) continue
    const [x, z] = spot
    const h = (kind ? 6 : 4.8) + random() * 3.3
    put(x, h * 0.4, z, 0.16, h * 0.82, 0.16, '#635544', 0, cylinder)
    for (let j = 0; j < 5; j++) {
      const a = j * 2.4 + random() * 0.45,
        r = j ? 1.2 + random() : 0
      put(
        x + Math.cos(a) * r,
        h + (j ? random() - 0.7 : 1.57),
        z + Math.sin(a) * r,
        (kind ? 2.5 : 1.6) + random(),
        1.57 + random() * 0.5,
        kind ? 2.8 : 1.95,
        pick(green),
        a,
        leaf,
        leaves,
      )
    }
  }
  for (const [px, pz, h] of city.lamps) {
    const spot = locate('lamp', px, pz, 0, 0.16, 0.16)
    if (!spot) continue
    const [x, z] = spot
    put(x, 3.45, z, 0.075, 7, 0.075, steel, 0, cylinder)
    put(x - Math.cos(h) * 0.78, 6.95, z - Math.sin(h) * 0.78, 1.7, 0.12, 0.16, steel, h)
    put(x - Math.cos(h) * 1.62, 6.88, z - Math.sin(h) * 1.62, 0.85, 0.18, 0.38, white, h)
  }
  for (const [px, pz] of [
    [-4, 68],
    [-0.8, 88],
    [1.4, 109],
    [14, 87],
    [18, 114],
  ]) {
    const spot = locate('tree', px, pz, 0, 0.47, 0.47)
    if (!spot) continue
    const [x, z] = spot
    put(x, 3.18, z, 0.23, 6.45, 0.23, '#60544a', 0, cylinder)
    for (let j = 0; j < 28; j++) {
      const a = j * 2.4,
        r = Math.sqrt(j / 28) * 4.1
      put(
        x + r * Math.cos(a),
        6.35 + random() * 2.2 - r * 0.31,
        z + r * Math.sin(a),
        1.6,
        1.68,
        1.8,
        pick(green),
        a,
        leaf,
        leaves,
      )
    }
  }
  const updateParking = createParking(buildings)
  const busMap = texture(128, 192, (c) => {
    c.fillStyle = '#edb831'
    c.fillRect(0, 0, 128, 192)
    c.fillStyle = '#252630'
    c.fillRect(19, 20, 90, 96)
    c.fillStyle = 'white'
    c.fillRect(27, 31, 74, 54)
    c.fillRect(29, 96, 13, 10)
    c.fillRect(86, 96, 13, 10)
    c.fillStyle = '#252630'
    c.font = 'bold 30px Arial'
    c.fillText('אוטובוס', 10, 162, 110)
  })
  const bus = new T.MeshStandardMaterial({ map: busMap })
  for (const [px, pz, j] of city.stops) {
    const spot = locate('stop', px, pz, 0, 0.46, 0.46)
    if (!spot) continue
    const [x, z] = spot
    const r = city.roads[j].p
    const [a, b] = r[0],
      [c, d] = r.at(-1)!
    const h = Math.atan2(c - a, b - d)
    put(x, 1.35, z, 0.045, 2.8, 0.045, steel, 0, cylinder)
    put(x, 2.47, z, 0.46, 0.72, 0.06, 'white', h, box, bus)
    put(x, 1.55, z, 0.36, 0.63, 0.08, white, h)
  }
  const labels = new Map<string, T.MeshStandardMaterial>()
  for (const [j, px, pz, h] of city.signs) {
    const spot = locate('sign', px, pz, h, 1.6, 0.2)
    if (!spot) continue
    const [x, z] = spot
    const r = city.roads[j]
    if (r.one) {
      put(x - 0.055 * Math.sin(h), 1.99, z + 0.055 * Math.cos(h), 0.68, 0.68, 1, 'white', h, flat, signs.oneWay)
      put(x, 1.99, z, 0.68, 0.68, 1, 'white', h + Math.PI, flat, signs.noEntry)
    } else {
      if (!limits.has(r.limit)) limits.set(r.limit, speedSign(r.limit))
      put(x - 0.055 * Math.sin(h), 1.99, z + 0.055 * Math.cos(h), 0.68, 0.68, 1, 'white', h, flat, limits.get(r.limit))
    }
    if (!labels.has(r.name)) {
      const map = texture(512, 176, (c) => {
        c.fillStyle = r.ar ? '#f5f1e9' : '#12548a'
        c.fillRect(0, 0, 512, 176)
        c.strokeStyle = r.ar ? '#373638' : '#f6f7ee'
        c.lineWidth = 5
        c.strokeRect(6, 6, 500, 164)
        c.fillStyle = r.ar ? '#252634' : 'white'
        c.textAlign = 'center'
        c.font = r.ar ? 'bold 55px Arial' : 'bold 69px Arial'
        c.fillText(r.name, 256, r.ar ? 55 : 78, 475)
        if (r.ar) {
          c.font = '39px Arial'
          c.fillText(r.ar, 256, 104, 470)
        }
        c.font = 'bold 48px Arial'
        c.fillText(r.en, 256, r.ar ? 154 : 142, 470)
      })
      labels.set(r.name, new T.MeshStandardMaterial({ map }))
    }
    put(x, 1.48, z, 0.045, 3, 0.045, steel, 0, cylinder)
    put(x, 2.68, z, 1.58, 0.55, 0.065, 'white', h, box, labels.get(r.name))
  }
  const signals = new Map<string, T.Group[]>()
  const bulbs = ['#ff3620', '#ffbb24', '#22ef93'].map((color) => new T.MeshBasicMaterial({ color }))
  const bulb = new T.SphereGeometry(0.12, 8, 6)
  for (const s of lights) {
    const { heading: h, w } = s,
      u = Math.cos(h),
      v = Math.sin(h)
    put(s.line.x, 0.035, s.line.z, s.laneWidth, 0.012, 0.28, white, h)
    const spot = locate('signal', s.x + u * (w / 2 + 0.5) - v * 3.8, s.z + v * (w / 2 + 0.5) + u * 3.8, h, 0.5, 0.55)
    if (!spot) continue
    const [x, z] = spot
    put(x, 1.83, z, 0.07, 3.7, 0.07, dark, 0, cylinder)
    put(x, 3.42, z, 0.45, 1.19, 0.3, '#202722', h)
    signals.set(
      s.id,
      bulbs.map((mat, i) => {
        const group = new T.Group()
        group.position.set(x - v * 0.16, 3.78 - i * 0.36, z + u * 0.16)
        group.add(new T.Mesh(bulb, mat))
        group.visible = false
        details.add(group)
        return group
      }),
    )
  }
  // Dizengoff Square, centered on the surveyed fountain basin.
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 6
    const u = Math.sin(a),
      v = Math.cos(a)
    const spot = locate('bench', 18.5 + u * 12, 167 + v * 12, -a, 2, 0.8)
    if (!spot) continue
    const [x, z] = spot
    for (const side of [-1, 1]) put(x + v * side * 0.69, 0.21, z - u * side * 0.69, 0.1, 0.54, 0.62, dark, -a)
    for (const offset of [-0.2, 0, 0.2]) put(x + u * offset, 0.49, z + v * offset, 1.96, 0.08, 0.18, '#996541', -a)
    put(x + u * 0.28, 0.8, z + v * 0.28, 1.96, 0.38, 0.08, '#986844', -a)
  }
  put(18.5, 0.22, 167, 8.55, 0.56, 8.55, '#d4c7ad', 0, cylinder)
  put(18.5, 0.51, 167, 8.1, 0.04, 8.1, '#509eab', 0, cylinder)
  for (let level = 0; level < 5; level++)
    for (let i = 0; i < 36; i++) {
      const a = (i * Math.PI) / 18 + level * 0.28,
        r = 2.65 - level * 0.36
      put(
        18.5 + r * Math.sin(a),
        0.93 + level * 0.71,
        167 + r * Math.cos(a),
        0.5,
        0.7,
        0.38,
        ['#df3632', '#f4bc33', '#2572a2', '#ece2cf', '#272f35'][Math.floor(i / 3 + level) % 5],
        -a,
      )
    }
  for (const { geometry, surface, transforms, colors } of tiles.values()) {
    const mesh = new T.InstancedMesh(geometry, surface, colors.length / 3)
    mesh.instanceMatrix.array.set(transforms)
    mesh.instanceColor = new T.InstancedBufferAttribute(new Float32Array(colors), 3)
    mesh.castShadow = geometry !== flat
    mesh.computeBoundingSphere()
    buildings.add(mesh)
  }
  return {
    ground,
    details,
    signals,
    setNight(night: number) {
      windows.emissive.setScalar(night * 0.055)
    },
    updateParking,
    updateMarina() {},
  }
}
