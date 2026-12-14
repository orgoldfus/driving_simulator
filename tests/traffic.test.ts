import assert from 'node:assert/strict';
import test from 'node:test';
import { NEIGHBORHOOD } from '../src/content/neighborhood';
import { circleContact, dot, forward, minus, offset, rectangleContact } from '../src/sim/geometry';
import { TrafficSystem } from '../src/sim/traffic';
import type { PedestrianSnapshot, PlayerSnapshot, Weather } from '../src/sim/types';
import { VEHICLE_LENGTH, VEHICLE_WIDTH } from '../src/sim/vehicle';

const distantLearner: PlayerSnapshot = {
  id: 'learner', x: 300, z: 300, heading: 0, color: '#999999',
  speed: 0, signedSpeed: 0, brake: 1, throttle: 0, steer: 0,
  gear: 1, rpm: 900, pitch: 0, roll: 0, wiper: false,
};
const crossingTraffic = [
  { crossing: 'old-town-crossing', car: 'old-town-van' },
  { crossing: 'community-crossing', car: 'community-crossover' },
  { crossing: 'promenade-crossing', car: 'promenade-ev' },
];

test('neighborhood traffic brakes before pedestrians reach the curb and resumes after they cross', () => {
  const traffic = new TrafficSystem({ mode: 'free', transmission: 'automatic', seed: 1001 });
  const yielded = new Set<string>();
  const cleared = new Set<string>();
  for (let tick = 1; tick <= 60 * 16; tick++) {
    traffic.step(tick, distantLearner, 'rain');
    for (const { crossing, car } of crossingTraffic) {
      const pedestrian = traffic.pedestrians.find(actor => actor.id.startsWith(crossing))!;
      const driver = traffic.vehicles.find(actor => actor.id === car)!;
      if (pedestrian.state === 'approachingCurb' && driver.brake) yielded.add(car);
      if (yielded.has(car) && pedestrian.state === 'walkingAlong' && driver.speed > 2) cleared.add(car);
      assert(!circleContact({ ...driver, width: VEHICLE_WIDTH, length: VEHICLE_LENGTH }, pedestrian, .26));
    }
  }
  assert.equal(yielded.size, crossingTraffic.length);
  assert.equal(cleared.size, crossingTraffic.length);
});

test('a car recovering from a blocked turn waits for a pedestrian behind it', () => {
  class TrafficWithPedestrian extends TrafficSystem {
    pedestrian?: PedestrianSnapshot;

    override get pedestrians() {
      const pedestrians = super.pedestrians;
      return this.pedestrian ? [...pedestrians, this.pedestrian] : pedestrians;
    }
  }
  const spec = { mode: 'free', transmission: 'automatic', seed: 4 } as const;
  const unimpeded = new TrafficSystem(spec);
  const yielding = new TrafficWithPedestrian(spec);
  const findVan = (traffic: TrafficSystem) => traffic.vehicles.find(car => car.id === 'gardens-delivery-van')!;
  let checked = false;
  for (let tick = 1; tick < 60 * 45; tick++) {
    const before = findVan(unimpeded);
    unimpeded.step(tick, distantLearner, 'rain');
    const after = findVan(unimpeded);
    if (dot(minus(after, before), forward(before.heading)) >= 0) {
      yielding.step(tick, distantLearner, 'rain');
      continue;
    }

    const pedestrian = {
      ...offset(before, before.heading, -(VEHICLE_LENGTH / 2 + .267)),
      id: 'behind-van', heading: 0, speed: 0, state: 'clear', color: '#766453',
    } as const;
    const footprint = { width: VEHICLE_WIDTH, length: VEHICLE_LENGTH };
    assert(!circleContact({ ...before, ...footprint }, pedestrian, .26));
    assert(circleContact({ ...after, ...footprint }, pedestrian, .26));
    yielding.pedestrian = pedestrian;
    yielding.step(tick, distantLearner, 'rain');
    const stopped = findVan(yielding);
    assert.deepEqual([stopped.x, stopped.z], [before.x, before.z]);
    yielding.pedestrian = undefined;
    yielding.step(tick + 1, distantLearner, 'rain');
    assert(dot(minus(findVan(yielding), stopped), forward(stopped.heading)) < 0);
    checked = true;
    break;
  }
  assert(checked, 'the seeded traffic should back out of the conflict');
});

test('traffic clears roundabout merges and opposing turns in a sustained free drive', () => {
  const scenarios = [
    { seed: 537, weather: 'dry' },
    { seed: 1001, weather: 'rain' },
    { seed: 1001, weather: 'dry' },
  ] as const;
  for (const { seed, weather } of scenarios) checkTraffic(seed, weather);
});

function checkTraffic(seed: number, weather: Weather) {
  const traffic = new TrafficSystem({ mode: 'free', transmission: 'automatic', seed });
  const stopped = new Map<string, number>();
  for (let tick = 1; tick <= 60 * 160; tick++) {
    traffic.step(tick, distantLearner, weather);
    const cars = traffic.vehicles.map(car => ({ ...car, width: VEHICLE_WIDTH, length: VEHICLE_LENGTH }));
    const pedestrians = traffic.pedestrians;
    for (const [index, car] of cars.entries()) {
      const stoppedTicks = car.speed < .1 ? (stopped.get(car.id) ?? 0) + 1 : 0;
      stopped.set(car.id, stoppedTicks);
      assert(stoppedTicks < 60 * 40, `${car.id} failed to clear a queue`);
      for (const other of cars.slice(index + 1)) {
        assert(!rectangleContact(car, other), `Contact between ${car.id} and ${other.id} at tick ${tick}`);
      }
      for (const pedestrian of pedestrians) {
        assert(!circleContact(car, pedestrian, .26), `Contact between ${car.id} and ${pedestrian.id} at tick ${tick}`);
      }
    }
  }
}

test('southbound school traffic slows for the hump then accelerates after clearing it', () => {
  const traffic = new TrafficSystem({ mode: 'free', transmission: 'automatic', seed: 19 });
  const approach: number[] = [];
  const crossing: number[] = [];
  const departure: number[] = [];
  for (let tick = 1; tick <= 60 * 20; tick++) {
    traffic.step(tick, distantLearner, 'dry');
    const car = traffic.vehicles.find(actor => actor.id === 'school-priority-a')!;
    if (car.z > 30 && car.z < 38) approach.push(car.speed);
    if (Math.abs(car.z - 62) < 1.85) crossing.push(car.speed);
    if (car.z > 78 && car.z < 90) departure.push(car.speed);
  }
  assert(approach.length && crossing.length && departure.length);
  assert(Math.max(...crossing) < 5);
  assert(Math.min(...approach, ...departure) > 7);
});

test('free-drive cars leave the roundabout and form a queue at the market red light', () => {
  const traffic = new TrafficSystem({ mode: 'free', transmission: 'automatic', seed: 19 });
  const exited = new Set<string>();
  let queued = false;
  for (let tick = 1; tick <= 60 * 15; tick++) {
    traffic.step(tick, distantLearner, 'dry');
    const cars = traffic.vehicles;
    for (const car of cars) {
      if (car.id.startsWith('circulator-') && Math.hypot(car.x, car.z) > 22) exited.add(car.id);
    }
    const lead = cars.find(car => car.id === 'market-north-a')!;
    const following = cars.find(car => car.id === 'market-commuter')!;
    if (lead.speed < .15 && following.speed < .15 && lead.z < -8.8 && following.z < lead.z - VEHICLE_LENGTH) queued = true;
  }
  assert.equal(exited.size, 2);
  assert(queued);
});

test('traffic makes space for a signalled pull-out and reacts to an unsignalled cut-in', () => {
  function followingSpeed(heading: number, signal?: 'left' | 'right') {
    const traffic = new TrafficSystem({ mode: 'roundabout', transmission: 'automatic', seed: 13 });
    const player = { ...distantLearner, x: 4.6, z: 48, heading, speed: 3, signedSpeed: 3, throttle: .3, brake: 0 };
    for (let tick = 1; tick <= 30; tick++) {
      traffic.step(tick, player, 'dry', signal);
      Object.assign(player, offset(player, heading, player.speed / 60));
    }
    return traffic.vehicles.find(car => car.id === 'following-saloon')!.speed;
  }
  const passing = followingSpeed(0);
  assert.equal(followingSpeed(0, 'right'), passing);
  assert(followingSpeed(0, 'left') < passing - 1);
  assert(followingSpeed(-.32) < passing - 1);
});

test('walkers wait for a reversing learner and take a sustained gap after the learner stops', () => {
  const traffic = new TrafficSystem({ mode: 'free', transmission: 'automatic', seed: 13 });
  const player = { ...distantLearner, x: 1.8, z: 141, speed: 2, signedSpeed: -2, brake: 0 };
  const walker = () => traffic.pedestrians.find(person => person.id.startsWith('park-crossing'))!;
  let tick = 0;
  while (walker().state === 'approachingCurb' && tick < 900) traffic.step(++tick, player, 'dry');
  for (let i = 0; i < 45; i++) {
    player.z += 2 / 60;
    traffic.step(++tick, player, 'dry');
  }
  assert.equal(walker().state, 'waitingToCross');
  Object.assign(player, { speed: 0, signedSpeed: 0, brake: 1 });
  for (let i = 0; i < 15; i++) traffic.step(++tick, player, 'dry');
  assert.equal(walker().state, 'waitingToCross');
  for (let i = 0; i < 10; i++) traffic.step(++tick, player, 'dry');
  assert.equal(walker().state, 'crossing');
  assert.equal(walker().blockedByPlayer, false);
  // Move the learner into the walker's path, then clear it.
  player.z = 148;
  for (let i = 0; i < 400 && !walker().blockedByPlayer; i++) traffic.step(++tick, player, 'dry');
  assert.equal(walker().blockedByPlayer, true);
  assert.equal(walker().speed, 0);
  player.z = 141;
  traffic.step(++tick, player, 'dry');
  assert.equal(walker().blockedByPlayer, false);
  assert(walker().speed > 0);
});

test('every marked crossing sees a pedestrian in regular traffic', () => {
  const traffic = new TrafficSystem({ mode: 'free', transmission: 'automatic', seed: 19 });
  const remaining = new Set(NEIGHBORHOOD.crossings.map(c => c.id));
  for (let tick = 1; tick <= 60 * 30 && remaining.size; tick++) {
    traffic.step(tick, distantLearner, 'dry');
    for (const person of traffic.pedestrians) {
      if (person.state !== 'crossing') continue;
      for (const crossing of NEIGHBORHOOD.crossings) {
        if (Math.hypot(person.x - crossing.x, person.z - crossing.z) < .5) remaining.delete(crossing.id);
      }
    }
  }
  assert.deepEqual([...remaining], []);
});

test('drivers signal in advance and steer toward their indicated turn', () => {
  const traffic = new TrafficSystem({ mode: 'free', transmission: 'automatic', seed: 7 });
  const approaches = new Map<string, string>();
  const seen = new Set<string>();
  for (let tick = 1; tick < 900 && seen.size < 2; tick++) {
    traffic.step(tick, distantLearner, 'dry');
    for (const car of traffic.vehicles) {
      if (!car.indicator) {
        approaches.delete(car.id);
        continue;
      }
      const angle = car.wheelAngle ?? 0;
      if (Math.abs(angle) < .01) approaches.set(car.id, car.indicator);
      if (Math.abs(angle) > .18 && approaches.get(car.id) === car.indicator) {
        assert.equal(angle > 0 ? 'right' : 'left', car.indicator);
        seen.add(car.indicator);
      }
    }
  }
  assert.deepEqual(seen, new Set(['left','right']));
});

test('Market holds all approaches red until the last car turning from the west clears', () => {
  const traffic = new TrafficSystem({ mode: 'free', drill: 'traffic', transmission: 'automatic', seed: 31 });
  let held = false;
  let released = false;
  for (let tick = 1; tick <= 12 * 60; tick++) {
    traffic.step(tick, distantLearner, 'dry');
    if (tick < 7 * 60) continue; // Scheduled start of north/south green.
    const turning = traffic.vehicles.find(car => car.id === 'market-cross-1')!;
    const queue = traffic.vehicles.find(car => car.id === 'market-queue')!;
    if (turning.z + VEHICLE_LENGTH / 2 > -4) {
      assert(traffic.signals.every(s => s.phase === 'red'));
      assert(queue.z < -8.8);
      held = true;
    } else if (traffic.signals.find(s => s.id === 'market-north-signal')!.phase === 'green') {
      released ||= queue.speed > 1;
    }
  }
  assert(held && released);
});

test('a car queued at the Market west line does not launch on amber', () => {
  const traffic = new TrafficSystem({ mode: 'free', drill: 'traffic', transmission: 'automatic', seed: 22 });
  for (let tick = 1; tick <= 19 * 60; tick++) {
    traffic.step(tick, distantLearner, 'dry');
    if (tick < 11 * 60) continue;
    const car = traffic.vehicles.find(car => car.id === 'market-cross-1')!;
    assert(car.x + VEHICLE_LENGTH / 2 <= 91);
    assert(car.speed < .1);
  }
});

test('drivers brake for a rear bumper blocking the junction, queue, and restart when clear', () => {
  const footprint = { width: VEHICLE_WIDTH, length: VEHICLE_LENGTH };
  for (const weather of ['dry', 'rain'] as const) {
    const traffic = new TrafficSystem({ mode: 'intersection', transmission: 'automatic', seed: 1 });
    // The learner's centre and nose have passed the westbound lane.
    const player = { ...distantLearner, x: -86.2, z: -4.35 };
    let previous = traffic.vehicles[0];
    for (let tick = 1; tick <= 840; tick++) {
      traffic.step(tick, player, weather);
      const [lead, follower] = traffic.vehicles;
      assert(previous.speed - lead.speed <= 7 / 60 + 1e-6, 'stopped by the contact guard');
      assert(lead.x - VEHICLE_LENGTH / 2 > player.x + VEHICLE_WIDTH / 2 + 1);
      assert(!rectangleContact({ ...lead, ...footprint }, { ...follower, ...footprint }));
      previous = lead;
    }
    assert(traffic.vehicles.every(car => car.speed < .1 && car.brake));
    assert(previous.x < -80);
    for (let tick = 841; tick <= 1140; tick++) traffic.step(tick, distantLearner, weather);
    assert(traffic.vehicles[0].z > 1);
    assert(traffic.vehicles[1].speed > 1);
  }
});

test('cross traffic anticipates a moving learner from either gear before lane entry', () => {
  for (const signedSpeed of [5, -5]) {
    const traffic = new TrafficSystem({ mode: 'intersection', transmission: 'automatic', seed: 1 });
    const player = { ...distantLearner, x: -76, heading: signedSpeed > 0 ? 0 : Math.PI,
      signedSpeed, speed: 5, brake: 0 };
    for (let tick = 1; tick <= 480; tick++) {
      player.z = 21 - tick * 5 / 60;
      traffic.step(tick, player, 'dry');
      const lead = traffic.vehicles[0];
      if (tick === 180) assert(lead.brake && lead.speed < 8.5);
      if (Math.abs(player.z + 1.8) < 3) assert(lead.x > player.x + 4);
    }
    assert(traffic.vehicles[0].x < player.x);
  }
});

test('a sidewalk pedestrian pauses for the learner and resumes without jumping ahead', () => {
  const traffic = new TrafficSystem({ mode: 'intersection', transmission: 'automatic', seed: 1 });
  const walker = () => traffic.pedestrians.find(person => person.id.startsWith('sidewalk-'))!;
  const start = walker();
  const player = { ...distantLearner, ...offset(start, start.heading, 5) };
  for (let tick = 1; tick <= 300; tick++) traffic.step(tick, player, 'dry');
  const paused = walker();
  assert.equal(paused.speed, 0);
  assert(paused.z > start.z && player.z - paused.z > VEHICLE_LENGTH / 2 + .8);
  traffic.step(301, distantLearner, 'dry');
  assert(walker().speed > 0 && walker().z > paused.z && walker().z - paused.z < .03);
});

test('a committed pedestrian pauses before walking into the path of an approaching car', () => {
  const traffic = new TrafficSystem({ mode: 'roundabout', transmission: 'automatic', seed: 13 });
  const walker = () => traffic.pedestrians[0];
  let tick = 0;
  while (walker().state !== 'crossing' && tick < 900) traffic.step(++tick, distantLearner, 'dry');
  const start = walker();
  assert.equal(start.state, 'crossing');
  const player = { ...distantLearner, x: start.x - 2, z: start.z + 7, speed: 7, signedSpeed: 7, brake: 0 };
  traffic.step(++tick, player, 'dry');
  assert.equal(walker().speed, 0);
  assert.equal(walker().blockedByPlayer, false);
  assert.equal(walker().x, start.x);
  traffic.step(++tick, distantLearner, 'dry');
  assert(walker().x < start.x);
});
