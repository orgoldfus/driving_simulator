import assert from 'node:assert/strict';
import test from 'node:test';
import { Simulation } from '../src/sim/session';
import { jolt, joltFactory } from './jolt-fixture';
import { JoltLearnerVehicle } from '../src/physics/jolt-vehicle';
import type { DriveEvent, DriverInput, SessionSpec } from '../src/sim/types';

const parking: SessionSpec = { mode: 'parking', seed: 19, transmission: 'automatic' };

test('a student can reverse into the marked gap using steering, pedals and gear selection', () => {
  const drive = new Simulation(parking, joltFactory);
  const events: DriveEvent[] = [];
  let stage = 0;
  for (let tick = 1; tick <= 780; tick++) {
    const pose = drive.snapshot.player;
    if (stage === 0 && pose.z > -83.5) stage++;
    if (stage === 1 && pose.heading < -.615) stage++;
    if (stage === 2 && pose.heading > -.04) stage++;
    const result = drive.step({
      tick, steer: stage === 1 ? 1 : stage === 2 ? -1 : 0,
      throttle: 0, brake: stage === 3 ? 1 : 0, actions: tick === 1 ? ['reverse'] : [],
    });
    events.push(...result.events);
  }
  const parked = drive.snapshot.player;
  assert.equal(stage, 3);
  assert(Math.abs(parked.x + 84.1) < .45);
  assert(Math.abs(parked.z + 77.1) < 1);
  assert(Math.abs(parked.heading) < .08);
  assert(parked.speed < .04);
  assert.equal(drive.snapshot.crashed, false);
  assert(!events.some(event => event.type === 'minorContact'));
  assert.equal(events.filter(event => event.type === 'parked').length, 1);
  drive.dispose();
});

test('the same input recording gives the same trajectory and rule events at three frame rates', () => {
  const spec: SessionSpec = { mode: 'rain', transmission: 'automatic', seed: 11 };
  const recording: DriverInput[] = Array.from({ length: 630 }, (_, index) => ({
    tick: index + 1, steer: 0, throttle: Number(index < 400), brake: Number(index >= 400),
    actions: index === 10 ? ['wipers'] : [],
  }));
  function replay(hz: number) {
    const drive = new Simulation(spec, joltFactory);
    const events: unknown[] = [];
    let input = 0;
    for (let frame = 1; input < recording.length; frame++) {
      const due = Math.min(recording.length, Math.floor(frame * 60 / hz));
      while (input < due) {
        const step = drive.step(recording[input++]);
        for (const event of step.events) events.push([event.tick, event.type, event.featureId]);
      }
    }
    const snapshot = drive.snapshot;
    drive.dispose();
    return { snapshot, events };
  }
  const baseline = replay(60);
  assert(baseline.snapshot.player.x > 58);
  assert(baseline.events.length > 0);
  assert.deepEqual(replay(30), baseline);
  assert.deepEqual(replay(120), baseline);
});

test('cylinder wheel contacts hold a 5% grade under firm braking', () => {
  const vehicle = new JoltLearnerVehicle(jolt, { x: 0, z: 0, heading: 0 }, 'automatic', .05);
  for (let tick = 1; tick <= 300; tick++) {
    vehicle.step({ tick, steer: 0, throttle: 0, brake: 1, actions: [] }, 'dry', true);
  }
  assert(vehicle.wheelContacts.every(Boolean));
  assert(Math.hypot(vehicle.state.x, vehicle.state.z) < .1);
  vehicle.dispose();
});

test('wet wheel friction increases the stopping distances from 30 and 50 km/h', () => {
  for (const speedKmh of [30, 50]) {
    const distances = (['dry', 'rain'] as const).map(weather => {
      const vehicle = new JoltLearnerVehicle(jolt, { x: 0, z: 0, heading: 0, speed: speedKmh / 3.6 }, 'automatic');
      for (let tick = 1; tick <= 300; tick++) {
        vehicle.step({ tick, steer: 0, throttle: 0, brake: 1, actions: [] }, weather, true);
        if (vehicle.state.speed < .05) break;
      }
      const { speed, z } = vehicle.state;
      assert(speed < .05);
      vehicle.dispose();
      return Math.abs(z);
    });
    assert(distances[0] > (speedKmh === 30 ? 4 : 10));
    assert(distances[0] < (speedKmh === 30 ? 9 : 22));
    assert(distances[1] > distances[0] * 1.12);
  }
});

test('outer front wheel tracks fit the compact turning circle at full lock', () => {
  for (const steer of [-1, 1]) {
    const vehicle = new JoltLearnerVehicle(jolt, { x: 0, z: -50, heading: 0 }, 'automatic');
    let minX = Infinity;
    let minZ = Infinity;
    let maxX = -Infinity;
    let maxZ = -Infinity;
    for (let tick = 1; tick <= 3000; tick++) {
      const { x, z, heading } = vehicle.step({ tick, steer, throttle: 0, brake: 0, actions: [] }, 'dry', true);
      if (tick <= 300) continue;
      const outerX = x + Math.sin(heading) * 1.282 - Math.cos(heading) * .73 * steer;
      const outerZ = z - Math.cos(heading) * 1.282 - Math.sin(heading) * .73 * steer;
      minX = Math.min(minX, outerX);
      minZ = Math.min(minZ, outerZ);
      maxX = Math.max(maxX, outerX);
      maxZ = Math.max(maxZ, outerZ);
    }
    for (const diameter of [maxX - minX, maxZ - minZ]) {
      assert(Math.abs(diameter - 10.7) < 10.7 * .05, `outer center path: ${diameter} m`);
    }
    vehicle.dispose();
  }
});

test('a school hump lifts both axles in sequence and a narrow repair loads one side', () => {
  const coast = (z: number) => {
    const vehicle = new JoltLearnerVehicle(jolt, { x: -86.2, z, heading: 0, speed: 6 }, 'automatic');
    try {
      const samples = Array.from({ length: 220 }, (_, i) => vehicle.step({
        tick: i + 1, steer: 0, brake: 0, throttle: 0, actions: i ? [] : ['neutral'],
      }, 'dry', true));
      assert(vehicle.wheelContacts.every(Boolean));
      assert(Math.abs(vehicle.state.heave!) < .001);
      return samples;
    } finally {
      vehicle.dispose();
    }
  };
  const hump = coast(71);
  const repair = coast(28);
  assert(hump.some(p => p.z > 62 && p.pitch > .02));
  assert(hump.some(p => p.z < 62 && p.pitch < -.02));
  assert(hump.some(p => p.heave! > .035));
  assert(repair.every(p => p.heave! < .015));
  assert(repair.some(p => Math.abs(p.roll) > .002));
});

test('full throttle reaches city speeds without bogging down in first gear', () => {
  const vehicle = joltFactory({ x: 1.8, z: 100, heading: 0 }, 'automatic');
  try {
    for (let tick = 1; tick <= 360; tick++) {
      vehicle.step({ tick, steer: 0, throttle: 1, brake: 0, actions: [] }, 'dry', true);
      const kmh = vehicle.state.speed * 3.6;
      if (tick === 210) assert(kmh >= 30 && kmh < 40, `3.5 s: ${kmh} km/h`);
      if (tick === 360) assert(kmh >= 50 && kmh < 60, `6 s: ${kmh} km/h`);
    }
  } finally {
    vehicle.dispose();
  }
});

test('a 300 ms steering press at city speed changes heading promptly and recenters', () => {
  for (const direction of [-1, 1]) {
    const vehicle = joltFactory({ x: 1.8, z: 100, heading: 0, speed: 8 }, 'automatic');
    try {
      for (let tick = 1; tick <= 36; tick++) {
        vehicle.step({ tick, steer: tick <= 18 ? direction : 0, throttle: 0, brake: 0, actions: [] }, 'dry', true);
        const degrees = direction * vehicle.state.heading * 180 / Math.PI;
        if (tick === 18) assert(degrees > 3.5 && degrees < 5, `at release: ${degrees}°`);
        if (tick === 36) assert(degrees > 6 && degrees < 8, `after release: ${degrees}°`);
      }
      assert.equal(vehicle.state.rack, 0);
    } finally {
      vehicle.dispose();
    }
  }
});

test('short steering taps move the front wheels less at speed and release recenters them', () => {
  function tap(speed: number) {
    const vehicle = new JoltLearnerVehicle(jolt, { x: 1.8, z: 100, heading: 0, speed }, 'automatic');
    try {
      let peak = 0;
      for (let tick = 1; tick <= 20; tick++) {
        const state = vehicle.step({ tick, steer: tick <= 6 ? 1 : 0, brake: 0, throttle: 0, actions: [] }, 'dry', true);
        peak = Math.max(peak, state.rack!);
      }
      assert.equal(vehicle.state.rack, 0);
      return peak;
    } finally {
      vehicle.dispose();
    }
  }
  const slow = tap(1);
  const fast = tap(13);
  assert(fast > 0 && fast < slow / 3);
});

test('a partially wet road gives an intermediate stopping distance', () => {
  const distances = [0, .5, 1].map(wetness => {
    const vehicle = new JoltLearnerVehicle(jolt, { x: 0, z: 0, heading: 0, speed: 30 / 3.6 }, 'automatic');
    try {
      for (let tick = 1; tick <= 300 && vehicle.state.speed > .05; tick++) {
        vehicle.step({ tick, throttle: 0, brake: 1, steer: 0, actions: [] }, 'dry', true, wetness);
      }
      return -vehicle.state.z;
    } finally {
      vehicle.dispose();
    }
  });
  assert(distances[0] < distances[1] && distances[1] < distances[2]);
});

test('the recessed bay opening is flush with the road while the adjacent curb lifts the car', () => {
  // Isolate the wheel solver from the parked vehicle occupying the bay.
  function cross(z: number) {
    const vehicle = new JoltLearnerVehicle(jolt, { x: 1.1, z, heading: Math.PI / 2, speed: 3.2 }, 'automatic');
    try {
      let rise = 0;
      for (let tick = 1; tick <= 74; tick++) {
        const state = vehicle.step({ tick, throttle: .15, brake: 0, steer: 0, actions: [] }, 'dry', true);
        rise = Math.max(rise, state.heave!);
      }
      return { rise, x: vehicle.state.x };
    } finally {
      vehicle.dispose();
    }
  }
  const bay = cross(59.5);
  assert(bay.x > 4 && bay.rise < .001);
  assert(cross(46).rise > .06);
});

test('sustained city-speed turns load the suspension without lifting wheels on flat pavement', () => {
  for (const kmh of [30, 40, 50, 60]) for (const steer of [-1, 1]) {
    const vehicle = new JoltLearnerVehicle(jolt, { x: 307, z: 20, heading: 0, speed: kmh / 3.6 }, 'automatic');
    try {
      let peak = 0;
      for (let tick = 1; tick <= 150; tick++) {
        const state = vehicle.step({ tick, steer, throttle: .25, brake: 0, actions: [] }, 'dry', true);
        peak = Math.max(peak, Math.abs(state.roll));
        assert(vehicle.wheelContacts.every(Boolean), `wheel lift at ${kmh} km/h on tick ${tick}`);
      }
      assert(peak > .015 && peak < .105);
      assert(steer * vehicle.state.heading > 1);
    } finally {
      vehicle.dispose();
    }
  }
});
