import type { Spawn } from '../content/neighborhood';
import type { DriverInput, PlayerSnapshot, Transmission, Weather } from './types';

export const VEHICLE_WIDTH = 1.78;
export const VEHICLE_LENGTH = 4.11;

export interface LearnerVehicle {
  state: PlayerSnapshot;
  step(input: DriverInput, weather: Weather, paved: boolean, wetness?: number): void;
  setDistrict?(city: boolean): void;
  dispose(): void;
}

export type VehicleFactory = (spawn: Spawn, transmission: Transmission) => LearnerVehicle;
