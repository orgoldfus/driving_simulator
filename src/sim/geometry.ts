import type { Point, Pose } from './types';

export const DT = 1 / 60;
export const TAU = 2 * Math.PI;
export const clamp = (value: number, low: number, high: number): number => Math.max(low, Math.min(high, value));
export const dot = (a: Point, b: Point): number => a.x * b.x + a.z * b.z;
export const minus = (a: Point, b: Point): Point => ({ x: a.x - b.x, z: a.z - b.z });
export const distance = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.z - b.z);
export const forward = (heading: number): Point => ({ x: Math.sin(heading), z: -Math.cos(heading) });
export const right = (heading: number): Point => forward(heading + Math.PI / 2);
export const angleBetween = (a: Point, b: Point): number => Math.atan2(b.x - a.x, a.z - b.z);
export const angleDelta = (a: number, b: number): number => Math.atan2(Math.sin(a - b), Math.cos(a - b));

export function offset(point: Point, heading: number, amount: number): Point {
  return { x: point.x + Math.sin(heading) * amount, z: point.z - Math.cos(heading) * amount };
}

export function approach(value: number, target: number, change: number): number {
  return value + clamp(target - value, -change, change);
}

export function project(point: Point, start: Point, end: Point): { point: Point; progress: number; distance: number } {
  const segment = minus(end, start);
  const progress = clamp(dot(minus(point, start), segment) / (dot(segment, segment) || 1), 0, 1);
  const closest = { x: start.x + segment.x * progress, z: start.z + segment.z * progress };
  return { point: closest, progress, distance: distance(point, closest) };
}

export interface Body extends Pose {
  width: number;
  length: number;
}

export function rectangleContact(player: Body, obstacle: Body): { depth: number; normal: Point } | null {
  const delta = minus(player, obstacle);
  const [aForward, aRight, bForward, bRight] = [forward(player.heading), right(player.heading), forward(obstacle.heading), right(obstacle.heading)];
  let best = Infinity;
  let normal = aForward;
  for (const axis of [aForward, aRight, bForward, bRight]) {
    const span = (
      Math.abs(dot(axis, aForward)) * player.length + Math.abs(dot(axis, aRight)) * player.width +
      Math.abs(dot(axis, bForward)) * obstacle.length + Math.abs(dot(axis, bRight)) * obstacle.width
    ) / 2;
    const separation = dot(delta, axis);
    const depth = span - Math.abs(separation);
    if (depth <= 0) return null;
    if (depth < best) {
      best = depth;
      normal = separation >= 0 ? axis : { x: -axis.x, z: -axis.z };
    }
  }
  return { depth: best, normal };
}

export function circleContact(body: Body, center: Point, radius: number): { depth: number; normal: Point } | null {
  const delta = minus(center, body);
  const f = forward(body.heading);
  const r = right(body.heading);
  const ahead = dot(delta, f);
  const side = dot(delta, r);
  const halfLength = body.length / 2;
  const halfWidth = body.width / 2;
  const faceAhead = halfLength - Math.abs(ahead);
  const faceSide = halfWidth - Math.abs(side);
  if (faceAhead >= 0 && faceSide >= 0) {
    const endFace = faceAhead < faceSide;
    const axis = endFace ? f : r;
    const sign = (endFace ? ahead : side) >= 0 ? -1 : 1;
    return { depth: radius + Math.min(faceAhead, faceSide), normal: { x: axis.x * sign, z: axis.z * sign } };
  }
  const along = clamp(ahead, -halfLength, halfLength) - ahead;
  const across = clamp(side, -halfWidth, halfWidth) - side;
  const dist = Math.hypot(along, across);
  if (dist >= radius) return null;
  return {
    depth: radius - dist,
    normal: { x: (f.x * along + r.x * across) / dist, z: (f.z * along + r.z * across) / dist },
  };
}

export function randomStream(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = Math.imul(state ^ state >>> 15, 1 | state);
    value ^= value + Math.imul(value ^ value >>> 7, 61 | value);
    return ((value ^ value >>> 14) >>> 0) / 4294967296;
  };
}
