import { readFile } from 'node:fs/promises';
import { JoltLearnerVehicle, loadJolt } from '../src/physics/jolt-vehicle';
import type { VehicleFactory } from '../src/sim/vehicle';

export const jolt = await loadJolt({
  wasmBinary: await readFile(new URL(import.meta.resolve('jolt-physics/jolt-physics.wasm.wasm'))),
});

export const joltFactory: VehicleFactory = (spawn, transmission) => new JoltLearnerVehicle(jolt, spawn, transmission);
