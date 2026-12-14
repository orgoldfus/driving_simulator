import { boulevard, inDistrict, linkRoad, orchard } from '../content/connection'
import { CityNavigator, places } from '../content/tel-aviv'
import { matchRoad, Navigator } from './roads'
import type { NavigationSnapshot, Pose } from './types'

// Keep each district's own routing rules (including roundabout exits).
// Compute the onward leg once, then replan locally on crossing the boundary.
export class ConnectedNavigator {
  private local: Navigator | CityNavigator
  private onward?: NavigationSnapshot

  constructor(city: boolean, readonly destination: string | null) {
    const toCity = !!destination && Object.hasOwn(places, destination)
    const cityNav = new CityNavigator()
    const oliveNav = new Navigator()
    this.local = city ? cityNav : oliveNav
    if (!destination) return
    if (toCity) cityNav.select(destination)
    else oliveNav.select(destination)
    if (city === toCity) return

    let next
    if (city) {
      cityNav.select(destination, boulevard)
      const entry = { ...orchard, heading: Math.PI / 2, id: linkRoad }
      next = oliveNav.update(entry, matchRoad(entry), 0).guidance
    } else {
      oliveNav.select(destination, { ...orchard, road: linkRoad, id: destination })
      next = cityNav.update({ ...boulevard, heading: -Math.PI / 2, id: linkRoad }).guidance
    }
    if (next) this.onward = { ...next, route: next.route.slice(1).map(p => inDistrict(p, city)) }
  }

  update(player: Pose, match: ReturnType<typeof matchRoad>, tick: number) {
    const result = this.local.update(player, match, tick)
    const { guidance } = result
    if (!guidance || !this.onward) return result
    const next = this.onward
    return {
      arrived: false,
      guidance: {
        ...guidance,
        route: [...guidance.route, ...next.route],
        ...(guidance.maneuver === 'straight' && guidance.route.length === 2
          ? { maneuver: next.maneuver, distance: guidance.distance + next.distance } : {}),
      },
    }
  }
}
