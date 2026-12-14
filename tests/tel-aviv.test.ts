import test from 'node:test'
import assert from 'node:assert/strict'
import { city, citySignals, cityMatch, CityNavigator, places, start, streets } from '../src/content/tel-aviv'
import { CityTraffic } from '../src/sim/city-traffic'
import { distance } from '../src/sim/geometry'
import { Simulation } from '../src/sim/session'
import { joltFactory } from './jolt-fixture'

test('all city destinations are reachable from Dizengoff along directed road segments', () => {
  const navigator = new CityNavigator()
  const edges = new Set<string>()
  const key = (p: { x: number; z: number }) => [p.x, p.z].join(',')
  for (const r of streets) {
    for (let i = 1; i < r.points.length; i++) {
      const a = key(r.points[i - 1]),
        b = key(r.points[i])
      edges.add(a + '/' + b)
      if (!r.oneWay) edges.add(b + '/' + a)
    }
  }
  for (const [id, goal] of Object.entries(places)) {
    navigator.select(id)
    const route = navigator.update(start).guidance?.route
    assert.ok(route && route.length > 2, id)
    assert.ok(distance(route.at(-1)!, goal) < 90, id)
    for (let i = 2; i < route.length; i++) {
      assert.ok(edges.has(key(route[i - 1]) + '/' + key(route[i])), id)
      assert.ok(route[i].x >= -800 && route[i].x <= 1100 && Math.abs(route[i].z) <= 1140)
    }
  }
})

test('regular city drive advances in the correct lane and resets deterministically', () => {
  const spec = { mode: 'free', start: 'tel-aviv', seed: 17, transmission: 'automatic', destination: 'meir' } as const
  const sim = new Simulation(spec, joltFactory)
  try {
    const initial = sim.snapshot
    assert.ok(initial.vehicles.length && initial.pedestrians.length)
    assert.equal(city.roads[Number(cityMatch(initial.player).road.id.slice(3))].en, 'Dizengoff')
    for (let tick = 1; tick <= 320; tick++) {
      const { events } = sim.step({ tick, throttle: 1, brake: 0, steer: 0, actions: [] })
      assert.deepEqual(
        events.filter((e) => e.type === 'minorContact' || e.type === 'crash' || e.type === 'wrongWay'),
        [],
      )
    }
    assert.ok(sim.snapshot.player.z > 75)
    assert.ok(sim.snapshot.navigation)
    sim.start(spec)
    assert.deepEqual(sim.snapshot, initial)
  } finally {
    sim.dispose()
  }
})

test('rushes of traffic stop and move off, and people wait for the square crossing', () => {
  const traffic = new CityTraffic(17)
  const stopped = new Set<string>()
  const movingAgain = new Set<string>()
  const states = new Set<string>()
  const styles = new Set<string>()
  for (let tick = 0; tick < 3600; tick++) {
    const signals = citySignals(tick, start)
    traffic.step(start, signals, tick)
    for (const car of traffic.vehicles) {
      assert.ok(Number.isFinite(car.x + car.z + car.heading + car.speed))
      styles.add(car.id.split('-')[0])
      if (car.speed < 0.1 && car.brake) stopped.add(car.id)
      if (car.speed > 2 && stopped.has(car.id)) movingAgain.add(car.id)
    }
    for (const p of traffic.pedestrians) {
      if (Math.abs(p.z - 123.27) < 3 && p.id.startsWith('cross-')) states.add(p.state)
    }
  }
  assert.ok(styles.size >= 4)
  assert.ok(movingAgain.size >= 4)
  assert.ok(states.has('waitingToCross') && states.has('crossing') && states.has('clear'))
})

test('every mapped street has a survey result or an explicit fallback', async () => {
  const { default: survey } = await import('../src/content/street-details.json', { with: { type: 'json' } })
  const expected = new Set(city.roads.map((r, i) => r.name || 'Unnamed ' + i))
  assert.deepEqual(new Set(Object.keys(survey)), expected)
  for (const s of Object.values(survey)) assert.ok(s.startsWith('~') || s.split(' ').length >= 3)
})

test('frontages use valid building edges, and median beds stay clear of crossings', async () => {
  const { default: layout } = await import('../src/content/street-fronts.json', { with: { type: 'json' } })
  const seen = new Set<string>()
  for (const [id, edge, k, depth] of layout.fronts) {
    const key = id + '/' + edge
    assert.ok(!seen.has(key) && city.blocks[id].p[edge] && city.roads[k])
    assert.ok(depth >= 0 && depth <= 3.5)
    seen.add(key)
  }
  assert.ok(seen.size > 5000)
  for (const [x, z, , width, k] of layout.beds) {
    assert.ok(city.roads[k].one && width > 0)
    assert.ok(city.crossings.every(([, a, b]) => Math.hypot(a - x, b - z) > 5.98))
  }
  for (const [index] of layout.planting) assert.ok(city.trees[Number(index)])
})

test('city pedestrian landing data covers the map and no traffic signal loses its pole', async () => {
  const { default: ends } = await import('../src/content/city-landings.json', { with: { type: 'json' } })
  const { placeFixture } = await import('../src/view/city-placement')
  const { lights } = await import('../src/content/tel-aviv')
  assert.equal(ends.length, city.crossings.length)
  assert.ok(ends.filter(Boolean).length > 400)
  for (const pair of ends) {
    if (!pair) continue
    assert.equal(pair.length, 2)
    for (const [wait, approach] of pair) {
      assert.ok(wait > 0 && approach > 0 && wait + approach <= 2.45)
    }
  }
  for (const { x, z, heading: h, w } of lights) {
    const u = Math.cos(h),
      v = Math.sin(h)
    assert.ok(placeFixture('signal', x + u * (w / 2 + 0.5) - v * 3.8, z + v * (w / 2 + 0.5) + u * 3.8, h, 0.5, 0.55))
  }
})
