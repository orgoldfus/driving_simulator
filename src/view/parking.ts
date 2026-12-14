import * as T from 'three'
import { parked } from '../content/tel-aviv'
import type { Point } from '../sim/types'
import { createVehicle, distantBody, distantGlass } from './actors'
import { material } from './geometry'
import { streetGlass } from './surfaces'

// Reuse the moving fleet's bodywork, lights, glazing, rims and trim at curbside.
// Only fill instance buffers for the blocks in view. Keep a lighter silhouette
// beyond the range where the driver can distinguish wheel spokes and mirrors.
export function createParking(scene: T.Group) {
  // Offset the digits in the plate atlas by instance, keeping the IL strip.
  const plateMap = new T.CanvasTexture(document.createElement('canvas'))
  const canvas = plateMap.image as HTMLCanvasElement
  canvas.width = 256
  canvas.height = 64 * 32
  const ctx = canvas.getContext('2d')!
  for (let i = 0; i < 32; i++) {
    const y = i * 64
    ctx.fillStyle = '#edbd30'
    ctx.fillRect(0, y, 256, 64)
    ctx.fillStyle = '#244e9b'
    ctx.fillRect(0, y, 26, 64)
    ctx.fillStyle = '#fff'
    ctx.font = 'bold 18px Arial'
    ctx.fillText('IL', 4, y + 52)
    ctx.fillStyle = '#222'
    ctx.font = 'bold 45px monospace'
    const n = String(13381257 + i * 1761793)
    ctx.fillText(n.slice(0, 3) + '-' + n.slice(3, 5) + '-' + n.slice(5), 30, y + 48, 222)
  }
  plateMap.colorSpace = T.SRGBColorSpace
  const plate = new T.MeshStandardMaterial({ map: plateMap })
  plate.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace(
      '#include <uv_vertex>',
      `#include <uv_vertex>
      vMapUv.y=(vMapUv.y+mod(floor(instanceMatrix[3].x*13.+instanceMatrix[3].z*23.),32.))/32.;`,
    )
  }
  const variants = ['hatch', 'crossover', 'saloon-ev', 'van']
  const groups = variants.map((style) => {
    const { model } = createVehicle('#ffffff', 'park-' + style, true)
    return model.children.map((child) => {
      const source = child as T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>
      if (source.material.name === 'plate') {
        source.material.map?.dispose()
        source.material.dispose()
        source.material = plate
      }
      return instances(source.geometry, source.material, 256, source.material.name === 'enamel')
    })
  })
  function instances(geometry: T.BufferGeometry, surface: T.Material, max: number, paint = false) {
    const mesh = new T.InstancedMesh(geometry, surface, max)
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    mesh.castShadow = !surface.transparent
    mesh.receiveShadow = true
    mesh.count = 0
    scene.add(mesh)
    return { mesh, paint, max }
  }
  const glass = material('#374954', 0.23)
  streetGlass(glass)
  const far = [instances(distantBody, material('white', 0.32), 1024, true), instances(distantGlass, glass, 1024)]
  const batches = [...groups.flat(), ...far]
  const matrix = new T.Matrix4(),
    color = new T.Color()
  let x = Infinity,
    z = Infinity
  return (player: Point) => {
    if (Math.hypot(x - player.x, z - player.z) < 2) return
    x = player.x
    z = player.z
    for (const { mesh } of batches) mesh.count = 0
    parked.forEach((p, i) => {
      const squared = (x - p.x) ** 2 + (z - p.z) ** 2
      if (squared > 175 ** 2) return
      const style = [0, 1, 2, 0, 2, 1, 0, 3, 1][i % 9]
      const group = squared < 52 ** 2 ? groups[style] : far
      matrix.makeRotationY(-p.heading).setPosition(p.x, 0, p.z)
      color.set(p.color)
      for (const { mesh, paint, max } of group) {
        if (mesh.count >= max) continue
        mesh.setMatrixAt(mesh.count, matrix)
        if (paint) mesh.setColorAt(mesh.count, color)
        mesh.count++
      }
    })
    for (const { mesh } of batches) {
      mesh.visible = mesh.count > 0
      if (!mesh.visible) continue
      mesh.instanceMatrix.needsUpdate = true
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
      mesh.computeBoundingSphere()
    }
  }
}
