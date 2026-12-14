import { boulevard, inDistrict, orchard } from '../content/connection'
import { createTelAviv } from './tel-aviv'
import * as T from 'three'
import { createMirrorPass, STREET_DETAIL } from './mirrors'
import { createLighting } from './lighting'
import { roadHeight } from '../content/road-relief'
import { NEIGHBORHOOD } from '../content/neighborhood'
import type { Pose, Transmission, WorldSnapshot } from '../sim/types'
import { createVehicle, createWalker } from './actors'
import { createCockpit, eyePoint } from './cockpit'
import { createNeighborhood } from './world'
import { asphalt, createAirborneRain, createRain, createSky, RAIN_LAYER } from './weather'

function angleBetween(from: number, to: number) {
  return Math.atan2(Math.sin(to - from), Math.cos(to - from))
}

function receiveStreetShadows(object: T.Object3D) {
  if (object instanceof T.Mesh && object.material.isMeshStandardMaterial) object.receiveShadow = true
}

function applyPose(model: T.Object3D, pose: Pose, previous: Pose | undefined, blend: number) {
  model.position.x = previous ? T.MathUtils.lerp(previous.x, pose.x, blend) : pose.x
  model.position.z = previous ? T.MathUtils.lerp(previous.z, pose.z, blend) : pose.z
  model.rotation.y = -(previous ? previous.heading + angleBetween(previous.heading, pose.heading) * blend : pose.heading)
}

export function createDrivingView(host: HTMLElement, transmission: Transmission = 'automatic') {
  const renderer = new T.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' })
  renderer.outputColorSpace = T.SRGBColorSpace
  renderer.setClearColor('#abb3bd', 1)
  renderer.autoClear = false
  renderer.domElement.className = 'drive-surface'
  renderer.domElement.setAttribute('aria-hidden', 'true')
  Object.assign(renderer.domElement.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', display: 'block' })
  host.append(renderer.domElement)
  const scene = new T.Scene()
  const fog = new T.FogExp2('#abb4bd', .010)
  scene.fog = fog
  const key = new T.DirectionalLight('#ffedd0', 2.05)
  key.position.set(-34, 63, -28)
  const fill = new T.HemisphereLight('#bcd7ff', '#ab9279', 2.07)
  const headlight = new T.SpotLight('#fff3de', 0, 66, .43, .61)
  const headlampOrigin = new T.Vector3(0, .68, -1.94)
  const headlampAim = new T.Vector3(.4, -.21, -28)
  scene.add(key, fill, headlight, headlight.target)
  const skyDay = new T.Color('#bcd7ff')
  const skyEvening = new T.Color('#c2c6ef')
  const skyNight = new T.Color('#7c9ac1')
  const sunDay = new T.Color('#ffedd0')
  const sunEvening = new T.Color('#ff9b50')
  const fogDay = new T.Color('#c3d3d7')
  const fogRain = new T.Color('#9aa9b6')
  const fogHaze = new T.Color('#c3b9a0')
  const fogDusk = new T.Color('#e19769')
  const fogNight = new T.Color('#23314a')
  const sky = createSky()
  scene.add(sky.sky)
  const airborneRain = createAirborneRain()
  scene.add(airborneRain.streaks)
  const asphaltMaterial = asphalt()
  const cityRoot = new T.Group(), oliveRoot = new T.Group()
  scene.add(cityRoot, oliveRoot)
  const telAviv = createTelAviv(cityRoot, asphaltMaterial.road)
  const olive = createNeighborhood(oliveRoot, asphaltMaterial.road)
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFShadowMap
  key.castShadow = true
  key.shadow.autoUpdate = false
  key.shadow.mapSize.set(2048, 2048)
  key.shadow.normalBias = .055
  key.shadow.bias = -.00025
  Object.assign(key.shadow.camera, { left: -72, right: 72, top: 72, bottom: -72, near: .5, far: 230 })
  key.shadow.camera.updateProjectionMatrix()
  scene.add(key.target)
  let shadowKey = ''
  scene.traverse(receiveStreetShadows)
  for (const parked of NEIGHBORHOOD.parked) {
    const car = createVehicle(parked.color, parked.id, true)
    applyPose(car.model, parked, undefined, 1)
    car.model.traverse(object => {
      if (object instanceof T.Mesh && !object.material.transparent) object.castShadow = object.receiveShadow = true
    })
    oliveRoot.add(car.model)
  }

  const vehicleMeshes = new Map<string, ReturnType<typeof createVehicle>>()
  const pedestrianMeshes = new Map<string, ReturnType<typeof createWalker>>()
  // Keep a reusable pool per body style, independent of total trip distance.
  // A model may only change owners once its previous actor is out of range.
  function reuse<T extends {model:T.Group}>(models:Map<string,T>, id:string, style:string, active:Set<string>) {
    for (const [key, value] of models) {
      if (active.has(key) || value.model.userData.style !== style) continue
      models.delete(key)
      travel.delete(key)
      models.set(id,value)
      return value
    }
  }
  const travel = new Map<string, number>()
  const camera = new T.PerspectiveCamera(56, 1, .034, 208)
  const lighting = createLighting(renderer, camera, key)
  const cockpit = createCockpit(transmission, lighting?.exterior)
  camera.layers.enable(RAIN_LAYER)
  camera.layers.enable(STREET_DETAIL)
  const renderMirrors = createMirrorPass(cockpit.mirrors)
  const cockpitCamera = new T.PerspectiveCamera(56, 1, .034, 9)
  const car = new T.Object3D()
  const driverLook = new T.Euler(0, 0, 0, 'YXZ')
  const head = new T.Quaternion()
  const windshield = [
    new T.Vector3(-.845, 1.76, -.68), new T.Vector3(.845, 1.76, -.68),
    new T.Vector3(.943, .918, -1.39), new T.Vector3(-.943, .918, -1.39),
  ]
  const sideWindows = [-1, 1].map(side => [
    new T.Vector3(side * .845, 1.76, -.68), new T.Vector3(side * .859, 1.63, .54),
    new T.Vector3(side * .906, .924, .54), new T.Vector3(side * .943, .918, -1.39),
  ])
  const weather = createRain([windshield, ...sideWindows])
  cockpit.scene.add(...weather.meshes)
  const bladeInner = new T.Vector3(.27, .02, 0)
  const bladeOuter = new T.Vector3(.84, .024, .015)
  for (const wiper of cockpit.wipers) {
    wiper.traverse(object => {
      if (!(object instanceof T.Mesh) || !(object.material instanceof T.Material)) return
      // Keep the blades visible where the modeled sweep sits just outside the pane.
      object.material = object.material.clone()
      object.material.transparent = true
      object.renderOrder = 2
    })
  }
  let frame = 0
  let yaw = 0
  let pitch = 0
  let lastTick = 0
  let lastWet = false
  let lastSnapshot: WorldSnapshot | undefined
  let disposed = false

  // Bound multisampled buffers by area so ultrawide displays can render at native width.
  const pixelBudget = matchMedia('(pointer: coarse)').matches ? 1920 * 1080 : 3840 * 2160
  const resize = () => {
    const width = Math.max(1, host.clientWidth)
    const height = Math.max(1, host.clientHeight)
    const ratio = Math.min(window.devicePixelRatio, 2, Math.sqrt(pixelBudget / (width * height)),
      renderer.capabilities.maxTextureSize / Math.max(width, height))
    renderer.setDrawingBufferSize(width, height, ratio)
    // Mirror size on screen follows vertical field of view. Resize in steps during window drags.
    const detail = T.MathUtils.clamp(Math.ceil(height * ratio / 480), 2, 5)
    for (const mirror of cockpit.mirrors) {
      const pixels = (mirror.outward ? 128 : 240) * detail
      mirror.target.setSize(pixels, Math.round(pixels / mirror.camera.aspect))
    }
    frame = 0
    camera.aspect = cockpitCamera.aspect = width / height
    const vertical = camera.aspect < 1.2
      ? Math.min(78, 2 * T.MathUtils.radToDeg(Math.atan(.73 / camera.aspect)))
      : 56
    camera.fov = cockpitCamera.fov = vertical
    camera.updateProjectionMatrix()
    cockpitCamera.updateProjectionMatrix()
    if (lastSnapshot && !disposed) draw(lastSnapshot)
  }
  const observer = new ResizeObserver(resize)
  observer.observe(host)
  resize()

  function draw(snapshot: WorldSnapshot, previous?: WorldSnapshot, blend = 1) {
    if (disposed) return
    const city = !!snapshot.telAviv
    if (previous?.telAviv !== snapshot.telAviv) previous = undefined
    const neighborhood = city ? telAviv : olive
    const offset = inDistrict({ x: 0, z: 0 }, city)
    const local = city ? cityRoot : oliveRoot
    const adjacent = city ? oliveRoot : cityRoot
    local.position.set(0, 0, 0)
    local.visible = true
    adjacent.position.set(offset.x, 0, offset.z)
    adjacent.visible = Math.abs(snapshot.player.x - (city ? boulevard : orchard).x) < 380
    lastSnapshot = snapshot
    const newWorld = snapshot.tick < lastTick
    const { rain, dusk, night, haze } = snapshot.conditions
    const wet = rain > .02
    const dt = newWorld ? 0 : Math.min(.125, Math.max(0, snapshot.tick - lastTick) / 60)
    lastTick = snapshot.tick
    if (newWorld) travel.clear()
    const seconds = (previous ? T.MathUtils.lerp(previous.tick, snapshot.tick, blend) : snapshot.tick) / 60
    airborneRain.update(seconds, rain, night)
    sky.wet.value = asphaltMaterial.wet.value = rain
    sky.dusk.value = dusk
    sky.night.value = night
    sky.haze.value = haze
    // Cache the static streetscape across all mirror, reflection and main passes.
    const sx = Math.round(snapshot.player.x / 32) * 32
    const sz = Math.round(snapshot.player.z / 32) * 32
    const elevation = Math.round(T.MathUtils.lerp(41, 9, dusk))
    const region = `${sx}/${sz}/${elevation}`
    if (region !== shadowKey) {
      shadowKey = region
      key.target.position.set(sx, 0, sz)
      key.position.set(sx - 68, elevation * 2, sz - 56)
      key.shadow.needsUpdate = true
    }
    sky.sun.value.subVectors(key.position, key.target.position).normalize()
    key.color.copy(sunDay).lerp(sunEvening, dusk)
    key.intensity = (4.45 - rain * 3.77) * (1 + dusk * .21) * (1 - night * .95)
    fill.color.copy(skyDay).lerp(skyEvening, dusk).lerp(skyNight, night)
    fill.intensity = (1.68 + rain * .94) * (1 - dusk * .16) * (1 - night * .69)
    fog.color.copy(fogDay).lerp(fogRain, rain).lerp(fogHaze, haze).lerp(fogDusk, dusk).lerp(fogNight, night)
    fog.density = .007 + rain * .0115 + haze * .016 + night * .004
    renderer.setClearColor(fog.color, 1)
    if (cityRoot.visible) {
      telAviv.updateParking(city ? snapshot.player : inDistrict(snapshot.player, true))
      telAviv.setNight(night)
    }
    if (oliveRoot.visible) {
      olive.setNight(night)
      olive.updateMarina(seconds)
    }
    headlight.intensity = Math.max(night, dusk * .18) * 1120
    for (const item of vehicleMeshes.values()) item.model.visible = false
    for (const item of pedestrianMeshes.values()) item.model.visible = false

    const active = new Set([...snapshot.vehicles,...snapshot.pedestrians].map(actor => actor.id))
    for (const pose of snapshot.vehicles) {
      if (Math.hypot(pose.x - snapshot.player.x, pose.z - snapshot.player.z) > 215) continue
      let model = vehicleMeshes.get(pose.id)
      const style = pose.id.replace(/-\d+-\d+$/, '')
      if (city && !model) {
        model = reuse(vehicleMeshes, pose.id, style, active)
        model?.repaint(pose.color)
      }
      if (!model) {
        model = createVehicle(pose.color, pose.id)
        model.model.userData.style = style
        vehicleMeshes.set(pose.id, model)
        model.model.traverse(receiveStreetShadows)
        scene.add(model.model)
      }
      model.model.visible = true
      applyPose(model.model, pose, previous?.vehicles.find(p => p.id === pose.id), blend)
      const { x, z } = model.model.position
      const axle = Math.cos(model.model.rotation.y) * 1.282
      const front = city ? 0 : roadHeight(x, z - axle)
      const rear = city ? 0 : roadHeight(x, z + axle)
      model.model.position.y = (front + rear) / 2
      model.model.rotation.order = 'YXZ'
      model.model.rotation.x = Math.atan2(front - rear, 2.564)
      const distance = (travel.get(pose.id) ?? 0) + pose.speed * dt
      travel.set(pose.id, distance)
      model.update(pose.brake > .12, distance, wet, Math.max(night, dusk * .36),
        pose.wheelAngle, pose.indicator, seconds)
    }
    for (const pose of snapshot.pedestrians) {
      if (Math.hypot(pose.x - snapshot.player.x, pose.z - snapshot.player.z) > 215) continue
      let model = pedestrianMeshes.get(pose.id)
      const style = pose.color
      if (city && !model) {
        model = reuse(pedestrianMeshes, pose.id, style, active)
      }
      if (!model) {
        model = createWalker(pose.color, pose.id)
        model.model.userData.style = style
        pedestrianMeshes.set(pose.id, model)
        model.model.traverse(receiveStreetShadows)
        scene.add(model.model)
      }
      model.model.visible = true
      applyPose(model.model, pose, previous?.pedestrians.find(p => p.id === pose.id), blend)
      const distance = (travel.get(pose.id) ?? 0) + pose.speed * dt
      travel.set(pose.id, distance)
      if (city) model.model.position.y = -.115
      model.update(distance, pose.speed, pose.state, seconds)
    }
    for (const signal of snapshot.signals) {
      const lights = neighborhood.signals.get(signal.id)
      if (!lights) continue
      lights[0].visible = signal.phase === 'red' || signal.phase === 'redAmber'
      lights[1].visible = signal.phase === 'amber' || signal.phase === 'redAmber'
      lights[2].visible = signal.phase === 'green'
    }

    const player = snapshot.player
    applyPose(car, player, previous?.player, blend)
    car.position.y = T.MathUtils.lerp(previous?.player.heave ?? 0, player.heave ?? 0, blend)
    car.rotation.order = 'YXZ'
    car.rotation.x = T.MathUtils.lerp(previous?.player.pitch ?? player.pitch, player.pitch, blend)
    car.rotation.z = T.MathUtils.lerp(previous?.player.roll ?? player.roll, player.roll, blend)
    car.updateMatrixWorld()
    headlight.position.copy(headlampOrigin).applyMatrix4(car.matrixWorld)
    headlight.target.position.copy(headlampAim).applyMatrix4(car.matrixWorld)
    const cameraPitch = T.MathUtils.clamp(pitch, -.65, .45)
    driverLook.set(cameraPitch - .125, -yaw, 0)
    head.setFromEuler(driverLook)
    cockpitCamera.position.copy(eyePoint)
    cockpitCamera.position.x += Math.sin(yaw) * .053
    cockpitCamera.quaternion.copy(head)
    camera.position.copy(cockpitCamera.position).applyMatrix4(car.matrixWorld)
    camera.quaternion.copy(car.quaternion).multiply(head)
    camera.updateMatrixWorld()
    cockpit.update(player, seconds, snapshot.navigation, snapshot.turnSignal)

    const reflected = wet && (frame % 5 === 0 || wet !== lastWet || newWorld)
    lastWet = wet
    if (reflected) {
      renderer.autoClear = true
      asphaltMaterial.capture(renderer, scene, camera, neighborhood.ground, neighborhood.details, sky.sky)
    }
    renderer.autoClear = false
    sky.sky.position.copy(camera.position)
    lighting?.begin()
    renderer.clear()
    renderer.render(scene, camera)
    lighting?.resolve(dusk, haze)

    // Populate the shared shadow map with full street detail before drawing mirrors.
    renderMirrors(renderer, scene, sky.sky, cockpitCamera, car, yaw)
    cockpit.illuminate(car, key, fill)
    renderer.clearDepth()
    weather.update(seconds, rain, player.speed, wet && player.wiper ? cockpit.wipers.map(blade => [
      blade.localToWorld(bladeInner.clone()), blade.localToWorld(bladeOuter.clone()),
    ]) : [])
    renderer.render(cockpit.scene, cockpitCamera)
    frame++
  }

  return {
    render: draw,
    get lookYaw() { return yaw },
    get lookPitch() { return pitch },
    setLook(nextYaw: number, nextPitch: number) {
      yaw = T.MathUtils.clamp(nextYaw, -2.55, 2.55)
      pitch = nextPitch
    },
    dispose() {
      disposed = true
      observer.disconnect()
      for (const mirror of cockpit.mirrors) mirror.target.dispose()
      asphaltMaterial.reflection.dispose()
      airborneRain.dispose()
      for (const root of [scene, cockpit.scene]) {
        const geometries = new Set<T.BufferGeometry>()
        const materials = new Set<T.Material>()
        root.traverse(object => {
          if (!(object instanceof T.Mesh)) return
          if (object instanceof T.InstancedMesh) object.dispose()
          geometries.add(object.geometry)
          for (const surface of Array.isArray(object.material) ? object.material : [object.material]) materials.add(surface)
        })
        for (const geometry of geometries) geometry.dispose()
        for (const surface of materials) {
          if ('map' in surface && surface.map instanceof T.Texture) surface.map.dispose()
          if (surface instanceof T.MeshStandardMaterial) surface.bumpMap?.dispose()
          surface.dispose()
        }
      }
      lighting?.dispose()
      key.shadow.dispose()
      renderer.dispose()
      renderer.forceContextLoss()
      renderer.domElement.remove()
    },
  }
}
