import joltWasmUrl from 'jolt-physics/jolt-physics.wasm.wasm?url'
import { DrivingAudio } from '../audio/driving-audio'
import { DriverControls } from '../input/driver'
import { DT, Simulation } from '../sim/session'
import type { SessionSpec, WorldSnapshot } from '../sim/types'
import type { VehicleFactory } from '../sim/vehicle'
import { createDrivingView } from '../view'
import { landscapeGate } from '../ui/touch'
import { icon } from '../ui/icons'
import { roadPreview, destinationOptions, controls, createHud, driveInterface, launcher, panel, type Panel } from '../ui/interface'
import { strings, type Locale } from '../ui/locale'

import { labels } from '../sim/assessment'
import { Attempt, Rotation, clean, needsRepeat, drillNames, historyKey, preferences, readHistory, saveAttempt, type Preferences, type Report } from './practice'
import { Recording, showReplay } from './replay'
import { historyPanel, summary, verdict } from '../ui/review'

const STEP_MS = DT * 1000
const MAX_STEPS = 4
const SUSPEND_MS = 600
type Status = 'ready' | 'loading' | 'driving' | 'paused' | 'crashed' | 'error' | 'summary' | 'between'

type View = ReturnType<typeof createDrivingView>

function remembered(key: string) {
  try {
    return window.localStorage.getItem(key)
  } catch {
    return null
  }
}

function remember(key: string, value: string) {
  try {
    window.localStorage.setItem(key, value)
    return true
  } catch {
    return false
  }
}

export class DrivingApp {
  private locale: Locale = remembered('road-practice-language') === 'he' ? 'he' : 'en'
  private mode: Preferences['mode'] = 'free'
  private options = preferences(remembered('road-practice-options'))
  private history = readHistory(remembered(historyKey))
  private saved = true
  private rotation!: Rotation
  private reports: Report[] = []
  private limit = 0
  private repeats: SessionSpec[] | null = null
  private recording!: Recording
  private attempt!: Attempt
  private recorded = false
  private transition = 0
  private seedOffset = 0

  private get settings(): Preferences {
    return { ...this.options, mode: this.mode, transmission: this.transmission, start: this.startPoint, destination: this.destination }
  }
  private get he() { return this.locale === 'he' }
  private transmission: SessionSpec['transmission'] = remembered('road-practice-transmission') === 'manual' ? 'manual' : 'automatic'
  private startPoint: SessionSpec['start'] = 'tel-aviv'
  private destination: string | null = null
  private muted = remembered('road-practice-muted') === 'true'
  private readonly benchmark = new URLSearchParams(window.location.search)
  private status: Status = 'ready'
  private spec: SessionSpec | null = null
  private simulation: Simulation | null = null
  private lastSnapshot: WorldSnapshot | null = null
  private currentSnapshot: WorldSnapshot | null = null
  private view: View | null = null
  private viewHost: HTMLElement | null = null
  private hud: ReturnType<typeof createHud> | null = null
  private dialog: HTMLDialogElement | null = null
  private activePanel: Panel | null = null
  private raf = 0
  private time = 0
  private stableFrames = 0
  private accumulator = 0
  private overruns = 0
  private asyncStart = 0
  private focusLostDuringLoad = false
  private jolt: Promise<VehicleFactory> | null = null
  private readonly audio = new DrivingAudio()
  private readonly controls = new DriverControls((yaw, pitch) => this.view?.setLook(yaw, pitch))

  private readonly touch = navigator.maxTouchPoints > 0 || matchMedia('(any-pointer: coarse)').matches
  private readonly portrait?: MediaQueryList

  constructor(private readonly root: HTMLElement) {
    this.audio.setMuted(this.muted)
    root.classList.toggle('touch', this.touch)
    this.showLauncher()
    if (this.touch) this.portrait = landscapeGate(() => this.pause('paused'))
    root.addEventListener('click', this.click)
    root.addEventListener('change', this.change)
    window.addEventListener('keydown', this.keyDown)
    window.addEventListener('keyup', event => this.controls.keyUp(event))
    window.addEventListener('blur', this.loseFocus)
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.loseFocus() })
    if (this.benchmark.has('bench')) {
      Object.defineProperty(window, 'driveDiagnostics', { value: () => ({
        tick: this.currentSnapshot?.tick ?? 0,
        mode: this.spec?.mode ?? this.mode,
        status: this.status,
        overruns: this.overruns,
        x: this.currentSnapshot?.player.x ?? null,
        z: this.currentSnapshot?.player.z ?? null,
        vehicles: this.currentSnapshot?.vehicles.length ?? 0,
        pedestrians: this.currentSnapshot?.pedestrians.length ?? 0,
        lookYaw: this.view?.lookYaw ?? 0,
        lookPitch: this.view?.lookPitch ?? 0,
      }) })
    }
  }

  private showLauncher() {
    this.disposeSession()
    this.spec = null
    this.reports = []
    this.repeats = null
    this.status = 'ready'
    document.documentElement.lang = this.locale
    document.documentElement.dir = this.locale === 'he' ? 'rtl' : 'ltr'
    document.title = strings[this.locale].brand
    this.root.innerHTML = launcher(this.locale, this.settings, this.touch)
    this.syncTiming()
  }

  private syncTiming() {
    const select = this.root.querySelector<HTMLSelectElement>('#timing')!
    select.querySelector<HTMLOptionElement>('[value=after]')!.hidden = this.mode === 'free'
    select.value = this.mode === 'free' && this.options.timing === 'after' ? 'end' : this.options.timing
  }

  private disposeSession() {
    clearTimeout(this.transition)
    this.asyncStart++
    window.cancelAnimationFrame(this.raf)
    this.raf = 0
    this.controls.clear()
    this.audio.setDriving(false)
    this.closeDialog()
    this.view?.dispose()
    this.simulation?.dispose()
    this.view = null
    this.viewHost = null
    this.hud = null
    this.simulation = null
    this.currentSnapshot = null
    this.lastSnapshot = null
  }

  private sessionSeed() {
    const parameter = this.benchmark.has('bench') ? this.benchmark.get('seed') : null
    if (parameter !== null && /^\d{1,10}$/.test(parameter) && Number(parameter) <= 0xffffffff) return (Number(parameter) + this.seedOffset++) >>> 0
    return crypto.getRandomValues(new Uint32Array(1))[0]
  }

  private begin(repeats: SessionSpec[] | null = null) {
    this.rotation = new Rotation(this.settings)
    this.reports = []
    this.limit = repeats?.length ?? this.options.count
    this.repeats = repeats
    this.seedOffset = 0
    this.next()
  }

  private next() {
    if (this.limit && this.reports.length >= this.limit) return this.review()
    if (this.repeats) {
      const spec = this.repeats.shift()
      if (!spec) return this.review()
      this.start(spec)
    } else this.start(this.rotation.next(this.sessionSeed()))
  }

  private start(spec: SessionSpec, from?: Recording, tick = 0) {
    if (this.simulation && this.view) {
      void this.reset(spec, from, tick)
      return
    }
    this.audio.unlock()
    this.disposeSession()
    this.spec = spec
    this.status = 'loading'
    this.focusLostDuringLoad = false
    this.showPanel('loading')
    const session = this.asyncStart
    requestAnimationFrame(() => requestAnimationFrame(async () => {
      if (this.asyncStart !== session) return
      try {
        this.jolt ??= import('../physics/jolt-vehicle').then(async ({ loadJolt, JoltLearnerVehicle }) => {
          const runtime = await loadJolt({ locateFile: () => joltWasmUrl })
          const factory: VehicleFactory = (spawn, transmission) => new JoltLearnerVehicle(runtime, spawn, transmission)
          return factory
        }).catch(error => {
          this.jolt = null
          throw error
        })
        const vehicleFactory = await this.jolt
        if (this.asyncStart !== session) return
        this.simulation = new Simulation(spec, vehicleFactory)
        this.attempt = new Attempt(spec)
        this.recording = new Recording(spec, vehicleFactory)
        this.recorded = false
        const snapshot: WorldSnapshot = this.simulation.snapshot
        this.currentSnapshot = this.lastSnapshot = snapshot
        this.closeDialog()
        this.root.innerHTML = driveInterface(this.locale, spec, this.muted, this.touch)
        this.viewHost = this.root.querySelector<HTMLElement>('.view-host')!
        this.view = createDrivingView(this.viewHost, spec.transmission, snapshot.telAviv)
        this.hud = createHud(this.root, this.locale, spec)
        if (this.touch) {
          const screen = this.root.querySelector<HTMLElement>('.drive-screen')!
          this.controls.bindTouch(screen, () => this.status === 'driving')
        }
        this.controls.bindPointer(this.viewHost, () => this.status === 'driving')
        this.controls.center()
        this.audio.reset()
        this.overruns = 0
        this.view.render(snapshot)
        this.hud.update(snapshot)
        this.prompt()
        if (document.hidden || this.focusLostDuringLoad) {
          this.status = 'paused'
          this.showPanel('paused', true)
        } else {
          this.resume()
        }
      } catch (error) {
        if (this.asyncStart !== session) return
        console.error(error)
        this.disposeSession()
        this.status = 'error'
        this.root.innerHTML = launcher(this.locale, this.settings, this.touch)
        this.showPanel('error')
      }
    }))
  }

  private prompt() {
    const prompt = this.root.querySelector<HTMLElement>('.drill-prompt')!
    const drill = this.spec?.drill
    prompt.hidden = !drill
    if (!drill) return
    this.root.querySelector('.drive-identity strong')!.textContent = drillNames[drill][this.locale]
    const number = this.reports.length + 1
    prompt.innerHTML = `<b dir="ltr">${number}${this.limit ? '/' + this.limit : ''}</b>${this.attempt.run.prompt[this.locale]}`
  }

  // Keep the WebGL scene, input bindings and physics runtime between attempts.
  private async reset(spec: SessionSpec, from?: Recording, tick = 0) {
    clearTimeout(this.transition)
    cancelAnimationFrame(this.raf)
    this.closeDialog()
    this.status = 'loading'
    this.focusLostDuringLoad = false
    this.spec = spec
    this.controls.clear()
    this.controls.center()
    this.audio.setDriving(false)
    this.attempt = new Attempt(spec)
    this.recorded = false
    const simulation = this.simulation!
    if (from && tick > 0) {
      this.showPanel('loading')
      try {
        this.recording = await from.restore(simulation, tick, this.attempt.warm)
        this.attempt.branch(tick)
      } catch (error) {
        console.error(error)
        this.status = 'error'
        this.showPanel('error')
        return
      }
    } else {
      simulation.start(spec)
      this.recording = new Recording(spec, await this.jolt!)
    }
    const snapshot = this.currentSnapshot = this.lastSnapshot = simulation.snapshot
    const destination = this.root.querySelector<HTMLSelectElement>('.drive-destination select')
    if (destination) destination.value = snapshot.navigation?.destination ?? ''
    this.audio.reset()
    this.prompt()
    this.hud!.clear()
    this.hud!.update(snapshot)
    this.view!.render(snapshot)
    if (document.hidden || this.focusLostDuringLoad || tick > 0) {
      this.status = 'paused'
      this.showPanel('paused', this.focusLostDuringLoad)
    } else this.resume()
  }

  private collect(outcome: Report['outcome']) {
    if (this.recorded) return
    this.recorded = true
    const report = this.attempt.report(this.recording, outcome)
    this.reports.push(report)
    if (outcome !== 'unfinished' && (outcome !== 'drive' || report.findings.length || Object.keys(report.results).length)) {
      saveAttempt(this.history, report)
      this.saved = remember(historyKey, JSON.stringify(this.history))
    }
  }

  private complete(outcome: 'passed' | 'missed' | 'crashed') {
    this.collect(outcome)
    this.view!.render(this.currentSnapshot!)
    this.hud!.update(this.currentSnapshot!)
    if (outcome === 'crashed') {
      this.audio.impact(true)
      this.pause('crashed')
      return
    }
    if (this.limit && this.reports.length >= this.limit) return this.review()
    this.controls.clear()
    this.audio.setDriving(false)
    this.status = 'between'
    const report = this.reports.at(-1)!
    const deferred = this.options.timing === 'end'
    const message = deferred ? this.he ? 'התרגיל הבא' : 'Next attempt' :
      verdict(report, this.locale)
    const details = deferred ? [] : [...new Set(report.findings.map(f => labels[f.kind][this.locale]))]
    this.hud!.notify(message, this.recording.tick, !deferred && !clean(report), details)
    this.transition = window.setTimeout(() => this.next(), deferred ? 480 : report.findings.length ? 2800 : 1100)
  }

  private review() {
    clearTimeout(this.transition)
    cancelAnimationFrame(this.raf)
    this.controls.clear()
    this.audio.setDriving(false)
    if (!this.recorded && (!this.spec!.drill || this.attempt.findings.length || !this.reports.length)) {
      this.collect(this.spec!.drill ? 'unfinished' : 'drive')
    }
    this.status = 'summary'
    this.openReview(summary(this.locale, this.reports, !!this.spec!.drill))
  }

  private openReview(content: string) {
    this.closeDialog()
    const dialog = this.dialog = document.createElement('dialog')
    dialog.className = 'session-dialog review'
    dialog.innerHTML = content
    dialog.querySelector('h2')!.id = 'review-title'
    dialog.setAttribute('aria-labelledby', 'review-title')
    dialog.oncancel = event => {
      event.preventDefault()
      if (dialog.querySelector('[data-action="close-history"]')) this.closeHistory()
    }
    this.root.append(dialog)
    dialog.showModal()
  }

  private closeHistory() {
    if (this.status === 'summary') this.review()
    else this.closeDialog()
  }

  private retryReport(report: Report, tick: number) {
    const { recording } = report
    this.repeats = null
    this.limit = this.reports.length + 1
    this.start(recording.spec, recording, Math.min(tick, Math.max(0, recording.tick - 1)))
  }

  private resume() {
    if (!this.simulation || !this.viewHost) return
    if (this.portrait?.matches) {
      this.status = 'paused'
      this.showPanel('paused')
      return
    }
    this.closeDialog()
    this.controls.clear()
    this.time = 0
    this.stableFrames = 0
    this.accumulator = 0
    this.status = 'driving'
    this.audio.setDriving(true)
    this.viewHost.focus({ preventScroll: true })
    this.raf = requestAnimationFrame(this.frame)
  }

  private pause(next: 'paused' | 'crashed', show: Panel = next, lostFocus = false) {
    if (this.status !== 'driving') return
    this.status = next
    cancelAnimationFrame(this.raf)
    this.raf = 0
    this.controls.clear()
    this.audio.setDriving(false, next === 'crashed')
    this.showPanel(show, lostFocus)
  }

  private frame = (time: number) => {
    if (this.status !== 'driving' || !this.simulation || !this.currentSnapshot || !this.view || !this.hud) return
    const elapsed = this.time === 0 ? 0 : Math.max(0, time - this.time)
    this.time = time
    // GPU compilation and upload can span the first few display intervals.
    if (this.stableFrames < 3 && elapsed > 0 && elapsed < 200) this.stableFrames++
    else if (elapsed > SUSPEND_MS && this.stableFrames >= 3) {
      this.pause('paused', 'paused', true)
      return
    }
    const budget = STEP_MS * MAX_STEPS
    this.accumulator += elapsed
    if (this.accumulator >= budget + STEP_MS) this.overruns++
    this.accumulator = Math.min(this.accumulator, budget)

    const steps = Math.min(MAX_STEPS, Math.floor(this.accumulator / STEP_MS))
    this.accumulator -= steps * STEP_MS
    let snapshot = this.currentSnapshot
    for (let step = 0; step < steps; step++) {
      const input = this.controls.sample(snapshot.tick + 1)
      const result = this.simulation.step(input)
      this.lastSnapshot = snapshot
      snapshot = result.snapshot
      this.currentSnapshot = snapshot
      this.recording.record(input, snapshot, this.view.lookYaw, this.view.lookPitch)
      const { found, outcome } = this.attempt.update(snapshot, result.events, this.view.lookYaw)
      if (outcome) return this.complete(outcome)
      for (const event of result.events) {
        if (event.type === 'minorContact') this.audio.impact(false)
        if (event.type === 'arrived') this.hud.notify(strings[this.locale].arrived, event.tick, false)
      }
      if (found.length && this.options.timing === 'now') {
        const [first, ...rest] = found.map(f => labels[f.kind][this.locale])
        this.hud.notify(first, snapshot.tick, true, rest)
      }
    }
    this.view.render(snapshot, this.lastSnapshot ?? undefined, Math.min(1, this.accumulator / STEP_MS))
    this.hud.update(snapshot)
    this.audio.update(snapshot)
    this.raf = requestAnimationFrame(this.frame)
  }

  private loseFocus = () => {
    if (this.status === 'between') this.next()
    if (this.status === 'loading') this.focusLostDuringLoad = true
    this.pause('paused', 'paused', true)
  }

  private showPanel(which: Panel, lostFocus = false) {
    this.closeDialog()
    this.root.insertAdjacentHTML('beforeend', panel(this.locale, which, !!this.simulation, this.transmission, lostFocus, this.touch))
    this.dialog = this.root.querySelector<HTMLDialogElement>('.session-dialog')!
    this.activePanel = which
    if (which === 'paused' || which === 'crashed') {
      const actions = this.dialog.querySelector('.dialog-actions')!
      if (this.spec!.drill && (which === 'paused' || !this.limit || this.reports.length < this.limit)) {
        actions.insertAdjacentHTML('beforeend', `<button class="secondary-button" data-action="next">${which === 'paused' ? this.he ? 'דילוג' : 'Skip' : this.he ? 'הבא' : 'Next attempt'}</button>`)
      }
      actions.insertAdjacentHTML('beforeend', `<button class="secondary-button" data-action="finish">${this.he ? 'סיום וסיכום' : 'Finish & review'}</button>`)
      if (which === 'crashed' && this.options.timing !== 'end') {
        const details = document.createElement('ul')
        for (const finding of this.attempt.findings) {
          const item = document.createElement('li')
          item.textContent = labels[finding.kind][this.locale]
          details.append(item)
        }
        actions.before(details)
      }
    }
    this.dialog.addEventListener('cancel', event => {
      event.preventDefault()
      if (this.activePanel === 'paused' || this.activePanel === 'controls') this.closeControls()
    })
    this.dialog.showModal()
    if (this.portrait?.matches) {
      const gate = document.querySelector<HTMLDialogElement>('.rotate-device')!
      gate.close()
      gate.showModal()
    }
  }

  private closeDialog() {
    this.dialog?.close()
    this.dialog?.remove()
    this.dialog = null
    this.activePanel = null
  }

  private closeControls() {
    if (this.status === 'paused') this.resume()
    else this.closeDialog()
  }

  private toggleMute(button: HTMLButtonElement) {
    this.muted = !this.muted
    const label = strings[this.locale][this.muted ? 'soundOff' : 'soundOn']
    this.audio.setMuted(this.muted)
    remember('road-practice-muted', String(this.muted))
    button.title = label
    button.setAttribute('aria-label', label)
    button.innerHTML = icon(this.muted ? 'mute' : 'audio')
    this.viewHost?.focus({ preventScroll: true })
  }

  private click = (event: MouseEvent) => {
    const button = (event.target as Element).closest<HTMLButtonElement>('button[data-action]')
    if (!button) return
    switch (button.dataset.action) {
      case 'locale':
        this.locale = this.locale === 'en' ? 'he' : 'en'
        remember('road-practice-language', this.locale)
        this.showLauncher()
        this.root.querySelector<HTMLButtonElement>('.locale-button')?.focus()
        break
      case 'start': this.begin(); break
      case 'retry':
        if (this.recorded && this.spec?.drill && this.limit) this.limit++
        this.start(this.spec!)
        break
      case 'history': this.openReview(historyPanel(this.locale, this.history, this.saved)); break
      case 'close-history': this.closeHistory(); break
      case 'finish': this.review(); break
      case 'continue': this.begin(); break
      case 'next':
        if (this.status === 'paused' && this.repeats) this.limit--
        this.next()
        break
      case 'mistakes':
        this.begin(this.reports.filter(needsRepeat).map(r => r.recording.spec))
        break
      case 'repeat': this.retryReport(this.reports[Number(button.dataset.index)], 0); break
      case 'replay': {
        const report = this.reports[Number(button.dataset.index)]
        const title = button.parentElement!.querySelector('span')!.textContent!
        showReplay(this.root, this.locale, report.recording, Number(button.dataset.tick), title,
          () => button.focus(), tick => this.retryReport(report, tick))
        break
      }
      case 'new':
        this.showLauncher()
        this.root.querySelector<HTMLButtonElement>('.start-button')?.focus()
        break
      case 'pause':
        if (this.status === 'between') this.loseFocus()
        else this.pause('paused')
        break
      case 'resume': this.resume(); break
      case 'controls':
        if (this.status === 'driving') this.pause('paused', 'controls')
        else if (this.status === 'ready') this.showPanel('controls')
        break
      case 'close-controls': this.closeControls(); break
      case 'sound': this.toggleMute(button); break
    }
  }

  private change = (event: Event) => {
    const field = event.target as HTMLInputElement | HTMLSelectElement
    if (field.name === 'scenario' || field.name === 'startPoint') {
      const free = field.name === 'scenario' ? field.value === 'free' : this.mode === 'free'
      const city = field.name === 'startPoint' ? field.value === 'tel-aviv' : this.startPoint === 'tel-aviv'
      this.root.querySelector('.road-preview')!.innerHTML = roadPreview(this.locale, free && city)
    }
    if (field.name === 'scenario') {
      this.mode = field.value as Preferences['mode']
      this.root.querySelector<HTMLElement>('.destination-field')!.hidden = this.mode !== 'free'
      this.root.querySelector<HTMLElement>('.practice-settings')!.hidden = this.mode === 'free'
      this.syncTiming()
    } else if (['timing', 'density', 'count'].includes(field.name)) {
      const updated = { ...this.options, [field.name]: field.value }
      const { density, timing, count } = updated
      const value = [density, timing, count].join('/')
      this.options = preferences(value)
      remember('road-practice-options', value)
    } else if (field.name === 'transmission') {
      this.transmission = field.value === 'manual' ? 'manual' : 'automatic'
      remember('road-practice-transmission', this.transmission)
      this.root.querySelector<HTMLElement>('.quick-keys')!.innerHTML = controls(this.locale, this.transmission)
    } else if (field.name === 'startPoint') {
      if ((this.startPoint === 'tel-aviv') !== (field.value === 'tel-aviv')) {
        this.destination = null
        this.root.querySelector('#destination')!.innerHTML = destinationOptions(this.locale,null,field.value === 'tel-aviv')
      }
      this.startPoint = (field.value || undefined) as SessionSpec['start']
    } else if (field.name === 'destination') {
      this.destination = field.value || null
      if (this.simulation) this.recording.destination(this.destination)
      this.simulation?.setDestination(this.destination)
      this.viewHost?.focus({ preventScroll: true })
    }
  }

  private keyDown = (event: KeyboardEvent) => {
    if (this.status !== 'driving') return
    if (event.code === 'Escape' && !event.repeat) {
      event.preventDefault()
      this.pause('paused')
      return
    }
    if (event.target instanceof Element && event.target.closest('button, input, select')) return
    this.controls.keyDown(event)
  }
}
