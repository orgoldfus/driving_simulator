import assert from 'node:assert/strict'
import test from 'node:test'
import * as T from 'three'
import { createMirrors, eyePoint } from '../src/view/cockpit'
import { box, cylinder, material, place } from '../src/view/geometry'
import { batchScenery, createMirrorPass, STREET_DETAIL } from '../src/view/mirrors'

function fixture() {
  const mirrors = createMirrors(new T.Group())
  const render = createMirrorPass(mirrors)
  const cabin = new T.PerspectiveCamera(56, 16 / 9, .034, 9)
  const car = new T.Object3D()
  const scene = new T.Scene()
  const sky = new T.Mesh()
  scene.add(sky)
  const frame = (yaw = 0) => {
    cabin.position.copy(eyePoint)
    cabin.position.x += Math.sin(yaw) * .053
    cabin.rotation.set(-.125, -yaw, 0, 'YXZ')
    car.updateMatrixWorld()
    const draws: number[] = []
    let target: Parameters<T.WebGLRenderer['setRenderTarget']>[0] = null
    render({
      setRenderTarget(next) { target = next },
      clear() {},
      render(_, camera) {
        const mirror = mirrors.find(m => m.camera === camera)!
        assert.equal(target, mirror.target)
        assert.ok(camera.position.equals(mirror.position.clone().applyMatrix4(car.matrixWorld)))
        assert.ok(camera.position.equals(new T.Vector3().setFromMatrixPosition(sky.matrixWorld)))
        draws.push(Math.sign(mirror.outward))
      },
    }, scene, sky, cabin, car, yaw)
    assert.equal(target, null)
    assert.equal(scene.matrixWorldAutoUpdate, true)
    return draws
  }
  return { frame, car, cabin, mirrors }
}

test('visible mirrors use the current car pose on every frame and immediately after a glance', () => {
  const { frame, car } = fixture()
  for (let i = 0; i < 60; i++) {
    car.position.z -= .15
    car.rotation.y += .01
    assert.deepEqual(frame(), [0, -1])
  }
  assert.deepEqual(frame(Math.PI / 4), [0, 1])
  assert.deepEqual(frame(-Math.PI / 4), [-1])
  assert.deepEqual(frame(2.5), [])
  assert.deepEqual(frame(), [0, -1])
})

test('a resize refreshes newly visible glass, including a partially visible side mirror', () => {
  const { frame, cabin } = fixture()
  cabin.aspect = 1.2
  cabin.updateProjectionMatrix()
  assert.deepEqual(frame(), [0, -1])
  cabin.aspect = 3.5
  cabin.updateProjectionMatrix()
  assert.deepEqual(frame(), [0, -1, 1])
})

test('mirror scenery preserves transforms and shares lit and custom objects with the windshield', () => {
  const { mirrors } = fixture()
  const driver = new T.PerspectiveCamera()
  driver.layers.enable(STREET_DETAIL)
  const tile = new T.Group()
  const building = new T.Group()
  building.position.x = 17
  tile.add(building)
  const wall = material('#be9786')
  const glass = new T.MeshStandardMaterial({ emissive: '#ffddee', emissiveIntensity: 0 })
  const trim = material('#444444')
  const custom = material('#228833')
  place(building, box, wall, 2, 5, 0, 8, 10, 8)
  place(building, box, glass, 0, 5, 4, 1, 2, .1)
  place(building, cylinder, trim, 0, 2, 0, .03, 1, .03)
  place(building, box, custom, 0, 1, 0, 1, 1, 1)
  place(building, new T.ConeGeometry(), custom, 0, 2, 0, 1, 1, 1)
  batchScenery(tile, new Set([trim]))
  const visible = (camera: T.Camera) => tile.children.filter(child => child.layers.test(camera.layers)) as T.Mesh[]
  assert.deepEqual(visible(driver).map(mesh => mesh.material), [wall, glass, trim, custom])
  const reflected = visible(mirrors[0].camera)
  assert.deepEqual(reflected.filter(m => !(m instanceof T.InstancedMesh)).map(m => m.material), [glass, custom])
  const proxy = reflected.find(m => m instanceof T.InstancedMesh)!
  const matrix = new T.Matrix4()
  proxy.getMatrixAt(0, matrix)
  assert.equal(proxy.count, 1)
  assert.equal(matrix.elements[12], 19)
})
