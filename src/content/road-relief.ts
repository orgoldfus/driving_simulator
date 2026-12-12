// Local +Z runs along the street. Each slice describes its top face, shared by
// the tire collision shapes, the visible asphalt and passing traffic.
export const humps = [
  { x: -88, z: -48, width: 9.5 },
  { x: -88, z: 62, width: 7.5 },
  { x: -88, z: 165, width: 7.5 },
  { x: -145, z: 38, width: 6.5 },
  { x: -145, z: 102, width: 6.5 },
  { x: 104, z: 137, width: 7.5 },
  { x: 0, z: 181, width: 7.5 },
]

const halfLength = 1.85
const rise = .083
const profile = (z: number) => rise * .5 * (1 + Math.cos(Math.PI * z / halfLength))

export const humpSlices = Array.from({ length: 8 }, (_, i) => {
  const span = halfLength / 4
  const start = -halfLength + i * span
  const a = profile(start)
  const b = profile(start + span)
  return { z: start + span / 2, y: (a + b) / 2, pitch: Math.atan2(a - b, span), length: Math.hypot(span, b - a) }
})

export function roadHeight(x: number, z: number) {
  for (const hump of humps) {
    if (Math.abs(z - hump.z) < halfLength && Math.abs(x - hump.x) < hump.width / 2) return profile(z - hump.z)
  }
  return 0
}

// Shallow utility reinstatements. Some only catch one tire, others span a lane.
export const repairs = [
  { x: 2.54, z: 26.8, width: 1.12, length: 1.45, height: .015 },
  { x: -1.24, z: 53, width: 1.65, length: 3.21, height: .021 },
  { x: 1.8, z: -37, width: 3.3, length: .86, height: .018 },
  { x: -85.55, z: 20, width: 1.24, length: 1.88, height: .022 },
  { x: -89.9, z: -31, width: 2.92, length: .74, height: .014 },
  { x: 69, z: 1.2, width: 1.65, length: 1.56, height: .013 },
  { x: -41, z: 1.75, width: .94, length: 3.32, height: .019 },
  { x: 44, z: -109.7, width: 2.64, length: 1.16, height: .017 },
  { x: -61, z: 110.6, width: .94, length: 2.42, height: .018 },
  { x: 106.4, z: 65, width: 1.1, length: 2.1, height: .016 },
  { x: 102.1, z: -42, width: 3.39, length: .77, height: .018 },
  { x: -143.4, z: 81, width: 2.97, length: 1.2, height: .023 },
]
