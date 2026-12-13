import { NEIGHBORHOOD, type Junction } from '../content/neighborhood';
import { angleDelta, distance, dot, forward, minus, offset, right } from './geometry';
import { decisionPoints, enteredLine } from './rules';
import type { DriveEvent, PlayerSnapshot, SessionSpec, TurnSignal, WorldSnapshot } from './types';
import { VEHICLE_LENGTH } from './vehicle';

export const skillLabels = {
  speed: { en: 'Speed limit', he: 'מהירות מותרת' },
  clearance: { en: 'Avoiding contact', he: 'הימנעות ממגע' },
  signals: { en: 'Traffic lights', he: 'רמזורים' },
  stops: { en: 'Stop signs', he: 'תמרורי עצור' },
  crossing: { en: 'Pedestrian crossings', he: 'מעברי חצייה' },
  roundabout: { en: 'Roundabout entry', he: 'כניסה למעגל תנועה' },
  junction: { en: 'Junction yielding', he: 'מתן זכות קדימה בצומת' },
  indication: { en: 'Turn signals', he: 'איתות' },
  observation: { en: 'Side glances', he: 'מבט לצדדים' },
  lane: { en: 'Lane use', he: 'שימוש בנתיבים' },
  following: { en: 'Following distance', he: 'שמירת מרחק' },
  parking: { en: 'Parking clearance', he: 'מרווח בחנייה' },
};

export const labels = {
  redLight: { en: 'Crossed the line on red', he: 'חציית הקו באור אדום' },
  missedStop: { en: 'No full stop at the stop line', he: 'לא זוהתה עצירה מלאה בקו העצירה' },
  speeding: { en: 'Exceeded the speed limit', he: 'חריגה מהמהירות המותרת' },
  wrongWay: { en: 'Drove against one-way traffic', he: 'נסיעה נגד כיוון התנועה ברחוב חד־סטרי' },
  failedYield: { en: 'Failed to yield to cross traffic', he: 'אי מתן זכות קדימה לתנועה החוצה' },
  circleYield: { en: 'Failed to yield to circulating traffic', he: 'אי מתן זכות קדימה לרכב במעגל' },
  pedestrianYield: { en: 'Failed to yield to a pedestrian', he: 'אי מתן זכות קדימה להולך רגל' },
  noSlowdown: { en: 'Did not slow down before the crossing', he: 'לא זוהתה האטה לפני מעבר החצייה' },
  crossingSpeed: { en: 'Little stopping room at an occupied crossing', he: 'מרחק עצירה קצר לפני מעבר חצייה פעיל' },
  minorContact: { en: 'Minor contact', he: 'מגע קל' },
  crash: { en: 'Collision', he: 'התנגשות' },
  noLeft: { en: 'No recent left camera glance', he: 'לא זוהה מבט שמאלה במצלמה לאחרונה' },
  noRight: { en: 'No recent right camera glance', he: 'לא זוהה מבט ימינה במצלמה לאחרונה' },
  missingLeft: { en: 'No left signal for the maneuver', he: 'לא זוהה איתות שמאלה בתמרון' },
  missingRight: { en: 'No right signal for the maneuver', he: 'לא זוהה איתות ימינה בתמרון' },
  lateSignal: { en: 'Signaled after starting the maneuver', he: 'האיתות החל לאחר תחילת התמרון' },
  shortGap: { en: 'Followed at under one second', he: 'נסיעה במרווח של פחות משנייה' },
  occupiedLane: { en: 'Moved into an occupied lane gap', he: 'מעבר נתיב ללא מרווח פנוי' },
  wrongCircle: { en: 'Drove against roundabout traffic', he: 'נסיעה נגד כיוון התנועה במעגל' },
  oncomingLane: { en: 'Drove in an opposing lane', he: 'נסיעה בנתיב הנגדי' },
};

export type Skill = keyof typeof skillLabels;
export type Kind = keyof typeof labels;
export type Finding = { tick: number; kind: Kind; skill: Skill };
type Results = Partial<Record<Skill, boolean[]>>;
type Onset = { tick: number; signal?: TurnSignal };
type Turn = { junction: Junction; heading: number; onset?: Onset; committed: boolean; checkRight: boolean };

const [circle] = NEIGHBORHOOD.junctions;
const boulevards = NEIGHBORHOOD.roads.filter(road => road.lanesPerDirection === 2);
const crossingIds = new Set<string>(NEIGHBORHOOD.crossings.map(c => c.id));

function record(results: Results, skill: Skill, ok: boolean) {
  (results[skill] ??= []).push(ok);
}

// Consume one snapshot per physics tick. Findings are emitted once, while progress
// counts encounters, not ticks or warnings. No camera movement proves eye contact.
export class Assessment {
  private completed: Results = {};
  private findings: Finding[] = [];
  private previous?: PlayerSnapshot;
  private tick = 0;
  private readonly glanced = { left: -Infinity, right: -Infinity };
  private readonly signaled = { left: -Infinity, right: -Infinity };
  private signal?: TurnSignal;
  private meters = 0;
  private overspeed = false;
  private takeoverGrace = 0;
  private contact = false;
  private parkingContact = false;
  private turn?: Turn;
  private inCircle = false;
  private clockwise = 0;
  private exit?: Onset;
  private failedCircle = false;
  private failedJunction = false;
  private crossing?: { id: string; peakKmh?: number; slowed?: boolean; activeTicks: number; failed: boolean };
  private following?: { id: string; ticks: number; closeTicks: number; failed: boolean };
  private lane?: { outer: boolean; onset?: Onset; occupied: boolean };
  private opposingTicks = 0;

  constructor(private readonly spec: SessionSpec) {}

  // A replay takeover inherits position, maneuver onset and recent camera
  // and indicator history. Only the newly driven part contributes results.
  branch(): void {
    this.completed = {};
    this.findings = [];
    this.meters = this.opposingTicks = this.clockwise = 0;
    // A speeding episode may already be latched in RuleBook. Allow one
    // second to slow down before counting an inherited violation again.
    this.takeoverGrace = this.overspeed ? 60 : 0;
    this.overspeed = this.contact = this.parkingContact = false;
    this.failedCircle = this.failedJunction = false;
    this.following = this.crossing = undefined;
    if (this.lane) this.lane.occupied = false;
  }

  private warn(skill: Skill, kind: Kind) {
    this.findings.push({ tick: this.tick, kind, skill });
  }

  private assess(skill: Skill, error?: Kind) {
    record(this.completed, skill, !error);
    if (error) this.warn(skill, error);
  }

  // Active stretches and sustained following episodes also count if the drive
  // ends mid-road. Reading the summary must not duplicate them on resume.
  results(): Results {
    const copy: Results = structuredClone(this.completed);
    if (this.meters >= 15 || this.overspeed) record(copy, 'speed', !this.overspeed);
    if (this.meters >= 15 || this.contact) record(copy, 'clearance', !this.contact);
    if (this.following && this.following.ticks >= 60) record(copy, 'following', !this.following.failed);
    if (this.failedCircle) record(copy, 'roundabout', false);
    if (this.failedJunction) record(copy, 'junction', false);
    if (this.crossing?.failed) record(copy, 'crossing', false);
    if (this.parkingContact) record(copy, 'parking', false);
    return copy;
  }

  update(snapshot: WorldSnapshot, events: readonly DriveEvent[], yaw: number): Finding[] {
    const { player, tick, turnSignal } = snapshot;
    this.findings = [];
    this.tick = tick;
    if (yaw > .45) this.glanced.right = tick;
    if (yaw < -.45) this.glanced.left = tick;
    this.signal = turnSignal?.direction;
    if (this.signal) this.signaled[this.signal] = tick;
    const old = this.previous ?? player;
    this.meters += distance(old, player);
    this.previous = player;
    for (const event of events) this.event(event);
    // A single long speeding episode may span several stretches.
    if (player.speed * 3.6 <= snapshot.limit + .15) this.takeoverGrace = 0;
    else if (this.takeoverGrace) {
      if (--this.takeoverGrace === 0) {
        this.warn('speed', 'speeding');
        this.overspeed = true;
      }
    } else this.overspeed = true;
    if (this.meters >= 100) {
      record(this.completed, 'speed', !this.overspeed);
      record(this.completed, 'clearance', !this.contact);
      this.meters -= 100;
      this.overspeed = this.contact = false;
    }
    if (!snapshot.crashed) {
      for (const c of NEIGHBORHOOD.controls) {
        if (c.kind === 'yield' || distance(c.line, player) > 5) continue;
        if (enteredLine(old, player, c.line, c.heading, c.laneWidth) &&
          !events.some(e => e.featureId === c.id && (e.type === 'missedStop' || e.type === 'redLight'))) {
          this.assess(c.kind === 'signal' ? 'signals' : 'stops');
        }
      }
      this.checkCrossing(snapshot, old);
      this.checkJunction(player);
      this.checkCircle(player);
      this.checkFollowing(snapshot);
    }
    this.checkLane(snapshot);
    return this.findings;
  }

  private event({ type, featureId }: DriveEvent) {
    switch (type) {
      case 'speeding':
        this.takeoverGrace = 0;
        this.overspeed = true;
        this.warn('speed', type);
        break;
      case 'minorContact':
      case 'crash':
        this.contact = true;
        if (this.spec.mode === 'parking') this.parkingContact = true;
        this.warn('clearance', type);
        break;
      case 'parked':
        record(this.completed, 'parking', !this.parkingContact);
        this.parkingContact = false;
        break;
      case 'missedStop': this.assess('stops', type); break;
      case 'redLight': this.assess('signals', type); break;
      case 'wrongWay': this.assess('lane', type); break;
      case 'failedYield':
        if (featureId && crossingIds.has(featureId)) {
          if (this.crossing?.id === featureId) this.crossing.failed = true;
          else record(this.completed, 'crossing', false);
          this.warn('crossing', 'pedestrianYield');
        } else if (featureId?.endsWith('-yield')) {
          this.failedCircle = true;
          this.warn('roundabout', 'circleYield');
        } else {
          this.failedJunction = true;
          this.warn('junction', type);
        }
        break;
    }
  }

  private glance(side: TurnSignal) {
    this.assess('observation', this.tick - this.glanced[side] <= 240 ? undefined : side === 'left' ? 'noLeft' : 'noRight');
  }

  private onset(): Onset {
    return { tick: this.tick, signal: this.signal };
  }

  private indicator(side: TurnSignal, start: Onset) {
    this.assess('indication', start.signal === side ? undefined :
      this.signaled[side] > start.tick ? 'lateSignal' : side === 'left' ? 'missingLeft' : 'missingRight');
  }

  private checkJunction(p: PlayerSnapshot) {
    if (!this.turn && p.signedSpeed > 0) {
      const point = decisionPoints.find(({ junction: j }) =>
        distance(j, p) < j.radius + 5 && dot(minus(j, p), forward(p.heading)) > 4);
      if (point) {
        const checkRight = point.approaches.some(a => a.fromRight && Math.cos(a.heading - p.heading) > .9);
        this.turn = { junction: point.junction, heading: p.heading, committed: false, checkRight };
      }
    }
    const turn = this.turn;
    if (!turn) return;
    const { junction, heading } = turn;
    const delta = angleDelta(p.heading, heading);
    if (!turn.onset && Math.abs(delta) > .15) turn.onset = this.onset();
    if (Math.abs(delta) < .07) turn.onset = undefined;
    const depth = dot(minus(junction, p), forward(heading));
    if (!turn.committed && depth < 4.4 && p.signedSpeed > 0) {
      turn.committed = true;
      if (turn.checkRight) this.glance('right');
    }
    if (distance(junction, p) <= junction.radius + 2) return;
    if (!turn.committed && depth > 0 && distance(junction, p) < junction.radius + 6) return;
    if (turn.committed && p.signedSpeed > 0) {
      if (turn.onset && Math.abs(delta) > .7) this.indicator(delta > 0 ? 'right' : 'left', turn.onset);
      if (turn.checkRight || this.failedJunction) {
        record(this.completed, 'junction', !this.failedJunction);
        this.failedJunction = false;
      }
    }
    this.turn = undefined;
  }

  private checkCircle(p: PlayerSnapshot) {
    const radius = distance(p, circle);
    if (p.signedSpeed <= 0 || radius > 22) return;
    if (!this.inCircle && radius < 16.4) {
      this.glance('left');
      this.inCircle = true;
    }
    if (!this.inCircle) return;
    if (radius < 15 && dot(p, right(p.heading)) / radius < -.7) {
      if (++this.clockwise === 30) {
        this.warn('roundabout', 'wrongCircle');
        this.failedCircle = true;
      }
    } else this.clockwise = 0;
    const outward = dot(p, forward(p.heading)) / radius;
    if (outward > .35 && !this.exit) this.exit = this.onset();
    if (outward < .15) this.exit = undefined;
    if (radius > 17) {
      this.indicator('right', this.exit ?? this.onset());
      record(this.completed, 'roundabout', !this.failedCircle);
      this.failedCircle = this.inCircle = false;
      this.exit = undefined;
    }
  }

  private checkCrossing({ player: p, pedestrians }: WorldSnapshot, old: PlayerSnapshot) {
    if (this.crossing) {
      const crossing = NEIGHBORHOOD.crossings.find(c => c.id === this.crossing!.id)!;
      if (distance(p, crossing) > 32) {
        if (this.crossing.failed) record(this.completed, 'crossing', false);
        this.crossing = undefined;
      }
    }
    for (const c of NEIGHBORHOOD.crossings) {
      if (distance(p, c) > 30 || Math.abs(Math.cos(c.heading - p.heading)) < .8) continue;
      const heading = Math.cos(c.heading - p.heading) > 0 ? c.heading : c.heading + Math.PI;
      const curb = offset(c, heading, -c.length / 2);
      const gap = dot(minus(curb, p), forward(heading)) - VEHICLE_LENGTH / 2;
      if (this.crossing?.id === c.id && enteredLine(old, p, curb, heading, c.width)) {
        // Compare at the near edge, so braking on the stripes doesn't count.
        const kmh = p.speed * 3.6;
        const peak = this.crossing.peakKmh;
        if (!this.crossing.failed && !this.crossing.slowed && peak !== undefined && kmh > 25 && peak - kmh < 5) {
          this.warn('crossing', 'noSlowdown');
          this.crossing.failed = true;
        }
        record(this.completed, 'crossing', !this.crossing.failed);
        this.crossing = undefined;
        continue;
      }
      if (gap <= 0 || Math.abs(dot(minus(c, p), right(heading))) > c.width / 2) continue;
      const active = pedestrians.some(w => w.id.startsWith(c.id) && (w.state === 'waitingToCross' ||
        (w.state === 'crossing' && Math.abs(dot(minus(w, p), right(heading))) < 2.8)));
      // A short approach (turning in or replay takeover) lacks a baseline.
      if (!active && gap < 10 && !this.crossing) continue;
      this.crossing ??= { id: c.id, activeTicks: 0, failed: false };
      if (this.crossing.id !== c.id) continue;
      if (gap >= 10 && p.signedSpeed >= 0) {
        this.crossing.peakKmh = Math.max(this.crossing.peakKmh ?? 0, p.speed * 3.6);
      }
      // A driver who stopped just short of the crossing has already slowed.
      if (gap < 15 && p.speed < 2) this.crossing.slowed = true;
      if (!active) {
        this.crossing.activeTicks = 0;
        continue;
      }
      // Only after half a second of conflict, if stopping before the line
      // would require more than 4 m/s² of deceleration (v² = 2as).
      if (++this.crossing.activeTicks >= 30 && !this.crossing.failed &&
        p.signedSpeed > 3 && p.speed ** 2 > 8 * gap) {
        this.warn('crossing', 'crossingSpeed');
        this.crossing.failed = true;
      }
    }
  }

  private checkFollowing({ player: p, vehicles }: WorldSnapshot) {
    let id: string | undefined;
    let gap = Infinity;
    if (p.signedSpeed > 3) {
      const front = forward(p.heading), side = right(p.heading);
      for (const v of vehicles) {
        if (Math.cos(v.heading - p.heading) < .97) continue;
        const delta = minus(v, p);
        const ahead = dot(delta, front);
        if (ahead <= 0 || Math.abs(dot(delta, side)) > 1.5) continue;
        const seconds = (ahead - VEHICLE_LENGTH) / p.speed;
        if (seconds < 4 && seconds < gap) {
          id = v.id;
          gap = seconds;
        }
      }
    }
    if (this.following?.id !== id) {
      if (this.following && this.following.ticks >= 60) record(this.completed, 'following', !this.following.failed);
      this.following = id ? { id, ticks: 0, closeTicks: 0, failed: false } : undefined;
    }
    const episode = this.following;
    if (!episode) return;
    episode.ticks++;
    episode.closeTicks = gap < 1 ? episode.closeTicks + 1 : 0;
    if (!episode.failed && episode.closeTicks >= 60) {
      episode.failed = true;
      this.warn('following', 'shortGap');
    }
  }

  private checkLane({ player: p, vehicles }: WorldSnapshot) {
    // The two marked multi-lane roads are east–west. Measure against the
    // road axis, not the car's changing heading during the maneuver.
    const road = boulevards.find(({ points: [a,b], width }) =>
      p.x > a.x + 9 && p.x < b.x - 9 && Math.abs(p.z - a.z) <= width / 2);
    if (!road || Math.abs(Math.sin(p.heading)) < .8 || p.signedSpeed <= 0) {
      this.lane = undefined;
      this.opposingTicks = 0;
      return;
    }
    const sign = Math.sign(Math.sin(p.heading));
    const center = road.points[0].z;
    const lateral = (p.z - center) * sign;
    this.opposingTicks = lateral < -1 ? this.opposingTicks + 1 : 0;
    if (this.opposingTicks === 60) this.assess('lane', 'oncomingLane');
    if (lateral < 0) {
      this.lane = undefined;
      return;
    }
    const width = road.width / 4;
    if (!this.lane && Math.abs(lateral - width) < 1) return;
    const lane = this.lane ??= { outer: lateral > width, occupied: false };
    const direction = lane.outer ? -1 : 1;
    const progress = (lateral - width) * direction;
    if (progress < -1.3) {
      lane.onset = undefined;
      lane.occupied = false;
      return;
    }
    lane.onset ??= this.onset();
    if (progress > -1 && !lane.occupied) {
      lane.occupied = vehicles.some(v => Math.sin(v.heading) * sign > .8 &&
        Math.abs((v.z - center) * sign - width * (1 + direction / 2)) < 1.45 &&
        Math.abs(v.x - p.x) < VEHICLE_LENGTH + .5);
      if (lane.occupied) this.assess('lane', 'occupiedLane');
    }
    // A blocked attempt may end before the center crosses the paint.
    // Keep the original lane until a crossing is confirmed.
    if (progress < .3) return;
    const side = lane.outer ? 'left' : 'right';
    this.indicator(side, lane.onset);
    this.glance(side);
    if (!lane.occupied) this.assess('lane');
    this.lane = undefined;
  }
}
