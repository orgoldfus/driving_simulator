import assert from 'node:assert/strict';
import test from 'node:test';
import { DriverControls } from '../src/input/driver';
import { Simulation } from '../src/sim/session';
import type { DriverAction } from '../src/sim/types';
import { joltFactory } from './jolt-fixture';

const key = (code: string, repeat = false) => Object.assign(new Event('keyboard', { cancelable: true }), {
  code, repeat, altKey: false, ctrlKey: false, metaKey: false,
}) as unknown as KeyboardEvent;

test('keyboard glances preserve steering, throttle and a held glance only lasts until release or clear', () => {
  let yaw = 0;
  const controls = new DriverControls(value => yaw = value);
  controls.keyDown(key('KeyW'));
  controls.keyDown(key('ArrowRight'));
  controls.keyDown(key('KeyQ'));
  assert.equal(yaw, -Math.PI / 4);
  assert.deepEqual(controls.sample(1), { tick: 1, steer: 1, throttle: 1, brake: 0, actions: [] });
  controls.keyUp(key('KeyQ'));
  assert.equal(yaw, 0);
  controls.keyDown(key('KeyE'));
  assert.equal(yaw, Math.PI / 4);
  controls.keyDown(key('KeyE', true));
  assert.equal(yaw, Math.PI / 4);
  controls.keyUp(key('KeyE'));
  controls.keyDown(key('KeyE'));
  assert.equal(yaw, Math.PI / 2);
  controls.center();
  assert.equal(yaw, 0);
  controls.keyUp(key('KeyE'));
  controls.keyDown(key('KeyE'));
  assert.equal(yaw, Math.PI / 4);
  controls.clear();
  assert.equal(yaw, 0);
  assert.deepEqual(controls.sample(2), { tick: 2, steer: 0, throttle: 0, brake: 0, actions: [] });
  controls.keyDown(key('KeyZ'));
  controls.keyDown(key('KeyZ', true));
  controls.keyDown(key('KeyX'));
  assert.deepEqual(controls.sample(3).actions, ['signalLeft', 'signalRight']);
  assert.deepEqual(controls.sample(4).actions, []);
});

test('Q and E only change the view while J and L shift gears', () => {
  const looks: number[] = [];
  const controls = new DriverControls(yaw => looks.push(yaw));
  for (const code of ['KeyQ', 'KeyE', 'KeyJ', 'KeyL']) {
    controls.keyDown(key(code));
    controls.keyUp(key(code));
  }
  assert.deepEqual(looks, [-Math.PI / 4, 0, Math.PI / 4, 0]);
  assert.deepEqual(controls.sample(1).actions, ['shiftDown', 'shiftUp']);
});

test('turn signals flash from activation, switch sides, cancel and reset on retry', () => {
  const spec = { mode: 'roundabout', transmission: 'manual', seed: 19 } as const;
  const sim = new Simulation(spec, joltFactory);
  try {
    const step = (...actions: DriverAction[]) =>
      sim.step({ tick: sim.tick + 1, steer: 0, throttle: 0, brake: 1, actions }).snapshot.turnSignal;
    assert.equal(sim.snapshot.turnSignal, null);
    assert.deepEqual(step('signalLeft'), { direction: 'left', lit: true });
    for (let i = 0; i < 21; i++) assert.deepEqual(step(), { direction: 'left', lit: true });
    assert.deepEqual(step(), { direction: 'left', lit: false });
    assert.deepEqual(step('signalRight'), { direction: 'right', lit: true });
    assert.equal(step('signalRight'), null);
    assert.deepEqual(step('signalLeft'), { direction: 'left', lit: true });
    sim.start(spec);
    assert.equal(sim.snapshot.turnSignal, null);
  } finally {
    sim.dispose();
  }
});

test('a directional turn cancels the signal after steering straightens', () => {
  let headingChange = 0;
  let steer = 0;
  const sim = new Simulation({ mode: 'roundabout', transmission: 'automatic', seed: 19 }, (spawn, transmission) => {
    const initial = joltFactory(spawn, transmission);
    const state = initial.state;
    initial.dispose();
    return {
      state,
      step() {
        this.state = { ...state, heading: spawn.heading + headingChange, steer, speed: 4, signedSpeed: 4 };
      },
      dispose() {},
    };
  });
  try {
    const step = (...actions: DriverAction[]) =>
      sim.step({ tick: sim.tick + 1, steer, throttle: 0, brake: 0, actions }).snapshot.turnSignal;
    assert.equal(step('signalRight')?.direction, 'right');
    steer = .6;
    headingChange = Math.PI / 18;
    assert.equal(step()?.direction, 'right');
    steer = 0;
    assert.equal(step()?.direction, 'right');
    steer = -.6;
    headingChange = -Math.PI / 3;
    assert.equal(step()?.direction, 'right');
    steer = .6;
    headingChange = -Math.PI / 10;
    assert.equal(step()?.direction, 'right');
    steer = 0;
    assert.equal(step(), null);
  } finally {
    sim.dispose();
  }
});

test('service brake builds progressively, Space requests full braking and clear resets pressure', () => {
  const controls = new DriverControls(() => {});
  controls.keyDown(key('KeyS'));
  const first = controls.sample(1).brake;
  assert(first > 0 && first < .05);
  for (let tick = 2; tick <= 20; tick++) controls.sample(tick);
  assert(Math.abs(controls.sample(21).brake - .5) < .001);
  controls.keyDown(key('Space'));
  assert.equal(controls.sample(22).brake, 1);
  controls.clear();
  assert.equal(controls.sample(23).brake, 0);
  controls.keyDown(key('ArrowDown'));
  assert.equal(controls.sample(24).brake, first);
  for (let tick = 25; tick <= 66; tick++) controls.sample(tick);
  assert.equal(controls.sample(67).brake, 1);
});

test('full braking stops sooner than gradually pressing the service brake after a launch', () => {
  function stop(code: string) {
    const controls = new DriverControls(() => {});
    const vehicle = joltFactory({ x: 1.8, z: 97, heading: 0 }, 'automatic');
    try {
      let tick = 0;
      controls.keyDown(key('KeyW'));
      while (vehicle.state.speed < 30 / 3.6 && tick < 360) {
        vehicle.step(controls.sample(++tick), 'dry', true);
      }
      assert(vehicle.state.speed >= 30 / 3.6);
      const start = vehicle.state.z;
      controls.keyUp(key('KeyW'));
      controls.keyDown(key(code));
      while (vehicle.state.speed > .05 && tick < 660) {
        vehicle.step(controls.sample(++tick), 'dry', true);
      }
      assert(vehicle.state.speed <= .05);
      return start - vehicle.state.z;
    } finally {
      vehicle.dispose();
    }
  }
  assert(stop('KeyS') > stop('Space') + 1);
});
