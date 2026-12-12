import assert from 'node:assert/strict';
import test from 'node:test';
import { NEIGHBORHOOD } from '../src/content/neighborhood';
import { DrillRun, drillLayout, drillSpec, type Drill } from '../src/sim/drills';
import { createConditionTimeline } from '../src/sim/conditions';
import { angleBetween, angleDelta, clamp, distance, offset, rectangleContact } from '../src/sim/geometry';
import { isPaved } from '../src/sim/roads';
import { Simulation } from '../src/sim/session';
import { TrafficSystem } from '../src/sim/traffic';
import { VEHICLE_LENGTH, VEHICLE_WIDTH } from '../src/sim/vehicle';
import type { DriverInput } from '../src/sim/types';
import { joltFactory } from './jolt-fixture';

const drills: Drill[] = ['roundabout', 'intersection', 'parking', 'rain', 'left', 'lane', 'crossing', 'following', 'traffic'];
const footprint = { width: VEHICLE_WIDTH, length: VEHICLE_LENGTH };

test('seeded layouts have clear, paved starts and density changes with identical geometry', () => {
  for (const drill of drills) {
    const starts = new Set<string>();
    const weather = new Set<string>();
    for (let seed = 0; seed < 80; seed++) {
      const spec = drillSpec(drill, 'busy', seed, 'automatic');
      const light = { ...spec, density: 'light' as const };
      const layout = drillLayout(spec);
      const { spawn } = layout;
      const traffic = new TrafficSystem(spec);
      const actors = traffic.vehicles;
      const player = { ...spawn, ...footprint, id: 'player' };
      starts.add(JSON.stringify(spawn));
      weather.add(createConditionTimeline(spec)(0).phase);
      assert.deepEqual(drillLayout(light), layout);
      assert.deepEqual(new TrafficSystem(spec).vehicles, actors);
      assert(new TrafficSystem(light).vehicles.length < actors.length);
      const cars = [player, ...actors.map(actor => ({ ...actor, ...footprint }))];
      for (const [index, car] of cars.entries()) {
        assert(isPaved(car), [drill, seed, car.id, car.x, car.z].join(' '));
        for (const other of [...cars.slice(index + 1), ...NEIGHBORHOOD.parked.map(actor => ({ ...actor, ...footprint }))]) {
          assert(!rectangleContact(car, other), [drill, seed, car.id, other.id].join(' '));
        }
      }
    }
    assert(starts.size >= 4);
    if (drill === 'rain') assert.deepEqual([...weather], ['rain']);
    else assert(weather.size >= 3);
  }
});

test('a route finishes on the correct outbound lane and rejects the wrong exit', () => {
  const spec = drillSpec('roundabout', 'medium', 7, 'automatic');
  const drive = new Simulation(spec, joltFactory);
  try {
    for (const correct of [true, false]) {
      const run = new DrillRun(spec);
      const { center, heading } = drillLayout(spec);
      const direction = heading + (correct ? 0 : Math.PI / 2);
      const update = (along: number) => {
        const position = offset(offset(center, direction, along), direction + Math.PI / 2, 1.8);
        return run.update({ ...drive.snapshot, player: { ...drive.snapshot.player, ...position, heading: direction, signedSpeed: 5 } }, []);
      };
      assert.equal(run.update(drive.snapshot, []), null);
      assert.equal(update(13), null);
      assert.equal(update(30), correct ? 'passed' : 'missed');
    }
  } finally {
    drive.dispose();
  }
});

test('lane change requires staying in the target lane, crossing a stripe briefly is insufficient', () => {
  const spec = drillSpec('lane', 'busy', 3, 'automatic');
  const drive = new Simulation(spec, joltFactory);
  try {
    const { center, heading, lane, spawn } = drillLayout(spec);
    const run = new DrillRun(spec);
    const inLane = (amount: number) => {
      const pose = offset(center, heading + Math.PI / 2, lane);
      const position = offset(pose, heading, amount);
      return run.update({ ...drive.snapshot, player: { ...drive.snapshot.player, ...position, heading, signedSpeed: 5 } }, []);
    };
    assert.equal(inLane(10), null);
    assert.equal(run.update(drive.snapshot, []), null);
    for (let i = 0; i < 59; i++) assert.equal(inLane(20 + i / 12), null);
    assert.equal(inLane(25), 'passed');
    const missed = new DrillRun(spec);
    const player = { ...drive.snapshot.player, ...offset(spawn, heading, 106), signedSpeed: 5 };
    assert.equal(missed.update({ ...drive.snapshot, player }, []), 'missed');
  } finally {
    drive.dispose();
  }
});

// Run through the actual vehicle, traffic and rule engine. Each route uses only
// driver inputs and must reach its finish gate without a collision or violation.
const routes: [Drill, number, number, [number, number][]][] = [
  ['left', 0, 180, [[-86.2, 5], [-87, 1], [-91, -1.8], [-105, -1.8]]],
  ['rain', 14, 200, [[99, 1.5], [102, 2.1], [102.2, 7], [102.2, 18]]],
  ['lane', 0, 0, [[284, -106.75], [300, -110.25], [333, -110.25]]],
  ['roundabout', 1, 480, [[1.8, 17], [3.5, 12], [8.8, 8.8], [12, 3.5], [17, 1.8], [33, 1.8]]],
  ['crossing', 2, 480, []],
  ['intersection', 0, 180, []],
  ['traffic', 0, 0, []],
  ['following', 0, 0, []],
  ['parking', 1, 0, []],
];
for (const [drill, seed, delay, waypoints] of routes) {
  test('can finish a seeded ' + drill + ' exercise using Jolt inputs', () => {
    const spec = drillSpec(drill, 'light', seed, 'automatic');
    const run = new DrillRun(spec);
    const sim = new Simulation(spec, joltFactory);
    const points = waypoints.map(([x, z]) => ({ x, z }));
    let stage = 0;
    try {
      for (let tick = 1; tick <= 1800; tick++) {
        const { player } = sim.snapshot;
        while (points.length > 1 && distance(player, points[0]) < 5) points.shift();
        const difference = points.length ? angleDelta(angleBetween(player, points[0]), player.heading) : 0;
        const target = tick < delay ? 0 : drill === 'traffic' ? 5.6 : 4.2;
        let input: DriverInput = {
          tick, steer: clamp(difference * 1.75, -1, 1), actions: [],
          throttle: clamp((target - player.speed) * .75, 0, 1),
          brake: target === 0 ? 1 : clamp((player.speed - target) * .6, 0, 1),
        };
        if (drill === 'parking') {
          if (stage === 0 && player.z > -83.5) stage++;
          if (stage === 1 && player.heading < -.615) stage++;
          if (stage === 2 && player.heading > -.04) stage++;
          input = {
            tick, steer: stage === 1 ? 1 : stage === 2 ? -1 : 0,
            throttle: 0, brake: stage === 3 ? 1 : 0, actions: tick === 1 ? ['reverse'] : [],
          };
        }
        const { snapshot, events } = sim.step(input);
        assert.deepEqual(events.filter(e => e.type !== 'parked'), []);
        const outcome = run.update(snapshot, events);
        if (outcome) {
          assert.equal(outcome, 'passed');
          return;
        }
      }
      assert.fail('No completion after 30s');
    } finally {
      sim.dispose();
    }
  });
}
