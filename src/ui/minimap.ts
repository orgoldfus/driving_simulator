import { inDistrict } from '../content/connection'
import { streets } from '../content/tel-aviv'
import { CITY_RADIUS, NEIGHBORHOOD } from '../content/neighborhood'
import type { Point, WorldSnapshot } from '../sim/types'

// North stays up. Fit the road graph while keeping the driver marker in canvas pixels.
export function createMinimap(canvas: HTMLCanvasElement, connected = false) {
  let ctx = canvas.getContext('2d')!
  const markerPadding = 30
  const scale = (Math.min(canvas.width, canvas.height) / 2 - markerPadding) / (connected ? 320 : CITY_RADIUS)
  const center = () => {
    ctx.translate(canvas.width / 2, canvas.height / 2)
    ctx.scale(scale, scale)
  }
  const cache = document.createElement('canvas')
  cache.width = connected ? 3000 : canvas.width
  cache.height = connected ? 2200 : canvas.height
  ctx = cache.getContext('2d')!
  if (connected) ctx.translate(760, 860)
  center()
  ctx.lineCap = ctx.lineJoin = 'round'
  function line(points: readonly Point[], color: string, width: number) {
    ctx.beginPath()
    for (const point of points) ctx.lineTo(point.x, point.z)
    ctx.strokeStyle = color
    ctx.lineWidth = width
    ctx.stroke()
  }
  ctx.fillStyle = '#387e91'
  if (connected) {
    for (const road of streets) line(road.points, road.oneWay ? '#ffe4a7' : road.limit === 30 ? '#758798' : '#b8c7d5', road.width + 1)
    const offset = inDistrict({ x: 0, z: 0 }, true)
    ctx.translate(offset.x, offset.z)
  }
  ctx.fillRect(238.5, 164, 99, 101)
  for (const road of NEIGHBORHOOD.roads) {
    if (!connected && road.oneWay) {
      const [a, b] = road.points
      ctx.save()
      ctx.translate((a.x + b.x) / 2, (a.z + b.z) / 2)
      ctx.rotate(Math.atan2(b.z - a.z, b.x - a.x))
      line(
        [
          { x: -6, z: -8 },
          { x: 5, z: 0 },
          { x: -6, z: 8 },
        ],
        '#ffe4a7',
        5,
      )
      ctx.restore()
    }
    line(road.points, road.oneWay ? '#ffe4a7' : road.limit === 30 ? '#758798' : '#b8c7d5', road.width + 1)
  }
  ctx.fillStyle = '#f5f8e9'
  ctx.font = 'bold 44px sans-serif'
  if (!connected) ctx.fillText('N', -405, -355)
  ctx = canvas.getContext('2d')!
  let previous = ''
  return ({ player, navigation, telAviv }: WorldSnapshot) => {
    const position = connected && !telAviv ? inDistrict(player, true) : player
    const key = [
      player.x.toFixed(1),
      player.z.toFixed(1),
      player.heading.toFixed(2),
      navigation?.destination,
      navigation?.maneuver,
    ].join('/')
    if (previous === key) return
    previous = key
    ctx.resetTransform()
    ctx.clearRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(cache, connected ? -760 - position.x * scale : 0, connected ? -860 - position.z * scale : 0)
    center()
    if (connected) ctx.translate(-player.x, -player.z)
    if (navigation) {
      const goal = navigation.route.at(-1)!
      line(navigation.route, '#ffcf53', 16)
      ctx.beginPath()
      ctx.arc(goal.x, goal.z, 20, 0, Math.PI * 2)
      ctx.fillStyle = '#ffab62'
      ctx.fill()
      ctx.strokeStyle = '#101e2d'
      ctx.lineWidth = 5
      ctx.stroke()
    }
    ctx.save()
    ctx.translate(player.x, player.z)
    ctx.scale(1 / scale, 1 / scale)
    ctx.rotate(player.heading)
    ctx.beginPath()
    ctx.moveTo(0, -23)
    ctx.lineTo(17, 17)
    ctx.lineTo(0, 10)
    ctx.lineTo(-17, 17)
    ctx.closePath()
    ctx.strokeStyle = '#101e2d'
    ctx.lineWidth = 11
    ctx.stroke()
    ctx.fillStyle = '#45c6ff'
    ctx.fill()
    ctx.strokeStyle = '#fff'
    ctx.lineWidth = 4
    ctx.stroke()
    ctx.restore()
  }
}
