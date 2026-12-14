import type { Placement } from './city-placement'
import survey from '../content/street-details.json'
import layout from '../content/street-fronts.json'
import * as T from 'three'
import { city } from '../content/tel-aviv'
import { box, cylinder, flat, texture } from './geometry'
import { streetGlass } from './surfaces'

type Put = (
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
  color: string,
  angle?: number,
  geometry?: T.BufferGeometry,
  surface?: T.Material,
) => void

// Original graphic motifs keyed to the colors, scale and surface of the photo references.
function wallArt(kind: string) {
  const map = texture(512, 320, (c) => {
    const cinema = kind === 'cinema'
    const shutter = kind === 'shutter'
    c.fillStyle = cinema
      ? '#333138'
      : shutter
        ? '#393939'
        : kind === 'orange'
          ? '#cd7041'
          : kind === 'checker'
            ? '#24292e'
            : '#c2b8a5'
    c.fillRect(0, 0, 512, 320)
    if (cinema) {
      c.textAlign = 'center'
      c.font = 'bold 84px sans-serif'
      c.shadowColor = '#3382ff'
      c.shadowBlur = 28
      c.fillStyle = '#97beff'
      c.fillText('H O T E L', 256, 132)
      c.fillText('C I N E M A', 256, 235)
      return
    }
    if (kind === 'fruit' || kind === 'lemon') {
      c.fillStyle = kind === 'fruit' ? '#574454' : '#d3c7b4'
      c.fillRect(0, 0, 512, 320)
      c.lineWidth = 6
      c.strokeStyle = '#26252a'
      for (const x of [152, 352]) {
        c.save()
        c.translate(x, 161)
        c.rotate((x - 250) / 184)
        c.fillStyle = kind === 'fruit' ? '#5b968f' : '#edd256'
        c.beginPath()
        c.ellipse(0, 20, 79, 103, 0, 0, 7)
        c.fill()
        c.stroke()
        c.fillStyle = '#547939'
        c.beginPath()
        c.ellipse(28, -85, 55, 21, -0.6, 0, 7)
        c.fill()
        c.stroke()
        for (const dx of [-26, 26]) {
          c.fillStyle = '#252427'
          c.beginPath()
          c.arc(dx, 2, 8, 0, 7)
          c.fill()
        }
        c.beginPath()
        c.arc(0, 16, 39, 0.2, 2.9)
        c.stroke()
        c.restore()
      }
      return
    }
    if (['scroll', 'ribbon', 'ink', 'sketch'].includes(kind)) {
      c.lineCap = 'round'
      for (let i = 0; i < 9; i++) {
        c.strokeStyle = kind === 'scroll' ? (i % 2 ? '#a93223' : '#a57834') : '#292227'
        c.lineWidth = kind === 'sketch' ? 1.2 : 4
        c.beginPath()
        for (let j = 0; j < 150; j++) {
          const t = (j / 150) * Math.PI * 2
          c.lineTo(256 + 202 * Math.sin(t + i * 0.039), 160 + 114 * Math.cos(3 * t + 0.01 * i) + i * 3)
        }
        c.stroke()
      }
      c.fillStyle = '#e1ccb8'
      c.beginPath()
      c.ellipse(256, 164, 72, 34, 0, 0, 7)
      c.fill()
      c.stroke()
      c.fillStyle = '#27232a'
      c.beginPath()
      c.arc(256, 164, 26, 0, 7)
      c.fill()
      return
    }
    if (shutter) {
      c.lineJoin = 'round'
      for (let i = 0; i < 3; i++) {
        c.save()
        c.translate(87 + i * 167, i === 1 ? 105 : 140)
        c.rotate(0.16 * (i - 1))
        const form = new Path2D(
          'M-80 162 Q-75 96 -34 72 L-55 -9 -80 -75 -22 -48 Q0 -58 19 -47 L74 -78 56 -9 36 64 Q77 84 80 162Z',
        )
        c.lineWidth = 15
        c.strokeStyle = '#eee9d2'
        c.stroke(form)
        c.fillStyle = ['#d76024', '#348245', '#e6e1d6'][i]
        c.fill(form)
        c.lineWidth = 6
        c.strokeStyle = '#15171b'
        c.stroke(form)
        c.fillStyle = '#212126'
        for (const side of [-1, 1]) {
          c.beginPath()
          c.ellipse(side * 26, 0, 21, 15, side * -0.24, 0, 7)
          c.fill()
          c.strokeStyle = '#f3e9c6'
          c.lineWidth = 3
          c.beginPath()
          c.moveTo(side * 12, -2)
          c.lineTo(side * 27, -7)
          c.stroke()
          c.strokeStyle = '#101415'
          c.beginPath()
          c.moveTo(side * 10, 29)
          c.lineTo(side * 68, 23)
          c.moveTo(side * 10, 35)
          c.lineTo(side * 63, 44)
          c.stroke()
        }
        c.fill(new Path2D('M-14 16L14 16L0 31Z'))
        c.stroke(new Path2D('M0 31Q-12 52 -27 40M0 31Q8 51 26 40M-40 67Q0 90 39 66'))
        for (let j = 0; j < 4; j++) c.fillRect(-45, 95 + 14 * j, 89, 6)
        c.restore()
      }
    } else if (kind === 'script') {
      c.fillStyle = '#252223'
      c.font = 'italic bold 70px serif'
      c.textAlign = 'center'
      c.rotate(-0.08)
      c.fillText('עיר של', 210, 122)
      c.fillText('חלומות', 252, 213)
      c.strokeStyle = '#199eb1'
      c.lineWidth = 14
      c.beginPath()
      c.moveTo(50, 300)
      c.quadraticCurveTo(220, 230, 420, 303)
      c.stroke()
    } else if (['orange', 'corner', 'wild', 'block'].includes(kind)) {
      const colors = kind === 'wild' ? ['#fafafa', '#a12153', '#30565b'] : ['#ffbf34', '#1a7986', '#ae3959']
      c.lineJoin = 'round'
      for (let i = 0; i < 6; i++) {
        c.save()
        c.translate(55 + 74 * i, 146 + 26 * Math.sin(i * 5))
        c.rotate(0.36 * Math.cos(i))
        c.beginPath()
        for (const [x, y] of [
          [-65, -89],
          [48, -50],
          [18, 0],
          [84, 44],
          [-50, 102],
          [-9, 30],
          [-47, 11],
        ])
          c.lineTo(x, y)
        c.closePath()
        c.strokeStyle = '#f9f1ce'
        c.lineWidth = 20
        c.stroke()
        c.strokeStyle = '#262033'
        c.lineWidth = 12
        c.stroke()
        c.fillStyle = colors[i % 3]
        c.fill()
        c.strokeStyle = '#222733'
        c.lineWidth = 4
        c.strokeRect(-20, -23, 17, 43)
        c.restore()
      }
    } else {
      for (let i = 0; i < 3; i++) {
        c.save()
        c.translate(90 + i * 165, 134 + 38 * Math.cos(i * 3))
        c.rotate(0.2 * (i - 1))
        c.lineWidth = 8
        c.strokeStyle = '#34312e'
        c.fillStyle =
          kind === 'figures' ? ['#c23155', '#ffeaae', '#22796b'][i] : kind === 'checker' ? '#b04459' : '#dbd4bc'
        c.beginPath()
        c.moveTo(-68, 135)
        c.lineTo(-38, 31)
        c.lineTo(-63, -71)
        c.lineTo(56, -58)
        c.lineTo(39, 44)
        c.lineTo(76, 135)
        c.closePath()
        c.fill()
        c.stroke()
        c.fillStyle = '#1c2020'
        for (const x of [-23, 23]) {
          c.beginPath()
          c.ellipse(x, -21, 9, 13, 0, 0, 7)
          c.fill()
        }
        c.beginPath()
        c.arc(0, 4, 23, 0, Math.PI)
        c.stroke()
        c.restore()
      }
    }
    if (shutter)
      for (let y = 0; y < 320; y += 6) {
        c.fillStyle = '#0006'
        c.fillRect(0, y, 512, 2)
      }
  })
  return new T.MeshStandardMaterial({ map, emissiveMap: map, emissive: kind === 'cinema' ? 0x7788ff : 0x111111 })
}

export function display(kind: string) {
  const map = texture(512, 256, (c) => {
    c.fillStyle = '#282725'
    c.fillRect(0, 0, 512, 256)
    for (let row = 0; row < 4; row++) {
      c.fillStyle = '#87715a'
      c.fillRect(0, 65 + row * 49, 512, 5)
      for (let col = 0; col < 28; col++) {
        const x = col * 18 + 3,
          y = 65 + row * 49
        c.fillStyle = ['#735741', '#bc9d6d', '#494b38', '#a25f41', '#ddd2ba', '#b2ad7c'][
          (col * 7 + row * 5 + Math.floor(col / 4)) % 6
        ]
        if (kind === 'clothes') {
          if (row || col % 4) continue
          c.fillRect(x + 6, 27, 44, 151)
          c.fillRect(x, 31, 56, 50)
        } else if (kind === 'food') {
          c.fillRect(x, y - 19, 10, 19)
          c.fillRect(x + 3, y - 28, 4, 11)
        } else c.fillRect(x, y - 32 + (col % 7), 15, 32 - (col % 7))
      }
    }
    for (let x = 48; x < 512; x += 105) {
      c.fillStyle = '#ffdfab'
      c.shadowBlur = 18
      c.shadowColor = '#ffd37c'
      c.fillRect(x, 10, 39, 5)
    }
    c.shadowBlur = 0
    c.fillStyle = '#93bac036'
    c.fillRect(0, 0, 512, 256)
  })
  const mat = new T.MeshStandardMaterial({ map, roughness: 0.21, emissiveMap: map, emissive: 0x655444 })
  streetGlass(mat)
  return mat
}

export function addFrontages(put: Put, locate: Placement) {
  const windows = { food: display('food'), clothes: display('clothes'), retail: display('retail') }
  const cone = new T.CylinderGeometry(0.09, 1, 0.31, 12)
  const tire = new T.TorusGeometry(0.31, 0.029, 5, 20)
  const scooterTire = new T.TorusGeometry(0.225, 0.072, 7, 20)
  const hub = new T.CircleGeometry(0.144, 14)
  const canopy = new T.IcosahedronGeometry(1, 1)
  function frame(x: number, z: number, a: number) {
    const u = Math.cos(a),
      v = Math.sin(a)
    return (
      dx: number,
      y: number,
      dz: number,
      w: number,
      h: number,
      d: number,
      color: string,
      g: T.BufferGeometry = box,
      m?: T.Material,
    ) => put(x + u * dx - v * dz, y, z + v * dx + u * dz, w, h, d, color, a, g, m)
  }
  function bench(x: number, z: number, a: number) {
    const spot = locate('bench', x, z, a, 1.9, 0.55)
    if (!spot) return
    ;[x, z] = spot
    const at = frame(x, z, a)
    for (const sign of [-1, 1]) at(sign * 0.69, 0.24, 0, 0.074, 0.58, 0.45, '#363839')
    for (let n = 0; n < 4; n++) at(0, 0.46, n * 0.12 - 0.18, 1.85, 0.07, 0.105, '#956343')
    for (let n = 0; n < 3; n++) at(0, 0.61 + n * 0.14, -0.22, 1.85, 0.12, 0.058, '#94603f')
  }
  function bike(x: number, z: number, a: number, scooter = false) {
    const spot = locate('bike', x, z, a, 1.85, 0.61)
    if (!spot) return
    ;[x, z] = spot
    const at = frame(x, z, a)
    for (const s of [-1, 1]) {
      at(s * 0.565, 0.28, 0, 1, 1, 1, '#292b2b', scooter ? scooterTire : tire)
      if (scooter) at(s * 0.565, 0.28, 0, 1, 1, 1, '#868a8a', hub)
      else at(s * 0.565, 0.28, 0, 0.06, 0.06, 0.07, '#91908a')
    }
    at(0, 0.38, 0, 1.2, 0.061, 0.06, '#445b5d')
    at(0.1, 0.67, 0, 0.88, 0.044, 0.05, '#424b51')
    at(0.54, 0.66, 0, 0.05, 0.8, 0.05, '#292d2d')
    at(0.49, 1.04, 0, 0.087, 0.05, 0.57, '#343636')
    at(-0.32, 0.63, 0, 0.04, 0.36, 0.04, '#343636')
    at(-0.32, 0.83, 0, 0.25, 0.065, 0.16, '#2e2c2a')
    if (scooter) {
      at(-0.31, 0.57, 0, 1, 0.41, 0.51, '#414953')
      at(-0.29, 0.82, 0, 0.91, 0.12, 0.49, '#282729')
      at(0.51, 0.72, 0, 0.26, 0.53, 0.46, '#343940')
      at(-0.68, 1, 0, 0.54, 0.32, 0.55, '#303439')
      at(-0.83, 0.57, 0, 0.035, 0.15, 0.31, '#e8b92f')
      at(0.65, 0.91, 0, 0.051, 0.13, 0.25, '#dfded0')
    }
  }
  function pot(x: number, z: number) {
    const spot = locate('pot', x, z, 0, 0.96, 0.96)
    if (!spot) return
    ;[x, z] = spot
    put(x, 0.26, z, 0.32, 0.56, 0.32, '#896346', 0, cylinder)
    put(x, 0.75, z, 0.48, 0.49, 0.45, '#4d6d38', 0, canopy)
  }
  function cafe(x: number, z: number, a: number, color: string) {
    const spot = locate('cafe', x, z, a, 2.98, 2.98)
    if (!spot) return
    ;[x, z] = spot
    const at = frame(x, z, a)
    at(0, 1.22, 0, 0.035, 2.54, 0.035, '#67615a', cylinder)
    at(0, 2.53, 0, 1.48, 1, 1.48, color, cone)
    at(0, 2.35, 0, 1.48, 0.079, 1.48, '#e2d4b7', cylinder)
    at(0, 0.79, 0, 1.1, 0.079, 0.69, '#ad7951')
    for (const side of [-1, 1]) {
      at(0.8 * side, 0.48, 0, 0.43, 0.066, 0.44, '#3d3a34')
      at(0.99 * side, 0.73, 0, 0.046, 0.52, 0.44, '#47433b')
      for (const leg of [-1, 1]) at(0.8 * side, 0.21, 0.18 * leg, 0.06, 0.49, 0.05, '#333635')
    }
  }
  for (const {
    p: [x, z],
    kind,
    angle,
  } of city.furniture) {
    if (kind === 'bench') bench(x, z, angle)
    else if (kind === 'bicycle_parking') bike(x, z, angle)
    else {
      const spot = locate('bin', x, z, 0, 0.55, 0.55)
      if (spot) put(spot[0], 0.46, spot[1], 0.27, 1, 0.27, '#4a514d', 0, cylinder)
    }
  }
  for (const {
    p: [x, z],
    kind,
    angle,
    w,
  } of city.art) {
    const at = frame(x, z, angle)
    const cabinet = kind === 'cabinet'
    if (cabinet) at(0, 0.72, 0.44, 0.94, 1.5, 0.62, '#bdb6a1')
    at(
      0,
      kind === 'cinema' ? 4.65 : cabinet ? 0.72 : 1.43,
      cabinet ? 0.76 : 0.36,
      cabinet ? 0.91 : w,
      cabinet ? 1.44 : 2.77,
      1,
      'white',
      flat,
      wallArt(kind),
    )
  }
  // Theaters, street furniture and distinct planting at photographed locations.
  const habima = frame(498.2, 746, -1.325)
  habima(0, 13.3, 0.48, 55, 26.9, 1.2, '#dbd5bf')
  habima(0, 3.6, 1.21, 53, 7.3, 0.42, '#44505a')
  for (let i = -12; i <= 12; i++) habima(i * 2.14, 3.6, 1.47, 0.13, 7.4, 0.15, '#c6bca9')
  habima(0, 7.44, 2.25, 51, 0.51, 5, '#ddd7c8')
  const lettering = texture(512, 144, (c) => {
    c.fillStyle = '#f6f0eb'
    c.font = 'bold 78px Arial'
    c.textAlign = 'center'
    c.fillText('הבימה', 256, 78)
    c.font = '33px Arial'
    c.fillText('התיאטרון הלאומי', 256, 124)
  })
  habima(-13, 19, 1.11, 14, 4, 1, 'white', flat, new T.MeshBasicMaterial({ map: lettering, transparent: true }))
  const frond = new T.SphereGeometry(1, 6, 4)
  for (const [px, pz] of [
    [33, 144],
    [5, 157],
    [39, 177],
    [-365, 677],
    [900, 657],
    [912, 662],
    [926, 666],
    [938, 670],
    [948, 674],
  ]) {
    const spot = locate('palm', px, pz, 0, 0.45, 0.45)
    if (!spot) continue
    const [x, z] = spot
    put(x, 3.4, z, 0.22, 7.1, 0.22, '#79634a', 0, cylinder)
    for (let i = 0; i < 14; i++) {
      const a = i * 2.4
      for (let j = 0; j < 4; j++) {
        const d = 0.51 + j * 0.72
        put(
          x + d * Math.sin(a),
          7 + Math.sin(d * 1.22) * 0.61 + (i % 3) * 0.23,
          z - d * Math.cos(a),
          0.36,
          0.17,
          0.76,
          i % 2 ? '#758240' : '#456334',
          a,
          frond,
        )
      }
    }
  }
  for (const [x, z] of [
    [-90, -20],
    [371, 742],
    [488, 6],
    [-309, 348],
    [779, 909],
    [-437, 982],
  ]) {
    bike(x, z, 0.65, true)
    bike(x + 1.23, z, 0.65)
  }
  bench(-92, 278, 0.42)
  const shutter = city.art.find((a) => a.kind === 'shutter')!
  const bar = frame(shutter.p[0], shutter.p[1], shutter.angle)
  bar(0, 3.11, 1.39, 5, 0.19, 3.05, '#343232')
  for (const dx of [-1.6, 0, 1.6]) {
    bar(dx, 0.8, 1.75, 1.36, 0.09, 0.72, '#aa7046')
    bar(dx, 0.36, 1.75, 0.059, 0.8, 0.059, '#252528', cylinder)
    bar(dx, 2.8, 1.99, 0.014, 0.49, 0.014, '#222222', cylinder)
    bar(dx, 2.51, 1.99, 0.085, 0.16, 0.085, '#ffd671', canopy)
    for (const side of [-1, 1]) {
      bar(dx + side * 0.38, 0.44, 2.34, 0.46, 0.08, 0.45, '#222326')
      bar(dx + side * 0.38, 0.74, 2.54, 0.46, 0.61, 0.04, '#222326')
      for (const leg of [-1, 1]) bar(dx + side * 0.38 + 0.19 * leg, 0.2, 2.34, 0.05, 0.45, 0.05, '#222326')
    }
  }
  const shops = [
    ...city.shops,
    { p: [-5.59, 107.6], name: 'בוטיק', kind: 'clothes', w: 5.6, angle: -1.721, street: 'Dizengoff' },
    { p: [-11.92, 81.7], name: 'קפה', kind: 'cafe', w: 6.2, angle: -1.829, street: 'Dizengoff' },
    { p: [17.46, 108], name: ':story', kind: 'clothes', w: 8, angle: 1.394, street: 'Dizengoff' },
    { p: [14.68, 93], name: 'BRENDA', kind: 'clothes', w: 6.4, angle: 1.394, street: 'Dizengoff' },
  ]
  for (const [
    i,
    {
      p: [x, z],
      name,
      angle: a,
      kind,
      street,
      w,
    },
  ] of shops.entries()) {
    const at = frame(x, z, a)
    const food = ['cafe', 'bar', 'restaurant', 'bakery', 'fast_food'].includes(kind)
    const theme = food ? 'food' : kind === 'clothes' ? 'clothes' : 'retail'
    const color =
      street === 'J. L. Gordon' || theme === 'clothes'
        ? '#242326'
        : street === 'Marmorek'
          ? '#24614f'
          : name.includes('Mayer')
            ? '#733627'
            : ['#224c42', '#723528', '#243648', '#363636', '#91582d'][i % 5]
    at(0, 1.31, 0.12, w, 2.73, 0.3, '#28373a')
    at(0, 1.3, 0.28, w - 0.07, 2.55, 1, 'white', flat, windows[theme])
    for (let j = -2; j <= 2; j++) at(j * w * 0.24, 1.32, 0.32, 0.088, 2.7, 0.083, '#393633')
    at(0, 2.68, 0.74, w, 0.15, 1.47, color)
    at(0, 2.55, 1.43, w, 0.27, 0.094, color)
    const map = texture(512, 80, (c) => {
      c.fillStyle = color
      c.fillRect(0, 0, 512, 80)
      c.font = theme === 'clothes' ? '42px Georgia' : 'bold 54px Arial'
      c.fillStyle = '#fff3db'
      c.textAlign = 'center'
      c.fillText(name, 256, 58, 486)
    })
    at(
      0,
      3.07,
      0.21,
      w,
      0.69,
      0.51,
      'white',
      box,
      new T.MeshStandardMaterial({ map, emissiveMap: map, emissive: 0x443829 }),
    )
    if (food) {
      if (i % 2 === 0) at(0, 0.21, 0.74, w * 0.84, 0.42, 0.64, '#795744')
      for (const side of [-1, 1]) {
        at(w * 0.41 * side, 0.25, 0.71, 0.25, 0.57, 0.25, '#625748', cylinder)
        at(w * 0.41 * side, 0.73, 0.71, 0.38, 0.43, 0.37, '#456332', canopy)
        at(side * 1.24, 2.4, 1.19, 0.06, 0.17, 0.06, '#ffce87', cylinder)
      }
    }
  }
  for (const [j, x, z, a] of city.signs) {
    const r = city.roads[j]
    if (!r.major) continue
    if (r.en === 'Frishman' || r.en === 'Bograshov' || r.en === 'Ben Yehuda' || r.en === 'HaMelekh George')
      bike(x, z, a + 1.57, r.en !== 'Frishman')
    else if (r.en.includes('Sderot') || r.en === 'Ibn Gabirol') bench(x, z, a + 1.57)
  }
  // Dizengoff, Esther HaMalka to the north lip of the square.
  for (const z of [55, 70, 82, 97, 106]) {
    const x = 0.164 * z - 11
    bench(x - 4.04, z, 1.41)
    if (z === 55 || z === 97) bike(x - 4.12, z + 2, 1.42, true)
    pot(x - 6.95, z)
  }
  for (const z of [54, 57, 60, 70, 74, 84, 100, 109]) {
    const x = 0.164 * z - 11
    if (z < 80) cafe(x + 7.74, z, 1.405, z === 70 ? '#a23828' : '#ede9dc')
    else bench(x + 7.65, z, -1.735)
  }
  for (let z = 53; z < 124; z += 2.55) {
    const x = 0.164 * z - 11
    for (const side of [-1, 1]) {
      if (side < 0 && z < 110) continue
      const bx = x + (side > 0 ? 6.48 : -3.94)
      const spot = locate('bollard', bx, z, 0, 0.16, 0.16)
      if (!spot) continue
      put(spot[0], 0.32, spot[1], 0.073, 0.69, 0.073, '#676763', 0, cylinder)
      put(spot[0], 0.61, spot[1], 0.078, 0.07, 0.078, z > 111 ? '#e9b03d' : '#d8d5c8', 0, cylinder)
    }
  }
  for (const z of [50, 52, 63, 91, 115, 117]) bike(0.164 * z - 3.72, z, 1.32, z < 55)
  // The imported rings are clockwise. Local +Z points from the wall to the street.
  const retail = new Set<string>()
  const tags = [wallArt('sketch'), wallArt('ink'), wallArt('ribbon')]
  const screens = ['bars', 'shutter', 'posters', 'entry'].map((kind) => {
    const map = texture(256, 256, (c) => {
      c.fillStyle = kind === 'posters' ? '#aca698' : '#334147'
      c.fillRect(0, 0, 256, 256)
      if (kind === 'posters') {
        for (let j = 0; j < 12; j++) {
          c.save()
          c.translate((j % 4) * 64 + 5, Math.floor(j / 4) * 85 + 5)
          c.rotate(0.09 * Math.cos(j * 71))
          c.fillStyle = ['#dfd3bb', '#ce5e39', '#e8c352', '#45869a', '#dfd6bd'][j % 5]
          c.fillRect(0, 0, 58, 78)
          c.fillStyle = '#252937'
          c.font = 'bold 14px Arial'
          c.fillText(['הופעה', 'שוק', 'מוזיקה'][j % 3], 4, 18, 48)
          c.fillRect(5, 24, 48, 29)
          for (let n = 0; n < 3; n++) c.fillRect(5, 58 + 5 * n, 38, 2)
          c.restore()
        }
      } else if (kind === 'entry') {
        c.fillStyle = '#506066'
        c.fillRect(8, 6, 240, 196)
        c.fillStyle = '#819090'
        c.fillRect(8, 6, 240, 48)
        c.fillStyle = '#282d2d'
        for (const x of [65, 180]) c.fillRect(x, 0, 6, 256)
        c.fillRect(0, 55, 256, 6)
        c.fillStyle = '#d0c7b6'
        c.fillRect(159, 104, 4, 56)
        for (let j = 0; j < 8; j++) c.fillRect(13, 102 + 10 * j, 42, 7)
      } else {
        c.fillStyle = '#e4e1d7'
        if (kind === 'bars') {
          for (let x = 0; x < 256; x += 18) c.fillRect(x, 0, 4, 256)
          for (let y = 0; y < 256; y += 72) c.fillRect(0, y, 256, 6)
        } else for (let y = 0; y < 212; y += 8) c.fillRect(0, y, 256, 7)
      }
    })
    return new T.MeshStandardMaterial({ map })
  })
  const foliage = new T.IcosahedronGeometry(1, 0)
  function palm(x: number, z: number, h: number) {
    const spot = locate('palm', x, z, 0, 0.44, 0.44)
    if (!spot) return
    ;[x, z] = spot
    put(x, h / 2 - 0.04, z, 0.21, h + 0.1, 0.21, '#776047', 0, cylinder)
    for (let j = 0; j < 11; j++) {
      const a = j * 2.4
      put(
        x + 1.21 * Math.cos(a),
        h + 0.35 * (j % 3),
        z + 1.21 * Math.sin(a),
        1.75,
        0.19,
        0.49,
        j % 2 ? '#778742' : '#45652d',
        a,
        foliage,
      )
      put(
        x + 2.48 * Math.cos(a),
        h - 0.37 + 0.35 * (j % 3),
        z + 2.48 * Math.sin(a),
        0.48,
        0.62,
        0.24,
        '#536b36',
        a,
        foliage,
      )
    }
  }
  for (const [index, kind] of layout.planting) {
    const [x, z] = city.trees[Number(index)]
    if (kind === 'palm') palm(x, z, 5.8 + (Number(index) % 4) * 0.6)
    if (kind === 'cypress') {
      const spot = locate('cypress', x, z, 0, 1.55, 1.55)
      if (!spot) continue
      put(spot[0], 1, spot[1], 0.12, 2, 0.12, '#624f39', 0, cylinder)
      put(spot[0], 4.8, spot[1], 0.96, 4.6, 0.96, '#3f582c', 0, canopy)
    }
  }
  for (const [i, [x, z, a, w, k]] of layout.beds.entries()) {
    const name = city.roads[k].name
    const at = frame(x, z, a)
    at(0, -0.02, 0, 6.02, 0.02, w, '#839059')
    if (w > 5) at(0, -0.008, 0, 6.02, 0.018, 2.15, '#c7b699')
    if (name === 'אבן גבירול' || name === "ז'בוטינסקי") {
      if (i % 3 === 0) palm(x, z, 7.4)
      else if (name === "ז'בוטינסקי")
        for (let n = -2; n <= 2; n++) {
          at(n, 0.24, 0, 0.71, 0.45, 0.52, '#53713d', foliage)
          at(n, 0.62, 0, 0.34, 0.21, 0.31, i % 2 ? '#cf5972' : '#f2d9af', foliage)
        }
    } else if (w > 5 && i % 4 === 0) bench(x - Math.sin(a) * 1.65, z + Math.cos(a) * 1.65, a + Math.PI)
  }
  const profiles: Record<string, string> = survey
  for (const [id, j, k, depth, shop] of layout.fronts) {
    const road = city.roads[k]
    const name = road.name || 'Unnamed ' + k
    const p = city.blocks[id].p
    const [x, z] = p[j],
      [b, c] = p[(j + 1) % p.length]
    const mx = (x + b) / 2,
      mz = (z + c) / 2
    const seed = (id * 37 + j * 71 + k * 13) % 997
    const a = Math.atan2(c - z, b - x)
    const at = frame(mx, mz, a)
    const half = Math.min(6, Math.hypot(b - x, c - z) * 0.44)
    const profile = profiles[name]
    const details = new Set(
      (!profile || profile.startsWith('~') ? (road.major ? 'wall posts' : 'wall hedge') : profile).split(' '),
    )
    const has = (key: string) => details.has(key)
    if (Math.hypot(mx - 18.5, mz - 167) < 72 || (Math.abs(mx - (mz * 0.16 - 11)) < 24 && mz > -240 && mz < 340))
      continue
    const clinicCorner = Math.hypot(mx - 119.1, mz + 11.81) < 1
    const cafeCorner = Math.hypot(mx - 127.68, mz + 33.22) < 1
    if (clinicCorner) continue
    const commercial = cafeCorner || shop || has('shops') || (has('arcade') && name !== 'ברקוביץ')
    if (commercial) retail.add(id + '/' + j)
    if (cafeCorner) {
      at(0, 2.94, 1.15, 20, 0.2, 2.3, '#e7ddc9')
      at(2, 2.72, 2.25, 5, 0.35, 0.11, '#9f3931')
      continue
    }
    if (commercial && !shop && !has('arcade') && depth >= 1.2) {
      const canvas = ['#33455e', '#b48b58', '#435747', '#723e38', '#e2d4b8'][seed % 5]
      at(0, 2.76, 0.62, half * 1.95, 0.12, 1.16, canvas)
      at(0, 2.6, 1.14, half * 1.95, 0.24, 0.1, canvas)
      for (let n = -3; n <= 3; n++) at(n * half * 0.26, 2.6, 1.198, 0.12, 0.24, 0.024, '#eee2c6')
      if (has('tag') && seed % 3 === 0) at(0, 1.25, 0.42, 3.2, 2.46, 1, 'white', flat, tags[seed % 3])
    }
    if (has('arcade') && depth >= 1.9) {
      at(0, 3.59, depth / 2, half * 2, 0.32, depth, '#ccc4b3')
      for (const s of [-1, 1]) at(s * (half - 0.25), 1.68, depth - 0.26, 0.44, 3.52, 0.49, '#c3bbab')
    }
    if (has('glass') || has('coast')) {
      at(0, 4.85, 0.11, half * 2, 1.77, 0.19, '#4c616c')
      for (let dx = -half; dx <= half; dx += 1.95) at(dx, 4.85, 0.24, 0.07, 1.81, 0.08, '#b8b8b0')
    }
    if (!commercial) {
      at(0, 1.25, 0.12, 2.32, 2.57, 1, 'white', flat, screens[3])
      at(0, 2.62, 0.38, 2.77, 0.15, 0.86, seed % 2 ? '#cfcac0' : '#817c70')
      if (has('bars') || has('shutter')) {
        for (const s of [-1, 1])
          at(s * half * 0.68, 1.59, 0.11, 1.71, 1.53, 1, 'white', flat, screens[has('bars') ? 0 : 1])
      }
    }
    if (depth < 0.6) continue
    const side = seed % 2 ? 1 : -1
    const pos = (d: number, t: number): [number, number] => [
      mx + Math.cos(a) * d - Math.sin(a) * t,
      mz + Math.sin(a) * d + Math.cos(a) * t,
    ]
    const bins = depth >= 1.2 && has('bins') && seed % 3 === 0 && !commercial
    if (!commercial && depth >= 1.2 && (has('hedge') || has('rail') || has('wall') || has('flowers') || has('tag'))) {
      const finish = ['#c7bdab', '#dfd9cd', '#c5ab8f', '#d3cec0'][seed % 4]
      for (const s of [-1, 1]) {
        if (bins && s === side) continue
        const center = (s * (half + 1.12)) / 2,
          width = half - 1.12,
          line = depth - 0.27
        const height = has('tag') ? 1.26 : 0.49 + 0.13 * (seed % 4)
        at(center, height / 2 - 0.04, line, width, height, 0.21, finish)
        at(center, height - 0.03, line, width + 0.06, 0.08, 0.3, '#e2dbca')
        if (has('tag') && s === side)
          at(center, 0.61, line + 0.12, width * 0.92, 1.07, 1, 'white', flat, tags[seed % 3])
        if (has('rail')) {
          const iron = name === 'הרב לוי יצחק' ? '#35766a' : seed % 2 ? '#494d4a' : '#d4d2c2'
          for (const y of [0.13, 0.79]) at(center, height + y, line, width, 0.05, 0.05, iron)
          for (let t = 0.05; t < width; t += 0.51) at(s * (1.12 + t), height + 0.38, line, 0.045, 0.85, 0.045, iron)
        }
        if (has('hedge') || has('flowers')) {
          const green = ['#4b682f', '#657e3e', '#486338', '#385832'][seed % 4]
          const h = 0.42 + (seed % 5) * 0.12
          at(center, height + h * 0.48, line - 0.42, width, h, 0.73, green)
          for (let n = 0; n < 3; n++) {
            const dx = center + width * (n - 1) * 0.3
            at(dx, height + h * 0.88, line - 0.36, width * 0.25, h * 0.48, 0.52, green, foliage)
            if (has('flowers'))
              at(dx, height + h, line - 0.03, 0.38, 0.24, 0.24, seed % 2 ? '#ce4b76' : '#e8bbb5', foliage)
          }
        }
      }
    }
    if (has('posters')) at(-side * 1.81, 1.47, 0.19, 1.22, 1.64, 1, 'white', flat, screens[2])
    if (has('pot')) pot(...pos(side * 1.68, 0.56))
    if (bins) {
      for (let n = 0; n < (half > 4 ? 3 : 1); n++) {
        const dx = side * (half - 0.51 - n * 0.81)
        at(dx, 0.49, 0.51, 0.69, 0.98, 0.68, ['#42664a', '#365794', '#ce7436'][n])
        at(dx, 1, 0.51, 0.76, 0.1, 0.73, '#3e4744')
        at(dx, 0.66, 0.86, 0.32, 0.18, 0.02, '#c4c4b4')
      }
    }
    if (depth >= 1.9 && has('posts'))
      for (let dx = -half + 0.2; dx < half; dx += 1.75) {
        at(dx, 0.35, depth - 0.12, 0.077, 0.8, 0.077, '#5c6366', cylinder)
        at(dx, 0.67, depth - 0.12, 0.08, 0.052, 0.08, '#dedbd1', cylinder)
      }
    if (!commercial && (has('hedge') || has('wall') || has('rail') || has('flowers') || has('tag'))) continue
    if (depth >= 1.9 && has('bike') && seed % 3 === 1) bike(...pos(0, depth - 0.46), a, seed % 2 === 0)
    else if (depth >= 1.9 && (has('bench') || has('coast')) && seed % 2 === 0) bench(...pos(0, depth - 0.46), a)
    else if (depth >= 3.5 && has('cafe') && seed % 2 === 1) cafe(...pos(0, 1.91), a, seed % 3 ? '#e8dbc1' : '#344166')
  }
  // Looking east from Reines into Frishman, south corner of the crossing.
  cafe(118, -28.9, 0.024, '#e7dfcd')
  cafe(121.5, -28.9, 0.024, '#dbd4c3')
  bike(115, -25.5, 0.03, true)
  bike(117.3, -25.4, 0.03)
  bench(125, -25.3, 0.03)
  for (const x of [119, 121, 123, 127, 129]) {
    const spot = locate('bollard', x, -24.6, 0, 0.18, 0.18)
    if (spot) put(spot[0], 0.35, spot[1], 0.088, 0.8, 0.088, '#656765', 0, cylinder)
  }
  const clinic = frame(119.1, -11.81, -Math.PI + 0.015)
  clinic(0, 1.48, 0.23, 9, 3.1, 0.41, '#354448')
  clinic(0, 3.53, 0.44, 13, 1.42, 0.98, '#d5ccbe')
  for (let level = 1; level < 6; level++) {
    clinic(0, 3.25 * level + 2.3, 0.19, 18, 1.69, 0.36, '#4c5c67')
    for (let n = -4; n <= 4; n++) clinic(n * 2, 3.25 * level + 2.3, 0.39, 0.08, 1.72, 0.07, '#989b9c')
  }
  const clinicSign = texture(512, 96, (c) => {
    c.fillStyle = '#524e48'
    c.font = 'bold 76px Arial'
    c.textAlign = 'center'
    c.fillText('בית הרופאים', 256, 78)
  })
  clinic(0, 3.56, 0.96, 8, 1.26, 1, 'white', flat, new T.MeshStandardMaterial({ map: clinicSign, transparent: true }))
  return retail
}
