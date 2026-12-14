import { DT, randomStream } from './geometry';
import type { ConditionPhase, DriveConditions, SessionSpec } from './types';

const phaseTicks = Math.round(60 / DT);
const transitionTicks = Math.round(14 / DT);
const profiles: Record<ConditionPhase, Readonly<DriveConditions>> = {
  clear: { phase: 'clear', rain: 0, dusk: 0, night: 0, haze: 0 },
  rain: { phase: 'rain', rain: 1, dusk: 0, night: 0, haze: .16 },
  haze: { phase: 'haze', rain: 0, dusk: 0, night: 0, haze: 1 },
  sunset: { phase: 'sunset', rain: 0, dusk: 1, night: 0, haze: .14 },
  night: { phase: 'night', rain: 0, dusk: .25, night: 1, haze: 0 },
};

export function createConditionTimeline(spec: SessionSpec): (tick: number) => Readonly<DriveConditions> {
  if (spec.drill && spec.mode !== 'rain' && !spec.weather) {
    const options = [profiles.clear, profiles.clear, profiles.clear, profiles.sunset, profiles.haze, profiles.night];
    const fixed = options[Math.floor(randomStream(spec.seed ^ 0xdf7aa3d0)() * options.length)];
    return () => fixed;
  }
  if (spec.mode !== 'free' || spec.weather) {
    const fixed = spec.mode === 'rain' || spec.weather === 'rain' ? profiles.rain : profiles.clear;
    return () => fixed;
  }
  const random = randomStream(spec.seed ^ 0x42dec3a5);
  const [first, second]: ConditionPhase[] = random() < .5 ? ['rain', 'haze'] : ['haze', 'rain'];
  const cycle = [profiles.clear, profiles[first], profiles.clear, profiles[second], profiles.sunset, profiles.night];
  const start = spec.start === 'tel-aviv' ? 0 : Math.floor(random() * cycle.length);
  return tick => {
    const elapsed = tick % phaseTicks;
    const stage = (start + Math.floor(tick / phaseTicks)) % cycle.length;
    const from = cycle[stage];
    if (elapsed <= phaseTicks - transitionTicks) return from;
    const to = cycle[(stage + 1) % cycle.length];
    const t = (elapsed - phaseTicks + transitionTicks) / transitionTicks;
    const blend = t * t * (3 - 2 * t);
    return {
      phase: blend < .5 ? from.phase : to.phase,
      rain: from.rain + (to.rain - from.rain) * blend,
      dusk: from.dusk + (to.dusk - from.dusk) * blend,
      night: from.night + (to.night - from.night) * blend,
      haze: from.haze + (to.haze - from.haze) * blend,
    };
  };
}
