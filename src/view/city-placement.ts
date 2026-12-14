import changes from '../content/city-clearance.json'

// A whole object moves as a unit, including seats, legs, wheels and signal bulbs.
// Coordinates are keyed by the original anchor so unrelated edits cannot shift IDs.
export type Placement = (
  kind: string,
  x: number,
  z: number,
  angle: number,
  width: number,
  depth: number,
) => [number, number] | null
const corrections: Record<string, number[] | null> = changes
export const anchorKey = (kind: string, x: number, z: number) => kind + ':' + x.toFixed(3) + ',' + z.toFixed(3)
export const placeFixture: Placement = (kind, x, z) => {
  const target = corrections[anchorKey(kind, x, z)]
  return target === null ? null : target ? [target[0], target[1]] : [x, z]
}
