// Exercise the real placement calls without WebGL. Only canvas painting is stubbed.
import * as T from 'three'
import { anchorKey, placeFixture } from '../src/view/city-placement.ts'
import { city, orientation, parked } from '../src/content/tel-aviv.ts'
const ctx = new Proxy({}, { get: () => () => ctx })
globalThis.Path2D = class {
  constructor() {
    return ctx
  }
}
globalThis.document = { createElement: () => ({ getContext: () => ctx }) }
const { createTelAviv } = await import('../src/view/tel-aviv.ts')
const scene = new T.Scene()
const fixtures = [],
  fixed = []
const verify = process.argv.includes('--verify')
createTelAviv(scene, new T.MeshBasicMaterial(), (kind, x, z, a, w, d) => {
  const point = verify ? placeFixture(kind, x, z, a, w, d) : [x, z]
  if (point) fixtures.push([anchorKey(kind, x, z), kind, ...point, a, w, d])
  return null
})
// Include static shop displays, garden walls, columns, the fountain and
// other low geometry that isn't a movable fixture. Exclude paint and curbs.
const matrix = new T.Matrix4(),
  size = new T.Vector3()
scene.traverse((mesh) => {
  if (!mesh.isInstancedMesh || !mesh.count) return
  const g = mesh.geometry
  if (!g.boundingBox) g.computeBoundingBox()
  g.boundingBox.getSize(size)
  for (let i = 0; i < mesh.count; i++) {
    mesh.getMatrixAt(i, matrix)
    const e = matrix.elements,
      x = e[12],
      y = e[13],
      z = e[14]
    const low = y - (size.y * e[5]) / 2
    if (low > 2.3 || y + (size.y * e[5]) / 2 < 0.17 || x <= -799.99 || x >= 1099.99 || Math.abs(z) >= 1139.99) continue
    const w = size.x * Math.hypot(e[0], e[2]),
      d = size.z * Math.hypot(e[8], e[10])
    if (w < 0.001 || d < 0.001) continue
    fixed.push([x, z, Math.atan2(e[2], e[0]), w, d, g.type, low])
  }
})
console.log(
  JSON.stringify({
    fixtures,
    fixed,
    parked: parked.map((p) => [p.x, p.z, p.heading]),
    crossings: city.crossings.map((e) => [...e, orientation(e)]),
    paths: city.paths,
    walks: city.walks.map((w) => w.p),
  }),
)
