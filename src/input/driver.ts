import type { DriverInput } from '../sim/types'

type Action = DriverInput['actions'][number]

const edgeActions: Partial<Record<string, Action>> = {
  KeyJ: 'shiftDown',
  KeyL: 'shiftUp',
  KeyR: 'reverse',
  KeyF: 'drive',
  KeyN: 'neutral',
  KeyV: 'wipers',
  KeyZ: 'signalLeft',
  KeyX: 'signalRight',
  Digit1: 'gear1',
  Digit2: 'gear2',
  Digit3: 'gear3',
  Digit4: 'gear4',
  Digit5: 'gear5',
  Numpad1: 'gear1',
  Numpad2: 'gear2',
  Numpad3: 'gear3',
  Numpad4: 'gear4',
  Numpad5: 'gear5',
}
const heldCodes = new Set(['KeyA', 'KeyD', 'KeyW', 'KeyS', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Space'])
const glanceCodes = new Set(['KeyQ', 'KeyE'])
const glanceYaw = Math.PI / 4
const repeatGlanceWindow = 280

export class DriverControls {
  private readonly held = new Set<string>()
  private readonly touches = new Map<number, HTMLElement>()
  private actions: Action[] = []
  private pointer: { id: number; x: number; y: number } | null = null
  private pedal = 0
  private yaw = 0
  private pitch = 0
  private readonly lastGlancePress = new Map<string, number>()
  private readonly wideGlances = new Set<string>()

  constructor(private readonly look: (yaw: number, pitch: number) => void) {}

  keyDown(event: KeyboardEvent) {
    if (event.ctrlKey || event.altKey || event.metaKey) return
    const action = edgeActions[event.code]
    const glance = glanceCodes.has(event.code)
    const held = glance || heldCodes.has(event.code)
    if (!held && !action && event.code !== 'KeyC') return
    event.preventDefault()
    if (event.repeat) return
    this.press(event.code, event.timeStamp)
  }

  private press(code: string, time: number, touch = false) {
    const glance = glanceCodes.has(code)
    if (glance) {
      const previous = this.lastGlancePress.get(code)
      if (previous !== undefined && time - previous <= repeatGlanceWindow) {
        this.wideGlances.add(code)
        this.lastGlancePress.delete(code)
      } else {
        this.lastGlancePress.clear()
        this.lastGlancePress.set(code, time)
      }
    }
    if (!touch && (glance || heldCodes.has(code))) this.held.add(code)
    const action = edgeActions[code]
    if (glance) this.updateLook()
    if (action) this.actions.push(action)
    if (code === 'KeyC') this.center()
  }

  keyUp(event: KeyboardEvent) {
    if (this.held.delete(event.code)) this.release(event.code)
  }

  private release(code: string) {
    if (!this.down(code) && glanceCodes.has(code)) {
      this.wideGlances.delete(code)
      this.updateLook()
    }
  }

  private down(code: string) {
    if (this.held.has(code)) return true
    for (const button of this.touches.values()) if (button.dataset.code === code) return true
    return false
  }

  sample(tick: number): DriverInput {
    const left = this.down('KeyA') || this.down('ArrowLeft')
    const right = this.down('KeyD') || this.down('ArrowRight')
    const throttle = Number(this.down('KeyW') || this.down('ArrowUp'))
    const pressing = this.down('KeyS') || this.down('ArrowDown')
    this.pedal = pressing ? Math.min(1, this.pedal + 1 / 42) : 0
    const brake = this.down('Space') ? 1 : this.pedal
    const actions = this.actions
    this.actions = []
    return { tick, steer: Number(right) - Number(left), throttle, brake, actions }
  }

  clear() {
    const glancing = this.down('KeyQ') || this.down('KeyE')
    this.pedal = 0
    this.held.clear()
    for (const button of this.touches.values()) button.classList.remove('pressed')
    this.touches.clear()
    this.lastGlancePress.clear()
    this.wideGlances.clear()
    this.actions = []
    this.pointer = null
    if (glancing) this.updateLook()
  }

  center() {
    this.yaw = 0
    this.pitch = 0
    for (const [id, button] of this.touches) {
      if (glanceCodes.has(button.dataset.code!)) {
        this.touches.delete(id)
        button.classList.remove('pressed')
      }
    }
    for (const code of glanceCodes) this.held.delete(code)
    this.lastGlancePress.clear()
    this.wideGlances.clear()
    this.updateLook()
  }

  private updateLook() {
    const side = Number(this.down('KeyE')) - Number(this.down('KeyQ'))
    const wide = this.wideGlances.has(side < 0 ? 'KeyQ' : 'KeyE')
    this.look(side === 0 ? this.yaw : side * glanceYaw * (wide ? 2 : 1), side === 0 ? this.pitch : 0)
  }

  bindTouch(host: HTMLElement, active: () => boolean) {
    for (const button of host.querySelectorAll<HTMLElement>('[data-code]')) {
      const code = button.dataset.code!
      button.addEventListener('pointerdown', event => {
        if (!active() || event.button !== 0) return
        event.preventDefault()
        button.setPointerCapture(event.pointerId)
        this.touches.set(event.pointerId, button)
        this.press(code, event.timeStamp, true)
        button.classList.add('pressed')
      })
      const release = (event: PointerEvent) => {
        if (!this.touches.delete(event.pointerId)) return
        if (![...this.touches.values()].includes(button)) button.classList.remove('pressed')
        this.release(code)
      }
      button.addEventListener('pointerup', release)
      button.addEventListener('pointercancel', release)
      button.addEventListener('lostpointercapture', release)
    }
  }

  bindPointer(host: HTMLElement, active: () => boolean) {
    host.addEventListener('pointerdown', event => {
      if (!active() || this.pointer || event.button !== 0) return
      event.preventDefault()
      host.focus({ preventScroll: true })
      host.setPointerCapture(event.pointerId)
      this.pointer = { id: event.pointerId, x: event.clientX, y: event.clientY }
    })
    host.addEventListener('pointermove', event => {
      const pointer = this.pointer
      if (!active() || !pointer || pointer.id !== event.pointerId) return
      this.yaw = Math.max(-2.38, Math.min(2.38, this.yaw + (event.clientX - pointer.x) * .0048))
      this.pitch = Math.max(-.65, Math.min(.46, this.pitch - (event.clientY - pointer.y) * .0048))
      pointer.x = event.clientX
      pointer.y = event.clientY
      this.updateLook()
    })
    const release = (event: PointerEvent) => {
      if (this.pointer?.id === event.pointerId) this.pointer = null
    }
    host.addEventListener('pointerup', release)
    host.addEventListener('pointercancel', release)
    host.addEventListener('lostpointercapture', release)
    host.addEventListener('dblclick', () => { if (active()) this.center() })
  }
}
