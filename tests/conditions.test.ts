import assert from 'node:assert/strict';
import test from 'node:test';
import { createConditionTimeline } from '../src/sim/conditions';
import { DT } from '../src/sim/geometry';
import { Simulation } from '../src/sim/session';
import { joltFactory } from './jolt-fixture';

const free = { mode: 'free', transmission: 'automatic', seed: 19 } as const;
const phaseTicks = Math.round(60 / DT);

test('free drive visits five conditions smoothly and in repeatable order', () => {
  const timeline = createConditionTimeline(free);
  const retry = createConditionTimeline(free);
  const stages = Array.from({ length: 7 }, (_, i) => timeline(i * phaseTicks).phase);
  assert.deepEqual(new Set(stages), new Set(['clear', 'rain', 'haze', 'sunset', 'night']));
  assert.equal(stages.slice(1)[stages.indexOf('sunset')], 'night');
  for (let tick = 0; tick < 6 * phaseTicks; tick += 19) {
    const condition = timeline(tick);
    const next = timeline(tick + 1);
    assert.deepEqual(condition, retry(tick));
    for (const key of ['rain', 'dusk', 'night', 'haze'] as const) {
      assert(condition[key] >= 0 && condition[key] <= 1);
      assert(Math.abs(condition[key] - next[key]) < .003);
    }
  }
  const starts = Array.from({ length: 16 }, (_, seed) => createConditionTimeline({ ...free, seed })(0).phase);
  assert(new Set(starts).size > 1);
});

test('fixed drives and explicit weather stay stable and retry restores free-drive conditions', () => {
  const parking = createConditionTimeline({ ...free, mode: 'parking' });
  const rain = createConditionTimeline({ ...free, mode: 'rain' });
  const pinned = createConditionTimeline({ ...free, weather: 'rain' });
  assert.equal(parking(phaseTicks * 5).phase, 'clear');
  assert.equal(rain(phaseTicks * 5).rain, 1);
  assert.equal(pinned(phaseTicks * 5).rain, 1);
  const sim = new Simulation(free, joltFactory);
  try {
    const initial = sim.snapshot;
    const timeline = createConditionTimeline(free);
    for (let tick = 1; tick <= phaseTicks + 3 && !sim.snapshot.crashed; tick++) {
      const { snapshot } = sim.step({ tick, steer: 0, throttle: 0, brake: 1, actions: [] });
      assert.deepEqual(snapshot.conditions, timeline(tick));
      assert.equal(snapshot.weather, snapshot.conditions.rain >= .36 ? 'rain' : 'dry');
    }
    assert(sim.tick >= phaseTicks);
    sim.start(free);
    assert.deepEqual(sim.snapshot, initial);
  } finally {
    sim.dispose();
  }
});
