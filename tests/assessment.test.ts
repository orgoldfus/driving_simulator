import test from 'node:test';
import assert from 'node:assert/strict';
import { Assessment, type Finding } from '../src/sim/assessment';
import { Simulation } from '../src/sim/session';
import { RuleBook } from '../src/sim/rules';
import type { DriveEvent, SessionSpec, TurnSignal, WorldSnapshot } from '../src/sim/types';
import { joltFactory } from './jolt-fixture';

const spec: SessionSpec = { mode: 'free', transmission: 'automatic', seed: 16 };
const sim = new Simulation(spec, joltFactory);
const base = sim.snapshot;
sim.dispose();

function drive(mode: SessionSpec['mode'] = 'free') {
  const assessment = new Assessment({ ...spec, mode });
  const findings: Finding[] = [];
  let tick = 0;
  function at(x: number, z: number, heading = 0, options: {
    yaw?: number; signal?: TurnSignal; speed?: number; vehicles?: WorldSnapshot['vehicles'];
    pedestrians?: WorldSnapshot['pedestrians']; event?: DriveEvent['type']; featureId?: string;
  } = {}) {
    const speed = options.speed ?? 5;
    const snapshot: WorldSnapshot = { ...base, tick: ++tick, limit: 40,
      player: { ...base.player, x, z, heading, speed, signedSpeed: speed },
      vehicles: options.vehicles ?? [], pedestrians: options.pedestrians ?? [],
      turnSignal: options.signal ? { direction: options.signal, lit: false } : null };
    const events = options.event ? [{ type: options.event, tick, featureId: options.featureId,
      id: String(tick), sessionId: 'test', actorId: 'player' }] : [];
    findings.push(...assessment.update(snapshot, events, options.yaw ?? 0));
  }
  return { at, assessment, results: () => assessment.results(), kinds: () => findings.map(f => f.kind) };
}

test('left turn observes camera yaw independently of signal and accepts a correctly blinking signal', () => {
  for (const timing of ['before', 'after', 'none']) {
    const d = drive();
    for (let i = 0; i < 12; i++)
      d.at(-86.2, 11, 0, { yaw: timing === 'none' ? -.7 : .7, signal: timing === 'before' ? 'left' : undefined });
    d.at(-86.2, 4, -.2, { yaw: timing === 'none' ? -.7 : .7, signal: timing === 'before' ? 'left' : undefined });
    d.at(-88, 0, -.9, { signal: timing === 'after' ? 'left' : undefined });
    d.at(-98, -1.8, -Math.PI / 2);
    assert.deepEqual(d.kinds(), timing === 'before' ? [] : timing === 'after' ? ['lateSignal'] : ['noRight', 'missingLeft']);
    assert.deepEqual(d.results().indication, [timing === 'before']);
    assert.deepEqual(d.results().junction, [true]);
  }
});

test('roundabout checks glances on entry and signal on exit, once per passage', () => {
  const d = drive();
  for (let i = 0; i < 6; i++) d.at(1.8, 19, 0, { yaw: -.8 });
  d.at(1.8, 16);
  d.at(1.8, 15, 0, { event: 'failedYield', featureId: 'olive-south-yield' });
  assert.deepEqual(d.results().roundabout, [false]);
  for (let i = 0; i < 12; i++) d.at(4, 12, 1.3, { signal: 'right' });
  d.at(12, 4, .85, { signal: 'right' });
  d.at(18, 1.8, 1.5);
  d.at(21, 1.8, 1.5);
  assert.deepEqual(d.results().roundabout, [false]);
  assert.deepEqual(d.kinds(), ['circleYield']);
  assert.deepEqual(d.results().observation, [true]);
  assert.deepEqual(d.results().indication, [true]);
});

test('lane shift flags an occupied gap even when blocked before crossing, in both directions', () => {
  for (const sign of [-1, 1]) {
    const d = drive();
    const heading = sign * Math.PI / 2;
    const vehicles = [{ ...base.player, x: 303, z: -112 + 5.25 * sign, heading }];
    for (const z of [1.75, 2.6, 2.7, 2.8, 4, 4.2, 4.4, 5.25]) {
      d.at(300, -112 + sign * z, heading, { vehicles });
      if (z === 2.8) assert.deepEqual(d.kinds(), ['occupiedLane']);
    }
    assert.deepEqual(d.results().lane, [false]);
    assert.deepEqual(d.kinds(), ['occupiedLane', 'missingRight', 'noRight']);
    for (let i = 0; i < 12; i++) d.at(300, -112 + sign * 5.25, heading, { signal: 'left', yaw: -.7 });
    for (const z of [5.25, 4.6, 3.1, 1.75]) d.at(300, -112 + sign * z, heading, { signal: 'left', yaw: -.7 });
    assert.deepEqual(d.results().lane, [false, true]);
    assert.deepEqual(d.results().indication, [false, true]);
    assert.deepEqual(d.results().observation, [false, true]);
  }
});

test('following distance ignores adjacent cars and brief cut-ins, then counts sustained episodes', () => {
  const d = drive();
  function follow(x: number, ahead: number, ticks: number) {
    for (let i = 0; i < ticks; i++) d.at(1.8, 69, 0, { speed: 8, vehicles: [{ ...base.player, x, z: 69 - ahead, heading: 0 }] });
  }
  follow(5.3, 10, 80);
  follow(1.8, 10, 59);
  assert.deepEqual(d.results(), {});
  follow(1.8, 20, 100);
  assert.deepEqual(d.results().following, [true]);
  follow(1.8, 10, 125);
  assert.deepEqual(d.results().following, [false]);
  d.at(1.8, 69);
  follow(1.8, 20, 120);
  assert.deepEqual(d.results().following, [false, true]);
  assert.deepEqual(d.kinds(), ['shortGap']);
});

test('a fast approach plus a yield violation at the same crossing is one unsuccessful opportunity', () => {
  const d = drive();
  const pedestrians = [{ ...base.player, id: 'olive-south-crossing-0', state: 'waitingToCross' as const }];
  for (let i = 0; i < 40; i++) d.at(1.8, 34 - i * .18, 0, { speed: 10, pedestrians });
  d.at(1.8, 25.5, 0, { event: 'failedYield', featureId: 'olive-south-crossing', pedestrians });
  assert.deepEqual(d.kinds(), ['crossingSpeed', 'pedestrianYield']);
  assert.deepEqual(d.results().crossing, [false]);
});

test('history records contacts, stopping, signals and speed in discrete units', () => {
  const d = drive();
  d.at(1.8, -103);
  d.at(1.8, -104);
  d.at(1.8, -120, 0, { event: 'speeding' });
  d.at(1.8, -136, 0, { event: 'minorContact' });
  d.at(1.8, -204);
  d.at(1.8, -220);
  d.at(88, 1.8, Math.PI / 2);
  d.at(90, 1.8, Math.PI / 2, { event: 'redLight', featureId: 'market-west-signal' });
  const results = d.results();
  assert.deepEqual(results.stops, [true, true]);
  assert.deepEqual(results.signals, [false]);
  assert.equal(results.speed?.[0], false);
  assert.equal(results.speed?.[1], true);
  assert.deepEqual(results.clearance, results.speed);
  assert.deepEqual(d.results(), results);
  const park = drive('parking');
  park.at(-84, -75, 0, { event: 'minorContact' });
  park.at(-84, -77, 0, { event: 'parked' });
  assert.deepEqual(park.results().parking, [false]);
});

test('paired Jolt drives through a live school encounter agree with the simulation and count one yield decision', () => {
  for (const wait of [false, true]) {
    const session = { ...spec, mode: 'intersection' as const };
    const sim = new Simulation(session, joltFactory);
    const assessment = new Assessment(session);
    const findings: Finding[] = [];
    try {
      for (let tick = 1; tick < 1800 && sim.snapshot.player.z > -12 && !sim.snapshot.crashed; tick++) {
        const { player, vehicles } = sim.snapshot;
        const conflict = vehicles.some(v => v.x > player.x && Math.abs(v.z + 1.8) < 3 && (v.x-player.x) / v.speed < 6.4);
        const stop = wait && player.z < 18 && player.z > 5.5 && conflict;
        const target = stop ? Math.max(0, Math.min(4, (player.z - 6.8) * .75)) : wait ? 7.3 : 8;
        const braking = player.speed > target + .08 || target < .18;
        const { snapshot, events } = sim.step({
          tick, steer: 0, actions: [],
          throttle: braking ? 0 : Math.min(1, Math.max(0, (target - player.speed) * .7)),
          brake: braking ? Math.max(target < .18 ? .85 : .1, Math.min(1, (player.speed - target) * .5)) : 0,
        });
        findings.push(...assessment.update(snapshot, events, wait ? .78 : 0));
      }
      assert.deepEqual(assessment.results().junction, [wait]);
      assert.deepEqual(assessment.results().observation, [wait]);
      assert.equal(findings.some(f => f.kind === 'failedYield'), !wait);
      if (wait) assert.deepEqual(findings, []);
    } finally {
      sim.dispose();
    }
  }
});

test('replay takeover forgets old results but retains the glance and first turn input', () => {
  const d = drive();
  d.at(-86.2, 30);
  d.at(-86.2, 11, 0, { event: 'speeding', yaw: .7 });
  for (let i = 0; i < 12; i++) d.at(-86.2, 10, 0, { yaw: .7, signal: 'left' });
  d.at(-86.2, 6, -.2, { signal: 'left' });
  assert.deepEqual(d.results().speed, [false]);
  d.assessment.branch();
  assert.deepEqual(d.results(), {});
  d.at(-86.2, 4, -.3);
  d.at(-88, 0, -.9);
  d.at(-98, -1.8, -Math.PI / 2);
  assert.deepEqual(d.results().indication, [true]);
  assert.deepEqual(d.results().observation, [true]);
  assert.deepEqual(d.results().speed, [true]);
});

test('clockwise roundabout travel is flagged once while the normal circulating direction is accepted', () => {
  for (const sign of [-1, 1]) {
    const d = drive();
    for (let i = 0; i < 6; i++) d.at(1.8, 19, 0, { yaw: -.7 });
    for (let tick = 0; tick < 80; tick++) {
      const angle = sign * tick / 150;
      d.at(Math.sin(angle) * 12.5, Math.cos(angle) * 12.5, sign * Math.PI / 2 - angle, { yaw: -.7 });
    }
    assert.deepEqual(d.kinds(), sign === -1 ? ['wrongCircle'] : []);
  }
});

test('an unsigned junction in free driving checks only for a glance toward an incoming right arm', () => {
  for (const direction of [-1, 1]) {
    const d = drive();
    // Orchard Street meets the west end of Kiln West. No street to its west.
    for (let i = 12; i >= -12; i--)
      d.at(-390 + direction * 1.8, 75 + direction * i, direction === 1 ? 0 : Math.PI);
    assert.deepEqual(d.kinds(), direction === 1 ? ['noRight'] : []);
  }
});

test('unsigned junctions beyond the school report a violation only for interference with priority traffic', () => {
  for (const conflict of [false, true]) {
    const before = { ...base.player, x: -388.2, z: 79.5, speed: 5, signedSpeed: 5, heading: 0 };
    const after = { ...before, z: 79.2 };
    const priority = { ...before, x: -381, z: 73.2, id: 'kiln-west', heading: -Math.PI / 2 };
    const snapshot = { ...base, player: before, vehicles: [priority], pedestrians: [] };
    const issues: string[] = [];
    new RuleBook().check(snapshot, after, [], 40, 'free', (type, id) => issues.push(type + '/' + id),
      (_, priorityActor) => conflict ? { priorityActor, baselineTargetMps: 6, constrainedTargetMps: 1 } : undefined);
    assert.deepEqual(issues, conflict ? ['failedYield/junction--390-75'] : []);
  }
});

test('empty crossings measure slowdown in both directions once per approach', () => {
  for (const direction of [1, -1]) {
    for (const [initial, entry, pass] of [[36, 36, false], [36, 30, true], [20, 20, true], [20, 32, false]] as const) {
      const d = drive();
      for (let i = 25; i >= -2; i--) {
        d.at(direction * 1.8, 148 + direction * i, direction === 1 ? 0 : Math.PI,
          { speed: (i > 10 ? initial : entry) / 3.6 });
      }
      assert.deepEqual(d.kinds(), pass ? [] : ['noSlowdown']);
      assert.deepEqual(d.results().crossing, [pass]);
    }
  }
});

test('starting just before an empty crossing gives no slowdown verdict', () => {
  const d = drive();
  for (let z = 30; z >= 22; z--) d.at(1.8, z, 0, { speed: 10 });
  assert.deepEqual(d.kinds(), []);
  assert.equal(d.results().crossing, undefined);
});

test('stopping on approach counts even when accelerating again before entry', () => {
  const d = drive();
  for (let z = 174; z >= 148; z--) d.at(1.8, z, 0, { speed: z === 163 ? 0 : 9 });
  assert.deepEqual(d.kinds(), []);
  assert.deepEqual(d.results().crossing, [true]);
});

test('early slowing earns credit but a brief burst followed by returning to cruising speed does not', () => {
  for (const early of [true, false]) {
    const d = drive();
    for (let z = 194; z >= 148; z--) {
      const fast = early ? z > 180 : z === 170;
      d.at(1.8, z, 0, { speed: (fast ? 40 : 30) / 3.6 });
    }
    assert.deepEqual(d.results().crossing, [early]);
    assert.deepEqual(d.kinds(), early ? [] : ['noSlowdown']);
  }
});

test('repeated subsecond gaps cannot be hidden by brief recovery, but a resolved cut-in expires', () => {
  for (const repeated of [true, false]) {
    const d = drive();
    for (let i = 0; i < 360; i++) {
      const gap = repeated ? 1 + .05 * Math.sin((i + .5) * Math.PI / 50) : i < 40 || i >= 320 ? .85 : 2;
      d.at(1.8, 69, 0, { speed: 8, vehicles: [{ ...base.player, id: 'leader', x: 1.8,
        z: 69 - 4.11 - 8 * gap, heading: 0, speed: 8 }] });
    }
    assert.deepEqual(d.results().following, [!repeated]);
    assert.deepEqual(d.kinds(), repeated ? ['shortGap'] : []);
  }
});

test('an aborted correction beside a car is safe until the vehicle footprint enters its lane', () => {
  for (const sign of [-1, 1]) for (const encroach of [false, true]) {
    const d = drive();
    const heading = sign * Math.PI / 2;
    const vehicles = [{ ...base.player, id: 'parallel', x: 300, z: -112 + sign * 5.25, heading }];
    for (const z of [1.75, 2.4, 2.55, 2.4, 1.75])
      d.at(300, -112 + sign * z, heading + (encroach && z === 2.55 ? .1 : 0), { vehicles, signal: 'right' });
    assert.deepEqual(d.kinds(), encroach ? ['occupiedLane'] : []);
    assert.equal(d.results().indication, undefined);
    assert.equal(d.results().observation, undefined);
  }
});

test('turn onset requires advance signaling and a sustained recent glance', () => {
  for (const [lead, glance, wait, expected] of [
    [12, 6, 0, []], [0, 6, 0, ['lateSignal']], [11, 6, 0, ['lateSignal']],
    [12, 1, 0, ['noRight']], [12, 6, 241, ['noRight']],
  ] as const) {
    const d = drive();
    for (let i = 12 + wait; i > 0; i--)
      d.at(-86.2, 10, 0, { signal: i <= lead ? 'left' : undefined, yaw: i > wait && i <= wait + glance ? .8 : 0 });
    d.at(-86.2, 4, -.2, { signal: 'left' });
    d.at(-88, 0, -.9);
    d.at(-98, -1.8, -Math.PI / 2);
    assert.deepEqual(d.kinds(), expected);
  }
});

test('starting from rest inside the approach can establish a sustained cruising speed before braking', () => {
  const d = drive();
  d.at(1.8, 188, 0, { speed: 0 });
  for (let i = 0; i < 60; i++) d.at(1.8, 175 - i / 6, 0, { speed: 10 });
  for (let i = 165; i > 148; i--) d.at(1.8, i, 0, { speed: 8 });
  assert.deepEqual(d.results().crossing, [true]);
});
