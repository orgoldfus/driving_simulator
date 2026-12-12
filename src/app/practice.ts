import { Assessment, type Finding, type Skill, skillLabels } from '../sim/assessment'
import { DrillRun, drillSpec, type Density, type Drill } from '../sim/drills'
import type { DriveEvent, SessionSpec, Transmission, WorldSnapshot } from '../sim/types'
import type { Recording } from './replay'

export const drillNames = {
  roundabout: { en: 'Roundabouts', he: 'כיכרות' },
  intersection: { en: 'Unsignalized junctions', he: 'צמתים ללא רמזור' },
  left: { en: 'Left turns', he: 'פניות שמאלה' },
  lane: { en: 'Lane changes', he: 'מעבר נתיבים' },
  crossing: { en: 'Pedestrian crossings', he: 'מעברי חציה' },
  parking: { en: 'Parallel parking', he: 'חניה במקביל' },
  following: { en: 'Speed & distance', he: 'מהירות ושמירת מרחק' },
  traffic: { en: 'Urban traffic', he: 'תנועה עירונית' },
  rain: { en: 'Driving in rain', he: 'נהיגה בגשם' },
} satisfies Record<Drill, { en: string, he: string }>

export type Choice = Drill | 'mixed' | 'free'
export type Timing = 'now' | 'after' | 'end'
export type Preferences = {
  mode: Choice
  density: Density
  timing: Timing
  count: number
  transmission: Transmission
  start?: SessionSpec['start']
  destination: string | null
}

export function preferences(saved: string | null): Pick<Preferences, 'density' | 'timing' | 'count'> {
  const [density, timing, count] = saved?.split('/') ?? []
  return {
    density: density === 'light' || density === 'busy' ? density : 'medium',
    timing: timing === 'after' || timing === 'end' ? timing : 'now',
    count: [5, 10, 20, 0].includes(Number(count)) ? Number(count) : 10,
  }
}

export class Rotation {
  private pool: Drill[] = []
  private previous?: Drill
  constructor(readonly settings: Preferences) {}
  next(seed: number): SessionSpec {
    const { mode, density, transmission, start, destination } = this.settings
    if (mode === 'free') return { mode, seed, transmission, start, destination }
    if (mode !== 'mixed') return drillSpec(mode, density, seed, transmission)
    if (!this.pool.length) this.pool = Object.keys(drillNames) as Drill[]
    let index = seed % this.pool.length
    if (this.pool[index] === this.previous) index = (index + 1) % this.pool.length
    this.previous = this.pool.splice(index, 1)[0]
    return drillSpec(this.previous, density, seed, transmission)
  }
}

export type Outcome = 'passed' | 'missed' | 'crashed' | 'drive' | 'unfinished'
export type Results = Partial<Record<Skill, boolean[]>>
export type Report = {
  recording: Recording
  outcome: Outcome
  findings: Finding[]
  results: Results
  ticks: number
}

export class Attempt {
  readonly run: DrillRun
  private readonly check: Assessment
  readonly findings: Finding[] = []
  private startTick = 0
  constructor(readonly spec: SessionSpec) {
    this.run = new DrillRun(spec)
    this.check = new Assessment(spec)
  }

  // Rebuild detector state without crediting the recorded approach a second time.
  warm = (snapshot: WorldSnapshot, events: readonly DriveEvent[], yaw: number) => {
    this.run.update(snapshot, events)
    this.check.update(snapshot, events, yaw)
  }

  branch(tick: number) {
    this.startTick = tick
    this.check.branch()
  }

  update(snapshot: WorldSnapshot, events: readonly DriveEvent[], yaw: number) {
    const found = this.check.update(snapshot, events, yaw)
    this.findings.push(...found)
    const outcome = snapshot.crashed ? 'crashed' as const : this.run.update(snapshot, events)
    return { found, outcome }
  }

  report(recording: Recording, outcome: Outcome): Report {
    const results = this.check.results()
    return { recording, outcome, results, findings: this.findings, ticks: recording.tick - this.startTick }
  }
}

export function clean(report: Report) {
  return (report.outcome === 'passed' || report.outcome === 'drive') && !report.findings.length
}

export function needsRepeat(report: Report) {
  return !clean(report) && (report.outcome !== 'unfinished' || report.findings.length > 0)
}

type Entry = { time: number, mode: Drill | 'free', clean: boolean, issues: number, ticks: number, results: Results }
export const historyKey = 'road-practice-history-v1'
export function readHistory(raw: string | null): Entry[] {
  try {
    const data = JSON.parse(raw ?? '[]')
    return Array.isArray(data) ? data.filter(e => e && Number.isSafeInteger(e.time) && Math.abs(e.time) < 8.64e15 &&
      typeof e.mode === 'string' && (e.mode === 'free' || Object.hasOwn(drillNames, e.mode)) && typeof e.clean === 'boolean' &&
      Number.isSafeInteger(e.issues) && Number.isSafeInteger(e.ticks) && e.results &&
      Object.values(e.results).every(values => Array.isArray(values) && values.every(v => typeof v === 'boolean'))) : []
  } catch { return [] }
}

export function saveAttempt(history: Entry[], report: Report, time = Date.now()) {
  const { results, recording, findings, ticks } = report
  history.push({ time, mode: recording.spec.drill ?? 'free', clean: clean(report), issues: findings.length, ticks, results })
  if (history.length > 500) history.splice(0, history.length - 500)
}

export function exerciseTrends(history: Entry[]) {
  return (Object.keys(drillNames) as Drill[]).flatMap(drill => {
    const all = history.filter(e => e.mode === drill).map(e => e.clean)
    return all.length ? [{ drill, recent: all.slice(-20), previous: all.slice(-40, -20) }] : []
  })
}

export function trends(history: Pick<Entry, 'results'>[]) {
  return (Object.keys(skillLabels) as Skill[]).flatMap(skill => {
    const all = history.flatMap(entry => entry.results[skill] ?? [])
    return all.length ? [{ skill, recent: all.slice(-20), previous: all.slice(-40, -20) }] : []
  })
}
