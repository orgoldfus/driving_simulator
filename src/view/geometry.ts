import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

export const box = new T.BoxGeometry()
export const cylinder = new T.CylinderGeometry(1, 1, 1, 12)
export const crown = new T.IcosahedronGeometry(1, 1)
export const flat = new T.PlaneGeometry()

export const material = (color: T.ColorRepresentation, roughness = 0.83) =>
  new T.MeshStandardMaterial({ color, roughness })

export function texture(width: number, height: number, paint: (ctx: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  paint(canvas.getContext('2d')!)
  const map = new T.CanvasTexture(canvas)
  map.colorSpace = T.SRGBColorSpace
  return map
}

export function place(
  group: T.Object3D, geometry: T.BufferGeometry, surface: T.Material, x: number, y: number, z: number,
  sx: number, sy: number, sz: number, ry = 0, rx = 0, rz = 0,
) {
  const mesh = new T.Mesh(geometry, surface)
  mesh.position.set(x, y, z)
  mesh.scale.set(sx, sy, sz)
  mesh.rotation.set(rx, ry, rz, 'YXZ')
  group.add(mesh)
  return mesh
}

export function randomStream(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
}

export function batch(group: T.Group, onBatch?: (mesh: T.Mesh<T.BufferGeometry, T.Material>, sources: T.Mesh[]) => void) {
  group.updateMatrixWorld(true)
  const entries = new Map<T.Material, T.Mesh[]>()
  group.traverse(object => {
    if (!(object instanceof T.Mesh) || Array.isArray(object.material)) return
    const list = entries.get(object.material) ?? []
    list.push(object)
    entries.set(object.material, list)
  })
  group.clear()
  for (const [surface, sources] of entries) {
    const geometries = sources.map(source => {
      const geometry = source.geometry.index ? source.geometry.toNonIndexed() : source.geometry.clone()
      return geometry.applyMatrix4(source.matrixWorld)
    })
    const merged = mergeGeometries(geometries)
    for (const geometry of geometries) geometry.dispose()
    if (!merged) continue
    const mesh = new T.Mesh(merged, surface)
    onBatch?.(mesh, sources)
    group.add(mesh)
  }
}
