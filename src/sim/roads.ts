import { NEIGHBORHOOD, PARKING_BAYS, ringPoint, roadEndExtension, type Road } from '../content/neighborhood';
import { angleBetween, angleDelta, distance, dot, forward, minus, project, right, TAU } from './geometry';
import type { NavigationSnapshot, Point, Pose } from './types';

interface RoadMatch {
  road: Road;
  progress: number;
  heading: number;
  distance: number;
}

export function matchRoad(pose: Pose, previous?: Road): RoadMatch {
  let best: RoadMatch | undefined;
  let bestScore = Infinity;
  for (const road of NEIGHBORHOOD.roads) {
    for (let i = 1; i < road.points.length; i++) {
      const start = road.points[i - 1];
      const end = road.points[i];
      const match = project(pose, start, end);
      const bearing = angleBetween(start, end);
      const goingForward = Math.cos(angleDelta(bearing, pose.heading)) >= 0;
      const heading = goingForward || road.oneWay || road.id === 'olive-circle' ? bearing : bearing + Math.PI;
      const alignment = road.oneWay ? Math.abs(Math.cos(angleDelta(heading, pose.heading))) : Math.cos(angleDelta(heading, pose.heading));
      const score = match.distance + (1 - alignment) * 2.2 - (road === previous ? 0.6 : 0);
      if (score < bestScore) {
        bestScore = score;
        best = { road, progress: match.progress, heading, distance: match.distance };
      }
    }
  }
  return best!;
}

const roundabout = NEIGHBORHOOD.junctions[0];
const pavedRoads = NEIGHBORHOOD.roads.filter(road => road.id !== 'olive-circle');

export function isPaved(point: Point): boolean {
  if (distance(point, roundabout) <= roundabout.radius + 3.14) return true;
  if (PARKING_BAYS.some(bay => {
    const relative = minus(point, bay);
    return Math.abs(dot(relative, forward(bay.heading))) <= bay.length / 2
      && Math.abs(dot(relative, right(bay.heading))) <= bay.width / 2;
  })) return true;
  return pavedRoads.some(road => {
    const [start, end] = road.points;
    const segment = minus(end, start);
    const relative = minus(point, start);
    const length = Math.hypot(segment.x, segment.z);
    const along = dot(relative, segment) / length;
    const lateral = Math.abs(relative.x * segment.z - relative.z * segment.x) / length;
    return along >= -roadEndExtension(road, start) - 0.12
      && along <= length + roadEndExtension(road, end) + 0.12 && lateral <= road.width / 2 + 0.10;
  });
}

function node(point: Point): string {
  return Math.abs(point.x) === 15 && point.z === 0 || Math.abs(point.z) === 15 && point.x === 0
    ? 'circle' : `${point.x}/${point.z}`;
}

interface RouteEdge {
  road: Road;
  from: string;
  to: string;
  start: Point;
  end: Point;
  length: number;
}

const edges: RouteEdge[] = NEIGHBORHOOD.roads.filter(road => road.id !== 'olive-circle').flatMap(road => {
  const [a, b] = road.points;
  return (road.oneWay ? [[a, b]] : [[a, b], [b, a]]).map(([start, end]) => ({
    road, start, end, length: distance(start, end), from: node(start), to: node(end),
  }));
});

const exitsByNode = new Map<string, RouteEdge[]>();
for (const edge of edges) {
  let exits = exitsByNode.get(edge.from);
  if (!exits) exitsByNode.set(edge.from, exits = []);
  exits.push(edge);
}

function comparePath(a: { cost: number }, b: { cost: number }): number {
  return a.cost - b.cost;
}

function shortestPath(start: string, destination: Point, destinationRoad: string, incoming?: Road): readonly RouteEdge[] {
  const paths: { node: string; cost: number; edges: RouteEdge[] }[] = [{ node: start, cost: 0, edges: [] }];
  const visited = new Set<string>();
  while (paths.length) {
    const current = paths.sort(comparePath).shift()!;
    if (current.node === 'destination') return current.edges;
    if (visited.has(current.node)) continue;
    visited.add(current.node);
    for (const edge of exitsByNode.get(current.node) ?? []) {
      // A roundabout can legally bring us back along the approach. Elsewhere
      // choose a connecting street instead of drawing a U-turn as a left.
      if (!current.edges.length && edge.road === incoming && exitsByNode.get(current.node)!.length > 1) continue;
      if (edge.road.id === destinationRoad) {
        paths.push({ node: 'destination', cost: current.cost + distance(edge.start, destination), edges: [...current.edges, edge] });
      }
      const cost = current.cost + edge.length + (edge.to === 'circle' ? 18 : 0);
      if (!visited.has(edge.to)) {
        paths.push({ node: edge.to, cost, edges: [...current.edges, edge] });
      }
    }
  }
  return [];
}

export class Navigator {
  private destination?: Point & { id: string; road: string };
  private previousRoad: string | undefined;
  private expectedRoad: string | undefined;
  private reroutedUntil = 0;
  private circleEntry: number | undefined;
  private arrived = false;
  private through = false;
  private paths = new Map<string, readonly RouteEdge[]>();

  select(id: string | null, waypoint?: Navigator['destination']): void {
    this.through = !!waypoint;
    this.destination = waypoint ?? NEIGHBORHOOD.destinations.find(destination => destination.id === id);
    this.previousRoad = undefined;
    this.expectedRoad = undefined;
    this.reroutedUntil = 0;
    this.circleEntry = undefined;
    this.arrived = false;
    this.paths.clear();
  }

  private route(node: string, goal: NonNullable<Navigator['destination']>, incoming?: Road): readonly RouteEdge[] {
    const key = node + '/' + (incoming?.id ?? '');
    let path = this.paths.get(key);
    if (!path) {
      path = shortestPath(node, goal, goal.road, incoming);
      this.paths.set(key, path);
    }
    return path;
  }

  update(pose: Pose, match: RoadMatch, tick: number): { guidance: NavigationSnapshot | null; arrived: boolean } {
    const goal = this.destination;
    if (!goal) return { guidance: null, arrived: false };
    const remaining = distance(pose, goal);
    let arrived = false;

    if (!this.through && remaining < 7 && match.road.id === goal.road && !this.arrived) {
      this.arrived = true;
      arrived = true;
    }

    let maneuver: NavigationSnapshot['maneuver'] = this.arrived ? 'arrive' : 'straight';
    let meters = this.arrived ? 0 : remaining;
    let exit: number | undefined;
    const route: Point[] = [{ x: pose.x, z: pose.z }];
    let path: readonly RouteEdge[] = [];
    if (!this.arrived) {
      if (match.road.id === 'olive-circle') {
        path = this.route('circle', goal);
        const next = path[0];
        if (next) {
          const approach = Math.atan2(pose.z, pose.x);
          const exitDirection = Math.atan2(next.start.z, next.start.x);
          const ahead = (approach - exitDirection + TAU) % TAU;
          const passed = ahead > TAU - 0.15;
          maneuver = 'roundaboutExit';
          meters = passed ? 0 : ahead * 12.5;
          exit = roundaboutExit(this.circleEntry ?? approach, exitDirection);
          this.expectedRoad = next.road.id;
        }
      } else {
        const edge = edges.find(candidate => candidate.road === match.road
          && Math.abs(angleDelta(angleBetween(candidate.start, candidate.end), match.heading)) < Math.PI / 2)!;
        const destinationAhead = goal.road === edge.road.id
          && Math.cos(angleDelta(angleBetween(pose, goal), match.heading)) > 0;
        if (!destinationAhead) {
          if (this.previousRoad && this.previousRoad !== edge.road.id && this.expectedRoad
            && edge.road.id !== this.expectedRoad) this.reroutedUntil = tick + 210;

          route.push(edge.end);
          path = this.route(edge.to, goal, edge.to === 'circle' ? undefined : edge.road);
          const next = path[0];
          this.expectedRoad = next?.road.id;
          const turn = next ? angleDelta(angleBetween(next.start, next.end), match.heading) : 0;
          const atBend = (exitsByNode.get(edge.to)?.length ?? 0) === 2 && Math.abs(turn) < 1;
          meters = distance(pose, edge.end);
          maneuver = edge.to === 'circle' ? 'roundabout' : atBend ? 'straight'
            : turn > 0.65 ? 'right' : turn < -0.65 ? 'left' : 'straight';
          if (edge.to === 'circle' && next) {
            this.circleEntry = Math.atan2(edge.end.z, edge.end.x);
            exit = roundaboutExit(this.circleEntry, Math.atan2(next.start.z, next.start.x));
          }
        }
        this.previousRoad = edge.road.id;
      }
    }

    for (const edge of path) {
      if (edge.from === 'circle') {
        const entry = route.at(-1)!;
        const angle = Math.atan2(entry.z, entry.x);
        const delta = (angle - Math.atan2(edge.start.z, edge.start.x) + TAU) % TAU;
        // Follow the circulating lane, including a full loop for a return exit.
        const onRing = route.length === 1;
        const arc = onRing && delta > TAU - .15 ? 0 : !onRing && delta === 0 ? TAU : delta;
        for (let a = 0; a < arc; a += Math.PI / 12) route.push(ringPoint(angle - a));
        route.push(edge.start);
      }
      if (edge.road.id !== goal.road) route.push(edge.end);
    }
    if (this.arrived) route.length = 0;
    route.push(goal);
    return { guidance: { route, destination: goal.id, maneuver, distance: meters, rerouted: tick < this.reroutedUntil, ...(exit ? { exit } : {}) }, arrived };
  }
}

function roundaboutExit(entry: number, exit: number): number {
  const quarters = Math.round(((entry - exit + TAU) % TAU) / (Math.PI / 2));
  return quarters === 0 ? 4 : quarters;
}
