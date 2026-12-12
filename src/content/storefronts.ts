import { BUILDINGS, type BuildingSite } from './buildings'

interface LocalFootprint {
  id: string
  x: number
  z: number
  width: number
  length: number
}

type StorefrontProp = LocalFootprint & (
  { kind: 'produce' | 'flowers' | 'spices'; crate: number } | { kind: 'table' | 'chair'; side: number }
)

export function storefrontLayout(site: BuildingSite) {
  const width = Math.min(site.market ? 12.2 : 9.3, site.width - .7)
  const front = site.length / 2
  const sill = { id: `${site.id}-shopfront`, x: 0, z: front + .49, width, length: .44 }
  const props: StorefrontProp[] = []
  if (site.shop === 'grocer') {
    for (let crate = 0; crate < (site.market ? 8 : 5); crate++) {
      props.push({
        kind: 'produce', id: `${site.id}-produce-${crate}`, crate,
        x: site.market ? (crate < 4 ? -4.65 + crate * .75 : .95 + (crate - 4) * .75) : (crate - 2) * .76 + 1.26,
        z: front + 1.13, width: .70, length: .56,
      })
    }
  } else if (site.shop === 'spices' || site.shop === 'flowers') {
    for (const side of [-1, 1]) for (let crate = 0; crate < 3; crate++) {
      props.push({
        kind: site.shop, id: `${site.id}-${site.shop}-${side}-${crate}`, crate: crate + (side + 1),
        x: side * (1.48 + crate * .91), z: front + 1.37, width: .82, length: .79,
      })
    }
  } else if (site.shop === 'cafe' || site.shop === 'bakery' || site.shop === 'hummus') {
    for (const side of [-1, 1]) {
      const x = side * width * .33
      props.push(
        { kind: 'table', id: `${site.id}-table-${side}`, side, x, z: front + 1.99, width: .74, length: .74 },
        { kind: 'chair', id: `${site.id}-chair-${side}`, side, x: x + side * .58, z: front + 2.01, width: .348, length: .35 },
      )
    }
  }
  return { front, width, sill, props }
}

export const STOREFRONT_BODIES = BUILDINGS.flatMap(site => {
  if (!site.shop) return []
  const { sill, props } = storefrontLayout(site)
  const sine = Math.sin(site.heading)
  const cosine = Math.cos(site.heading)
  return [sill, ...props].map(prop => ({
    id: prop.id,
    x: site.x + prop.x * cosine - prop.z * sine,
    z: site.z + prop.x * sine + prop.z * cosine,
    heading: site.heading,
    width: prop.width,
    length: prop.length,
    shape: 'kind' in prop && prop.kind === 'table' ? 'circle' as const : 'rectangle' as const,
  }))
})
