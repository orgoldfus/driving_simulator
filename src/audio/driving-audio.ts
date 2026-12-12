import { NEIGHBORHOOD } from '../content/neighborhood'
import type { WorldSnapshot } from '../sim/types'

const greenSpaces = NEIGHBORHOOD.destinations.filter(place => place.id === 'park' || place.id === 'promenade')
const audibleDistance = 36

export class DrivingAudio {
  private context: AudioContext | null = null
  private master: GainNode | null = null
  private engine: OscillatorNode | null = null
  private engineHarmonic: OscillatorNode | null = null
  private engineGain: GainNode | null = null
  private suspensionGain: GainNode | null = null
  private tireGain: GainNode | null = null
  private rainGain: GainNode | null = null
  private wiperGain: GainNode | null = null
  private trafficNoise: { filter: BiquadFilterNode; gain: GainNode } | null = null
  private trafficPan: StereoPannerNode | null = null
  private ambientGain: GainNode | null = null
  private nextBirdAt = 0
  private lastAmbientTick = -1
  private contactGain: GainNode | null = null
  private noise: AudioBufferSourceNode | null = null
  private running = false
  private muted = false
  private wiperCycle = -1
  private signalPhase = ''
  private suspendTimer = 0

  unlock() {
    if (!this.context) {
      try {
        this.create()
      } catch {
        this.context = null
        return
      }
    }
    void this.context?.resume().catch(() => {})
  }

  private create() {
    if (!window.AudioContext) return
    const context = new AudioContext()
    this.context = context
    this.master = context.createGain()
    this.master.gain.value = 0
    this.master.connect(context.destination)
    const lowpass = context.createBiquadFilter()
    lowpass.type = 'lowpass'
    lowpass.frequency.value = 420
    lowpass.connect(this.master)
    this.engineGain = context.createGain()
    this.engineGain.gain.value = 0
    this.engineGain.connect(lowpass)
    this.engine = context.createOscillator()
    this.engine.type = 'sawtooth'
    this.engine.connect(this.engineGain)
    this.engine.start()
    this.engineHarmonic = context.createOscillator()
    this.engineHarmonic.type = 'triangle'
    this.engineHarmonic.connect(this.engineGain)
    this.engineHarmonic.start()

    const buffer = context.createBuffer(1, context.sampleRate * 2, context.sampleRate)
    const noiseSamples = buffer.getChannelData(0)
    for (let i = 0; i < noiseSamples.length; i++) noiseSamples[i] = Math.random() * 2 - 1
    this.noise = context.createBufferSource()
    this.noise.buffer = buffer
    this.noise.loop = true
    const band = (type: BiquadFilterType, frequency: number, quality: number, output: AudioNode = this.master!) => {
      const filter = context.createBiquadFilter()
      filter.type = type
      filter.frequency.value = frequency
      filter.Q.value = quality
      const gain = context.createGain()
      gain.gain.value = 0
      this.noise!.connect(filter).connect(gain).connect(output)
      return { filter, gain }
    }
    this.suspensionGain = band('bandpass', 89, 1.8).gain
    this.tireGain = band('lowpass', 410, .4).gain
    this.rainGain = band('highpass', 1800, .5).gain
    this.wiperGain = band('bandpass', 710, .8).gain
    this.contactGain = band('lowpass', 290, .7).gain
    this.trafficPan = context.createStereoPanner()
    this.trafficPan.connect(this.master)
    this.trafficNoise = band('bandpass', 260, .45, this.trafficPan)
    this.ambientGain = band('bandpass', 640, .42).gain
    this.noise.start()
  }

  private volume() {
    if (!this.context || !this.master) return
    this.master.gain.setTargetAtTime(this.running && !this.muted ? .62 : 0, this.context.currentTime, .035)
  }

  setMuted(muted: boolean) {
    this.muted = muted
    this.volume()
  }

  setDriving(running: boolean, playImpactTail = false) {
    window.clearTimeout(this.suspendTimer)
    this.running = running
    if (running) {
      this.unlock()
      this.volume()
      return
    }
    if (!playImpactTail) this.volume()
    this.suspendTimer = window.setTimeout(() => {
      this.volume()
      void this.context?.suspend().catch(() => {})
    }, playImpactTail ? 340 : 110)
  }

  reset() {
    this.wiperCycle = -1
    this.signalPhase = ''
    this.nextBirdAt = 0
    this.lastAmbientTick = -1
  }

  update(snapshot: WorldSnapshot) {
    const context = this.context
    if (!context || !this.engine || !this.engineHarmonic || !this.engineGain || !this.tireGain || !this.rainGain || !this.wiperGain) return
    const { player, conditions, tick } = snapshot
    const time = context.currentTime
    const engineHz = Math.max(29, player.rpm / 30)
    this.engine.frequency.setTargetAtTime(engineHz, time, .055)
    this.engineHarmonic.frequency.setTargetAtTime(engineHz * .5, time, .055)
    this.engineGain.gain.setTargetAtTime(.017 + player.throttle * .035, time, .08)
    this.tireGain.gain.setTargetAtTime(Math.min(.072, player.speed * (.004 + conditions.rain * .0015)), time, .09)
    const suspension = Math.min(.36, Math.abs(player.verticalSpeed ?? 0) * Math.min(1, player.speed / 3))
    this.suspensionGain?.gain.setTargetAtTime(suspension, time, .035)
    this.rainGain.gain.setTargetAtTime(conditions.rain * .028, time, .14)
    this.updateAmbient(snapshot, context, time)
    const signal = snapshot.turnSignal
    const signalPhase = signal ? `${signal.direction}:${signal.lit}` : ''
    if (signal && signalPhase !== this.signalPhase && this.master && this.running && !this.muted) {
      const click = context.createOscillator()
      const gain = context.createGain()
      click.type = 'triangle'
      click.frequency.setValueAtTime(signal.lit ? 710 : 515, time)
      click.frequency.exponentialRampToValueAtTime(260, time + .02)
      gain.gain.setValueAtTime(.065, time)
      gain.gain.exponentialRampToValueAtTime(.001, time + .025)
      click.connect(gain).connect(this.master)
      click.start(time)
      click.stop(time + .03)
    }
    this.signalPhase = signalPhase
    if (player.wiper) {
      const cycle = Math.floor(tick / 73.2)
      if (cycle !== this.wiperCycle) {
        this.wiperCycle = cycle
        this.wiperGain.gain.cancelScheduledValues(time)
        this.wiperGain.gain.setValueAtTime(0, time)
        this.wiperGain.gain.linearRampToValueAtTime(.05, time + .16)
        this.wiperGain.gain.setTargetAtTime(0, time + .22, .09)
      }
    } else {
      this.wiperCycle = -1
    }
  }

  private updateAmbient(snapshot: WorldSnapshot, context: AudioContext, time: number) {
    const { tick, player, conditions } = snapshot
    if (this.muted || !this.running || tick < this.lastAmbientTick + 5) return
    this.lastAmbientTick = tick
    const rightX = Math.cos(player.heading)
    const rightZ = Math.sin(player.heading)
    let proximity = 0
    let lateral = 0
    let speed = 0
    for (const vehicle of snapshot.vehicles) {
      const x = vehicle.x - player.x
      const z = vehicle.z - player.z
      const distance = Math.hypot(x, z)
      if (distance >= audibleDistance) continue
      const weight = (1 - distance / audibleDistance) ** 2 * Math.min(1, .11 + vehicle.speed * .12)
      proximity += weight
      lateral += weight * (x * rightX + z * rightZ) / Math.max(4, distance)
      speed += weight * vehicle.speed
    }
    const weightedSpeed = speed / Math.max(.01, proximity)
    this.trafficNoise?.filter.frequency.setTargetAtTime(125 + Math.min(360, weightedSpeed * 38), time, .16)
    this.trafficNoise?.gain.gain.setTargetAtTime(Math.min(.045, .046 * proximity), time, .19)
    this.trafficPan?.pan.setTargetAtTime(.72 * lateral / Math.max(.05, proximity), time, .16)
    const green = Math.max(0, ...greenSpaces.map(place => 1 - Math.hypot(place.x - player.x, place.z - player.z) / 110))
    this.ambientGain?.gain.setTargetAtTime((.008 - green * .004) * (1 - conditions.night * .64), time, .8)
    if (tick < this.nextBirdAt) return
    this.nextBirdAt = tick + 240 + Math.floor(Math.random() * 220)
    const birds = (.13 + green * .87) * (1 - conditions.rain) * (1 - conditions.night)
    if (birds > .12 && Math.random() < birds) this.bird(context, time, birds)
  }

  private bird(context: AudioContext, time: number, presence: number) {
    if (!this.master) return
    const output = context.createStereoPanner()
    output.pan.value = (Math.random() - .5) * 1.6
    output.connect(this.master)
    const pitch = 2020 + Math.random() * 640
    for (let note = 0; note < 3; note++) {
      const at = time + note * .09
      const voice = context.createOscillator()
      const gain = context.createGain()
      voice.frequency.setValueAtTime(pitch + note * 120, at)
      voice.frequency.exponentialRampToValueAtTime(pitch * 1.33, at + .035)
      voice.frequency.exponentialRampToValueAtTime(pitch * .91, at + .068)
      gain.gain.setValueAtTime(.0001, at)
      gain.gain.exponentialRampToValueAtTime((.006 + .010 * presence) / (1 + note * .4), at + .021)
      gain.gain.exponentialRampToValueAtTime(.0001, at + .071)
      voice.connect(gain).connect(output)
      voice.start(at)
      voice.stop(at + .074)
      if (note === 2) voice.onended = () => output.disconnect()
    }
  }

  impact(serious: boolean) {
    const context = this.context
    if (!context || !this.contactGain || this.muted) return
    const time = context.currentTime
    const gain = this.contactGain.gain
    gain.cancelScheduledValues(time)
    gain.setValueAtTime(serious ? .55 : .26, time)
    gain.exponentialRampToValueAtTime(.001, time + (serious ? .32 : .13))
  }
}
