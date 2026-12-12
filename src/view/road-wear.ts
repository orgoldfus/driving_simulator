import * as T from 'three'
import { flat, place, randomStream, texture } from './geometry'

// A translucent, metre-scaled layer keeps the wet-road reflections underneath.
function wear(seed: number) {
  const random = randomStream(seed)
  const map = texture(512, 1536, ctx => {
    ctx.scale(64, 64)
    for (const x of [0, 1.3, 2.74, 5.26, 6.7, 8]) {
      const edge = x === 0 || x === 8
      const fade = ctx.createLinearGradient(x - .48, 0, x + .48, 0)
      fade.addColorStop(0, '#221d1800')
      fade.addColorStop(.5, edge ? '#261e185c' : '#1e1e201e')
      fade.addColorStop(1, '#221d1800')
      ctx.fillStyle = fade
      ctx.fillRect(x - .48, 0, .96, 24)
    }
    ctx.strokeStyle = '#1a171563'
    for (let i = 0; i < 9; i++) {
      let x = random() * 8
      let y = random() * 24
      const angle = random() * Math.PI * 2
      ctx.lineWidth = .012 + random() * .019
      ctx.beginPath()
      ctx.moveTo(x, y)
      for (let j = 0; j < 16; j++) {
        x += Math.cos(angle) * .12 + (random() - .5) * .22
        y += Math.sin(angle) * .12 + (random() - .5) * .22
        ctx.lineTo(x, y)
        if (random() < .12) {
          ctx.lineTo(x + random() - .5, y + random() - .5)
          ctx.moveTo(x, y)
        }
      }
      ctx.stroke()
    }
    for (let i = 0; i < seed % 3; i++) {
      ctx.save()
      ctx.translate(.4 + random() * 5.8, 1 + random() * 18)
      ctx.rotate((random() - .5) * .13)
      ctx.fillStyle = '#22202543'
      ctx.lineWidth = .026
      const width = .42 + random() * 1.38
      const length = 1 + random() * 3
      ctx.fillRect(0, 0, width, length)
      ctx.strokeRect(0, 0, width, length)
      ctx.restore()
    }
    if (seed % 2) {
      ctx.translate(1.1 + random() * 5.8, 4 + random() * 16)
      for (const r of [.41, .33, .28]) {
        ctx.beginPath()
        ctx.arc(0, 0, r, 0, Math.PI * 2)
        ctx.fillStyle = '#28242147'
        ctx.fill()
        ctx.lineWidth = .03
        ctx.stroke()
      }
      for (let i = -3; i <= 3; i++) {
        ctx.fillStyle = '#17171580'
        ctx.fillRect(-.15, i * .063, .30, .027)
      }
    }
  })
  map.anisotropy = 4
  return new T.MeshBasicMaterial({ map, transparent: true, depthWrite: false })
}

const surfaces = Array.from({ length: 6 }, (_, i) => wear(1225 + i))
export function roadWear(group: T.Group, x: number, z: number, yaw: number, width: number, length: number, seed: number) {
  const count = Math.max(1, Math.round(length / 24))
  const span = length / count
  for (let i = 0; i < count; i++) {
    const along = (i + .5) * span
    const surface = surfaces[(Math.floor(seed) + i * 5) % surfaces.length]
    place(group, flat, surface, x + Math.sin(yaw) * along, .0265, z + Math.cos(yaw) * along,
      width, span, 1, yaw, -Math.PI / 2)
  }
}
