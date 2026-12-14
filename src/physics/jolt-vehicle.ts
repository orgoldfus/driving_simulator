import initJolt from 'jolt-physics/wasm'
import { humps, humpSlices, repairs } from '../content/road-relief'
import { NEIGHBORHOOD, PARKING_BAYS, type Spawn } from '../content/neighborhood'
import { approach, clamp, DT } from '../sim/geometry'
import type { DriverInput, PlayerSnapshot, Transmission, Weather } from '../sim/types'
import { VEHICLE_LENGTH, VEHICLE_WIDTH, type LearnerVehicle } from '../sim/vehicle'

const STATIC_LAYER = 0
const VEHICLE_LAYER = 1
const MASS = 1130
const RADIUS = .304
const WHEELBASE = 2.564
const RATIOS = [13.48, 8.25, 5.46, 4.12, 3.33]
const REVERSE_RATIO = -12

type JoltRuntime = typeof initJolt

export function loadJolt(options: { locateFile?: () => string; wasmBinary?: Uint8Array } = {}) {
  return initJolt(options)
}

function createWorld(J: JoltRuntime) {
  const settings = new J.JoltSettings()
  const pairs = new J.ObjectLayerPairFilterTable(2)
  pairs.EnableCollision(STATIC_LAYER, VEHICLE_LAYER)
  const layers = new J.BroadPhaseLayerInterfaceTable(2, 2)
  const groundLayer = new J.BroadPhaseLayer(0)
  const movingLayer = new J.BroadPhaseLayer(1)
  layers.MapObjectToBroadPhaseLayer(STATIC_LAYER, groundLayer)
  layers.MapObjectToBroadPhaseLayer(VEHICLE_LAYER, movingLayer)
  settings.mObjectLayerPairFilter = pairs
  settings.mBroadPhaseLayerInterface = layers
  settings.mObjectVsBroadPhaseLayerFilter = new J.ObjectVsBroadPhaseLayerFilterTable(layers, 2, pairs, 2)
  settings.mMaxWorkerThreads = 0
  settings.mMaxBodies = 512
  settings.mMaxBodyPairs = 128
  settings.mMaxContactConstraints = 128
  const world = new J.JoltInterface(settings)
  J.destroy(groundLayer)
  J.destroy(movingLayer)
  J.destroy(settings)
  return world
}

export class JoltLearnerVehicle implements LearnerVehicle {
  private readonly world: initJolt.JoltInterface
  private readonly bodies: initJolt.BodyInterface
  private readonly ground: initJolt.Body
  private readonly roadBodies: initJolt.Body[] = []
  private readonly chassis: initJolt.Body
  private readonly chassisId: initJolt.BodyID
  private readonly constraint: initJolt.VehicleConstraint
  private readonly listener: initJolt.VehicleConstraintStepListener
  private readonly controller: initJolt.WheeledVehicleController
  private readonly tireForces: initJolt.WheeledVehicleControllerCallbacksJS
  private readonly wheels: initJolt.Wheel[]
  private readonly vec: initJolt.Vec3
  private readonly pos: initJolt.RVec3
  private readonly rotation: initJolt.Quat
  private readonly rideHeight: number
  private snapshot: PlayerSnapshot
  private clutch = 1
  private shiftTimer = 0
  private friction = -1
  private lateralGripLimit = Infinity
  private combinedGrip = false
  private torqueScale = 1
  private disposed = false

  constructor(private readonly J: JoltRuntime, spawn: Spawn, private readonly transmission: Transmission, grade = 0) {
    this.world = createWorld(J)
    this.bodies = this.world.GetPhysicsSystem().GetBodyInterface()
    this.vec = new J.Vec3()
    this.pos = new J.RVec3()
    this.rotation = new J.Quat()
    const halfGrade = Math.atan(grade) / 2
    this.rotation.Set(Math.sin(halfGrade), 0, 0, Math.cos(halfGrade))
    const groundRadius = grade === 0 ? 2500 : 320
    this.ground = this.createBox(groundRadius, .5, groundRadius, spawn.x, -.5, spawn.z, false)
    if (grade === 0) this.setDistrict(!!spawn.telAviv)

    // Jolt forward is local +Z. The map heading points north at zero.
    const yaw = Math.PI - spawn.heading
    this.rotation.Set(0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2))
    this.chassis = this.createBox(VEHICLE_WIDTH / 2, .22, VEHICLE_LENGTH / 2, spawn.x, .73, spawn.z, true)
    this.chassisId = this.chassis.GetID()
    const vehicleSettings = new J.VehicleConstraintSettings()
    vehicleSettings.mMaxPitchRollAngle = .55
    for (let index = 0; index < 4; index++) {
      const front = index < 2
      const wheel = new J.WheelSettingsWV()
      this.vec.Set(index % 2 ? -.73 : .73, -.18, front ? WHEELBASE / 2 : -WHEELBASE / 2)
      wheel.mPosition = this.vec
      wheel.mMaxSteerAngle = front ? .637 : 0
      wheel.mMaxBrakeTorque = front ? 1900 : 1250
      wheel.mRadius = RADIUS
      wheel.mWidth = .185
      wheel.mSuspensionMinLength = .14
      wheel.mSuspensionMaxLength = .32
      wheel.mSuspensionSpring.mFrequency = front ? 1.8 : 2.01
      wheel.mSuspensionSpring.mDamping = .63
      vehicleSettings.mWheels.push_back(wheel)
    }

    for (const axle of [0, 2]) {
      const bar = new J.VehicleAntiRollBar()
      bar.mLeftWheel = axle
      bar.mRightWheel = axle + 1
      bar.mStiffness = axle === 0 ? 450 : 350
      vehicleSettings.mAntiRollBars.push_back(bar)
      J.destroy(bar)
    }

    const controllerSettings = new J.WheeledVehicleControllerSettings()
    controllerSettings.mEngine.mMaxTorque = 175
    controllerSettings.mEngine.mMinRPM = 850
    controllerSettings.mEngine.mMaxRPM = 6300
    controllerSettings.mTransmission.mMode = J.ETransmissionMode_Manual
    controllerSettings.mTransmission.mClutchStrength = 13
    controllerSettings.mTransmission.mGearRatios.clear()
    for (const ratio of RATIOS) controllerSettings.mTransmission.mGearRatios.push_back(ratio)
    controllerSettings.mTransmission.mReverseGearRatios.clear()
    controllerSettings.mTransmission.mReverseGearRatios.push_back(REVERSE_RATIO)
    controllerSettings.mDifferentials.clear()
    const frontAxle = new J.VehicleDifferentialSettings()
    frontAxle.mLeftWheel = 0
    frontAxle.mRightWheel = 1
    frontAxle.mDifferentialRatio = 1
    frontAxle.mEngineTorqueRatio = 1
    frontAxle.mLimitedSlipRatio = 1.4
    controllerSettings.mDifferentials.push_back(frontAxle)
    J.destroy(frontAxle)
    vehicleSettings.mController = controllerSettings

    this.constraint = new J.VehicleConstraint(this.chassis, vehicleSettings)
    J.destroy(vehicleSettings)
    this.constraint.SetVehicleCollisionTester(new J.VehicleCollisionTesterCastCylinder(VEHICLE_LAYER, .08))
    const physics = this.world.GetPhysicsSystem()
    physics.AddConstraint(this.constraint)
    this.listener = new J.VehicleConstraintStepListener(this.constraint)
    physics.AddStepListener(this.listener)
    this.controller = J.castObject(this.constraint.GetController(), J.WheeledVehicleController)
    this.wheels = [0, 1, 2, 3].map(index => this.constraint.GetWheel(index))
    this.tireForces = new J.WheeledVehicleControllerCallbacksJS()
    this.tireForces.OnTireMaxImpulseCallback = (index, result, normalImpulse, longitudinalGrip, lateralGrip) => {
      const limits = J.wrapPointer(result, J.TireMaxImpulseCallbackResult)
      const lateralLimit = Math.max(0, Math.min(lateralGrip, this.lateralGripLimit) * normalImpulse)
      // The previous solver iteration’s lateral impulse uses part of the tire budget.
      const lateralUse = this.combinedGrip && lateralLimit > 0 ? clamp(Math.abs(this.wheels[index].GetLateralLambda()) / lateralLimit, 0, 1) : 0
      limits.mLongitudinalImpulse = Math.max(0, longitudinalGrip * normalImpulse) * Math.sqrt(1 - lateralUse * lateralUse)
      limits.mLateralImpulse = lateralLimit
    }
    this.tireForces.SetWheeledVehicleController(this.controller)
    const gear = transmission === 'automatic' ? 1 : 0
    this.controller.GetTransmission().Set(gear, 1)
    this.controller.SetDriverInput(0, 0, 1, 0)
    for (let tick = 0; tick < 40; tick++) this.world.Step(DT, 1)
    const y = this.chassis.GetPosition().GetY()
    this.rideHeight = y
    this.pos.Set(spawn.x, y, spawn.z)
    this.bodies.SetPosition(this.chassisId, this.pos, J.EActivation_Activate)
    const signedSpeed = spawn.speed ?? 0
    this.applyVelocity(spawn.heading, signedSpeed)
    this.snapshot = {
      id: 'player', color: '#647486', x: spawn.x, z: spawn.z, heading: spawn.heading,
      speed: Math.abs(signedSpeed), signedSpeed, gear, rpm: 850, steer: 0, throttle: 0, brake: 0,
      wiper: false, pitch: 0, roll: 0, heave: 0, rack: 0, verticalSpeed: 0,
    }
  }

  setDistrict(city: boolean) {
    if (city) {
      for (const body of this.roadBodies.splice(0)) {
        this.bodies.RemoveBody(body.GetID())
        this.bodies.DestroyBody(body.GetID())
      }
      return
    }
    this.rotation.Set(0, 0, 0, 1)
    this.roadBodies.push(this.createBox(7, .084, .1, -88, .084, -116.06, false))
    for (const patch of repairs) {
      this.roadBodies.push(this.createBox(patch.width / 2, .06, patch.length / 2,
        patch.x, patch.height - .06, patch.z, false))
    }
    for (const hump of humps) {
      for (const { z, y, pitch, length } of humpSlices) {
        this.rotation.Set(Math.sin(pitch / 2), 0, 0, Math.cos(pitch / 2))
        this.roadBodies.push(this.createBox(hump.width / 2, .08, length / 2, hump.x,
          y - .08 * Math.cos(pitch), hump.z + z - .08 * Math.sin(pitch), false))
      }
    }
    for (const road of NEIGHBORHOOD.roads) {
      if (road.points.length !== 2) continue
      const [from, to] = road.points
      const dx = to.x - from.x
      const dz = to.z - from.z
      const length = Math.hypot(dx, dz)
      const ux = dx / length
      const uz = dz / length
      const margin = (x: number, z: number) => {
        const junction = NEIGHBORHOOD.junctions.find(j => Math.hypot(j.x - x, j.z - z) < j.radius + 3)
        return junction ? Math.max(1, junction.radius + 1.3 - Math.hypot(junction.x - x, junction.z - z)) : /^(green-arc|cypress)-/.test(road.id) ? 0 : 5
      }
      const start = margin(from.x, from.z)
      const end = length - margin(to.x, to.z)
      if (end <= start) continue
      const yaw = Math.atan2(dx, dz)
      this.rotation.Set(0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2))
      for (const side of [-1, 1]) {
        const curb = (a: number, b: number, recess = 0) => {
          if (b - a < .08) return
          const edge = side * (road.width / 2 + .06 + recess)
          const mid = (a + b) / 2
          const x = from.x + ux * mid + uz * edge
          const z = from.z + uz * mid - ux * edge
          this.roadBodies.push(this.createBox(.1, .084, (b - a) / 2, x, .084, z, false))
        }
        let cursor = start
        const bays = PARKING_BAYS.filter(bay => bay.road === road.id &&
          ((bay.x - from.x) * uz - (bay.z - from.z) * ux) * side > 0)
          .map(bay => ({ ...bay, along: (bay.x - from.x) * ux + (bay.z - from.z) * uz }))
          .sort((a, b) => a.along - b.along)
        for (const bay of bays) {
          const opening = bay.along - bay.length / 2
          curb(cursor, opening)
          cursor = bay.along + bay.length / 2
          curb(opening, cursor, bay.width)
        }
        curb(cursor, end)
      }
    }
  }

  private createBox(rx: number, ry: number, rz: number, x: number, y: number, z: number, dynamic: boolean) {
    const J = this.J
    this.vec.Set(rx, ry, rz)
    const shape = new J.BoxShape(this.vec, .035)
    this.pos.Set(x, y, z)
    const settings = new J.BodyCreationSettings(shape, this.pos, this.rotation,
      dynamic ? J.EMotionType_Dynamic : J.EMotionType_Static, dynamic ? VEHICLE_LAYER : STATIC_LAYER)
    if (dynamic) {
      settings.mOverrideMassProperties = J.EOverrideMassProperties_CalculateInertia
      settings.mMassPropertiesOverride.mMass = MASS
      settings.mLinearDamping = .045
      settings.mAngularDamping = .35
      settings.mAllowSleeping = false
    }
    const body = this.bodies.CreateBody(settings)
    J.destroy(settings)
    this.bodies.AddBody(body.GetID(), dynamic ? J.EActivation_Activate : J.EActivation_DontActivate)
    return body
  }

  private applyVelocity(heading: number, speed: number) {
    this.vec.Set(Math.sin(heading) * speed, 0, -Math.cos(heading) * speed)
    this.bodies.SetLinearVelocity(this.chassisId, this.vec)
  }

  get state() {
    return this.snapshot
  }

  set state(value: PlayerSnapshot) {
    const old = this.snapshot
    if (value.x !== old.x || value.z !== old.z) {
      this.pos.Set(value.x, this.chassis.GetPosition().GetY(), value.z)
      this.bodies.SetPosition(this.chassisId, this.pos, this.J.EActivation_Activate)
    }
    if (value.signedSpeed !== old.signedSpeed) this.applyVelocity(value.heading, value.signedSpeed)
    this.snapshot = value
  }

  step(input: DriverInput, weather: Weather, paved: boolean, wetness = weather === 'rain' ? 1 : 0) {
    const old = this.snapshot
    const automatic = this.transmission === 'automatic'
    let { gear, wiper } = old
    this.shiftTimer = Math.max(0, this.shiftTimer - DT)
    for (const action of input.actions) {
      if (action === 'wipers') wiper = !wiper
      else if (action === 'neutral') gear = 0
      else if (action === 'reverse' && old.signedSpeed < .45) gear = -1
      else if (action === 'drive' && old.signedSpeed > -.45) gear = 1
      else if (!automatic && old.signedSpeed > -.45) {
        if (action === 'shiftUp') gear = clamp(gear + 1, 1, 5)
        else if (action === 'shiftDown') gear = Math.max(0, gear - 1)
        else if (action.startsWith('gear')) gear = Number(action.slice(-1))
      }
    }
    if (automatic && gear > 0 && gear === old.gear && this.shiftTimer === 0) {
      const bias = input.throttle * 2.5
      if (gear < 5 && old.speed > [0, 5.8, 10.5, 15.9, 21.8][gear] + bias) gear++
      else if (gear > 1 && old.speed < [0, 0, 4.2, 8, 12.8, 17.7][gear] + bias * .5) gear--
    }

    if (gear !== old.gear) {
      this.clutch = 0
      this.shiftTimer = automatic ? .75 : .32
    }
    this.clutch = approach(this.clutch, 1, DT * (automatic ? 5 : 2.8))
    const desiredSteer = clamp(input.steer, -1, 1)
    // Preserve parking control. At speed, soften taps near center but let
    // sustained turns build quickly and unwind promptly on release.
    const speedBlend = clamp((old.speed - 2) / 10, 0, 1)
    const centerDamping = .44 * speedBlend * (1 - Math.abs(old.steer))
    let rate = (2.05 + .6 * speedBlend) * (1 - centerDamping)
    if (desiredSteer === 0) rate = 2.9 + speedBlend
    else if (desiredSteer * old.steer < 0) rate = 2.6 + speedBlend
    const steer = approach(old.steer, desiredSteer, DT * rate)
    const throttle = approach(old.throttle, clamp(input.throttle, 0, 1), DT * (input.throttle > old.throttle ? 4 : 5))
    const brake = approach(old.brake, clamp(input.brake, 0, 1), DT * (input.brake > old.brake ? 7.5 : 5))
    this.combinedGrip = old.speed > 3 && Math.abs(steer) > .01
    const steeringScale = 1 / (1 + (old.speed / 8.4) ** 1.7)
    const rack = steer * steeringScale * (1 - .32 * speedBlend * (1 - steer * steer))
    const grip = !paved ? .45 : .98 - .47 * clamp(wetness, 0, 1)
    // Jolt's default tire curve can generate enough side force to tip
    // the chassis. Fade from parking scrub to the road's friction limit.
    this.lateralGripLimit = grip + Math.max(0, 4 - old.speed)
    if (grip !== this.friction) {
      this.friction = grip
      this.ground.SetFriction(grip)
      for (const body of this.roadBodies) body.SetFriction(grip)
    }
    const creeping = automatic && gear !== 0 && throttle < .04 && old.speed < 2.6
    const creep = creeping ? Math.max(0, 1 - old.speed / 1.10) * .11 : 0
    const creepBrake = creeping ? clamp((old.speed - 1.12) * .41, 0, .19) * clamp((2.6 - old.speed) / 1.1, 0, 1) : 0
    const clutchFriction = !automatic && throttle < .025 && old.speed < 1.05 ? 0 : this.clutch
    this.controller.GetTransmission().Set(gear, clutchFriction)
    // Compare driven and free-rolling axles. Allow slip at launch and through
    // tight turns, then cut torque faster than it returns as traction recovers.
    const axleSpeed = (i: number) => Math.abs(this.wheels[i].GetAngularVelocity()
      + this.wheels[i + 1].GetAngularVelocity()) * RADIUS / 2
    const slip = axleSpeed(0) - axleSpeed(2)
    const spinning = throttle > .5 && gear !== 0 && old.speed > 1 &&
      slip > 1.2 + old.speed * (.12 + .25 * rack * rack)
    this.torqueScale = approach(this.torqueScale, spinning ? .55 : 1, DT * (spinning ? 2.5 : 1.6))
    const drive = (gear === -1 ? -1 : 1) * (throttle * this.torqueScale + creep) * (1 - brake)
    this.controller.SetDriverInput(drive, rack, Math.max(brake, creepBrake), 0)
    // Three solves keep first-gear slip from repeatedly tripping traction control.
    this.world.Step(DT, 3)

    const position = this.chassis.GetPosition()
    const x = position.GetX()
    const z = position.GetZ()
    const rotation = this.chassis.GetRotation()
    const f = rotation.RotateAxisZ()
    const fx = f.GetX()
    const fy = f.GetY()
    const fz = f.GetZ()
    const roll = -Math.asin(clamp(rotation.RotateAxisX().GetY(), -1, 1))
    const velocity = this.chassis.GetLinearVelocity()
    const signedSpeed = fx * velocity.GetX() + fz * velocity.GetZ()
    const speed = Math.hypot(velocity.GetX(), velocity.GetZ())
    this.snapshot = {
      ...old, x, z, heading: Math.atan2(fx, -fz), speed, signedSpeed, gear,
      rpm: this.controller.GetEngine().GetCurrentRPM(), steer, rack, throttle, brake, wiper,
      heave: position.GetY() - this.rideHeight, verticalSpeed: velocity.GetY(),
      pitch: Math.asin(clamp(fy, -1, 1)), roll,
    }
    return this.snapshot
  }

  get wheelContacts() {
    return this.wheels.map(wheel => wheel.HasContact())
  }

  dispose() {
    if (this.disposed) return
    this.disposed = true
    const physics = this.world.GetPhysicsSystem()
    physics.RemoveStepListener(this.listener)
    this.J.destroy(this.listener)
    physics.RemoveConstraint(this.constraint)
    this.J.destroy(this.tireForces)
    for (const body of [this.chassis, this.ground, ...this.roadBodies]) {
      const id = body.GetID()
      this.bodies.RemoveBody(id)
      this.bodies.DestroyBody(id)
    }
    this.J.destroy(this.vec)
    this.J.destroy(this.pos)
    this.J.destroy(this.rotation)
    this.J.destroy(this.world)
  }
}
