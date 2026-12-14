export type Mode = 'parking' | 'roundabout' | 'intersection' | 'rain' | 'free';
export type Transmission = 'automatic' | 'manual';
export type Weather = 'dry' | 'rain';
export type ConditionPhase = 'clear' | 'rain' | 'haze' | 'sunset' | 'night';

export interface DriveConditions {
  phase: ConditionPhase;
  rain: number;
  dusk: number;
  night: number;
  haze: number;
}
export type DriverAction = 'shiftUp' | 'shiftDown' | 'reverse' | 'drive' | 'neutral' | 'wipers' | 'signalLeft' | 'signalRight' | 'gear1' | 'gear2' | 'gear3' | 'gear4' | 'gear5';
export type TurnSignal = 'left' | 'right';

export interface SessionSpec {
  drill?: import('./drills').Drill;
  density?: import('./drills').Density;
  mode: Mode;
  transmission: Transmission;
  seed: number;
  start?: 'tel-aviv' | keyof typeof import('../content/neighborhood').DISTRICT_STARTS;
  destination?: string | null;
  weather?: Weather;
}

export interface DriverInput {
  tick: number;
  steer: number;
  throttle: number;
  brake: number;
  actions: readonly DriverAction[];
}

export interface Point {
  x: number;
  z: number;
}

export interface Pose extends Point {
  id: string;
  heading: number;
}

export interface VehiclePose extends Pose {
  indicator?: TurnSignal;
  wheelAngle?: number;
  color: string;
  speed: number;
  brake: number;
}

export interface PlayerSnapshot extends VehiclePose {
  signedSpeed: number;
  gear: number;
  rpm: number;
  steer: number;
  throttle: number;
  wiper: boolean;
  heave?: number;
  verticalSpeed?: number;
  rack?: number;
  pitch: number;
  roll: number;
}

export type PedestrianState = 'walkingAlong' | 'approachingCurb' | 'waitingToCross' | 'crossing' | 'clear';

export interface PedestrianSnapshot extends Pose {
  state: PedestrianState;
  blockedByPlayer?: boolean;
  speed: number;
  color: string;
}

export type SignalPhase = 'red' | 'redAmber' | 'green' | 'amber';

export interface SignalSnapshot {
  id: string;
  phase: SignalPhase;
}

export interface NavigationSnapshot {
  route: readonly Point[];
  destination: string;
  maneuver: 'left' | 'right' | 'straight' | 'roundabout' | 'roundaboutExit' | 'arrive';
  distance: number;
  rerouted: boolean;
  exit?: number;
}

export interface WorldSnapshot {
  telAviv?: boolean;
  player: PlayerSnapshot;
  vehicles: readonly VehiclePose[];
  pedestrians: readonly PedestrianSnapshot[];
  signals: readonly SignalSnapshot[];
  weather: Weather;
  conditions: DriveConditions;
  limit: number;
  turnSignal: { direction: TurnSignal; lit: boolean } | null;
  navigation: NavigationSnapshot | null;
  crashed: boolean;
  tick: number;
}

export type DriveEventType = 'redLight' | 'avoidableAmber' | 'crossingStop' | 'crossingSlow' | 'missedStop' | 'speeding' | 'wrongWay' | 'failedYield' | 'minorContact' | 'crash' | 'arrived' | 'parked';

export interface DriveEvent {
  id: string;
  sessionId: string;
  type: DriveEventType;
  tick: number;
  actorId: string;
  featureId?: string;
  evidence?: Readonly<Record<string, number | string | boolean>>;
}

export interface TickResult {
  tick: number;
  snapshot: WorldSnapshot;
  events: readonly DriveEvent[];
}
