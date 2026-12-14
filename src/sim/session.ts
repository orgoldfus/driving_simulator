import { ConnectedNavigator } from './connected-navigation';
import { boulevard, crossesLink, inDistrict, orchard } from '../content/connection';
import { CityTraffic } from './city-traffic';
import { cityMatch, citySignals, nearby, start } from '../content/tel-aviv';
import { drillLayout } from './drills';
import { BUILDINGS } from '../content/buildings';
import { DISTRICT_STARTS, FREE_SPAWNS, NEIGHBORHOOD, SCENARIO_SPAWNS, type Road } from '../content/neighborhood';
import { STREET_FIXTURES } from '../content/street-fixtures';
import { STOREFRONT_BODIES } from '../content/storefronts';
import { createConditionTimeline } from './conditions';
import { DT, circleContact, distance, dot, forward, minus, randomStream, rectangleContact, type Body } from './geometry';
import { isPaved, matchRoad } from './roads';
import { RuleBook, type Emit } from './rules';
import { TrafficSystem } from './traffic';
import type { DriveEvent, DriverInput, PlayerSnapshot, SessionSpec, TickResult, TurnSignal, VehiclePose, WorldSnapshot } from './types';
import { VEHICLE_LENGTH, VEHICLE_WIDTH, type LearnerVehicle, type VehicleFactory } from './vehicle';

export { DT } from './geometry';
export type { SessionSpec, DriverInput, TickResult, DriveEvent, WorldSnapshot } from './types';

function body(actor: VehiclePose): Body {
  return { ...actor, width: VEHICLE_WIDTH, length: VEHICLE_LENGTH };
}

type Collider = Body & { shape?: 'circle' | 'rectangle'; speed?: number };
const vehicleCollider = (actor: VehiclePose): Collider => ({ ...body(actor), speed: actor.speed });
const STATIC_BODIES: readonly Collider[] = [
  ...NEIGHBORHOOD.obstacles.filter(obstacle => obstacle.kind !== 'building').map(obstacle => ({
    ...obstacle, shape: obstacle.kind === 'island' ? 'circle' as const : 'rectangle' as const,
  })),
  ...BUILDINGS,
  ...STOREFRONT_BODIES,
  ...STREET_FIXTURES,
  ...NEIGHBORHOOD.parked.map(vehicleCollider),
];
const CHASSIS_RADIUS = Math.hypot(VEHICLE_WIDTH, VEHICLE_LENGTH) / 2;
const CRASH_IMPACT_MPS = 6.4;

export class Simulation {
  private spec!: SessionSpec;
  private player!: LearnerVehicle;
  private traffic!: TrafficSystem;
  private cityTraffic?: CityTraffic;
  private navigator!: ConnectedNavigator;
  private city = false;
  private rules!: RuleBook;
  private conditionsAt!: ReturnType<typeof createConditionTimeline>;
  private current!: WorldSnapshot;
  private wrongWay = false;
  private match!: ReturnType<typeof matchRoad>;
  private contactTicks = new Map<string, number>();
  private turnSignalSince = 0;
  private turnSignalProgress = 0;
  private turnSignalArmed = false;
  private sessionId = '';
  private disposed = false;

  constructor(
    spec: SessionSpec,
    private readonly vehicleFactory: VehicleFactory,
  ) {
    this.start(spec);
  }

  get snapshot(): WorldSnapshot {
    return this.current;
  }

  get tick(): number {
    return this.current.tick;
  }

  start(spec: SessionSpec): void {
    if (!this.disposed) this.player?.dispose();
    this.disposed = false;
    this.spec = { ...spec };
    const variation = randomStream(spec.seed ^ 0x92659cb7);
    this.city = spec.start === 'tel-aviv';
    const spawn = spec.start === 'tel-aviv' ? start : spec.drill ? drillLayout(spec).spawn : spec.mode !== 'free' ? SCENARIO_SPAWNS[spec.mode]
      : spec.start ? DISTRICT_STARTS[spec.start] : FREE_SPAWNS[Math.floor(variation() * FREE_SPAWNS.length)];
    this.conditionsAt = createConditionTimeline(spec);
    const conditions = this.conditionsAt(0);
    this.player = this.vehicleFactory(spawn, spec.transmission);
    this.cityTraffic = undefined;
    this.traffic = new TrafficSystem(spec);
    this.navigator = new ConnectedNavigator(this.city, spec.destination ?? null);
    this.rules = new RuleBook();
    this.turnSignalSince = 0;
    this.turnSignalProgress = 0;
    this.turnSignalArmed = false;
    this.wrongWay = false;
    this.contactTicks.clear();
    const scene = spec.drill ? spec.drill + '-' + (spec.density ?? 'medium') : spec.mode;
    this.sessionId = `${this.city ? "tel-aviv" : NEIGHBORHOOD.id}-${NEIGHBORHOOD.version}-${scene}-${spec.seed}-${spec.transmission}`;
    this.match = this.city ? cityMatch(this.player.state) : matchRoad(this.player.state);
    const weather = conditions.rain >= .36 ? 'rain' : 'dry';
    this.current = {
      tick: 0, player: this.player.state, ...this.trafficAt(this.player.state, 0, weather),
      telAviv: this.city,
      weather, conditions,
      limit: this.match.road.limit, turnSignal: null,
      navigation: this.navigator.update(this.player.state, this.match, 0).guidance, crashed: false,
    };
  }

  // Keep both populations visible on the approach and in the mirrors.
  private trafficAt(player: PlayerSnapshot, tick: number, weather: string, signal?: TurnSignal) {
    const near = distance(player, this.city ? boulevard : orchard) < 220;
    if (tick && (!this.city || near)) {
      this.traffic.step(tick, this.city ? inDistrict(player, false) : player, weather, signal);
    }
    const cityPlayer = this.city ? player : inDistrict(player, true);
    const lights = this.city || near ? citySignals(tick, cityPlayer) : [];
    if (this.city || near) {
      this.cityTraffic ??= new CityTraffic(this.spec.seed);
      this.cityTraffic.step(cityPlayer, lights, tick);
    }
    const local = this.city ? this.cityTraffic! : this.traffic;
    const adjacent = this.city ? this.traffic : this.cityTraffic;
    const vehicles = local.vehicles;
    const pedestrians = local.pedestrians;
    if (near && adjacent) {
      const origin = inDistrict(player, !this.city);
      for (const car of adjacent.vehicles) if (distance(origin, car) < 215) vehicles.push(inDistrict(car, this.city));
      for (const person of adjacent.pedestrians) if (distance(origin, person) < 215) pedestrians.push(inDistrict(person, this.city));
    }
    return { signals: this.city ? lights : this.traffic.signals, vehicles, pedestrians };
  }

  setDestination(id: string | null): void {
    this.navigator = new ConnectedNavigator(this.city, id);
    const { player, tick } = this.current;
    this.current = { ...this.current, navigation: this.navigator.update(player, this.match, tick).guidance };
  }

  step(input: DriverInput): TickResult {
    let previous = this.current;
    if (this.disposed || previous.crashed) return { tick: previous.tick, snapshot: previous, events: [] };
    const tick = previous.tick + 1;
    const events: DriveEvent[] = [];
    const emit: Emit = (type, featureId, evidence) => {
      events.push({
        id: `${this.sessionId}-${tick}-${events.length}`, sessionId: this.sessionId, tick,
        actorId: 'player', type, ...(featureId ? { featureId } : {}), ...(evidence ? { evidence } : {}),
      });
    };
    const conditions = this.conditionsAt(tick);
    const weather = conditions.rain >= .36 ? 'rain' : 'dry';
    const wasPaved = this.city || isPaved(previous.player);
    this.player.step(input, weather, wasPaved, conditions.rain);
    // Rebase at the shared road endpoint without restarting the vehicle or clock.
    if (crossesLink(this.player.state, this.city)) {
      this.city = !this.city;
      this.player.setDistrict?.(this.city);
      this.player.state = inDistrict(this.player.state, this.city);
      previous = { ...previous, telAviv: this.city, player: inDistrict(previous.player, this.city) };
      this.rules = new RuleBook();
      this.navigator = new ConnectedNavigator(this.city, this.navigator.destination);
    }
    const { signals, vehicles, pedestrians } = this.trafficAt(previous.player, tick, weather, previous.turnSignal?.direction);
    const trial = this.city ? this.match : matchRoad(this.player.state, this.match.road);
    if (!this.city && wasPaved && !isPaved(this.player.state) && this.player.state.speed > 0.75) {
      // Jolt handles the wheel impact. Crossing the boundary with the car's
      // center must not apply a second impulse or erase lateral velocity.
      this.contact(tick, 'curb', this.player.state.speed * 0.2, false, emit);
    }

    const crashed = this.resolveContacts(tick, previous.player, vehicles, pedestrians, emit);
    const player = this.player.state;
    this.match = this.city ? cityMatch(player, trial.road) : matchRoad(player, trial.road);
    const limit = this.match.road.limit;
    const wrongWay = !!this.match.road.oneWay && player.signedSpeed * Math.cos(player.heading - this.match.heading) < -1
      && this.match.progress > .08 && this.match.progress < .92;
    if (wrongWay && !this.wrongWay && !crashed) emit('wrongWay', this.match.road.id);
    this.wrongWay = wrongWay;
    if (!crashed) {
      this.rules.check(previous, player, signals, limit, this.spec.mode, emit,
        (learner, actorId) => this.traffic.interference(learner, actorId, tick, weather));
    }
    const { guidance: navigation, arrived } = this.navigator.update(player, this.match, tick);
    if (arrived && !crashed) {
      this.navigator = new ConnectedNavigator(this.city, null);
      emit('arrived', navigation?.destination);
    }
    const turnSignal = this.updateTurnSignal(previous, input.actions, tick, player);
    this.current = { telAviv: this.city, tick, player, vehicles, pedestrians, signals, weather, conditions, limit, turnSignal, navigation, crashed };
    return { tick, snapshot: this.current, events };
  }

  private updateTurnSignal(
    previous: WorldSnapshot, actions: DriverInput['actions'], tick: number, player: PlayerSnapshot,
  ): WorldSnapshot['turnSignal'] {
    let direction: TurnSignal | undefined = previous.turnSignal?.direction;
    for (const action of actions) {
      if (action !== 'signalLeft' && action !== 'signalRight') continue;
      const requested = action === 'signalLeft' ? 'left' : 'right';
      direction = direction === requested ? undefined : requested;
      this.turnSignalSince = tick;
      this.turnSignalProgress = 0;
      this.turnSignalArmed = false;
    }
    if (!direction) return null;
    const side = direction === 'right' ? 1 : -1;
    const delta = player.heading - previous.player.heading;
    // Wait for a real change of heading in the indicated direction, then for the wheel to straighten.
    if (player.signedSpeed > 0) {
      this.turnSignalProgress = Math.max(0, this.turnSignalProgress + side * Math.atan2(Math.sin(delta), Math.cos(delta)));
      if (player.steer * side > .18 && this.turnSignalProgress > Math.PI / 7) this.turnSignalArmed = true;
    }
    if (this.turnSignalArmed && Math.abs(player.steer) < .10) return null;
    return { direction, lit: (tick - this.turnSignalSince) % 44 < 22 };
  }

  dispose(): void {
    if (this.disposed) return;
    this.player.dispose();
    this.disposed = true;
    this.contactTicks.clear();
  }

  private contact(tick: number, target: string, impact: number, serious: boolean, emit: Emit): void {
    const lastSeen = this.contactTicks.get(target);
    if (serious || lastSeen === undefined || tick - lastSeen > 18) {
      emit(serious ? 'crash' : 'minorContact', target, { impactMps: impact });
    }
    this.contactTicks.set(target, tick);
  }

  private resolveContacts(
    tick: number, previous: PlayerSnapshot, vehicles: readonly VehiclePose[],
    walkers: WorldSnapshot['pedestrians'], emit: Emit,
  ): boolean {
    let crashed = false;
    let player = this.player.state;
    const chassis = body(player);
    const own = forward(player.heading);
    const velocity = { x: (player.x - previous.x) / DT, z: (player.z - previous.z) / DT };
    const obstacles: readonly Collider[] = [...(this.city ? nearby(player) : STATIC_BODIES), ...vehicles.map(vehicleCollider)]
    for (const obstacle of obstacles) {
      const circular = obstacle.shape === 'circle';
      const radius = circular ? obstacle.width / 2 : Math.hypot(obstacle.width, obstacle.length) / 2;
      if (distance(chassis, obstacle) > radius + CHASSIS_RADIUS) continue;
      const contact = circular ? circleContact(chassis, obstacle, obstacle.width / 2) : rectangleContact(chassis, obstacle);
      if (!contact) continue;
      const otherSpeed = obstacle.speed ?? 0;
      const other = forward(obstacle.heading);
      const ownVelocity = obstacle.speed === undefined
        ? velocity
        : { x: own.x * player.signedSpeed, z: own.z * player.signedSpeed };
      const relativeVelocity = minus(ownVelocity,
        { x: other.x * otherSpeed, z: other.z * otherSpeed });
      const impact = Math.max(0, -dot(relativeVelocity, contact.normal));
      const serious = impact > CRASH_IMPACT_MPS;
      const moving = Math.abs(dot(own, contact.normal)) > 0.48;
      if (impact > (obstacle.speed === undefined ? 0.05 : 0.18)) this.contact(tick, obstacle.id, impact, serious, emit);
      else if (this.contactTicks.has(obstacle.id)) this.contactTicks.set(obstacle.id, tick);
      chassis.x += contact.normal.x * (contact.depth + 0.014);
      chassis.z += contact.normal.z * (contact.depth + 0.014);
      const speed = serious || moving ? 0 : player.speed * 0.62;
      const inward = Math.min(0, dot(velocity, contact.normal));
      velocity.x -= contact.normal.x * inward;
      velocity.z -= contact.normal.z * inward;
      player = { ...player, x: chassis.x, z: chassis.z, speed, signedSpeed: Math.sign(player.signedSpeed) * speed, pitch: -0.032 };
      if (serious) {
        crashed = true;
        break;
      }
    }

    if (!crashed) {
      for (const walker of walkers) {
        if (distance(walker, chassis) > 2.8 || !circleContact(chassis, walker, 0.31)) continue;
        this.contact(tick, walker.id, player.speed, true, emit);
        player = { ...player, signedSpeed: 0, speed: 0, pitch: -0.04 };
        crashed = true;
        break;
      }
    }
    if (this.player.state !== player) this.player.state = player;
    return crashed;
  }
}

export function activeRoad(snapshot: WorldSnapshot): Road {
  return (snapshot.telAviv ? cityMatch(snapshot.player) : matchRoad(snapshot.player)).road;
}
