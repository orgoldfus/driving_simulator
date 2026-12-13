import assert from 'node:assert/strict';
import test from 'node:test';
import { Attempt, clean, needsRepeat, saveAttempt, trends } from '../src/app/practice';
import { Recording } from '../src/app/replay';
import { Assessment } from '../src/sim/assessment';
import { RuleBook, type CheckInterference } from '../src/sim/rules';
import { Simulation } from '../src/sim/session';
import { VEHICLE_LENGTH } from '../src/sim/vehicle';
import type { DriveEvent, SessionSpec, WorldSnapshot } from '../src/sim/types';
import { joltFactory } from './jolt-fixture';

const spec: SessionSpec = { mode: 'free', seed: 16, transmission: 'automatic' };
const sim = new Simulation(spec, joltFactory);
const base = sim.snapshot;
sim.dispose();
const east = Math.PI / 2;
const front = VEHICLE_LENGTH / 2;

// Run the actual rule-to-assessment pipeline. Only the world samples and the
// traffic model's counterfactual speed targets are controlled by this fixture.
function scenario(interference?: CheckInterference) {
  const rules = new RuleBook();
  const attempt = new Attempt(spec);
  const recording = new Recording(spec, joltFactory);
  const events: DriveEvent[] = [];
  let previous: WorldSnapshot | undefined;
  function at(x: number, z: number, heading: number, speed: number, options: Partial<WorldSnapshot> = {}) {
    const tick = (previous?.tick ?? 0) + 1;
    const world: WorldSnapshot = { ...base, tick, limit: 50, vehicles: [], pedestrians: [], signals: [],
      player: { ...base.player, x, z, heading, speed, signedSpeed: speed }, ...options };
    const emitted: DriveEvent[] = [];
    if (previous) rules.check(previous, world.player, world.signals, world.limit, 'free',
      (type, featureId, evidence) => emitted.push({ type, featureId, evidence, tick,
        id: String(tick), sessionId: 'fixture', actorId: 'player' }), interference);
    events.push(...emitted);
    attempt.update(world, emitted, 0);
    previous = world;
  }
  return { at, events, report: () => attempt.report(recording, 'drive') };
}

test('amber uses onset distance and wet grip, and never credits an unknown phase history', () => {
  for (const [gap, weather, expected] of [[20, 'dry', false], [2, 'dry', true],
    [16, 'dry', false], [16, 'rain', true], [20, 'rain', false]] as const) {
    const d = scenario();
    for (let i = 0; i <= Math.ceil(gap * 60 / 8) + 2; i++) {
      d.at(91 - front - gap + i * 8 / 60, 1.8, east, 8, { weather,
        signals: [{ id: 'market-west-signal', phase: i ? 'amber' : 'green' }] });
    }
    assert.deepEqual(d.report().results.signals, [expected]);
    assert.deepEqual(d.events.map(e => e.type), expected ? [] : ['avoidableAmber']);
    if (!expected) assert.equal(d.events[0].evidence?.gap, gap);
  }
  for (const phase of ['amber', 'redAmber', 'red', 'green'] as const) {
    const d = scenario();
    for (const x of [88.8, 89, 90]) d.at(x, 1.8, east, 6, { signals: [{ id: 'market-west-signal', phase }] });
    assert.deepEqual(d.report().results.signals, phase === 'amber' ? undefined : [phase === 'green']);
  }
});

test('paired Jolt approaches to Market South distinguish racing amber from braking and leaving on green', () => {
  for (const wait of [false, true]) {
    // Isolate the signal with the parking scenario's distant actors and regular signal clock.
    const session = { ...spec, mode: 'parking' as const, seed: 11 };
    const drive = new Simulation(session, (_, t) => joltFactory({ x: 105.8, z: 47, heading: 0 }, t));
    const assessment = new Assessment(session);
    const issues: string[] = [];
    let stopped = false;
    try {
      for (let tick = 1; tick < 2300 && drive.snapshot.player.z > 7; tick++) {
        const { player, signals } = drive.snapshot;
        const brake = wait && signals.find(s => s.id === 'market-south-signal')!.phase !== 'green';
        if (brake && player.speed < .1) stopped = true;
        const r = drive.step({ tick, steer: 0, actions: [], throttle: !brake && player.speed < 8 ? 1 : 0,
          brake: brake ? .6 : 0 });
        issues.push(...assessment.update(r.snapshot, r.events, 0).map(f => f.kind));
      }
      assert(drive.snapshot.player.z <= 7);
      assert.equal(stopped, wait);
      assert.deepEqual(issues, wait ? [] : ['avoidableAmber']);
      assert.deepEqual(assessment.results().signals, [wait]);
    } finally { drive.dispose(); }
  }
});

test('Cedar stop and subsequent yielding are independent for priority traffic from either side', () => {
  for (const side of [-1, 1]) for (const stop of [false, true]) for (const conflict of [false, true]) {
    let checked = 0;
    const d = scenario((p, priorityActor) => {
      checked++;
      if (conflict && p.z < -106) return { priorityActor, baselineTargetMps: 7, constrainedTargetMps: 2 };
    });
    const vehicles = [{ ...base.player, id: 'cedar', x: 10 * side, z: -112 - 1.8 * side, heading: -east * side, speed: 7 }];
    for (const z of [-102, -103.5, -104, -105, -107, -109, -112, -116, -121])
      d.at(1.8, z, 0, z === -103.5 && stop ? 0 : 3, { vehicles });
    assert(checked > 0);
    assert.deepEqual(d.report().results.stops, [stop]);
    assert.deepEqual(d.report().results.junction, [!conflict]);
    assert.deepEqual(d.events.filter(e => e.type === 'failedYield').map(e => e.evidence?.priorityActor),
      conflict ? ['cedar'] : []);
    assert.equal(clean(d.report()), stop && !conflict);
  }
});

test('Avenue crossing distinguishes adjacent stopped traffic, slowing traffic and irrelevant vehicles', () => {
  for (const sign of [-1, 1]) for (const situation of ['pass', 'stop', 'slow', 'match', 'beyond', 'opposing', 'parked']) {
    const d = scenario();
    for (const gap of [18, 10, 6, 2, .2, -.1, -1]) {
      const slowing = situation === 'slow' || situation === 'match';
      const otherGap = situation === 'beyond' ? -5 : slowing ? gap - 2 : .5;
      const other = { ...base.player, id: 'adjacent', x: 311 - sign * (1.6 + front + otherGap),
        z: 79 + sign * (situation === 'parked' ? 8.2 : 5.25), heading: sign * east * (situation === 'opposing' ? -1 : 1),
        speed: slowing ? gap > 10 ? 7 : 4 : 0, brake: 0 };
      const speed = situation === 'stop' && gap === 2 ? 0 : situation === 'match' && gap < 10 ? 3 : 6;
      d.at(311 - sign * (1.6 + front + gap), 79 + sign * 1.75, sign * east, speed, { vehicles: [other] });
    }
    const expected = situation === 'pass' ? ['crossingStop'] : situation === 'slow' ? ['crossingSlow'] : [];
    const report = d.report();
    assert.deepEqual(report.findings.map(f => f.kind), expected, situation);
    assert.deepEqual(report.results.crossing, [!expected.length]);
    assert.equal(needsRepeat(report), !!expected.length);
    const history: Parameters<typeof saveAttempt>[0] = [];
    saveAttempt(history, report, 42);
    assert.deepEqual(trends(history).find(t => t.skill === 'crossing')?.recent, [!expected.length]);
  }
});

test('a restart must yield to a far approaching walker but may proceed once the walker is clear', () => {
  for (const approaching of [false, true]) {
    const d = scenario();
    const walker = { ...base.player, id: 'olive-south-crossing-0', x: -3.5, z: 22, speed: 1.35,
      heading: approaching ? east : -east };
    d.at(1.8, 28, 0, 0, { pedestrians: [{ ...walker, state: 'waitingToCross' }] });
    for (const z of [28, 27, 26, 25.6, 24])
      d.at(1.8, z, 0, 2, { pedestrians: [{ ...walker, state: 'crossing' }] });
    assert.deepEqual(d.report().results.crossing, [!approaching]);
    assert.deepEqual(d.report().findings.map(f => f.kind), approaching ? ['pedestrianYield'] : []);
  }
});

test('multiple hazards at one crossing produce one unsuccessful history entry', () => {
  const d = scenario();
  for (const x of [290, 300, 307, 308, 309]) d.at(x, 80.75, east, 6, {
    vehicles: [{ ...base.player, id: 'car', x: 307, z: 84.25, heading: east, speed: 0 }],
    pedestrians: [{ ...base.player, id: 'avenue-crossing-0', x: 311, z: 86, state: 'waitingToCross' }],
  });
  assert.deepEqual(d.report().findings.map(f => f.kind), ['crossingStop', 'pedestrianYield']);
  assert.deepEqual(d.report().results.crossing, [false]);
});

test('a walker blocked after entry revises the original crossing credit once', () => {
  const d = scenario();
  for (const z of [43, 29, 25, 23]) d.at(1.8, z, 0, 4);
  assert.deepEqual(d.report().results.crossing, [true]);
  for (let i = 0; i < 30; i++) d.at(1.8, 23, 0, 0, { pedestrians: [{
    ...base.player, id: 'olive-south-crossing-0', state: 'crossing', blockedByPlayer: true, x: .4, z: 22, heading: east, speed: 0,
  }] });
  assert.deepEqual(d.report().results.crossing, [false]);
  assert.deepEqual(d.report().findings.map(f => f.kind), ['pedestrianYield']);
});

test('wet-road coaching distinguishes a narrow margin from a sustained subsecond gap', () => {
  for (const [weather, gap, expected] of [['dry', 1.2, []], ['rain', 1.2, ['wetGap']],
    ['rain', .8, ['shortGap']], ['rain', 2, []]] as const) {
    const d = scenario();
    for (let i = 0; i < 150; i++) {
      const z = 96 - i * 8 / 60;
      d.at(1.8, z, 0, 8, { weather, vehicles: [{ ...base.player, id: 'lead', x: 1.8,
        z: z - VEHICLE_LENGTH - gap * 8, heading: 0, speed: 8 }] });
    }
    assert.deepEqual(d.report().findings.map(f => f.kind), expected);
    assert.deepEqual(d.report().results.following, [!expected.length]);
  }
});
