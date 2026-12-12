import assert from 'node:assert/strict';
import test from 'node:test';
import { Simulation } from '../src/sim/session';
import type { DriveEvent } from '../src/sim/types';
import { joltFactory } from './jolt-fixture';

// Paired drives use the regular vehicle, actors and rules. Only the driver's
// decision changes. A successful run must pass the conflict and continue.
function approach(mode: 'rain' | 'intersection', yieldToTraffic: boolean) {
  const drive = new Simulation({ mode, transmission: 'automatic', seed: 16 }, joltFactory);
  const events: DriveEvent[] = [];
  let stopped = false;
  let passed = false;
  try {
    for (let tick = 1; tick <= 1800 && !drive.snapshot.crashed; tick++) {
      const { player, pedestrians, vehicles, signals } = drive.snapshot;
      let targetSpeed = yieldToTraffic ? 7.3 : 8;
      if (yieldToTraffic && mode === 'rain' && player.x < 91) {
        const walkers = pedestrians.some(w => w.state === 'crossing' || w.state === 'waitingToCross');
        if (signals.find(s => s.id === 'market-west-signal')?.phase !== 'green' || walkers) {
          targetSpeed = Math.max(0, Math.min(6, (87.8 - player.x) * .7));
        }
      }
      if (yieldToTraffic && mode === 'intersection' && player.z < 18 && player.z > 5.5) {
        const rightApproach = vehicles.filter(v => v.x > player.x && Math.abs(v.z + 1.8) < 3);
        const soonestArrival = Math.min(...rightApproach.map(v => (v.x - player.x) / Math.max(.01, v.speed)));
        if (soonestArrival < 6.4) targetSpeed = Math.max(0, Math.min(4, (player.z - 6.8) * .75));
      }
      if ((mode === 'rain' ? player.x > 80 : player.z < 11) && player.speed < .2) stopped = true;
      const braking = player.speed > targetSpeed + .08 || targetSpeed < .18;
      const result = drive.step({
        tick, steer: 0, actions: [],
        throttle: braking ? 0 : Math.min(1, Math.max(0, (targetSpeed - player.speed) * .7)),
        brake: braking ? Math.max(targetSpeed < .18 ? .85 : .1, Math.min(1, (player.speed - targetSpeed) * .5)) : 0,
      });
      events.push(...result.events);
      passed = mode === 'rain' ? result.snapshot.player.x > 98 : result.snapshot.player.z < -12;
      if (passed) break;
    }
    return { events: events.map(e => e.type), stopped, passed };
  } finally {
    drive.dispose();
  }
}

test('on a wet approach, braking at red and leaving on green clears the crossing', () => {
  assert(approach('rain', false).events.includes('redLight'));
  assert.deepEqual(approach('rain', true), { events: [], stopped: true, passed: true });
});

test('at the unsigned junction, waiting for traffic on the right opens a safe gap', () => {
  assert(approach('intersection', false).events.includes('failedYield'));
  assert.deepEqual(approach('intersection', true), { events: [], stopped: true, passed: true });
});
