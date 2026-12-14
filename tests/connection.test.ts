import test from 'node:test'
import assert from 'node:assert/strict'
import { boulevard, inDistrict, orchard } from '../src/content/connection'
import { DISTRICT_STARTS, NEIGHBORHOOD } from '../src/content/neighborhood'
import { cityMatch, nearby, places, start, streets } from '../src/content/tel-aviv'
import { ConnectedNavigator } from '../src/sim/connected-navigation'
import { matchRoad } from '../src/sim/roads'
import { VEHICLE_LENGTH, VEHICLE_WIDTH } from '../src/sim/vehicle'
import { angleBetween, distance, rectangleContact } from '../src/sim/geometry'
import { Simulation } from '../src/sim/session'
import { joltFactory } from './jolt-fixture'

for (const east of [true, false]) {
  test('drive ' + (east ? 'into Olive Quarter' : 'into Tel Aviv') + ' without interrupting guidance', () => {
    const destination = east ? 'harbor' : 'dizengoff'
    const sim = new Simulation({
      mode: 'free', start: east ? 'tel-aviv' : 'orchard', seed: 17, transmission: 'automatic', destination,
    }, (spawn, transmission) => joltFactory({
      ...spawn, x: east ? boulevard.x - 9 : orchard.x + 9,
      z: east ? boulevard.z + 1 : orchard.z - 1.6,
      heading: east ? 1.64 : -1.51, speed: 6,
    }, transmission))
    try {
      for (let tick = 1; tick <= 180; tick++) {
        const before = sim.snapshot
        const { snapshot, events } = sim.step({ tick, throttle: .3, brake: 0, steer: 0, actions: [] })
        assert.deepEqual(events, [])
        assert.equal(snapshot.navigation?.destination, destination)
        const old = before.telAviv === snapshot.telAviv ? before.player : inDistrict(before.player, !east)
        assert.ok(distance(old, snapshot.player) < .3)
      }
      assert.equal(sim.snapshot.telAviv, !east)
      assert.ok(sim.snapshot.player.speed > 5)
      assert.ok(sim.snapshot.navigation!.route.length > 5)
    } finally {
      sim.dispose()
    }
  })
}

test('both lanes clear the former city boundary and the entire boulevard extension', () => {
  const road = streets.find(r => distance(r.points[0], boulevard) < .01)!
  for (let i = 1; i < road.points.length; i++) {
    const a = road.points[i - 1], b = road.points[i]
    const heading = angleBetween(a, b)
    for (const side of [-1, 1]) {
      for (let s = 0; s <= distance(a, b); s += .25) {
        const lane = side * road.width / 4
        const car = {
          id: 'probe', heading, width: VEHICLE_WIDTH, length: VEHICLE_LENGTH,
          x: a.x + Math.sin(heading) * s + Math.cos(heading) * lane,
          z: a.z - Math.cos(heading) * s + Math.sin(heading) * lane,
        }
        for (const obstacle of nearby(car)) assert.ok(!rectangleContact(car, obstacle), obstacle.id)
      }
    }
    if (b.x < 1100) break
  }
})

test('cross-district routes pass through the shared endpoint and finish at the selected destination', () => {
  for (const city of [true, false]) {
    const player = { ...(city ? start : DISTRICT_STARTS.orchard), id: 'player' }
    const match = city ? cityMatch(player) : matchRoad(player)
    const goals = city ? NEIGHBORHOOD.destinations : Object.entries(places).map(([id, p]) => ({ id, ...p }))
    for (const goal of goals) {
      const nav = new ConnectedNavigator(city, goal.id)
      const route = nav.update(player, match, 0).guidance!.route
      assert.ok(route.some(p => distance(p, city ? boulevard : orchard) < .01), goal.id)
      assert.ok(distance(route.at(-1)!, inDistrict(goal, city)) < (city ? .01 : 90), goal.id)
    }
  }
})
