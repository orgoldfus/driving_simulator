import * as T from 'three'
import type { Mirror } from './cockpit'
import { batch, box, crown, cylinder } from './geometry'

// Traffic, signs, lighting and roads stay on the shared default layer.
export const STREET_DETAIL = 2
const MIRROR_SCENERY = 3

export function createMirrorPass(mirrors: Mirror[]) {
  const frustum = new T.Frustum()
  const projection = new T.Matrix4()
  const aim = new T.Vector3()
  // The glass is fixed in cabin space, including during suspension travel.
  const panes = mirrors.map(mirror => {
    mirror.mesh.updateWorldMatrix(true, false)
    mirror.camera.layers.enable(MIRROR_SCENERY)
    return { mirror, bounds: new T.Box3().setFromObject(mirror.mesh, true) }
  })

  return function renderMirrors(
    renderer: Pick<T.WebGLRenderer, 'setRenderTarget' | 'clear' | 'render'>, scene: T.Scene, sky: T.Mesh,
    cockpitCamera: T.PerspectiveCamera, car: T.Object3D, yaw: number,
  ) {
    cockpitCamera.updateMatrixWorld()
    projection.multiplyMatrices(cockpitCamera.projectionMatrix, cockpitCamera.matrixWorldInverse)
    frustum.setFromProjectionMatrix(projection)
    // All exterior transforms except the sky were updated by the main pass.
    const autoUpdate = scene.matrixWorldAutoUpdate
    scene.matrixWorldAutoUpdate = false
    try {
      for (const { mirror, bounds } of panes) {
        if (!frustum.intersectsBox(bounds)) continue
        const { camera, position, outward, target } = mirror
        camera.position.copy(position).applyMatrix4(car.matrixWorld)
        aim.set(outward + yaw * .085, outward ? -.21 : -.042, 1)
        camera.lookAt(aim.applyQuaternion(car.quaternion).add(camera.position))
        sky.position.copy(camera.position)
        sky.updateMatrixWorld()
        renderer.setRenderTarget(target)
        renderer.clear()
        renderer.render(scene, camera)
      }
    } finally {
      scene.matrixWorldAutoUpdate = autoUpdate
      renderer.setRenderTarget(null)
    }
  }
}

// Group simple scenery by shape and tint each instance. Keep the original
// material batches for the windshield, the shadow map and wet-road reflections.
const shapes = new Map<T.BufferGeometry, T.BufferGeometry>([
  [box, box], [crown, new T.IcosahedronGeometry(1)], [cylinder, new T.CylinderGeometry(1, 1, 1, 6)],
])
const finish = new T.MeshStandardMaterial({ roughness: .85 })

export function batchScenery(tile: T.Group, fineDetail: ReadonlySet<T.Material>) {
  const instances = new Map<T.BufferGeometry, { matrix: T.Matrix4, color: T.Color }[]>()
  batch(tile, (mesh, sources) => {
    const surface = mesh.material
    if (fineDetail.has(surface)) {
      mesh.layers.set(STREET_DETAIL)
      return
    }
    if (!(surface instanceof T.MeshStandardMaterial) || surface.map || surface.transparent ||
      surface.emissive.getHex() || surface.side !== T.FrontSide) return
    // Replace only complete batches so custom shapes never disappear.
    if (!sources.every(source => shapes.has(source.geometry))) return
    mesh.layers.set(STREET_DETAIL)
    for (const source of sources) {
      const { x, y, z } = source.scale
      // Omit fine railing bars and trim, retaining poles and larger silhouettes.
      if (Math.max(x, y, z) < 1 && Math.min(x, y, z) < .08) continue
      const shape = shapes.get(source.geometry)!
      const list = instances.get(shape) ?? []
      list.push({ matrix: source.matrixWorld, color: surface.color })
      instances.set(shape, list)
    }
  })
  for (const [shape, sources] of instances) {
    const mesh = new T.InstancedMesh(shape, finish, sources.length)
    sources.forEach((source, i) => {
      mesh.setMatrixAt(i, source.matrix)
      mesh.setColorAt(i, source.color)
    })
    mesh.layers.set(MIRROR_SCENERY)
    tile.add(mesh)
  }
}
