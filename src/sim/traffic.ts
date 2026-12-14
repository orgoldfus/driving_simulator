import { drillLayout } from './drills';
import { humps } from '../content/road-relief';
import { BUS_STOPS } from '../content/districts';
import { marinaLoop, cypressDrive, greenLoop, NEIGHBORHOOD, ringPoint, type Crossing } from '../content/neighborhood';
import { angleBetween, angleDelta, approach, circleContact, clamp, distance, dot, DT, forward, minus, offset, project, randomStream, rectangleContact, right } from './geometry';
import { matchRoad } from './roads';
import { requiresStop, signalMode, signalsAt } from './signals';
import { VEHICLE_LENGTH, VEHICLE_WIDTH } from './vehicle';
import type { PedestrianSnapshot, PlayerSnapshot, Point, SessionSpec, SignalSnapshot, TurnSignal, VehiclePose } from './types';

const COLORS = [
  '#b5b7b5', '#794446', '#536170', '#d2ccbb', '#455950', '#697585', '#a48c77',
  '#47596b', '#b8c8c1', '#c38848', '#684e51', '#dfddcf', '#697c84',
];
const RING_ID = 'olive-circle';
const SCHOOL_ID = 'school-junction';
const VEHICLE_DIAGONAL = Math.hypot(VEHICLE_LENGTH, VEHICLE_WIDTH);
const VEHICLE_FOOTPRINT = { width: VEHICLE_WIDTH, length: VEHICLE_LENGTH };

class Track {
  private readonly crosswalkPositions = new Map<Crossing, readonly number[]>();
  readonly lengths: number[] = [0];
  private readonly headings: number[] = [];
  readonly length: number;

  constructor(readonly points: readonly Point[]) {
    for (let i = 1; i < points.length; i++) {
      this.headings.push(angleBetween(points[i - 1], points[i]));
      this.lengths[i] = this.lengths[i - 1] + distance(points[i - 1], points[i]);
    }
    this.length = this.lengths.at(-1)!;
  }

  private segment(along: number): number {
    let startIndex = 0;
    let endIndex = this.lengths.length - 1;
    while (endIndex - startIndex > 1) {
      const middle = Math.floor((startIndex + endIndex) / 2);
      if (this.lengths[middle] > along) endIndex = middle;
      else startIndex = middle;
    }
    return startIndex;
  }

  headingAt(position: number): number {
    return this.headings[this.segment(((position % this.length) + this.length) % this.length)];
  }

  at(position: number): { x: number; z: number; heading: number } {
    const along = ((position % this.length) + this.length) % this.length;
    const i = this.segment(along);
    const heading = this.headings[i];
    return { ...offset(this.points[i], heading, along - this.lengths[i]), heading };
  }

  private readonly speedLimits = new Map<number, number>();

  // Sample each route once as cars reach it. Look through the corner so
  // braking starts on the approach, before the front wheels turn.
  safeSpeed(position: number, deceleration: number): number {
    let speed = Infinity;
    for (let ahead = 0; ahead <= 30; ahead += 2) {
      const at = Math.floor((position + ahead) % this.length);
      let limit = this.speedLimits.get(at);
      if (limit === undefined) {
        const pose = this.at(at);
        const bend = Math.abs(angleDelta(this.at(at + 3).heading, this.at(at - 3).heading));
        const posted = matchRoad({ ...pose, id: 'traffic' }).road.limit / 3.6;
        limit = Math.min(posted, Math.sqrt(2.8 * 6 / Math.max(.01, bend)));
        this.speedLimits.set(at, limit);
      }
      speed = Math.min(speed, Math.sqrt(limit ** 2 + 2 * deceleration * Math.max(0, ahead - 4)));
    }
    return speed;
  }

  crosswalkAhead(position: number, crossing: Crossing): number {
    let positions = this.crosswalkPositions.get(crossing);
    if (!positions) {
      const spanning: number[] = [];
      const lateral = right(crossing.heading);
      const normal = forward(crossing.heading);
      for (let i = 1; i < this.points.length; i++) {
        const start = minus(this.points[i - 1], crossing);
        const end = minus(this.points[i], crossing);
        const a = dot(start, normal);
        const b = dot(end, normal);
        if ((a < 0) === (b < 0)) continue;
        const t = a / (a - b);
        const side = dot(start, lateral) * (1 - t) + dot(end, lateral) * t;
        if (Math.abs(side) <= crossing.width / 2) {
          spanning.push(this.lengths[i - 1] + t * (this.lengths[i] - this.lengths[i - 1]));
        }
      }
      positions = spanning;
      this.crosswalkPositions.set(crossing, positions);
    }
    return Math.min(...positions.map(at => (at - position + this.length) % this.length));
  }

  ahead(position: number, point: Point, max: number): { ahead: number; lateral: number } {
    let result = { ahead: Infinity, lateral: Infinity };
    for (let step = 0; step < max; step += 2) {
      const a = this.at(position + step);
      const b = this.at(position + step + 2);
      const projected = project(point, a, b);
      if (projected.distance < result.lateral) {
        result = { ahead: step + projected.progress * 2, lateral: projected.distance };
      }
    }
    return result;
  }
}

function loop(points: readonly [number, number][]): Track {
  const smooth: Point[] = [];
  for (let i = 0; i < points.length; i++) {
    const [a, b, c] = [-1, 0, 1].map(offsetIndex => {
      const [x, z] = points[(i + offsetIndex + points.length) % points.length];
      return { x, z };
    });
    const radius = Math.min(4.2, distance(a, b) * 0.25, distance(b, c) * 0.25);
    const start = offset(b, angleBetween(b, a), radius);
    const end = offset(b, angleBetween(b, c), radius);
    for (let step = 0; step <= 8; step++) {
      const t = step / 8;
      const inv = 1 - t;
      smooth.push({
        x: inv * inv * start.x + 2 * inv * t * b.x + t * t * end.x,
        z: inv * inv * start.z + 2 * inv * t * b.z + t * t * end.z,
      });
    }
  }
  smooth.push(smooth[0]);
  return new Track(smooth);
}

const circle = new Track(Array.from({ length: 121 }, (_, index) => ringPoint(-index * Math.PI / 60)));
const schoolCross = loop([[-86.2, 110.2], [-86.2, -110.2], [102.2, -110.2], [102.2, 110.2]]);
const schoolEastToWest = loop([[-17, -1.8], [-89.8, -1.8], [-89.8, 113.8], [1.8, 113.8],
  [1.8, 17], [3.5, 11.9], [8.8, 8.8], [12.5, 0], [8.8, -8.8], [0, -12.5], [-8.8, -8.8], [-12.2, -3.5]]);
const marketApproach = loop([[102.2, -110.2], [102.2, 110.2], [1.8, 110.2], [1.8, 17],
  [3.5, 11.9], [8.8, 8.8], [12.5, 0], [8.8, -8.8], [1.8, -12.4], [1.8, -110.2]]);
const eastboundFeeder = loop([[17, 1.8], [105.8, 1.8], [105.8, -113.8], [-1.8, -113.8],
  [-1.8, -17], [-3.5, -12.0], [-8.8, -8.8], [-12.5, 0], [-8.8, 8.8], [0, 12.5], [8.8, 8.8], [12.2, 3.5]]);
const southFollower = loop([[1.8, 110.2], [1.8, 17], [3.5, 11.9], [8.8, 8.8], [12.2, 3.5],
  [17, 1.8], [102.2, 1.8], [102.2, 110.2]]);

function rightLane(centerline: readonly [number, number][]): Track {
  const points = centerline.map(([x, z]) => ({ x, z }));
  return loop(points.map((point, i) => {
    const incoming = right(angleBetween(points.at(i - 1)!, point));
    const outgoing = right(angleBetween(point, points[(i + 1) % points.length]));
    const laneOffset = 1.8 / (1 + dot(incoming, outgoing));
    return [point.x + (incoming.x + outgoing.x) * laneOffset, point.z + (incoming.z + outgoing.z) * laneOffset];
  }));
}

const marketNorthbound = rightLane([[-88, -112], [-88, 112], [104, 112], [104, -112]]);
const schoolSouthbound = rightLane([[-88, -112], [-88, 112], [-145, 150], [-193, 150],
  [-193, -150], [-142, -211], [0, -211], [0, -112]]);
const perimeter: [number, number][] = [
  [-193, -150], [-142, -211], [173, -211], [228, -151],
  [228, 151], [165, 211], [-144, 211], [-193, 150],
];
const outboundPerimeter = rightLane(perimeter);
const inboundPerimeter = rightLane([...perimeter].reverse());
const oldTownRoute = rightLane([[-193, 0], [-145, 0], [-145, 150], [-193, 150]]);
const communityRoute = rightLane([[104, 112], [104, 211], [165, 211], [228, 151], [228, 79], [176, 112]]);


const outerLoop: [number, number][] = [
  [-390, -234], [-288, -334], [-145, -394], [267, -394], [402, -259],
  [402, 224], [322, 344], [177, 394], [-276, 394], [-390, 280],
];
const outerClockwise = rightLane(outerLoop);
const outerCounter = rightLane([...outerLoop].reverse());
const campusRoute = rightLane([[0, -211], [0, -394], [104, -394], [104, -211]]);
const skylineRoute = rightLane([[228, -112], [402, -112], [402, 79], [228, 79]]);
// The outer lanes sit 5.25 m from the centre on both Skyline boulevards.
const skylineOuter = loop([[229.8, -106.75], [400.2, -106.75], [400.2, 73.75], [229.8, 73.75]]);
const skylineReturn = loop([[226.2, 84.25], [403.8, 84.25], [403.8, -117.25], [226.2, -117.25]]);
const artisans = loop([[-338.35, 75], [-253.65, 75], [-253.65, 150], [-338.35, 150]]);
const studios = loop([[174.7, -300], [265.2, -300], [265.2, -212.8], [174.7, -212.8]]);
const marinaClockwise = rightLane(marinaLoop);
const marinaCounter = rightLane([...marinaLoop].reverse());
const vineyardRoute = rightLane([...cypressDrive, [-214,-302.5]]);
const parkCircuit = rightLane(greenLoop);
const villageRoute = rightLane([[-88, 211], [0, 211], [0, 394], [-88, 394]]);
const orchardRoute = rightLane([[-390, 0], [-390, -234], [-288, -334], [-145, -394],
  [0, -394], [0, -211], [-142, -211], [-193, -150], [-193, 0]]);

export interface Interference {
  priorityActor: string;
  baselineTargetMps: number;
  constrainedTargetMps: number;
}

interface TrafficCar {
  id: string;
  track: Track;
  position: number;
  speed: number;
  target: number;
  cruise: number;
  headway: number;
  acceleration: number;
  color: string;
  holdUntil: number;
  stoppedAt: Set<string>;
  blockedTicks: number;
  retreat: number;
}

function pose(car: TrafficCar): VehiclePose {
  const { x, z, heading } = car.track.at(car.position);
  return { x, z, heading, indicator: undefined, wheelAngle: 0, id: car.id, speed: car.speed, color: car.color, brake: car.acceleration < -0.55 || car.target < 0.05 && car.speed < 0.15 ? 1 : 0 };
}

function startPosition(track: Track, point: Point): number {
  let best = Infinity;
  let position = 0;
  for (let i = 1; i < track.points.length; i++) {
    const projected = project(point, track.points[i - 1], track.points[i]);
    if (projected.distance < best) {
      best = projected.distance;
      position = track.lengths[i - 1] + projected.progress * (track.lengths[i] - track.lengths[i - 1]);
    }
  }
  return position;
}

interface CrossingWalker {
  id: string;
  crossing: Crossing;
  side: number;
  approach: number;
  across: number;
  pace: number;
  crossingSpeed: number;
  paused?: boolean;
  blockedByPlayer?: boolean;
  lookTicks: number;
  startTick: number;
  color: string;
  state: PedestrianSnapshot['state'];
  heading: number;
  walkDirection: number;
  sidewalkDistance: number;
  sidewalkDirection: number;
  sidewalkLeg: 'passing' | 'departing' | 'away' | 'returning';
  pauseTicks: number;
}

const sidewalkRoutes = [
  { mode: 'roundabout', from: { x: 5.12, z: 27 }, to: { x: 5.12, z: 51 }, color: '#516a86', pace: 1.03, offset: 2 },
  { mode: 'roundabout', from: { x: -5.36, z: 26 }, to: { x: -5.36, z: 48 }, color: '#72596b', pace: 1.22, offset: 38 },
  { mode: 'intersection', from: { x: -93.24, z: 14 }, to: { x: -93.24, z: 36 }, color: '#82664d', pace: 1.16, offset: 2 },
  { mode: 'intersection', from: { x: -82.96, z: 14 }, to: { x: -82.96, z: 31 }, color: '#4e7971', pace: 1.03, offset: 18 },
  { mode: 'rain', from: { x: 65, z: -5.27 }, to: { x: 85, z: -5.27 }, color: '#785458', pace: 1.16, offset: 26 },
  { mode: 'rain', from: { x: 71, z: 5.16 }, to: { x: 85, z: 5.16 }, color: '#52728b', pace: 1.04, offset: 4 },
  { mode: 'parking', from: { x: -94.17, z: -102 }, to: { x: -94.17, z: -88 }, color: '#697950', pace: 1.13, offset: 6 },
  { mode: 'parking', from: { x: -81.91, z: -106 }, to: { x: -81.91, z: -88 }, color: '#786276', pace: 1.22, offset: 3 },
  { mode: 'free', from: { x: 243, z: 156.6 }, to: { x: 319, z: 156.6 }, color: '#cb7853', pace: 1.16, offset: 29 },
  { mode: 'free', from: { x: 251, z: 156.1 }, to: { x: 325, z: 156.1 }, color: '#759a9c', pace: 1.04, offset: 38 },
  { mode: 'free', from: { x: 250, z: 272.5 }, to: { x: 312, z: 272.5 }, color: '#cb9c47', pace: 1.13, offset: 6 },
  { mode: 'free', from: { x: -328, z: 78.8 }, to: { x: -267, z: 78.8 }, color: '#536885', pace: 1.14, offset: 10 },
  { mode: 'free', from: { x: 190, z: -303.8 }, to: { x: 252, z: -303.8 }, color: '#b06146', pace: 1.25, offset: 6 },
  { mode: 'free', from: { x: -178, z: 4.85 }, to: { x: -153, z: 4.85 }, color: '#88634c', pace: 1.07, offset: 5 },
  { mode: 'free', from: { x: -136, z: -5.15 }, to: { x: -110, z: -5.15 }, color: '#4e6265', pace: 1.22, offset: 8 },
  { mode: 'free', from: { x: 98.73, z: 158 }, to: { x: 98.73, z: 183 }, color: '#995f65', pace: 1.09, offset: 2 },
  { mode: 'free', from: { x: 222.27, z: 104 }, to: { x: 222.27, z: 135 }, color: '#7a7659', pace: 1.15, offset: 12 },
  { mode: 'free', from: { x: 233.75, z: -44 }, to: { x: 233.75, z: -12 }, color: '#5d6d8c', pace: 1.25, offset: 3 },
  { mode: 'free', from: { x: 28, z: -205.30 }, to: { x: 53, z: -205.30 }, color: '#96674d', pace: 1.12, offset: 9 },
  { mode: 'free', from: { x: 233.5, z: 31 }, to: { x: 233.5, z: 57 }, color: '#947261', pace: 1.16, offset: 6 },
  { mode: 'free', from: { x: 111, z: 205.72 }, to: { x: 120, z: 205.72 }, color: '#4d6d62', pace: 1.08, offset: 7 },
  { mode: 'free', from: { x: -187.6, z: 132 }, to: { x: -187.6, z: 142 }, color: '#6f6453', pace: 1.14, offset: 3 },
  { mode: 'free', from: { x: 109.58, z: -66 }, to: { x: 109.58, z: -52 }, color: '#785675', pace: 1.14, offset: 4 },
  { mode: 'free', from: { x: -149.6, z: 23 }, to: { x: -149.6, z: 47 }, color: '#a37250', pace: 1.03, offset: 5 },
  { mode: 'free', from: { x: -122.1, z: 141.05 }, to: { x: -101.7, z: 127.45 }, color: '#73576a', pace: 1.1, offset: 9 },
] as const

type SidewalkRoute = typeof sidewalkRoutes[number]

function sidewalkPedestrian(route: SidewalkRoute, tick: number): PedestrianSnapshot {
  const walkTime = distance(route.from, route.to) / route.pace
  const leg = walkTime + 1.65
  const cycleTime = (tick * DT + route.offset) % (leg * 2)
  const back = cycleTime >= leg
  const time = cycleTime % leg
  const position = Math.min(walkTime, time) * route.pace
  const start = back ? route.to : route.from
  const bearing = angleBetween(start, back ? route.from : route.to)
  const turn = clamp((time - walkTime) / (leg - walkTime), 0, 1)
  return {
    ...offset(start, bearing, position),
    id: `sidewalk-${route.mode}-${route.color}`,
    color: route.color,
    speed: time < walkTime ? route.pace : 0,
    state: 'walkingAlong',
    heading: bearing + Math.PI * turn,
  }
}

const stopRegulars: PedestrianSnapshot[] = BUS_STOPS.flatMap(stop => {
  const curb = offset(stop, stop.heading - Math.PI / 2, 1.45);
  return [
    { ...offset(curb, stop.heading, 1.6), id: `stop-${stop.id}-near`, heading: stop.heading - 1,
      color: '#97684a', speed: 0, state: 'clear' },
    { ...offset(curb, stop.heading, -.85), id: `stop-${stop.id}-far`, heading: stop.heading + 1.8,
      color: '#657b91', speed: 0, state: 'clear' },
  ];
});
const sidewalkGatherings: PedestrianSnapshot[] = [
  ...stopRegulars,
  { id: 'souk-shopper', x: -169.5, z: 5.84, heading: Math.PI, color: '#8a5344', speed: 0, state: 'clear' },
  { id: 'souk-vendor', x: -167.86, z: 5.91, heading: -1.8, color: '#597471', speed: 0, state: 'clear' },
  { id: 'gardens-neighbor', x: -187.3, z: 139, heading: -2, color: '#ab8f5e', speed: 0, state: 'clear' },
  { id: 'community-neighbor', x: 138, z: 205.7, heading: 2.2, color: '#77668c', speed: 0, state: 'clear' },
  { id: 'market-neighbor', x: 109.69, z: -40, heading: 0, color: '#5c745c', speed: 0, state: 'clear' },
];

type SpawnCar = (id: string, track: Track, point: Point, cruise: number, holdUntil?: number) => void;
type AddWalker = (crossingId: string, seconds: number, side: number, passerby?: boolean) => void;

function populateDrill(spec: SessionSpec, spawn: SpawnCar, addWalker: AddWalker, pedestrianRandom: () => number) {
  const layout = drillLayout(spec);
  const { spawn: start, crossing, lane } = layout;
  const count = spec.density === 'light' ? 1 : spec.density === 'busy' ? 3 : 2;
  const variation = randomStream(spec.seed ^ 0x084ee7fa);
  const walkersAt = (id: string, delay = 0) => {
    const side = pedestrianRandom() < .5 ? 1 : -1;
    const passing = pedestrianRandom() < (count === 1 ? .5 : count === 2 ? .2 : .05);
    addWalker(id, delay + pedestrianRandom() * 1.8, side, passing);
    if (count === 3) addWalker(id, delay + 1.5 + pedestrianRandom() * 2, -side);
  };
  switch (spec.drill) {
    case 'roundabout': {
      const arc = variation() * Math.PI * 2;
      for (let i = 0; i < count; i++) {
        const phase = arc + i * Math.PI * 2 / count + variation() * .42;
        spawn('circulator-' + i, circle, ringPoint(phase), 5.6);
      }
      walkersAt('olive-south-crossing');
      break;
    }
    case 'intersection':
    case 'left': {
      const northbound = start.heading === 0;
      const gap = 24 + variation() * 25;
      for (let i = 0; i < count; i++) {
        const along = gap + 21 * i;
        if (northbound && along < 70) {
          spawn('school-priority-' + i, schoolEastToWest, { x: -88 + along, z: -1.8 }, 8.5);
        } else if (!northbound) {
          spawn('school-priority-' + i, schoolCross, { x: -86.2, z: along }, 8);
        } else {
          spawn('school-inbound-' + i, schoolSouthbound, { x: -89.8, z: -63 }, 7);
        }
      }
      if (spec.drill === 'left') {
        const along = 25 + variation() * 30;
        if (northbound) spawn('school-oncoming', schoolSouthbound, { x: -89.8, z: -along }, 7.2);
        else spawn('school-oncoming', schoolEastToWest, { x: -88 + along, z: -1.8 }, 8.5);
      }
      if (count > 1 && variation() < .5) walkersAt('school-north-crossing', 2);
      break;
    }
    case 'rain':
    case 'traffic': {
      const wet = spec.drill === 'rain';
      const southbound = start.heading === Math.PI;
      const crossTraffic = wet ? marketApproach : eastboundFeeder;
      for (let i = 0; i < count; i++) {
        const along = 19 + variation() * 9 + 23 * i;
        spawn('market-cross-' + i, crossTraffic, wet ? { x: 102.2, z: -along } : { x: 104 - along, z: 1.8 }, 8.5);
      }
      if (!wet) {
        const ownTrack = southbound ? marketApproach : marketNorthbound;
        spawn('market-queue', ownTrack, offset(start, start.heading, 15), 7, Math.round(variation() * 120));
        if (count > 1) spawn('market-opposing', southbound ? marketNorthbound : marketApproach,
          { x: southbound ? 105.8 : 102.2, z: southbound ? 39 : -39 }, 9);
      }
      walkersAt('market-west-crossing', variation() * 4);
      break;
    }
    case 'parking': {
      for (let i = 0; i < count; i++) {
        spawn('parking-through-' + i, schoolCross, { x: -86.2, z: -50 + 12 * i }, 6.5, Math.round(240 + variation() * 240));
      }
      break;
    }
    case 'crossing': {
      const roads: Record<string, [Track, Track]> = {
        'promenade-crossing': [inboundPerimeter, outboundPerimeter],
        'plaza-crossing': [outerCounter, outerClockwise],
        'gardens-crossing': [marketNorthbound, marketApproach],
        'ridge-crossing': [outboundPerimeter, inboundPerimeter],
      };
      const [same, opposite] = roads[crossing!];
      const opposing = start.heading < Math.PI ? opposite : same;
      walkersAt(crossing!);
      for (let i = 1; i < count; i++) {
        const ahead = 15 + variation() * 4 + (i - 1) * 12;
        spawn('crossing-opposing-' + i, opposing, offset(layout.center, start.heading, ahead), 7.8);
      }
      break;
    }
    case 'lane':
    case 'following': {
      const follow = spec.drill === 'following';
      const target = lane > 3.5 ? skylineOuter : skylineRoute;
      if (follow) {
        spawn('practice-leader', target, offset(start, start.heading, 10 + variation() * 4), 7, 40);
      }
      const adjacent = follow ? (target === skylineOuter ? skylineRoute : skylineOuter) : target;
      for (let i = 0; i < count; i++) {
        const along = i === 0 ? -8 - variation() * 20 : i === 1 ? 14 + variation() * 10 : 43;
        spawn('skyline-next-' + i, adjacent, offset(start, start.heading, along), 9.5 + variation() * 2);
      }
      spawn('skyline-opposing', skylineReturn, offset(start, start.heading, 65), 10.2);
      break;
    }
  }
}

export class TrafficSystem {
  private readonly cars: TrafficCar[] = [];
  private readonly walkers: CrossingWalker[] = [];
  private tick = 0;
  private clearanceTicks = 0;
  private currentSignals: SignalSnapshot[];
  private playerSignal?: TurnSignal;
  private readonly sidewalks: { route: SidewalkRoute; paused: number; person: PedestrianSnapshot }[];

  constructor(private readonly spec: SessionSpec) {
    this.currentSignals = signalsAt(0, signalMode(spec), spec.seed);
    this.sidewalks = sidewalkRoutes.filter(route => spec.mode === 'free' || route.mode === spec.mode)
      .map(route => ({ route, paused: 0, person: sidewalkPedestrian(route, 0) }));
    const random = randomStream(spec.seed ^ 0xc6cb95e1);
    const driverRandom = randomStream(spec.seed ^ 0x367ba2e1);
    const pedestrianRandom = randomStream(spec.seed ^ 0x3296ec9e);
    const spawn = (id: string, track: Track, point: Point, cruise: number, holdUntil = 0) => {
      const speed = cruise + (random() - 0.5) * 1.6;
      this.cars.push({
        id, track, headway: 1.6 + driverRandom() * .8, position: startPosition(track, point), speed: holdUntil ? 0 : speed * 0.86,
        target: speed, cruise: speed, acceleration: 0, color: COLORS[this.cars.length % COLORS.length], holdUntil, stoppedAt: new Set(), blockedTicks: 0, retreat: 0,
      });
    };
    const addWalker = (crossingId: string, seconds: number, side: number, passerby = false) => {
      const crossing = NEIGHBORHOOD.crossings.find(item => item.id === crossingId);
      if (!crossing) return;
      const nearRoundabout = crossingId === 'olive-south-crossing';
      const sidewalkDirection = ['olive-south-crossing', 'market-west-crossing', 'old-town-crossing', 'promenade-crossing']
        .includes(crossingId) ? -1 : 1;
      this.walkers.push({
        crossing, id: `${crossing.id}-${this.walkers.length}`, side, startTick: Math.round(seconds * 60),
        approach: passerby ? sidewalkDirection * 9 : nearRoundabout ? -1.7 : -3.8, across: 0, pace: 1.15 + pedestrianRandom() * 0.24,
        crossingSpeed: 0, lookTicks: 0,
        state: passerby ? 'walkingAlong' : 'approachingCurb', color: nearRoundabout ? '#b78435' : '#71697e',
        heading: crossing.heading,
        walkDirection: passerby ? sidewalkDirection : 1,
        sidewalkDistance: sidewalkDirection * (passerby ? 13 : 7 + pedestrianRandom() * 6),
        sidewalkDirection,
        sidewalkLeg: passerby ? 'passing' : 'returning', pauseTicks: Math.round(180 + pedestrianRandom() * 250),
      });
    };

    if (spec.drill) {
      populateDrill(spec, spawn, addWalker, pedestrianRandom);
      return;
    }

    if (spec.mode === 'roundabout' || spec.mode === 'free') {
      // Practice keeps a repeatable stream of gaps. In town both cars take
      // actual exits, then rejoin from the north and south approaches.
      const free = spec.mode === 'free';
      spawn('circulator-a', free ? eastboundFeeder : circle, ringPoint(2.75), free ? 9.5 : 6.1);
      spawn('circulator-b', free ? marketApproach : circle, ringPoint(-0.8), free ? 9 : 5.7);
      spawn('following-saloon', southFollower, { x: 1.8, z: 62 }, 9.7);
      addWalker('olive-south-crossing', 0, 1);
      addWalker('olive-south-crossing', 0.5, -1, true);
    }
    if (spec.mode === 'intersection' || spec.mode === 'free') {
      spawn('school-priority-a', schoolEastToWest, { x: -35, z: -1.8 }, 10.0);
      spawn('school-priority-b', schoolEastToWest, { x: -7, z: -1.8 }, 9.1);
      if (spec.mode === 'intersection') addWalker('school-north-crossing', 8, -1, true);
    }
    if (spec.mode === 'rain' || spec.mode === 'free') {
      spawn('market-north-a', marketApproach, { x: 102.2, z: -43 }, 8.5);
      spawn('market-west-a', eastboundFeeder, { x: 35, z: 1.8 }, 8.1);
      addWalker('market-west-crossing', 6, 1);
    }
    if (spec.mode === 'parking') spawn('parking-through', schoolCross, { x: -86.2, z: -40 }, 6.5, 350);
    if (spec.mode === 'free') {
      spawn('market-commuter', marketApproach, { x: 102.2, z: -74 }, 10.2);
      spawn('school-commuter', schoolCross, { x: -86.2, z: 90 }, 9.8);
      spawn('ridge-estate', outboundPerimeter, { x: 36, z: -209.2 }, 11.5);
      spawn('promenade-ev', inboundPerimeter, { x: 229.8, z: 132 }, 9.3);
      spawn('gardens-hatch', outboundPerimeter, { x: -78, z: 209.2 }, 9.2);
      spawn('terrace-saloon', inboundPerimeter, { x: -191.2, z: -47 }, 9.6);
      spawn('old-town-van', oldTownRoute, { x: -179, z: 1.8 }, 6.7);
      spawn('community-crossover', communityRoute, { x: 102.2, z: 128 }, 7.5);
      spawn('promenade-shuttle-van', outboundPerimeter, { x: 226.2, z: -54 }, 8.4);
      spawn('gardens-delivery-van', inboundPerimeter, { x: -64, z: 212.8 }, 8.1);
      addWalker('old-town-crossing', 0, 1);
      addWalker('community-crossing', .15, -1);
      addWalker('promenade-crossing', .8, 1);
      const commuterRoutes = [
        [campusRoute, 'campus', 8], [skylineRoute, 'skyline', 10],
        [villageRoute, 'village', 7], [orchardRoute, 'orchard', 9],
        [artisans, 'kiln', 6], [studios, 'studio', 7], [parkCircuit, 'green', 7],
        [skylineOuter, 'skyline-crossover', 11], [skylineReturn, 'skyline-ev', 10],
        [marinaClockwise, 'marina', 7], [marinaCounter, 'pier', 8], [vineyardRoute, 'vineyard', 6],
        [outerClockwise, 'outer-east', 12], [outerCounter, 'outer-west', 11],
      ] as const;
      for (const [track, district, speed] of commuterRoutes) {
        const count = Math.ceil(track.length / 330);
        for (let i = 0; i < count; i++) {
          const point = track.at(track.length * (i + .35) / count);
          if (this.cars.some(car => distance(pose(car), point) < 15)) continue;
          spawn(district + '-' + ['hatch', 'van', 'estate', 'saloon'][i % 4] + '-' + i, track, point, speed);
        }
      }
      for (const crossing of NEIGHBORHOOD.crossings) {
        if (this.walkers.some(w => w.crossing === crossing)) continue;
        // Leave time for the first wave of vehicles to clear the school junction.
        const school = crossing.id === 'school-north-crossing';
        addWalker(crossing.id, school ? 12 : pedestrianRandom() * 9, pedestrianRandom() < .5 ? -1 : 1);
        const walker = this.walkers.at(-1)!;
        walker.color = COLORS[this.walkers.length % COLORS.length];
        if (school) {
          walker.side = 1;
          walker.approach = 3.8;
          walker.walkDirection = -1;
        }
      }
    }
  }

  get signals(): readonly SignalSnapshot[] {
    return this.currentSignals;
  }

  get vehicles(): VehiclePose[] {
    return this.cars.map(car => {
      const vehicle = pose(car);
      const track = car.track;
      const bend = angleDelta(track.headingAt(car.position + 2), track.headingAt(car.position - 2));
      vehicle.wheelAngle = clamp(Math.atan(2.53 * bend / 4), -.57, .57);
      // Signal from the approach through the apex. Exclude the long park curves.
      const past = track.headingAt(car.position - 4);
      const future = track.headingAt(car.position + clamp(car.speed * 2, 9, 19));
      const turn = angleDelta(future, past);
      if (Math.abs(turn) > .92 && Math.hypot(vehicle.x,vehicle.z) > 25) {
        vehicle.indicator = turn > 0 ? 'right' : 'left';
      }
      return vehicle;
    });
  }

  get pedestrians(): PedestrianSnapshot[] {
    const crossings: PedestrianSnapshot[] = this.walkers.map(walker => {
      const { state } = walker;
      const point = walkerPoint(walker);
      const resting = state === 'waitingToCross' || state === 'clear' || walker.paused || this.tick < walker.startTick;
      const speed = resting ? 0 : state === 'crossing' ? walker.crossingSpeed : walker.pace;
      return { id: walker.id, ...point, color: walker.color, speed, heading: walker.heading, state,
        blockedByPlayer: walker.blockedByPlayer };
    });
    return crossings.concat(this.sidewalks.map(walk => walk.person),
      this.spec.mode === 'free' ? sidewalkGatherings : []);
  }

  step(tick: number, player: PlayerSnapshot, weather: string, signal?: TurnSignal): void {
    this.playerSignal = signal;
    this.tick = tick;
    const nextSignals = signalsAt(tick - this.clearanceTicks, signalMode(this.spec), this.spec.seed);
    // Extend all-red before the next approach gets red-amber. A turning
    // vehicle may still be between the west stop line and the far curb.
    if (this.currentSignals.every(s => s.phase === 'red') &&
        nextSignals.some(s => s.phase === 'redAmber') &&
        (inMarketJunction(player) || this.cars.some(car => inMarketJunction(pose(car))))) {
      this.clearanceTicks++;
    } else {
      this.currentSignals = nextSignals;
    }
    if (tick % 3 === 0 || tick === 1) {
      const vehicles = this.cars.map(pose);
      for (let index = 0; index < this.cars.length; index++) {
        const car = this.cars[index];
        const own = vehicles[index];
        for (const control of NEIGHBORHOOD.controls) {
          if (control.kind !== 'stop') continue;
          const separation = distance(own, control.line);
          if (separation > 10) car.stoppedAt.delete(control.id);
          if (car.speed > 0.12 || separation > 4) continue;
          const sense = car.track.ahead(car.position, control.line, 5);
          if (sense.ahead >= 1.8 && sense.ahead < 3.6 && sense.lateral < control.laneWidth * .4) car.stoppedAt.add(control.id);
        }
      }
      const targets = this.cars.map((car, index) => this.speedTarget(car, vehicles[index], vehicles, tick, player, weather));
      for (let i = 0; i < targets.length; i++) this.cars[i].target = targets[i];
    }

    const bodies = this.cars.map(car => ({ ...pose(car), ...VEHICLE_FOOTPRINT }));
    const stationary = [...NEIGHBORHOOD.parked, player].map(vehicle => ({ ...vehicle, ...VEHICLE_FOOTPRINT }));
    const blocker = (proposed: typeof bodies[number], candidates: typeof bodies) => candidates.find(other =>
      other.id !== proposed.id && distance(proposed, other) < VEHICLE_DIAGONAL && rectangleContact(proposed, other));
    const stalledAgainst = this.cars.map((car, index) => {
      if (car.speed > .2) return undefined;
      return blocker({ ...bodies[index], ...car.track.at(car.position + .12) }, bodies);
    });

    const playerBody = stationary.at(-1)!;
    const crossingPeople = this.walkers.filter(w => w.state === 'crossing').map(w => walkerPoint(w));
    let pedestrians: readonly PedestrianSnapshot[] | undefined;
    for (const [index, car] of this.cars.entries()) {
      const rival = stalledAgainst[index];
      const rivalIndex = rival ? bodies.findIndex(body => body.id === rival.id) : -1;
      const mutualBlock = rivalIndex >= 0 && stalledAgainst[rivalIndex]?.id === car.id;
      car.blockedTicks = mutualBlock && index > rivalIndex ? car.blockedTicks + 1 : 0;
      if (car.blockedTicks === 60) car.retreat = 3.4;
      if (car.retreat > 0) {
        const backStep = Math.min(car.retreat, DT * .85);
        const back = (car.position - backStep + car.track.length) % car.track.length;
        const proposed = { ...bodies[index], ...car.track.at(back) };
        // If two cars reached the same conflict, the later one gives back space.
        pedestrians ??= this.pedestrians;
        if (blocker(proposed, bodies) || blocker(proposed, stationary)) {
          car.retreat = 0;
        } else if (!pedestrians.some(pedestrian => circleContact(proposed, pedestrian, .26))) {
          car.position = back;
          car.retreat -= backStep;
        }
        car.target = 0;
        car.speed = 0;
        car.acceleration = 0;
      } else {
        const targetAcceleration = clamp((car.target - car.speed) * 3, -7, 2.3);
        car.acceleration = approach(car.acceleration, targetAcceleration, DT * (targetAcceleration < -3 ? 26 : 9));
        const oldSpeed = car.speed;
        car.speed = Math.max(0, car.speed + car.acceleration * DT);
        const next = (car.position + (oldSpeed + car.speed) * DT * 0.5) % car.track.length;
        const proposed = { ...bodies[index], ...car.track.at(next) };
        if (blocker(proposed, bodies)
          || distance(proposed, player) < 5 && rectangleContact(proposed, playerBody)
          || crossingPeople.some(person => distance(proposed, person) < 3 && circleContact(proposed, person, .28))) {
          car.speed = 0;
          car.acceleration = 0;
          car.target = 0;
        } else {
          car.position = next;
        }
      }
      bodies[index] = { ...pose(car), ...VEHICLE_FOOTPRINT };
    }

    for (const walk of this.sidewalks) {
      const next = sidewalkPedestrian(walk.route, tick - walk.paused);
      if (pedestrianHazard(player, walk.person, next, next.heading, next.speed)) {
        walk.paused++;
        walk.person = { ...walk.person, speed: 0 };
      } else {
        walk.person = next;
      }
    }
    for (const walker of this.walkers) {
      walker.paused = false;
      walker.blockedByPlayer = false;
      if (tick >= walker.startTick) this.stepWalker(walker, tick, player, bodies);
      const facing = walker.state === 'crossing' || walker.state === 'waitingToCross'
        ? walker.crossing.heading - walker.side * Math.PI / 2
        : walker.crossing.heading + (walker.walkDirection < 0 ? Math.PI : 0);
      walker.heading += clamp(angleDelta(facing, walker.heading), -5.2 * DT, 5.2 * DT);
    }
  }

  private stepWalker(walker: CrossingWalker, tick: number, player: PlayerSnapshot, vehicles: readonly VehiclePose[]): void {
    if (walker.state === 'clear') {
      if (walker.sidewalkLeg === 'departing') {
        walker.state = 'walkingAlong';
        walker.sidewalkLeg = 'away';
      } else if (walker.sidewalkLeg === 'away' && this.spec.mode === 'free') {
        walker.state = 'approachingCurb';
        walker.sidewalkLeg = 'returning';
        walker.walkDirection = -walker.sidewalkDirection;
      }
      return;
    }
    if (walker.state === 'walkingAlong' || walker.state === 'approachingCurb') {
      const goal = walker.state === 'walkingAlong' ? walker.sidewalkDistance : 0;
      const next = approach(walker.approach, goal, walker.pace * DT);
      const heading = walker.crossing.heading + (walker.walkDirection < 0 ? Math.PI : 0);
      walker.paused = !!pedestrianHazard(player, walkerPoint(walker), walkerPoint(walker, 0, next), heading, walker.pace);
      if (walker.paused) return;
      walker.approach = next;
      if (walker.state === 'approachingCurb') {
        if (next === 0) walker.state = 'waitingToCross';
        return;
      }
      if (walker.approach === walker.sidewalkDistance) {
        walker.state = 'clear';
        walker.startTick = tick + walker.pauseTicks;
      }
      return;
    }
    if (walker.state === 'waitingToCross') {
      // Look both ways and require a continuous gap before stepping off the curb.
      const blocked = pedestrianGapBlocked(walker.crossing, player, player.signedSpeed)
        || vehicles.some(vehicle => distance(vehicle, walker.crossing) < 65 && pedestrianGapBlocked(walker.crossing, vehicle));
      walker.lookTicks = blocked ? 0 : walker.lookTicks + 1;
      if (walker.lookTicks >= 21) {
        walker.lookTicks = 0;
        walker.state = 'crossing';
        walker.crossingSpeed = walker.pace;
      }
      return;
    }
    // A driver can accelerate or reverse after the pedestrian committed.
    const danger = pedestrianGapBlocked(walker.crossing, player, player.signedSpeed, 2.5);
    walker.crossingSpeed = approach(walker.crossingSpeed, danger ? 1.76 : walker.pace, 1.6 * DT);
    const next = walker.across + walker.crossingSpeed * DT;
    const heading = walker.crossing.heading - walker.side * Math.PI / 2;
    const hazard = pedestrianHazard(player, walkerPoint(walker), walkerPoint(walker, next), heading, walker.pace);
    if (hazard) {
      // Only an actual obstruction counts as a blocked crossing for scoring.
      walker.blockedByPlayer = hazard === 'blocked';
      walker.crossingSpeed = 0;
      return;
    }
    walker.across = next;
    if (walker.across >= walker.crossing.width + 1.1) {
      walker.side = -walker.side;
      walker.across = 0;
      walker.walkDirection = walker.sidewalkDirection;
      walker.sidewalkLeg = 'departing';
      walker.state = 'clear';
      walker.startTick = tick + 1;
    }
  }

  interference(
    player: PlayerSnapshot, priorityActor: string, tick: number, weather: string,
    observedVehicles = this.vehicles,
  ): Interference | undefined {
    const car = this.cars.find(candidate => candidate.id === priorityActor);
    if (!car || car.speed < 1.2) return undefined;
    const actor = pose(car);
    const baseline = this.speedTarget(car, actor, observedVehicles, tick, undefined, weather);
    const constrained = this.speedTarget(car, actor, observedVehicles, tick, player, weather);
    if (baseline - constrained < 0.75 || car.speed - constrained < 0.55) return undefined;
    return {
      priorityActor,
      baselineTargetMps: baseline,
      constrainedTargetMps: constrained,
    };
  }

  private speedTarget(
    car: TrafficCar, own: VehiclePose, all: readonly VehiclePose[],
    tick: number, player: PlayerSnapshot | undefined, weather: string,
  ): number {
    if (tick < car.holdUntil) return 0;
    const grip = weather === 'rain' ? 2.8 : 3.6;
    const cruise = this.spec.mode === 'free' ? Math.min(car.cruise, car.track.safeSpeed(car.position, grip * .6)) : car.cruise;
    let target = cruise * (weather === 'rain' ? 0.84 : 1);
    if (car.id === 'practice-leader') {
      const slowdown = 340 + (this.spec.seed >>> 0) % 180;
      if (tick >= slowdown && tick < slowdown + 200) target = Math.min(target, 1.4);
    }
    for (const hump of humps) {
      const ahead = (own.z - hump.z) * Math.cos(own.heading);
      if (ahead > -3 && ahead < 24 && Math.abs(own.x - hump.x) < hump.width / 2) {
        target = Math.min(target, Math.sqrt(4.2 ** 2 + 3.4 * Math.max(0, ahead - 4)));
      }
    }
    const lookAhead = car.track.at(car.position + 5);
    if (this.spec.mode !== 'free' && Math.cos(lookAhead.heading - own.heading) < .82) target = Math.min(target, 5);


    for (const leader of [...all, ...NEIGHBORHOOD.parked, ...(player ? [player] : [])]) {
      if (leader.id === car.id || distance(own, leader) > 35) continue;
      const sense = car.track.ahead(car.position, leader, 35);
      if (sense.ahead < .05) continue;
      if (sense.lateral > 1.95) {
        // A driver pulling out from the curb gets room before the car enters
        // our lane. An indicator alone warrants easing off, not a full stop.
        if (leader !== player || sense.lateral > 4.2 || sense.ahead > 28 || player.signedSpeed < 0) continue;
        const lane = car.track.at(car.position + sense.ahead);
        const relative = angleDelta(player.heading, lane.heading);
        if (Math.abs(relative) > .75) continue;
        const side = Math.sign(dot(minus(player, lane), right(lane.heading)));
        const indicating = this.playerSignal === (side > 0 ? 'left' : 'right');
        const closing = -side * Math.sin(relative) * player.signedSpeed;
        if (closing > .15 && sense.lateral - closing * 1.6 < 1.95) {
          const gap = sense.ahead - VEHICLE_LENGTH - car.speed * .9;
          target = Math.min(target, Math.max(0, player.signedSpeed + gap * .6));
        } else if (indicating && (player.throttle > .05 || player.speed > .25)) {
          target = Math.min(target, Math.max(2, player.speed + (sense.ahead - 15) * .4));
        }
        continue;
      }
      const inFront = dot(minus(leader, own), forward(own.heading)) > 0;
      if (!inFront && sense.ahead < 7) continue;
      const alignment = Math.cos(leader.heading - own.heading);
      const leaderSpeed = Math.max(0, alignment * (leader === player ? player.signedSpeed : leader.speed));
      const sameStraightLane = alignment > 0.95 && Math.cos(lookAhead.heading - own.heading) > 0.985;
      if (sameStraightLane) {
        // Reserve enough road for the follower's response while the leader is braking.
        const gap = sense.ahead - VEHICLE_LENGTH - 1.7;
        const anticipatedSpeed = Math.max(0, leaderSpeed - grip * leader.brake * 0.55);
        const headway = (car.headway + (weather === 'rain' ? .65 : 0)) * Math.min(car.speed, leaderSpeed);
        const headwayTarget = Math.max(0, anticipatedSpeed + (gap - headway) * 0.65);
        const stoppingSpeed = Math.sqrt(anticipatedSpeed ** 2 + 2 * grip * Math.max(0, gap));
        target = Math.min(target, stoppingSpeed, headwayTarget);
      } else {
        const gap = Math.max(0, sense.ahead - 5.6);
        target = Math.min(target, Math.sqrt(leaderSpeed ** 2 + 2 * grip * gap), leaderSpeed + gap * 0.55);
      }
    }

    for (const walker of this.walkers) {
      if (tick < walker.startTick || walker.state === 'clear' || walker.state === 'walkingAlong') continue;
      const { crossing } = walker;
      if (distance(own, crossing) > 40) continue;
      const ahead = car.track.crosswalkAhead(car.position, crossing);
      const edgeToBumper = ahead - crossing.length / 2 - VEHICLE_LENGTH / 2;
      // Let any vehicle already on the stripes get its rear bumper clear.
      if (edgeToBumper < 0 || edgeToBumper > 34) continue;
      const timeToCurb = Math.abs(walker.approach) / walker.pace;
      const timeToClear = (ahead + crossing.length / 2 + VEHICLE_LENGTH / 2) / Math.max(1, car.speed);
      if (walker.state === 'approachingCurb' && timeToClear + .8 < timeToCurb) continue;
      target = Math.min(target, stoppingTarget(edgeToBumper - .85, grip));
    }

    for (const control of NEIGHBORHOOD.controls) {
      if (control.kind === 'yield' && car.track === circle) continue;
      if (distance(own, control.line) > 32) continue;
      const sense = car.track.ahead(car.position, control.line, 30);
      if (sense.lateral > control.laneWidth * .4 || sense.ahead < 0.5) continue;
      const onApproach = Math.cos(car.track.at(car.position + sense.ahead).heading - control.heading) > 0.73;
      if (!onApproach) continue;
      if (control.kind === 'stop' && !car.stoppedAt.has(control.id)) {
        target = Math.min(target, stoppingTarget(sense.ahead - 2.7, grip));
      }
      if (control.kind === 'signal') {
        const phase = this.currentSignals.find(s => s.id === control.id)!.phase;
        // A queued car may already be closer than the usual braking
        // margin. Measure available space from its bumper so it stays put.
        const canStopOnAmber = car.speed ** 2 / (2 * grip) + car.speed * .25 <= sense.ahead - VEHICLE_LENGTH / 2;
        if (requiresStop(phase) || phase === 'amber' && canStopOnAmber) {
          target = Math.min(target, stoppingTarget(sense.ahead - 2.7, grip));
        }
      }
      if (control.kind === 'yield' && circulatorPriority(control.line, [...all.filter(actor => actor.id !== car.id), ...(player ? [player] : [])], 4.4, true)) {
        target = Math.min(target, stoppingTarget(sense.ahead - 2.8, grip));
      }
    }

    // Oncoming cars can cross a left-turning path before the steering visibly changes.
    const turnAhead = car.track.at(car.position + 11);
    if (angleDelta(turnAhead.heading, own.heading) < -.30) {
      for (const other of this.cars) {
        if (other.track === car.track || other.speed < .75) continue;
        const oncoming = other.track.at(other.position);
        if (distance(own, oncoming) > 36 || Math.cos(oncoming.heading - own.heading) > -.72) continue;
        for (let step = 0; step <= 26; step += 2) {
          const future = other.track.at(other.position + step);
          const conflict = car.track.ahead(car.position, future, 16);
          if (conflict.lateral > 1.4 || conflict.ahead < 3.2) continue;
          const priorityArrival = step / other.speed;
          const ownArrival = conflict.ahead / Math.max(2, car.speed);
          if (priorityArrival > ownArrival + 1.25) continue;
          target = Math.min(target, stoppingTarget(conflict.ahead - 4.7, grip));
        }
      }
    }

    if (player) target = Math.min(target, playerConflictSpeed(car, own, player, grip));

    for (const crossingActor of all) {
      if (crossingActor.id === own.id || distance(own, crossingActor) >= 24) continue;
      // Vehicles already circulating have priority over movers on the entry leg.
      // The ordinary following check still responds to vehicles that reached the ring.
      if (Math.hypot(own.x, own.z) <= 14.5 && Math.hypot(crossingActor.x, crossingActor.z) > 14.5) continue;
      const headingDifference = angleDelta(crossingActor.heading, own.heading);
      const turningLeft = angleDelta(lookAhead.heading, own.heading) < -0.12;
      const priorityFromRight = Math.sin(headingDifference) < -0.32;
      const opposingPriority = turningLeft && Math.cos(headingDifference) < -0.65;
      if (!priorityFromRight && !opposingPriority) continue;

      // Evaluate the front corners at the occupied and soon-to-be occupied points.
      const motionHeading = crossingActor.heading;
      const actorSpeed = crossingActor.speed;
      const stationary = actorSpeed < 0.12;
      for (const predictionTime of stationary ? [0] : [0, 0.3, 0.65, 1.0]) {
        const future = offset(crossingActor, motionHeading, 1.9 + actorSpeed * predictionTime);
        const conflict = car.track.ahead(car.position, future, 18);
        const heading = car.track.at(car.position + conflict.ahead).heading;
        const anglesCross = Math.cos(heading - motionHeading) < 0.76;
        if (!anglesCross || conflict.lateral > 1.9 || conflict.ahead < 1.4) continue;
        if (stationary) {
          const body = { ...crossingActor, ...VEHICLE_FOOTPRINT };
          const trackPosition = car.position + conflict.ahead;
          const blocksTrack = [-1.5, -0.75, 0, 0.75, 1.5].some(delta => rectangleContact(
            body, { id: own.id, ...car.track.at(trackPosition + delta), ...VEHICLE_FOOTPRINT },
          ));
          if (!blocksTrack) continue;
        }
        const timeToConflict = (conflict.ahead - 2) / Math.max(car.speed, 2);
        if (timeToConflict > predictionTime + 1.8 || timeToConflict < predictionTime - 0.45) continue;
        target = Math.min(target, stoppingTarget(conflict.ahead - 4.7, grip));
      }
    }

    if (player && car.track === schoolEastToWest) {
      const conflict = car.track.ahead(car.position, { x: -86.2, z: -1.8 }, 20);
      const northApproach = player.z < -1.8 && player.z > -27 && Math.cos(player.heading) < -0.72;
      if (conflict.lateral < 0.6 && conflict.ahead > 2 && northApproach &&
        Math.abs(player.x + 89.8) < 2.2 && player.speed > 0.7) {
        target = Math.min(target, stoppingTarget(conflict.ahead - 3.7, grip));
      }
    }
    return target;
  }
}

// During a short interval the player's straight-line sweep is itself a rectangle.
// Signed displacement handles reversing without changing the vehicle orientation.
function playerSweep(player: PlayerSnapshot, from: number, to: number) {
  return {
    id: player.id, heading: player.heading, width: VEHICLE_WIDTH,
    length: VEHICLE_LENGTH + Math.abs(player.signedSpeed) * (to - from),
    ...offset(player, player.heading, player.signedSpeed * (from + to) / 2),
  };
}

function playerConflictSpeed(car: TrafficCar, own: VehiclePose, player: PlayerSnapshot, grip: number): number {
  const range = Math.max(12, car.speed ** 2 / (2 * grip) + car.speed * 1.1 + 6);
  const horizon = 3;
  const speed = Math.abs(player.signedSpeed);
  if (distance(own, player) > range + VEHICLE_DIAGONAL + speed * horizon) return Infinity;

  // Check both bumpers through bends. At low speed allow for pulling away
  // so a stopped driver still looks for crossing traffic before restarting.
  const sample = .35;
  const motionHeading = player.heading + (player.signedSpeed < 0 ? Math.PI : 0);
  for (let ahead = 0; ahead <= range; ahead += sample) {
    const next = car.track.at(car.position + ahead);
    // A vehicle following us is not a crossing hazard. Leave same-direction
    // spacing to the headway controller while the road stays straight.
    if (speed >= .3 && Math.cos(next.heading - motionHeading) > .95 &&
        Math.cos(next.heading - own.heading) > .985) continue;
    const arrival = ahead / Math.max(car.speed, Math.sqrt(ahead), 1);
    const from = speed < .3 ? 0 : Math.max(0, arrival - .8);
    const to = speed < .3 ? 0 : Math.min(horizon, arrival + 1.05);
    if (from > to) break;
    if (distance(next, player) > VEHICLE_DIAGONAL + speed * to) continue;
    const obstacle = playerSweep(player, from, to);
    if (!rectangleContact({ ...next, id: car.id, ...VEHICLE_FOOTPRINT }, obstacle)) continue;

    // Leave a standstill gap and account for the speed controller's braking lag.
    const gap = Math.max(0, ahead - sample - 1.5);
    const lag = .4 * grip;
    return Math.min(1.7 * gap, Math.sqrt(lag ** 2 + 2 * grip * gap) - lag);
  }
  return Infinity;
}

// Market is a T junction. Include the west entry beyond its setback
// crosswalk and allow a rear bumper to clear the 8 m wide cross street.
function inMarketJunction({ x, z }: Point): boolean {
  return x > 91 && x < 109 && Math.abs(z) < (x < 99 ? 4 : 4 + VEHICLE_LENGTH / 2);
}

function stoppingTarget(gap: number, grip: number): number {
  return gap <= 0 ? 0 : Math.min(0.65 + gap * 0.8, Math.sqrt(2 * grip * gap));
}

function pedestrianHazard(
  player: PlayerSnapshot, current: Point, next: Point, heading: number, pace: number,
): 'blocked' | 'approaching' | undefined {
  if (distance(current, player) > 5 + Math.abs(player.signedSpeed)) return;
  const body = playerSweep(player, 0, 0);
  const contact = circleContact(body, next, .95);
  if (contact && contact.depth >= (circleContact(body, current, .95)?.depth ?? 0)) return 'blocked';
  if (Math.abs(player.signedSpeed) < .3) return;
  // Pause before entering the vehicle's path. If already in its path,
  // keep moving to get clear instead of freezing in front of the driver.
  for (let i = 1; i <= 4; i++) {
    const sweep = playerSweep(player, (i - 1) / 4, i / 4);
    if (circleContact(sweep, current, .55)) return;
    if (circleContact(sweep, offset(current, heading, pace * i / 4), .55)) return 'approaching';
  }
}

function walkerPoint(walker: CrossingWalker, across = walker.across, approach = walker.approach): Point {
  const { crossing, side } = walker;
  // Walk inside the line of bollards, then step up to the curb at the stripes.
  const inset = .55 + .45 * Math.min(1, Math.abs(approach));
  const curb = offset(crossing, crossing.heading + Math.PI / 2, side * (crossing.width / 2 + inset - across));
  return offset(curb, crossing.heading, approach);
}

function pedestrianGapBlocked(crossing: Crossing, vehicle: VehiclePose, speed = vehicle.speed, horizon = 4.3): boolean {
  const local = minus(vehicle, crossing);
  const normal = forward(crossing.heading);
  const side = right(crossing.heading);
  const motion = forward(vehicle.heading);
  const frontProjection = dot(motion, normal);
  const sideProjection = dot(motion, side);
  const along = dot(local, normal);
  const across = dot(local, side);
  const halfLength = (Math.abs(frontProjection) * VEHICLE_LENGTH + Math.abs(sideProjection) * VEHICLE_WIDTH) / 2;
  const halfWidth = (Math.abs(sideProjection) * VEHICLE_LENGTH + Math.abs(frontProjection) * VEHICLE_WIDTH) / 2;
  const edge = crossing.length / 2 + halfLength + .3;
  const width = crossing.width / 2 + halfWidth;
  if (Math.abs(along) < edge && Math.abs(across) < width) return true;
  const normalSpeed = frontProjection * speed;
  if (Math.abs(normalSpeed) < .45 || along * normalSpeed >= 0) return false;
  const arrival = (Math.abs(along) - edge) / Math.abs(normalSpeed);
  const acrossAtArrival = across + sideProjection * speed * arrival;
  return arrival >= 0 && arrival < horizon && Math.abs(acrossAtArrival) < width;
}

export function circulatorPriority(entry: Point, vehicles: readonly VehiclePose[], seconds = 2.15, includeStopped = false): VehiclePose | undefined {
  const merge = Math.atan2(entry.z, entry.x) - 0.27;
  return vehicles.find(vehicle => {
    const radius = Math.hypot(vehicle.x, vehicle.z);
    if (radius < 10.1 || radius > 15.0 || (!includeStopped && vehicle.speed < 1)) return false;
    const angle = Math.atan2(vehicle.z, vehicle.x);
    const tangent = Math.atan2(Math.sin(angle), Math.cos(angle));
    if (Math.cos(vehicle.heading - tangent) < 0.48) return false;
    const ahead = (angle - merge + 2 * Math.PI) % (2 * Math.PI);
    const availableSpeed = Math.max(1, vehicle.speed - (vehicle.brake ? 1.8 : 0));
    return ahead * 12.5 / availableSpeed < seconds;
  });
}

export { RING_ID, SCHOOL_ID };
