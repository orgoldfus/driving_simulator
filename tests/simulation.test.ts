import assert from 'node:assert/strict';
import test from 'node:test';
import { BUILDINGS } from '../src/content/buildings';
import { DISTRICT_STARTS, FREE_SPAWNS, NEIGHBORHOOD, SCENARIO_SPAWNS, ringPoint } from '../src/content/neighborhood';
import { overlapsPavement } from '../src/content/pavement';
import { STREET_FIXTURES } from '../src/content/street-fixtures';
import { STOREFRONT_BODIES } from '../src/content/storefronts';
import { circleContact, distance, dot, forward, minus, rectangleContact, right } from '../src/sim/geometry';
import { isPaved, matchRoad, Navigator } from '../src/sim/roads';
import { RuleBook } from '../src/sim/rules';
import { Simulation } from '../src/sim/session';
import { TrafficSystem } from '../src/sim/traffic';
import { signalsAt } from '../src/sim/signals';
import { VEHICLE_LENGTH, VEHICLE_WIDTH } from '../src/sim/vehicle';
import type { DriveEvent, DriverAction, DriveEventType, PlayerSnapshot } from '../src/sim/types';
import { JoltLearnerVehicle } from '../src/physics/jolt-vehicle';
import { jolt, joltFactory } from './jolt-fixture';

test('automatic creeps in both directions and blocks reverse while rolling forward', () => {
  const vehicle = new JoltLearnerVehicle(jolt, { x: 0, z: 0, heading: 0 }, 'automatic');
  for (let tick = 1; tick <= 240; tick++) vehicle.step({ tick, steer: 0, throttle: 0, brake: 0, actions: [] }, 'dry', true);
  assert(vehicle.state.z < -0.6);
  vehicle.step({ tick: 241, steer: 0, throttle: 1, brake: 0, actions: ['reverse'] }, 'dry', true);
  assert(vehicle.state.gear > 0);
  for (let tick = 242; tick <= 290; tick++) vehicle.step({ tick, steer: 0, throttle: 0, brake: 1, actions: [] }, 'dry', true);
  const stop = vehicle.state.z;
  for (let tick = 291; tick <= 520; tick++) vehicle.step({ tick, steer: 0, throttle: 0, brake: 0, actions: tick === 291 ? ['reverse'] : [] }, 'dry', true);
  assert.equal(vehicle.state.gear, -1);
  assert(vehicle.state.z > stop + 0.6);
  vehicle.dispose();
});

test('manual gears change RPM and only select reverse near a stop', () => {
  const vehicle = new JoltLearnerVehicle(jolt, { x: 0, z: 0, heading: 0, speed: 8 }, 'manual');
  const command = (action: DriverAction, start: number) => {
    for (let tick = start; tick < start + 55; tick++) {
      vehicle.step({ tick, steer: 0, throttle: 0.19, brake: 0, actions: tick === start ? [action] : [] }, 'dry', true);
    }
  };
  command('gear2', 1);
  assert.equal(vehicle.state.gear, 2);
  const rpm = vehicle.state.rpm;
  command('gear3', 56);
  assert.equal(vehicle.state.gear, 3);
  assert(vehicle.state.rpm < rpm);
  command('reverse', 111);
  assert.equal(vehicle.state.gear, 3);
  vehicle.dispose();
});

test('a rainy approach emits red for the governing direction and latches continuous overspeed', () => {
  const sim = new Simulation({ mode: 'rain', seed: 1, transmission: 'automatic' }, joltFactory);
  const events = [];
  for (let tick = 1; tick <= 355; tick++) {
    const result = sim.step({ tick, steer: 0, throttle: 1, brake: 0, actions: [] });
    events.push(...result.events);
  }
  assert.equal(sim.snapshot.weather, 'rain');
  const red = events.filter(event => event.type === 'redLight');
  assert.deepEqual(red.map(event => event.featureId), ['market-west-signal']);
  assert.equal(events.some(event => event.type === 'speeding'), true);
  sim.dispose();
});

test('a learner who waits gives the pedestrian time, and driving through denies passage', () => {
  function drive(wait: boolean) {
    const sim = new Simulation({ mode: 'roundabout', seed: 1, transmission: 'automatic' }, joltFactory);
    const events = [];
    const pedestrianStates = new Set<string>();
    for (let tick = 1; tick <= 720 && !sim.snapshot.crashed; tick++) {
      const hold = wait && tick < 530;
      const result = sim.step({ tick, steer: 0, throttle: hold ? 0 : 1, brake: hold ? 1 : 0, actions: [] });
      for (const pedestrian of result.snapshot.pedestrians) pedestrianStates.add(pedestrian.state);
      events.push(...result.events);
    }
    sim.dispose();
    return { events, pedestrianStates };
  }
  const waiting = drive(true);
  assert(waiting.pedestrianStates.has('crossing'));
  assert(waiting.pedestrianStates.has('clear'));
  assert.equal(waiting.events.some(event => event.type === 'failedYield' && event.featureId === 'olive-south-crossing'), false);
  assert.equal(drive(false).events.some(event => event.type === 'failedYield' && event.featureId === 'olive-south-crossing'), true);
});

test('stop compliance is observed near the line and a queue stop farther back does not count', () => {
  const sim = new Simulation({ mode: 'free', seed: 1, transmission: 'automatic' }, joltFactory);
  const base = sim.snapshot;
  sim.dispose();
  const stop = NEIGHBORHOOD.controls.find(control => control.kind === 'stop')!;
  const at = (z: number, speed: number): PlayerSnapshot => ({
    ...base.player, x: stop.line.x, z, heading: stop.heading, speed, signedSpeed: speed,
  });
  for (const stoppedNearLine of [false, true]) {
    const rules = new RuleBook();
    const events: DriveEventType[] = [];
    const emit = (type: DriveEventType) => events.push(type);
    const current = at(stoppedNearLine ? stop.line.z + 2.65 : stop.line.z + 9, 0);
    rules.check({ ...base, player: current }, current, [], 30, 'free', emit);
    rules.check({ ...base, player: at(stop.line.z + 2.25, 3) }, at(stop.line.z + 1.94, 3), [], 30, 'free', emit);
    assert.equal(events.includes('missedStop'), !stoppedNearLine);
  }
});

test('separate signal approaches cannot have conflicting green or red-amber phases', () => {
  for (let tick = 0; tick < 38 * 60; tick++) {
    const signals = signalsAt(tick, 'rain', 123);
    const [west, north] = signals;
    const transitioning = (phase: string) => ['redAmber', 'green', 'amber'].includes(phase);
    assert(!(transitioning(west.phase) && transitioning(north.phase)));
  }
});

test('each signalized approach has a near-right and a far-left signal facing the driver', () => {
  const junction = NEIGHBORHOOD.junctions.find(junction => junction.kind === 'signal')!;
  const posts = STREET_FIXTURES.filter(fixture => fixture.kind === 'signal');
  for (const control of NEIGHBORHOOD.controls.filter(control => control.kind === 'signal')) {
    const heads = posts.filter(post => post.controlId === control.id);
    assert.equal(heads.length, 2, control.id);
    assert.equal(heads.filter(post => post.far).length, 1, control.id);
    for (const post of heads) {
      const position = minus(post, junction);
      assert.equal(post.heading, control.heading, post.id);
      assert.equal(dot(position, forward(control.heading)) > 0, post.far, post.id);
      assert.equal(dot(position, right(control.heading)) < 0, post.far, post.id);
      assert(dot(minus(post, control.line), forward(control.heading)) > 0, post.id);
    }
  }
});

test('roadside tree trunks and poles clear the full pavement footprint', () => {
  for (const fixture of STREET_FIXTURES) {
    if (fixture.shape === 'circle') {
      assert.equal(overlapsPavement(fixture, fixture.width / 2), false, fixture.id);
    }
  }
});

test('pavement clearance includes extended road ends and the roundabout lane', () => {
  assert(overlapsPavement({ x: -92.5, z: -116.5 }, .1), 'extended road end');
  const corner = { x: -93.12, z: -117.12 };
  assert(!overlapsPavement(corner, .15), 'outside the rectangular road corner');
  assert(overlapsPavement(corner, .18), 'footprint reaches the road corner');
  assert(overlapsPavement({ x: 4.06, z: 15.6 }, .1), 'footprint reaches the roundabout approach');
  assert(overlapsPavement({ x: 11.04, z: 11.04 }, .1), 'footprint reaches the roundabout lane');
  assert(!overlapsPavement({ x: 1.4, z: 0 }, .19), 'tree on the central island');
});

test('a missed roundabout exit updates the route on the actual outbound road', () => {
  const nav = new Navigator();
  nav.select('market');
  const direction = (x: number, z: number, heading: number, tick: number) => {
    const player = { id: 'player', x, z, heading };
    return nav.update(player, matchRoad(player), tick).guidance;
  };
  assert.equal(direction(1.8, 28, 0, 0)?.maneuver, 'roundabout');
  assert.equal(direction(7, 10.4, 1.3, 30)?.maneuver, 'roundaboutExit');
  const missed = direction(1.8, -29, 0, 120);
  assert(missed?.rerouted);
  assert.notEqual(missed?.maneuver, 'roundaboutExit');
});

test('a serious island impact ends once and by retry restores the original snapshot', () => {
  const spec = { mode: 'roundabout', seed: 1, transmission: 'automatic' } as const;
  const sim = new Simulation(spec, joltFactory);
  const original = sim.snapshot;
  let crashes = 0;
  for (let tick = 1; tick <= 540; tick++) {
    const result = sim.step({ tick, steer: 0, throttle: 1, brake: 0, actions: [] });
    crashes += result.events.filter(event => event.type === 'crash').length;
  }
  assert.equal(crashes, 1);
  assert(sim.snapshot.crashed);
  sim.start(spec);
  assert.deepEqual(sim.snapshot, original);
  sim.dispose();
});

test('low-speed contact blocks at street fixtures, storefronts, buildings, and parked cars', () => {
  const tree = STREET_FIXTURES.find(fixture => fixture.id === 'tree-lookout-east-38-1')!;
  const planter = STREET_FIXTURES.find(fixture => fixture.id === 'planter-6')!;
  const building = BUILDINGS.find(site => site.id === 'featured-building-11')!;
  const shopfront = STOREFRONT_BODIES.find(site => site.id === 'featured-building-6-shopfront')!;
  const table = STOREFRONT_BODIES.find(site => site.id === 'featured-building-1-table--1')!;
  const chair = STOREFRONT_BODIES.find(site => site.id === 'featured-building-1-chair--1')!;
  const produce = STOREFRONT_BODIES.find(site => site.id === 'featured-building-9-produce-2')!;
  const parked = { ...NEIGHBORHOOD.parked.find(vehicle => vehicle.id === 'parking-rear')!, width: VEHICLE_WIDTH, length: VEHICLE_LENGTH };
  const approaches = [
    { object: tree, x: tree.x, z: -3.45, heading: 0, speed: 1 },
    { object: planter, x: planter.x, z: 3, heading: Math.PI, speed: 2 },
    { object: building, x: building.x, z: -23, heading: Math.PI, speed: 1 },
    { object: shopfront, x: 67, z: -5.2, heading: 0, speed: 1 },
    { object: table, x: 8.15, z: table.z, heading: table.heading, speed: 1 },
    { object: chair, x: chair.x - 2.95, z: chair.z - .73, heading: chair.heading, speed: 1 },
    { object: produce, x: produce.x - 2.95, z: produce.z + .73, heading: produce.heading, speed: 1 },
    { object: parked, x: parked.x, z: -77, heading: Math.PI, speed: 1 },
  ];
  const spec = { mode: 'free', seed: 1, weather: 'dry', transmission: 'automatic' } as const;
  for (const { object, ...spawn } of approaches) {
    const sim = new Simulation(spec, (_spawn, transmission) => joltFactory(spawn, transmission));
    const contactEvents: DriveEvent[] = [];
    for (let tick = 1; tick <= 220; tick++) {
      const result = sim.step({ tick, steer: 0, throttle: .25, brake: 0, actions: [] });
      contactEvents.push(...result.events.filter(event => event.featureId === object.id));
      const chassis = { ...result.snapshot.player, width: VEHICLE_WIDTH, length: VEHICLE_LENGTH };
      assert.equal('shape' in object && object.shape === 'circle'
        ? circleContact(chassis, object, object.width / 2)
        : rectangleContact(chassis, object), null, object.id);
    }
    assert.deepEqual(contactEvents.map(event => event.type), ['minorContact'], object.id);
    assert(!sim.snapshot.crashed, object.id);
    assert(sim.snapshot.player.speed < .3, object.id);
    if (object === tree) {
      const stopped = distance(sim.snapshot.player, tree);
      for (let tick = 221; tick <= 380; tick++) {
        sim.step({ tick, steer: 0, throttle: .25, brake: 0, actions: tick === 221 ? ['reverse'] : [] });
      }
      assert(distance(sim.snapshot.player, tree) > stopped + 1, tree.id);
    }
    sim.dispose();
  }
});

test('a high-speed tree impact crashes once and retry clears the crash', () => {
  const tree = STREET_FIXTURES.find(fixture => fixture.id === 'tree-lookout-east-38-1')!;
  const spec = { mode: 'free', seed: 1, weather: 'dry', transmission: 'automatic' } as const;
  const sim = new Simulation(spec, (_spawn, transmission) =>
    joltFactory({ x: tree.x, z: -1, heading: 0, speed: 13 }, transmission));
  const original = sim.snapshot;
  const crashes: DriveEvent[] = [];
  for (let tick = 1; tick <= 100; tick++) {
    const result = sim.step({ tick, steer: 0, throttle: .25, brake: 0, actions: [] });
    crashes.push(...result.events.filter(event => event.type === 'crash'));
  }
  assert.deepEqual(crashes.map(event => event.featureId), [tree.id]);
  assert(sim.snapshot.crashed);
  assert.equal(sim.snapshot.player.speed, 0);
  assert.equal(sim.tick, crashes[0].tick);
  sim.start(spec);
  assert.deepEqual(sim.snapshot, original);
  sim.dispose();
});


test('the lawful lane at the roundabout exit stays on asphalt across surface overlap', () => {
  assert(isPaved({ x: 15.35, z: 3.24 }));
  assert(isPaved({ x: 13.4, z: 3.73 }));
  assert(!isPaved({ x: 17.8, z: 5.3 }));
});

test('roundabout yield evidence excludes braking already required by a queue', () => {
  const spec = { mode: 'roundabout', seed: 1, transmission: 'automatic' } as const;
  const sim = new Simulation(spec, joltFactory);
  const traffic = new TrafficSystem(spec);
  for (let tick = 1; tick <= 41; tick++) traffic.step(tick, sim.snapshot.player, 'dry');

  const priority = traffic.vehicles[0];
  const angle = Math.atan2(priority.z, priority.x) - 0.36;
  const queue = { ...ringPoint(angle), heading: angle, id: 'queue', color: '#fff', brake: 1, speed: 0 };
  const learner = { ...sim.snapshot.player, x: 1.8, z: 11.5, heading: 0, speed: 3.6, signedSpeed: 3.6 };

  const outcomes = [traffic.vehicles, [...traffic.vehicles, queue]].map((vehicles) => {
    const events: DriveEventType[] = [];
    const rules = new RuleBook();
    rules.check({ ...sim.snapshot, tick: 40, vehicles }, learner, [], 40, spec.mode, type => events.push(type),
      (driver, actorId) => traffic.interference(driver, actorId, 41, 'dry', vehicles));
    return events;
  });
  assert.deepEqual(outcomes, [['failedYield'], []]);
  sim.dispose();
});


test('the fixed map has connected roads and clear, paved spawns, parking and destinations', () => {
  const { roads, crossings, controls, destinations, obstacles, parked } = NEIGHBORHOOD;
  const points = roads.map(road => road.points);
  const connected = new Set<number>([0]);
  for (let pass = 0; pass < roads.length; pass++) {
    for (let i = 0; i < roads.length; i++) {
      if (connected.has(i)) continue;
      if ([...connected].some(known => points[i].some(endpoint =>
        points[known].some(other => distance(endpoint, other) < 3)))) connected.add(i);
    }
  }
  assert.equal(connected.size, roads.length);

  const identifiers = [roads, crossings, controls, destinations, obstacles, parked].flatMap(group => group.map(item => item.id));
  assert(!identifiers.some(id => id.length === 0));
  assert.equal(new Set(identifiers).size, identifiers.length);
  for (const crossing of crossings) assert(isPaved(crossing));
  for (const control of controls) assert(isPaved(control.line));
  for (const goal of destinations) {
    assert(isPaved(goal));
    const heading = goal.road === 'market-south' ? Math.PI : goal.road === 'cedar-north-east' ? Math.PI / 2 : 0;
    assert.equal(matchRoad({ ...goal, heading }).road.id, goal.road);
  }
  const span = { width: VEHICLE_WIDTH, length: VEHICLE_LENGTH };
  const trafficBodies = parked.map(car => ({ ...car, ...span }));
  for (const car of trafficBodies) assert(isPaved(car));
  const staticBodies = [...BUILDINGS, ...obstacles.filter(obstacle => obstacle.kind === 'barrier')];
  const island = obstacles.find(obstacle => obstacle.kind === 'island')!;
  const bay = { x: -84.1, z: -77, heading: 0 };
  for (const spawn of [...FREE_SPAWNS, ...Object.values(DISTRICT_STARTS), ...Object.values(SCENARIO_SPAWNS), bay]) {
    assert(isPaved(spawn));
    const body = { id: 'spawn', ...spawn, ...span };
    assert(!circleContact(body, island, island.width / 2));
    for (const obstacle of [...staticBodies, ...trafficBodies]) {
      assert(!rectangleContact(body, obstacle), `blocked spawn at ${spawn.x}, ${spawn.z} / ${obstacle.id}`);
    }
    for (const fixture of STREET_FIXTURES) {
      const contact = fixture.shape === 'circle'
        ? circleContact(body, fixture, fixture.width / 2)
        : rectangleContact(body, fixture);
      assert(!contact, `blocked spawn at ${spawn.x}, ${spawn.z} / ${fixture.id}`);
    }
  }
});

test('regular pedestrians walk away and return to cross again with continuous actor identities', () => {
  const spec = { mode: 'free', seed: 1, transmission: 'automatic' } as const;
  const sim = new Simulation(spec, joltFactory);
  const traffic = new TrafficSystem(spec);
  const player = { ...sim.snapshot.player, x: 160, z: 155 };
  const id = traffic.pedestrians[0].id;
  let last = traffic.pedestrians[0];
  let startedCrossing = 0;
  let walkedAway = false;
  for (let tick = 1; tick <= 5400 && startedCrossing < 2; tick++) {
    traffic.step(tick, player, 'dry');
    const walker = traffic.pedestrians.find(actor => actor.id === id)!;
    assert(distance(last, walker) < 0.03);
    if (walker.state === 'crossing' && last.state !== 'crossing') startedCrossing++;
    if (startedCrossing === 1 && walker.state === 'walkingAlong') walkedAway = true;
    last = walker;
  }
  assert.equal(startedCrossing, 2);
  assert(walkedAway);
  sim.dispose();
});

test('a left turn yields to opposing traffic and clears after waiting for the gap', () => {
  const spec = { mode: 'intersection', seed: 1, transmission: 'automatic' } as const;
  function turn(waitTicks: number) {
    // Approach the unsigned junction from the west, opposite the normal NPC route.
    const sim = new Simulation(spec, (_spawn, transmission) =>
      joltFactory({ x: -96, z: 1.8, heading: Math.PI / 2 }, transmission));
    const events = [];
    let turning = false;
    for (let tick = 1; tick <= waitTicks + 550 && !sim.snapshot.crashed; tick++) {
      const { player } = sim.snapshot;
      turning ||= player.x > -88.2;
      const waiting = tick <= waitTicks;
      const result = sim.step({
        tick, steer: turning && player.heading > 0.025 ? -1 : 0,
        throttle: !waiting && (!turning || player.speed < 3.1) ? 0.39 : 0,
        brake: waiting ? 1 : 0, actions: [],
      });
      events.push(...result.events);
    }
    const { player, crashed } = sim.snapshot;
    sim.dispose();
    assert(!crashed && turning && player.z < -9 && Math.abs(player.heading) < 0.1);
    return events;
  }
  const cutoff = turn(0).find(event => event.type === 'failedYield');
  assert.equal(cutoff?.featureId, 'school-junction');
  assert.equal(cutoff?.evidence?.priorityActor, 'school-priority-a');
  assert(Number(cutoff?.evidence?.baselineTargetMps) > Number(cutoff?.evidence?.constrainedTargetMps));
  assert(!turn(400).some(event => event.type === 'failedYield' || event.type === 'minorContact'));
});

test('a stopped learner outside the turning path leaves opposing traffic unaffected', () => {
  const spec = { mode: 'intersection', seed: 1, transmission: 'automatic' } as const;
  const sim = new Simulation(spec, joltFactory);
  const baseline = new TrafficSystem(spec);
  const near = new TrafficSystem(spec);
  const blocking = new TrafficSystem(spec);
  const player = { ...sim.snapshot.player, x: -93.5, z: 1.8, heading: Math.PI / 2, brake: 1 };
  for (let tick = 1; tick <= 480; tick++) {
    baseline.step(tick, { ...player, x: -150 }, 'dry');
    near.step(tick, player, 'dry');
    blocking.step(tick, { ...player, x: -93 }, 'dry');
    assert.deepEqual(near.vehicles, baseline.vehicles);
  }
  assert(baseline.vehicles[0].z > 10);
  assert(blocking.vehicles[0].speed < 0.15);
  sim.dispose();
});

test('a following car leaves room as the learner brakes to a stop and pulls away again', () => {
  const spec = { mode: 'roundabout', seed: 1, transmission: 'automatic' } as const;
  const sim = new Simulation(spec, joltFactory);
  const traffic = new TrafficSystem(spec);
  const distant = { ...sim.snapshot.player, x: 200, z: 200 };
  sim.dispose();

  let tick = 0;
  const follower = () => traffic.vehicles.find(actor => actor.id === 'following-saloon')!;
  while (follower().x < 55 && tick < 3600) traffic.step(++tick, distant, 'dry');
  assert(follower().x >= 55 && follower().speed > 8);

  const player = { ...distant, x: follower().x + 9.85, z: 1.8, heading: Math.PI / 2 };
  let minBumperGap = Infinity;
  for (let i = 0; i < 480; i++) {
    const speed = Math.max(0, 3.3 - i / 80);
    player.x += speed / 60;
    player.speed = speed;
    player.signedSpeed = speed;
    player.brake = speed > 0 ? 0.22 : 1;
    traffic.step(++tick, player, 'dry');
    minBumperGap = Math.min(minBumperGap, player.x - follower().x - VEHICLE_LENGTH);
  }
  assert(minBumperGap >= 1.65, `minimum bumper gap was ${minBumperGap} m`);
  assert(follower().speed < 0.1);
  const stoppedAt = follower().x;
  for (let i = 0; i < 120; i++) {
    const speed = i / 45;
    player.x += speed / 60;
    player.speed = speed;
    player.signedSpeed = speed;
    player.brake = 0;
    traffic.step(++tick, player, 'dry');
  }
  assert(follower().x > stoppedAt + 0.7);
});

test('parked cars clear each other, street furniture and building frontages', () => {
  const cars = NEIGHBORHOOD.parked.map(car => ({ ...car, width: VEHICLE_WIDTH, length: VEHICLE_LENGTH }));
  for (const [i, car] of cars.entries()) {
    for (const obstacle of [...cars.slice(i + 1), ...BUILDINGS, ...STOREFRONT_BODIES, ...STREET_FIXTURES]) {
      const contact = 'shape' in obstacle && obstacle.shape === 'circle'
        ? circleContact(car, obstacle, obstacle.width / 2)
        : rectangleContact(car, obstacle);
      assert(!contact, car.id + ' overlaps ' + obstacle.id);
    }
  }
});

test('every free-drive starting route follows pavement and stays off the central island', () => {
  for (const spawn of [...FREE_SPAWNS, ...Object.values(DISTRICT_STARTS)]) for (const goal of NEIGHBORHOOD.destinations) {
    const nav = new Navigator();
    nav.select(goal.id);
    const player = { ...spawn, id: 'player' };
    const route = nav.update(player, matchRoad(player), 0).guidance!.route;
    assert.equal(distance(route[0], player), 0);
    assert.equal(distance(route.at(-1)!, goal), 0);
    for (let i = 1; i < route.length; i++) {
      const a = route[i - 1];
      const b = route[i];
      const steps = Math.ceil(distance(a, b));
      for (let j = 0; j < steps; j++) {
        const point = { x: a.x + (b.x - a.x) * j / steps, z: a.z + (b.z - a.z) * j / steps };
        assert(isPaved(point) && Math.hypot(point.x, point.z) > 9, JSON.stringify({ spawn, goal, point }));
      }
    }
  }
});

test('one-way blocks have signed entrances and route only in the posted direction', () => {
  const streets = NEIGHBORHOOD.roads.filter(road => road.oneWay);
  assert(streets.length >= 4);
  for (const road of streets) {
    const [a,b] = road.points;
    const signs = STREET_FIXTURES.filter(f => f.id.startsWith(road.id + '-'));
    assert(signs.some(f => f.kind === 'oneWay' && distance(f, a) < 9));
    assert.equal(signs.filter(f => f.kind === 'noEntry' && distance(f, b) < 9).length, 2);
    const pose = { id: 'test', x: (a.x+b.x)/2, z: (a.z+b.z)/2, heading: Math.atan2(a.x-b.x,b.z-a.z) };
    const match = matchRoad(pose);
    assert.equal(match.road, road);
    assert(Math.cos(match.heading - pose.heading) < -.99);
    const nav = new Navigator();
    nav.select('school');
    assert.deepEqual(nav.update(pose, match, 0).guidance!.route[1], b);
  }
  // Starting east of Kiln Row, approach the destination via its western entrance.
  const pose = { id: 'test', x: -212, z: 73, heading: -Math.PI/2 };
  const nav = new Navigator();
  nav.select('kilns');
  const route = nav.update(pose, matchRoad(pose), 0).guidance!.route;
  assert.deepEqual(route.at(-2), { x: -340, z: 75 });
});

test('wrong-way travel triggers a single warning per episode', () => {
  const spawn = { x: -278, z: 75, heading: -Math.PI/2, speed: 4 };
  const sim = new Simulation({ mode: 'free', seed: 19, transmission: 'automatic' },
    (_, transmission) => joltFactory(spawn, transmission));
  const warnings: DriveEvent[] = [];
  for (let tick = 1; tick <= 30; tick++) {
    const result = sim.step({ tick, throttle: .2, steer: 0, brake: 0, actions: [] });
    warnings.push(...result.events.filter(e => e.type === 'wrongWay'));
  }
  assert.deepEqual(warnings.map(e => e.featureId), ['kiln-row']);
  sim.dispose();
});

test('district starts keep the selected origin, destination and traffic on retry', () => {
  for (const start of Object.keys(DISTRICT_STARTS) as Array<keyof typeof DISTRICT_STARTS>) {
    const spec = { mode: 'free', start, destination: 'pier', transmission: 'automatic', seed: 7 } as const;
    const sim = new Simulation(spec, joltFactory);
    try {
      const original = sim.snapshot;
      assert(distance(original.player, DISTRICT_STARTS[start]) < .01);
      assert.equal(original.navigation?.destination, 'pier');
      assert(original.vehicles.every(car => distance(original.player, car) > VEHICLE_LENGTH));
      sim.step({ tick: 1, steer: 0, throttle: .25, brake: 0, actions: [] });
      sim.start(spec);
      assert.deepEqual(sim.snapshot, original);
    } finally {
      sim.dispose();
    }
  }
});

test('perimeter speed limits match the signs and retain slow campus and village blocks', () => {
  for (const [id, limit] of Object.entries({
    'grove-rise': 50, 'campus-walk': 30, 'skyline-north': 60, 'skyline-plaza': 50,
    'lagoon-view': 50, 'village-square': 30, 'orchard-north': 50,
  })) {
    const [a, b] = NEIGHBORHOOD.roads.find(road => road.id === id)!.points;
    const pose = { id: 'player', x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, heading: Math.atan2(b.x - a.x, a.z - b.z) };
    assert.equal(matchRoad(pose).road.limit, limit, id);
    const signs = STREET_FIXTURES.filter(f => f.kind === 'speed' && f.id.startsWith(id + '-'));
    assert(signs.length > 0, id);
    for (const sign of signs) assert(sign.kind === 'speed' && sign.limit === limit, id);
  }
});
