import { NEIGHBORHOOD, SCENARIO_SPAWNS, type Spawn } from '../content/neighborhood';
import { angleDelta, distance, dot, forward, minus, offset, randomStream, right } from './geometry';
import type { DriveEvent, Mode, Point, SessionSpec, Transmission, WorldSnapshot } from './types';

export type Drill = 'roundabout' | 'intersection' | 'parking' | 'rain' | 'left' | 'lane' | 'crossing' | 'following' | 'traffic';
export type Density = 'light' | 'medium' | 'busy';

export function drillSpec(drill: Drill, density: Density, seed: number, transmission: Transmission): SessionSpec {
  const mode: Mode = drill === 'roundabout' || drill === 'intersection' || drill === 'parking' || drill === 'rain' ? drill : 'free';
  return { mode, drill, density, seed, transmission };
}

const quarter = Math.PI / 2;
const school = NEIGHBORHOOD.junctions[1];
const market = NEIGHBORHOOD.junctions[2];
const crossings = ['promenade-crossing', 'plaza-crossing', 'gardens-crossing', 'ridge-crossing'] as const;

interface Layout {
  spawn: Spawn;
  prompt: { en: string; he: string };
  center: Point;
  heading: number;
  length: number;
  lane: number;
  crossing?: string;
}

function approach(center: Point, heading: number, back: number, lateral = 1.8): Spawn {
  return { ...offset(offset(center, heading, -back), heading + quarter, lateral), heading };
}

// Derive the same geometry for the player, traffic and finish gates. Keep this
// random stream independent from driver behavior, weather and pedestrian pace.
export function drillLayout(spec: SessionSpec): Layout {
  const random = randomStream(spec.seed ^ 0x6c8e9cf5);
  const approachLength = 26 + random() * 7;
  switch (spec.drill) {
    case 'roundabout': {
      const center = NEIGHBORHOOD.junctions[0];
      const heading = Math.floor(random() * 4) * quarter;
      const exit = 1 + Math.floor(random() * 3);
      const prompt = { en: 'Take exit ' + exit, he: 'לצאת ביציאה מספר ' + exit };
      return { spawn: approach(center, heading, approachLength + 9), center, prompt,
        heading: heading + (2 - exit) * quarter, length: 28, lane: 1.8 };
    }
    case 'left':
    case 'intersection': {
      const heading = random() < .5 ? 0 : quarter;
      const left = spec.drill === 'left';
      const prompt = left ? { en: 'Turn left at the junction', he: 'לפנות שמאלה בצומת' }
        : { en: 'Continue straight through the junction', he: 'להמשיך ישר בצומת' };
      return { spawn: approach(school, heading, approachLength), center: school, prompt,
        heading: left ? heading - quarter : heading, length: 14, lane: 1.8 };
    }
    case 'rain':
    case 'traffic': {
      const wet = spec.drill === 'rain';
      const heading = wet ? quarter : random() < .5 ? 0 : Math.PI;
      const prompt = wet ? { en: 'Turn right at the lights', he: 'לפנות ימינה ברמזור' }
        : { en: 'Continue straight at the lights', he: 'להמשיך ישר ברמזור' };
      return { spawn: approach(market, heading, approachLength + 17), center: market, prompt,
        heading: wet ? Math.PI : heading, length: 14, lane: 1.8 };
    }
    case 'parking':
      return { spawn: { ...SCENARIO_SPAWNS.parking, z: -83.6 - random() * 1.6 },
        prompt: { en: 'Reverse into the gap on the right', he: 'לחנות בנסיעה לאחור ברווח מימין' },
        center: { x: -84.1, z: -77.1 }, heading: 0, length: 0, lane: 0 };
    case 'crossing': {
      const id = crossings[Math.floor(random() * crossings.length)];
      const center = NEIGHBORHOOD.crossings.find(c => c.id === id)!;
      const heading = center.heading + (random() < .5 ? 0 : Math.PI);
      // Keep the approach clear of adjacent junctions.
      return { spawn: approach(center, heading, Math.min(approachLength, 30)), center, heading, length: 8, lane: 1.8, crossing: id,
        prompt: { en: 'Continue past the crossing', he: 'להמשיך ישר מעבר למעבר החצייה' } };
    }
    case 'lane':
    case 'following': {
      const east = random() < .5;
      const heading = east ? quarter : -quarter;
      const outer = random() < .5;
      const center = { x: east ? 267 : 363, z: east ? -112 : 79 };
      const follow = spec.drill === 'following';
      const prompt = follow ? { en: 'Follow the car ahead for 80 m', he: 'לנסוע בעקבות הרכב שלפנים למשך 80 מטר' }
        : outer ? { en: 'Move one lane left', he: 'לעבור נתיב אחד שמאלה' }
        : { en: 'Move one lane right', he: 'לעבור נתיב אחד ימינה' };
      return { spawn: approach(center, heading, 0, outer ? 5.25 : 1.75), center, heading, prompt,
        lane: (follow ? outer : !outer) ? 5.25 : 1.75, length: follow ? 80 : 105 };
    }
    default:
      throw new Error('A drill is required to generate a practice layout');
  }
}

export class DrillRun {
  readonly prompt: Layout['prompt'];
  private readonly layout?: Layout;
  private entered = false;
  private aligned = 0;
  private passedLeader = false;
  private followedTicks = 0;
  private previousAngle?: number;
  private clockwiseProgress = 0;

  constructor(private readonly spec: SessionSpec) {
    if (spec.drill) this.layout = drillLayout(spec);
    this.prompt = this.layout?.prompt ?? { en: '', he: '' };
  }

  // This grades only completion of the requested route. Rule violations and
  // observations are evaluated independently, including on a completed route.
  update(snapshot: WorldSnapshot, events: readonly DriveEvent[]): 'passed' | 'missed' | null {
    const { drill } = this.spec;
    const { player } = snapshot;
    if (!this.layout || snapshot.crashed) return null;
    const { center, spawn, heading, length, lane } = this.layout;
    const displacement = minus(player, center);
    const radius = distance(player, center);
    const progress = dot(displacement, forward(heading));
    const lateral = dot(displacement, right(heading));
    const aligned = Math.cos(player.heading - heading) > .92 && player.signedSpeed > 0;
    if (drill === 'parking') {
      if (events.some(event => event.type === 'parked')) return 'passed';
      return radius > 18 ? 'missed' : null;
    }
    if (drill === 'lane' || drill === 'following') {
      if (progress < -8 || lateral < -1 || lateral > 8) return 'missed';
      if (drill === 'lane') {
        const settled = aligned && Math.cos(player.heading - heading) > .985 && Math.abs(lateral - lane) < .9;
        this.aligned = settled ? this.aligned + 1 : 0;
        if (this.aligned >= 60) return 'passed';
        return progress >= length ? 'missed' : null;
      }
      const leader = snapshot.vehicles.find(car => car.id === 'practice-leader');
      if (leader) {
        const ahead = dot(minus(leader, player), forward(heading));
        if (ahead < 0) this.passedLeader = true;
        if (ahead < 35 && player.signedSpeed > 3 && Math.abs(lateral - lane) < 1.6) this.followedTicks++;
      }
      if (progress < length) return null;
      return aligned && !this.passedLeader && this.followedTicks >= 60 && Math.abs(lateral - lane) < 1.6 ? 'passed' : 'missed';
    }
    const ring = drill === 'roundabout';
    if (ring && radius < 16.5) {
      const angle = Math.atan2(displacement.z, displacement.x);
      if (this.previousAngle !== undefined) {
        this.clockwiseProgress = Math.max(0, this.clockwiseProgress + angleDelta(angle, this.previousAngle));
        if (this.clockwiseProgress > .65) return 'missed';
      }
      this.previousAngle = angle;
    }
    if (radius < (ring ? 16.5 : 7.5)) this.entered = true;
    if (radius > distance(spawn, center) + 8) return 'missed';
    if (this.entered && progress >= length) {
      return aligned && Math.abs(lateral - lane) < 1.85 ? 'passed' : 'missed';
    }
    if (this.entered && radius > length + 1) return 'missed';
    return null;
  }
}
