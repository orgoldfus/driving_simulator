import { controlsById } from '../content/tel-aviv';
import { NEIGHBORHOOD, type Crossing, type Junction } from '../content/neighborhood';
import { angleBetween, distance, dot, forward, minus, offset, project, right } from './geometry';
import { requiresStop } from './signals';
import { circulatorPriority, type Interference } from './traffic';
import type { DriveEventType, PlayerSnapshot, PedestrianSnapshot, Point, SignalSnapshot, WorldSnapshot } from './types';
import { VEHICLE_LENGTH, VEHICLE_WIDTH } from './vehicle';

type Evidence = Readonly<Record<string, number | string | boolean>>;
export type CheckInterference = (player: PlayerSnapshot, actorId: string) => Interference | undefined;
export type Emit = (type: DriveEventType, featureId?: string, evidence?: Evidence) => void;

const FRONT = VEHICLE_LENGTH / 2;
const SPEED_EPSILON = 0.07;
const PARKING_SPEED = 0.11;

function lineDepth(point: Point, anchor: Point, heading: number): number {
  return dot(minus(point, anchor), forward(heading));
}

function frontDepth(player: PlayerSnapshot, anchor: Point, heading: number): number {
  const front = offset(player, player.heading, FRONT);
  const grip = Math.abs(dot(right(player.heading), forward(heading))) * VEHICLE_WIDTH / 2;
  return lineDepth(front, anchor, heading) + grip;
}

export function enteredLine(old: PlayerSnapshot, player: PlayerSnapshot, point: Point, heading: number, width: number): boolean {
  if (player.signedSpeed <= 0 || Math.cos(player.heading - heading) < 0.52) return false;
  const side = Math.abs(dot(minus(offset(player, player.heading, FRONT), point), right(heading)));
  return side < width / 2 + 0.25 && frontDepth(old, point, heading) < 0 && frontDepth(player, point, heading) >= 0;
}

// Keep an approaching walker relevant even on the far half of a wide road.
// A departing walker is clear once their body and a buffer clear our path.
export function pedestrianConflict(w: PedestrianSnapshot, player: PlayerSnapshot, heading: number): boolean {
  if (w.state === 'waitingToCross') return true;
  if (w.state !== 'crossing') return false;
  const side = right(heading);
  const lateral = dot(minus(w, player), side);
  return Math.abs(lateral) < VEHICLE_WIDTH / 2 + 1 || lateral * dot(forward(w.heading), side) <= 0;
}

const multilaneCrossings = new Set(NEIGHBORHOOD.crossings.filter(c =>
  NEIGHBORHOOD.roads.some(r => r.lanesPerDirection === 2 &&
    project(c, r.points[0], r.points[1]).distance < .01)));

type Adjacent = {
  heading: number;
  initialSpeed: number;
  speeds: Map<string, number>;
  stopFor?: string;
  slowFor?: string;
  stopped: boolean;
  slowed: boolean;
};

// The traffic model checks crossing tracks at right angles. Exclude bends,
// skewed intersections, signalized streets and junctions with a stop sign.
export const decisionPoints = NEIGHBORHOOD.junctions.flatMap(junction => {
  const roads = NEIGHBORHOOD.roads.filter(road => road.points.some(p => distance(p, junction) < .01));
  if (roads.length < 3) return [];
  const arms = roads.filter(r => !r.oneWay || distance(r.points[1], junction) < .01)
    .map(r => {
      const from = distance(r.points[0], junction) < .01 ? r.points[1] : r.points[0];
      return { heading: angleBetween(from, junction), width: r.width, oneWay: !!r.oneWay };
    });
  const unsigned = junction.kind === 'unsigned' &&
    !NEIGHBORHOOD.controls.some(c => distance(c.line, junction) < 13) &&
    arms.every(a => Math.abs(Math.sin(2 * a.heading)) < .01);
  return [{ junction, approaches: unsigned ? arms.map(a => {
    const lane = a.oneWay ? a.width : a.width / 2;
    const anchor = offset(junction, a.heading, -2.25);
    return {
      heading: a.heading,
      point: offset(anchor, a.heading + Math.PI / 2, a.oneWay ? 0 : Math.min(lane, 7) / 2),
      width: lane,
      fromRight: arms.some(b => Math.sin(b.heading - a.heading) < -.99),
    };
  }) : [] }];
});

const unsignedJunctions = decisionPoints.filter(point => point.approaches.length);

const stopJunctions = new Map(NEIGHBORHOOD.controls.filter(c => c.kind === 'stop').map(c =>
  [c.id, decisionPoints.find(({ junction }) => distance(junction, c.line) < 13)?.junction]));

export class RuleBook {
  private readonly amber = new Map<string, { gap: number; needed: number }>();
  private readonly adjacent = new Map<string, Adjacent>();
  private readonly compliedStops = new Set<string>();
  private readonly crossingEpisodes = new Set<string>();
  private speeding = false;
  private reversedNearBay = false;
  private parkingCompleted = false;
  private lastJunctionYield = -999;
  private readonly roadYieldEpisodes = new Set<string>();
  private entry?: { junction: Junction; heading: number; stop?: boolean; failed?: boolean };

  check(previous: WorldSnapshot, player: PlayerSnapshot, signals: readonly SignalSnapshot[], limit: number, mode: string, emit: Emit, interference?: CheckInterference): void {
    const kmh = player.speed * 3.6;
    if (kmh > limit + 0.15 && !this.speeding) {
      this.speeding = true;
      emit('speeding', undefined, { kmh, limit });
    }
    if (kmh < limit - 1) this.speeding = false;
    if (previous.telAviv) {
      for (const { id, phase } of signals) {
        const control = controlsById.get(id);
        if (control && requiresStop(phase) && enteredLine(previous.player, player, control.line, control.heading, control.laneWidth)) {
          emit('redLight', id, { phase, kmh });
          break;
        }
      }
      return;
    }

    for (const control of NEIGHBORHOOD.controls) {
      const oldDepth = frontDepth(previous.player, control.line, control.heading);
      const side = Math.abs(dot(minus(previous.player, control.line), right(control.heading)));
      if (control.kind === 'stop') {
        if (side > control.laneWidth || oldDepth < -4 || oldDepth > 3) this.compliedStops.delete(control.id);
        if (oldDepth >= -2.2 && oldDepth < 0 && side < control.laneWidth / 2 && previous.player.speed <= SPEED_EPSILON
          && Math.cos(previous.player.heading - control.heading) > 0.72) {
          this.compliedStops.add(control.id);
        }
      }
      const phase = control.kind === 'signal' ? signals.find(s => s.id === control.id)?.phase : undefined;
      if (phase === 'amber') {
        // Freeze the decision at the change of phase, before the driver can accelerate.
        if (previous.signals.find(s => s.id === control.id)?.phase === 'green' &&
            oldDepth < 0 && side < control.laneWidth && Math.cos(previous.player.heading - control.heading) > .8) {
          const speed = Math.max(0, previous.player.signedSpeed);
          const deceleration = previous.weather === 'rain' ? 2.8 : 3.6;
          this.amber.set(control.id, { gap: -oldDepth, needed: .75 * speed + speed ** 2 / (2 * deceleration) });
        }
      } else this.amber.delete(control.id);
      if (!enteredLine(previous.player, player, control.line, control.heading, control.laneWidth)) continue;
      if (control.kind === 'stop') {
        if (!this.compliedStops.delete(control.id)) emit('missedStop', control.id, { kmh });
        const junction = stopJunctions.get(control.id);
        if (junction) this.entry = { junction, heading: control.heading, stop: true };
      }
      if (phase && requiresStop(phase)) emit('redLight', control.id, { phase, kmh });
      const decision = this.amber.get(control.id);
      if (phase === 'amber' && decision && decision.gap >= decision.needed) {
        emit('avoidableAmber', control.id, { ...decision, kmh });
      }
    }

    for (const control of NEIGHBORHOOD.controls) {
      if (control.kind !== 'yield') continue;
      if (distance(player, control.line) > 15) {
        this.roadYieldEpisodes.delete(control.id);
        continue;
      }
      const committed = frontDepth(player, control.line, control.heading) > 1.65;
      const aligned = Math.cos(player.heading - control.heading) > 0.18;
      const side = Math.abs(dot(minus(player, control.line), right(control.heading)));
      if (!committed || !aligned || side > 4.9 || this.roadYieldEpisodes.has(control.id)) continue;
      const priority = circulatorPriority(control.line, previous.vehicles, 3.1);
      const impact = priority && interference?.(player, priority.id);
      if (impact) {
        this.roadYieldEpisodes.add(control.id);
        emit('failedYield', control.id, { ...impact, kmh });
      }
    }

    for (const crossing of NEIGHBORHOOD.crossings) {
      const range = distance(player, crossing);
      if (range > 12) this.crossingEpisodes.delete(crossing.id);
      if (range > 40) {
        this.adjacent.delete(crossing.id);
        continue;
      }
      const heading = Math.cos(crossing.heading - player.heading) > 0 ? crossing.heading : crossing.heading + Math.PI;
      const curb = offset(crossing, heading, -crossing.length / 2);
      const entered = enteredLine(previous.player, player, curb, heading, crossing.width);
      if (multilaneCrossings.has(crossing)) this.checkAdjacent(crossing, heading, curb, previous, player, entered, emit);
      if (this.crossingEpisodes.has(crossing.id) || (!entered && range > 10)) continue;
      const pedestrian = previous.pedestrians.find(w => w.id.startsWith(crossing.id) &&
        (w.blockedByPlayer || entered && pedestrianConflict(w, player, heading)));
      if (pedestrian) {
        this.crossingEpisodes.add(crossing.id);
        emit('failedYield', crossing.id, { priorityActor: pedestrian.id, kmh, blocking: !!pedestrian.blockedByPlayer });
      }
    }

    this.checkJunction(previous, player, emit, interference);
    if (mode === 'parking') this.checkParking(player, emit);
  }

  private checkAdjacent(c: Crossing, heading: number, curb: Point, previous: WorldSnapshot,
    player: PlayerSnapshot, entered: boolean, emit: Emit): void {
    const p = previous.player;
    const side = right(heading);
    const lateral = dot(minus(p, c), side);
    const width = c.width / 4;
    if (frontDepth(p, curb, heading) >= 0 || lateral <= 0 || lateral > width * 2 ||
        Math.cos(p.heading - heading) < .8 || p.signedSpeed < -.1) {
      this.adjacent.delete(c.id);
      return;
    }
    let state = this.adjacent.get(c.id);
    if (!state || state.heading !== heading) {
      state = { heading, initialSpeed: p.speed, speeds: new Map(), stopped: false, slowed: false };
      this.adjacent.set(c.id, state);
    }
    // Only live traffic in the other same-direction lane. Parked cars are static fixtures.
    const otherCenter = width * (lateral < width ? 1.5 : .5);
    for (const v of previous.vehicles) {
      if (Math.cos(v.heading - heading) < .9 || Math.abs(dot(minus(v, c), side) - otherCenter) > 1.5) continue;
      const gap = -lineDepth(v, curb, heading) - FRONT;
      if (gap < 0 || gap > 25 || lineDepth(v, p, heading) < -FRONT) continue;
      const initial = state.speeds.get(v.id) ?? v.speed;
      state.speeds.set(v.id, initial);
      if (gap <= 8 && v.speed <= .15) state.stopFor = v.id;
      if (initial - v.speed >= 1 || v.brake > .2) state.slowFor = v.id;
    }
    if (state.stopFor && p.speed <= SPEED_EPSILON && frontDepth(p, curb, heading) >= -10) state.stopped = true;
    if (state.slowFor && (Math.min(p.speed, player.speed) <= 2 ||
        state.initialSpeed - Math.min(p.speed, player.speed) >= .5)) state.slowed = true;
    if (!entered) return;
    if (state.stopFor && !state.stopped) emit('crossingStop', c.id, { priorityActor: state.stopFor });
    else if (!state.stopped && state.slowFor && !state.slowed)
      emit('crossingSlow', c.id, { priorityActor: state.slowFor });
    this.adjacent.delete(c.id);
  }

  private checkJunction(
    previous: WorldSnapshot, player: PlayerSnapshot, emit: Emit, interference?: CheckInterference,
  ): void {
    if (this.entry && distance(player, this.entry.junction) > 11) this.entry = undefined;
    if (this.entry?.failed || (!this.entry?.stop && previous.tick - this.lastJunctionYield < 180)) return;
    if (!this.entry) {
      for (const { junction, approaches } of unsignedJunctions) {
        if (distance(player, junction) > 11) continue;
        const approach = approaches.find(a => enteredLine(previous.player, player, a.point, a.heading, a.width));
        if (approach) this.entry = { junction, heading: approach.heading };
        break;
      }
    }
    if (!this.entry) return;
    const { junction, heading, stop } = this.entry;
    const turningLeft = Math.sin(player.heading - heading) < -0.26 || player.steer < -0.32;
    const priorities = stop ? [heading - Math.PI / 2, heading + Math.PI / 2, heading + Math.PI] :
      [heading - Math.PI / 2, ...(turningLeft ? [heading + Math.PI] : [])];
    for (const priorityHeading of priorities) {
      for (const actor of previous.vehicles) {
        if (Math.cos(actor.heading - priorityHeading) < 0.73 || actor.speed < 1.2) continue;
        const delta = minus(actor, junction);
        const approachingDistance = -dot(delta, forward(priorityHeading));
        const lateral = Math.abs(dot(delta, right(priorityHeading)));
        if (lateral > 4.8 || approachingDistance < -2.5 || approachingDistance > 26) continue;
        const impact = interference?.(player, actor.id);
        if (impact) {
          this.entry.failed = true;
          if (!stop) this.lastJunctionYield = previous.tick;
          emit('failedYield', junction.id, { ...impact, gapSeconds: Math.max(0, approachingDistance / actor.speed) });
          return;
        }
      }
    }
  }

  private checkParking(player: PlayerSnapshot, emit: Emit): void {
    const inBayArea = player.x > -86 && player.x < -82 && player.z > -83.4 && player.z < -70.5;
    if (inBayArea && player.signedSpeed < -0.45) this.reversedNearBay = true;
    if (this.parkingCompleted || !this.reversedNearBay || player.speed > PARKING_SPEED || player.brake < 0.2) return;
    if (Math.abs(player.x + 84.1) < 0.38 && player.z > -78.8 && player.z < -75.5 && Math.cos(player.heading) > 0.993) {
      this.parkingCompleted = true;
      emit('parked', 'school-parking-bay', { lateralOffset: player.x + 84.1 });
    }
  }
}
