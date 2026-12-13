import assert from 'node:assert/strict'
import test from 'node:test'
import { Attempt, Rotation, drillNames, exerciseTrends, preferences, readHistory, saveAttempt, trends, type Report } from '../src/app/practice'
import { Recording } from '../src/app/replay'
import { drillSpec } from '../src/sim/drills'
import { Simulation } from '../src/sim/session'
import { joltFactory } from './jolt-fixture'

test('mixed practice cycles through every exercise before repeating, even across bag boundaries', () => {
  const rotation = new Rotation({ mode:'mixed', transmission:'manual', destination:null, ...preferences('busy/after/5') })
  const count = Object.keys(drillNames).length
  const attempts = Array.from({length: count * 3}, (_, index) => rotation.next(400 + index))
  for (let i = 0; i < attempts.length; i += count) {
    assert.equal(new Set(attempts.slice(i, i + count).map(a => a.drill)).size, count)
    if (i) assert.notEqual(attempts[i].drill, attempts[i-1].drill)
  }
  assert(attempts.every(a => a.density === 'busy' && a.transmission === 'manual'))
  assert.deepEqual(preferences(null), {density:'medium',timing:'now',count:10})
  assert.deepEqual(preferences('bad/???/-2'), preferences(null))
  assert.equal(preferences('medium/end/0').count, 0)
})

test('history groups by exercise and skill independently, counts opportunities, and keeps only 500 entries', () => {
  const history = readHistory(null)
  const recording = new Recording(drillSpec('left','light',1,'automatic'), joltFactory)
  const complete: Report = { recording, ticks:600, findings:[], outcome:'passed', results:{observation:[true, true]} }
  for (let i=0; i<482; i++) saveAttempt(history, {...complete,outcome:'missed',results:{indication:[false]}}, i)
  for (let i=0; i<20; i++) saveAttempt(history, complete, 500 + i)
  const stored = readHistory(JSON.stringify(history))
  assert.equal(stored.length,500)
  const exercise = exerciseTrends(stored)[0]
  assert.deepEqual(exercise.previous, Array(20).fill(false))
  assert.deepEqual(exercise.recent, Array(20).fill(true))
  const skills = trends(stored)
  assert.deepEqual(skills.find(s => s.skill === 'observation')?.previous,Array(20).fill(true))
  assert.deepEqual(skills.find(s => s.skill === 'indication')?.recent,Array(20).fill(false))
  assert.deepEqual(readHistory('broken'),[])
  assert.deepEqual(readHistory('[null, {}, 3]'),[])
})

test('taking over before the junction retains the encounter and scores only the new decisions', async () => {
  const spec = drillSpec('intersection','light',17,'automatic')
  const sim = new Simulation(spec,joltFactory)
  const recording = new Recording(spec,joltFactory)
  const attempt = new Attempt(spec)
  try {
    for (let tick=1; tick<=350; tick++) {
      const input = {tick,steer:0,throttle:1,brake:0,actions:[]}
      const {snapshot, events} = sim.step(input)
      recording.record(input,snapshot,0,0)
      if (attempt.update(snapshot,events,0).outcome) break
    }
    assert.deepEqual(attempt.findings.map(f=>f.kind),['speeding','noRight','noSlowdown'])
    const retry = new Attempt(spec)
    const branch = await recording.restore(sim,200,retry.warm)
    retry.branch(200)
    for(let tick=201;tick<=800;tick++) {
      const input = {tick,steer:0,throttle:0,brake:tick<218 ? 1 : 0,actions:[]}
      const {snapshot,events} = sim.step(input)
      branch.record(input,snapshot,.8,0)
      const {outcome} = retry.update(snapshot,events,.8)
      if(outcome) {
        const report = retry.report(branch,outcome)
        assert.equal(outcome,'passed')
        assert.equal(report.ticks,tick-200)
        assert.deepEqual(report.results.observation,[true])
        assert.deepEqual(report.results.speed,[true])
        assert.equal(report.findings.length,0)
        return
      }
    }
    assert.fail('retry did not finish')
  } finally { sim.dispose() }
})
