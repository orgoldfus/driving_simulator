import { NEIGHBORHOOD, type Crossing, type Junction } from '../content/neighborhood';
import { angleBetween, distance, dot, forward, minus, offset, right } from './geometry';
import { requiresStop } from './signals';
import { circulatorPriority, type Interference } from './traffic';
import type { DriveEventType, PlayerSnapshot, Point, SignalSnapshot, WorldSnapshot } from './types';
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

function pedestrianDenied(crossing: Crossing, previous: WorldSnapshot, current: PlayerSnapshot): string | undefined {
  for (const heading of [crossing.heading, crossing.heading + Math.PI]) {
    const curb = offset(crossing, heading, -crossing.length / 2);
    if (!enteredLine(previous.player, current, curb, heading, crossing.width)) continue;
    const pedestrian = previous.pedestrians.find(actor => actor.id.startsWith(crossing.id)
      && (actor.state === 'waitingToCross' ||
        actor.state === 'crossing' && Math.abs(dot(minus(actor, current), right(heading))) < 2.8));
    if (pedestrian) return pedestrian.id;
  }
  return undefined;
}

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

export class RuleBook {
  private readonly compliedStops = new Set<string>();
  private readonly crossingEpisodes = new Set<string>();
  private speeding = false;
  private reversedNearBay = false;
  private parkingCompleted = false;
  private lastJunctionYield = -999;
  private readonly roadYieldEpisodes = new Set<string>();
  private entry?: { junction: Junction; heading: number };

  check(previous: WorldSnapshot, player: PlayerSnapshot, signals: readonly SignalSnapshot[], limit: number, mode: string, emit: Emit, interference?: CheckInterference): void {
    const kmh = player.speed * 3.6;
    if (kmh > limit + 0.15 && !this.speeding) {
      this.speeding = true;
      emit('speeding', undefined, { kmh, limit });
    }
    if (kmh < limit - 1) this.speeding = false;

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
      if (!enteredLine(previous.player, player, control.line, control.heading, control.laneWidth)) continue;
      if (control.kind === 'stop' && !this.compliedStops.delete(control.id)) emit('missedStop', control.id, { kmh });
      if (control.kind === 'signal') {
        const signal = signals.find(state => state.id === control.id);
        if (signal && requiresStop(signal.phase)) emit('redLight', control.id, { phase: signal.phase, kmh });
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
      if (distance(player, crossing) > 12) this.crossingEpisodes.delete(crossing.id);
      if (this.crossingEpisodes.has(crossing.id)) continue;
      const pedestrian = pedestrianDenied(crossing, previous, player);
      if (pedestrian) {
        this.crossingEpisodes.add(crossing.id);
        emit('failedYield', crossing.id, { priorityActor: pedestrian, kmh });
      }
    }

    this.checkUnsigned(previous, player, emit, interference);
    if (mode === 'parking') this.checkParking(player, emit);
  }

  private checkUnsigned(
    previous: WorldSnapshot, player: PlayerSnapshot, emit: Emit, interference?: CheckInterference,
  ): void {
    if (this.entry && distance(player, this.entry.junction) > 11) this.entry = undefined;
    if (previous.tick - this.lastJunctionYield < 180) return;
    if (!this.entry) {
      for (const { junction, approaches } of unsignedJunctions) {
        if (distance(player, junction) > 11) continue;
        const approach = approaches.find(a => enteredLine(previous.player, player, a.point, a.heading, a.width));
        if (approach) this.entry = { junction, heading: approach.heading };
        break;
      }
    }
    if (!this.entry) return;
    const { junction, heading } = this.entry;
    const turningLeft = Math.sin(player.heading - heading) < -0.26 || player.steer < -0.32;
    const priorities = [heading - Math.PI / 2, ...(turningLeft ? [heading + Math.PI] : [])];
    for (const priorityHeading of priorities) {
      for (const actor of previous.vehicles) {
        if (Math.cos(actor.heading - priorityHeading) < 0.73 || actor.speed < 1.2) continue;
        const delta = minus(actor, junction);
        const approachingDistance = -dot(delta, forward(priorityHeading));
        const lateral = Math.abs(dot(delta, right(priorityHeading)));
        if (lateral > 4.8 || approachingDistance < -2.5 || approachingDistance > 26) continue;
        const impact = interference?.(player, actor.id);
        if (impact) {
          this.lastJunctionYield = previous.tick;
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
