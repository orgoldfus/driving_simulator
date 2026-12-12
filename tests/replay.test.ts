import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Recording } from '../src/app/replay'
import { Simulation } from '../src/sim/session'
import type { DriverInput, SessionSpec } from '../src/sim/types'
import { joltFactory } from './jolt-fixture'

test('free drive retry restores traffic, navigation, physics, look and controls and branches independently', async () => {
  const spec: SessionSpec = { mode: 'free', seed: 14, transmission: 'automatic', start: 'harbor' }
  const sim = new Simulation(spec, joltFactory)
  const recording = new Recording(spec, joltFactory)
  try {
    const states = [sim.snapshot]
    for (let tick = 1; tick <= 210; tick++) {
      if (tick === 35 || tick === 190) {
        const id = tick === 35 ? 'school' : null
        sim.setDestination(id)
        recording.destination(id)
      }
      const input: DriverInput = {
        tick, throttle: tick <= 160 ? 1 : 0, brake: tick > 169 ? (tick - 169) / 42 : 0,
        steer: tick >= 120 && tick < 130 ? .52 : 0,
        actions: tick === 12 ? ['signalLeft','wipers'] : tick === 97 ? ['signalRight'] : [],
      }
      const { snapshot } = sim.step(input)
      states.push(snapshot)
      recording.record(input, snapshot, tick >= 119 ? -.87 : .22, .18)
    }
    const samples = await recording.clip(170)
    assert.deepEqual(samples[170].state.player, states[170].player)
    assert.equal(samples[170].controls.pitch, .18)
    assert.equal(samples[170].controls.yaw, -.87)
    const seen: number[] = []
    const branch = await recording.restore(sim, 175, (state, events, yaw) => {
      assert.deepEqual(state.player, states[state.tick].player)
      assert.deepEqual(state.turnSignal, states[state.tick].turnSignal)
      assert.equal(yaw, state.tick >= 119 ? -.87 : .22)
      seen.push(state.tick)
    })
    assert.equal(seen.length, 175)
    assert.deepEqual(sim.snapshot, states[175])
    assert.equal(branch.tick, 175)
    assert.equal(recording.tick, 210)
    const turn: DriverInput = { tick: 176, steer: -1, brake: 1, throttle: 0, actions: ['wipers'] }
    const changed = sim.step(turn).snapshot
    branch.record(turn, changed, 0, 0)
    assert.notDeepEqual(changed.player, states[176].player)
    await recording.restore(sim, 210)
    assert.deepEqual(sim.snapshot, states[210])
    await branch.restore(sim, 176)
    assert.deepEqual(sim.snapshot, changed)
  } finally { sim.dispose() }
})

test('clips bound snapshot retention to ten seconds before and two seconds after a moment', async () => {
  const spec: SessionSpec = { mode: 'parking', seed: 6, transmission: 'manual' }
  const sim = new Simulation(spec, joltFactory)
  const recording = new Recording(spec, joltFactory)
  try {
    const initial = sim.snapshot
    for (let tick = 1; tick <= 900; tick++) {
      const input: DriverInput = {tick, steer: 0, brake: 1, throttle: 0, actions: tick === 200 ? ['reverse'] : []}
      recording.record(input, sim.step(input).snapshot, 0, 0)
    }
    const clip = await recording.clip(720)
    assert.equal(clip[0].state.tick, 120)
    assert.equal(clip.at(-1)?.state.tick, 840)
    assert.equal(clip[80].state.player.gear, -1)
    assert.equal(clip[79].state.player.gear, 0)
    await recording.restore(sim, 0)
    assert.deepEqual(sim.snapshot, initial)
  } finally { sim.dispose() }
})

test('a seeded roundabout crash can be reviewed and avoided on a second attempt', async () => {
  const spec: SessionSpec = { mode: 'roundabout', drill: 'roundabout', density: 'busy', seed: 17, transmission: 'automatic' }
  const sim = new Simulation(spec, joltFactory)
  const recording = new Recording(spec, joltFactory)
  try {
    for (let tick = 1; tick < 600 && !sim.snapshot.crashed; tick++) {
      const input = { tick, steer: 0, brake: 0, throttle: 1, actions: [] }
      recording.record(input, sim.step(input).snapshot, 0, 0)
    }
    assert.equal(sim.snapshot.crashed, true)
    const crash = sim.snapshot
    const clip = await recording.clip(crash.tick)
    assert.equal(clip.at(-1)?.state.crashed, true)
    assert.deepEqual(clip.at(-1)?.state.player, crash.player)
    const retry = await recording.restore(sim, 50)
    for (let tick = 51; tick <= crash.tick; tick++) {
      const input = { tick, steer: 0, brake: 1, throttle: 0, actions: [] }
      retry.record(input, sim.step(input).snapshot, 0, 0)
    }
    assert.equal(sim.snapshot.crashed, false)
    assert.equal(retry.tick, crash.tick)
    const events: string[] = []
    await recording.restore(sim, crash.tick, (_, found) => events.push(...found.map(e => e.type)))
    assert.equal(events.at(-1), 'crash')
    assert.deepEqual(sim.snapshot, crash)
  } finally { sim.dispose() }
})
