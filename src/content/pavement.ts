import { NEIGHBORHOOD, roadEndExtension, type Junction } from './neighborhood'
import type { Point } from '../sim/types'

export function roundaboutOuterRadius(junction: Junction): number {
  return junction.radius + 3.05
}

export function roundaboutIslandRadius(junction: Junction): number {
  const island = NEIGHBORHOOD.obstacles.find(obstacle => obstacle.kind === 'island'
    && Math.hypot(obstacle.x - junction.x, obstacle.z - junction.z) < 1)
  return (island?.width ?? junction.radius * 1.05) / 2
}

export function overlapsPavement(point: Point, radius: number): boolean {
  for (const road of NEIGHBORHOOD.roads) {
    if (road.id === 'olive-circle') continue
    for (let i = 1; i < road.points.length; i++) {
      const start = road.points[i - 1]
      const end = road.points[i]
      const dx = end.x - start.x
      const dz = end.z - start.z
      const length = Math.hypot(dx, dz)
      const x = point.x - start.x
      const z = point.z - start.z
      const along = (x * dx + z * dz) / length
      const across = Math.abs(x * dz - z * dx) / length
      const beyondEnd = Math.max(0, -roadEndExtension(road, start) - along, along - length - roadEndExtension(road, end))
      const beyondSide = Math.max(0, across - road.width / 2)
      if (Math.hypot(beyondEnd, beyondSide) <= radius) return true
    }
  }
  return NEIGHBORHOOD.junctions.some(junction => {
    if (junction.kind !== 'roundabout') return false
    const distance = Math.hypot(point.x - junction.x, point.z - junction.z)
    return distance - radius <= roundaboutOuterRadius(junction)
      && distance + radius >= roundaboutIslandRadius(junction)
  })
}
