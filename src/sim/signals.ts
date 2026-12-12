import { NEIGHBORHOOD } from '../content/neighborhood';
import type { Mode, SessionSpec, SignalPhase, SignalSnapshot } from './types';

// Only the original scripted rain scenario pins the signal to red at startup.
// Practice rotations and ordinary drives share the seed across all road users.
export function signalMode(spec: SessionSpec): Mode {
  return spec.drill ? 'free' : spec.mode;
}

export function signalPhase(id: string, tick: number, mode: Mode, seed: number): SignalPhase {
  const time = (tick / 60 + (mode === 'rain' ? 0 : (seed >>> 0) % 38)) % 38;
  const horizontal = id === 'market-west-signal';
  const position = horizontal ? (time + 19) % 38 : time;
  if (position < 14) return 'green';
  if (position < 17) return 'amber';
  if (position >= 37) return 'redAmber';
  return 'red';
}

export function signalsAt(tick: number, mode: Mode, seed: number): SignalSnapshot[] {
  return NEIGHBORHOOD.controls.filter(control => control.kind === 'signal')
    .map(control => ({ id: control.id, phase: signalPhase(control.id, tick, mode, seed) }));
}

export function requiresStop(phase: SignalPhase): boolean {
  return phase === 'red' || phase === 'redAmber';
}
